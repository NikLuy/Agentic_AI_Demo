#!/bin/bash
# Datenbank-Benutzer für n8n (Passwort aus .env):
#   n8n_trafo: SELECT, INSERT, UPDATE auf trafo (kein DELETE, keine Schemaänderungen)
set -euo pipefail

mysql -uroot -p"${MYSQL_ROOT_PASSWORD}" <<SQL
CREATE USER IF NOT EXISTS 'n8n_trafo'@'%' IDENTIFIED BY '${DB_N8N_PASSWORT}';
GRANT SELECT, INSERT, UPDATE ON trafo.* TO 'n8n_trafo'@'%';
FLUSH PRIVILEGES;
SQL
