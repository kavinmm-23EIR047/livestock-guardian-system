import { clear, evaluateReading } from './alerts.js';
import { distanceKm, localDate, newId, HttpError } from './util.js';

const DAY = 864e5;
const num = (v) => (v === null || v === undefined || v === '' ? undefined : Number(v));

/** Impossible values become fault notes and are dropped, never stored as if they were measurements. */
export function parseReading(raw, now = Date.now()) {
  const faults = [];
  const take = (key, min, max, digits, label, zeroMeansNone = false) => {
    const v = num(raw[key]);
    if (v === undefined || (zeroMeansNone && v === 0)) return undefined;
    if (!Number.isFinite(v) || v < min || v > max) {
      faults.push(`${label} reading invalid`);
      return undefined;
    }
    return Number(v.toFixed(digits));
  };
  const r = {
    bodyTemp: take('bodyTemp', 20, 50, 1, 'body temperature'), // DS18B20 reports -127 unplugged, 85 at power-up
    ambientTemp: take('ambientTemp', -20, 70, 1, 'ambient temperature'),
    humidity: take('humidity', 0, 100, 0, 'humidity'),
    heartRate: take('heartRate', 15, 260, 0, 'heart rate', true), // 0 means no pulse detected
    battery: take('battery', 0, 100, 0, 'battery'),
    rssi: take('rssi', -200, 20, 0, 'signal'),
    lat: take('lat', -90, 90, 6, 'GPS'),
    lng: take('lng', -180, 180, 6, 'GPS'),
  };
  if (r.lat === undefined || r.lng === undefined || (r.lat === 0 && r.lng === 0)) {
    delete r.lat; // no GPS fix
    delete r.lng;
  }
  let ts = num(raw.ts);
  if (ts !== undefined && Number.isFinite(ts)) {
    if (ts < 1e11) ts *= 1000; // seconds to milliseconds
    if (ts < now - 7 * DAY) return { error: 'timestamp older than 7 days' };
    ts = Math.min(Math.round(ts), now);
  } else ts = now;
  return { reading: { ts, ...r }, faults };
}

export async function processReading(ctx, gateway, raw, { simulated = false } = {}) {
  const nodeId = typeof raw?.node === 'string' ? raw.node.trim() : '';
  if (!/^[A-Za-z0-9_-]{1,24}$/.test(nodeId)) return { node: nodeId.slice(0, 24), ok: false, reason: 'invalid node id' };
  const { reading, faults, error } = parseReading(raw);
  if (error) return { node: nodeId, ok: false, reason: error };
  if (simulated) reading.sim = true;

  const { store } = ctx;
  let sensor = store.all('sensors').find((s) => s.nodeId.toLowerCase() === nodeId.toLowerCase());
  if (!sensor) {
    // New nodes show up in Devices by themselves and only need to be fitted to an animal.
    if (store.count('sensors') >= 5000) return { node: nodeId, ok: false, reason: 'device limit reached' };
    const id = newId();
    await store.put('sensors', id, { nodeId, discoveredAt: Date.now() });
    sensor = store.get('sensors', id);
  }
  const animal = sensor.animalId ? store.get('animals', sensor.animalId) : null;
  if (animal) await store.addReading(animal.id, reading);
  if (sensor.lastSeenAt && reading.ts <= sensor.lastSeenAt) return { node: nodeId, ok: true, stored: Boolean(animal), late: true };

  // Readings buffered during an outage fill in history and reports but do not raise stale alerts.
  const fresh = Date.now() - reading.ts < ctx.settings().thresholds.offlineMinutes * 60e3;
  const zone = fresh ? await evaluateReading(ctx, sensor, animal, reading, faults) : {};
  if (animal) addStats(ctx, animal, reading, sensor.fix);

  const patch = { last: reading, lastSeenAt: reading.ts, faults: faults.length ? faults : null };
  if (gateway) patch.gatewayId = gateway.id;
  if (reading.lat !== undefined) {
    patch.fix = { lat: reading.lat, lng: reading.lng, ts: reading.ts };
    if (fresh) {
      patch.zone = zone.zone || null;
      patch.outsideSince = zone.outside ? sensor.outsideSince || reading.ts : null;
    }
  }
  await store.patch('sensors', sensor.id, patch);

  if (fresh) {
    await clear(ctx, 'Device offline', sensor.id, true);
    const located = reading.lat !== undefined ? !zone.outside : !sensor.outsideSince;
    if (animal?.missing && located) {
      await store.patch('animals', animal.id, { missing: null, missingSince: null });
      await clear(ctx, 'Missing cattle', animal.id, true);
    }
  }
  return { node: nodeId, ok: true, stored: Boolean(animal), ...(animal ? {} : { reason: 'node not fitted to an animal yet' }) };
}

