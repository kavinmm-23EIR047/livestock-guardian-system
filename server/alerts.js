import { insidePolygon, timeId, localDate, addDays } from './util.js';
import { notifyAlert } from './notify.js';

const REPEAT_AFTER_RESOLVE = 30 * 60e3;

export const ACTIONS = {
  'High body temperature': 'Isolate the animal, give water and shade, confirm with a thermometer and call the veterinary doctor.',
  'Low body temperature': 'Check the sensor is in contact with the body, keep the animal warm and confirm with a thermometer.',
  'Abnormal heart rate': 'Keep the animal calm, check for distress or heat stress and recheck in 10 minutes. Call the doctor if it continues.',
  'Outside boundary': 'Send staff to the last GPS position and bring the animal back.',
  'Restricted area': 'Move the animal out of the restricted area and check the fencing.',
  'Missing cattle': 'Search around the last known GPS position and inform the farm manager.',
  'Low battery': 'Recharge or replace the battery of the sensor node.',
  'Device offline': 'Check node power, the LoRa antenna and the gateway internet connection.',
  'Sensor fault': 'Check the sensor wiring and its placement on the animal.',
  'Vaccination due': 'Schedule the dose with the veterinary doctor.',
  'Medical follow-up': 'Arrange the checkup with the veterinary doctor.',
  'Low stock': 'Place an order with the supplier.',
};

function index(ctx) {
  if (!ctx.alertIndex) {
    const open = new Map();
    const resolved = new Map();
    for (const a of ctx.store.all('alerts')) {
      if (a.status !== 'Resolved') open.set(a.key, a);
      else resolved.set(a.key, Math.max(resolved.get(a.key) || 0, a.resolvedAt || 0));
    }
    ctx.alertIndex = { open, resolved };
  }
  return ctx.alertIndex;
}

/** One open alert per subject and type: a repeated condition refreshes it instead of flooding the list. */
export async function raise(ctx, { subject, type, priority, message, ...extra }) {
  const key = `${type}:${subject}`;
  if (ctx.raising.has(key)) return;
  ctx.raising.add(key);
  try {
    const now = Date.now();
    const { open, resolved } = index(ctx);
    const existing = open.get(key);
    if (existing) {
      const worse = priority === 'Critical' && existing.priority !== 'Critical';
      if (worse || existing.clearedAt || now - (existing.lastAt || 0) > 5 * 60e3) {
        await ctx.store.patch('alerts', existing.id, {
          ...extra, message, priority: worse ? priority : existing.priority, lastAt: now, clearedAt: null,
        });
        if (worse) announce(ctx, ctx.store.get('alerts', existing.id));
      }
      return;
    }
    if (now - (resolved.get(key) || 0) < REPEAT_AFTER_RESOLVE) return;
    const id = timeId(new Date(now).toISOString());
    await ctx.store.put('alerts', id, {
      key, type, priority, message, action: ACTIONS[type], status: 'Open', createdAt: now, lastAt: now, ...extra,
    });
    announce(ctx, ctx.store.get('alerts', id));
  } finally {
    ctx.raising.delete(key);
  }
}

function announce(ctx, alert) {
  if (!alert) return;
  ctx.emit('alert', { id: alert.id, type: alert.type, priority: alert.priority, message: alert.message });
  notifyAlert(ctx, alert).catch((e) => console.error('[notify]', e.message));
}

/** The condition ended. Device alerts close themselves; health alerts stay open until a person reviews them. */
export async function clear(ctx, type, subject, autoResolve = false) {
  const a = index(ctx).open.get(`${type}:${subject}`);
  if (!a || (a.clearedAt && !autoResolve)) return;
  const now = Date.now();
  await ctx.store.patch('alerts', a.id, {
    clearedAt: now,
    ...(autoResolve && { status: 'Resolved', resolvedAt: now, resolvedBy: 'System', resolution: 'Condition returned to normal' }),
  });
}

