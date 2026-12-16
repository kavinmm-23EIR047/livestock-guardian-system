#!/usr/bin/env bash
# Builds firmware/livestock_device into public/firmware, where the website's "Install on ESP32" button finds it.
# Needs arduino-cli with the esp32 boards and the libraries named in the sketch. On Windows use folders without spaces.
#   ARDUINO="arduino-cli --config-file x.yaml" SKETCHES=/path/without/spaces bash tools/build-firmware.sh
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="${SKETCHES:-$(mktemp -d)}"
out="$root/public/firmware"
rm -rf "${work:?}/livestock_device"
mkdir -p "$work/out" "$out"
cp -r "$root/firmware/livestock_device" "$work/"
${ARDUINO:-arduino-cli} compile --warnings default -b esp32:esp32:esp32:PartitionScheme=min_spiffs --output-dir "$work/out" "$work/livestock_device"
cp "$work/out/livestock_device.ino.bootloader.bin" "$out/bootloader.bin"
cp "$work/out/livestock_device.ino.partitions.bin" "$out/partitions.bin"
platform="$(${ARDUINO:-arduino-cli} compile --show-properties=expanded -b esp32:esp32:esp32 "$work/livestock_device" | sed -n 's/^runtime.platform.path=//p' | tr -d '\r')"
cp "$platform/tools/partitions/boot_app0.bin" "$out/boot_app0.bin"
cp "$work/out/livestock_device.ino.bin" "$out/device.bin"
version="$(sed -n 's/#define FIRMWARE_VERSION "\(.*\)"/\1/p' "$root/firmware/livestock_device/livestock_device.ino" | tr -d '\r')"
cat > "$out/manifest.json" <<J
{
  "name": "Livestock Guardian device",
  "version": "$version",
  "new_install_prompt_erase": true,
  "new_install_improv_wait_time": 0,
  "builds": [{
    "chipFamily": "ESP32",
    "parts": [
      { "path": "bootloader.bin", "offset": 4096 },
      { "path": "partitions.bin", "offset": 32768 },
      { "path": "boot_app0.bin", "offset": 57344 },
      { "path": "device.bin", "offset": 65536 }
    ]
  }]
}
J
ls -l "$out"
