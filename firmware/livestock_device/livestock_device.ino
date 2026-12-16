// Livestock Guardian: one program for every device (ESP32). The type is chosen on its setup page:
//   Wi-Fi collar   reads the sensors and posts them over Wi-Fi
//   LoRa gateway   receives LoRa collars and posts their readings over Wi-Fi
//   LoRa collar    reads the sensors and sends them to the gateway by radio, for animals outside the Wi-Fi range
// Readings go to the website, which stores them in the customer's own Firebase.
// Nothing is configured in code: without settings the ESP32 opens the hotspot "Livestock-XXXXXX" with a setup page.
// Hold the BOOT button for 5 seconds while it runs to open the setup page again.
// Libraries: LoRa (Sandeep Mistry), OneWire, DallasTemperature, DHT sensor library, TinyGPSPlus, ArduinoJson 7
// tools/build-firmware.sh makes the files that the website installs.
#include <SPI.h>
#include <LoRa.h>
#include <map>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <DHT.h>
#include <TinyGPSPlus.h>
#include "root_ca.h"
#include "lora_packet.h"

#define FIRMWARE_VERSION "2.0.0"
#ifndef DEFAULT_SERVER
#define DEFAULT_SERVER "https://livestock-guardian-system.onrender.com"
#endif
#define SETUP_PASSWORD "farmsetup"  // of the setup hotspot; also shown on the website

const int PIN_DS18B20 = 4, PIN_DHT = 27, PIN_PULSE = 34, PIN_BATTERY = 35, PIN_GPS_RX = 16, PIN_GPS_TX = 17;
const int PIN_LORA_SS = 5, PIN_LORA_RST = 14, PIN_LORA_DIO0 = 26;  // SCK 18, MISO 19, MOSI 23
const int PIN_BUTTON = 0, PIN_LED = 2;
const int BATTERY_FULL_MV = 4200, BATTERY_EMPTY_MV = 3300;
const int BUFFER_SIZE = 600, BATCH_SIZE = 40;
const uint32_t SETUP_TIMEOUT_MS = 10 * 60000;

enum Role : uint8_t { WIFI_COLLAR, GATEWAY, LORA_COLLAR };

struct Settings {
  Role role;
  String ssid, pass, key, server, node, secret;
  uint32_t freq;   // LoRa, in kHz
  uint8_t spread;  // LoRa spreading factor
  uint16_t interval;
  uint8_t dht;  // 0 = not fitted, 11 or 22
  bool temp, pulse, battery;
  bool proven;  // these settings have worked at least once

  bool usesWifi() const { return role != LORA_COLLAR; }
  bool usesLora() const { return role != WIFI_COLLAR; }
  bool complete() const { return (!usesWifi() || (ssid.length() && key.length())) && (!usesLora() || secret.length()); }
} cfg;

struct Reading {
  char node[25];
  int64_t takenAt;  // milliseconds since start
  int64_t ts;       // real time, fixed at the first upload attempt so that a retry never creates a duplicate
  float body, ambient, humidity;
  double lat, lng;
  int16_t bpm, battery, rssi;  // negative battery and zero bpm or rssi mean "no value"

  Reading() : node(""), takenAt(0), ts(0), body(NAN), ambient(NAN), humidity(NAN), lat(NAN), lng(NAN), bpm(0), battery(-1), rssi(0) {}
};

Preferences prefs;
OneWire oneWire(PIN_DS18B20);
DallasTemperature bodySensor(&oneWire);
DHT *dht = nullptr;
TinyGPSPlus gps;
WebServer web(80);
DNSServer dns;
Reading *buffer;
int head = 0, used = 0;
uint32_t dropped = 0;
SemaphoreHandle_t lock;
std::map<String, uint32_t> lastSeq;
uint32_t seq = 0;
int64_t clockOffset = 0;  // server time minus our uptime, learned from every reply
uint32_t nextReading = 0;

