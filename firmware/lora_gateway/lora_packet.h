// Signs and checks LoRa packets. Keep this file identical in cattle_node and lora_gateway.
// Packet: LG1|node|seq|bodyTemp|ambientTemp|humidity|heartRate|lat|lng|battery|mac   (empty field = no value)
#pragma once
#include <Arduino.h>
#if ESP_ARDUINO_VERSION_MAJOR >= 4  // version 4 of the esp32 boards package removed the older call
#include <psa/crypto.h>
#else
#include <mbedtls/md.h>
#endif

static String packetMac(const String &body, const char *secret) {
  uint8_t out[32] = {0};
#if ESP_ARDUINO_VERSION_MAJOR >= 4
  static psa_key_id_t key = 0;
  if (!key) {
    psa_crypto_init();
    psa_key_attributes_t use = PSA_KEY_ATTRIBUTES_INIT;
    psa_set_key_usage_flags(&use, PSA_KEY_USAGE_SIGN_MESSAGE);
    psa_set_key_algorithm(&use, PSA_ALG_HMAC(PSA_ALG_SHA_256));
    psa_set_key_type(&use, PSA_KEY_TYPE_HMAC);
    if (psa_import_key(&use, (const uint8_t *)secret, strlen(secret), &key) != PSA_SUCCESS) key = 0;
  }
  size_t length = 0;
  if (!key || psa_mac_compute(key, PSA_ALG_HMAC(PSA_ALG_SHA_256), (const uint8_t *)body.c_str(), body.length(), out, sizeof(out), &length) != PSA_SUCCESS) {
    Serial.println("Packet could not be signed");
    return String();  // an empty signature is never accepted
  }
#else
  mbedtls_md_hmac(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), (const uint8_t *)secret, strlen(secret),
                  (const uint8_t *)body.c_str(), body.length(), out);
#endif
  char hex[17];
  for (int i = 0; i < 8; i++) snprintf(hex + i * 2, 3, "%02x", out[i]);
  return String(hex);
}

static bool packetValid(const String &packet, const char *secret, String &body) {
  int cut = packet.lastIndexOf('|');
  if (!packet.startsWith("LG1|") || cut < 0) return false;
  body = packet.substring(0, cut);
  String mac = packet.substring(cut + 1), want = packetMac(body, secret);
  if (want.length() != 16 || mac.length() != want.length()) return false;
  uint8_t diff = 0;
  for (size_t i = 0; i < want.length(); i++) diff |= mac[i] ^ want[i];
  return diff == 0;
}
