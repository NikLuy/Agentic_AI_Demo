'use strict';

// Wissensdatenbank Ablage- & Aufbereitungsdienst (ohne externe npm-Pakete).
//
// Aufgaben:
//   1. POST /aufbereiten  – Zerlegt PDF (seitenweise Text + Seiten-Screenshots via Poppler),
//                           Markdown (nach Überschriften mit #Anker) und Einzelbilder.
//   2. POST /ablegen      – Legt Dateien sauber strukturiert unter /data/wissen/<kategorie>/<slug>/
//                           ab, erzeugt UEBERSICHT.md (sichtbar in FileBrowser) und liefert Chunks
//                           inkl. exakter #page=N- bzw. #anker-Links für Qdrant zurück.
//   3. GET  /katalog      – Durchsuchbarer Katalog aller abgelegten Anleitungen & Bilder.
//   4. GET  /files/*      – Liefert PDFs (inkl. HTTP Byte-Range für #page=N im Browser),
//                           Screenshots und Originaldateien direkt aus.
//   5. GET  /ansicht/*    – Stellt Markdown-Anleitungen sauber formatiert mit Sprungmarken (#anker) dar.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { URL } = require('node:url');

const PORT = Number(process.env.PORT || 8085);
const DATA_DIR = path.resolve(process.env.DATA_DIR || '/data/wissen');
const STAGING_DIR = '/tmp/wissen-staging';
const API_KEY = (process.env.API_KEY || '').trim();
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const MAX_BODY_BYTES = 45 * 1024 * 1024; // ~33 MB Binärdatei als Base64
const MAX_PDF_SEITEN = Number(process.env.MAX_PDF_SEITEN || 60);
const MAX_VISION_BILDER = Number(process.env.MAX_VISION_BILDER || 6);

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(STAGING_DIR, { recursive: true });

const KATALOG_FILE = path.join(DATA_DIR, 'katalog.json');

