# Szenario: Wissensdatenbank mit Screenshot-Analyse, PDF-Seitensprung & lokaler KI

Multimodale Wissensdatenbank für **PDF-Anleitungen mit vielen Screenshots**, **Markdown-Dokumente (`.md`)** und **einzelne Bilder** – komplett betrieben mit **n8n**, **Qdrant**, **FileBrowser** und der eigenen lokalen Dual-GPU-KI (**Ollama auf Proxmox**).

Keine Eigenentwicklung für die Oberfläche: Upload und KI-Chat nutzen direkt die nativen **n8n-Formulare & Hosted-Chats**, die strukturierte Dateiablage läuft über den offiziellen **FileBrowser**, und die Vektorsuche über **Qdrant**.

---

## Überblick & Architektur

```mermaid
flowchart LR
    User["Mitarbeitende (Browser)"] -->|Upload /form/wissen-upload| N8N["n8n (:5678 / lokal :5682)"]
    User <-->|KI-Chat & Inline-Screenshots| N8N
    Claude["Claude Desktop / Code"] <-->|MCP /mcp/wissensdatenbank-mcp| N8N
    N8N -->|PDF zerlegen & strukturieren| Ablage["wissen-ablage (:8085, Poppler)"]
    Ablage -->|Ordner & UEBERSICHT.md| Volume[("wissen-files")]
    FB["FileBrowser (:8084)"] <--> Volume
    User -->|PDF #page=N / .md #anker| Ablage
    N8N <-->|Vision & Chat gemma3:4b / Embeddings nomic-embed-text| Ollama["LocalAI Ollama (192.168.1.182:11434)"]
    N8N <-->|Vektorsuche| Qdrant["Qdrant (:6333)"]
```

### Wie Dokumente verarbeitet werden

1. **Upload über n8n-Formular (`/form/wissen-upload`):**
   * **PDFs:** `poppler-utils` (`pdftotext`, `pdfimages`, `pdftoppm`) liest jede Seite einzeln aus und rendert Seiten mit Screenshots als Vorschaubilder (`seiten/seite_001.jpg`).
   * **Screenshots & Bilder:** `gemma3:4b` (Vision) auf `LocalAI` beschreibt sichtbare Menüs, Einstellungen, Buttons und Fehlermeldungen, damit man im Chat auch nach Bildinhalten suchen kann.
   * **Markdown (`.md`):** Wird entlang der Überschriften (`#`, `##`, `###`) in Abschnitte mit Sprungmarken (`#anker`) aufgeteilt.
2. **Automatische Strukturierung:**
   * Wurde beim Upload keine Kategorie angegeben, bestimmt `gemma3:4b` automatisch eine passende Kategorie (wiederverwendet bestehende Ordner), Titel, Kurzfassung und Schlagworte.
   * Im Zielordner `<kategorie>/<dokument>/` wird neben der Originaldatei automatisch eine `UEBERSICHT.md` mit allen Direktlinks angelegt – sofort sichtbar im **FileBrowser (`:8084`)**.
3. **Antworten mit Bild & exaktem Seitensprung:**
   * Der **KI-Chat** (`gemma3:4b` lokal, mit 1 Klick in n8n auf **Claude** umsteckbar) blendet gefundene Screenshots direkt in der Chat-Antwort ein und verlinkt PDFs exakt auf die Treffer-Seite (`.../anleitung.pdf#page=14`) bzw. Markdown-Dateien auf das passende Kapitel (`.../ansicht/...md#kapitel`).

---

## Variante A: Betrieb auf Proxmox (als Erweiterung zum bestehenden n8n)

Auf dem Proxmox-n8n-Server (`192.168.1.240`) hängen sich die drei Erweiterungs-Container (`wissen-qdrant`, `wissen-ablage`, `wissen-filebrowser`) direkt in das vorhandene Docker-Netz `n8n_n8n-internal`:

```bash
cp .env.example .env
# In .env setzen:
#   SERVER_IP=192.168.1.240
#   OLLAMA_BASE_URL=http://192.168.1.182:11434
docker compose -f docker-compose.proxmox.yml up -d --build
```

### Dienste im Heimnetz (Proxmox)

| Dienst | URL | Zweck |
| :--- | :--- | :--- |
| **Dokument-Upload** | `http://192.168.1.240:5678/form/wissen-upload` | PDF, `.md` oder Screenshot hochladen & automatisch strukturieren |
| **Wissens-KI-Chat** | `http://192.168.1.240:5678/webhook/4d9a2c70-6e1f-4b82-9c34-8a5f1d2e7b90/chat` | KI-Chat mit Inline-Screenshots & PDF-Seitensprung (`#page=N`) |
| **MCP-Server (für Claude)** | `http://192.168.1.240:5678/mcp/wissensdatenbank-mcp` | Direkter MCP-Zugang auf Suche & Katalog |
| **FileBrowser (Ordner)** | `http://192.168.1.240:8084` | Strukturierte Dateiablage durchsuchen & verwalten |
| **Ablage- & Datei-Server** | `http://192.168.1.240:8085` | Direktlinks auf PDFs (`#page=N`), Screenshots & Markdown-Ansicht |
| **Qdrant Dashboard** | `http://192.168.1.240:6333/dashboard` | Vektordatenbank-Inspektor |

---

## Variante B: Eigenständiger lokaler Start (aus dem Repo)

Startet einen kompletten lokalen Stack inklusive eigenem n8n auf Port `5682`:

```bash
cd SzenarioWissensdatenbank
cp .env.example .env
docker compose up -d --build
```

1. Im Browser **http://localhost:5682** öffnen und ein lokales Owner-Konto anlegen.
2. Credentials & alle 3 Workflows importieren:
   ```bash
   docker compose --profile setup run --rm n8n-setup
   ```
3. In n8n (`F5`) die drei Workflows aktivieren.

---

## Enthaltene n8n-Workflows

| Datei | Workflow-Name | Beschreibung |
| :--- | :--- | :--- |
| `01_wissen_dokument_upload.json` | **Wissensdatenbank: Dokument hochladen & strukturieren** | Formular- & Webhook-Upload → Poppler/Markdown-Zerlegung → `gemma3:4b` Screenshot-Vision & Kategorisierung → Ablage + Qdrant-Indexierung (`nomic-embed-text`) |
| `02_wissen_ki_chat.json` | **Wissensdatenbank: KI-Chat** | Gehosteter n8n-Chat mit `gemma3:4b` (optional Claude-Node vorbereitet), deterministischer Qdrant-Vektorsuche & Katalog-Abfrage, Inline-Screenshots & `#page=N`-Direktlinks |
| `03_wissen_mcp_server.json` | **Wissensdatenbank: MCP-Server** | Stellt `wissenssuche` und `dokumentenkatalog` direkt über n8n als MCP-Server bereit |

---

## Beispieldaten

Im Ordner `beispieldaten/` liegen drei fertige Anleitungen zum sofortigen Ausprobieren:
* `proxmox-lokale-ki-handbuch.md` – Dokumentation des Proxmox Dual-GPU-Setups (Quadro K2200 + P400)
* `n8n-wissensdatenbank-anleitung.md` – Bedienungsanleitung der Wissensdatenbank
* `trafostation-visualisierung-anleitung.pdf` – Mehrseitige PDF-Anleitung mit eingebetteter Referenzgrafik auf Seite 2 (zum Testen von `#page=2` und `gemma3:4b`-Bildanalyse)
