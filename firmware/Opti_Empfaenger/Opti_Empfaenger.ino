/*
 * Opti-Segelspiel – Empfänger am Laptop oder Raspberry Pi
 * (ESP8266, z. B. Wemos D1 mini oder NodeMCU, oder ein ESP32-Board)
 * ===================================================================================
 *
 * Einstellung (muss zu den Optis passen):
 */
const int KANAL = 1;   // Funkkanal 1 bis 13, genauso wie KANAL in den Opti-Fernbedienungen
/*
 * Was der Sketch macht:
 *  - empfängt die Pakete aller Optis per ESP-NOW (kein WLAN-Router nötig)
 *  - gibt sie als Textzeilen über USB an den Laptop weiter; der Spiel-Server findet den Empfänger von selbst
 *  - schickt 4-mal pro Sekunde eine kurze "Bake" an die Optis, damit deren LED zeigt, dass der Empfänger da ist
 *
 * Arduino IDE, ESP8266:
 *  - Boardverwalter-URL: http://arduino.esp8266.com/stable/package_esp8266com_index.json
 *  - Boardverwalter: "esp8266" installieren
 *  - Board: "LOLIN(WEMOS) D1 R2 & mini" bzw. "NodeMCU 1.0 (ESP-12E Module)"
 * Arduino IDE, ESP32 (esp32-Core 2.x oder 3.x von Espressif):
 *  - am besten ein Board mit eigenem USB-Chip (CP2102 oder CH340), z. B. "ESP32 Dev Module"
 *  - ESP32-C3/S3 mit USB direkt am Chip gehen auch ("USB CDC On Boot": Enabled). Dann den Empfänger allein
 *    an den Rechner stecken: Fernbedienungen am selben Rechner würden sonst mit geprüft.
 *  - Zeigt die LED nichts an, oben bei LED_PIN die Nummer der LED eintragen (oft 2, beim C3 SuperMini 8)"
 *  - Zum Prüfen: Seriellen Monitor auf 460800 Baud. Dort erscheinen Zeilen wie
 *        O A0B1C2D3E4F5 2048 3100 517 40211
 *    (Opti-MAC, Pinne, Schot, laufende Nummer, Empfangszeit). Danach den Monitor schließen, sonst kommt das Spiel nicht an den Port.
 *
 * Ausgabe an den Laptop (eine Zeile pro Meldung, 460800 Baud – schnell genug für 10 Optis mit je 50 Werten pro
 * Sekunde; das Spiel kommt auch mit älteren Empfängern auf 115200 Baud zurecht):
 *   #SVK-EMPFAENGER 1 kanal=1 optis=3        Lebenszeichen, alle 2 s
 *   O <mac> <pinne> <schot> <nr> <zeit> <h> <w>  Werte eines Optis (bis 50-mal pro Sekunde je Opti), nr = laufende
 *                                             Nummer (zeigt Funkverlust), zeit = Empfangszeit in ms (0..65535);
 *                                             daran sieht das Spiel, ob Lücken im Funk oder erst am PC entstehen;
 *                                             h = längste Pause in der Fernbedienung seit dem letzten Paket (ms),
 *                                             w = so lange lag das Paket im Empfänger, bevor es ausgegeben wurde (ms)
 *   N <mac> <name>                            Name eines Optis (beim ersten Paket, danach alle 2 s)
 *
 * LED (blau, auf dem ESP-Modul): blitzt kurz bei jedem empfangenen Paket.
 */

#if defined(ESP32)
#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>
#else
#include <ESP8266WiFi.h>
#include <espnow.h>
extern "C" {
#include <user_interface.h>
}
#endif

// LED: Pin und ob sie bei LOW leuchtet. -1 = keine LED.
#if defined(LED_BUILTIN)
const int LED_PIN = LED_BUILTIN;
#elif defined(CONFIG_IDF_TARGET_ESP32C3)
const int LED_PIN = 8;    // ESP32-C3 SuperMini
#else
const int LED_PIN = -1;
#endif
#if defined(ESP32) && !defined(CONFIG_IDF_TARGET_ESP32C3)
const uint8_t LED_AN = HIGH;   // die meisten ESP32-Boards
#else
const uint8_t LED_AN = LOW;    // ESP8266 und ESP32-C3 SuperMini
#endif

// ---------------------------------------------------------------- Funk-Pakete (müssen zur Fernbedienung passen)
struct __attribute__((packed)) OptiPaket {
  char     magic[4];   // "SVK1"
  uint8_t  typ;        // 1 = Werte
  uint8_t  flags;
  uint16_t seq;
  uint16_t pinne;
  uint16_t schot;
  uint8_t  nameLen;
  char     name[17];
};

struct __attribute__((packed)) BakePaket {
  char     magic[4];   // "SVKE"
  uint8_t  typ;        // 2 = Bake
  uint8_t  kanal;
  uint16_t optis;
  uint32_t uptime;
};