const MIME_MAP = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function slugify(str, fallback = 'allgemein') {
  const s = String(str || '')
    .normalize('NFKD')
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
    .replace(/Ä/g, 'ae').replace(/Ö/g, 'oe').replace(/Ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return s || fallback;
}

function safeFileName(name, fallback = 'dokument') {
  const ext = path.extname(String(name || '')).toLowerCase().replace(/[^.a-z0-9]/g, '');
  const base = slugify(path.basename(String(name || ''), ext), fallback);
  return `${base}${ext || ''}`;
}

function loadKatalog() {
  if (!fs.existsSync(KATALOG_FILE)) {
    return { aktualisiert_am: new Date().toISOString(), dokumente: [] };
  }
  try {
    return JSON.parse(fs.readFileSync(KATALOG_FILE, 'utf8'));
  } catch {
    return { aktualisiert_am: new Date().toISOString(), dokumente: [] };
  }
}

function saveKatalog(kat) {
  kat.aktualisiert_am = new Date().toISOString();
  const tmp = `${KATALOG_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(kat, null, 2), 'utf8');
  fs.renameSync(tmp, KATALOG_FILE);
}

function sendJson(res, code, body) {
  const payload = JSON.stringify(body, null, 2);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(payload);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Datei zu gross (max. ~33 MB)'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Ungültiges JSON im Request-Body'));
      }
    });
    req.on('error', reject);
  });
}

function runCmd(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

// Zerlegt ein PDF seitenweise mit Poppler (pdfinfo, pdftotext, pdfimages, pdftoppm)
function pdfAufbereiten(pdfPath, workDir) {
  const info = runCmd('pdfinfo', [pdfPath]);
  const match = info.stdout.match(/^Pages:\s+(\d+)/m);
  const seitenGesamt = Math.min(Number(match ? match[1] : 1) || 1, MAX_PDF_SEITEN);

  // Ermitteln, auf welchen Seiten eingebettete Bilder/Screenshots liegen
  const imgList = runCmd('pdfimages', ['-list', pdfPath]);
  const bildSeiten = new Set();
  for (const line of imgList.stdout.split('\n')) {
    const m = line.trim().match(/^(\d+)\s+\d+\s+image\b/);
    if (m) bildSeiten.add(Number(m[1]));
  }

  const seitenDir = path.join(workDir, 'seiten');
  fs.mkdirSync(seitenDir, { recursive: true });

  const elemente = [];
  let visionZaehler = 0;

  for (let p = 1; p <= seitenGesamt; p++) {
    const txtRes = runCmd('pdftotext', ['-f', String(p), '-l', String(p), '-enc', 'UTF-8', pdfPath, '-']);
    // Fallback ohne Leerzeichen falls Option abweicht
    const rawText = (txtRes.status === 0 ? txtRes.stdout : runCmd('pdftotext', ['-f', String(p), '-l', String(p), pdfPath, '-']).stdout)
      .replace(/\f/g, '')
      .replace(/\r\n/g, '\n')
      .trim();

    // Seiten-Screenshot rendern, wenn Bilder eingebettet sind oder das PDF kompakt ist (<= 20 Seiten)
    const hatEingebettetesBild = bildSeiten.has(p);
    const sollRendern = hatEingebettetesBild || seitenGesamt <= 20;
    let bildDateiname = null;
    let bildBase64 = null;

    if (sollRendern) {
      const outPrefix = path.join(seitenDir, `raw_${p}`);
      runCmd('pdftoppm', ['-jpeg', '-jpegopt', 'quality=80', '-r', '115', '-scale-to', '1150', '-f', String(p), '-l', String(p), pdfPath, outPrefix]);
      const generated = fs.readdirSync(seitenDir).find((f) => f.startsWith(`raw_${p}-`) && f.endsWith('.jpg'));
      if (generated) {
        bildDateiname = `seite_${String(p).padStart(3, '0')}.jpg`;
        const zielPfad = path.join(seitenDir, bildDateiname);
        fs.renameSync(path.join(seitenDir, generated), zielPfad);

        // Für Vision-KI (gemma3:4b) Seiten mit echten Screenshots oder sehr wenig Text beilegen
        if ((hatEingebettetesBild || rawText.length < 180) && visionZaehler < MAX_VISION_BILDER) {
          bildBase64 = fs.readFileSync(zielPfad).toString('base64');
          visionZaehler++;
        }
      }
    }

    elemente.push({
      nr: p,
      typ: 'pdf_seite',
      titel: `Seite ${p}`,
      anker: `page=${p}`,
      text: rawText,
      hatBild: Boolean(bildDateiname),
      hatEingebettetesBild,
      bildDateiname,
      bildBase64,
    });
  }

  const vorschauText = elemente
    .slice(0, 4)
    .map((e) => `[Seite ${e.nr}] ${e.text.slice(0, 500)}`)
    .join('\n\n')
    .slice(0, 2000);

  return { seitenGesamt, elemente, vorschauText };
}

// Zerlegt Markdown nach Überschriften (#, ##, ###) inkl. Sprungmarken (#anker)
function markdownAufbereiten(mdText, originalName) {
  const lines = mdText.replace(/\r\n/g, '\n').split('\n');
  const elemente = [];
  let aktTitel = path.basename(originalName, path.extname(originalName));
  let aktAnker = slugify(aktTitel, 'einleitung');
  let puffer = [];
  let nr = 1;

  const flush = () => {
    const text = puffer.join('\n').trim();
    if (text.length > 0) {
      elemente.push({
        nr: nr++,
        typ: 'md_abschnitt',
        titel: aktTitel,
        anker: aktAnker,
        text,
        hatBild: /!\[[^\]]*\]\([^)]+\)/.test(text),
        bildDateiname: null,
        bildBase64: null,
      });
    }
    puffer = [];
  };

  for (const line of lines) {
    const m = line.match(/^(#{1,3})\s+(.+)$/);
    if (m) {
      flush();
      aktTitel = m[2].trim();
      aktAnker = slugify(aktTitel, `abschnitt-${nr}`);
      puffer.push(line);
    } else {
      puffer.push(line);
    }
  }
  flush();

  if (elemente.length === 0) {
    elemente.push({
      nr: 1,
      typ: 'md_abschnitt',
      titel: aktTitel,
      anker: aktAnker,
      text: mdText.trim(),
      hatBild: false,
      bildDateiname: null,
      bildBase64: null,
    });
  }

  return {
    seitenGesamt: elemente.length,
    elemente,
    vorschauText: mdText.slice(0, 2000),
  };
}

// Einfacher, sicherer Markdown -> HTML Renderer für /ansicht/*.md#anker
function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMarkdownHtml(mdText, fileTitle, rawFileUrl, baseRawDirUrl) {
  const lines = mdText.replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let inCode = false;
  let inList = false;

  const inlineFormat = (str) => {
    let out = escapeHtml(str);
    // Bilder ![alt](url)
    out = out.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, src) => {
      const resolved = /^https?:\/\//i.test(src) ? src : `${baseRawDirUrl}/${src.replace(/^\.\//, '')}`;
      return `<figure><img src="${resolved}" alt="${alt}" style="max-width:100%;border-radius:8px;border:1px solid #d0d7de;"><figcaption style="font-size:0.85rem;color:#57606a;">${alt}</figcaption></figure>`;
    });
    // Links [text](url)
    out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => {
      const resolved = /^(https?:\/\/|#)/i.test(href) ? href : `${baseRawDirUrl}/${href.replace(/^\.\//, '')}`;
      return `<a href="${resolved}" target="_blank" rel="noopener">${label}</a>`;
    });
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    return out;
  };

  for (const line of lines) {
    if (line.startsWith('```')) {
      if (inList) { html.push('</ul>'); inList = false; }
      html.push(inCode ? '</code></pre>' : '<pre><code>');
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      html.push(escapeHtml(line));
      continue;
    }
    const hm = line.match(/^(#{1,4})\s+(.+)$/);
    if (hm) {
      if (inList) { html.push('</ul>'); inList = false; }
      const lvl = hm[1].length;
      const title = hm[2].trim();
      const id = slugify(title, 'abschnitt');
      html.push(`<h${lvl} id="${id}"><a href="#${id}" class="anchor">#</a> ${inlineFormat(title)}</h${lvl}>`);
      continue;
    }
    const lm = line.match(/^\s*[-*]\s+(.+)$/);
    if (lm) {
      if (!inList) { html.push('<ul>'); inList = true; }
      html.push(`<li>${inlineFormat(lm[1])}</li>`);
      continue;
    }
    if (inList && line.trim() === '') {
      html.push('</ul>');
      inList = false;
    }
    if (line.trim() === '') {
      html.push('');
    } else {
      html.push(`<p>${inlineFormat(line)}</p>`);
    }
  }
  if (inList) html.push('</ul>');
  if (inCode) html.push('</code></pre>');

  return `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(fileTitle)} – Wissensdatenbank</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 900px; margin: 2rem auto; padding: 0 1.25rem; line-height: 1.6; color: #1f2328; background: #f6f8fa; }
    main { background: #fff; padding: 2rem 2.5rem; border-radius: 12px; border: 1px solid #d0d7de; box-shadow: 0 2px 8px rgba(0,0,0,0.04); }
    h1, h2, h3 { margin-top: 1.8rem; scroll-margin-top: 1.5rem; border-bottom: 1px solid #eaeef2; padding-bottom: 0.3rem; }
    h1:target, h2:target, h3:target { background: #fff8c5; padding: 0.3rem 0.6rem; border-radius: 6px; }
    .anchor { text-decoration: none; color: #8c959f; font-weight: normal; margin-right: 0.35rem; }
    pre { background: #1f2328; color: #f0f6fc; padding: 1rem; border-radius: 8px; overflow-x: auto; }
    code { background: #eff1f3; padding: 0.15rem 0.35rem; border-radius: 4px; font-size: 0.92em; }
    pre code { background: none; padding: 0; color: inherit; }
    .topbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; font-size: 0.9rem; color: #57606a; }
    .btn { background: #0969da; color: #fff; text-decoration: none; padding: 0.4rem 0.85rem; border-radius: 6px; font-size: 0.85rem; }
  </style>
</head>
<body>
  <div class="topbar">
    <span>📚 Wissensdatenbank – Markdown-Ansicht</span>
    <a class="btn" href="${rawFileUrl}" target="_blank">Original .md öffnen</a>
  </div>
  <main>${html.join('\n')}</main>
</body>
</html>`;
}

// Liefert statische Dateien inkl. HTTP Byte-Range (wichtig für PDF #page=N im Browser!)
function serveStaticFile(req, res, relSubPath) {
  const decoded = decodeURIComponent(relSubPath).replace(/^\/+/, '');
  const absPath = path.resolve(DATA_DIR, decoded);
  if (!absPath.startsWith(DATA_DIR + path.sep) && absPath !== DATA_DIR) {
    return sendJson(res, 403, { fehler: 'Ungültiger Pfad' });
  }
  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
    return sendJson(res, 404, { fehler: 'Datei nicht gefunden' });
  }

  const stat = fs.statSync(absPath);
  const ext = path.extname(absPath).toLowerCase();
  const contentType = MIME_MAP[ext] || 'application/octet-stream';
  const fileName = path.basename(absPath);
  const baseHeaders = {
    'Content-Type': contentType,
    'Content-Disposition': `inline; filename="${encodeURIComponent(fileName)}"`,
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*',
  };

  const range = req.headers.range;
  if (range) {
    const m = range.match(/bytes=(\d*)-(\d*)/);
    if (m) {
      const start = m[1] ? parseInt(m[1], 10) : 0;
      const end = m[2] ? Math.min(parseInt(m[2], 10), stat.size - 1) : stat.size - 1;
      if (start <= end && start < stat.size) {
        res.writeHead(206, {
          ...baseHeaders,
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Content-Length': end - start + 1,
        });
        if (req.method === 'HEAD') return res.end();
        fs.createReadStream(absPath, { start, end }).pipe(res);
        return;
      }
    }
  }

  res.writeHead(200, { ...baseHeaders, 'Content-Length': stat.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(absPath).pipe(res);
}

const DOKU = {
  name: 'Wissensdatenbank Ablage- & Aufbereitungsdienst',
  version: '1.0.0',
  public_base_url: PUBLIC_BASE_URL,
  auth: 'Header X-API-Key für POST/DELETE und /katalog (Datei-Links unter /files/* und /ansicht/* sind im LAN direkt lesbar)',
  endpunkte: {
    'GET /health': 'Statusprüfung',
    'GET /katalog': 'Alle abgelegten Dokumente; Filter ?kategorie=...&suche=...&tag=...',
    'GET /katalog/:id': 'Details eines Dokuments inkl. aller Seiten- & Screenshot-Links',
    'POST /aufbereiten': 'Datei zerlegen {dateiname, mimeType?, datenBase64}',
    'POST /ablegen': 'Strukturiert speichern {uploadId, kategorie, titel, zusammenfassung, schlagworte, elemente}',
    'DELETE /katalog/:id': 'Dokument inkl. Dateien aus der Ablage entfernen',
    'GET /files/<pfad>': 'Direktzugriff auf PDFs (#page=N), Bilder und Markdown-Dateien',
    'GET /ansicht/<pfad>.md': 'Formatierte HTML-Ansicht für Markdown-Anleitungen mit #anker-Sprung',
  },
};

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`);
  const p = u.pathname.replace(/\/+$/, '') || '/';
  const m = req.method;

  if (m === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, X-API-Key',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    });
    return res.end();
  }

  if (m === 'GET' && p === '/') return sendJson(res, 200, DOKU);
  if (m === 'GET' && p === '/health') {
    const kat = loadKatalog();
    return sendJson(res, 200, { status: 'ok', dokumente: kat.dokumente.length });
  }

  // Öffentliche Datei- & Markdown-Ansicht für Browser, n8n-Chat und PDF #page=N
  if ((m === 'GET' || m === 'HEAD') && p.startsWith('/files/')) {
    return serveStaticFile(req, res, p.slice('/files/'.length));
  }

  if ((m === 'GET' || m === 'HEAD') && p.startsWith('/ansicht/')) {
    const rel = decodeURIComponent(p.slice('/ansicht/'.length)).replace(/^\/+/, '');
    const absPath = path.resolve(DATA_DIR, rel);
    if (!absPath.startsWith(DATA_DIR + path.sep) || !fs.existsSync(absPath) || !absPath.endsWith('.md')) {
      return sendJson(res, 404, { fehler: 'Markdown-Dokument nicht gefunden' });
    }
    const mdText = fs.readFileSync(absPath, 'utf8');
    const relUrlPath = rel.split('/').map(encodeURIComponent).join('/');
    const rawUrl = `${PUBLIC_BASE_URL}/files/${relUrlPath}`;
    const rawDirUrl = `${PUBLIC_BASE_URL}/files/${relUrlPath.split('/').slice(0, -1).join('/')}`;
    const html = renderMarkdownHtml(mdText, path.basename(absPath), rawUrl, rawDirUrl);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }

  // Ab hier API-Key prüfen
  if (API_KEY && req.headers['x-api-key'] !== API_KEY) {
    return sendJson(res, 401, { fehler: 'Ungültiger oder fehlender Header X-API-Key' });
  }

  try {
    // GET /katalog
    if (m === 'GET' && p === '/katalog') {
      const kat = loadKatalog();
      let liste = kat.dokumente;
      const qKat = (u.searchParams.get('kategorie') || '').trim().toLowerCase();
      const qTag = (u.searchParams.get('tag') || '').trim().toLowerCase();
      const qSuche = (u.searchParams.get('suche') || '').trim().toLowerCase();

      if (qKat) liste = liste.filter((d) => d.kategorie_slug === slugify(qKat) || d.kategorie.toLowerCase().includes(qKat));
      if (qTag) liste = liste.filter((d) => (d.schlagworte || []).some((t) => t.toLowerCase().includes(qTag)));
      if (qSuche) {
        liste = liste.filter((d) =>
          `${d.titel} ${d.kategorie} ${d.zusammenfassung} ${(d.schlagworte || []).join(' ')}`
            .toLowerCase()
            .includes(qSuche)
        );
      }
      const kategorien = [...new Set(kat.dokumente.map((d) => d.kategorie))].sort();
      return sendJson(res, 200, { anzahl: liste.length, kategorien, dokumente: liste });
    }

    // GET /katalog/:id
    const katIdMatch = p.match(/^\/katalog\/([a-z0-9-]+)$/);
    if (m === 'GET' && katIdMatch) {
      const kat = loadKatalog();
      const dok = kat.dokumente.find((d) => d.id === katIdMatch[1]);
      return dok ? sendJson(res, 200, dok) : sendJson(res, 404, { fehler: 'Dokument nicht gefunden' });
    }

    // DELETE /katalog/:id
    if (m === 'DELETE' && katIdMatch) {
      const kat = loadKatalog();
      const idx = kat.dokumente.findIndex((d) => d.id === katIdMatch[1]);
      if (idx === -1) return sendJson(res, 404, { fehler: 'Dokument nicht gefunden' });
      const [removed] = kat.dokumente.splice(idx, 1);
      const ordnerAbs = path.resolve(DATA_DIR, removed.ordner_relativ || '');
      if (removed.ordner_relativ && ordnerAbs.startsWith(DATA_DIR + path.sep) && fs.existsSync(ordnerAbs)) {
        fs.rmSync(ordnerAbs, { recursive: true, force: true });
      }
      saveKatalog(kat);
      return sendJson(res, 200, { geloescht: removed.id, titel: removed.titel });
    }

    // POST /aufbereiten
    if (m === 'POST' && p === '/aufbereiten') {
      const body = await readJsonBody(req);
      if (!body.datenBase64 || !body.dateiname) {
        return sendJson(res, 400, { fehler: 'Felder dateiname und datenBase64 sind erforderlich' });
      }

      const uploadId = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      const workDir = path.join(STAGING_DIR, uploadId);
      fs.mkdirSync(workDir, { recursive: true });

      const cleanName = safeFileName(body.dateiname, 'dokument');
      const ext = path.extname(cleanName).toLowerCase();
      const buf = Buffer.from(body.datenBase64, 'base64');
      const origPath = path.join(workDir, cleanName);
      fs.writeFileSync(origPath, buf);

      let typ = 'sonstiges';
      let aufbereitet = { seitenGesamt: 1, elemente: [], vorschauText: '' };

      if (ext === '.pdf') {
        typ = 'pdf';
        aufbereitet = pdfAufbereiten(origPath, workDir);
      } else if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
        typ = 'markdown';
        aufbereitet = markdownAufbereiten(buf.toString('utf8'), cleanName);
      } else if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) {
        typ = 'bild';
        aufbereitet = {
          seitenGesamt: 1,
          vorschauText: `Bilddatei / Screenshot: ${body.dateiname}`,
          elemente: [
            {
              nr: 1,
              typ: 'bild',
              titel: path.basename(body.dateiname, path.extname(body.dateiname)),
              anker: '',
              text: '',
              hatBild: true,
              bildDateiname: cleanName,
              bildBase64: buf.toString('base64'),
            },
          ],
        };
      } else {
        fs.rmSync(workDir, { recursive: true, force: true });
        return sendJson(res, 400, { fehler: `Dateityp ${ext || 'unbekannt'} wird nicht unterstützt (erlaubt: .pdf, .md, .txt, .png, .jpg, .webp)` });
      }

      const meta = { uploadId, originalName: body.dateiname, cleanName, ext, typ, groesseBytes: buf.length };
      fs.writeFileSync(path.join(workDir, '_staging.json'), JSON.stringify(meta, null, 2), 'utf8');

      return sendJson(res, 200, {
        uploadId,
        typ,
        originalName: body.dateiname,
        cleanName,
        groesseBytes: buf.length,
        seitenGesamt: aufbereitet.seitenGesamt,
        vorschauText: aufbereitet.vorschauText,
        elemente: aufbereitet.elemente,
      });
    }

    // POST /ablegen
    if (m === 'POST' && p === '/ablegen') {
      const body = await readJsonBody(req);
      const uploadId = String(body.uploadId || '').replace(/[^a-z0-9-]/gi, '');
      const workDir = path.join(STAGING_DIR, uploadId);
      const stagingMetaPath = path.join(workDir, '_staging.json');

      if (!uploadId || !fs.existsSync(stagingMetaPath)) {
        return sendJson(res, 404, { fehler: 'Staging-Upload nicht gefunden oder bereits abgelegt' });
      }

      const meta = JSON.parse(fs.readFileSync(stagingMetaPath, 'utf8'));
      const kategorieName = String(body.kategorie || 'Allgemein').trim() || 'Allgemein';
      const kategorieSlug = slugify(kategorieName, 'allgemein');
      const titel = String(body.titel || path.basename(meta.originalName, meta.ext)).trim();
      const basisSlug = slugify(titel, 'dokument');

      // Falls Ordner schon existiert (Re-Upload / Update), überschreiben oder eindeutig benennen
      const dokId = `${kategorieSlug}-${basisSlug}`.slice(0, 80);
      const ordnerRel = `${kategorieSlug}/${basisSlug}`;
      const zielDir = path.join(DATA_DIR, kategorieSlug, basisSlug);
      fs.mkdirSync(zielDir, { recursive: true });

      // Originaldatei verschieben
      const quellOrig = path.join(workDir, meta.cleanName);
      const zielOrig = path.join(zielDir, meta.cleanName);
      fs.copyFileSync(quellOrig, zielOrig);

      // Seiten-Screenshots kopieren (falls vorhanden)
      const quellSeiten = path.join(workDir, 'seiten');
      if (fs.existsSync(quellSeiten)) {
        const zielSeiten = path.join(zielDir, 'seiten');
        fs.mkdirSync(zielSeiten, { recursive: true });
        for (const f of fs.readdirSync(quellSeiten)) {
          fs.copyFileSync(path.join(quellSeiten, f), path.join(zielSeiten, f));
        }
      }

      // Zusatzbilder für Markdown (optional)
      const encKat = encodeURIComponent(kategorieSlug);
      const encSlug = encodeURIComponent(basisSlug);
      const encFile = encodeURIComponent(meta.cleanName);
      const basisDateiUrl = `${PUBLIC_BASE_URL}/files/${encKat}/${encSlug}/${encFile}`;
      const basisAnsichtUrl = meta.typ === 'markdown'
        ? `${PUBLIC_BASE_URL}/ansicht/${encKat}/${encSlug}/${encFile}`
        : basisDateiUrl;

      const schlagworte = Array.isArray(body.schlagworte)
        ? body.schlagworte.map((s) => String(s).trim()).filter(Boolean)
        : String(body.schlagworte || '').split(',').map((s) => s.trim()).filter(Boolean);
      const zusammenfassung = String(body.zusammenfassung || '').trim();
      const eingabeElemente = Array.isArray(body.elemente) ? body.elemente : [];

      const chunks = [];
      const seitenIndex = [];

      for (const el of eingabeElemente) {
        const nr = Number(el.nr || 1);
        const elTitel = String(el.titel || `Abschnitt ${nr}`).trim();
        const anker = String(el.anker || '').trim();
        let oeffnenUrl = basisAnsichtUrl;
        if (meta.typ === 'pdf') {
          oeffnenUrl = `${basisDateiUrl}#page=${nr}`;
        } else if (meta.typ === 'markdown' && anker) {
          oeffnenUrl = `${basisAnsichtUrl}#${anker}`;
        }

        let bildUrl = null;
        if (meta.typ === 'bild') {
          bildUrl = basisDateiUrl;
        } else if (el.bildDateiname) {
          bildUrl = `${PUBLIC_BASE_URL}/files/${encKat}/${encSlug}/seiten/${encodeURIComponent(el.bildDateiname)}`;
        }

        const roherText = String(el.text || '').trim();
        const bildBeschreibung = String(el.bildBeschreibung || '').trim();

        seitenIndex.push({
          nr,
          titel: elTitel,
          oeffnen_url: oeffnenUrl,
          bild_url: bildUrl,
          hat_beschreibung: Boolean(bildBeschreibung),
        });

        const kombinierterInhalt = [
          `DOKUMENT: ${titel}`,
          `KATEGORIE: ${kategorieName}`,
          schlagworte.length ? `SCHLAGWORTE: ${schlagworte.join(', ')}` : '',
          `FUNDSTELLE: ${elTitel} (${meta.typ.toUpperCase()})`,
          `DIREKTLINK_ZUM_OEFFNEN: ${oeffnenUrl}`,
          bildUrl ? `SCREENSHOT_URL: ${bildUrl}` : '',
          roherText ? `\nTEXTINHALT:\n${roherText}` : '',
          bildBeschreibung ? `\nBILD_UND_SCREENSHOT_BESCHREIBUNG:\n${bildBeschreibung}` : '',
        ].filter(Boolean).join('\n');

        if (roherText.length > 0 || bildBeschreibung.length > 0) {
          // Lange Seiten sauber in überlappende Abschnitte (~1800 Zeichen) teilen, Links bleiben immer erhalten
          const maxLen = 1800;
          if (kombinierterInhalt.length <= maxLen + 400) {
            chunks.push({
              chunkText: kombinierterInhalt,
              metadata: {
                dok_id: dokId,
                titel,
                kategorie: kategorieName,
                kategorie_slug: kategorieSlug,
                typ: meta.typ,
                seite_oder_abschnitt: elTitel,
                nr,
                oeffnen_url: oeffnenUrl,
                bild_url: bildUrl || '',
                schlagworte: schlagworte.join(', '),
              },
            });
          } else {
            const kopf = [
              `DOKUMENT: ${titel}`,
              `KATEGORIE: ${kategorieName}`,
              `FUNDSTELLE: ${elTitel} (${meta.typ.toUpperCase()})`,
              `DIREKTLINK_ZUM_OEFFNEN: ${oeffnenUrl}`,
              bildUrl ? `SCREENSHOT_URL: ${bildUrl}` : '',
            ].filter(Boolean).join('\n');
            const langText = `${roherText}\n${bildBeschreibung ? `\n[Screenshot]: ${bildBeschreibung}` : ''}`.trim();
            let pos = 0;
            let teil = 1;
            while (pos < langText.length) {
              const ausschnitt = langText.slice(pos, pos + maxLen);
              chunks.push({
                chunkText: `${kopf}\nTEIL: ${teil}\n\nINHALT:\n${ausschnitt}`,
                metadata: {
                  dok_id: dokId,
                  titel,
                  kategorie: kategorieName,
                  kategorie_slug: kategorieSlug,
                  typ: meta.typ,
                  seite_oder_abschnitt: `${elTitel} (Teil ${teil})`,
                  nr,
                  oeffnen_url: oeffnenUrl,
                  bild_url: bildUrl || '',
                  schlagworte: schlagworte.join(', '),
                },
              });
              pos += maxLen - 200;
              teil++;
            }
          }
        }
      }

      // Strukturierte UEBERSICHT.md direkt im Dokumentordner ablegen (für FileBrowser!)
      const uebersichtMd = [
        `# ${titel}`,
        '',
        `- **Kategorie:** ${kategorieName}`,
        `- **Dateityp:** ${meta.typ.toUpperCase()} (\`${meta.cleanName}\`)`,
        `- **Schlagworte:** ${schlagworte.length ? schlagworte.join(', ') : '–'}`,
        `- **Abgelegt am:** ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
        `- **Original öffnen:** [${meta.cleanName}](${basisAnsichtUrl})`,
        '',
        '## Zusammenfassung',
        '',
        zusammenfassung || '_Keine Zusammenfassung vorhanden._',
        '',
        '## Fundstellen & Seiten-Links',
        '',
        ...seitenIndex.map((s) =>
          `- [${s.titel} direkt öffnen](${s.oeffnen_url})${s.bild_url ? ` · [Screenshot](${s.bild_url})` : ''}`
        ),
        '',
      ].join('\n');
      fs.writeFileSync(path.join(zielDir, 'UEBERSICHT.md'), uebersichtMd, 'utf8');

      // Staging aufräumen
      fs.rmSync(workDir, { recursive: true, force: true });

      const eintrag = {
        id: dokId,
        titel,
        kategorie: kategorieName,
        kategorie_slug: kategorieSlug,
        typ: meta.typ,
        dateiname: meta.cleanName,
        ordner_relativ: ordnerRel,
        zusammenfassung,
        schlagworte,
        seiten_anzahl: seitenIndex.length,
        chunks_anzahl: chunks.length,
        oeffnen_url: basisAnsichtUrl,
        original_url: basisDateiUrl,
        seiten: seitenIndex,
        abgelegt_am: new Date().toISOString(),
      };

      const kat = loadKatalog();
      const vorhIdx = kat.dokumente.findIndex((d) => d.id === dokId);
      if (vorhIdx >= 0) kat.dokumente[vorhIdx] = eintrag;
      else kat.dokumente.unshift(eintrag);
      saveKatalog(kat);

      return sendJson(res, 201, { dokument: eintrag, chunks });
    }

    return sendJson(res, 404, { fehler: `Unbekannter Endpunkt: ${m} ${p}` });
  } catch (err) {
    console.error('Fehler in wissen-ablage:', err);
    return sendJson(res, 500, { fehler: err.message || 'Interner Fehler' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`wissen-ablage läuft auf Port ${PORT} (PUBLIC_BASE_URL=${PUBLIC_BASE_URL})`);
});
