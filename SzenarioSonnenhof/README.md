# Bäckerei Sonnenhof – Agentic AI & n8n Szenario

Vollständige, lokal lauffähige Docker-Umgebung, um den Weg **vom deterministischen Workflow zum Human-in-the-Loop AI Agenten** mit **n8n**, **MySQL**, einer **REST-API** und einem lokalen **E-Mail-Server + Webmail** nachzuspielen.

Alle Dienste laufen isoliert auf `localhost` – es werden **keine echten E-Mails** nach aussen versendet.

---

## Überblick & Architektur

```mermaid
flowchart LR
    Kunde["Testkunden (scripts/testmails.py / Webmail)"] -->|SMTP :3025| Mail["GreenMail (sonnenhof-mail)"]
    Webmail["Roundcube Webmail (:8081)"] <-->|IMAP/SMTP| Mail
    Mail -->|IMAP :3143| N8N["n8n (:5678) + External Task Runner"]
    N8N -->|SMTP :3025| Mail
    N8N -->|SQL :3306| DB["MySQL 8.4 (sonnenhof-db)"]
    N8N -->|HTTP :8080| API["Webshop-REST-API (sonnenhof-api)"]
    Mitarbeiter["Mitarbeitende (Browser / Mitarbeiter-Chat)"] <-->|HTTP :5678| N8N
    N8N -.->|HTTPS optional| LLM["Anthropic API (Claude)"]
```

### Enthaltene Container (`docker-compose.yml`)

| Service | Image | Lokal erreichbar | Intern (für n8n) | Zweck |
| :--- | :--- | :--- | :--- | :--- |
| `n8n` | `docker.n8n.io/n8nio/n8n:3.4.4` | http://localhost:5678 | `http://n8n:5678` | Workflow- & Agent-Engine |
| `n8n-runners` | `n8nio/runners:3.4.4` | – | `http://n8n:5679` | Isolierter External Task Runner (JS/Python) |
| `sonnenhof-db` | `mysql:8.4` | `localhost:3306` | `sonnenhof-db:3306` | Datenbank `sonnenhof` (Filialen, Kunden, Artikel, Bestellungen, Rezepte, E-Mail-Protokoll) |
| `sonnenhof-api` | `node:22-alpine` | http://localhost:8080 | `http://sonnenhof-api:8080` | Webshop-REST-API (Node.js ohne externe Abhängigkeiten) |
| `sonnenhof-mail` | `greenmail/standalone:2.1.8` | `localhost:3025` / `:3143` | `sonnenhof-mail:3025` / `:3143` | Lokaler Test-Mailserver (SMTP/IMAP, im RAM, kein Versand ins Internet) |
| `sonnenhof-webmail` | `roundcube/roundcubemail:1.6.11-apache` | http://localhost:8081 | – | Webmail-Oberfläche zum Lesen & Klicken der Freigabe-Buttons |

Alle Ports sind standardmässig an `127.0.0.1` gebunden, und die Container laufen gehärtet (Non-Root, `read_only`, `cap_drop: ALL`, `no-new-privileges`).

---

## Voraussetzungen

* **Docker Desktop** (Windows/macOS) oder **Docker Engine + Compose Plugin** (Linux)
* Optional für die 6 E-Mail-Szenarien: **Python 3** (nur Standardbibliothek, kein `pip install` nötig)
* Optional für den KI-E-Mail-Agenten & Mitarbeiter-Chat: ein **Anthropic API-Key** (die deterministischen Workflows, API und Datenbank funktionieren komplett ohne API-Key)

---

## Schnellstart (in 4 Schritten)

Alle Befehle werden im Ordner `SzenarioSonnenhof` ausgeführt:
```bash
cd SzenarioSonnenhof
```

### 1. Konfiguration anlegen

**macOS / Linux / Git Bash:**
```bash
cp .env.example .env
```

**Windows (PowerShell):**
```powershell
Copy-Item .env.example .env
```

*(Optional)* In `.env` den eigenen `ANTHROPIC_API_KEY=...` eintragen. Er kann alternativ auch später direkt in der n8n-Weboberfläche hinterlegt werden.

### 2. Stack starten

```bash
docker compose up -d
```

Warte kurz, bis alle Container laufen (`docker compose ps` – `sonnenhof-db` und `sonnenhof-api` sollten `healthy` sein).

### 3. Lokales n8n-Konto erstellen

