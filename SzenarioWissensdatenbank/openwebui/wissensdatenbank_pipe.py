"""
title: Wissensdatenbank (n8n)
author: SzenarioWissensdatenbank
version: 1.0.0
description: Stellt die n8n-Wissens-Chats (lokal / Claude) als Modelle in Open WebUI bereit.
requirements: aiohttp

Installation in Open WebUI:
  Admin-Bereich -> Funktionen -> "+" -> diesen Code einfügen -> Speichern -> Funktion aktivieren.
  Danach erscheinen in der Modellauswahl:
    - Wissensdatenbank (lokal)
    - Wissensdatenbank (Claude)

Die Suche, die Quellen-Links und die Screenshots kommen fertig aus n8n.
Diese Funktion leitet nur die Frage weiter und gibt die Antwort zurück.
"""

import json
from typing import Optional

import aiohttp
from pydantic import BaseModel, Field


class Pipe:
    class Valves(BaseModel):
        N8N_BASIS_URL: str = Field(
            default="http://192.168.1.240:5678",
            description="Adresse des n8n-Servers (ohne / am Ende)",
        )
        WEBHOOK_LOKAL: str = Field(
            default="4d9a2c70-6e1f-4b82-9c34-8a5f1d2e7b90",
            description="Webhook-ID des Chat-Triggers 'KI-Chat lokal' (Workflow 02)",
        )
        WEBHOOK_CLAUDE: str = Field(
            default="6b3f8e21-0c4d-4a7e-9f12-5d8c2b7a9e41",
            description="Webhook-ID des Chat-Triggers 'KI-Chat Claude' (Workflow 04)",
        )
        LOKAL_AKTIV: bool = Field(default=True, description="Modell 'lokal' anzeigen")
        CLAUDE_AKTIV: bool = Field(default=True, description="Modell 'Claude' anzeigen")
        TIMEOUT_SEKUNDEN: int = Field(
            default=300,
            description="Maximale Wartezeit auf n8n (der lokale Chat braucht 15–40 s)",
        )

    def __init__(self):
        self.valves = self.Valves()

    def pipes(self):
        modelle = []
        if self.valves.LOKAL_AKTIV:
            modelle.append({"id": "lokal", "name": "Wissensdatenbank (lokal)"})
        if self.valves.CLAUDE_AKTIV:
            modelle.append({"id": "claude", "name": "Wissensdatenbank (Claude)"})
        return modelle

    # ------------------------------------------------------------------ helpers

    @staticmethod
    def _text_aus_inhalt(inhalt) -> str:
        """Open WebUI liefert content als String oder als Liste (bei Bildern)."""
        if isinstance(inhalt, str):
            return inhalt
        if isinstance(inhalt, list):
            return "\n".join(
                teil.get("text", "")
                for teil in inhalt
                if isinstance(teil, dict) and teil.get("type") == "text"
            )
        return ""

    def _letzte_frage(self, body: dict) -> str:
        for nachricht in reversed(body.get("messages", [])):
            if nachricht.get("role") == "user":
                return self._text_aus_inhalt(nachricht.get("content", "")).strip()
        return ""

    @staticmethod
    def _antwort_fuer_hintergrundaufgabe(task: str, frage: str) -> str:
        """
        Open WebUI schickt Titel-, Tag- und Folgefragen-Aufgaben an dasselbe Modell.
        Diese sollen nicht die Wissensdatenbank (und Claude-Kosten) auslösen.
        """
        if "title" in task:
            return json.dumps({"title": (frage[:60] or "Wissensdatenbank")}, ensure_ascii=False)
        if "tags" in task:
            return json.dumps({"tags": ["Wissensdatenbank"]}, ensure_ascii=False)
        if "follow_up" in task:
            return json.dumps({"follow_ups": []})
        return ""

    @staticmethod
    async def _status(emitter, text: str, fertig: bool = False):
        if emitter:
            await emitter(
                {"type": "status", "data": {"description": text, "done": fertig}}
            )

    # --------------------------------------------------------------------- pipe

    async def pipe(
        self,
        body: dict,
        __user__: Optional[dict] = None,
        __metadata__: Optional[dict] = None,
        __event_emitter__=None,
        __task__: Optional[str] = None,
    ) -> str:
        modell = str(body.get("model", "")).split(".")[-1]
        frage = self._letzte_frage(body)

        if __task__:
            return self._antwort_fuer_hintergrundaufgabe(str(__task__), frage)

        if not frage:
            return "Bitte eine Frage eingeben."

        webhook = self.valves.WEBHOOK_CLAUDE if modell == "claude" else self.valves.WEBHOOK_LOKAL
        url = f"{self.valves.N8N_BASIS_URL.rstrip('/')}/webhook/{webhook}/chat"

        metadata = __metadata__ or {}
        sitzung = metadata.get("chat_id") or (__user__ or {}).get("id") or "openwebui"

        nutzlast = {
            "action": "sendMessage",
            "sessionId": f"openwebui-{sitzung}",
            "chatInput": frage,
        }

        quelle = "Claude" if modell == "claude" else "dem lokalen KI-Server"
        await self._status(__event_emitter__, f"Durchsuche Wissensdatenbank mit {quelle} …")

        try:
            timeout = aiohttp.ClientTimeout(total=self.valves.TIMEOUT_SEKUNDEN)
            async with aiohttp.ClientSession(timeout=timeout) as sitzung_http:
                async with sitzung_http.post(url, json=nutzlast) as antwort:
                    rohtext = await antwort.text()
                    if antwort.status != 200:
                        await self._status(__event_emitter__, "Fehler", True)
                        return f"⚠️ n8n antwortete mit Status {antwort.status}:\n\n{rohtext[:500]}"
        except Exception as fehler:  # Timeout, Netzwerk usw.
            await self._status(__event_emitter__, "Fehler", True)
            return f"⚠️ Wissensdatenbank nicht erreichbar ({type(fehler).__name__}): {fehler}"

        try:
            daten = json.loads(rohtext)
        except json.JSONDecodeError:
            await self._status(__event_emitter__, "Fertig", True)
            return rohtext

        if isinstance(daten, list) and daten:
            daten = daten[0]
        text = ""
        if isinstance(daten, dict):
            text = daten.get("output") or daten.get("text") or ""

        await self._status(__event_emitter__, "Fertig", True)
        return text or "⚠️ Leere Antwort von n8n."
