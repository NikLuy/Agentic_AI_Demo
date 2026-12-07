// Sonnenhof Webshop-API: kleine REST-API ohne externe Abhängigkeiten.
// Daten liegen in DATA_FILE (JSON) und werden beim ersten Start aus seed.json erzeugt.
//
// Auth: Header "X-API-Key: <API_KEY>" für alles ausser GET / und GET /health.

'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const PORT = Number(process.env.PORT || 8080);
const DATA_FILE = process.env.DATA_FILE || '/data/db.json';
const API_KEY = process.env.API_KEY || '';
const SEED_FILE = path.join(__dirname, 'seed.json');

const WOCHENTAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const STATUS = ['neu', 'automatisch bestätigt', 'Filialleitung prüft', 'bestätigt', 'abgeholt', 'storniert'];

function loadSeed() {
  return JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
}

function load() {
  if (!fs.existsSync(DATA_FILE)) save(loadSeed());
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function save(db) {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

function send(res, code, body) {
  const json = JSON.stringify(body, null, 2);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(json);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 100_000) { reject(new Error('Body zu gross')); req.destroy(); }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch { reject(new Error('Ungültiges JSON')); }
    });
    req.on('error', reject);
  });
}

function wochentag(datum) {
  const d = new Date(datum + 'T12:00:00');
  return Number.isNaN(d.getTime()) ? null : WOCHENTAGE[d.getDay()];
}

// Filtert eine Liste anhand von Query-Parametern, die als Feldnamen existieren.
function filtern(liste, params) {
  let out = liste;
  for (const [k, v] of params) {
    if (['limit', 'sort'].includes(k)) continue;
    if (k === 'menge_min') { out = out.filter((x) => x.menge >= Number(v)); continue; }
    if (k === 'menge_max') { out = out.filter((x) => x.menge <= Number(v)); continue; }
    out = out.filter((x) => k in x && String(x[k]).toLowerCase() === String(v).toLowerCase());
  }
  if (params.get('limit')) out = out.slice(0, Number(params.get('limit')));
  return out;
}

