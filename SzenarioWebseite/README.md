# Szenario: Wetter-Website mit KI-Kommentaren

Eine statische Website zeigt das Wetter der nächsten 3 Tage, und zu jedem Tag gibt es einen witzigen Kommentar von Claude.
n8n baut die Seite automatisch neu und lädt sie **per FTP** auf den Webhoster, genau wie bei einem echten Hosting-Paket.

```
 Zeitplan 6/12/18 Uhr ─┐
 Manuell starten ──────┼─► Konfiguration ─► Wetter holen ─► Wetter      ─► Claude:    ─► Seite  ─► Upload
 Webhook (POST) ───────┘   (Ort, Modell,    (Open-Meteo)    aufbereiten    Kommentare    bauen     per FTP
                            Prompt)                                                                    │
                                                                                                       ▼
                                                    http://localhost:8090  ◄── Webhoster (FTP + Website)
```

## Container

| Container | Aufgabe | Erreichbar unter |
|---|---|---|
| `wetter-n8n` | Workflow-Automatisierung | http://localhost:5680 |
| `wetter-webhoster` | Simulierter Webhoster: FTP-Zugang + Auslieferung der Website | http://localhost:8090 |

Nach aussen gehen nur zwei Verbindungen: die **Wetterdaten** von [Open-Meteo](https://open-meteo.com/) (frei, ohne Schlüssel) und der **Claude-API-Aufruf**.
Der FTP-Server ist nur im Docker-Netz erreichbar.

## Schnellstart

```bash
cd SzenarioWebseite
cp .env.example .env                # ANTHROPIC_API_KEY eintragen
docker compose up -d --build
```

1. http://localhost:5680 öffnen und ein lokales Owner-Konto anlegen.
2. Credentials und Workflow importieren:
   ```bash
   docker compose --profile setup run --rm n8n-setup
   ```
3. In n8n den Workflow **«Wetter-Website aktualisieren»** öffnen und auf **Execute workflow** klicken.
4. http://localhost:8090 öffnen. Dort steht jetzt die Wetterseite.
5. Für automatische Updates den Workflow **aktivieren**. Er läuft dann täglich um 6, 12 und 18 Uhr.

Das Szenario läuft parallel zum Sonnenhof-Setup und belegt andere Ports.

## Auslösen

| Wie | Wann |
|---|---|
| Zeitplan | automatisch um 6, 12 und 18 Uhr (Workflow muss aktiv sein) |
| Manuell | in n8n auf «Execute workflow» klicken |
| Webhook | von aussen, z. B. per Button, Cronjob oder anderem System: `curl -X POST http://localhost:5680/webhook/wetter-aktualisieren` |

## Anpassen (Node «Konfiguration»)

| Feld | Bedeutung |
|---|---|
| `ort`, `latitude`, `longitude` | Für welchen Ort das Wetter angezeigt wird (Standard: Zürich) |
| `wetter_api_url` | Open-Meteo-Endpunkt |
| `claude_modell` | Claude-Modell (Standard: `claude-opus-5-5`) |
| `claude_systemprompt` | Ton und Regeln für die Kommentare: hier den Humor anpassen |

## Robustheit

- **Wetter-API nicht erreichbar:** Der Workflow bricht ab, und die bestehende Website bleibt unverändert. Es wird nie eine kaputte Seite hochgeladen.
- **Claude nicht erreichbar, kein Schlüssel oder ungültige Antwort:** Die Seite wird trotzdem aktualisiert, mit neutralen Standardtexten pro Wetterlage. In der Fusszeile steht dann «Standardtexte».
- **Strukturierte Ausgabe:** Claude muss JSON nach festem Schema liefern (`output_config.format`), deshalb gibt es keine Textanalyse mit regulären Ausdrücken.
- **Sicherheitsfilter:** `fallbacks: "default"` sorgt dafür, dass bei einer seltenen Ablehnung automatisch ein Ersatzmodell antwortet.
- **Upload-Reihenfolge:** Zuerst wird `wetter.json` hochgeladen, dann `index.html`.

## Kosten

Ein Durchlauf braucht etwa 1'100 Eingabe- und 300 Ausgabe-Token auf Claude Opus 5.5, also rund 1 Rappen.
Bei 3 Läufen pro Tag sind das knapp 1 Franken pro Monat.

## Auf einen echten Webhoster umstellen

In n8n unter **Credentials → «Wetter Webhost FTP»** Host, Benutzer und Passwort des echten Hosting-Pakets eintragen.
Falls der Hoster die Seite in einem Unterordner erwartet (z. B. `/public_html/`), im Node **«Upload per FTP»** den Pfad anpassen.
Für verschlüsselte Übertragung im FTP-Node das Protokoll auf **SFTP** umstellen, sofern der Hoster es anbietet.

## Reset

```bash
docker compose down -v      # löscht n8n-Daten und die hochgeladene Website
```
