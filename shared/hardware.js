// The hardware guide. The /hardware page and its PDF are both drawn from this file.
// Pins must match firmware/livestock_device/livestock_device.ino.

/** Password of the hotspot that a device opens for its setup. Same as SETUP_PASSWORD in the firmware. */
export const SETUP_PASSWORD = 'farmsetup';

export const FLOW = [
  ['Collar', 'ESP32 with sensors', 'Wi-Fi or LoRa'],
  ['Gateway', 'Only for LoRa collars', 'Wi-Fi, HTTPS'],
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
    id: 'collar', name: 'Cattle collar', about: 'One for each animal. Reads every sensor about once a minute. A Wi-Fi collar is wired the same but has no LoRa module.',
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
    id: 'gateway', name: 'Farm gateway', about: 'Only needed for LoRa collars. One for the farm. Receives every collar and sends the readings over Wi-Fi. Power it from a 5 V USB adapter.',
    left: [LORA], right: [],
  },
];

export const PARTS = [
  ['ESP32 Dev Module', '1 per collar, 1 for the gateway', 'Reads the sensors, or receives the collars'],
  ['LoRa module SX127x with antenna', '1 per LoRa collar, 1 for the gateway', 'Not needed for Wi-Fi collars. Use a frequency allowed in your country'],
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

/** The two ways a collar can connect. */
export const CHOICE = [
  ['Wi-Fi collar', 'Animals that stay in the shed or yard, inside the farm Wi-Fi', 'No gateway. Readings wait in the collar while it is out of range'],
  ['LoRa collar and gateway', 'Animals that graze outside the Wi-Fi range', 'One gateway in the Wi-Fi receives all LoRa collars by radio'],
];

/** How each part finds the next one: link, what joins them, how to see that it works. */
export const LINKS = [
  ['Phone to device', `The hotspot of the device, Livestock-XXXXXX, password ${SETUP_PASSWORD}`, 'The setup page opens on the phone'],
  ['LoRa collar to gateway', 'LoRa radio. Farm radio password, LoRa module and range are the same on both', 'The collar appears under Sensor nodes'],
  ['Wi-Fi collar or gateway to website', 'Your farm Wi-Fi, and the device key that tells the website which farm it is', 'The device is shown online on the website'],
  ['Website to your Firebase', 'The Firebase project you connected after login', 'Your readings appear in that Firebase project'],
  ['Collar to animal', 'The collar ID. You choose the animal for it on the website', 'Live readings appear under Live health monitoring'],
];

export const STEPS = [
  ['Connect your Firebase', 'Log in to the website as the farm owner and connect your own Firebase project. Add your farm. The demo farm does not accept real devices.'],
  ['Open the connect page', 'Open IoT device management, Connect a device. Choose a Wi-Fi collar, the gateway or a LoRa collar. With LoRa, set up the gateway first.'],
  ['Create a device key', 'Press Create device key and copy it. It is shown only once. LoRa collars do not need a key.'],
  ['New ESP32 only: install the program', 'Connect the ESP32 to a computer with a USB data cable, open the page in Chrome or Edge and press Install on ESP32. This is needed once for each ESP32. If no port is listed, install the CP210x or CH340 driver. If it does not start, hold the BOOT button.'],
  ['Join the device with your phone', `Switch the device on. Its light blinks fast. On your phone join the Wi-Fi Livestock-XXXXXX with the password ${SETUP_PASSWORD}. The setup page opens by itself, or open http://192.168.4.1.`],
  ['Fill in the setup page', 'Choose the device type and enter the values below. Press Save and connect. If something is wrong, the hotspot opens again and the page shows the reason.'],
  ['Choose the animal', 'The collar appears on the website under Sensor nodes within about two minutes. Edit it and choose the animal. Readings are stored in your Firebase from that moment, and alerts start to work.'],
];

export const CONFIG = [
  ['Wi-Fi name and password', 'Wi-Fi collar, gateway', 'Your farm Wi-Fi. The ESP32 uses 2.4 GHz only'],
  ['Device key', 'Wi-Fi collar, gateway', 'From the website. Starts with lgs_'],
  ['Farm radio password', 'Gateway, LoRa collar', 'Your own text of 16 or more characters. The same on all of them'],
  ['LoRa module', 'Gateway, LoRa collar', 'The same on all. 865.5 MHz in India, with an 865-867 MHz module'],
  ['Collar ID', 'All collars', 'Different for each animal, for example LG-001'],
  ['Sensors fitted', 'All collars', 'Switch off the sensors you did not connect'],
  ['Advanced', 'All', 'Server address, seconds between readings and LoRa range'],
];

export const SERIAL = [
  ['Blinks fast', 'Setup is open. Join the hotspot with your phone.'],
  ['One short flash', 'Readings reached the website, or a LoRa collar sent its radio packet.'],
  ['Stays off for minutes', 'No connection. Check the Wi-Fi and the power, then open the setup page.'],
];

export const PROBLEMS = [
  ['Wrong value, or the Wi-Fi changed', 'Hold the BOOT button for 5 seconds while the device runs. The setup page opens again and keeps the saved values.'],
  ['"Could not join the Wi-Fi"', 'Check the name and password. The network must be 2.4 GHz.'],
  ['"The website did not accept the device key"', 'The key was replaced or deleted. Create a new one and enter it on the setup page.'],
  ['"The farm account is not active"', 'Connect your Firebase on the website first.'],
  ['"The website did not answer"', 'Check the internet connection, then the server address under Advanced.'],
  ['"The LoRa module was not found"', 'Check 3.3 V, GND and the six signal wires of the LoRa module.'],
  ['A LoRa collar does not appear', 'Radio password, LoRa module and range must be the same as on the gateway. Check both antennas, then test at 5 metres.'],
  ['Body temperature fault', 'The DS18B20 is disconnected or its 4.7k resistor is missing.'],
  ['No heart rate', 'The sensor must touch skin and stay still for about 12 seconds.'],
  ['No position', 'GPS needs open sky. The first fix can take several minutes.'],
  ['A replaced collar is ignored', 'Restart the gateway after you reuse a collar ID.'],
];

export const LIMITS = [
  ['Reading interval', 'About 60 seconds for each collar'],
  ['Out of range or internet down', 'A Wi-Fi collar and the gateway keep the last 600 readings and send them later. They are lost if the power goes'],
  ['Device offline alert', 'After 15 minutes without data. You can change this in Settings'],
  ['Security', 'The website is reached over HTTPS with a device key. Radio packets are signed, not encrypted'],
  ['Battery', 'The collar does not sleep between readings, and Wi-Fi uses more power than LoRa. Measure the battery life before you fit a herd'],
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
