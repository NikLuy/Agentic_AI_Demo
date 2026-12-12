'use strict';

// Importiert die Credentials (aus Umgebungsvariablen / .env) sowie alle Workflows
// des Szenarios «Wissensdatenbank» in die lokale n8n-Instanz.
//
// Aufruf (nachdem unter http://localhost:5682 das Owner-Konto angelegt wurde):
//   docker compose --profile setup run --rm n8n-setup

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TEMP_CRED_FILE = '/tmp/wissen-credentials.json';
const TEMP_WF_DIR = '/tmp/wissen-workflows';
const WORKFLOWS_DIR = '/seed/workflows';

const fehlend = ['N8N_ENCRYPTION_KEY', 'WISSEN_API_KEY'].filter((n) => !process.env[n]);
if (fehlend.length > 0) {
  console.error('Fehlende Umgebungsvariablen:', fehlend.join(', '));
  console.error('Bitte zuerst ".env.example" nach ".env" kopieren (cp .env.example .env).');
  process.exit(1);
}

const ollamaUrl = (process.env.OLLAMA_BASE_URL || 'http://192.168.1.182:11434').trim().replace(/\/+$/, '');
const anthropicKey = (process.env.ANTHROPIC_API_KEY || '').trim();

const credentials = [
  {
    id: 'wsnOllamaLocal01',
    name: 'Wissen LocalAI Ollama',
    type: 'ollamaApi',
    data: {
      baseUrl: ollamaUrl,
      apiKey: '',
    },
  },
  {
    id: 'wsnQdrantLocal01',
    name: 'Wissen Qdrant',
    type: 'qdrantApi',
    data: {
      qdrantUrl: 'http://wissen-qdrant:6333',
      apiKey: '',
    },
  },
  {
    id: 'wsnAblageApi0001',
    name: 'Wissen Ablage-API',
    type: 'httpHeaderAuth',
    data: {
      name: 'X-API-Key',
      value: process.env.WISSEN_API_KEY,
    },
  },
  {
    id: 'tm4Yc4oJCIs8hfkK',
    name: 'Anthropic account',
    type: 'anthropicApi',
    data: {
      apiKey: anthropicKey,
      url: 'https://api.anthropic.com',
      header: false,
      headerName: '',
      headerValue: '',
    },
  },
];

function runN8n(args) {
  const res = spawnSync('n8n', args, { encoding: 'utf8' });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  if (res.status !== 0) {
    if (/Failed to find owner/i.test(`${res.stdout || ''}\n${res.stderr || ''}`)) {
      console.error('\nHinweis: Bitte zuerst http://localhost:5682 öffnen, das lokale Konto anlegen');
      console.error('und danach diesen Befehl erneut ausführen.\n');
    }
    process.exit(res.status || 1);
  }
}

try {
  console.log('1/2 Importiere Wissensdatenbank-Credentials ...');
  fs.writeFileSync(TEMP_CRED_FILE, JSON.stringify(credentials, null, 2), { mode: 0o600 });
  runN8n(['import:credentials', `--input=${TEMP_CRED_FILE}`]);
} finally {
  if (fs.existsSync(TEMP_CRED_FILE)) fs.unlinkSync(TEMP_CRED_FILE);
}

const files = fs.existsSync(WORKFLOWS_DIR)
  ? fs.readdirSync(WORKFLOWS_DIR).filter((f) => f.endsWith('.json'))
  : [];

if (files.length > 0) {
  fs.mkdirSync(TEMP_WF_DIR, { recursive: true });
  try {
    for (const f of files) {
      const raw = fs.readFileSync(path.join(WORKFLOWS_DIR, f), 'utf8');
      const adapted = raw.replace(/http:\/\/192\.168\.1\.182:11434/g, ollamaUrl);
      fs.writeFileSync(path.join(TEMP_WF_DIR, f), adapted, 'utf8');
    }
    console.log(`\n2/2 Importiere ${files.length} Workflow(s) ...`);
    runN8n(['import:workflow', '--separate', `--input=${TEMP_WF_DIR}`]);
  } finally {
    fs.rmSync(TEMP_WF_DIR, { recursive: true, force: true });
  }
}

console.log('\n=== Setup abgeschlossen ===');
console.log('  n8n im Browser aktualisieren (F5): http://localhost:5682');
console.log('  Alle 3 Workflows («Dokument hochladen», «KI-Chat», «MCP-Server») aktivieren.\n');
