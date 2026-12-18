# Livestock Guardian System

A web application for cattle farms where every customer has a separate account and a separate cloud. Each customer signs in, connects **their own Firebase project**, and all of their farm data and sensor readings are stored there.

It covers live health monitoring, GPS and geofences, alerts, veterinary and vaccination records, milk, feed and stock, employees and tasks, farms and sheds, reports (PDF, Excel, CSV), six user roles and an audit log.

## How the data is separated

```
Cattle nodes (ESP32 + sensors) --LoRa--> Gateway (ESP32 + Wi-Fi) --HTTP + device key--> This server
                                                                                          |
                       PostgreSQL: accounts, sessions, device keys, audit log <-----------+
                          Customer A's Firebase: customer A's farm data       <-----------+
                          Customer B's Firebase: customer B's farm data       <-----------+
```

- The server takes the customer from the login session or the device key, never from the request.
- A Firebase project can be connected to one customer only.
- Firebase service-account keys are encrypted (AES-256-GCM) before they are stored.
- The platform administrator adds customers, maintains their logins and can suspend them, but cannot open farm data.

## Start it on your computer

You need Node.js 20.12 or newer and PostgreSQL 13 or newer. Create an empty database named `livestock_guardian`. After `npm run setup`, put your PostgreSQL password in `DATABASE_URL` in `.env`. The tables are created on first start.

```
npm install
npm run setup      # creates .env with new secrets and prints the administrator password
npm run dev        # development, http://localhost:3000
```

For normal use, build once and run the faster production version:

```
npm run build
npm start
```

The public homepage is at `/` and the dashboard is at `/dashboard`. The homepage text is in `components/home/home.js` and `story.js`, its 3D farm is in `scene.js` and `models.js`, and its app screenshots are in `public/home`.

Open the site, choose **Create account**, then either connect Firebase or open the demo farm. The demo uses simulated cattle and is labelled as a demo on every page.

**Sample customer login:** `ravi@greenvalleydairy.in` / `GreenValley@2026` (Ravi Kumar, Green Valley Dairy). It opens a farm with 60 simulated cattle and shows no demo labels, for presenting the product. The account is created on start and its password is reset on every restart. Change it with `DEMO_EMAIL`, `DEMO_PASSWORD`, `DEMO_NAME` and `DEMO_FARM`, or remove it with `DEMO_LOGIN=off`.

Keep `.env` private and back it up. If `ENCRYPTION_KEY` is lost, every customer has to connect Firebase again.

## Connect a customer's Firebase

