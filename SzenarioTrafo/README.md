# Szenario: Trafostation ins Landschaftsbild

Projektleiter sollen eine Trafostation **im richtigen Massstab** in ein Landschaftsfoto einsetzen können, ohne Prompts zu schreiben und ohne etwas falsch machen zu können.

**Grundidee:** Die KI bestimmt nie die Grösse. Der Massstab kommt aus einem **2-m-Messstab** im Foto, und n8n rechnet daraus den Zielrahmen aus. Die KI setzt die Station nur innerhalb dieses Rahmens ein und kümmert sich um Perspektive, Licht, Schatten und Bodenkontakt.

## Ablauf für die Projektleiter

1. Rot-weissen 2-m-Stab dort hinstellen, wo die Station hinkommt.
2. Foto machen.
3. Formular öffnen, Foto hochladen, Stationstyp wählen, absenden.
4. Das Ergebnis kommt per Mail.

## Ablauf im Workflow (geplant)

```
Formular (Foto + Stationstyp)
  → KI-Bildanalyse: Messstab finden (Fuss- und Spitzenpunkt)
      nicht gefunden → Mail «Stab nicht erkannt, bitte neues Foto»
  → Massstab = Stablänge in Pixeln ÷ 2 m → Zielrahmen aus den Massen im Katalog
  → KI-Bildbearbeitung: Foto + Referenzbild + Maske → Station einsetzen
  → Nachmessen: Abweichung > 15 % → neuer Versuch (max. 2×)
  → Ausserhalb der Maske Originalpixel zurückkopieren (Landschaft bleibt unverändert)
  → Wasserzeichen «Visualisierung» + Eintrag im Protokoll + Mail
```

## Stand

| Baustein | Status |
|---|---|
| Docker-Stack (n8n + MySQL) | ✅ fertig |
| Stationskatalog mit 3 Demo-Kabinen + Referenzbilder | ✅ fertig |
| Protokolltabelle `trafo_visualisierungen` | ✅ fertig |
| Credentials (MySQL, Gemini) per Setup-Skript | ✅ fertig |
| Workflow | ⏳ folgt, sobald ein Gemini-API-Schlüssel vorhanden ist |

## Container

| Container | Aufgabe | Erreichbar unter |
|---|---|---|
| `trafo-n8n` | Workflow-Automatisierung, Referenzbilder unter `/home/node/.n8n-files/stationen/` (nur lesend) | http://localhost:5681 |
| `trafo-db` | MySQL-Datenbank `trafo` (Katalog + Protokoll) | `localhost:3307` |

## Schnellstart

```bash
cd SzenarioTrafo
cp .env.example .env                # GEMINI_API_KEY eintragen (bezahlter Zugang)
docker compose up -d
```

1. http://localhost:5681 öffnen und ein lokales Owner-Konto anlegen.
2. Credentials importieren:
   ```bash
   docker compose --profile setup run --rm n8n-setup
   ```

## Demodaten (`trafo_stationstypen`)

| Code | Masse (B × T × H) | Referenzbild |
|---|---|---|
| KABINE_1 | 1.5 × 2 × 2.2 m | `stationen/kabine_beton.png` |
| KABINE_2 | 2 × 2 × 2.2 m | `stationen/kabine_beton.png` |
| KABINE_3 | 4 × 2 × 2.2 m | `stationen/kabine_gross_4tuerig.png` |

Die Spalte `aussehen` enthält für jeden Typ eine kurze Beschreibung für den KI-Prompt, z. B. «ohne Kranseile und Gurte».
Ein neuer Stationstyp braucht nur eine neue Zeile in der Tabelle und ein Bild im Ordner `stationen/`.

## KI-Anbieter

Für beide KI-Schritte ist **Google Gemini** vorgesehen. Es kann Bilder analysieren (Messstab finden) und bearbeiten (Station einsetzen).
Claude kann Bilder nur analysieren, nicht erzeugen.
Weil Standortfotos an einen externen Dienst gehen, unbedingt den **bezahlten** Zugang verwenden und den Datenschutz vorab klären.

## Reset

```bash
docker compose down -v      # löscht n8n-Daten und die Datenbank (wird beim nächsten Start neu angelegt)
```
