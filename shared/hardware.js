// The hardware guide. The /hardware page and its PDF are both drawn from this file.
// Pins must match firmware/*/config.example.h.

export const FLOW = [
  ['Collar', 'ESP32 with sensors', 'LoRa radio'],
  ['Gateway', 'ESP32 at the farm', 'Wi-Fi, HTTPS'],
  ['Server', 'Checks the device key', 'Secure link'],
  ['Your Firebase', 'Stores the readings', 'Live updates'],
  ['Website', 'Health, map and alerts'],
];

const LORA = {
  name: 'LoRa module SX127x',
  note: '3.3 V only. Fit the antenna first.',
  pins: [['VCC', '3.3 V'], ['GND', 'GND'], ['SCK', 'GPIO 18'], ['MISO', 'GPIO 19'], ['MOSI', 'GPIO 23'], ['NSS / CS', 'GPIO 5'], ['RST', 'GPIO 14'], ['DIO0', 'GPIO 26']],
};

export const DEVICES = [
  {
    id: 'collar', name: 'Cattle collar', about: 'One for each animal. Reads every sensor and sends one signed radio packet about once a minute.',
    left: [
      LORA,
      { name: 'GPS module', note: 'TX and RX cross over.', pins: [['VCC', '3.3 V'], ['GND', 'GND'], ['TX', 'GPIO 16'], ['RX', 'GPIO 17']] },
    ],
    right: [
      { name: 'DS18B20 body temperature', note: '4.7k resistor from DATA to 3.3 V.', pins: [['VCC', '3.3 V'], ['DATA', 'GPIO 4'], ['GND', 'GND']] },
      { name: 'DHT22 or DHT11 air sensor', note: 'A bare sensor needs 10k, DATA to 3.3 V.', pins: [['VCC', '3.3 V'], ['DATA', 'GPIO 27'], ['GND', 'GND']] },
      { name: 'Pulse sensor (analog)', note: 'Power it from 3.3 V, never 5 V.', pins: [['VCC', '3.3 V'], ['SIGNAL', 'GPIO 34'], ['GND', 'GND']] },
      { name: 'Battery level divider', note: 'Two 100k resistors across the battery.', pins: [['MIDDLE', 'GPIO 35'], ['BATTERY -', 'GND']] },
    ],
  },
  {
    id: 'gateway', name: 'Farm gateway', about: 'One for the farm. Receives every collar and sends the readings over Wi-Fi. Power it from a 5 V USB adapter.',
    left: [LORA], right: [],
  },
];

export const PARTS = [
  ['ESP32 Dev Module', '1 per collar, 1 for the gateway', 'Reads the sensors, or receives the collars'],
  ['LoRa module SX127x with antenna', '1 per collar, 1 for the gateway', 'Long-range radio. Use a frequency allowed in your country'],
  ['DS18B20 probe and 4.7k resistor', '1 per collar', 'Body temperature'],
  ['Analog pulse sensor', '1 per collar', 'Heart rate'],
  ['DHT22 or DHT11', '1 per collar', 'Air temperature and humidity'],
  ['GPS module, 9600 baud', '1 per collar', 'Position, boundary and missing-cattle alerts'],
  ['Li-ion cell with protection, and a 5 V boost module', '1 per collar', 'Power through the 5V pin of the ESP32'],
  ['Two 100k resistors', '1 pair per collar', 'Battery level'],
  ['5 V USB adapter', '1 for the gateway', 'Constant power'],
];

export const SAFETY = [
  'Disconnect the power before you change any wire.',
  'LoRa modules and ESP32 signal pins work at 3.3 V. 5 V can destroy them.',
  'Never switch on a LoRa module without its antenna.',
  'Join the GND of every part together.',
  'Never connect a Li-ion cell straight to the 3.3 V pin. Use the boost module and the 5V pin.',
  'Keep the collar dry, light and smooth, and check the skin under it every day.',
];

export const STEPS = [
  ['Prepare the Arduino IDE', 'Install the esp32 boards package by Espressif. Add the libraries LoRa (Sandeep Mistry), OneWire, DallasTemperature, DHT sensor library, TinyGPSPlus and ArduinoJson 7.'],
  ['Create the gateway on the website', 'Log in and open IoT device management, LoRa gateways. Add a gateway and press Create key. Copy DEVICE_KEY and SERVER_URL: the key is shown only once.'],
  ['Set up the gateway', 'In firmware/lora_gateway, copy config.example.h to config.h and fill in the values below. Choose the board ESP32 Dev Module and upload.'],
  ['Set up each collar', 'In firmware/cattle_node, copy config.example.h to config.h. Use the same LORA_SECRET as the gateway and a different NODE_ID for each animal. Upload.'],
  ['Switch on and check', 'Open the Serial Monitor at 115200 baud. The gateway prints one line for each packet, and the collar appears under Sensor nodes by itself.'],
  ['Fit the collar to an animal', 'Edit the new node on the website and choose the animal. Readings are stored from that moment.'],
];

