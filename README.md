# Agentic AI & n8n – Lokale Szenarien

Jedes Szenario liegt in einem eigenen Ordner mit eigenem Docker-Stack, eigener `.env` und eigener README.
Die Szenarien belegen unterschiedliche Ports und können gleichzeitig laufen.

| Szenario | Inhalt | n8n | Weitere Dienste |
|---|---|---|---|
| [SzenarioSonnenhof](SzenarioSonnenhof/README.md) | Bäckerei Sonnenhof: vom deterministischen Workflow zum Human-in-the-Loop-E-Mail-Agenten (MySQL, REST-API, Mailserver, Webmail). Enthält auch die Demodaten «Trafostation ins Landschaftsbild». | http://localhost:5678 | API :8080, Webmail :8081, MySQL :3306 |
| [SzenarioWebseite](SzenarioWebseite/README.md) | Wetter-Website: n8n holt das Wetter der nächsten 3 Tage (Open-Meteo), Claude schreibt pro Tag einen witzigen Kommentar, die statische Seite wird per FTP hochgeladen. | http://localhost:5680 | Website :8090 |

## Start

```bash
cd SzenarioSonnenhof        # oder: cd SzenarioWebseite
cp .env.example .env        # Werte eintragen, z. B. ANTHROPIC_API_KEY
docker compose up -d --build
```

Die weiteren Schritte (Owner-Konto anlegen, Workflows importieren) stehen in der README des jeweiligen Szenarios.