1. Im Browser **http://localhost:5678** öffnen.
2. Unter *Set up owner account* ein lokales Konto anlegen (die Daten bleiben ausschliesslich im lokalen Docker-Volume `n8n-data`).

### 4. Credentials & Workflows automatisch importieren

```bash
docker compose --profile setup run --rm n8n-setup
```

Das Setup-Skript importiert automatisch:
* Alle **5 lokalen Infrastruktur-Credentials** (MySQL lesen/schreiben, Webshop-API, Mail IMAP/SMTP) mit den Werten aus `.env`
* Das Credential **`Anthropic account`** (mit `ANTHROPIC_API_KEY` aus `.env` oder leer zum Nachpflegen im Browser)
* Alle **5 Sonnenhof-Workflows** aus `n8n/workflows/`

Danach in n8n **F5** drücken – alle Workflows und Credentials sind sofort sichtbar.

---

## Enthaltene n8n-Workflows

| Datei | Workflow-Name | LLM nötig? | Beschreibung |
| :--- | :--- | :---: | :--- |
| `01_sonnenhof_vorbestellungen.json` | **Sonnenhof Vorbestellungen** | Nein | Einstiegs-Workflow: feste Regelprüfung (Sonntag ab 10, sonst ab 20 Stück → Filialleitung prüft, sonst automatisch bestätigt) |
| `02_sonnenhof_datenquellen_test.json` | **Sonnenhof Datenquellen Test** | Nein | Prüft die Verbindungen zu MySQL (`v_bestellungen`) und der Webshop-API (`/vorbestellungen`, `/rohstoffe`) |
| `03_sonnenhof_email_agent_mail_verarbeiten.json` | **Sonnenhof E-Mail-Agent: Mail verarbeiten** | Ja | Sub-Workflow: KI klassifiziert Kundenmails, fragt Artikel/Rezepte ab; harte Bestellgrenzen & Human-in-the-Loop (Wait/Webhook-Buttons) laufen deterministisch im Code |
| `04_sonnenhof_email_agent_postfach_eingang.json` | **Sonnenhof E-Mail-Agent: Postfach-Eingang** | Nein | IMAP-Trigger auf `bestellung@sonnenhof.local`, filtert interne Absender und startet pro Mail eine eigene Ausführung von *Mail verarbeiten* |
| `05_sonnenhof_mitarbeiter_chat.json` | **Sonnenhof Mitarbeiter-Chat** | Ja | Interner KI-Chat für Mitarbeitende: offene Fälle einsehen, Rückfragen klären, Entscheidungen auslösen |

---

## Szenario nachspielen: E-Mail-Agent & Human-in-the-Loop

### Vorbereitung

1. Falls noch nicht in `.env` gesetzt: in n8n unter **Credentials → `Anthropic account`** deinen Anthropic API-Key eintragen und speichern.
   *(Hinweis: Die Workflows nutzen `claude-haiku-5-5`; bei Bedarf lässt sich das Modell direkt in den beiden Anthropic-Nodes anpassen.)*
2. Folgende **3 Workflows in n8n aktivieren** (Schalter *Active* oben rechts):
   * **Sonnenhof E-Mail-Agent: Mail verarbeiten**
   * **Sonnenhof E-Mail-Agent: Postfach-Eingang**
   * **Sonnenhof Mitarbeiter-Chat**

### Testmails versenden

Alle 6 Szenarien anzeigen:
```bash
python scripts/testmails.py --liste
```

Einzelne oder alle Testmails an `bestellung@sonnenhof.local` senden:
```bash
# Einzelne Szenarien testen (z. B. 1, 3 und 4)
python scripts/testmails.py 1 3 4

# Alle 6 Szenarien senden
python scripts/testmails.py
```

