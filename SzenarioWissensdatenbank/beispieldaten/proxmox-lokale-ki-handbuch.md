# Proxmox Lokale KI – Dual-GPU Setup (Quadro K2200 & P400)

Dieses Handbuch dokumentiert die Einrichtung der lokalen KI-Umgebung `LocalAI` auf dem Proxmox-Server `home` mit zwei durchgereichten NVIDIA-Quadro-Grafikkarten.

## Hardware und Slot-Belegung

Auf dem Mainboard **ASUS PRIME H270M-PLUS** (Intel Core i5-7400, 24 GB DDR4-RAM) werden beide Grafikkarten gemeinsam betrieben:

- **PCIEX16_1 (oben, x16 an CPU):** NVIDIA Quadro K2200 mit **4 GB GDDR5 VRAM** (IOMMU-Gruppe 2, PCI-Adresse `01:00.0`).
- **PCIEX1_2 (Mitte):** Realtek PCIe-Netzwerkkarte für das Hauptnetz `vmbr0` (`192.168.1.7`), per MAC-Pinning fest an `enp3s0` gebunden.
- **PCIEX16_2 (unten, x4 über Chipsatz):** NVIDIA Quadro P400 mit **2 GB GDDR5 VRAM** (IOMMU-Gruppe 13, PCI-Adresse `03:00.0`).
- **Onboard-Grafik:** Intel HD Graphics 630 bleibt für die Proxmox-Host-Konsole reserviert.

## Wichtige BIOS-Einstellungen

Im ASUS UEFI BIOS (*Advanced Mode* über `F7`, Reiter **Erweitert → Systemagent-Konfiguration**) müssen vier Optionen aktiv sein:

- **VT-d:** `Aktiviert` (zwingend für PCIe-Passthrough)
- **Above 4G Decoding:** `Aktiviert` (erforderlich beim Betrieb von zwei GPUs)
- **Grafikkartenkonfiguration → Primäre Anzeige:** `CPU Graphics`
- **Grafikkartenkonfiguration → iGPU-Initialisierung:** `Aktiviert`

## Netzwerk-Pinning auf dem Proxmox-Host

Damit sich der Interface-Name `enp3s0` beim Ein- oder Ausbau von PCIe-Karten nicht verschiebt, bindet `/etc/systemd/network/10-pci-nic.link` die Karte fest an ihre MAC-Adresse:

```ini
[Match]
MACAddress=dc:62:79:ce:d9:95
Type=ether

[Link]
Name=enp3s0
```

## KI-VM LocalAI und Treiber-Besonderheit

Die virtuelle Maschine **VM 10021 (`LocalAI`, IP `192.168.1.182`)** läuft unter Ubuntu 24.04 LTS mit Maschinentyp `q35` und `OVMF` (UEFI ohne Secure Boot, `pre-enrolled-keys=0`).

- **Treiber-Grenze beachten:** Für Maxwell (`K2200`) und Pascal (`P400`) ist der **NVIDIA-Treiberzweig 580** (`nvidia-headless-580`) die letzte unterstützte Version. Neuere Zweige ab Version 590 unterstützen diese Generationen nicht mehr.
- **Open WebUI:** Erreichbar im Browser unter `http://192.168.1.182:8080`.
- **Ollama REST-API:** Erreichbar im lokalen Netz unter `http://192.168.1.182:11434`.

## Empfohlene Modelle und Ollama-Tuning

In `/etc/systemd/system/ollama.service.d/override.conf` sind `OLLAMA_FLASH_ATTENTION=1` und `OLLAMA_KV_CACHE_TYPE=q8_0` aktiviert, um den VRAM optimal auszunutzen:

- **`gemma3:4b` (~10.2 Tokens/s):** Sehr gutes Deutsch inklusive **Vision** (analysiert Screenshots und Bilder).
- **`qwen3:4b` (~12 Tokens/s):** Starkes Modell mit nativem **Tool-Calling** für n8n-Agenten.
- **`nomic-embed-text`:** Schnelles lokales Embedding-Modell für die Vektordatenbank Qdrant.
