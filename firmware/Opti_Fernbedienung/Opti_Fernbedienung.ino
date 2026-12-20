/*
 * Opti-Segelspiel – Fernbedienung (ESP32-C3 SuperMini)
 * ======================================================
 *
 * Für jeden Opti nur OPTI_NR ändern und dann hochladen:
 */
const int OPTI_NR = 1;  // welcher Opti das ist: 1 = Tim, 2 = Struppi, 3 = Jim Knopf ... (Liste darunter)
const int KANAL   = 1;   // Funkkanal 1 bis 13, muss beim Empfänger genauso eingestellt sein
const int MAX_PRO_SEKUNDE = 30;       // so oft funkt die Fernbedienung höchstens, wenn bewegt wird (bis 12/2026: 50).
                                      // Weniger = mehr Platz im Funkkanal, wenn alle gleichzeitig bewegen.
const bool KONTROLLAUSGABE = false;   // true: Rohwerte im Seriellen Monitor zeigen (nur zum Prüfen der Lötstellen)
const bool TESTBEWEGUNG   = false;   // true: Potis werden nicht beachtet, die Fernbedienung bewegt Pinne und Schot
                                     // selbst (8 s gleichmäßig hin und her, 2 s Pause). Zur Fehlersuche: ruckelt das
                                     // Boot dann immer noch, liegt es nicht an Potis oder Mechanik.

// Namen der Optis, so heißen die Boote im Spiel (höchstens 16 Zeichen). Neuer Opti: hinten anhängen.
const char *const OPTI_NAMEN[] = {
  "Tim",        // 1
  "Struppi",    // 2
  "Jim Knopf",  // 3
  "Lukas",      // 4
  "Emma",       // 5
  "Molly",      // 6
  "Faxe",       // 7
  "Snorre",     // 8
  "Tjure",      // 9
  "Botinator",  // 10
  "Test Opti",  // 11
};
/*
 * Alles darunter ist für alle Optis gleich.
 *
 * Was der Sketch macht:
 *  - liest Pinne (Drehpoti) und Schot (Schiebepoti) 200-mal pro Sekunde, filtert Wackelkontakte heraus und
 *    glättet mit einem 1-Euro-Filter
 *  - schickt die Werte per ESP-NOW an den Empfänger (ESP8266 am Laptop), ganz ohne WLAN-Router; sobald seine
 *    Adresse bekannt ist direkt an ihn, mit Bestätigung und automatischer Wiederholung bei Funkstörungen:
 *    sobald sich etwas bewegt bis zu 30-mal pro Sekunde, in Ruhe 10-mal pro Sekunde als Lebenszeichen
 *  - die Umrechnung (Mitte, Anschläge, Richtung) macht das Spiel, nach dem Kalibrieren im Trainer-Menü.
 *    Darum ist egal, wie herum die Potis angelötet sind.
 *
 * Verdrahtung (alle Lötpunkte liegen auf derselben Seite der Platine: 5V, G, 3.3, 4, 3, ...):
 *  - Rot    3.3  -> je ein Außenanschluss von Drehpoti und Schiebepoti
 *  - Schwarz G   -> je der andere Außenanschluss
 *  - Gelb   GPIO3 -> Mittelanschluss (Schleifer) Drehpoti  = Pinne
 *  - Grün   GPIO4 -> Mittelanschluss (Schleifer) Schiebepoti = Schot
 *
 * Arduino IDE:
 *  - Boardverwalter: "esp32" von Espressif installieren (Version 2.x oder 3.x geht beides)
 *  - Board: "ESP32C3 Dev Module" (oder "Nologo ESP32C3 Super Mini")
 *  - "USB CDC On Boot": Enabled  (sonst sieht man im Seriellen Monitor nichts)
 *  - Zum Prüfen der Lötstellen oben KONTROLLAUSGABE = true setzen und den Seriellen Monitor auf 115200 Baud
 *    öffnen: dort stehen alle halbe Sekunde die Rohwerte. Im Spielbetrieb wieder auf false.
 *
 * LED auf der Platine (blau):
 *  - kurzes Blitzen alle 2 s: Empfänger ist da, alles gut
 *  - langsames Blinken: kein Empfänger zu hören (Empfänger aus? anderer KANAL?)
 */

#include <Arduino.h>
#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>
#include <esp_idf_version.h>

