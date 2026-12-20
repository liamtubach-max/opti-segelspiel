# Opti-Segelspiel

Segel-Lernspiel für den Beamer. Jedes Kind steuert einen Opti mit Pinne und Schot,
über das Handy oder über eine gedruckte Opti-Fernbedienung (ESP32-C3). Beides geht auch gemischt.

**Website mit Demo, Anleitungen und Downloads: https://liamtubach-max.github.io/opti-segelspiel/**

## Starten

Auf dem Laptop (für den Raspberry Pi siehe [pi/ANLEITUNG.md](pi/ANLEITUNG.md)):

1. Einmalig [Node.js](https://nodejs.org) installieren (LTS-Version).
2. Windows: `start.bat` doppelklicken. Sonst im Ordner ein Terminal öffnen: `node server.js`
3. Am Laptop öffnet sich `http://localhost:8080`. Das ist das Bild für den Beamer.
4. Handys ins gleiche WLAN wie den Laptop. Taste Q zeigt den QR-Code (er ist von Anfang an aus): scannen, Namen eingeben.

Wenn Windows beim ersten Start nach der Firewall fragt: Zugriff für private Netzwerke erlauben,
sonst kommen die Handys nicht durch. Zeigt der QR-Code die falsche Adresse (z. B. bei VPN),
auf den QR-Code klicken, dann wird die nächste probiert.

Ohne Handy testen: Taste `K` gibt ein Tastatur-Boot (Pfeil links/rechts steuert,
Pfeil runter holt dicht, Pfeil hoch fiert). Im Trainer-Menü gibt es außerdem Computer-Boote.

## Trainer-Menü am Handy

Das Trainer-Handy öffnet `http://<Adresse des Laptops>:8080/t` (die genaue Adresse steht im
Startfenster und unten im Trainer-Menü am Laptop). Eine PIN gibt es im Moment nicht.
Oben stehen immer die laufende Übung mit kurzer Erklärung, Pause, Neu aufstellen und bei Regatten das Startsignal.
Darunter sechs Reiter (seit 20.12. neu sortiert):

- **Übung**: Einstellung zur laufenden Übung (Kurs, Zahl der Tonnen, Zahl der Jäger, Rolle anzeigen),
  darunter alle Übungen in drei Gruppen, ganz unten Nachbesprechen (Kursspuren, Wiederholung, Spuren löschen)
- **Boote**: jedes Boot zeigen (Spotlight), Trimm-Hilfe pro Kind, herausnehmen, Computer-Boote und ihre Stärke,
  Punkte (Teams, Punkte auf null)
- **Wind**: Stärke, Richtung, Winddreher, Böen, Abwinde. Böen ziehen als sanft dunklere Flecken mit dem Wind übers Feld
  (seit 28.11. groß, in Windrichtung lang gezogen und in verschiedenen Formen: unregelmäßig rund, lange Streifen,
  Katzenpfoten aus 3–5 Flecken, breite Fronten; weich ein- und ausgeblendet). In der Bö gibt es bis 40 % mehr Wind.
  Etwa jede 5. Bö ist ein großes Windfeld auf einer Seite des Felds (20–30 % mehr Wind) – dann lohnt sich diese Seite.
  Böen und Windfelder sind kräftig dunkel gezeichnet, damit man sie auch am Beamer gut erkennt (Stärke: `GUST_SHADE`
  in `public/game.js`, Böen 0,34, Windfelder 0,38).
  Automatische Böen kommen zufällig alle 16–32 s. Sie ziehen ganz über das Feld.
- **Segeln**: Strafkringel, Wenden und Halsen leicht/echt, Bootsart (Optis oder ILCAs) – jeweils mit kurzer Erklärung
- **Hilfen**: Trimm-Hilfe für alle (aus / Farbe / Text), Wind-Kegel, Laylines, darunter Beamer: QR-Code, Ton und Lautstärke
- **Technik**: Opti-Fernbedienungen und Kalibrieren. Auf dem Pi außerdem Update, WLAN, Auslastung, Ausschalten

Sobald ein Trainer-Handy verbunden ist, verschwindet der Trainer-Knopf vom Beamer-Bild.

## Bedienung am Laptop

| Taste | Funktion |
|---|---|
| T | Trainer-Menü (Übung, Wind, Hilfen) |
| Leertaste | Pause |
| F | Vollbild |
| Q | QR-Code ein/aus |
| M | Ton ein/aus |
| K | Tastatur-Boot |
| B | Böe schicken |
| R | Wiederholung |

## Übungen

**Tonnen sind fest** (seit 0.7.0): Man kann nicht mehr darüberfahren. Wer anstößt, wird gebremst – je gerader dagegen, desto
stärker – und der Bug rutscht zur Seite weg, damit niemand hängen bleibt. Das gilt für alle Tonnen, auch Start- und Zielbojen.

- **Freies Segeln**: ausprobieren
- **Halbwind-Pendeln**: abwechselnd um Boje A und um Boje B herum. Der Bogen zeigt, wo man außen herum muss, die Richtung ist egal.
- **Kreuzen**: hoch und um die Luvtonne herum (Wenden), zurück und um die Leetonne herum (Halse)
- **Bojen sammeln**: wer zuerst da ist, bekommt den Punkt. Die Zahl der Tonnen (1 bis 6) ist einstellbar.
- **Kielwasser malen** (seit 20.12.2026): Auf dem Wasser liegt eine Form (Stern, Dreieck, Raute, Haus vom Nikolaus).
  Jedes Kind verbindet zwei Punkte: Die Linie startet beim Überfahren eines Punkts und ist fertig am Nachbarpunkt,
  wenn die Spur nah an der Linie blieb (gegen den Wind breiterer Streifen zum Kreuzen). Die Spur bleibt in der Bootsfarbe
  stehen, 1 Punkt pro Linie. Ist die Form fertig, kommt die nächste. Trainer-Menü: Form wählen, Form neu.
- **Leuchtfeuer** (seit 20.12.2026): Abend, 8 dunkle Tonnen. Wer eine ganz rundet (Richtung egal), bringt sie zum Leuchten
  (1 Punkt). Leuchten alle, wird die Bucht hell und es gibt neue Tonnen. Trainer-Menü: „Tonnen gehen wieder aus“
  (an: nach 60 s geht eine Tonne aus). Tonne berühren gibt wie überall einen Strafkringel (wenn Regeln an).
- **Fangen**: die Jäger sind 10 % schneller, die Zahl der Jäger ist einstellbar. Wer gefangen wird, jagt weiter.
- **Dem Lotsen nach**: ein Computer-Boot fährt vor, wer in seinem Kielwasser bleibt, sammelt Punkte
- **Ausweichen**: immer zwei Boote werden auf Kollisionskurs gesetzt. Drei Regeln: Wind von Backbord
  weicht Wind von Steuerbord, Luv weicht Lee, der Überholer hält sich frei. Richtiges Verhalten gibt
  3 Punkte, alle anderen tippen am Handy mit (1 Punkt). Die Schot trimmt hier von selbst.
  "Rolle anzeigen" zeigt den beiden vorher, wer ausweichen muss (leichte Stufe).
  Neu: **Innenraum an der Tonne** (Regel 18). Zwei Boote laufen am Wind auf demselben Bug überlappend auf die Luvtonne zu, die Zone ist
  eingezeichnet. Das innere Boot bekommt Raum, rundet die Tonne und fällt ab (ohne Wende oder Halse), das äußere muss Raum geben. Die Boote sind so
  aufgestellt, dass das äußere auch nach KVR ausweichpflichtig ist (Luv weicht Lee), damit nichts Widersprüchliches
  gelernt wird. Strafkringel gibt es im Ausweichen-Spiel nicht, nur die Bewertung.
  Der Innenraum lässt sich abschalten (Trainer: Übung → „Innenraum an der Tonne“, am Laptop unter dem
  Ausweichen-Knopf). Dann kommen nur Begegnungen auf freiem Wasser.
  Seit 27.11. muss man nicht mehr kneifen: Die Boote kommen etwas freier (55° zum Wind) und weiter oberhalb der Tonne
  an, die Abdrift ist eingerechnet. Von hoch am Wind bis etwa 58° zum Wind kommt man frei vorbei. Wer unterhalb der
  Tonne vorbeifährt, bekommt „an der falschen Seite der Tonne vorbeigefahren“. Bis eines der Boote die Zone erreicht,
  gleicht das Spiel die Fahrt der beiden etwas an, damit sie überlappend an der Zone ankommen.
- **Aufschießer**: an der Boje ankommen und dabei fast stehen (in den Wind drehen oder Schot auf). Es zählt, wer mit höchstens
  einem Fünftel der Höchstfahrt dicht herankommt. Wer die Boje rammt, braucht einen neuen Anlauf.
- **Hafen**: durch die Einfahrt in der Mole, außen um Boje A und B hinter den Stegen herum und wieder hinaus um C (seit 20.12., vorher reichte hinfahren).
  Wer an Mole oder Steg anstößt, wird stark gebremst (kein Strafkringel).
- **Up and Down** (bis 20.12. „Regatta“): 30 s Countdown, Start über die Linie, Luvtonne an Backbord lassen (Pfeil an der Tonne), zurück durchs Ziel. Frühstart wird erkannt.
- **Regattabahnen** (bis 20.12. „Regatta Kurs“) (schwer): Kurs wählbar: Dreieck, Up and Down mit Ablauftonne 1a und Leetor (2 Runden), Trapez,
  und als Ausnahme ein Dreieck an Steuerbord. Bahnmarken werden wie bei echten Regatten an Backbord gelassen.
  Am Leetor fährt man zwischen den beiden Tonnen durch und rundet dann eine davon (die linke an Steuerbord,
  die rechte an Backbord). Gezählt wird, sobald man nach dem Tor außen an einer der Tonnen wieder nach oben fährt
  (seit 28.11. auch dann, wenn man vorher im Tor gekringelt oder gewendet hat). Eine Tonne zählt nur, wenn man wirklich außen herum fährt. Bei eingeschalteten Strafkringeln
  ist um jede Bahnmarke die Zone mit drei Bootslängen eingezeichnet. Die Startlinie liegt mitten im Kurs (Luvtonne ganz oben, Leetonne bzw. Leetor ganz unten), so nutzt die Bahn das ganze Feld. Start- und Zielbojen zählen nur beim Starten und beim Zieldurchgang als Tonnen. Die Kurse sind für Wind von oben ausgelegt.
- **Ballonjagd** (seit 20.12.2026 nicht mehr im Menü, nur noch mit `?mode=ballon`): jedes Boot startet mit 3 Ballons, auf dem Wasser treiben weitere. Wer einem anderen Boot
  2 Sekunden lang den Wind nimmt (es liegt im eingezeichneten Windschatten), schnappt sich einen Ballon.
  Wer abgedeckt wird, bekommt auch wirklich weniger Wind. Niemand scheidet aus, höchstens 5 Ballons,
  wer mehr als 3 hat, verliert alle 30 s einen (platzt).

Für Trainer (nicht verraten): Ab und zu taucht eine Robbe auf. Wer sie überfährt, fährt eine Minute lang selbst als
Robbe (mit Halstuch in seiner Bootsfarbe, über dem Namen läuft „Robbe … s“). An der Physik ändert das nichts.

## Einstellungen im Trainer-Menü

- **Punkte** bleiben über alle Übungen erhalten (auch nach dem Neuladen, für den laufenden Tag), und auch wenn ein
  Handy oder eine Fernbedienung zwischendurch weg war. Getrennte Boote bleiben 20 s (Fernbedienungen 90 s) mit
  Platz in der Liste stehen; wer später wiederkommt, bekommt seine Punkte zurück.
  "Punkte auf null" steht unter "Mehr".
- **Trimm-Hilfe** am Beamer (Segelfarbe und Karte unten) in drei Stufen: Text, nur Farbskala von grün bis rot, aus.
  Auf dem Handy steht keine Hilfe, dort ist nur die Bedienung. Für alle oder am
  Trainer-Handy für jedes Kind einzeln.
- **Winddreher automatisch**: der Wind dreht langsam und zufällig, meist nur um etwa ±5°, ab und zu kommt ein
  größerer Dreher bis 15°, der eine halbe bis eine Minute bleibt. Er dreht höchstens 0,5° pro Sekunde. Beim Start
  einer Regatta hat der Wind gleich einen Winkel von 4–10° zu einer Seite (ein Ende der Linie ist besser).
  Den großen Dreher (und das Zurückdrehen) sieht man kommen: Er zieht als dunklere Windkante mit Pfeilen in der neuen
  Richtung von Luv übers Feld (etwa eine halbe Minute). Wer hinter der Kante ist, hat schon den neuen Wind; die
  Wellenstriche liegen dort schon schräg. Erst wenn die Kante durch ist, drehen Windanzeige und Laylines mit.
  Außerdem bringen dann manche Böen (etwa jede dritte bis zweite) einen Dreher von 4–9° mit: Wer hineinfährt, wird
  angeluvt oder muss abfallen. Stellschrauben: `FRONT` und `gustTurn` in `public/game.js`.
- **Teams**: zwei Teams, die Punkte der laufenden Übung werden zusammengezählt.
- **Boote: Optis oder ILCAs** (Reiter Segeln, am Laptop unter Regeln): gilt sofort für alle Boote und alle Übungen. Der ILCA ist
  rund ein Viertel schneller, läuft etwas höher am Wind, dreht in größerem Bogen, gleitet länger und ist länger. Auch die
  Zone (drei Bootslängen) und die Abwinde wachsen mit. Werte: `CLASSES` in `public/sim.js`, Maße: `HULLS` in `public/game.js`.
- **Strafkringel** (nur wenn eingeschaltet), zwei Fälle:
  - Berührung zweier Boote: das nach KVR ausweichpflichtige Boot dreht einen Kreis (Regel 13 Überholer weicht aus,
    Regel 12 Backbordbug weicht Steuerbordbug, gleicher Bug Luv weicht Lee). Beim Fangen zählt das Abschlagen nicht.
  - Tonne berührt: ein Kreis. Gilt für Bahnmarken und Start-/Zieltonnen, nicht beim Bojen sammeln und beim Aufschießer.
  - Mit offenem Strafkringel zählt der Zieldurchgang nicht (seit 27.11.): erst kringeln, dann noch einmal durchs Ziel.
  - Was als Kringel zählt (seit 28.11.): eine Wende und direkt danach eine Halse, oder umgekehrt, in derselben
    Drehrichtung und höchstens 15 s nacheinander (wie ein Kreis). Hin und her durch den Wind zählt nicht. Über dem
    Boot und auf dem Handy steht, was noch fehlt („Kringel: jetzt die Halse“). Computer-Boote drehen einen vollen Kreis.
- **Abwinde** (Schalter im Trainer unter Regeln und am Laptop, seit 28.11., Standard aus), möglichst wie echt:
  - Der Windschatten geht vom Segel aus und folgt dem Wind, den das fahrende Boot spürt (scheinbarer Wind): am Wind
    schräg nach achtern-Lee, auf Halbwind nach Lee, vor dem Wind nach vorn (wer vor dem Wind hinter einem anderen
    fährt, nimmt dem Vorderen den Wind).
  - Er beginnt am Achterliek (hinteres Ende des Segels), vorne schmal und spitz, nach hinten breiter, bis 7
    Bootslängen lang, in der Mitte am stärksten, zum Rand weich. Am stärksten 1–2 Bootslängen hinter dem Segel
    (bis 35 % weniger Wind), danach schwächer. Ein Boot in sicherer Leestellung (in Lee etwas voraus) bleibt frei.
  - Rückwind: wer am Wind dicht in Luv neben oder knapp hinter einem Boot fährt, bekommt dessen abgelenkten Wind ab
    (bis 15 % weniger). Wer in Lee vor einem anderen fährt („Lee-Position“), bleibt frei.
  - Mehrere Abwinde zählen zusammen (höchstens 50 % weniger). Der Windschatten wird als weiche, helle Fahne gezeichnet
    (wie glattes Wasser im Windloch; Böen sind dunkel),
    über betroffenen Booten steht z. B. „Abwind −20 %“.
  - Gilt in allen Übungen außer Ausweichen (die Ballonjagd hat ihre eigene Windschatten-Regel). Boote im Ziel nehmen
    keinen Wind mehr weg.
- **Im Ziel** (Up and Down und Regattabahnen, seit 27.11.): Boote, die durchs Ziel sind, werden blass ausgeblendet. Sie
  stoßen mit niemandem mehr zusammen und bekommen keine Strafkringel mehr; beim nächsten Start sind sie wieder normal.
- **Wenden und Halsen leicht/echt** (seit 20.11. neu verteilt):
  - "leicht": im Wind wirkt das Ruder auch ohne Fahrt (wie mit etwa halber Fahrt voraus), und lässt man die
    Pinne los, fällt der Bug zügig von selbst ab. Die Halse geht von allein.
  - "echt": die Wende braucht etwas Schwung. Ohne Fahrt wirkt das Ruder nicht, rückwärts andersherum (so kommt
    man aus dem Wind heraus); man kann auch wricken. Seit 27.11. braucht man weniger Schwung: im Wind wirkt das
    Ruder schon bei wenig Fahrt kräftiger, und das Boot gleitet länger durch den Wind. Vorher blieb man schon mit
    gut halber Fahrt hängen, jetzt erst mit sehr wenig. Bei der Halse bleibt der Baum drüben, bis man einmal kurz
    an der Schot zieht; dreht man ohne Zug zu weit, gibt es eine Patenthalse. Die kostet etwa ein Drittel der
    Fahrt, verteilt über gut eine halbe Sekunde (kein plötzliches Stehenbleiben mehr).
- **Spotlight**: am Trainer-Handy den Namen antippen, das Boot wird am Beamer hervorgehoben.
- **Computer-Boote** (Reiter Boote): Stärke schwach, mittel oder stark. Mittel ist Standard.
- **Wiederholung**: spielt die letzten 60 s mit Kursspuren in doppeltem Tempo ab (Taste R oder unter "Mehr").
- **Laylines** (Hilfen): gestrichelte Linien an allen Tonnen, die man gegen den Wind anliegt, und an den Enden einer Ziellinie in Luv. Grün = Steuerbordbug, rot = Backbordbug. Der Winkel kommt aus der Polare (bester Kurs am Wind) und dreht mit Winddrehern mit. Wirkt bei Kreuzen, Up and Down und Regattabahnen.

## Dateien

- `server.js`: liefert die Seiten aus und reicht die Handy-Eingaben ans Spiel weiter
- `system.js`, `auslastung.js`, `pi/`: alles für den Raspberry Pi (Einrichtung, Vollbild, Updates, Auslastung, Ausschalten). Auf dem Laptop ohne Wirkung.
- `optis.js`: liest den Empfänger der Opti-Fernbedienungen (USB) und meldet die Optis wie Handys an.
  Die Kalibrierung landet in `optis.json` (kann man löschen, dann einfach neu kalibrieren)
- `firmware/Opti_Fernbedienung/`: Programm für jeden Opti (ESP32-C3 SuperMini)
- `firmware/Opti_Empfaenger/`: Programm für den Empfänger am Laptop oder Pi (ESP8266 oder ESP32)
- `public/sim.js`: die Segelphysik. Oben im Block `TUNE` stehen alle Stellschrauben
  (Geschwindigkeit, Drehrate, Wendewinkel ...)
- `public/game.js`, `public/game.html`: das Spiel am Beamer
- `public/controller.html`: die Handy-Fernbedienung
- `public/trainer.html`: das Trainer-Menü fürs Handy
- `test/sim-test.js`: Physik-Tests (`node test/sim-test.js`)
- `website/`: die Website (GitHub Pages, mit `public/` als Demo)
- `hardware/cad/`: CadQuery-Skripte der Fernbedienung, des Empfänger-Gehäuses und des Kabelwicklers (`hardware/build.sh` baut alle 3D-Dateien)

## Steuerung

Am Handy: Steuer-Schieber nach rechts, Boot dreht nach rechts. Schot nach unten ziehen holt dicht,
nach oben fiert. Rückwärts wirkt das Ruder andersherum, wie im echten Boot.
An der Opti-Fernbedienung ist es wie im echten Opti: Pinne nach links (Backbord), Boot dreht nach rechts.
Die Pinne geht bis 80° zu jeder Seite, im Spiel genauso. Ganz eingeschlagen dreht das Boot mit viel Fahrt
schnell, aber das quer stehende Ruder bremst stark: Nach einer Sekunde ist die Fahrt mehr als halb weg und das
Drehen lässt nach. Ab etwa 50° erscheint der Hinweis „Zu viel Ruder: bremst". Am Handy und bei den
Computer-Booten geht das Ruder nur bis 45°.
**Wricken:** Bleibt man in der Wende im Wind stecken, kann man sich mit der Pinne herausdrehen: Pinne schnell
zur einen Seite schlagen und langsam zurückholen, mehrmals. Schnell nach rechts geschlagen dreht der Bug nach
links (wie beim Steuern). Gleich schnell hin und her bringt nichts. Wie in der Wettfahrtregel 42.3(d) wirkt es nur,
wenn das Boot langsam ist und höher als am Wind steht, und es treibt das Boot nicht vorwärts. Geht auch am Handy
(Steuer-Schieber schnell zur Seite ziehen), Computer-Boote wricken nicht.
Das Handy vibriert kurz bei Punkten und beim Frühstart (nur Android, iPhones können das im Browser nicht).

## Opti-Fernbedienungen

Jeder Opti hat einen ESP32-C3 SuperMini. Er funkt per ESP-NOW an einen ESP8266 oder ESP32, der per USB am Laptop
steckt. Ein WLAN-Router ist dafür nicht nötig. Handys brauchen weiterhin ein WLAN mit dem Laptop
(z. B. den Hotspot des Laptops).

### Verdrahtung im Opti

Alle Anschlüsse liegen auf einer Seite des SuperMini (5V, G, 3.3, 4, 3, …):

| Litze   | ESP32-C3 | wohin                                                       |
|---------|----------|-------------------------------------------------------------|
| Rot     | 3.3      | je ein Außenanschluss von Drehpoti (Pinne) und Schiebepoti   |
| Schwarz | G        | je der andere Außenanschluss                                 |
| Gelb    | GPIO 3   | Mittelanschluss Drehpoti = Pinne                             |
| Grün    | GPIO 4   | Mittelanschluss Schiebepoti = Schot                          |

Wie herum die Außenanschlüsse liegen, ist egal: das klärt die Kalibrierung.

### Programme aufspielen (Arduino IDE)

**Optis** (`firmware/Opti_Fernbedienung/Opti_Fernbedienung.ino`): Es ist ein Programm für alle Optis. Vor dem Hochladen
nur oben `OPTI_NR` ändern: 1 Tim, 2 Struppi, 3 Jim Knopf, 4 Lukas, 5 Emma, 6 Molly, 7 Faxe, 8 Snorre, 9 Tjure,
10 Botinator, 11 Test Opti. Die Namen stehen in der Liste direkt darunter (neuer Opti: hinten anhängen).
- Boardverwalter: „esp32" von Espressif
- Board: „ESP32C3 Dev Module", „USB CDC On Boot": Enabled
- Lötstellen prüfen: oben `KONTROLLAUSGABE = true`, dann stehen im Seriellen Monitor (115200) die Rohwerte von
  Pinne und Schot. Beim Bewegen müssen sich die Zahlen ändern (ungefähr 0 bis 4095). Danach wieder `false`.
- `TESTBEWEGUNG = true`: Die Potis werden nicht beachtet, die Fernbedienung bewegt Pinne und Schot selbst
  (8 s gleichmäßig hin und her, 2 s Pause). Ruckelt das Boot dann immer noch, liegt es nicht an Potis oder
  Mechanik, sondern an Funk, USB oder Spiel. Danach wieder `false`.
- Die blaue LED blitzt alle 2 s kurz, wenn der Empfänger zu hören ist, sonst blinkt sie langsam.

**Empfänger** (`firmware/Opti_Empfaenger/Opti_Empfaenger.ino`):
- Boardverwalter-URL `http://arduino.esp8266.com/stable/package_esp8266com_index.json`, dann „esp8266" installieren
- Board: „LOLIN(WEMOS) D1 R2 & mini" bzw. „NodeMCU 1.0 (ESP-12E Module)"
- Oder ein ESP32-Board (esp32-Core von Espressif), am besten mit eigenem USB-Chip (CP2102/CH340), Board „ESP32 Dev Module“.
  ESP32-C3/S3 mit USB direkt am Chip gehen auch, werden aber nur gesucht, wenn kein Empfänger mit USB-Chip steckt.
- Zum Prüfen: Seriellen Monitor auf 460800 Baud. Danach schließen, sonst kommt das Spiel nicht an den USB-Port.

In beiden Programmen steht oben `KANAL` (Funkkanal, Standard 1). Er muss überall gleich sein.

Tempo: Die Fernbedienung misst 200-mal pro Sekunde, glättet mit einem 1-Euro-Filter (in Ruhe ruhig, bei Bewegung
fast ohne Verzögerung) und sendet bei Bewegung sofort (knapp 30-mal pro Sekunde, oben im Programm: `MAX_PRO_SEKUNDE`; bis 12/2026 waren es 50),
in Ruhe gut 10-mal pro Sekunde. So ist der Funkkanal mit 10 Optis nur noch zu rund 40 % belegt statt zu 70 %.
Der Empfänger schreibt zu jedem Paket die Empfangszeit dazu und gibt es mit 460800 Baud weiter. Das Spiel spielt
die Werte genau in diesem Takt ab, ein paar Millisekunden versetzt und dazwischen gleitend. So ist die Bewegung
gleichmäßig, auch wenn USB und Browser die Werte ungleichmäßig liefern. Der Versatz stellt sich selbst ein
(meist 30 bis 40 ms).
Gefunkt wird mit 1 Mbit/s. Mit 6 Mbit/s (`FUNK_6MBIT = true` im Programm der Optis) bräuchte ein Paket nur ein
Fünftel der Funkzeit, aber im Test kam es damit nach ein paar Minuten immer wieder zu Aussetzern. Die Fernbedienung
schickt immer nur ein Paket auf einmal los: Kommt es nicht gleich durch, wird es wiederholt, und danach geht sofort
der neueste Wert raus (keine aufgestauten alten Werte).
Getestet mit 10 simulierten Optis, alle Pinnen gleichzeitig wild bewegt: Server, Trainer-Handy und Bild kommen mit.
(Bis 12/2026 brach mit Trainer-Handy und 9 bis 10 Fernbedienungen die Verbindung zum Beamer immer wieder für 1,5 s ab.)
Wackelkontakte an den Potis fängt die Fernbedienung ab: Springt ein Wert bis an das Ende des Messbereichs oder
unmöglich schnell, bleibt der letzte gute Wert stehen. Das wird gemeldet (siehe unten), damit man die Lötstelle
reparieren kann. Ein Empfänger mit älterem Programm (115200 Baud) wird vom Spiel trotzdem erkannt, ist aber
für viele Optis zu langsam.

### Spielen

1. Empfänger per USB an den Laptop, Spiel wie immer mit `start.bat` starten. Der Empfänger wird von selbst
   gefunden (im Startfenster steht „Empfänger gefunden"). Optis einstecken, sie erscheinen mit ihrem Namen.
2. Einmal kalibrieren, am besten allein: Trainer-Menü → Boote → „Alle Fernbedienungen kalibrieren" (oder am
   Laptop unter MEHR). Es gibt fünf Schritte ohne Zeitdruck: Pinne gerade, Pinne ganz links, Pinne ganz rechts,
   Schot ganz dicht, Schot ganz auf. Alle Fernbedienungen in die Stellung bringen und dann „Weiter" (Trainer-Menü,
   Enter oder Klick am Laptop; Rücktaste geht einen Schritt zurück, Esc bricht ab). Am Beamer sieht man jeden
   Opti als Balken. Gespeichert wird auf dem Laptop. Wer nicht bewegt wurde, behält seine alte Einstellung;
   so kann man auch nur einen neuen Opti nachkalibrieren. Ohne Kalibrierung geht es auch, aber ungenau.
   „Ganz links" und „ganz rechts" heißt am Anschlag (80°). Nach einem Umbau an der Pinne neu kalibrieren.
