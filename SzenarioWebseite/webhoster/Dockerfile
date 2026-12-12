# Simulierter Webhoster: FTP-Zugang (vsftpd) + statische Website (busybox httpd)
# Was per FTP hochgeladen wird, ist sofort unter http://localhost:8090 sichtbar.
FROM alpine:3.22

RUN apk add --no-cache vsftpd busybox-extras tini \
 && mkdir -p /srv/web /var/run/vsftpd/empty

COPY vsftpd.conf /etc/vsftpd/vsftpd.conf
COPY start.sh /start.sh
RUN chmod 755 /start.sh

EXPOSE 21 8080 21000-21010
ENTRYPOINT ["/sbin/tini", "--", "/start.sh"]