// ---------------------------------------------------------------- Pins
const int PIN_PINNE = 3;   // GPIO3, ADC1
const int PIN_SCHOT = 4;   // GPIO4, ADC1
const int PIN_LED   = 8;   // blaue LED, leuchtet bei LOW

// ---------------------------------------------------------------- Funk-Paket (muss zum Empfänger passen)
struct __attribute__((packed)) OptiPaket {
  char     magic[4];   // "SVK1"
  uint8_t  typ;        // 1 = Werte
  uint8_t  flags;      // Bit 0-5: längste Pause zwischen zwei Messungen seit dem letzten Paket, in 2-ms-Schritten
                       // (höchstens 126 ms); Bit 7: Wackelkontakt an der Pinne, Bit 6: an der Schot (Diagnose)
  uint16_t seq;        // laufende Nummer
  uint16_t pinne;      // Rohwert 0..4095
  uint16_t schot;      // Rohwert 0..4095
  uint8_t  nameLen;
  char     name[17];
};

struct __attribute__((packed)) BakePaket {   // kommt vom Empfänger
  char     magic[4];   // "SVKE"
  uint8_t  typ;        // 2 = Bake
  uint8_t  kanal;
  uint16_t optis;
  uint32_t uptime;
};

// Zustand des Glättungsfilters (steht hier oben, weil die Arduino IDE Funktionsköpfe automatisch
// an den Anfang setzt und der Typ dann schon bekannt sein muss)
struct Filter { float x; float dx; bool an; };
// Zustand des Wackelkontakt-Schutzes je Poti (aus demselben Grund hier oben)
struct Poti { float letzt; float schritt; float kand; bool gueltig; bool sprung; uint32_t sprungSeit; bool aussetzer; bool warVoll; };
// Rückmeldung nach dem Senden: ab ESP-IDF 5.5 (esp32-Core 3.3) bekommt sie statt der Adresse eine Info-Struktur
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 5, 0)
typedef esp_now_send_info_t SendeInfo;
#else
typedef uint8_t SendeInfo;
#endif

// Funk-Geschwindigkeit: ESP-NOW sendet normal mit 1 Mbit/s, dann belegt jedes Paket den Funkkanal gut 1 ms.
// Mit 6 Mbit/s bräuchte ein Paket nur ein Fünftel davon (wichtig erst bei vielen Optis gleichzeitig).
// Getestet 19.11.2026 mit der ersten fertigen Fernbedienung: mit 6 Mbit/s nach 2-3 Minuten immer wieder Aussetzer
// bis 1,5 s (der Empfänger hörte nichts, danach kamen die aufgestauten Pakete auf einmal). Mit 1 Mbit/s lief es
// vorher stundenlang ohne Aussetzer. Deshalb aus. (6 Mbit/s ist empfindlicher gegen Störungen und schwächeren Empfang.)
const bool FUNK_6MBIT = false;

// Immer nur ein Paket unterwegs: Kommt ein Paket nicht durch, wiederholt der Funk es ein paar Mal. Würde man
// währenddessen weiter senden, stauen sich alte Werte auf und kommen später alle auf einmal an (Ruckeln).
// So wird nach einer Störung sofort der neueste Wert geschickt.
static volatile bool imFlug = false;
static volatile uint32_t flugSeit = 0;
static volatile uint32_t fehlgeschlagen = 0;   // Pakete, die trotz Wiederholung nicht ankamen (für die Kontrollausgabe)

static const uint8_t BROADCAST[6] = { 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF };
static OptiPaket paket;
static volatile uint32_t letzteBake = 0;   // millis() der letzten Bake vom Empfänger

// Adresse des Empfängers (aus seiner Bake). Ist sie bekannt, wird direkt an ihn gesendet statt an alle:
// dann bestätigt der Empfänger jedes Paket, und ein im Funk verlorenes Paket wird sofort wiederholt.
static volatile uint8_t bakeMac[6];
static volatile bool bakeMacNeu = false;
static uint8_t empfMac[6];
static bool empfBekannt = false;

// ---------------------------------------------------------------- Empfang (nur die Bake)
static void bakeAuswerten(const uint8_t *mac, const uint8_t *data, int len) {
  if (len < (int)sizeof(BakePaket)) return;
  const BakePaket *b = (const BakePaket *)data;
  if (memcmp(b->magic, "SVKE", 4) != 0 || b->typ != 2) return;
  letzteBake = millis();
  if (mac && memcmp((const void *)bakeMac, mac, 6) != 0) {
    memcpy((void *)bakeMac, mac, 6);
    bakeMacNeu = true;
  }
}

