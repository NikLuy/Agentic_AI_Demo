'use strict';

// Importiert die lokalen Sonnenhof-Credentials (aus Umgebungsvariablen / .env)
// sowie alle Workflows in die laufende/lokale n8n-Datenbank.
//
// Aufruf (nachdem unter http://localhost:5678 das Owner-Konto angelegt wurde):
//   docker compose --profile setup run --rm n8n-setup

const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const TEMP_CRED_FILE = '/tmp/sonnenhof-credentials.json';
const WORKFLOWS_DIR = '/seed/workflows';

const requiredVars = [
  'N8N_ENCRYPTION_KEY',
  'DB_N8N_LESEN_PASSWORT',
  'DB_N8N_SCHREIBEN_PASSWORT',
  'API_KEY',
  'MAIL_PW_BESTELLUNG',
];

const missing = requiredVars.filter((name) => !process.env[name]);
if (missing.length > 0) {
  console.error('Fehlende Umgebungsvariablen:', missing.join(', '));
  console.error('Bitte zuerst ".env.example" nach ".env" kopieren (cp .env.example .env).');
  process.exit(1);
}

const anthropicKey = (process.env.ANTHROPIC_API_KEY || '').trim();

const credentials = [
  {
    id: 'myuuUtaqSrvo2r1i',
    name: 'Sonnenhof MySQL (lesen)',
    type: 'mySql',
    data: {
      host: 'sonnenhof-db',
      database: 'sonnenhof',
      user: 'n8n_lesen',
      password: process.env.DB_N8N_LESEN_PASSWORT,
      port: 3306,
      connectTimeout: 10000,
      ssl: false,
    },
  },
  {
    id: 'vjX8iqsT3qplXsqG',
    name: 'Sonnenhof MySQL (schreiben)',
    type: 'mySql',
    data: {
      host: 'sonnenhof-db',
      database: 'sonnenhof',
      user: 'n8n_schreiben',
      password: process.env.DB_N8N_SCHREIBEN_PASSWORT,
      port: 3306,
      connectTimeout: 10000,
      ssl: false,
    },
  },
  {
    id: 'd4yZ3ZSXhe6eca6y',
    name: 'Sonnenhof Webshop-API',
    type: 'httpHeaderAuth',
    data: {
      name: 'X-API-Key',
      value: process.env.API_KEY,
    },
  },
  {
    id: 'AGP2vyDIznw9AT71',
    name: 'Sonnenhof Mail SMTP (bestellung)',
    type: 'smtp',
    data: {
      user: 'bestellung@sonnenhof.local',
      password: process.env.MAIL_PW_BESTELLUNG,
      host: 'sonnenhof-mail',
      port: 3025,
      secure: false,
      disableStartTls: true,
      hostName: '',
    },
  },
  {
    id: 'qnNhlijAkxjw27gM',
    name: 'Sonnenhof Mail IMAP (bestellung)',
    type: 'imap',
    data: {
      user: 'bestellung@sonnenhof.local',
      password: process.env.MAIL_PW_BESTELLUNG,
      host: 'sonnenhof-mail',
      port: 3143,
      secure: false,
      allowUnauthorizedCerts: true,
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
    const combined = `${res.stdout || ''}\n${res.stderr || ''}`;
    if (/Failed to find owner/i.test(combined)) {
      console.error('\nHinweis: In n8n wurde noch kein Owner-Konto eingerichtet.');
      console.error('Bitte zuerst http://localhost:5678 im Browser öffnen, das lokale Konto anlegen');
      console.error('und anschliessend diesen Import-Befehl erneut ausführen.\n');
    }
    process.exit(res.status || 1);
  }
}

try {
  console.log('1/2 Importiere Sonnenhof-Credentials ...');
  fs.writeFileSync(TEMP_CRED_FILE, JSON.stringify(credentials, null, 2), { mode: 0o600 });
  runN8n(['import:credentials', `--input=${TEMP_CRED_FILE}`]);
} finally {
  if (fs.existsSync(TEMP_CRED_FILE)) {
    fs.unlinkSync(TEMP_CRED_FILE);
  }
}

console.log('\n2/2 Importiere Sonnenhof-Workflows ...');
runN8n(['import:workflow', '--separate', `--input=${WORKFLOWS_DIR}`]);

console.log('\n=== Setup abgeschlossen ===');
console.log('Alle 5 Workflows und 6 Credentials wurden importiert.');
console.log('Nächste Schritte:');
console.log('  1. n8n im Browser aktualisieren (F5): http://localhost:5678');
if (!anthropicKey) {
  console.log('  2. Für den E-Mail-Agenten & Mitarbeiter-Chat: unter Credentials -> "Anthropic account" deinen API-Key eintragen.');
  console.log('  3. Die Workflows "Postfach-Eingang", "Mail verarbeiten" und "Mitarbeiter-Chat" aktivieren.');
} else {
  console.log('  2. Die Workflows "Postfach-Eingang", "Mail verarbeiten" und "Mitarbeiter-Chat" aktivieren.');
}
console.log('  Test-Workflow "Sonnenhof Datenquellen Test" funktioniert sofort auch ohne Anthropic API-Key.\n');