export const CONFIG = [
  ['WIFI_SSID, WIFI_PASSWORD', 'Gateway', 'Your farm Wi-Fi. The ESP32 uses 2.4 GHz only'],
  ['SERVER_URL', 'Gateway', 'Shown with the device key. No slash at the end'],
  ['DEVICE_KEY', 'Gateway', 'Starts with lgs_. Identifies your farm'],
  ['LORA_SECRET', 'Both, identical', 'Your own text of 16 or more random characters'],
  ['LORA_FREQUENCY', 'Both, identical', '865.5E6 in India, with an 865-867 MHz module'],
  ['LORA_SPREADING_FACTOR', 'Both, identical', '9 is the default. 12 reaches further but is slower'],
  ['NODE_ID', 'Collar', 'Different for each animal, for example LG-001'],
  ['SEND_INTERVAL_SECONDS', 'Collar', '60 is the default'],
];

export const SERIAL = [
  ['Node LG-001 ready', 'The collar found its LoRa module.'],
  ['Gateway listening', 'The gateway found its LoRa module.'],
  ['LG-001 seq 101, -82 dBm, 0 waiting', 'A collar was received, and nothing is waiting to be uploaded.'],
];

export const PROBLEMS = [
  ['LoRa module not found, check wiring', 'Check 3.3 V, GND and the six signal wires of the LoRa module.'],
  ['Ignored packet with wrong signature', 'LORA_SECRET is different on the collar and the gateway.'],
  ['The gateway receives nothing', 'The frequency and spreading factor must be the same on both. Check both antennas, then test at 5 metres.'],
  ['Upload failed: 401', 'DEVICE_KEY is wrong or was replaced. Create a new key and upload the firmware again.'],
  ['Upload failed: 403', 'The farm account is suspended, or its Firebase is not connected.'],
  ['Upload failed: 410', 'The gateway was deleted on the website. Add it again.'],
  ['Upload failed: a negative number', 'No connection to the server. Check the Wi-Fi and SERVER_URL.'],
  ['Body temperature fault', 'The DS18B20 is disconnected or its 4.7k resistor is missing.'],
  ['No heart rate', 'The sensor must touch skin and stay still for about 12 seconds.'],
  ['No position', 'GPS needs open sky. The first fix can take several minutes.'],
  ['A replaced collar is ignored', 'Restart the gateway after you reuse a NODE_ID.'],
];

export const LIMITS = [
  ['Reading interval', 'About 60 seconds for each collar'],
  ['Internet down', 'The gateway keeps the last 600 readings and sends them later. They are lost if it loses power'],
  ['Device offline alert', 'After 15 minutes without data. You can change this in Settings'],
  ['Security', 'Radio packets are signed, not encrypted. The gateway uses HTTPS and its own device key'],
  ['Battery', 'The collar firmware does not sleep between readings. Measure the battery life before you fit a herd'],
  ['Health alerts', 'A warning aid only. Heart rate depends on sensor contact. Always check the animal and call a vet'],
];

/** Wiring table rows: part, its pin, ESP32 pin. */
export const wiringRows = (d) => [...d.left, ...d.right].flatMap((m) => m.pins.map(([pin, to]) => [m.name, pin, to]));

const ROW = 20, TITLE = 24, NOTE = 20, GAP = 14, W = 760, BOX = 230, CHIP = 130;
const LINE = { '3.3 V': 'power', GND: 'ground' };

/** Positions for the wiring diagram. Each wire is straight, because the ESP32 label sits level with the module pin. */
export function wiringLayout(d) {
  const chipX = d.right.length ? (W - CHIP) / 2 : BOX + 85;
  const boxes = [], wires = [];
  const column = (modules, side) => {
    let y = 0;
    for (const m of modules) {
      const x = side === 'left' ? 0 : W - BOX;
      const h = TITLE + m.pins.length * ROW + NOTE;
      boxes.push({ x, y, w: BOX, h, name: m.name, note: m.note });
      m.pins.forEach(([pin, to], i) => wires.push({
        y: y + TITLE + i * ROW + ROW / 2, pin, to, side, kind: LINE[to] || 'signal',
        x1: side === 'left' ? BOX : chipX + CHIP, x2: side === 'left' ? chipX : W - BOX,
      }));
      y += h + GAP;
    }
    return y - GAP;
  };
  const height = Math.max(column(d.left, 'left'), column(d.right, 'right'));
  return { width: d.right.length ? W : chipX + CHIP, height, boxes, wires, chip: { x: chipX, y: 0, w: CHIP, h: height } };
}