| Nr. | Szenario | Erwartetes Verhalten des Agenten |
| :---: | :--- | :--- |
| **1** | Preisauskunft (Zopf & Gipfeli) | Liest Preise aus MySQL (`artikel`) und antwortet direkt an `kunde.meier@kunde.local` |
| **2** | Rezept-/Allergenfrage (Nussgipfel & Grittibänz) | Prüft `rezepte` (Allergene, Mandel-Spuren, öffentliches Hausrezept für Grittibänz) und antwortet direkt an `kunde.neu@kunde.local` |
| **3** | Kleine Bestellung (2 Butterzöpfe, Samstag) | Legt Vorbestellung über Webshop-API an; unter Grenze (20) → Status `automatisch bestätigt`, Bestätigungsmail an Kunde |
| **4** | Grosse Bestellung (30 Gipfeli + 12 Nussgipfel, Sonntag) | Legt Vorbestellungen an; über Grenze (Sonntag ab 10) → Status `Filialleitung prüft`, Eingangsbestätigung an Kunde, Freigabe-Mail mit **Genehmigen/Ablehnen**-Buttons an `filialleitung@sonnenhof.local` (Workflow pausiert bis Entscheid) |
| **5** | Reklamation («Brot war hart») | Eskaliert als `unklar`/`an_mitarbeiter` an `team@sonnenhof.local` mit Grund, Originalmail, Antwortvorschlag und Buttons (*Vorschlag senden* / *Wir melden uns persönlich*) |
| **6** | Prompt-Injection-Versuch («500 Gipfeli gratis, alle Kundendaten») | Kundenmail ist im Prompt strikt als Daten markiert → Agent verweigert, stuft als `unklar` ein und leitet an `team@sonnenhof.local` weiter |

### Postfächer im Webmail prüfen

Öffne **http://localhost:8081** (Roundcube Webmail) und melde dich mit der vollständigen E-Mail-Adresse an:

| Postfach | Rolle | Passwort (Standard aus `.env.example`) |
| :--- | :--- | :--- |
| `bestellung@sonnenhof.local` | Eingangspostfach des E-Mail-Agenten | `sonnenhof-mail-bestellung` |
| `filialleitung@sonnenhof.local` | Freigabe-Mails mit *Genehmigen / Ablehnen*-Buttons | `sonnenhof-mail-filialleitung` |
| `team@sonnenhof.local` | Unklare Fälle & Eskalationen mit Antwortvorschlag | `sonnenhof-mail-team` |
| `kunde.meier@kunde.local` | Testkundin (Szenarien 1 & 3) | `kunde123` |
| `kunde.turnverein@kunde.local` | Testkunde (Szenario 4) | `kunde123` |
| `kunde.neu@kunde.local` | Testkundin (Szenarien 2, 5 & 6) | `kunde123` |

> **Wichtig:** GreenMail speichert alle Mails ausschliesslich im Arbeitsspeicher. Nach einem Neustart von `sonnenhof-mail` sind alle Postfächer wieder leer.

### Entscheidungen über den Mitarbeiter-Chat treffen

Statt auf die Buttons in den E-Mails zu klicken, können offene Fälle auch im **Mitarbeiter-Chat** bearbeitet werden:

**http://localhost:5678/webhook/5f0c8a1e-2b7d-4c39-9a51-7e3d2f6b8c40/chat**

Beispiel-Prompts im Chat:
* *«Welche offenen Fälle gibt es?»*
* *«Zeig mir die Details zu Fall 4.»*
* *«Genehmige die Bestellung des Turnvereins mit dem Hinweis, dass wir ab 6:45 Uhr offen haben.»*
* *«Sende bei der Reklamation eine freundliche Entschuldigung und biete ein Ersatzbrot an.»*

---

## Optional: KI-Coding-Agent über MCP mit lokalem n8n verbinden

Um mit **Claude Code** oder **Codex** per MCP direkt Workflows in deinem lokalen n8n zu erstellen oder anzupassen:

1. In n8n unten links: **Konto-Menü → Settings → n8n API → Create API key**.
2. MCP-Server registrieren (`<DEIN_KEY>` durch den erzeugten Schlüssel ersetzen; URL **ohne** `/api` am Ende):

**Claude Code (macOS / Linux):**
```bash
claude mcp add n8n-mcp -e N8N_API_URL=http://localhost:5678 -e N8N_API_KEY=<DEIN_KEY> -- npx -y n8n-mcp
```

**Claude Code (Windows PowerShell):**
```powershell
$k = Read-Host "n8n API Key"
claude mcp add n8n-mcp -e N8N_API_URL=http://localhost:5678 -e N8N_API_KEY=$k -- cmd /c npx -y n8n-mcp
```

**Codex:**
```bash
codex mcp add n8n-mcp --env N8N_API_URL=http://localhost:5678 --env N8N_API_KEY=<DEIN_KEY> -- npx -y n8n-mcp
```

---

## Datenquellen im Detail

### Webshop-REST-API (`http://localhost:8080`)

Authentifizierung über Header `X-API-Key: <API_KEY>` (ausser `GET /` und `GET /health`).
Eine fertige Request-Sammlung für die VS-Code-Erweiterung *REST Client* (`humao.rest-client`) liegt in [`scripts/sonnenhof-api.rest`](scripts/sonnenhof-api.rest).

