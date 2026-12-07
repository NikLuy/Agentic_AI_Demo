-- Bäckerei Sonnenhof: Musterdaten
SET NAMES utf8mb4;
USE sonnenhof;

INSERT INTO filialen (name, ort, leitung, telefon) VALUES
 ('Sonnenhof Seen',        'Winterthur-Seen', 'Petra Huber',   '052 232 11 00'),
 ('Sonnenhof Altstadt',    'Winterthur',      'Marco Steiner', '052 212 45 60'),
 ('Sonnenhof Oberwinterthur','Winterthur',    'Aylin Demir',   '052 242 78 90');

INSERT INTO kunden (name, typ, email, telefon, ort, stammkunde, erstellt_am) VALUES
 ('Frau Meier',          'Privat', 'meier@example.ch',        '079 111 22 33', 'Winterthur-Seen', TRUE,  '2023-03-14'),
 ('Turnverein Seen',     'Verein', 'kasse@tv-seen.example.ch','052 233 44 55', 'Winterthur-Seen', TRUE,  '2022-09-01'),
 ('Herr Keller',         'Privat', 'keller@example.ch',       '078 222 33 44', 'Winterthur',      FALSE, '2025-11-20'),
 ('Familie Brunner',     'Privat', 'brunner@example.ch',      '076 333 44 55', 'Oberwinterthur',  TRUE,  '2024-01-08'),
 ('Schreinerei Graf AG', 'Firma',  'office@graf.example.ch',  '052 244 55 66', 'Winterthur',      TRUE,  '2021-05-17'),
 ('Frau Rossi',          'Privat', 'rossi@example.ch',        '079 444 55 66', 'Winterthur',      FALSE, '2026-10-02'),
 ('Kita Sonnenschein',   'Firma',  'leitung@kita.example.ch', '052 255 66 77', 'Winterthur-Seen', TRUE,  '2023-08-21'),
 ('Herr Nguyen',         'Privat', 'nguyen@example.ch',       '078 555 66 77', 'Oberwinterthur',  FALSE, '2026-11-28'),
 ('Musikverein Harmonie','Verein', 'praesidium@mvh.example.ch','052 266 77 88','Winterthur',      FALSE, '2024-06-30'),
 ('Frau Baumann',        'Privat', 'baumann@example.ch',      '076 666 77 88', 'Winterthur-Seen', TRUE,  '2020-02-11');

INSERT INTO artikel (name, kategorie, preis_chf, vorlauf_tage, aktiv) VALUES
 ('Butterzopf 500 g',  'Zopf',        6.80, 1, TRUE),
 ('Gipfeli',           'Kleingebäck', 1.60, 1, TRUE),
 ('Dinkelbrot',        'Brot',        5.90, 1, TRUE),
 ('Sonntagszopf 1 kg', 'Zopf',       11.50, 2, TRUE),
 ('Bürli',             'Kleingebäck', 1.20, 1, TRUE),
 ('Ruchbrot',          'Brot',        4.80, 1, TRUE),
 ('Nussgipfel',        'Kleingebäck', 2.90, 1, TRUE),
 ('Schwarzwäldertorte','Konditorei', 42.00, 3, TRUE),
 ('Grittibänz',        'Saisonal',    4.50, 2, TRUE),
 ('Lebkuchen',         'Saisonal',    3.80, 2, TRUE),
 ('Roggenbrot',        'Brot',        6.20, 1, FALSE);

-- Hilfsfunktion im Insert: Wochentag aus Datum ableiten (deutsch)
-- ELT(WEEKDAY(d)+1, ...) → 0 = Montag
INSERT INTO bestellungen (kunde_id, artikel_id, filiale_id, menge, abholtag, abholdatum, status, bemerkung, erstellt_am) VALUES
 -- vergangene Bestellungen
 (1, 1, 1,  2, ELT(WEEKDAY('2026-11-28')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-11-28', 'abgeholt',  NULL,                        '2026-11-25 08:12:00'),
 (2, 2, 1, 40, ELT(WEEKDAY('2026-11-29')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-11-29', 'abgeholt',  'Turnier, bitte um 7 Uhr',  '2026-11-24 19:40:00'),
 (5, 7, 2, 25, ELT(WEEKDAY('2026-11-27')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-11-27', 'abgeholt',  'Znüni Werkstatt',           '2026-11-23 10:05:00'),
 (6, 8, 2,  1, ELT(WEEKDAY('2026-11-29')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-11-29', 'storniert', 'Geburtstag verschoben',     '2026-11-20 14:30:00'),
 (10,9, 1,  6, ELT(WEEKDAY('2026-12-05')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-12-05', 'abgeholt',  'Samichlaus',                '2026-12-01 09:00:00'),
 -- kommende Bestellungen
 (3, 3, 2,  1, ELT(WEEKDAY('2026-12-11')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-12-11', 'automatisch bestätigt', NULL,              '2026-12-04 17:22:00'),
 (1, 1, 1,  2, ELT(WEEKDAY('2026-12-12')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-12-12', 'automatisch bestätigt', NULL,              '2026-12-04 08:01:00'),
 (2, 2, 1, 40, ELT(WEEKDAY('2026-12-13')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-12-13', 'Filialleitung prüft',   'Chlausturnier',   '2026-12-03 20:15:00'),
 (4, 4, 3, 12, ELT(WEEKDAY('2026-12-13')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-12-13', 'Filialleitung prüft',   'Familienfest',    '2026-12-05 07:45:00'),
 (7, 5, 1, 30, ELT(WEEKDAY('2026-12-14')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-12-14', 'neu',       'Mittagessen Kita',          '2026-12-05 11:10:00'),
 (8,10, 3,  5, ELT(WEEKDAY('2026-12-12')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-12-12', 'neu',       NULL,                        '2026-12-05 12:30:00'),
 (9, 2, 2, 60, ELT(WEEKDAY('2026-12-20')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-12-20', 'neu',       'Weihnachtskonzert Apéro',   '2026-12-05 13:05:00'),
 (5, 6, 2,  8, ELT(WEEKDAY('2026-12-18')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-12-18', 'neu',       NULL,                        '2026-12-05 14:00:00'),
 (6, 8, 2,  1, ELT(WEEKDAY('2026-12-19')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-12-19', 'neu',       'Beschriftung: Alles Gute Lea', '2026-12-05 15:20:00'),
 (10,4, 1,  1, ELT(WEEKDAY('2026-12-20')+1,'Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'), '2026-12-20', 'neu',       NULL,                        '2026-12-05 16:45:00');
