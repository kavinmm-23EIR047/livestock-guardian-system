// Copy this file to config.h and edit it. config.h is ignored by git because it holds your keys.
#pragma once

#define WIFI_SSID "your-wifi"
#define WIFI_PASSWORD "your-password"

// Both values are shown on the website: IoT device management, LoRa gateways, Create key.
// "localhost" does not work here. Use the server computer's address on the farm network or your hosted address.
#define SERVER_URL "http://192.168.1.20:3000"
#define DEVICE_KEY "lgs_paste-your-device-key"

// The same text as on every cattle node.
#define LORA_SECRET "change-this-to-your-own-secret"

// Must be identical on the nodes.
#define LORA_FREQUENCY 433E6
#define LORA_SPREADING_FACTOR 9

#define PIN_LORA_SS 5      // SCK 18, MISO 19, MOSI 23
#define PIN_LORA_RST 14
#define PIN_LORA_DIO0 26

// For an https:// SERVER_URL, root_ca.h already has the certificates used by Render and most other hosts.
// Only if yours is different: #define ROOT_CA "your host's root certificate in PEM format"
