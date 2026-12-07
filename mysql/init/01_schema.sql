-- Bäckerei Sonnenhof: Schema
-- Wird nur beim allerersten Start (leeres Datenvolume) ausgeführt.

SET NAMES utf8mb4;
USE sonnenhof;

CREATE TABLE filialen (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(100) NOT NULL,
  ort         VARCHAR(100) NOT NULL,
  leitung     VARCHAR(100) NOT NULL,
  telefon     VARCHAR(30)
) ENGINE=InnoDB;

CREATE TABLE kunden (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(120) NOT NULL,
  typ         ENUM('Privat','Verein','Firma') NOT NULL DEFAULT 'Privat',
  email       VARCHAR(150),
  telefon     VARCHAR(30),
  ort         VARCHAR(100),
  stammkunde  BOOLEAN NOT NULL DEFAULT FALSE,
  erstellt_am DATE NOT NULL
) ENGINE=InnoDB;

CREATE TABLE artikel (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(100) NOT NULL,
  kategorie   ENUM('Brot','Zopf','Kleingebäck','Konditorei','Saisonal') NOT NULL,
  preis_chf   DECIMAL(6,2) NOT NULL,
  vorlauf_tage TINYINT NOT NULL DEFAULT 1 COMMENT 'Mindestvorlauf für Vorbestellungen',
  aktiv       BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB;

CREATE TABLE bestellungen (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  kunde_id    INT NOT NULL,
  artikel_id  INT NOT NULL,
  filiale_id  INT NOT NULL,
  menge       INT NOT NULL,
  abholtag    ENUM('Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag') NOT NULL,
  abholdatum  DATE NOT NULL,
  status      ENUM('neu','automatisch bestätigt','Filialleitung prüft','bestätigt','abgeholt','storniert') NOT NULL DEFAULT 'neu',
  bemerkung   VARCHAR(255),
  erstellt_am DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_best_kunde   FOREIGN KEY (kunde_id)   REFERENCES kunden(id),
  CONSTRAINT fk_best_artikel FOREIGN KEY (artikel_id) REFERENCES artikel(id),
  CONSTRAINT fk_best_filiale FOREIGN KEY (filiale_id) REFERENCES filialen(id),
  INDEX idx_abholdatum (abholdatum),
  INDEX idx_status (status)
) ENGINE=InnoDB;

-- Bequeme Sicht für n8n: alles in einer Zeile
CREATE VIEW v_bestellungen AS
SELECT b.id, k.name AS kunde, k.typ AS kundentyp, a.name AS artikel, a.kategorie,
       b.menge, a.preis_chf, ROUND(b.menge * a.preis_chf, 2) AS total_chf,
       b.abholtag, b.abholdatum, f.name AS filiale, b.status, b.bemerkung, b.erstellt_am
FROM bestellungen b
JOIN kunden k   ON k.id = b.kunde_id
JOIN artikel a  ON a.id = b.artikel_id
JOIN filialen f ON f.id = b.filiale_id;
