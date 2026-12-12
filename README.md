# Agentic AI & n8n – Lokale Szenarien

Jedes Szenario liegt in einem eigenen Ordner mit eigenem Docker-Stack, eigener `.env` und eigener README.
Die Szenarien belegen unterschiedliche Ports und können gleichzeitig laufen.

| Szenario | Inhalt | n8n | Weitere Dienste |
|---|---|---|---|
| [SzenarioSonnenhof](SzenarioSonnenhof/README.md) | Bäckerei Sonnenhof: vom deterministischen Workflow zum Human-in-the-Loop-E-Mail-Agenten (MySQL, REST-API, Mailserver, Webmail). | http://localhost:5678 | API :8080, Webmail :8081, MySQL :3306 |
| [SzenarioWebseite](SzenarioWebseite/README.md) | Wetter-Website: n8n holt das Wetter der nächsten 3 Tage (Open-Meteo), Claude schreibt pro Tag einen witzigen Kommentar, die statische Seite wird per FTP hochgeladen. | http://localhost:5680 | Website :8090 |
| [SzenarioTrafo](SzenarioTrafo/README.md) | Trafostation massstabsgetreu ins Landschaftsbild einsetzen: Messstab im Foto liefert den Massstab, KI (Gemini) setzt die Station ein. Stack + Demodaten fertig, Workflow folgt. | http://localhost:5681 | MySQL :3307 |
| [SzenarioWissensdatenbank](SzenarioWissensdatenbank/README.md) | Multimodale Wissensdatenbank für PDFs mit Screenshots, Markdown (`.md`) & Bilder: Upload-Formular, Vision-Analyse (`gemma3:4b`), strukturierte Ordnerablage (FileBrowser), Vektorsuche (Qdrant), KI-Chat mit Inline-Screenshots & `#page=N`-Seitensprung sowie MCP-Server. | http://localhost:5682 | FileBrowser :8084, Ablage :8085, Qdrant :6333 |

## Start

```bash
cd SzenarioSonnenhof        # oder: SzenarioWebseite / SzenarioTrafo
cp .env.example .env        # Werte eintragen, z. B. ANTHROPIC_API_KEY
docker compose up -d --build
```

Die weiteren Schritte (Owner-Konto anlegen, Workflows importieren) stehen in der README des jeweiligen Szenarios.
