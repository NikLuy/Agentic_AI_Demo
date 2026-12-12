'use strict';

// Importiert die Credentials (aus .env) und den Workflow in die lokale n8n-Instanz.
//   docker compose --profile setup run --rm n8n-setup
// Vorher unter http://localhost:5680 das lokale Owner-Konto anlegen.

const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const TEMP_CRED_FILE = '/tmp/wetter-credentials.json';
const WORKFLOWS_DIR = '/seed/workflows';

const fehlend = ['N8N_ENCRYPTION_KEY', 'FTP_PASSWORT'].filter((n) => !process.env[n]);
if (fehlend.length > 0) {
  console.error('Fehlende Umgebungsvariablen:', fehlend.join(', '));
  console.error('Bitte zuerst ".env.example" nach ".env" kopieren (cp .env.example .env).');
  process.exit(1);
}

const anthropicKey = (process.env.ANTHROPIC_API_KEY || '').trim();

const credentials = [
  {
    id: 'wtrAnthropic0001',
    name: 'Wetter Anthropic (Claude)',
    type: 'anthropicApi',
    data: { apiKey: anthropicKey, url: 'https://api.anthropic.com', header: false, headerName: '', headerValue: '' },
  },
  {
    id: 'wtrFtpWebhost001',
    name: 'Wetter Webhost FTP',
    type: 'ftp',
    data: { host: 'webhoster', port: 21, username: 'webseite', password: process.env.FTP_PASSWORT },
  },
];

function runN8n(args) {
  const res = spawnSync('n8n', args, { encoding: 'utf8' });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  if (res.status !== 0) {
    if (/Failed to find owner/i.test(`${res.stdout}\n${res.stderr}`)) {
      console.error('\nHinweis: Bitte zuerst http://localhost:5680 öffnen, das lokale Konto anlegen');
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

console.log('\n2/2 Importiere Workflow ...');
runN8n(['import:workflow', '--separate', `--input=${WORKFLOWS_DIR}`]);

console.log('\n=== Setup abgeschlossen ===');
console.log('  1. n8n im Browser aktualisieren (F5): http://localhost:5680');
if (!anthropicKey) {
  console.log('  2. ANTHROPIC_API_KEY fehlt: unter Credentials -> "Wetter Anthropic (Claude)" eintragen.');
  console.log('     (Ohne Schlüssel läuft der Workflow trotzdem – mit Standard-Kommentaren.)');
}
console.log('  -> Workflow "Wetter-Website aktualisieren" öffnen, "Execute workflow" klicken,');
console.log('     danach http://localhost:8090 ansehen. Für den Zeitplan den Workflow aktivieren.\n');