int64_t uptimeMs() { return esp_timer_get_time() / 1000; }

String chipId() {
  char id[7];
  snprintf(id, sizeof(id), "%06X", (unsigned)((ESP.getEfuseMac() >> 24) & 0xFFFFFF));
  return id;
}

void loadSettings() {
  cfg.role = (Role)prefs.getUChar("role", WIFI_COLLAR);
  cfg.secret = prefs.getString("secret", "");
  cfg.freq = prefs.getUInt("freq", 865500);
  cfg.spread = prefs.getUChar("spread", 9);
  cfg.ssid = prefs.getString("ssid", "");
  cfg.pass = prefs.getString("pass", "");
  cfg.key = prefs.getString("key", "");
  cfg.server = prefs.getString("server", DEFAULT_SERVER);
  cfg.node = prefs.getString("node", "LG-" + chipId());
  cfg.interval = prefs.getUShort("interval", 60);
  cfg.dht = prefs.getUChar("dht", 22);
  cfg.temp = prefs.getBool("temp", true);
  cfg.pulse = prefs.getBool("pulse", true);
  cfg.battery = prefs.getBool("battery", true);
  cfg.proven = prefs.getBool("proven", false);
}

/** Restarts into the setup page. The reason is shown there. */
void openSetup(const String &reason) {
  Serial.println("Opening setup: " + reason);
  prefs.putString("reason", reason);
  prefs.putBool("setup", true);
  delay(200);
  ESP.restart();
}

/** Work that must continue during every wait: GPS input and the setup button. */
void background() {
  static uint32_t pressedAt = 0;
  while (Serial2.available()) gps.encode(Serial2.read());
  if (digitalRead(PIN_BUTTON) == HIGH) pressedAt = 0;
  else if (!pressedAt) pressedAt = millis() | 1;
  else if (millis() - pressedAt > 5000) openSetup("");
}

// ---------- Setup page ----------

String escapeHtml(const String &s) {
  String out;
  for (char c : s) {
    if (c == '&') out += "&amp;";
    else if (c == '<') out += "&lt;";
    else if (c == '>') out += "&gt;";
    else if (c == '"') out += "&quot;";
    else if (c == '\'') out += "&#39;";
    else out += c;
  }
  return out;
}

