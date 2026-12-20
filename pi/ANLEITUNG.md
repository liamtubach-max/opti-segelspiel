# Opti-Segelspiel auf dem Raspberry Pi 5

Danach gilt: Strom und HDMI rein, das Spiel läuft. Pi und Handys sind zusammen im Vereins-WLAN. Neue Versionen lädt der Pi
von GitHub, installiert wird auf Knopfdruck im Trainer-Menü.

## Das brauchst du

- Raspberry Pi 5 mit Active Cooler und dem 27-W-Netzteil
- microSD-Karte, mindestens 16 GB
- Kabel Micro-HDMI auf HDMI
- den Empfänger (ESP8266 oder ESP32) mit mindestens 1 m USB-Kabel
- Name und Passwort vom Vereins-WLAN (oder ein Netzwerkkabel zum Vereinsnetz, das ist noch stabiler)

## Einrichten (einmal, etwa 20 Minuten)

1. Öffne am Laptop den **Raspberry Pi Imager**.
2. Wähle **Raspberry Pi OS (64-bit)**. Nimm nicht „Lite“, der Desktop wird gebraucht.
3. Trage in den Einstellungen ein: Hostname `opti`, Benutzer, Passwort und das WLAN, in dem du gerade bist. Schalte SSH ein.
4. Schreibe die Karte, steck sie in den Pi und schalte ihn ein.
5. Öffne am Pi das Terminal, oder verbinde dich mit `ssh <Benutzer>@opti.local`.
6. Gib ein:

   ```
   curl -fsSL https://raw.githubusercontent.com/liamtubach-max/opti-segelspiel/main/pi/install.sh | sudo bash
   ```

7. Wenn „Fertig“ dasteht: `sudo reboot`
8. Steck den Empfänger in eine **schwarze** USB-Buchse (USB 2). Leg ihn mindestens 1 m vom Pi weg.
9. Kalibriere die Fernbedienungen einmal neu (Trainer-Menü, Boote).
10. Hast du den Pi zu Hause eingerichtet? Dann trag noch zu Hause das Vereins-WLAN ein: Trainer-Menü, Reiter **Technik**, **WLAN
    eintragen**. Im Verein verbindet er sich damit von selbst.

Ohne GitHub geht es auch: Spiel-Ordner auf den Pi kopieren und dort `sudo bash pi/install.sh` starten. Dann kommt die
Kalibrierung vom Laptop gleich mit.

## Benutzen

1. Trainer-Handy ins Vereins-WLAN, dann den Aufkleber am Gehäuse scannen oder `http://opti.local/t` öffnen.
2. Will jemand mit dem Handy mitsegeln? Trainer-Menü, Reiter **Hilfen**, **QR-Code** einschalten. Er ist von Anfang an aus.
3. Zum Schluss den Pi ausschalten, siehe unten.

**Warnung:** Das Trainer-Menü hat keine PIN. Jeder im Vereins-WLAN, der die Adresse kennt, kann es öffnen und den Pi auch
ausschalten.

Geht `opti.local` auf einem Handy nicht? Dann brauchst du die Adresse als Zahl. Sie steht auf einem anderen Trainer-Handy im
Reiter **Technik** unter **Auslastung**, oder nach der Taste **T** auf einer Tastatur am Pi unten im Menü am Beamer.

Öffnet der QR-Code keine Seite, obwohl das Handy im richtigen WLAN ist? Dann trennt der Router die Geräte voneinander
(„Client-Isolation“, oft in Gastnetzen). Abschalten lassen oder den Pi ein eigenes WLAN machen lassen, siehe unten.

## An und aus

- **An:** Netzteil einstecken. Hängt der ausgeschaltete Pi noch am Strom: den Knopf neben der Lampe einmal drücken.
- **Aus:** denselben Knopf einmal drücken. Oder im Trainer-Menü: Reiter **Technik**, **Ausschalten**.
- **Warnung:** Stecker erst ziehen, wenn die Lampe am Pi rot leuchtet. Sonst kann die SD-Karte kaputtgehen.
- Halte den Knopf nicht lange gedrückt. Das schaltet hart aus, wie Stecker ziehen.

### Eigener Taster

Der Pi 5 hat für einen Taster zwei Lötpunkte mit der Beschriftung **J2**, am Platinenrand neben dem Stecker für die
Uhren-Batterie. Nimm einen Taster, der nur beim Drücken verbindet (Schließer), keinen Schalter, der einrastet. Er macht
dasselbe wie der Knopf auf der Platine. Die Polung ist egal. Setz ihn so, dass Kinder nicht aus Versehen drankommen.

## Läuft das Bild flüssig?

Trainer-Menü, Reiter **Technik**, **Auslastung**. Oben steht in einem Satz, was los ist, darunter die Werte. Gut sind 60 Bilder pro Sekunde.