/** True once `active` has held for `needed` readings in a row. */
function streak(ctx, key, active, needed) {
  const n = active ? (ctx.streaks.get(key) || 0) + 1 : 0;
  if (n) ctx.streaks.set(key, n);
  else ctx.streaks.delete(key);
  return n >= needed;
}

/** Where is this position relative to the farm's zones? */
export function checkZones(ctx, farmId, pos) {
  const zones = ctx.store.all('geofences').filter((z) => z.farmId === farmId && z.points?.length >= 3);
  const inside = zones.filter((z) => insidePolygon(pos, z.points));
  return {
    outside: zones.some((z) => z.kind === 'Farm boundary') && !inside.some((z) => z.kind === 'Farm boundary'),
    restricted: inside.find((z) => z.kind === 'Restricted') || null,
    zone: inside.find((z) => z.kind === 'Zone 1' || z.kind === 'Zone 2')?.name || null,
  };
}

const label = (animal, nodeId) => (animal ? `${animal.tag}${animal.name ? ` (${animal.name})` : ''}` : `Node ${nodeId}`);

export async function evaluateReading(ctx, sensor, animal, r, faults) {
  const t = ctx.settings().thresholds;
  const who = label(animal, sensor.nodeId);
  const base = {
    sensorId: sensor.id, animalId: animal?.id, farmId: animal?.farmId, simulated: r.sim || undefined,
    ...(r.lat !== undefined && { lat: r.lat, lng: r.lng }),
  };
  // `active` must persist for confirmReadings readings before the alert is raised.
  const rule = async (key, active, alert, autoResolve) => {
    if (streak(ctx, `${key}:${alert.subject}`, active, t.confirmReadings)) await raise(ctx, { ...base, ...alert });
    else if (!active) await clear(ctx, alert.type, alert.subject, autoResolve);
  };

  if (r.battery !== undefined) {
    if (r.battery < t.batteryLow) {
      await raise(ctx, { ...base, subject: sensor.id, type: 'Low battery', priority: 'Medium', value: r.battery, unit: '%', message: `${who}: node battery at ${r.battery}%` });
    } else if (r.battery >= t.batteryLow + 5) await clear(ctx, 'Low battery', sensor.id, true);
  }
  await rule('fault', faults.length > 0, { subject: sensor.id, type: 'Sensor fault', priority: 'Medium', message: `${who}: ${faults.join(', ')}` }, true);
  if (!animal) return {};

  if (r.bodyTemp !== undefined) {
    const temp = { subject: animal.id, value: r.bodyTemp, unit: '°C', message: `${who}: body temperature ${r.bodyTemp} °C` };
    await rule('hi', r.bodyTemp > t.bodyTempHigh, { ...temp, type: 'High body temperature', priority: r.bodyTemp >= t.bodyTempHigh + 1 ? 'Critical' : 'High' });
    await rule('lo', r.bodyTemp < t.bodyTempLow, { ...temp, type: 'Low body temperature', priority: 'High' });
  }
  if (r.heartRate !== undefined) {
    await rule('hr', r.heartRate > t.heartRateHigh || r.heartRate < t.heartRateLow, {
      subject: animal.id, type: 'Abnormal heart rate', priority: 'High', value: r.heartRate, unit: 'BPM', message: `${who}: heart rate ${r.heartRate} BPM`,
    });
  }
  if (r.lat === undefined) return {};

  const z = checkZones(ctx, animal.farmId, r);
  await rule('out', z.outside, { subject: animal.id, type: 'Outside boundary', priority: 'High', message: `${who} is outside the farm boundary` });
  await rule('res', Boolean(z.restricted), { subject: animal.id, type: 'Restricted area', priority: 'High', message: `${who} entered restricted area ${z.restricted?.name}` });
  return z;
}

