#!/bin/bash
# Legt die Datenbank-Benutzer für n8n an (Passwörter aus .env).
#   n8n_lesen    : nur SELECT  (für Abfragen / Übungen)
#   n8n_schreiben: SELECT, INSERT, UPDATE auf sonnenhof (kein DELETE, keine Schemaänderungen)
set -euo pipefail

mysql -uroot -p"${MYSQL_ROOT_PASSWORD}" <<SQL
CREATE USER IF NOT EXISTS 'n8n_lesen'@'%' IDENTIFIED BY '${DB_N8N_LESEN_PASSWORT}';
GRANT SELECT ON sonnenhof.* TO 'n8n_lesen'@'%';

CREATE USER IF NOT EXISTS 'n8n_schreiben'@'%' IDENTIFIED BY '${DB_N8N_SCHREIBEN_PASSWORT}';
GRANT SELECT, INSERT, UPDATE ON sonnenhof.* TO 'n8n_schreiben'@'%';

FLUSH PRIVILEGES;
SQL