3. Im Trainer-Menü unter Boote sieht man jeden Opti mit zwei Balken (Pinne, Schot) und ob er kalibriert ist.

Schot: Schieber zu sich heranziehen = dicht holen, nach vorn = fieren.

**Ausweichen-Spiel:** Wer gerade nicht fährt, tippt mit der Pinne. Am Beamer steht unten, direkt über den
Zuschauer-Booten, ein kleiner Kasten mit den beiden Booten (seit 27.11.; vorher oben, da verdeckte er die Tonne): Pinne nach links drücken und kurz halten = linkes Boot, nach rechts = rechtes Boot. Bis die
Begegnung vorbei ist, kann man umentscheiden. In der Bootsliste steht dann „hat getippt ✓", und im Ergebnis
steht, wer mit der Pinne richtig lag (+1 Punkt, wie am Handy).
Die beiden Fahrer tippen nicht (unter dem Kasten steht „… fahren und tippen nicht"), ihre Pinne steuert nur.
Zu Beginn jeder Begegnung zählt die Pinne erst, wenn sie einmal in der Mitte war – so tippt niemand aus Versehen,
der gerade noch gesteuert hat.

### Wenn etwas nicht geht

- Hakelt oder hängt eine Fernbedienung: am Laptop Taste `D` zeigt je Opti, wie viele Werte pro Sekunde im Spiel
  ankommen, die längste Lücke dazwischen und wie viel unterwegs im Funk verloren geht. Beim Bewegen sollten es
  knapp 30 Werte/s und Lücken unter 60 ms sein. Viel Funkverlust: Empfänger näher heran oder anderen `KANAL` probieren.
  Viele Werte, aber große Lücken: die Werte kommen gebündelt über USB (Treiber, Hub, Energiesparen am Laptop).
- „Wackelkontakt Pinne" (oder Schot) im Trainer-Menü bzw. bei Taste `D`: Das Poti hatte kurz keinen Kontakt.
  Im Spiel wird es abgefangen, das Boot zuckt nicht. Trotzdem nachsehen: Lötstellen an Poti und Platine, vor allem
  das schwarze Kabel (G) und den Schleifer (Mitte), und ob das Kabel beim Bewegen der Pinne geknickt oder gezogen
  wird. Drückt die Pinne seitlich auf die Poti-Achse, kann auch das den Schleifer abheben.
- Empfänger wird gefunden, hört aber keinen Opti (LED blinkt nicht, „0 Optis"), obwohl er am Steckernetzteil
  funktioniert: Er liegt zu nah am Laptop oder an einem USB-Dongle/Hub. USB 3 stört das 2,4-GHz-Funkband.
  Empfänger per Kabel mindestens ca. 1 m weglegen (an einem Laptop hat das gereicht).
- Protokolle im Spiel-Ordner (werden bei jedem Start neu angelegt, der vorige Start bleibt als `…-vorher`):
  `opti-diagnose.txt` (jede Sekunde Funk, Lücken, Bildrate, Schwankung) und `opti-rohwerte.csv` (jedes Paket
  mit Zeit und Werten, lässt sich in Excel öffnen; die ersten rund 15 Minuten).

- Startfenster sagt „Funk-Teil fehlt": im Spiel-Ordner einmal `npm install` ausführen (Internet nötig).
- Empfänger wird nicht gefunden: anderes USB-Kabel probieren (manche können nur laden), Seriellen Monitor
  der Arduino IDE schließen. Im Startfenster steht, welche Ports geprüft werden und was dort ankommt.
  Notfalls den Port fest einstellen: im Startfenster vorher `set OPTI_PORT=COM5`.
- Empfänger „geht aus" und kommt erst nach Abziehen wieder: Das Öffnen des USB-Ports schaltet am ESP8266 die
  Leitungen zu Reset und Flash-Taste. Das Spiel öffnet den Port deshalb nur einmal und lässt ihn offen.
  Hilft auch die RST-Taste am ESP8266, war er im Flash-Modus.
- „COM3 ist offen, aber gar keine Zeilen", im Seriellen Monitor der Arduino IDE kommen die Daten aber: Der ESP hing
  im Flash-Modus. Bis 27.11. hielt das Spiel beim Öffnen die Leitung DTR an, dann zog das Board GPIO0 auf LOW; startete
  der ESP dann neu (z. B. kurzer Spannungseinbruch), war er stumm. Seit 27.11. bleiben DTR und RTS aus. Falls es doch
  passiert: Spiel schließen, Empfänger aus- und einstecken, Spiel neu starten.
  Wird der Empfänger eingesteckt, während das Spiel schon läuft, wartet das Spiel seit 27.11. erst 3 s, bis der ESP
  fertig gestartet ist („… ist neu da – kurz warten …"), und öffnet den Port dann.
- Opti erscheint nicht: LED blinkt langsam = hört den Empfänger nicht (anderer `KANAL`? Empfänger aus?).
- Zwei Optis mit gleichem Namen: der zweite bekommt eine „2" angehängt. Besser verschiedene Namen aufspielen.
- Ohne Hardware ausprobieren: `set OPTI_SIM=4` und dann `node server.js` startet vier simulierte Optis.

## Lizenz

GNU General Public License v3.0, siehe [LICENSE](LICENSE). Das Spiel darf frei benutzt, geändert und weitergegeben werden.
Wer eine geänderte Version weitergibt, muss den Quelltext unter derselben Lizenz mitgeben.

Die 3D-Dateien und CadQuery-Skripte in `hardware/` stehen unter CC BY-SA 4.0.

Mitgeliefert werden fremde Bausteine mit eigenen Lizenzen: die Pakete in `node_modules` (Lizenztext jeweils im Ordner) sowie
`NoSleep.min.js` und `qrcode.js` in `public/vendor`.