static uint8_t BROADCAST[6] = { 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF };

// ---------------------------------------------------------------- Puffer: der Empfang läuft im Funk-Kontext,
// dort soll nichts Langsames passieren. Ausgegeben wird in loop().
struct Eintrag {
  uint8_t mac[6];
  uint16_t zeit;   // Empfangszeit (millis, untere 16 Bit)
  OptiPaket p;
};
static const int PUFFER = 64;
static Eintrag puffer[PUFFER];
static volatile uint8_t kopf = 0, schwanz = 0;
static volatile uint32_t verloren = 0;
static volatile uint32_t letzterEmpfang = 0;

// bekannte Optis (für die Namenszeilen und die Zählung)
struct Bekannt {
  uint8_t mac[6];
  uint32_t zuletzt;
  uint32_t nameZuletzt;
  char name[17];
  bool belegt;
};
static const int MAX_OPTIS = 24;
static Bekannt optis[MAX_OPTIS];

static void paketAblegen(const uint8_t *mac, const uint8_t *data, int len) {
  if (!mac || len < (int)sizeof(OptiPaket)) return;
  const OptiPaket *p = (const OptiPaket *)data;
  if (memcmp(p->magic, "SVK1", 4) != 0 || p->typ != 1) return;
  uint8_t naechster = (kopf + 1) % PUFFER;
  if (naechster == schwanz) { verloren++; return; }   // Puffer voll: Paket verwerfen
  memcpy(puffer[kopf].mac, mac, 6);
  puffer[kopf].zeit = (uint16_t)millis();
  memcpy(&puffer[kopf].p, p, sizeof(OptiPaket));
  kopf = naechster;
  letzterEmpfang = millis();
}

#if defined(ESP32) && defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
static void beiEmpfang(const esp_now_recv_info_t *info, const uint8_t *data, int len) { paketAblegen(info ? info->src_addr : NULL, data, len); }
#elif defined(ESP32)
static void beiEmpfang(const uint8_t *mac, const uint8_t *data, int len) { paketAblegen(mac, data, len); }
#else
static void beiEmpfang(uint8_t *mac, uint8_t *data, uint8_t len) { paketAblegen(mac, data, len); }
#endif

static void macHex(const uint8_t *mac, char *out) {
  static const char H[] = "0123456789ABCDEF";
  for (int i = 0; i < 6; i++) { out[i * 2] = H[mac[i] >> 4]; out[i * 2 + 1] = H[mac[i] & 15]; }
  out[12] = 0;
}

static void nameAusgeben(Bekannt &o) {
  char m[13];
  macHex(o.mac, m);
  Serial.print("N ");
  Serial.print(m);
  Serial.print(' ');
  Serial.println(o.name);
  o.nameZuletzt = millis();
}

static void nameUebernehmen(Bekannt &o, const OptiPaket &p) {
  int n = p.nameLen > 16 ? 16 : p.nameLen;
  memcpy(o.name, p.name, n);
  o.name[n] = 0;
  for (int k = 0; k < n; k++) if ((uint8_t)o.name[k] < 32) o.name[k] = ' ';   // keine Steuerzeichen
}

static Bekannt *merken(const uint8_t *mac, const OptiPaket &p) {
  int frei = -1, aeltester = 0;
  for (int i = 0; i < MAX_OPTIS; i++) {
    if (optis[i].belegt && memcmp(optis[i].mac, mac, 6) == 0) {
      // Name geändert (Opti neu bespielt)? Dann gleich neu melden
      int n = p.nameLen > 16 ? 16 : p.nameLen;
      if ((int)strlen(optis[i].name) != n || memcmp(optis[i].name, p.name, n) != 0) {
        nameUebernehmen(optis[i], p);
        nameAusgeben(optis[i]);
      }
      return &optis[i];
    }
    if (!optis[i].belegt && frei < 0) frei = i;
    if (optis[i].zuletzt < optis[aeltester].zuletzt) aeltester = i;
  }
  int i = frei >= 0 ? frei : aeltester;
  Bekannt &o = optis[i];
  memcpy(o.mac, mac, 6);
  o.belegt = true;
  o.zuletzt = millis();
  nameUebernehmen(o, p);
  nameAusgeben(o);   // neuer Opti: Name sofort melden
  return &o;
}

static int aktiveOptis() {
  int n = 0;
  uint32_t jetzt = millis();
  for (int i = 0; i < MAX_OPTIS; i++) if (optis[i].belegt && jetzt - optis[i].zuletzt < 3000) n++;
  return n;
}