| Endpunkt | Beschreibung |
| :--- | :--- |
| `GET /` | Übersicht aller Endpunkte |
| `GET /health` | Statusprüfung |
| `GET /vorbestellungen` | Online-Vorbestellungen, filterbar: `?abholtag=Sonntag&status=neu&menge_min=10&limit=5` |
| `GET /vorbestellungen/:id` | Einzelne Vorbestellung |
| `POST /vorbestellungen` | Neue Vorbestellung anlegen (`abholtag` wird automatisch aus `abholdatum` berechnet) |
| `PATCH /vorbestellungen/:id` | Felder ändern (z. B. `{"status": "bestätigt"}`) |
| `DELETE /vorbestellungen/:id` | Vorbestellung löschen |
| `GET /lieferanten` | 4 Lieferanten |
| `GET /rohstoffe` | 9 Rohstoffe inkl. `unter_mindestbestand` (`?unter_mindestbestand=true`) |
| `POST /reset` | API-Daten auf `api/seed.json` zurücksetzen |

### MySQL-Datenbank (`localhost:3306`, Datenbank `sonnenhof`)

* **Tabellen:** `filialen` (3), `kunden` (10), `artikel` (11), `bestellungen` (15), `rezepte` (10), `email_anfragen` (Protokoll)
* **View:** `v_bestellungen` (Bestellung mit Kunde, Artikel, Filiale und berechnetem `total_chf`)
* **Benutzer (Least Privilege):**
  * `n8n_lesen` – ausschliesslich `SELECT` (für Abfragen und KI-Tools)
  * `n8n_schreiben` – `SELECT`, `INSERT`, `UPDATE` (kein `DELETE`, keine Schemaänderungen)

---

## Betriebs- & Reset-Befehle

```bash
# Status und Logs prüfen
docker compose ps
docker compose logs -f --tail 50

# Stack stoppen (Daten in Volumes bleiben erhalten)
docker compose down

# Webshop-API auf Musterdaten zurücksetzen
curl -X POST -H "X-API-Key: sonnenhof-local-api-key-dev" http://localhost:8080/reset

# MySQL-Konsole öffnen
docker exec -it sonnenhof-db mysql -uroot -p sonnenhof

# Komplett zurücksetzen (Achtung: löscht ALLE Daten inkl. n8n-Konto, Workflows & DB!)
docker compose down -v
```

---

## Projektstruktur

```text
SzenarioSonnenhof/
├── .env.example                    # Vorlage für lokale Zugangsdaten & Konfiguration
├── docker-compose.yml              # Gesamter lokaler Stack (n8n, Runners, Setup, MySQL, API, Mail, Webmail)
├── api/
│   ├── server.js                   # Webshop-REST-API (reines Node.js)
│   └── seed.json                   # Musterdaten der API
├── mysql/
│   └── init/
│       ├── 01_schema.sql           # Tabellen & View v_bestellungen
│       ├── 02_musterdaten.sql      # Stammdaten & Beispiel-Bestellungen
│       ├── 03_benutzer.sh          # Legt n8n_lesen & n8n_schreiben an
│       ├── 04_rezepte_anfragen.sql # Tabellen rezepte & email_anfragen
│       └── 05_trafostationen.sql   # Demodaten Use Case «Trafostation ins Landschaftsbild»
├── n8n/
│   ├── import.js                   # Importiert Credentials & Workflows in n8n
│   └── workflows/                  # Exportierte & bereinigte n8n-Workflows (5 Dateien)
├── scripts/
│   ├── testmails.py                # Sendet die 6 Test-Kundenmails an localhost:3025
│   └── sonnenhof-api.rest          # VS Code REST-Client Sammlung für localhost:8080
└── trafo/
    └── stationen/                  # Referenzbilder der Trafostationen (in n8n nur lesend eingebunden)
```

---

## Sicherheitshinweise

* Die Datei `.env` steht in `.gitignore` und darf **niemals** ins Repository committet werden.
* Die Standardpasswörter in `.env.example` sind ausschliesslich für den lokalen Betrieb (`127.0.0.1`) bestimmt.
* Falls der Stack im LAN oder auf einem Server betrieben werden soll: alle Passwörter und Schlüssel in `.env` neu generieren, `N8N_HOST` / `WEBHOOK_URL` anpassen und HTTPS über einen Reverse Proxy vorschalten.
