#!/bin/sh
set -eu

: "${FTP_USER:=webseite}"
: "${FTP_PASSWORT:?FTP_PASSWORT fehlt}"
WEB=/srv/web

# FTP-Benutzer anlegen (Heimverzeichnis = Web-Verzeichnis)
if ! id "$FTP_USER" >/dev/null 2>&1; then
  adduser -D -h "$WEB" -s /sbin/nologin -u 1000 "$FTP_USER"
fi
echo "$FTP_USER:$FTP_PASSWORT" | chpasswd >/dev/null
chown "$FTP_USER:$FTP_USER" "$WEB"

# Platzhalter, bis n8n die erste Seite hochlädt
if [ ! -f "$WEB/index.html" ]; then
  cat > "$WEB/index.html" <<'HTML'
<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Wetter – noch keine Daten</title></head>
<body style="font-family:system-ui;padding:3rem;text-align:center;color:#444">
<h1>Noch keine Wetterseite hochgeladen</h1>
<p>Bitte den n8n-Workflow «Wetter-Website aktualisieren» einmal ausführen.</p></body></html>
HTML
  chown "$FTP_USER:$FTP_USER" "$WEB/index.html"
fi

# Statische Website (busybox httpd läuft im Hintergrund)
busybox-extras httpd -p 8080 -h "$WEB"
echo "Website: Port 8080 | FTP: Port 21, Benutzer $FTP_USER"

exec vsftpd /etc/vsftpd/vsftpd.conf