- An 4K-Fernsehern gibt der Pi oft nur 30 Bilder pro Sekunde aus. Deshalb stellt er beim Start Full HD mit 60 Hz ein, wenn der
  Bildschirm das kann. Das Spiel zeichnet ohnehin in Full HD.
- Schneidet der Fernseher danach am Rand etwas ab? Stell am Fernseher das Bildformat auf „Just Scan“, „Vollbild“ oder „1:1“.
- Soll der Pi den Bildschirm nicht umstellen: Trag in `/etc/opti-segelspiel.conf` die Zeile `BILD="original"` ein. Gib dann ein:
  `sudo bash /opt/opti-segelspiel/aktuell/pi/system.sh && sudo reboot`

## Updates

1. Trainer-Menü, Reiter **Technik**, **Nach Update suchen**. Der Pi lädt die neue Version und probiert sie aus. Das Spiel läuft weiter.
2. **Installieren** antippen. Das Spiel startet in wenigen Sekunden neu.

- Der Pi sieht auch von selbst nach. Er lädt dann nur, installiert wird erst auf Knopfdruck.
- Startet eine neue Version nicht, läuft nach spätestens einer Minute wieder die alte.
- **Zurück zur vorigen Version** geht jederzeit, auch ohne Internet.
- Punkte und Kalibrierung bleiben.
- Das Programm in den Opti-Fernbedienungen und im Empfänger wird so **nicht** aktualisiert, nur per USB und Arduino IDE.

## Eine neue Version veröffentlichen

1. Änderungen machen und testen (`node test/sim-test.js`).
2. In `package.json` die `version` erhöhen, zum Beispiel auf `0.7.1`. Ohne höhere Nummer passiert auf den Pis nichts.
3. Nach GitHub hochladen, in den Zweig `main`, mit dem Ordner `node_modules`.

## Kein bekanntes WLAN da

Findet der Pi etwa eine Minute lang kein bekanntes WLAN und steckt kein Netzwerkkabel, macht er von selbst ein eigenes auf. Links
unten am Beamer steht dann, wie das Trainer-Handy hineinkommt:

1. Handy ins WLAN `Opti-Segelspiel`, Passwort `optisegeln`.
2. Aufkleber scannen oder `http://10.42.0.1/t` öffnen.
3. Soll der Pi ins Vereins-WLAN? Reiter **Technik**, **WLAN eintragen**, **Speichern**. Der Pi wechselt dorthin, das Handy musst du danach
   auch wieder ins Vereins-WLAN bringen. Stimmt das Passwort nicht, kommt das eigene WLAN nach etwa einer Minute wieder.

- Das Spiel und die Opti-Fernbedienungen laufen die ganze Zeit weiter.
- Ist kein Handy im eigenen WLAN, sieht der Pi alle paar Minuten nach, ob ein bekanntes WLAN aufgetaucht ist, und wechselt dann.
- Abschalten: `HOTSPOT="nie"` in `/etc/opti-segelspiel.conf`, danach `sudo reboot`.

## Immer ein eigenes WLAN, auch wenn eins da ist

1. Stell in `/etc/opti-segelspiel.conf` `HOTSPOT="ja"` ein. Name und Passwort stehen in derselben Datei.
2. Gib ein: `sudo bash /opt/opti-segelspiel/aktuell/pi/install.sh && sudo reboot`

- Nach dem Einschalten im Trainer-Menü (Reiter **Hilfen**, **QR-Code**) stehen am Beamer dann zwei QR-Codes: erst WLAN, dann Mitsegeln. Das Trainer-Menü ist `http://10.42.0.1/t`.
- Die Handys kommen nur bis zum Pi, nicht ins Internet. Manche melden das, trotzdem verbunden bleiben.
- Für Updates braucht der Pi ein Netzwerkkabel oder ein WLAN, das du im Reiter **Technik** einträgst.
- Das eigene WLAN läuft auf 5 GHz, damit es die Fernbedienungen (2,4 GHz, Kanal 1) nicht stört. Wenn ein altes Handy es nicht
  sieht, stell `HOTSPOT_BAND="bg"` und `HOTSPOT_CHANNEL="11"` ein.

## Wenn etwas nicht geht

| Was | Befehl |
|---|---|
| Läuft das Spiel? | `systemctl status opti-spiel` |
| Meldungen vom Spiel | `journalctl -u opti-spiel -n 50` |
| Meldungen vom Update | `journalctl -u 'opti-update@*' -n 50` |
| Protokoll der Fernbedienungen | `/run/opti-segelspiel/opti-diagnose.txt` (weg nach dem Ausschalten) |
| Meldungen vom eigenen WLAN | `journalctl -u opti-notnetz -n 30` |
| Meldungen vom Einschaltknopf | `journalctl -u opti-knopf -n 20` |
| Vollbild verlassen | Tastatur anstecken, `Alt` + `F4`; nach 2 s öffnet es sich wieder |
