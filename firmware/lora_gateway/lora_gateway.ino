// Livestock Guardian: LoRa gateway (ESP32 + Wi-Fi)
// Receives signed packets from all cattle nodes and posts them to the website, which stores them in your own Firebase.
// Keeps the last 600 readings while the internet is down and sends them later with their original time.
// Libraries (Library Manager): LoRa by Sandeep Mistry, ArduinoJson (version 7)
#include <SPI.h>
#include <LoRa.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <map>
#include "config.h"
#include "root_ca.h"
#include "lora_packet.h"

#define FIRMWARE_VERSION "1.0.0"
const int BUFFER_SIZE = 600, BATCH_SIZE = 40;
const uint32_t HEARTBEAT_MS = 60000;

struct Reading {
  char node[25];
  char field[7][12];  // bodyTemp, ambientTemp, humidity, heartRate, lat, lng, battery; empty = no value
  int16_t rssi;
  int64_t heardAt;    // milliseconds since start
  int64_t ts;         // real time, fixed at the first upload attempt so that a retry never creates a duplicate
};
const char *KEYS[7] = {"bodyTemp", "ambientTemp", "humidity", "heartRate", "lat", "lng", "battery"};

Reading *buffer;
int head = 0, used = 0;
uint32_t dropped = 0;
SemaphoreHandle_t lock;
std::map<String, uint32_t> lastSeq;
int64_t clockOffset = 0;  // server time minus our uptime, learned from every reply

int64_t uptimeMs() { return esp_timer_get_time() / 1000; }

void store(const Reading &r) {
  xSemaphoreTake(lock, portMAX_DELAY);
  if (used == BUFFER_SIZE) { head = (head + 1) % BUFFER_SIZE; used--; dropped++; }  // full: lose the oldest
  buffer[(head + used++) % BUFFER_SIZE] = r;
  xSemaphoreGive(lock);
}

void handlePacket(const String &packet, int rssi) {
  String body;
  if (!packetValid(packet, LORA_SECRET, body)) { Serial.println("Ignored packet with wrong signature"); return; }
  String part[10];
  int n = 0, from = 0;
  while (n < 10) {
    int cut = body.indexOf('|', from);
    part[n++] = cut < 0 ? body.substring(from) : body.substring(from, cut);
    if (cut < 0) break;
    from = cut + 1;
  }
  if (n != 10 || part[1].length() == 0 || part[1].length() > 24) return;
  uint32_t seq = strtoul(part[2].c_str(), nullptr, 10);
  auto known = lastSeq.find(part[1]);
  if (known != lastSeq.end() && seq <= known->second) return;  // repeated or replayed packet
  lastSeq[part[1]] = seq;

  Reading r = {};
  strlcpy(r.node, part[1].c_str(), sizeof(r.node));
  for (int i = 0; i < 7; i++) strlcpy(r.field[i], part[3 + i].c_str(), sizeof(r.field[i]));
  r.rssi = rssi;
  r.heardAt = uptimeMs();
  store(r);
  Serial.printf("%s seq %u, %d dBm, %d waiting\n", r.node, seq, rssi, used);
}