const DOKU = {
  name: 'Sonnenhof Webshop-API',
  version: '1.0.0',
  auth: 'Header X-API-Key (ausser GET / und GET /health)',
  endpunkte: {
    'GET /health': 'Statusprüfung',
    'GET /vorbestellungen': 'Online-Vorbestellungen; Filter z. B. ?abholtag=Sonntag&status=neu&menge_min=10&limit=5',
    'GET /vorbestellungen/:id': 'Eine Vorbestellung',
    'POST /vorbestellungen': 'Neue Vorbestellung {kunde, email, artikel, menge, abholdatum (YYYY-MM-DD), filiale, bemerkung?, status?, kanal?}',
    'PATCH /vorbestellungen/:id': 'Felder ändern, z. B. {status: "bestätigt"}',
    'DELETE /vorbestellungen/:id': 'Vorbestellung löschen',
    'GET /lieferanten': 'Lieferanten',
    'GET /rohstoffe': 'Rohstoffe mit Lagerbestand; Filter z. B. ?unter_mindestbestand=true',
    'POST /reset': 'Alle Daten auf Musterdaten zurücksetzen',
  },
  status_werte: STATUS,
};

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const teile = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
  const [ressource, id] = teile;
  const m = req.method;

  if (m === 'GET' && teile.length === 0) return send(res, 200, DOKU);
  if (m === 'GET' && ressource === 'health') return send(res, 200, { ok: true, zeit: new Date().toISOString() });

  if (!API_KEY || req.headers['x-api-key'] !== API_KEY) {
    return send(res, 401, { fehler: 'Nicht autorisiert: Header X-API-Key fehlt oder ist falsch' });
  }

  const db = load();

  if (ressource === 'reset' && m === 'POST') {
    save(loadSeed());
    return send(res, 200, { ok: true, meldung: 'Musterdaten wiederhergestellt' });
  }

  if (ressource === 'lieferanten' && m === 'GET') {
    if (id) {
      const l = db.lieferanten.find((x) => x.id === Number(id));
      return l ? send(res, 200, l) : send(res, 404, { fehler: 'Lieferant nicht gefunden' });
    }
    return send(res, 200, filtern(db.lieferanten, url.searchParams));
  }

  if (ressource === 'rohstoffe' && m === 'GET') {
    let liste = db.rohstoffe.map((r) => ({ ...r, unter_mindestbestand: r.bestand < r.mindestbestand }));
    if (id) {
      const r = liste.find((x) => x.id === Number(id));
      return r ? send(res, 200, r) : send(res, 404, { fehler: 'Rohstoff nicht gefunden' });
    }
    return send(res, 200, filtern(liste, url.searchParams));
  }

  if (ressource === 'vorbestellungen') {
    if (m === 'GET' && !id) {
      const liste = filtern(db.vorbestellungen, url.searchParams);
      return send(res, 200, liste);
    }
    const idx = id ? db.vorbestellungen.findIndex((x) => x.id === Number(id)) : -1;

    if (m === 'GET') {
      return idx >= 0 ? send(res, 200, db.vorbestellungen[idx]) : send(res, 404, { fehler: 'Vorbestellung nicht gefunden' });
    }

    if (m === 'POST' && !id) {
      const b = await readBody(req);
      const fehlt = ['kunde', 'artikel', 'menge', 'abholdatum'].filter((f) => b[f] === undefined || b[f] === '');
      if (fehlt.length) return send(res, 400, { fehler: 'Pflichtfelder fehlen', felder: fehlt });
      const tag = wochentag(b.abholdatum);
      if (!tag) return send(res, 400, { fehler: 'abholdatum muss YYYY-MM-DD sein' });
      if (!Number.isInteger(Number(b.menge)) || Number(b.menge) < 1) return send(res, 400, { fehler: 'menge muss eine ganze Zahl ≥ 1 sein' });
      if (b.status !== undefined && !STATUS.includes(b.status)) return send(res, 400, { fehler: 'Ungültiger status', erlaubt: STATUS });
      const neu = {
        id: db.vorbestellungen.reduce((max, x) => Math.max(max, x.id), 1000) + 1,
        kunde: String(b.kunde),
        email: b.email ? String(b.email) : null,
        artikel: String(b.artikel),
        menge: Number(b.menge),
        abholdatum: b.abholdatum,
        abholtag: tag,
        filiale: b.filiale ? String(b.filiale) : 'Sonnenhof Seen',
        status: b.status || 'neu',
        bemerkung: b.bemerkung ? String(b.bemerkung) : null,
        kanal: b.kanal ? String(b.kanal) : 'Webshop',
        erstellt_am: new Date().toISOString(),
      };
      db.vorbestellungen.push(neu);
      save(db);
      return send(res, 201, neu);
    }

    if (m === 'PATCH' && idx >= 0) {
      const b = await readBody(req);
      if (b.status !== undefined && !STATUS.includes(b.status)) {
        return send(res, 400, { fehler: 'Ungültiger status', erlaubt: STATUS });
      }
      const erlaubt = ['kunde', 'email', 'artikel', 'menge', 'abholdatum', 'filiale', 'status', 'bemerkung'];
      const v = db.vorbestellungen[idx];
      for (const f of erlaubt) if (b[f] !== undefined) v[f] = f === 'menge' ? Number(b[f]) : b[f];
      if (b.abholdatum !== undefined) v.abholtag = wochentag(v.abholdatum);
      v.geaendert_am = new Date().toISOString();
      save(db);
      return send(res, 200, v);
    }

    if (m === 'DELETE' && idx >= 0) {
      const [weg] = db.vorbestellungen.splice(idx, 1);
      save(db);
      return send(res, 200, { ok: true, geloescht: weg });
    }

    if (id && idx < 0) return send(res, 404, { fehler: 'Vorbestellung nicht gefunden' });
  }

  return send(res, 404, { fehler: `Unbekannter Endpunkt: ${m} ${url.pathname}` });
}

http
  .createServer((req, res) => {
    const start = Date.now();
    handle(req, res)
      .catch((e) => send(res, 400, { fehler: e.message }))
      .finally(() => console.log(`${new Date().toISOString()} ${req.method} ${req.url} ${res.statusCode} ${Date.now() - start}ms`));
  })
  .listen(PORT, () => {
    load();
    console.log(`Sonnenhof Webshop-API läuft auf Port ${PORT}`);
  });