#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
static void beiEmpfang(const esp_now_recv_info_t *info, const uint8_t *data, int len) { bakeAuswerten(info ? info->src_addr : NULL, data, len); }
#else
static void beiEmpfang(const uint8_t *mac, const uint8_t *data, int len) { bakeAuswerten(mac, data, len); }
#endif

// Rückmeldung nach dem Senden (angekommen oder trotz Wiederholung nicht); ab ESP-IDF 5.5 andere Form
static void gesendet(bool ok) {
  if (!ok) fehlgeschlagen++;
  imFlug = false;
}
static void beiGesendet(const SendeInfo *info, esp_now_send_status_t st) { (void)info; gesendet(st == ESP_NOW_SEND_SUCCESS); }

// Funk-Geschwindigkeit für einen Partner einstellen (ab ESP-IDF 5.2 je Partner, davor für alle zusammen)
static void funkTempo(const uint8_t *mac) {
  if (!FUNK_6MBIT) return;
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 2, 0)
  esp_now_rate_config_t rc;
  memset(&rc, 0, sizeof(rc));
  rc.phymode = WIFI_PHY_MODE_11G;
  rc.rate = WIFI_PHY_RATE_6M;
  esp_now_set_peer_rate_config(mac, &rc);
#else
  (void)mac;
  esp_wifi_config_espnow_rate(WIFI_IF_STA, WIFI_PHY_RATE_6M);
#endif
}

// neuen Empfänger als festen Partner eintragen (im loop, nicht im Funk-Kontext)
static void empfaengerUebernehmen() {
  if (!bakeMacNeu) return;
  bakeMacNeu = false;
  if (empfBekannt) esp_now_del_peer(empfMac);
  memcpy(empfMac, (const void *)bakeMac, 6);
  esp_now_peer_info_t peer;
  memset(&peer, 0, sizeof(peer));
  memcpy(peer.peer_addr, empfMac, 6);
  peer.channel = KANAL;
  peer.ifidx = WIFI_IF_STA;
  peer.encrypt = false;
  esp_err_t e = esp_now_add_peer(&peer);
  empfBekannt = (e == ESP_OK || e == ESP_ERR_ESPNOW_EXIST);
  if (empfBekannt) funkTempo(empfMac);
}

// ---------------------------------------------------------------- Messen
const uint32_t MESS_MS      = 5;    // alle 5 ms messen
// Kleinster Abstand zwischen zwei Paketen. 17.12.2026 (Trainer: „wenn alle ihre Pinne schnell bewegt haben, kam es
// manchmal zu Problemen“): vorher 20 ms. Ein Paket belegt den Funkkanal mit 1 Mbit/s samt Bestätigung gut 1,1 ms; bei
// 10 Optis mit 50 Paketen war er damit zu über der Hälfte voll (mit den Wartezeiten dazwischen rund 70 %), und jede
// Wiederholung machte es schlimmer. Mit 30 Paketen sind es rund 40 %.
const uint32_t MIN_ABSTAND  = 1000 / MAX_PRO_SEKUNDE;
const uint32_t MAX_ABSTAND  = 100;  // spätestens alle 100 ms senden, auch wenn sich nichts bewegt
const int      SCHWELLE     = 2;    // ab dieser Änderung (ADC-Schritte) wird gesendet; in Bewegung schon ab 1

// Wackelkontakt-Schutz. Hat ein Poti kurz keinen Kontakt (Lötstelle, Kabel, Schleifer), springt der Messwert
// meist bis an das obere Ende des Messbereichs (4095) und wieder zurück. Im Spiel zuckt dann das Ruder.
//  - Einzelmessungen ab VOLL zählen nicht (der Messbereich des ESP endet bei etwa 2,9 V, darüber steht 4095).
//    Sind die meisten am Anschlag, bleibt der letzte gute Wert stehen. Steht das Poti wirklich am Ende des
//    Messbereichs, ist der letzte gute Wert ohnehin fast derselbe.
//  - Ein Sprung um mehr als SPRUNG in 5 ms ist von Hand unmöglich (ganz durch in 5 ms). So ein Sprung wird bis
//    zu SPRUNG_MS lang nicht übernommen; bleibt der neue Wert länger, ist er echt.
const int      VOLL      = 4090;
const float    SPRUNG    = 600;   // Rohschritte in 5 ms; von Hand schafft man höchstens etwa 250
const uint32_t SPRUNG_MS = 100;