/** Sends one batch, or an empty heartbeat. Returns false when it should be retried later. */
bool upload(int count) {
  JsonDocument doc;
  JsonObject info = doc["gateway"].to<JsonObject>();
  info["firmware"] = FIRMWARE_VERSION;
  info["wifiRssi"] = WiFi.RSSI();
  info["uptimeSec"] = (uint32_t)(uptimeMs() / 1000);
  JsonArray list = doc["readings"].to<JsonArray>();

  xSemaphoreTake(lock, portMAX_DELAY);
  count = min(count, used);
  info["buffered"] = used - count;
  uint32_t droppedBefore = dropped;
  for (int i = 0; i < count; i++) {
    Reading &r = buffer[(head + i) % BUFFER_SIZE];
    if (!r.ts) r.ts = clockOffset + r.heardAt;
    JsonObject o = list.add<JsonObject>();
    o["node"] = r.node;
    o["ts"] = r.ts;
    o["rssi"] = r.rssi;
    for (int k = 0; k < 7; k++) if (r.field[k][0]) o[KEYS[k]] = serialized(String(r.field[k]));
  }
  String json;
  serializeJson(doc, json);
  xSemaphoreGive(lock);

  HTTPClient http;
  WiFiClient plain;
  WiFiClientSecure secure;
  String url = String(SERVER_URL) + "/api/ingest";
  bool tls = url.startsWith("https://");
  if (tls) secure.setCACert(ROOT_CA);
  if (!(tls ? http.begin(secure, url) : http.begin(plain, url))) return false;
  http.setTimeout(20000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);
  int status = http.POST(json);
  String reply = status > 0 ? http.getString() : String();
  http.end();

  if (status == 200) {
    JsonDocument answer, filter;
    filter["serverTime"] = true;
    filter["rejected"] = true;
    if (!deserializeJson(answer, reply, DeserializationOption::Filter(filter))) {
      int64_t serverTime = answer["serverTime"] | (int64_t)0;
      if (serverTime) clockOffset = serverTime - uptimeMs();
      if (answer["rejected"] | 0) Serial.printf("Server rejected %d readings\n", (int)answer["rejected"]);
    }
  } else {
    Serial.printf("Upload failed: %d %s\n", status, status > 0 ? reply.substring(0, 160).c_str() : http.errorToString(status).c_str());
    if (status == 401 || status == 410) Serial.println("Check DEVICE_KEY: it was replaced or the gateway was deleted");
    // A request the server can never accept must not block everything behind it.
    if (status != 400 && status != 413) return false;
  }
  xSemaphoreTake(lock, portMAX_DELAY);
  int remove = min(used, max(0, count - (int)(dropped - droppedBefore)));  // the oldest may have been overwritten meanwhile
  head = (head + remove) % BUFFER_SIZE;
  used -= remove;
  xSemaphoreGive(lock);
  return true;
}

// Runs on the other core, so a slow internet connection never makes the gateway miss LoRa packets.
void uploadTask(void *) {
  uint32_t wait = 2000, lastContact = 0;
  for (;;) {
    vTaskDelay(pdMS_TO_TICKS(wait));
    if (WiFi.status() != WL_CONNECTED) { WiFi.reconnect(); wait = 5000; continue; }
    // The first request is always an empty heartbeat: it teaches the gateway the correct time.
    bool needClock = clockOffset == 0;
    if (!needClock && used == 0 && millis() - lastContact < HEARTBEAT_MS) { wait = 1000; continue; }
    if (upload(needClock ? 0 : BATCH_SIZE)) { lastContact = millis(); wait = used ? 200 : 2000; }
    else wait = min<uint32_t>(wait < 5000 ? 5000 : wait * 2, 60000);
  }
}

void setup() {
  Serial.begin(115200);
  lock = xSemaphoreCreateMutex();
  buffer = (Reading *)calloc(BUFFER_SIZE, sizeof(Reading));
  if (!buffer) { Serial.println("Not enough memory"); while (true) delay(1000); }
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  LoRa.setPins(PIN_LORA_SS, PIN_LORA_RST, PIN_LORA_DIO0);
  while (!LoRa.begin(LORA_FREQUENCY)) {
    Serial.println("LoRa module not found, check wiring");
    delay(3000);
  }
  LoRa.setSpreadingFactor(LORA_SPREADING_FACTOR);
  LoRa.enableCrc();
  xTaskCreatePinnedToCore(uploadTask, "upload", 16384, nullptr, 1, nullptr, 0);
  Serial.println("Gateway listening");
}

void loop() {
  if (LoRa.parsePacket()) {
    String packet;
    while (LoRa.available() && packet.length() < 200) packet += (char)LoRa.read();
    handlePacket(packet, LoRa.packetRssi());
  }
  delay(2);
}
