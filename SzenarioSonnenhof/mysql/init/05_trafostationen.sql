-- Use Case «Trafostation ins Landschaftsbild»: Stationskatalog + Protokoll
-- Masse in Metern. referenzbild = Dateiname in trafo/stationen/
-- (im n8n-Container unter /home/node/.n8n-files/trafo/stationen/ eingebunden).
SET NAMES utf8mb4;
USE sonnenhof;

CREATE TABLE IF NOT EXISTS trafo_stationstypen (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  code            VARCHAR(30)  NOT NULL UNIQUE,
  bezeichnung     VARCHAR(120) NOT NULL COMMENT 'Wird im Formular-Dropdown angezeigt',
  breite_m        DECIMAL(4,2) NOT NULL,
  tiefe_m         DECIMAL(4,2) NOT NULL,
  hoehe_m         DECIMAL(4,2) NOT NULL,
  aussehen        TEXT NOT NULL COMMENT 'Beschreibung für den KI-Prompt',
  referenzbild    VARCHAR(255) NOT NULL,
  aktiv           BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB;

INSERT INTO trafo_stationstypen (code, bezeichnung, breite_m, tiefe_m, hoehe_m, aussehen, referenzbild) VALUES
 ('KABINE_1', 'Kabine 1 – klein (1.5 × 2 × 2.2 m)', 1.50, 2.00, 2.20,
  'Kompakte Betonkabine aus grauem Sichtbeton, glatte Wände, leicht auskragendes flaches Betondach, keine sichtbaren Türen auf der Längsseite. Ohne Kranseile und Gurte.',
  'kabine_beton.png'),
 ('KABINE_2', 'Kabine 2 – mittel (2 × 2 × 2.2 m)', 2.00, 2.00, 2.20,
  'Quadratische Betonkabine aus grauem Sichtbeton, glatte Wände, leicht auskragendes flaches Betondach, keine sichtbaren Türen auf der Längsseite. Ohne Kranseile und Gurte.',
  'kabine_beton.png'),
 ('KABINE_3', 'Kabine 3 – gross (4 × 2 × 2.2 m)', 4.00, 2.00, 2.20,
  'Lange, hellgraue/weisse Kompaktstation mit vier Metalltüren auf der Längsseite, gelb-rote Warnschilder (Hochspannung) auf den Türen, flaches Dach mit kleinem Überstand, dunkler Betonsockel. Ohne Kranseile und Gurte.',
  'kabine_gross_4tuerig.png');

-- Protokoll jeder erzeugten Visualisierung (Nachvollziehbarkeit)
CREATE TABLE IF NOT EXISTS trafo_visualisierungen (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  erstellt_am       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  projektleiter     VARCHAR(255) NOT NULL,
  projekt           VARCHAR(255),
  stationstyp_id    INT NOT NULL,
  massstab_quelle   ENUM('messstab', 'geschaetzt') NOT NULL,
  px_pro_meter      DECIMAL(8,2),
  rahmen_x          INT, rahmen_y INT, rahmen_b INT, rahmen_h INT,
  abweichung_prozent DECIMAL(5,1) COMMENT 'Nachmessung Station vs. Soll-Höhe',
  versuche          TINYINT NOT NULL DEFAULT 1,
  status            ENUM('ok', 'pruefen', 'fehler') NOT NULL,
  ergebnis_datei    VARCHAR(255),
  bemerkung         TEXT,
  CONSTRAINT fk_vis_typ FOREIGN KEY (stationstyp_id) REFERENCES trafo_stationstypen(id)
) ENGINE=InnoDB;