// 16 Messungen; ohne die am Anschlag, und davon das Mittel der mittleren Hälfte (einzelne Ausreißer fallen raus).
// false: Messung unbrauchbar (fast alles am Anschlag)
static bool messen(int pin, float &wert) {
  int v[16], n = 0;
  for (int i = 0; i < 16; i++) {
    int a = analogRead(pin);
    if (a < VOLL) v[n++] = a;
  }
  if (n < 8) return false;
  for (int i = 1; i < n; i++) {   // sortieren
    int x = v[i], j = i - 1;
    while (j >= 0 && v[j] > x) { v[j + 1] = v[j]; j--; }
    v[j + 1] = x;
  }
  int lo = n / 4, hi = n - n / 4;
  long summe = 0;
  for (int i = lo; i < hi; i++) summe += v[i];
  wert = (float)summe / (float)(hi - lo);
  return true;
}

// Messwert prüfen: gibt den Wert zurück, der weiterverarbeitet wird, und merkt sich Aussetzer für die Diagnose
static float pruefen(Poti &p, bool ok, float wert, uint32_t jetzt) {
  if (!ok) {
    if (!p.gueltig) return (float)VOLL;   // seit dem Einschalten am Anschlag: dann ist das eben der Wert
    if (p.letzt < VOLL - 300) p.aussetzer = true;   // von weit weg an den Anschlag gesprungen: Wackelkontakt
    p.warVoll = true;
    return p.letzt;
  }
  // nach einer Zeit am Anschlag gilt der erste gute Wert sofort: die Pinne kann inzwischen bewegt worden sein
  bool direkt = p.warVoll;
  p.warVoll = false;
  float d = wert - p.letzt;
  // war das Poti schon schnell in diese Richtung unterwegs (z. B. Schot ganz schnell durchgezogen), ist auch ein
  // großer Schritt echt: ein Wackelkontakt springt aus dem Stand
  bool schonSchnell = ((d > 0) == (p.schritt > 0)) && fabsf(p.schritt) > SPRUNG / 4;
  if (p.gueltig && !direkt && !schonSchnell && fabsf(d) > SPRUNG) {
    if (!p.sprung) {   // erster Wert nach dem Sprung: abwarten, was als Nächstes kommt
      p.sprung = true; p.sprungSeit = jetzt; p.kand = wert;
      return p.letzt;
    }
    // läuft der Wert weiter in dieselbe Richtung, ist es eine echte, sehr schnelle Bewegung (Schot durchgezogen);
    // ein Wackelkontakt springt auf einen Wert und bleibt dort oder springt zurück
    float k = p.kand - p.letzt;
    bool weiter = ((d > 0) == (k > 0)) && fabsf(d) > fabsf(k) + 50;
    p.kand = wert;
    if (!weiter && jetzt - p.sprungSeit < SPRUNG_MS) { p.aussetzer = true; return p.letzt; }
  }
  p.sprung = false;
  p.schritt = (p.gueltig && !direkt) ? d : 0;
  p.letzt = wert;
  p.gueltig = true;
  return wert;
}
static Poti potiP = { 0, 0, 0, false, false, 0, false, false }, potiS = { 0, 0, 0, false, false, 0, false, false };

// "1-Euro-Filter" (Casiez u. a. 2012): glättet in Ruhe stark (kein Zittern) und lässt bei Bewegung
// fast ohne Verzögerung durch. Durchgerechnet: langsame Bewegung ca. 10 ms, schnelle ca. 2 ms Verzögerung.
const float F_MIN_HZ = 1.0f;    // Grenzfrequenz in Ruhe
const float F_BETA   = 0.05f;   // wie stark die Grenzfrequenz mit der Geschwindigkeit steigt
const float F_D_HZ   = 1.0f;    // Glättung der Geschwindigkeit
static float filterAlpha(float hz, float dt) { float tau = 1.0f / (6.2831853f * hz); return 1.0f / (1.0f + tau / dt); }
static float filtern(Filter &f, float neu, float dt) {
  if (!f.an) { f.x = neu; f.dx = 0; f.an = true; return neu; }
  float dx = (neu - f.x) / dt;
  f.dx += filterAlpha(F_D_HZ, dt) * (dx - f.dx);
  float hz = F_MIN_HZ + F_BETA * fabsf(f.dx);
  f.x += filterAlpha(hz, dt) * (neu - f.x);
  return f.x;
}
static Filter filterP = { 0, 0, false }, filterS = { 0, 0, false };