export async function ingestBatch(ctx, gateway, body) {
  const readings = body?.readings;
  if (!Array.isArray(readings)) throw new HttpError(400, 'Send a "readings" array.');
  if (readings.length > 200) throw new HttpError(413, 'Send at most 200 readings per request.');
  const simulated = body.simulated === true;
  // Different nodes in parallel, readings of the same node in order.
  const byNode = Map.groupBy(readings, (r) => String(r?.node).trim().toLowerCase());
  const results = (await Promise.all([...byNode.values()].map(async (list) => {
    const out = [];
    for (const r of list) out.push(await processReading(ctx, gateway, r, { simulated }));
    return out;
  }))).flat();
  await touchGateway(ctx, gateway, body.gateway, simulated);
  return results;
}

/** An empty readings array is a valid heartbeat: it keeps the gateway online when no node is in range. */
export async function touchGateway(ctx, gateway, info, simulated = false) {
  const patch = { lastSeenAt: Date.now(), simulated: simulated || null };
  if (typeof info?.firmware === 'string') patch.firmware = info.firmware.slice(0, 20);
  for (const k of ['wifiRssi', 'uptimeSec', 'buffered']) if (Number.isFinite(info?.[k])) patch[k] = info[k];
  await ctx.store.patch('gateways', gateway.id, patch);
  await clear(ctx, 'Device offline', gateway.id, true);
}

// ---- Daily and hourly aggregates: reports and herd charts never scan raw history ----

function bucket(ctx, col, id, init) {
  const key = `${col}/${id}`;
  let b = ctx.stats.get(key);
  if (!b) {
    b = { col, id, v: { ...init, ...ctx.store.get(col, id) } };
    ctx.stats.set(key, b);
  }
  return b.v;
}

function addValue(b, k, v) {
  if (v === undefined) return;
  b[`${k}Sum`] = (b[`${k}Sum`] || 0) + v;
  b[`${k}N`] = (b[`${k}N`] || 0) + 1;
  b[`${k}Min`] = Math.min(b[`${k}Min`] ?? v, v);
  b[`${k}Max`] = Math.max(b[`${k}Max`] ?? v, v);
}

export function addStats(ctx, animal, r, previousFix) {
  const date = localDate(r.ts, ctx.settings().timezone);
  const d = bucket(ctx, 'dailyStats', `${date.replaceAll('-', '')}-${animal.id}`, { date, animalId: animal.id, km: 0, fixes: 0 });
  addValue(d, 't', r.bodyTemp);
  addValue(d, 'h', r.heartRate);
  addValue(d, 'a', r.ambientTemp);
  if (r.sim) d.sim = true;
  if (r.lat !== undefined) {
    d.fixes += 1;
    const km = previousFix ? distanceKm(previousFix, r) : 0;
    if (km > 0.015) d.km += km; // less than 15 m is GPS jitter
  }
  const hour = new Date(r.ts).toISOString().slice(0, 13);
  const h = bucket(ctx, 'herdHourly', `${hour.replace(/\D/g, '')}-${animal.farmId}`, { hour: Date.parse(`${hour}:00:00Z`), farmId: animal.farmId });
  addValue(h, 't', r.bodyTemp);
  addValue(h, 'h', r.heartRate);
}

export async function flushStats(ctx) {
  if (!ctx.stats.size) return;
  const batch = [...ctx.stats.values()];
  ctx.stats.clear();
  await ctx.store.multi(batch.map((b) => [b.col, b.id, b.v]));
}
