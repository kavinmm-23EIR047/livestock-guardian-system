// Livestock Guardian: wearable cattle node (ESP32 + LoRa)
// Reads DS18B20, DHT, pulse sensor, GPS and battery, then sends one signed LoRa packet per interval.
// Libraries (Library Manager): LoRa by Sandeep Mistry, OneWire, DallasTemperature, DHT sensor library, TinyGPSPlus
#include <SPI.h>
#include <LoRa.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <DHT.h>
#include <TinyGPSPlus.h>
#include <Preferences.h>
#include "config.h"
#include "lora_packet.h"

OneWire oneWire(PIN_DS18B20 >= 0 ? PIN_DS18B20 : 4);
DallasTemperature bodySensor(&oneWire);
DHT dht(PIN_DHT >= 0 ? PIN_DHT : 27, DHT_TYPE);
TinyGPSPlus gps;
Preferences prefs;

uint32_t seq = 0;
uint32_t nextSend = 0;

void feedGps() {
  while (Serial2.available()) gps.encode(Serial2.read());
}

// The gateway drops repeated sequence numbers, so they must keep rising after a restart.
// Saving only every 100th number keeps flash wear negligible.
uint32_t nextSeq() {
  seq++;
  if (seq % 100 == 0) prefs.putUInt("seq", seq);
  return seq;
}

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
    // Envelope follower: limits jump to new peaks and relax slowly, so the threshold adapts to the signal.
    high = v > high ? v : high - (high - low) * 0.002f;
    low = v < low ? v : low + (high - low) * 0.002f;
    float swing = high - low, mid = low + swing * 0.6f;
    if (millis() - start > SETTLE_MS && swing > MIN_SWING) {
      if (!above && v > mid) {
        above = true;
        uint32_t now = millis(), gap = now - lastBeat;
        if (lastBeat && gap < 240) {
          // Faster than 250 BPM is noise, keep waiting for the real beat.
        } else {
          if (lastBeat && gap < 3000 && count < 48) gaps[count++] = gap;
          lastBeat = now;
        }
      } else if (above && v < low + swing * 0.45f) above = false;
    }
    feedGps();
    delay(4);
  }
  if (count < 5) return 0;

  for (int i = 1; i < count; i++)  // insertion sort, then use the median
    for (int j = i; j > 0 && gaps[j - 1] > gaps[j]; j--) { uint16_t t = gaps[j]; gaps[j] = gaps[j - 1]; gaps[j - 1] = t; }
  int median = gaps[count / 2], steady = 0;
  for (int i = 0; i < count; i++) if (abs((int)gaps[i] - median) < median / 5) steady++;
  return steady * 10 >= count * 6 ? 60000 / median : 0;  // an irregular signal is movement, not a pulse
}

int readBattery() {
  uint32_t mv = 0;
  for (int i = 0; i < 16; i++) mv += analogReadMilliVolts(PIN_BATTERY);
  mv = mv / 16 * 2;  // two equal resistors halve the voltage
  return constrain(map(mv, BATTERY_EMPTY_MV, BATTERY_FULL_MV, 0, 100), 0, 100);
}

void setup() {
  Serial.begin(115200);
  Serial2.begin(9600, SERIAL_8N1, PIN_GPS_RX, PIN_GPS_TX);
  if (PIN_DS18B20 >= 0) bodySensor.begin();
  if (PIN_DHT >= 0) dht.begin();
  prefs.begin("lgs", false);
  seq = prefs.getUInt("seq", 0) + 100;
  prefs.putUInt("seq", seq);

  LoRa.setPins(PIN_LORA_SS, PIN_LORA_RST, PIN_LORA_DIO0);
  while (!LoRa.begin(LORA_FREQUENCY)) {
    Serial.println("LoRa module not found, check wiring");
    delay(3000);
  }
  LoRa.setSpreadingFactor(LORA_SPREADING_FACTOR);
  LoRa.setTxPower(LORA_TX_POWER);
  LoRa.enableCrc();
  Serial.printf("Node %s ready\n", NODE_ID);
}

void loop() {
  feedGps();
  if ((int32_t)(millis() - nextSend) < 0) { delay(5); return; }
  // A random offset keeps hundreds of nodes from transmitting at the same moment.
  nextSend = millis() + SEND_INTERVAL_SECONDS * 1000UL + esp_random() % 5000;

  String body = String("LG1|") + NODE_ID + "|" + nextSeq() + "|";
  if (PIN_DS18B20 >= 0) {
    bodySensor.requestTemperatures();
    // -127 means the probe is disconnected. It is sent on purpose: the website reports it as a sensor fault.
    body += String(bodySensor.getTempCByIndex(0), 1);
  }
  body += "|";
  float ambient = PIN_DHT >= 0 ? dht.readTemperature() : NAN, humidity = PIN_DHT >= 0 ? dht.readHumidity() : NAN;
  if (!isnan(ambient)) body += String(ambient, 1);
  body += "|";
  if (!isnan(humidity)) body += String(humidity, 0);
  body += "|";
  int bpm = PIN_PULSE >= 0 ? readHeartRate() : 0;
  if (bpm) body += bpm;
  body += "|";
  bool fix = gps.location.isValid() && gps.location.age() < 10000;  // never resend an old position as current
  if (fix) body += String(gps.location.lat(), 6);
  body += "|";
  if (fix) body += String(gps.location.lng(), 6);
  body += "|";
  if (PIN_BATTERY >= 0) body += readBattery();

  String packet = body + "|" + packetMac(body, LORA_SECRET);
  LoRa.beginPacket();
  LoRa.print(packet);
  LoRa.endPacket();
  Serial.println(packet);
}
