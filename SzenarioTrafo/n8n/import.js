'use strict';

// Importiert die Credentials (aus .env) und – falls vorhanden – die Workflows.
//   docker compose --profile setup run --rm n8n-setup
// Vorher unter http://localhost:5681 das lokale Owner-Konto anlegen.

const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const TEMP_CRED_FILE = '/tmp/trafo-credentials.json';
const WORKFLOWS_DIR = '/seed/workflows';

const fehlend = ['N8N_ENCRYPTION_KEY', 'DB_N8N_PASSWORT'].filter((n) => !process.env[n]);
if (fehlend.length > 0) {
  console.error('Fehlende Umgebungsvariablen:', fehlend.join(', '));
  console.error('Bitte zuerst ".env.example" nach ".env" kopieren (cp .env.example .env).');
  process.exit(1);
}

const geminiKey = (process.env.GEMINI_API_KEY || '').trim();

const credentials = [
  {
    id: 'trfMySqlKatalog1',
    name: 'Trafo MySQL',
    type: 'mySql',
    data: {
      host: 'trafo-db', database: 'trafo', user: 'n8n_trafo', password: process.env.DB_N8N_PASSWORT,
      port: 3306, connectTimeout: 10000, ssl: false,
    },
  },
  {
    id: 'trfGeminiApi0001',
    name: 'Trafo Google Gemini',
    type: 'googlePalmApi',
    data: { host: 'https://generativelanguage.googleapis.com', apiKey: geminiKey },
  },
];

function runN8n(args) {
  const res = spawnSync('n8n', args, { encoding: 'utf8' });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  if (res.status !== 0) {
    if (/Failed to find owner/i.test(`${res.stdout}\n${res.stderr}`)) {
      console.error('\nHinweis: Bitte zuerst http://localhost:5681 öffnen, das lokale Konto anlegen');
      console.error('und danach diesen Befehl erneut ausführen.\n');
    }
    process.exit(res.status || 1);
  }
}

try {
  console.log('1/2 Importiere Credentials ...');
  fs.writeFileSync(TEMP_CRED_FILE, JSON.stringify(credentials, null, 2), { mode: 0o600 });
  runN8n(['import:credentials', `--input=${TEMP_CRED_FILE}`]);
} finally {
  if (fs.existsSync(TEMP_CRED_FILE)) fs.unlinkSync(TEMP_CRED_FILE);
}

const workflows = fs.existsSync(WORKFLOWS_DIR) ? fs.readdirSync(WORKFLOWS_DIR).filter((f) => f.endsWith('.json')) : [];
if (workflows.length > 0) {
  console.log(`\n2/2 Importiere ${workflows.length} Workflow(s) ...`);
  runN8n(['import:workflow', '--separate', `--input=${WORKFLOWS_DIR}`]);
} else {
  console.log('\n2/2 Noch keine Workflows in n8n/workflows/ – übersprungen.');
}

console.log('\n=== Setup abgeschlossen ===');
console.log('  n8n im Browser aktualisieren (F5): http://localhost:5681');
if (!geminiKey) console.log('  GEMINI_API_KEY fehlt: unter Credentials -> "Trafo Google Gemini" eintragen.');
console.log('');