const char PAGE_HEAD[] PROGMEM = R"(<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Device setup</title><style>
body{font:17px/1.5 system-ui,sans-serif;margin:0;background:#f1f4f7;color:#0b1f3a}main{max-width:460px;margin:auto;padding:24px 20px 48px}h1{font-size:26px;margin:0 0 6px}p{margin:0 0 16px;color:#52637a}
label{display:block;font-weight:600;margin:16px 0 5px}input,select,button{font:inherit;width:100%;box-sizing:border-box;padding:12px;border:1px solid #8b9bb0;border-radius:10px;background:#fff;color:inherit}
label.c{display:flex;gap:10px;align-items:center;font-weight:400;margin:10px 0}label.c input{width:22px;height:22px}button{background:#1e7f4f;color:#fff;border:0;font-weight:600;margin-top:24px}
.e{background:#fdecea;color:#8f1d14;padding:12px;border-radius:10px}details{margin-top:22px}summary{font-weight:600;padding:6px 0}fieldset{border:0;padding:0;margin:0}small{color:#52637a}</style></head><body><main>)";

void sendPage(int status, const String &content) {
  web.sendHeader("Cache-Control", "no-store");
  web.send(status, "text/html; charset=utf-8", String(FPSTR(PAGE_HEAD)) + content + "</main></body></html>");
}

String networkOptions;
void scanNetworks() {
  int n = WiFi.scanNetworks();
  String seen = "\n";
  networkOptions = "";
  for (int i = 0; i < n; i++) {
    String name = WiFi.SSID(i);
    if (!name.length() || seen.indexOf("\n" + name + "\n") >= 0) continue;
    seen += name + "\n";
    networkOptions += "<option value=\"" + escapeHtml(name) + "\">";
  }
  WiFi.scanDelete();
}

void sendForm(const String &problem) {
  auto tick = [](const char *name, const char *label, bool on) {
    return String("<label class=c><input type=checkbox name=") + name + (on ? " checked>" : ">") + label + "</label>";
  };
  auto option = [](uint32_t value, const char *label, uint32_t current) {
    return String("<option value=") + value + (current == value ? " selected>" : ">") + label + "</option>";
  };
  auto secret = [](const char *id, const char *name, const char *label, const char *type, int maxLength, bool saved, const char *hint) {
    return String("<label for=") + id + ">" + label + "</label><input id=" + id + " name=" + name + " type=" + type + " maxlength=" + maxLength
      + " autocapitalize=none autocorrect=off autocomplete=off placeholder=\"" + (saved ? "Leave empty to keep the saved one" : hint) + "\">";
  };
  // Each group lists the device types that need it; the script hides and switches off the others.
  String h = "<h1>Set up this device</h1><p>Device " + chipId() + ". Everything is saved on the device itself.</p>";
  if (problem.length()) h += "<p class=e>" + escapeHtml(problem) + "</p>";
  h += "<form method=post action=/save><label for=r>Device type</label><select id=r name=role>";
  h += option(WIFI_COLLAR, "Collar with Wi-Fi", cfg.role) + option(GATEWAY, "Farm gateway (Wi-Fi and LoRa)", cfg.role) + option(LORA_COLLAR, "Collar with LoRa", cfg.role) + "</select>";
  h += "<fieldset data-r=01><label for=s>Wi-Fi name (2.4 GHz)</label><input id=s name=ssid list=n required maxlength=32 autocapitalize=none autocorrect=off value=\"" + escapeHtml(cfg.ssid) + "\"><datalist id=n>" + networkOptions + "</datalist>";
  h += secret("p", "pass", "Wi-Fi password", "password", 63, cfg.pass.length(), "") + secret("k", "key", "Device key from the website", "text", 100, cfg.key.length(), "lgs_...") + "</fieldset>";
  h += "<fieldset data-r=12>" + secret("l", "secret", "Farm radio password", "text", 64, cfg.secret.length(), "16 or more characters") + "<small>Your own text. The same on the gateway and every LoRa collar.</small>";
  h += "<label for=f>LoRa module</label><select id=f name=freq>" + option(865500, "865.5 MHz (India)", cfg.freq) + option(868100, "868.1 MHz (Europe)", cfg.freq) + option(915000, "915 MHz (Americas)", cfg.freq) + option(433000, "433 MHz", cfg.freq) + "</select><small>It must match your module and your country's rules.</small></fieldset>";
  h += "<fieldset data-r=02><label for=i>Collar ID</label><input id=i name=node required maxlength=24 pattern=\"[A-Za-z0-9_\\-]+\" value=\"" + escapeHtml(cfg.node) + "\"><small>Different for each animal, for example LG-001</small>";
  h += "<label>Sensors fitted</label>" + tick("temp", "Body temperature (DS18B20)", cfg.temp) + tick("pulse", "Pulse sensor", cfg.pulse) + tick("battery", "Battery level wires", cfg.battery);
  h += "<label for=d>Air sensor</label><select id=d name=dht>" + option(22, "DHT22", cfg.dht) + option(11, "DHT11", cfg.dht) + option(0, "Not fitted", cfg.dht) + "</select></fieldset>";
  h += "<details><summary>Advanced</summary><fieldset data-r=01><label for=u>Server address</label><input id=u name=server required maxlength=120 autocapitalize=none value=\"" + escapeHtml(cfg.server) + "\"></fieldset>";
  h += "<fieldset data-r=02><label for=t>Seconds between readings</label><input id=t name=interval type=number min=30 max=3600 required value=" + String(cfg.interval) + "></fieldset>";
  h += "<fieldset data-r=12><label for=x>LoRa range (spreading factor)</label><input id=x name=spread type=number min=7 max=12 required value=" + String(cfg.spread) + "><small>12 reaches further but is slower. The same on the gateway and every LoRa collar.</small></fieldset></details>";
  h += "<button>Save and connect</button></form><script>var r=document.getElementById('r');function u(){document.querySelectorAll('fieldset').forEach(function(f){f.hidden=f.disabled=f.dataset.r.indexOf(r.value)<0})}r.onchange=u;u()</script>";
  sendPage(problem.length() ? 422 : 200, h);
}

void handleSave() {
  auto text = [](const char *name) { String v = web.arg(name); v.trim(); return v; };
  int role = web.arg("role").toInt();
  if (role < WIFI_COLLAR || role > LORA_COLLAR) return sendForm("Choose the device type.");
  cfg.role = (Role)role;  // cfg keeps what was typed if the form is shown again; flash is written only when all is valid
  String key = cfg.key, pass = cfg.pass, secret = cfg.secret;
  String problem;
  if (cfg.usesWifi()) {
    String ssid = web.arg("ssid");
    if (web.arg("pass").length() || ssid != cfg.ssid) pass = web.arg("pass");
    if (text("key").length()) key = text("key");
    cfg.ssid = ssid;
    cfg.server = text("server");
    while (cfg.server.endsWith("/")) cfg.server.remove(cfg.server.length() - 1);
    if (!ssid.length()) problem = "Enter the Wi-Fi name.";
    else if (pass.length() && pass.length() < 8) problem = "The Wi-Fi password has at least 8 characters.";
    else if (!key.startsWith("lgs_")) problem = "The device key starts with lgs_. Copy it from the website.";
    else if (!cfg.server.startsWith("https://") && !cfg.server.startsWith("http://")) problem = "The server address starts with https://";
  }
  if (cfg.usesLora()) {
    if (text("secret").length()) secret = text("secret");
    cfg.freq = web.arg("freq").toInt();
    cfg.spread = constrain(web.arg("spread").toInt(), 7, 12);
    if (cfg.freq != 433000 && cfg.freq != 868100 && cfg.freq != 915000) cfg.freq = 865500;
    if (secret.length() < 16) problem = "The farm radio password needs 16 or more characters.";
  }
  if (cfg.role != GATEWAY) {
    cfg.node = text("node");
    cfg.interval = constrain(web.arg("interval").toInt(), 30, 3600);
    cfg.dht = web.arg("dht").toInt();
    cfg.temp = web.hasArg("temp"); cfg.pulse = web.hasArg("pulse"); cfg.battery = web.hasArg("battery");
    bool ok = cfg.node.length() > 0 && cfg.node.length() <= 24;
    for (char c : cfg.node) if (!isalnum((unsigned char)c) && c != '-' && c != '_') ok = false;
    if (!ok) problem = "Use only letters, digits, - and _ in the collar ID.";
  }
  if (problem.length()) return sendForm(problem);

  prefs.putUChar("role", cfg.role);
  prefs.putString("ssid", cfg.ssid); prefs.putString("pass", pass); prefs.putString("key", key); prefs.putString("server", cfg.server);
  prefs.putString("secret", secret); prefs.putUInt("freq", cfg.freq); prefs.putUChar("spread", cfg.spread);
  prefs.putString("node", cfg.node); prefs.putUShort("interval", cfg.interval); prefs.putUChar("dht", cfg.dht);
  prefs.putBool("temp", cfg.temp); prefs.putBool("pulse", cfg.pulse); prefs.putBool("battery", cfg.battery);
  prefs.putBool("proven", false);
  String next = cfg.role == GATEWAY ? "The gateway is connecting now. It is shown online on the website within about two minutes."
    : "<strong>" + cfg.node + "</strong> is connecting now. It appears on the website under Sensor nodes within about two minutes.";
  sendPage(200, "<h1>Saved</h1><p>" + next + "</p><p>If something does not work, the hotspot opens again and this page shows the reason.</p>");
  delay(1500);
  ESP.restart();
}

void runSetup() {
  String reason = prefs.getString("reason", "");
  prefs.putString("reason", "");
  prefs.putBool("setup", false);
  String name = "Livestock-" + chipId();
  WiFi.mode(WIFI_AP_STA);
  scanNetworks();
  WiFi.mode(WIFI_AP);
  WiFi.softAP(name.c_str(), SETUP_PASSWORD);
  delay(200);
  dns.start(53, "*", WiFi.softAPIP());
  web.on("/", HTTP_GET, [reason]() { sendForm(reason); });
  web.on("/save", HTTP_POST, handleSave);
  // Phones look for the internet. This answer makes them open the setup page.
  web.onNotFound([]() { web.sendHeader("Location", "http://" + WiFi.softAPIP().toString() + "/"); web.send(302, "text/plain", ""); });
  web.begin();
  Serial.printf("Setup: join Wi-Fi %s (password %s) and open http://%s\n", name.c_str(), SETUP_PASSWORD, WiFi.softAPIP().toString().c_str());
  uint32_t idleSince = millis();
  for (;;) {
    dns.processNextRequest();
    web.handleClient();
    digitalWrite(PIN_LED, millis() / 150 % 2);
    if (WiFi.softAPgetStationNum()) idleSince = millis();
    // A device that has settings tries them again by itself, for example after the router was off.
    if (cfg.complete() && millis() - idleSince > SETUP_TIMEOUT_MS) ESP.restart();
    delay(2);
  }
}

// ---------- Sensors ----------

/** Beats per minute, or 0 when there is no steady pulse. Takes about 12 seconds. */
int readHeartRate() {
  const uint32_t SETTLE_MS = 2000, TOTAL_MS = 12000;
  const int MIN_SWING = 120;  // 12-bit ADC units; below this the sensor is not touching skin
  uint16_t gaps[48];
  int count = 0;
  float low = 4095, high = 0;
  bool above = false;
  uint32_t lastBeat = 0, start = millis();
  while (millis() - start < TOTAL_MS) {
    int v = analogRead(PIN_PULSE);
    high = v > high ? v : high - (high - low) * 0.002f;
    low = v < low ? v : low + (high - low) * 0.002f;
    float swing = high - low, mid = low + swing * 0.6f;
    if (millis() - start > SETTLE_MS && swing > MIN_SWING) {
      if (!above && v > mid) {
        above = true;
        uint32_t now = millis(), gap = now - lastBeat;
        if (!lastBeat || gap >= 240) {  // faster than 250 BPM is noise
          if (lastBeat && gap < 3000 && count < 48) gaps[count++] = gap;
          lastBeat = now;
        }
      } else if (above && v < low + swing * 0.45f) above = false;
    }
    background();
    delay(4);
  }
  if (count < 5) return 0;
  std::sort(gaps, gaps + count);
  int median = gaps[count / 2], steady = 0;
  for (int i = 0; i < count; i++) if (abs((int)gaps[i] - median) < median / 5) steady++;
  return steady * 10 >= count * 6 ? 60000 / median : 0;  // an irregular signal is movement, not a pulse
}

void store(const Reading &r) {
  xSemaphoreTake(lock, portMAX_DELAY);
  if (used == BUFFER_SIZE) { head = (head + 1) % BUFFER_SIZE; used--; dropped++; }  // full: lose the oldest
  buffer[(head + used++) % BUFFER_SIZE] = r;
  xSemaphoreGive(lock);
}

Reading readSensors() {
  Reading r;
  strlcpy(r.node, cfg.node.c_str(), sizeof(r.node));
  if (cfg.temp) {
    bodySensor.requestTemperatures();
    r.body = bodySensor.getTempCByIndex(0);  // -127 means unplugged; the website reports it as a sensor fault
  }
  if (dht) { r.ambient = dht->readTemperature(); r.humidity = dht->readHumidity(); }
  if (cfg.pulse) r.bpm = readHeartRate();
  if (cfg.battery) {
    uint32_t mv = 0;
    for (int i = 0; i < 16; i++) mv += analogReadMilliVolts(PIN_BATTERY);
    r.battery = constrain(map(mv / 8, BATTERY_EMPTY_MV, BATTERY_FULL_MV, 0, 100), 0, 100);  // 16 readings, x2 for the divider
  }
  // Never reuse an old position as current
  if (gps.location.isValid() && gps.location.age() < 10000) { r.lat = gps.location.lat(); r.lng = gps.location.lng(); }
  r.takenAt = uptimeMs();
  return r;
}

// ---------- LoRa ----------

void startLora() {
  LoRa.setPins(PIN_LORA_SS, PIN_LORA_RST, PIN_LORA_DIO0);
  uint32_t start = millis();
  while (!LoRa.begin(cfg.freq * 1000L)) {
    Serial.println("LoRa module not found, check wiring");
    if (!cfg.proven && millis() - start > 10000) openSetup("The LoRa module was not found. Check its wiring and 3.3 V, then save again.");
    for (int i = 0; i < 300; i++) { background(); delay(10); }
  }
  LoRa.setSpreadingFactor(cfg.spread);
  LoRa.setTxPower(17);
  LoRa.enableCrc();
}

/** Packet: LG1|node|seq|body|ambient|humidity|bpm|lat|lng|battery|signature. An empty field means no value. */
void sendByRadio(const Reading &r) {
  // The gateway drops repeated numbers, so they keep rising after a restart. Saving every 100th spares the flash.
  if (++seq % 100 == 0) prefs.putUInt("seq", seq);
  auto num = [](double v, int digits) { return isnan(v) ? String() : String(v, digits); };
  String body = String("LG1|") + r.node + "|" + seq + "|" + num(r.body, 1) + "|" + num(r.ambient, 1) + "|" + num(r.humidity, 0) + "|"
    + (r.bpm ? String(r.bpm) : String()) + "|" + num(r.lat, 6) + "|" + num(r.lng, 6) + "|" + (r.battery >= 0 ? String(r.battery) : String());
  LoRa.beginPacket();
  LoRa.print(body + "|" + packetMac(body, cfg.secret.c_str()));
  LoRa.endPacket();
}

void receiveByRadio() {
  if (!LoRa.parsePacket()) return;
  String packet, body;
  while (LoRa.available() && packet.length() < 240) packet += (char)LoRa.read();
  if (!packetValid(packet, cfg.secret.c_str(), body)) { Serial.println("Ignored packet with wrong signature"); return; }
  String part[10];
  int n = 0, from = 0;
  while (n < 10) {
    int cut = body.indexOf('|', from);
    part[n++] = cut < 0 ? body.substring(from) : body.substring(from, cut);
    if (cut < 0) break;
    from = cut + 1;
  }
  if (n != 10 || !part[1].length() || part[1].length() > 24) return;
  uint32_t number = strtoul(part[2].c_str(), nullptr, 10);
  auto known = lastSeq.find(part[1]);
  if (known != lastSeq.end() && number <= known->second) return;  // repeated or replayed packet
  lastSeq[part[1]] = number;

  auto num = [&part](int i) { return part[i].length() ? strtod(part[i].c_str(), nullptr) : NAN; };
  Reading r;
  strlcpy(r.node, part[1].c_str(), sizeof(r.node));
  r.body = num(3); r.ambient = num(4); r.humidity = num(5);
  r.bpm = part[6].toInt();
  r.lat = num(7); r.lng = num(8);
  if (part[9].length()) r.battery = part[9].toInt();
  r.rssi = LoRa.packetRssi();
  r.takenAt = uptimeMs();
  store(r);
  Serial.printf("%s seq %u, %d dBm, %d waiting\n", r.node, number, r.rssi, used);
}

// ---------- Upload ----------

/** Sends up to count readings, or an empty hello. Returns the HTTP status, negative when there was no answer. */
int upload(int count) {
  JsonDocument doc;
  JsonObject info = doc["gateway"].to<JsonObject>();
  info["firmware"] = FIRMWARE_VERSION;
  info["wifiRssi"] = WiFi.RSSI();
  info["uptimeSec"] = (uint32_t)(uptimeMs() / 1000);
  xSemaphoreTake(lock, portMAX_DELAY);
  count = min(count, used);
  uint32_t droppedBefore = dropped;
  info["buffered"] = used - count;
  JsonArray list = doc["readings"].to<JsonArray>();
  for (int i = 0; i < count; i++) {
    Reading &r = buffer[(head + i) % BUFFER_SIZE];
    if (!r.ts) r.ts = clockOffset + r.takenAt;
    JsonObject o = list.add<JsonObject>();
    o["node"] = r.node;
    o["ts"] = r.ts;
    if (!isnan(r.body)) o["bodyTemp"] = serialized(String(r.body, 1));
    if (!isnan(r.ambient)) o["ambientTemp"] = serialized(String(r.ambient, 1));
    if (!isnan(r.humidity)) o["humidity"] = serialized(String(r.humidity, 0));
    if (r.bpm) o["heartRate"] = r.bpm;
    if (!isnan(r.lat)) { o["lat"] = serialized(String(r.lat, 6)); o["lng"] = serialized(String(r.lng, 6)); }
    if (r.battery >= 0) o["battery"] = r.battery;
    if (r.rssi) o["rssi"] = r.rssi;
  }
  String json;
  serializeJson(doc, json);
  xSemaphoreGive(lock);

  HTTPClient http;
  WiFiClient plain;
  WiFiClientSecure secure;
  String url = cfg.server + "/api/ingest";
  bool tls = url.startsWith("https://");
  if (tls) secure.setCACert(ROOT_CA);
  if (!(tls ? http.begin(secure, url) : http.begin(plain, url))) return -1;
  http.setTimeout(60000);  // a sleeping server can need a minute to wake up
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", cfg.key);
  int status = http.POST(json);
  String reply = status > 0 ? http.getString() : String();
  http.end();
  if (status == 200) {
    JsonDocument answer, filter;
    filter["serverTime"] = true;
    if (!deserializeJson(answer, reply, DeserializationOption::Filter(filter))) {
      int64_t serverTime = answer["serverTime"] | (int64_t)0;
      if (serverTime) clockOffset = serverTime - uptimeMs();
    }
  } else Serial.printf("Upload failed: %d %s\n", status, status > 0 ? reply.substring(0, 160).c_str() : HTTPClient::errorToString(status).c_str());
  if (status == 200 || status == 400 || status == 413) {  // a batch that can never be accepted must not block the rest
    xSemaphoreTake(lock, portMAX_DELAY);
    int remove = min(used, max(0, count - (int)(dropped - droppedBefore)));  // some may have been overwritten meanwhile
    head = (head + remove) % BUFFER_SIZE;
    used -= remove;
    xSemaphoreGive(lock);
  }
  return status;
}

/** New settings that never worked lead back to the setup page with the reason. Later faults are only retried. */
void checkFirstContact(int status, int failures) {
  if (cfg.proven) return;
  if (status == 200) { cfg.proven = true; prefs.putBool("proven", true); }
  else if (status == 401 || status == 410) openSetup("The website did not accept the device key. Create a new key and enter it here.");
  else if (status == 403) openSetup("The farm account is not active, or its Firebase is not connected yet.");
  else if (failures >= 4) openSetup("Wi-Fi works, but the website did not answer. Check the internet connection and the server address under Advanced.");
}

// Runs on the other core, so a slow internet connection never delays the sensors or misses a radio packet.
void uploadTask(void *) {
  const uint32_t HEARTBEAT_MS = 60000;
  uint32_t wait = 1000, retry = 5000, lastContact = 0, lastJoin = millis(), start = millis();
  int failures = 0;
  for (;;) {
    vTaskDelay(pdMS_TO_TICKS(wait));
    wait = 1000;
    if (WiFi.status() != WL_CONNECTED) {  // out of range: readings wait in memory
      if (!cfg.proven && millis() - start > 60000) openSetup("Could not join the Wi-Fi \"" + cfg.ssid + "\". Check the name and password. The ESP32 uses 2.4 GHz only.");
      if (millis() - lastJoin > 30000) { lastJoin = millis(); WiFi.reconnect(); }
      continue;
    }
    bool hello = clockOffset == 0;  // the first request is empty: it checks the key and teaches the correct time
    if (!hello && !used && millis() - lastContact < HEARTBEAT_MS) continue;
    int status = upload(hello ? 0 : BATCH_SIZE);
    if (status == 200) {
      failures = 0;
      retry = 5000;
      lastContact = millis();
      digitalWrite(PIN_LED, HIGH); vTaskDelay(pdMS_TO_TICKS(80)); digitalWrite(PIN_LED, LOW);
      if (used) wait = 200;
    } else {
      failures++;
      wait = retry;
      retry = min<uint32_t>(retry * 2, 60000);
    }
    checkFirstContact(status, failures);
  }
}

// ---------- Start ----------

void setup() {
  Serial.begin(115200);
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_LED, OUTPUT);
  prefs.begin("collar", false);
  loadSettings();
  WiFi.persistent(false);
  if (!cfg.complete() || prefs.getBool("setup", false)) runSetup();

  if (cfg.role != GATEWAY) {
    Serial2.begin(9600, SERIAL_8N1, PIN_GPS_RX, PIN_GPS_TX);
    if (cfg.temp) bodySensor.begin();
    if (cfg.dht) { dht = new DHT(PIN_DHT, cfg.dht); dht->begin(); }
  }
  if (cfg.usesLora()) startLora();
  if (cfg.role == LORA_COLLAR) {
    seq = prefs.getUInt("seq", 0) + 100;
    prefs.putUInt("seq", seq);
    prefs.putBool("proven", true);
  }
  if (cfg.usesWifi()) {
    lock = xSemaphoreCreateMutex();
    buffer = (Reading *)calloc(BUFFER_SIZE, sizeof(Reading));
    if (!buffer) { Serial.println("Not enough memory"); delay(5000); ESP.restart(); }
    WiFi.mode(WIFI_STA);
    WiFi.setAutoReconnect(true);
    WiFi.begin(cfg.ssid.c_str(), cfg.pass.c_str());
    xTaskCreatePinnedToCore(uploadTask, "upload", 16384, nullptr, 1, nullptr, 0);
  }
  Serial.printf("%s ready\n", cfg.role == GATEWAY ? "Gateway" : cfg.node.c_str());
}

void loop() {
  background();
  if (cfg.role == GATEWAY) receiveByRadio();
  else if ((int32_t)(millis() - nextReading) >= 0) {
    // A random offset keeps hundreds of collars from sending at the same moment.
    nextReading = millis() + cfg.interval * 1000UL + esp_random() % 5000;
    Reading r = readSensors();
    if (cfg.role == LORA_COLLAR) sendByRadio(r);
    else {
      if (WiFi.status() == WL_CONNECTED) r.rssi = WiFi.RSSI();
      store(r);
    }
    Serial.printf("%s body %.1f, pulse %d, battery %d, GPS %s\n", r.node, r.body, r.bpm, r.battery, isnan(r.lat) ? "no" : "yes");
    if (cfg.role == LORA_COLLAR) { digitalWrite(PIN_LED, HIGH); delay(80); digitalWrite(PIN_LED, LOW); }
  }
  delay(2);
}
