# Wissensdatenbank – Bedienung von Upload, Ablage und KI-Chat

Diese Kurzanleitung erklärt, wie PDF-Anleitungen mit Screenshots, Markdown-Dokumente (`.md`) und einzelne Bilder in die Wissensdatenbank aufgenommen und abgefragt werden.

## Dokumente hochladen und strukturieren

Über das n8n-Formular **`/form/wissen-upload`** können Anleitungen ohne Vorarbeit eingereicht werden:

- **PDF-Anleitungen (`.pdf`):** Jede Seite wird einzeln ausgelesen. Seiten mit Screenshots werden als Vorschaubild gerendert, durch `gemma3:4b` visuell beschrieben und mit einem exakten Seiten-Link (`#page=N`) verknüpft.
- **Markdown-Dateien (`.md`):** Werden automatisch entlang der Überschriften (`#`, `##`, `###`) in Abschnitte mit Sprungmarken (`#anker`) aufgeteilt.
- **Einzelne Screenshots (`.png`, `.jpg`, `.webp`):** Werden von `gemma3:4b` analysiert (sichtbare Menüs, Buttons, Fehlermeldungen) und sind danach im Chat voll durchsuchbar.

Wenn beim Upload keine Kategorie angegeben wird, ordnet die lokale KI das Dokument automatisch einem passenden Themen-Ordner zu und erzeugt im Ordner eine `UEBERSICHT.md`.

## Strukturierte Ordner-Ablage im FileBrowser

Unter Port **`:8084`** steht der **FileBrowser** bereit. Dort liegen alle Dokumente sauber nach Kategorien sortiert (`<kategorie>/<dokument>/`), inklusive Originaldatei, extrahierter Seiten-Screenshots (`seiten/`) und der generierten `UEBERSICHT.md`.

## Fragen stellen im KI-Chat und per MCP

Im **Wissensdatenbank KI-Chat** durchsucht der Assistent zuerst die Vektordatenbank **Qdrant** sowie den Dokumentenkatalog:

- Passende Screenshots aus den Anleitungen werden **direkt als Bild im Chat** eingeblendet.
- Jede Antwort enthält anklickbare **Direktlinks**, die ein PDF exakt auf der relevanten Seite (`#page=N`) oder ein Markdown-Dokument beim passenden Kapitel (`#anker`) öffnen.
- Über den **MCP-Server-Endpunkt (`/mcp/wissensdatenbank-mcp`)** kann dieselbe Wissensdatenbank auch direkt aus Claude Desktop oder Claude Code abgefragt werden.
