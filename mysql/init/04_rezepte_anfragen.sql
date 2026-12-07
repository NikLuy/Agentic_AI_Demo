-- Erweiterung für den E-Mail-Agenten: Rezeptinfos + Anfragen-Protokoll
SET NAMES utf8mb4;
USE sonnenhof;

-- Produktinformationen für Rezept-/Allergenfragen.
-- «oeffentlich» = darf Kunden mitgeteilt werden; geheim_hinweis nur intern.
CREATE TABLE IF NOT EXISTS rezepte (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  artikel_id      INT NOT NULL,
  zutaten         TEXT NOT NULL,
  allergene       VARCHAR(255) NOT NULL,
  vegan           BOOLEAN NOT NULL DEFAULT FALSE,
  laktosefrei     BOOLEAN NOT NULL DEFAULT FALSE,
  haltbarkeit     VARCHAR(120) NOT NULL,
  aufbewahrung    VARCHAR(255),
  tipp            TEXT COMMENT 'Darf an Kunden weitergegeben werden',
  hausrezept_oeffentlich BOOLEAN NOT NULL DEFAULT FALSE,
  hausrezept      TEXT COMMENT 'Nur weitergeben, wenn hausrezept_oeffentlich = TRUE',
  CONSTRAINT fk_rez_artikel FOREIGN KEY (artikel_id) REFERENCES artikel(id)
) ENGINE=InnoDB;

INSERT INTO rezepte (artikel_id, zutaten, allergene, vegan, laktosefrei, haltbarkeit, aufbewahrung, tipp, hausrezept_oeffentlich, hausrezept) VALUES
 (1, 'Weissmehl, Vollmilch, Butter (18 %), Ei, Hefe, Salz, Zucker', 'Gluten, Milch, Ei', FALSE, FALSE, '2 Tage frisch', 'In Baumwolltuch oder Brotkasten; einfrieren möglich', 'Am Vortag gekauft: 5 Min. bei 160 °C aufbacken.', FALSE, NULL),
 (2, 'Weissmehl, Butter (25 %), Vollmilch, Hefe, Zucker, Salz, Ei zum Bestreichen', 'Gluten, Milch, Ei', FALSE, FALSE, 'am Kauftag', 'Luftdicht; eingefroren bis 1 Monat', 'Gefroren: 8 Min. bei 180 °C direkt aufbacken.', FALSE, NULL),
 (3, 'Dinkelmehl (UrDinkel), Wasser, Sauerteig, Salz, Hefe', 'Gluten (Dinkel)', TRUE, TRUE, '4 Tage', 'Im Brotkasten, Schnittfläche nach unten', 'Enthält Gluten – nicht für Zöliakie geeignet.', FALSE, NULL),
 (4, 'Weissmehl, Vollmilch, Butter (20 %), Ei, Hefe, Salz, Zucker', 'Gluten, Milch, Ei', FALSE, FALSE, '2 Tage frisch', 'In Baumwolltuch', 'Ideal für 6–8 Personen. Vorlauf 2 Tage.', FALSE, NULL),
 (5, 'Weissmehl, Ruchmehl, Wasser, Hefe, Salz', 'Gluten', TRUE, TRUE, 'am Kauftag', 'Papiertüte', NULL, FALSE, NULL),
 (6, 'Ruchmehl, Wasser, Sauerteig, Hefe, Salz', 'Gluten', TRUE, TRUE, '4 Tage', 'Im Brotkasten', NULL, FALSE, NULL),
 (7, 'Weissmehl, Butter, Haselnüsse (22 %), Zucker, Ei, Milch, Zimt, Hefe', 'Gluten, Milch, Ei, Schalenfrüchte (Haselnuss)', FALSE, FALSE, '2 Tage', 'Luftdicht', 'Kann Spuren von Mandeln enthalten.', FALSE, NULL),
 (8, 'Schokoladenbiskuit, Rahm, Kirschen, Kirsch (Alkohol), Zucker, Schokoladenspäne, Ei, Weissmehl', 'Gluten, Milch, Ei; enthält Alkohol', FALSE, FALSE, '2 Tage gekühlt', 'Im Kühlschrank bei max. 5 °C', 'Auch ohne Alkohol bestellbar (bitte bei Bestellung angeben). Vorlauf 3 Tage, Beschriftung möglich.', FALSE, NULL),
 (9, 'Weissmehl, Vollmilch, Butter, Ei, Zucker, Hefe, Salz, Rosinen', 'Gluten, Milch, Ei', FALSE, FALSE, '2 Tage', 'Luftdicht', 'Saisonal Mitte November bis 6. Dezember.', TRUE,
  'Grittibänz (4 Stück): 500 g Zopfmehl, 1 TL Salz, 2 EL Zucker, 20 g Hefe, 60 g weiche Butter, 3 dl Milch. Zu einem weichen Teig kneten, 1 Std. gehen lassen, in 4 Stücke teilen, Figuren formen (Kopf, Arme, Beine einschneiden), mit Ei bestreichen, Rosinen als Augen/Knöpfe. 20 Min. bei 200 °C backen.'),
 (10,'Weizenmehl, Honig, Zucker, Lebkuchengewürz (Zimt, Nelken, Anis, Koriander), Mandeln, Ei, Natron', 'Gluten, Ei, Schalenfrüchte (Mandel)', FALSE, TRUE, '3 Wochen', 'Luftdicht in Blechdose', 'Wird mit der Zeit weicher.', FALSE, NULL);

-- Protokoll aller Mails, die der Agent verarbeitet.
CREATE TABLE IF NOT EXISTS email_anfragen (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  message_id        VARCHAR(255) UNIQUE,
  absender          VARCHAR(200) NOT NULL DEFAULT '',
  betreff           VARCHAR(255),
  text              TEXT,
  kategorie         ENUM('bestellung','preisauskunft','rezeptfrage','sonstiges','unklar') NOT NULL DEFAULT 'unklar',
  zusammenfassung   VARCHAR(500),
  status            ENUM('neu','beantwortet','wartet_auf_freigabe','an_mitarbeiter','erledigt','abgelehnt') NOT NULL DEFAULT 'neu',
  vorbestellung_id  INT COMMENT 'ID in der Webshop-API',
  entscheid         VARCHAR(50),
  entscheid_von     VARCHAR(100),
  entscheid_notiz   TEXT,
  antwort           TEXT,
  resume_url        VARCHAR(500) COMMENT 'n8n-Link, mit dem ein wartender Ablauf fortgesetzt wird',
  erstellt_am       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  aktualisiert_am   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_status (status)
) ENGINE=InnoDB;
