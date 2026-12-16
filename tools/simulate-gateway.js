// Stands in for the ESP32 LoRa gateway so the cloud connection can be tested before the hardware is ready.
// Every reading is sent with simulated: true and is labelled as simulated in the dashboard.
//   npm run simulate -- --key lgs_xxx [--url http://localhost:3000] [--nodes 5] [--every 10] [--lat 10.73] [--lng 77.02] [--fever LG-002]
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({ options: {
  key: { type: 'string' }, url: { type: 'string', default: 'http://localhost:3000' }, nodes: { type: 'string', default: '5' },
  every: { type: 'string', default: '10' }, lat: { type: 'string', default: '10.732' }, lng: { type: 'string', default: '77.018' }, fever: { type: 'string' }, once: { type: 'boolean' },
} });
if (!a.key) {
  console.error('Pass the device key: npm run simulate -- --key lgs_...   (Devices page, Create device key)');
  process.exit(1);
}
const nodes = Array.from({ length: Number(a.nodes) }, (_, i) => ({ node: `LG-${String(i + 1).padStart(3, '0')}`, lat: Number(a.lat) + Math.random() * 0.002, lng: Number(a.lng) + Math.random() * 0.002, battery: 70 + Math.random() * 30 }));
const started = Date.now();

async function send() {
  const readings = nodes.map((n) => {
    n.lat += (Math.random() - 0.5) * 0.0001;
    n.lng += (Math.random() - 0.5) * 0.0001;
    return {
      node: n.node, bodyTemp: +(38.4 + Math.random() * 0.6 + (a.fever === n.node ? 2.5 : 0)).toFixed(1), ambientTemp: +(28 + Math.random() * 3).toFixed(1), humidity: 65,
      heartRate: Math.round(58 + Math.random() * 14), battery: Math.round(n.battery), lat: +n.lat.toFixed(6), lng: +n.lng.toFixed(6), rssi: -75,
    };
  });
  try {
    const res = await fetch(`${a.url}/api/ingest`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Device-Key': a.key },
      body: JSON.stringify({ simulated: true, gateway: { firmware: 'simulator', uptimeSec: Math.round((Date.now() - started) / 1000) }, readings }),
    });
    const body = await res.json();
    console.log(new Date().toLocaleTimeString(), res.status, res.ok ? `accepted ${body.accepted}, rejected ${body.rejected}` : body.error);
  } catch (e) { console.error('Cannot reach the server:', e.message); }
}
await send();
if (!a.once) setInterval(send, Number(a.every) * 1000);
