// Copy this file to config.h and edit it. config.h is ignored by git because it holds your secret.
#pragma once

// A different ID for every animal's node. Letters, digits, - and _ only.
#define NODE_ID "LG-001"

// The same text on every node and on the gateway. Use 16 or more random characters.
// Packets signed with another secret (for example a neighbouring farm) are ignored.
#define LORA_SECRET "change-this-to-your-own-secret"

// Must match your LoRa module and what is allowed in your country.
// In India use an 865-867 MHz module (for example SX1276) and 865.5E6 here.
#define LORA_FREQUENCY 433E6
#define LORA_SPREADING_FACTOR 9   // 7 = fast and short range, 12 = slow and long range
#define LORA_TX_POWER 17

#define SEND_INTERVAL_SECONDS 60

// Wiring. Set a pin to -1 if that sensor is not fitted.
#define PIN_DS18B20 4      // data, with a 4.7k resistor to 3.3V
#define PIN_DHT 27
#define DHT_TYPE DHT22     // or DHT11
#define PIN_PULSE 34       // analog pulse sensor output
#define PIN_BATTERY 35     // middle of two equal resistors (100k + 100k) across the battery
#define PIN_GPS_RX 16      // ESP32 RX2, connect to GPS TX
#define PIN_GPS_TX 17      // ESP32 TX2, connect to GPS RX
#define PIN_LORA_SS 5      // SCK 18, MISO 19, MOSI 23
#define PIN_LORA_RST 14
#define PIN_LORA_DIO0 26

#define BATTERY_FULL_MV 4200   // single Li-ion cell
#define BATTERY_EMPTY_MV 3300
