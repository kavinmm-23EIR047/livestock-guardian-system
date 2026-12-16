// Signs and checks LoRa packets. Keep this file identical in cattle_node and lora_gateway.
// Packet: LG1|node|seq|bodyTemp|ambientTemp|humidity|heartRate|lat|lng|battery|mac   (empty field = no value)
#pragma once
#include <Arduino.h>
#include <mbedtls/md.h>

static String packetMac(const String &body, const char *secret) {
  uint8_t out[32];
  mbedtls_md_hmac(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), (const uint8_t *)secret, strlen(secret),
                  (const uint8_t *)body.c_str(), body.length(), out);
  char hex[17];
  for (int i = 0; i < 8; i++) snprintf(hex + i * 2, 3, "%02x", out[i]);
  return String(hex);
}

static bool packetValid(const String &packet, const char *secret, String &body) {
  int cut = packet.lastIndexOf('|');
  if (!packet.startsWith("LG1|") || cut < 0) return false;
  body = packet.substring(0, cut);
  String mac = packet.substring(cut + 1), want = packetMac(body, secret);
  if (mac.length() != want.length()) return false;
  uint8_t diff = 0;
  for (size_t i = 0; i < want.length(); i++) diff |= mac[i] ^ want[i];
  return diff == 0;
}
