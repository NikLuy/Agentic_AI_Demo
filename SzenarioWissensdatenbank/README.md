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
    N8N <-->|Vision & Chat gemma3:4b / Embeddings bge-m3| Ollama["LocalAI Ollama (192.168.1.182:11434)"]
    N8N <-->|Vektorsuche| Qdrant["Qdrant (:6333)"]
```

### Wie Dokumente verarbeitet werden

1. **Upload über n8n-Formular (`/form/wissen-upload`):**
   * **PDFs:** `poppler-utils` (`pdftotext`, `pdfimages`, `pdftoppm`) liest jede Seite einzeln aus und rendert Seiten mit Screenshots als Vorschaubilder (`seiten/seite_001.jpg`).
   * **Screenshots & Bilder:** `gemma3:4b` (Vision) auf `LocalAI` beschreibt sichtbare Menüs, Einstellungen, Buttons und Fehlermeldungen, damit man im Chat auch nach Bildinhalten suchen kann.
   * **Verarbeitung wählbar:** Im Formular «Lokal (eigener KI-Server)» oder «Claude (Cloud, schneller)». Bei Claude übernimmt `claude-opus-5-5` Screenshot-Beschreibung und Kategorisierung; die Embeddings bleiben immer lokal, damit beide Chats dieselbe Vektordatenbank nutzen. Server-Adresse und Modellnamen stehen zentral im Node **Einstellungen** des Upload-Workflows.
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
| **Wissens-KI-Chat** | `http://192.168.1.240:5678/webhook/4d9a2c70-6e1f-4b82-9c34-8a5f1d2e7b90/chat` | Lokaler KI-Chat (gemma3:4b) mit Inline-Screenshots & PDF-Seitensprung (`#page=N`) |
| **Wissens-KI-Chat (Claude)** | `http://192.168.1.240:5678/webhook/6b3f8e21-0c4d-4a7e-9f12-5d8c2b7a9e41/chat` | Gleiche Wissensdatenbank, beantwortet von Claude Opus 5.5 (Cloud) |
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
| `01_wissen_dokument_upload.json` | **Wissensdatenbank: Dokument hochladen & strukturieren** | Formular- & Webhook-Upload → Poppler/Markdown-Zerlegung → `gemma3:4b` Screenshot-Vision & Kategorisierung → Ablage + Qdrant-Indexierung (`bge-m3`) |
| `02_wissen_ki_chat.json` | **Wissensdatenbank: KI-Chat** | Gehosteter n8n-Chat mit `gemma3:4b` (optional Claude-Node vorbereitet), deterministischer Qdrant-Vektorsuche & Katalog-Abfrage, Inline-Screenshots & `#page=N`-Direktlinks |
| `03_wissen_mcp_server.json` | **Wissensdatenbank: MCP-Server** | Stellt `wissenssuche` und `dokumentenkatalog` direkt über n8n als MCP-Server bereit |
| `04_wissen_ki_chat_claude.json` | **Wissensdatenbank: KI-Chat (Claude)** | Gleiche Qdrant-Suche (lokale Embeddings `bge-m3`), Antwort über die Claude API (`claude-opus-5-5`) mit mehr Kontext (6 Treffer + ganzer Katalog) |

---

## Open WebUI als Oberfläche (optional)

[`openwebui/wissensdatenbank_pipe.py`](openwebui/wissensdatenbank_pipe.py) ist eine Open-WebUI-**Pipe-Function**. Sie stellt die beiden n8n-Chats als Modelle **„Wissensdatenbank (lokal)“** und **„Wissensdatenbank (Claude)“** bereit. So bekommen die Benutzer Login, Chatverlauf und Feedback, während Suche und Quellen weiterhin aus n8n kommen.

1. Open WebUI → **Admin-Bereich → Funktionen → „+“**, den Inhalt der Datei einfügen und speichern.
2. Die Funktion mit dem Schalter **aktivieren**.
3. Optional über das Zahnrad (**Valves**) die n8n-Adresse oder die Webhook-IDs anpassen, z. B. auf dem ebs-Server.
4. Unter **Admin → Einstellungen → Modelle** einstellen, welche Benutzergruppen die Modelle sehen.

Hinweise:
- Weitergeleitet wird nur die **letzte Frage**, nicht der ganze Verlauf. Jede Frage sollte also für sich verständlich sein.
- Hintergrundaufgaben von Open WebUI (Titel, Tags, Folgefragen) beantwortet die Funktion selbst. Sie lösen keine Suche und keine Claude-Kosten aus.

---

## Beispieldaten

Im Ordner `beispieldaten/` liegen drei fertige Anleitungen zum sofortigen Ausprobieren:
* `proxmox-lokale-ki-handbuch.md` – Dokumentation des Proxmox Dual-GPU-Setups (Quadro K2200 + P400)
* `n8n-wissensdatenbank-anleitung.md` – Bedienungsanleitung der Wissensdatenbank
* `trafostation-visualisierung-anleitung.pdf` – Mehrseitige PDF-Anleitung mit eingebetteter Referenzgrafik auf Seite 2 (zum Testen von `#page=2` und `gemma3:4b`-Bildanalyse)
