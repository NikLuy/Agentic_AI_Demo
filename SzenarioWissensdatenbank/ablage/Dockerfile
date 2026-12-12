FROM node:22-alpine

# poppler-utils liefert pdfinfo, pdftotext, pdfimages und pdftoppm
# für seitenweise PDF-Textextraktion und Seiten-Screenshots.
RUN apk add --no-cache poppler-utils wget

WORKDIR /app
COPY server.js /app/server.js

USER 1000:1000
EXPOSE 8085
CMD ["node", "/app/server.js"]