// Testbewegung statt Potis (TESTBEWEGUNG = true): 8 s lang fährt die Pinne alle 4 s einmal ganz hin und her
// und die Schot langsamer auf und dicht, dann 2 s Stillstand in der Mitte. Ganz glatt, ohne Rauschen.
static void testWerte(uint32_t ms, float &p, float &s) {
  uint32_t z = ms % 10000;
  float t = (z < 8000 ? z : 8000) / 1000.0f;
  p = 2048.0f + 1500.0f * sinf(6.2831853f * t / 4.0f);
  s = 2048.0f + 1400.0f * sinf(6.2831853f * t / 8.0f);
}

static void funkStarten() {
  // nie mit einem WLAN verbinden oder danach suchen: dabei wechselt der Funk den Kanal und ist kurz taub
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(false);
  WiFi.disconnect();
  // Bekannte Schwäche vieler C3-SuperMini-Platinen: bei voller Sendeleistung ist der Funk oft schlechter.
  // Mit 8,5 dBm reicht es für ein paar Meter bis zum Laptop sicher.
  WiFi.setTxPower(WIFI_POWER_8_5dBm);
  esp_wifi_set_ps(WIFI_PS_NONE);   // Funk nie schlafen legen: sonst kommen Pakete gebündelt und verspätet
  esp_wifi_set_channel(KANAL, WIFI_SECOND_CHAN_NONE);

  if (esp_now_init() != ESP_OK) {
    Serial.println("ESP-NOW startet nicht, Neustart in 2 s");
    delay(2000);
    ESP.restart();
  }
  esp_now_register_recv_cb(beiEmpfang);
  esp_now_register_send_cb(beiGesendet);

  esp_now_peer_info_t peer;
  memset(&peer, 0, sizeof(peer));
  memcpy(peer.peer_addr, BROADCAST, 6);
  peer.channel = KANAL;
  peer.ifidx = WIFI_IF_STA;
  peer.encrypt = false;
  esp_now_add_peer(&peer);
  funkTempo(BROADCAST);
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_LED, OUTPUT);
  digitalWrite(PIN_LED, HIGH);   // aus
  analogReadResolution(12);

  memset(&paket, 0, sizeof(paket));
  memcpy(paket.magic, "SVK1", 4);
  paket.typ = 1;
  // Name aus der Liste; bei einer Nummer außerhalb der Liste heißt das Boot "Opti <Nummer>"
  static char optiName[17];
  const int anzahl = sizeof(OPTI_NAMEN) / sizeof(OPTI_NAMEN[0]);
  if (OPTI_NR >= 1 && OPTI_NR <= anzahl) strncpy(optiName, OPTI_NAMEN[OPTI_NR - 1], 16);
  else snprintf(optiName, sizeof(optiName), "Opti %d", OPTI_NR);
  optiName[16] = 0;
  size_t n = strlen(optiName);
  memcpy(paket.name, optiName, n);
  paket.nameLen = (uint8_t)n;

  funkStarten();
  // Messen und Senden als eigener Ablauf mit Priorität 5 (loop() hat 1, der Funk selbst deutlich mehr)
  xTaskCreate(funkAblauf, "funk", 4096, NULL, 5, NULL);

  char start[112];
  int sn = snprintf(start, sizeof(start), "\r\nOpti-Fernbedienung \"%s\", Kanal %d, MAC %s%s\r\n", paket.name, KANAL,
                    WiFi.macAddress().c_str(), TESTBEWEGUNG ? ", TESTBEWEGUNG (Potis aus)" : "");
  if (KONTROLLAUSGABE && sn > 0 && Serial.availableForWrite() >= sn) Serial.write((const uint8_t *)start, sn);
}