1. In the [Firebase console](https://console.firebase.google.com), create a project.
2. Open **Realtime Database** and create a database in locked mode. Copy its URL.
3. Open **Project settings > Service accounts > Generate new private key**. A JSON file is downloaded.
4. In the app, enter the project ID and database URL, and choose the JSON file.

The app checks the connection, sets locked database rules and stores its data under `livestockGuardian/`. The JSON file gives full access to that Firebase project, so use a project made only for this system.

## Languages

The site works in English, Tamil, Hindi, Telugu, Kannada and Malayalam. People choose one at the top of the page, and the browser remembers it.

Translations are in `locales/app.txt` and `locales/home.txt`, one phrase per line: English, Tamil, Hindi, Telugu, Kannada, Malayalam. After a change, run `npm run locales`. A phrase without a translation is shown in English. These stay in English: downloaded reports, emails and SMS, the Firebase and firmware guides, the platform administrator pages and most error messages.

## Live view

**Live health monitoring** and the Health tab of each animal show a 3D animal driven by its sensor (`components/live-animal.js`, `components/vital-scene.js`). The heart beats at the last heart rate received, and turns red outside the limits. A signal moves from the collar to the gateway and the cloud each time a new reading arrives. When the device is offline, the heart stops and the line turns grey. The pulse line is drawn from the heart rate and is not an ECG.

## Connect the sensors

Everything is set up from the website and a phone, without Arduino. Open **IoT device management > Connect a device** and follow the steps.

- **Wi-Fi collar:** sends straight to the website. For animals inside the farm Wi-Fi.
- **LoRa gateway and LoRa collars:** for animals outside the Wi-Fi range. Only the gateway needs Wi-Fi.

A blank ESP32 needs the program once by USB, from Chrome or Edge with **Install on ESP32**. After that the device opens a hotspot (`Livestock-XXXXXX`, password `farmsetup`) with a setup page for the Wi-Fi, the device key and the collar ID. Hold its BOOT button for 5 seconds to open the page again.

A new collar appears by itself as unassigned. Fit it to an animal under **Sensor nodes**.

### Hardware

The full guide with wiring diagrams and a PDF is on the website at `/hardware`. Its text is in `shared/hardware.js`.

Every device uses an ESP32. The gateway and LoRa collars also need an SX127x LoRa module; Wi-Fi collars do not. Use a LoRa module and frequency that are allowed in your country.

| Part | ESP32 pin |
| --- | --- |
| LoRa SCK / MISO / MOSI | 18 / 19 / 23 |
| LoRa NSS / RST / DIO0 | 5 / 14 / 26 |
| DS18B20 body temperature (node) | 4, with a 4.7k resistor to 3.3 V |
| DHT22 or DHT11 (node) | 27 |
| Analog pulse sensor, powered from 3.3 V (node) | 34 |
| Battery, middle of two 100k resistors (node) | 35 |
| GPS TX / RX (node) | 16 / 17 |

Connect the ground of every part together. LoRa modules run on 3.3 V only, and need their antenna fitted before power-on.

### Firmware

One program, `firmware/livestock_device`, covers all three device types. The website installs the built files in `public/firmware`. Only developers who change the program need to build it again:

1. Install `arduino-cli`, the esp32 boards package and the libraries named at the top of the sketch.
2. Change `FIRMWARE_VERSION`, then run `bash tools/build-firmware.sh`.

`DEFAULT_SERVER` in the sketch is the address devices use unless another one is entered under **Advanced**. Certificates for Render and most other hosts are in `root_ca.h`.

A Wi-Fi collar and the gateway keep up to 600 readings in memory while they are offline. They are lost if it loses power. LoRa packets are signed, so other people's nodes are ignored, but they are not encrypted.

If you replace or fully erase a node and reuse its collar ID, restart the gateway. Until then it ignores the node as a repeated packet.

The heart-rate reading depends heavily on sensor contact. Compare it with a manual count before relying on its alerts.

### Test without hardware

```
npm run simulate -- --key lgs_yourkey --nodes 5 --every 10
npm run simulate -- --key lgs_yourkey --fever LG-002
```

These readings are marked as simulated in the dashboard.

### What a gateway sends

`POST /api/ingest` with the header `X-Device-Key: lgs_...`

```json
{
  "gateway": { "firmware": "1.0.0", "wifiRssi": -61, "uptimeSec": 3600, "buffered": 0 },
  "readings": [
    { "node": "LG-001", "ts": 1767225600000, "bodyTemp": 38.6, "ambientTemp": 29.1, "humidity": 64,
      "heartRate": 62, "lat": 10.732, "lng": 77.018, "battery": 87, "rssi": -82 }
  ]
}
```

- `ts` is the time in milliseconds. Leave it out to use the server's time.
- Leave out any value that a sensor could not read.
- Send up to 200 readings at once. An empty list works as a heartbeat.
- Sending the same reading twice is safe. Readings older than 7 days are rejected.
- On a network failure or a 5xx answer, keep the readings and retry. 401 means an unknown key, 403 an inactive farm, 410 a deleted gateway.

## Roles

| Role | Can do |
| --- | --- |
| Super Administrator | Manage customer accounts, no farm data |
| Farm Owner | Everything, including users and the Firebase connection |
| Farm Manager | Everything except users and the Firebase connection |
| Veterinary Doctor | Full vet and vaccination records, update cattle and alerts |
| Farm Supervisor | Full tasks; update cattle, alerts, vaccination, milk, stock and employees |
| Farm Employee | Record milk and update tasks, view the rest of daily operations |

The exact table is in `shared/roles.js`.

## Email, SMS and WhatsApp

Alerts always appear in the app. To also send them, fill in the `SMTP_*` values (email and password resets) or the `TWILIO_*` values (SMS and WhatsApp) in `.env` and restart.

## Put it online

The server must run on a host that keeps one Node.js process running, such as Render. Vercel is optional: it can serve the pages and forward API and live traffic to Render, but it cannot run the server.

**Main database:** `DATABASE_URL` is the platform's own PostgreSQL (accounts, sessions, device keys, audit log).
**Customer databases:** each customer's Firebase is connected inside the app. Never put customer Firebase details in Render or Vercel.

### Render (the server)

- Build: `npm install --include=dev && npm run build`. Start: `npm start`. Health check path: `/api/health`.
- Environment: `APP_URL` (the public `https://` address people open), `DATABASE_URL` (the Internal Database URL of a Render PostgreSQL in the same region), `JWT_SECRET`, `ENCRYPTION_KEY`, `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD`, `TRUST_PROXY` (`1` for Render alone, `2` with Vercel in front), and the optional `SMTP_*` and `TWILIO_*` values. Render sets `PORT` itself.
- Run a single instance that does not sleep. Live farm data is kept in that process's memory.

### Vercel (optional, the pages)

- Environment: only `BACKEND_URL`, the `https://` address of the Render service. Redeploy after changing it.
- Set `APP_URL` on Render to the Vercel address.
- The app shows gateways the Render address as `SERVER_URL`.

## Tests

```
npm test
```

This needs Java, the Firebase CLI (`npm install -g firebase-tools`) and PostgreSQL. It uses the Firebase emulator, so no real project is touched. Set `TEST_DATABASE_URL` to a database whose name ends in `_test`. Its tables are erased.

## Folders

| Folder | Contents |
| --- | --- |
| `app`, `components`, `lib` | Next.js pages and interface |
| `server` | API, login, Firebase stores, sensor intake, alerts, reports |
| `locales` | Translations |
| `shared` | Data fields and roles, used by both sides |
| `firmware` | ESP32 gateway and cattle node |
| `tools`, `tests` | Setup, gateway simulator, API tests |

## Known limits

- Gateways use HTTP, not MQTT.
- The free Firebase plan limits storage and downloads. Large herds with short intervals need the paid plan.
- PDF reports use a built-in font without Tamil letters or the ₹ sign. Excel and CSV are not affected.
- Health alerts are a warning aid and do not replace a veterinary doctor.
