# Schiffe versenken

Schiffe versenken als installierbare Web-App (PWA) – ohne Backend.

- **Gegen den Computer** in drei Stufen (Leicht, Normal, Schwer), auch offline.
- **Zu zweit**: zwei Handys verbinden sich direkt per WebRTC. Den Verbindungsaufbau tauscht ihr per QR-Code (oder Kopieren/Einfügen) aus – kein Server nötig.
- **Fair Play**: Jede Aufstellung wird zu Beginn per SHA-256-Hash festgelegt und am Ende gegen alle Antworten geprüft.

## Spielen

Über GitHub Pages öffnen und im Browser „Zum Startbildschirm hinzufügen“ wählen.
Für den Zwei-Spieler-Modus braucht die App HTTPS (Kamera) und beide Geräte sollten im selben WLAN sein.

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | Spiel, Oberfläche, Computer-Gegner, Zwei-Spieler-Protokoll |
| `net.js` | WebRTC-Verbindung, Code-Kompression, QR anzeigen und scannen |
| `sw.js` | Service Worker für Offline-Betrieb |
| `manifest.webmanifest`, `icons/` | PWA-Manifest und App-Icons |
| `lib/` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT), [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0) |