/** Runs every minute: silence is the signal here, so it cannot be driven by incoming readings. */
export async function checkSilence(ctx) {
  const { offlineMinutes, missingMinutes } = ctx.settings().thresholds;
  const now = Date.now();
  for (const s of ctx.store.all('sensors')) {
    if (!s.lastSeenAt) continue; // registered but never switched on
    const silent = now - s.lastSeenAt;
    const a = s.animalId ? ctx.store.get('animals', s.animalId) : null;
    if (a && a.status !== 'Active') continue;
    const who = label(a, s.nodeId);
    const base = { sensorId: s.id, animalId: a?.id, farmId: a?.farmId, ...(s.fix && { lat: s.fix.lat, lng: s.fix.lng }) };
    if (silent > offlineMinutes * 60e3) {
      await raise(ctx, { ...base, subject: s.id, type: 'Device offline', priority: 'Medium', message: a ? `${who}: no data from node ${s.nodeId}` : `${who} has stopped sending data` });
    }
    const away = s.outsideSince && now - s.outsideSince > missingMinutes * 60e3;
    if (a && !a.missing && (silent > missingMinutes * 60e3 || away)) {
      await ctx.store.patch('animals', a.id, { missing: true, missingSince: now });
      await raise(ctx, { ...base, subject: a.id, type: 'Missing cattle', priority: 'Critical', message: `${who} is missing: ${away ? 'outside the farm too long' : 'no contact with the node'}` });
    }
  }
  for (const g of ctx.store.all('gateways')) {
    if (g.lastSeenAt && now - g.lastSeenAt > offlineMinutes * 60e3) {
      await raise(ctx, { subject: g.id, gatewayId: g.id, farmId: g.farmId, type: 'Device offline', priority: 'High', message: `Gateway ${g.name} is offline` });
    }
  }
}

/** Vaccinations, follow-ups and stock levels. */
export async function checkSchedules(ctx) {
  const s = ctx.settings();
  const today = localDate(Date.now(), s.timezone);
  const soon = addDays(today, s.thresholds.dueSoonDays);

  for (const v of ctx.store.all('vaccinations')) {
    const a = ctx.store.get('animals', v.animalId);
    if (v.status !== 'Due' || a?.status !== 'Active' || v.dueDate > soon) {
      await clear(ctx, 'Vaccination due', v.id, true);
      continue;
    }
    const late = v.dueDate < today;
    await raise(ctx, { subject: v.id, animalId: a.id, farmId: a.farmId, type: 'Vaccination due', priority: late ? 'Medium' : 'Low', message: `${a.tag}: ${v.name} ${late ? 'overdue since' : 'due on'} ${v.dueDate}` });
  }

  const lastVisit = new Map();
  for (const m of ctx.store.all('medicalRecords')) if (m.date > (lastVisit.get(m.animalId) || '')) lastVisit.set(m.animalId, m.date);
  for (const m of ctx.store.all('medicalRecords')) {
    const a = ctx.store.get('animals', m.animalId);
    const pending = m.nextCheckup && m.outcome !== 'Recovered' && a?.status === 'Active' && m.nextCheckup <= soon && lastVisit.get(m.animalId) < m.nextCheckup;
    if (pending) {
      await raise(ctx, { subject: m.id, animalId: a.id, farmId: a.farmId, type: 'Medical follow-up', priority: m.nextCheckup < today ? 'Medium' : 'Low', message: `${a.tag}: checkup for ${m.diagnosis} on ${m.nextCheckup}` });
    } else await clear(ctx, 'Medical follow-up', m.id, true);
  }
  for (const i of ctx.store.all('inventory')) await checkStock(ctx, i);
}

export async function checkStock(ctx, item) {
  const quantity = item.quantity || 0;
  if (item.reorderLevel && quantity <= item.reorderLevel) {
    await raise(ctx, { subject: item.id, farmId: item.farmId, type: 'Low stock', priority: 'Medium', value: quantity, unit: item.unit, message: `${item.name}: ${quantity} ${item.unit} left` });
  } else await clear(ctx, 'Low stock', item.id, true);
}