// ---------------------------------------------------------------- Messen und Senden
// Läuft als eigener Ablauf (FreeRTOS-Task) mit höherer Priorität als loop(): alle 5 ms, egal was loop()
// gerade macht. So kann keine langsame Kontrollausgabe oder Ähnliches das Funken aufhalten.
static void funkAblauf(void *arg) {
  (void)arg;
  TickType_t takt = xTaskGetTickCount();
  uint32_t letztesSenden = 0, pause = MAX_ABSTAND, mindest = MIN_ABSTAND, letzteMessung = millis(), taktMax = 0;
  for (;;) {
    vTaskDelayUntil(&takt, pdMS_TO_TICKS(MESS_MS));
    uint32_t jetzt = millis();
    uint32_t abstand = jetzt - letzteMessung;   // sollte 5 ms sein; mehr heißt: hier hing etwas
    letzteMessung = jetzt;
    if (abstand > taktMax) taktMax = abstand;

    empfaengerUebernehmen();

    float dt = MESS_MS / 1000.0f;
    float rp = 0, rs = 0;   // auch im Testbetrieb messen, damit der Ablauf gleich bleibt
    bool okP = messen(PIN_PINNE, rp), okS = messen(PIN_SCHOT, rs);
    rp = pruefen(potiP, okP, rp, jetzt);
    rs = pruefen(potiS, okS, rs, jetzt);
    if (TESTBEWEGUNG) testWerte(jetzt, rp, rs);
    float gp = filtern(filterP, rp, dt);
    float gs = filtern(filterS, rs, dt);

    int np = (int)(gp + 0.5f), ns = (int)(gs + 0.5f);
    int ap = abs(np - (int)paket.pinne), as = abs(ns - (int)paket.schot);
    bool inBewegung = fabsf(filterP.dx) > 60 || fabsf(filterS.dx) > 60;   // mehr als 60 ADC-Schritte pro Sekunde (kein Rauschen)
    bool bewegt = ap >= SCHWELLE || as >= SCHWELLE || (inBewegung && (ap >= 1 || as >= 1));
    uint32_t seit = jetzt - letztesSenden;
    // bei Bewegung sofort (aber nicht öfter als MAX_PRO_SEKUNDE), sonst als Lebenszeichen;
    // die Lebenszeichen bekommen etwas Zufall, damit nicht alle Optis immer gleichzeitig funken
    // ist das vorige Paket noch unterwegs (wird gerade wiederholt), warten; nach 60 ms ohne Rückmeldung trotzdem
    if (imFlug && jetzt - flugSeit > 60) imFlug = false;
    if (!imFlug && ((bewegt && seit >= mindest) || seit >= pause)) {
      letztesSenden = jetzt;
      pause = MAX_ABSTAND - 10 + (esp_random() % 20);
      mindest = MIN_ABSTAND - 5 + (esp_random() % 10);   // etwas Zufall, sonst funken zwei Optis dauernd im selben Moment
      paket.seq++;
      paket.pinne = (uint16_t)np;
      paket.schot = (uint16_t)ns;
      paket.flags = (uint8_t)((taktMax / 2 > 63 ? 63 : taktMax / 2) | (potiP.aussetzer ? 0x80 : 0) | (potiS.aussetzer ? 0x40 : 0));
      taktMax = 0;
      potiP.aussetzer = potiS.aussetzer = false;
      // an den bekannten Empfänger (mit Bestätigung und Wiederholung), sonst an alle
      bool direkt = empfBekannt && (jetzt - letzteBake) < 1500;
      imFlug = true;
      flugSeit = jetzt;
      if (esp_now_send(direkt ? empfMac : BROADCAST, (const uint8_t *)&paket, sizeof(paket)) != ESP_OK) imFlug = false;
    }
  }
}

void loop() {
  static uint32_t naechsteAusgabe = 0;
  uint32_t jetzt = millis();

  // LED: Empfänger da -> kurzes Blitzen alle 2 s, sonst langsames Blinken
  bool empfaengerDa = (jetzt - letzteBake) < 1500;
  bool an = empfaengerDa ? (jetzt % 2000) < 60 : (jetzt % 1000) < 500;
  digitalWrite(PIN_LED, an ? LOW : HIGH);

  // Kontrollausgabe für den Seriellen Monitor (nur wenn oben eingeschaltet, und nur wenn im USB-Puffer Platz ist)
  if (KONTROLLAUSGABE && (int32_t)(jetzt - naechsteAusgabe) >= 0) {
    naechsteAusgabe = jetzt + 500;
    char zeile[96];
    int n = snprintf(zeile, sizeof(zeile), "Pinne %4u   Schot %4u   Empfänger: %s   nicht angekommen: %lu\r\n",
                     (unsigned)paket.pinne, (unsigned)paket.schot, empfaengerDa ? "ja" : "NEIN", (unsigned long)fehlgeschlagen);
    if (n > 0 && Serial.availableForWrite() >= n) Serial.write((const uint8_t *)zeile, n);
  }
  delay(20);
}