void setup() {
  Serial.begin(460800);
  if (LED_PIN >= 0) { pinMode(LED_PIN, OUTPUT); digitalWrite(LED_PIN, !LED_AN); }   // aus

  // nie mit einem WLAN verbinden oder danach suchen (falls auf dem ESP8266 noch Zugangsdaten von einem
  // früheren Programm gespeichert sind): beim Suchen wechselt der Funk den Kanal und verpasst Pakete
  WiFi.persistent(false);
#if !defined(ESP32)
  wifi_station_set_auto_connect(false);
#endif
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(false);
  WiFi.disconnect();
#if defined(ESP32)
  esp_wifi_set_ps(WIFI_PS_NONE);        // Funk nie schlafen legen, sonst kommen Pakete verspätet oder gar nicht
  esp_wifi_set_channel(KANAL, WIFI_SECOND_CHAN_NONE);
#else
  WiFi.setSleepMode(WIFI_NONE_SLEEP);   // Funk nie schlafen legen, sonst kommen Pakete verspätet oder gar nicht
  wifi_set_channel(KANAL);
#endif

  if (esp_now_init() != 0) {
    Serial.println("#FEHLER ESP-NOW startet nicht, Neustart");
    delay(2000);
    ESP.restart();
  }
#if defined(ESP32)
  esp_now_register_recv_cb(beiEmpfang);
  esp_now_peer_info_t peer = {};
  memcpy(peer.peer_addr, BROADCAST, 6);
  peer.channel = KANAL;
  peer.ifidx = WIFI_IF_STA;
  peer.encrypt = false;
  esp_now_add_peer(&peer);
#else
  esp_now_set_self_role(ESP_NOW_ROLE_COMBO);
  esp_now_register_recv_cb(beiEmpfang);
  esp_now_add_peer(BROADCAST, ESP_NOW_ROLE_COMBO, KANAL, NULL, 0);
#endif

  Serial.println();
  Serial.print("#SVK-EMPFAENGER 1 kanal=");
  Serial.print(KANAL);
  Serial.print(" mac=");
  Serial.println(WiFi.macAddress());
}

void loop() {
  uint32_t jetzt = millis();

  // empfangene Pakete ausgeben
  int runde = 0;
  while (schwanz != kopf && runde++ < 32) {
    Eintrag &e = puffer[schwanz];
    Bekannt *o = merken(e.mac, e.p);
    o->zuletzt = jetzt;
    char m[13];
    macHex(e.mac, m);
    // kompakte Zeile; 10 Optis mit 50 Paketen pro Sekunde brauchen gut ein Viertel von 460800 Baud
    Serial.print("O ");
    Serial.print(m);
    Serial.print(' ');
    Serial.print(e.p.pinne);
    Serial.print(' ');
    Serial.print(e.p.schot);
    Serial.print(' ');
    Serial.print(e.p.seq);
    Serial.print(' ');
    Serial.print(e.zeit);
    Serial.print(' ');
    Serial.print((unsigned)e.p.flags * 2);   // längste Pause in der Fernbedienung (ms), zur Diagnose
    Serial.print(' ');
    Serial.println((uint16_t)((uint16_t)millis() - e.zeit));   // so lange lag das Paket hier im Puffer (ms)
    schwanz = (schwanz + 1) % PUFFER;
  }

  // Namen regelmäßig wiederholen (falls das Spiel erst später startet), immer nur einen pro Durchlauf
  static int namensIndex = 0;
  for (int k = 0; k < MAX_OPTIS; k++) {
    Bekannt &o = optis[namensIndex];
    namensIndex = (namensIndex + 1) % MAX_OPTIS;
    if (o.belegt && jetzt - o.zuletzt < 3000 && jetzt - o.nameZuletzt > 2000) { nameAusgeben(o); break; }
  }

  // Bake an die Optis
  static uint32_t naechsteBake = 0;
  if ((int32_t)(jetzt - naechsteBake) >= 0) {
    naechsteBake = jetzt + 250;
    BakePaket b;
    memcpy(b.magic, "SVKE", 4);
    b.typ = 2;
    b.kanal = (uint8_t)KANAL;
    b.optis = (uint16_t)aktiveOptis();
    b.uptime = jetzt;
    esp_now_send(BROADCAST, (uint8_t *)&b, sizeof(b));
  }

  // Lebenszeichen an den Laptop
  static uint32_t naechstesLeben = 0;
  if ((int32_t)(jetzt - naechstesLeben) >= 0) {
    naechstesLeben = jetzt + 2000;
    Serial.print("#SVK-EMPFAENGER 1 kanal=");
    Serial.print(KANAL);
    Serial.print(" optis=");
    Serial.print(aktiveOptis());
    Serial.print(" verloren=");
    Serial.println(verloren);
  }

  // LED blitzt bei Empfang
  if (LED_PIN >= 0) digitalWrite(LED_PIN, (jetzt - letzterEmpfang) < 30 ? LED_AN : !LED_AN);
  delay(1);
}
