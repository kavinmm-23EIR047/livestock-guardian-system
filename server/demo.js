// A temporary sample farm so the product can be explored before any hardware or Firebase project exists.
// It lives in memory only, every reading is flagged `sim`, and the UI labels it as demo data throughout.
import { processReading, addStats, flushStats, touchGateway } from './telemetry.js';
import { checkSchedules } from './alerts.js';
import { localDate, addDays, timeId, newId } from './util.js';

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ['Lakshmi', 'Gauri', 'Nandini', 'Kaveri', 'Ganga', 'Radha', 'Tulsi', 'Meena', 'Kamala', 'Devi', 'Rani', 'Chitra', 'Padma', 'Uma', 'Sita', 'Bhavani', 'Malli', 'Ponni', 'Valli', 'Selvi'];
const BREEDS = { Cow: ['Gir', 'Sahiwal', 'Holstein Friesian', 'Jersey', 'Kangayam'], Buffalo: ['Murrah', 'Surti'], Goat: ['Jamunapari', 'Boer'] };
const square = (lat, lng, h, w) => [
  { lat: lat - h, lng: lng - w }, { lat: lat - h, lng: lng + w }, { lat: lat + h, lng: lng + w }, { lat: lat + h, lng: lng - w },
];

export async function seedDemo(ctx) {
  const rand = rng(42);
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const today = localDate(Date.now(), ctx.settings().timezone);
  const ops = [];
  const add = (col, value, id = newId()) => { ops.push([col, id, value]); return id; };

  const farms = [
    { name: 'Green Valley Dairy', address: 'Pollachi Road', areaAcres: 48, lat: 10.732, lng: 77.018 },
    { name: 'Riverside Unit', address: 'Anaimalai', areaAcres: 30, lat: 10.588, lng: 76.935 },
  ].map((fm) => ({ ...fm, id: add('farms', fm) }));
  for (const fm of farms) {
    add('geofences', { name: 'Farm boundary', kind: 'Farm boundary', farmId: fm.id, points: square(fm.lat, fm.lng, 0.0032, 0.0038) });
    add('geofences', { name: 'Grazing field', kind: 'Zone 1', farmId: fm.id, points: square(fm.lat + 0.0014, fm.lng - 0.001, 0.0011, 0.0018) });
    add('geofences', { name: 'Chemical store', kind: 'Restricted', farmId: fm.id, points: square(fm.lat - 0.0027, fm.lng + 0.0033, 0.0003, 0.0004) });
    add('gateways', { name: `${fm.name} gateway`, farmId: fm.id, firmware: '1.4.2', simulated: true, lastSeenAt: Date.now() });
    fm.sheds = ['Milking shed', 'Dry cow shed'].map((name) => add('sheds', { name, farmId: fm.id, capacity: 40 }));
  }
  const vets = [['Dr. R. Kumar', 'Large animal medicine'], ['Dr. S. Priya', 'Reproduction']].map(([name, specialisation], i) =>
    add('vets', { name, specialisation, registrationNo: `TNVC-${4521 + i * 137}`, clinic: 'Pollachi Veterinary Clinic' }));
  const staff = [['Murugan', 'Farm supervisor', 'Operations'], ['Saravanan', 'Milker', 'Dairy'], ['Anitha', 'Milker', 'Dairy'], ['Karthik', 'Herdsman', 'Grazing'], ['Revathi', 'Store keeper', 'Stores'], ['Prakash', 'Herdsman', 'Grazing']]
    .map(([name, role, department], i) => add('employees', {
      code: `E-${101 + i}`, name, role, department, shift: pick(['Morning', 'Evening', 'General']), farmId: farms[i % 2].id, status: 'Active', joinDate: addDays(today, -400 - i * 90),
    }));
  const groups = ['High yield', 'Calving soon', 'Grazing herd'].map((name, i) => add('groups', { name, farmId: farms[i % 2].id, employeeId: staff[i + 1] }));

  ctx.sim = [];
  for (let i = 0; i < 60; i++) {
    const fm = farms[i < 38 ? 0 : 1];
    const type = i % 10 === 9 ? 'Goat' : i % 4 === 3 ? 'Buffalo' : 'Cow';
    const milking = type !== 'Goat' && rand() > 0.28;
    const id = add('animals', {
      tag: `C-${String(i + 1).padStart(4, '0')}`, name: NAMES[i % NAMES.length], type, breed: pick(BREEDS[type]), gender: 'Female',
      dob: addDays(today, -Math.round(700 + rand() * 2200)), weight: Math.round(type === 'Goat' ? 35 + rand() * 20 : 380 + rand() * 190),
      healthStatus: i === 6 || i === 22 ? 'Sick' : i % 17 === 4 ? 'Under observation' : 'Healthy',
      lactation: type === 'Goat' ? 'Not applicable' : milking ? 'Lactating' : pick(['Dry', 'Pregnant']),
      lactationNo: milking ? 1 + Math.floor(rand() * 4) : undefined,
      farmId: fm.id, shedId: fm.sheds[milking ? 0 : 1], groupId: pick(groups), status: 'Active',
    });
    if (milking) {
      const base = 5 + rand() * 6;
      for (let d = 45; d >= 0; d--) {
        const date = addDays(today, -d);
        const q = base * (0.9 + rand() * 0.2);
        add('milk', {
          date, animalId: id, morning: +q.toFixed(1), evening: d === 0 ? undefined : +(q * 0.8).toFixed(1),
          fat: +(3.6 + rand() * 1.6).toFixed(1), snf: +(8.3 + rand() * 0.6).toFixed(1),
        }, timeId(date));
      }
    }
    if (i < 48) {
      const node = `LG-${String(i + 1).padStart(3, '0')}`;
      ctx.sim.push({
        sid: add('sensors', { nodeId: node, animalId: id }), node, animalId: id, farm: fm,
        lat: fm.lat + (rand() - 0.5) * 0.004, lng: fm.lng + (rand() - 0.5) * 0.005, heading: rand() * 6.28,
        temp: 38.2 + rand() * 0.7, heart: type === 'Goat' ? 78 : 56 + rand() * 16, battery: i === 11 ? 17 : 45 + rand() * 55,
        fever: i === 6, stray: i === 30, silent: i === 41,
      });
    }
    if (i % 3 === 0) {
      const worm = i % 2 === 1;
      add('vaccinations', { animalId: id, kind: worm ? 'Deworming' : 'Vaccination', name: worm ? 'Albendazole' : pick(['FMD', 'HS', 'BQ', 'Brucellosis']), dueDate: addDays(today, Math.round(rand() * 60) - 4), status: 'Due', repeatDays: 180 });
      add('vaccinations', { animalId: id, kind: 'Vaccination', name: 'FMD', dueDate: addDays(today, -120), givenDate: addDays(today, -119), status: 'Given', vetId: pick(vets), cost: 60 });
    }
    if (i % 9 === 4 || i === 6 || i === 22) {
      add('medicalRecords', {
        date: addDays(today, -Math.round(rand() * 25) - 1), animalId: id, diagnosis: pick(['Mastitis', 'Foot rot', 'Fever', 'Indigestion']), treatment: 'Sample treatment entry',
        medicine: 'As prescribed', vetId: pick(vets), cost: 300 + Math.round(rand() * 900), nextCheckup: addDays(today, 3), outcome: 'Under treatment',
      });
    }
  }
  add('appointments', { date: addDays(today, 2), time: '10:00', vetId: vets[0], reason: 'Monthly herd inspection', status: 'Scheduled' });
  for (let d = 29; d >= 0; d--) {
    const date = addDays(today, -d);
    add('milkSales', { date, farmId: farms[0].id, buyer: pick(['District milk union', 'Local dairy']), litres: 380, rate: 42, amount: 380 * 42, payment: d > 6 ? 'Received' : 'Pending' }, timeId(date));
    for (const e of staff) add('attendance', { date, employeeId: e, status: rand() > 0.08 ? 'Present' : pick(['Absent', 'Leave', 'Half day']), checkIn: '06:00', checkOut: '14:00' }, timeId(date));
  }
  const supplier = add('suppliers', { name: 'Sri Murugan Agro Traders', supplies: 'Feed and supplements' });
  for (const [name, category, quantity, unit, reorderLevel, unitCost, use] of [
    ['Paddy straw', 'Hay and fodder', 5200, 'kg', 1500, 6, 260], ['Green fodder', 'Hay and fodder', 1800, 'kg', 2000, 3, 420],
    ['Dairy pellets', 'Concentrate feed', 2400, 'kg', 800, 28, 130], ['Mineral mixture', 'Mineral supplement', 85, 'kg', 40, 95, 3],
    ['Oxytetracycline', 'Medicine', 22, 'vials', 10, 120, 0], ['Milking can 40 L', 'Equipment', 14, 'pieces', 0, 3200, 0],
  ]) {
    const itemId = add('inventory', { name, category, quantity, unit, reorderLevel, unitCost, supplierId: supplier, farmId: farms[0].id });
    if (use) for (let d = 56; d >= 0; d -= 4) add('stockMovements', { date: addDays(today, -d), itemId, direction: 'Stock out', quantity: use * 4, unitCost, reason: 'Daily feeding' }, timeId(addDays(today, -d)));
  }
  [['Clean milking shed', 'Done'], ['Check water troughs', 'In progress'], ['Move herd to grazing field', 'To do'], ['Service milking machine', 'To do']].forEach(([title, status], i) =>
    add('tasks', { title, status, employeeId: staff[i], groupId: groups[i % 3], priority: pick(['High', 'Medium', 'Low']), dueDate: addDays(today, i - 1) }));
  await ctx.store.multi(ops);

  // One day of simulated history so the trend charts have something to show.
  const now = Date.now();
  for (const n of ctx.sim) {
    const animal = ctx.store.get('animals', n.animalId);
    const end = now - (n.silent ? 45 : 1) * 60e3;
    let last = null;
    for (let t = end - 95 * 15 * 60e3; t <= end; t += 15 * 60e3) {
      const r = { ts: Math.round(t), ...step(n, rand, true), sim: true };
      await ctx.store.addReading(n.animalId, r);
      addStats(ctx, animal, r, last);
      last = r;
    }
    await ctx.store.patch('sensors', n.sid, { last, lastSeenAt: last.ts, fix: { lat: last.lat, lng: last.lng, ts: last.ts } });
  }
  await flushStats(ctx);
  ctx.demoRand = rand;
  await checkSchedules(ctx);
}

/** One random-walk step. Node 7 runs a fever, node 31 strays, node 12 has a weak battery, node 42 is silent. */
function step(n, rand, history = false) {
  n.heading += (rand() - 0.5) * 1.2;
  const size = history ? 0.00022 : 0.00005;
  const lat = n.lat + Math.cos(n.heading) * size * rand();
  const lng = n.lng + Math.sin(n.heading) * size * rand();
  if (Math.abs(lat - n.farm.lat) > 0.0022 || Math.abs(lng - n.farm.lng) > 0.0026) n.heading += Math.PI;
  else { n.lat = lat; n.lng = lng; }
  const fever = n.fever && !history ? 2.1 : 0;
  return {
    bodyTemp: +(n.temp + fever + (rand() - 0.5) * 0.4).toFixed(1),
    heartRate: Math.round(n.heart + (fever ? 18 : 0) + (rand() - 0.5) * 10),
    ambientTemp: +(29 + (rand() - 0.5) * 3).toFixed(1),
    humidity: Math.round(62 + rand() * 8),
    battery: Math.round(n.battery),
    rssi: Math.round(-70 - rand() * 40),
    lat: +(n.lat + (n.stray && !history ? 0.0055 : 0)).toFixed(6),
    lng: +n.lng.toFixed(6),
  };
}

export function startSimulator(ctx) {
  let i = 0;
  let busy = false;
  const timer = setInterval(async () => {
    if (busy || Date.now() - ctx.lastUsed > 30 * 60e3) return;
    busy = true;
    try {
      const gateways = ctx.store.all('gateways').filter((g) => g.simulated);
      for (const g of gateways) await touchGateway(ctx, g, null, true);
      for (let k = 0; k < 12; k++) {
        const n = ctx.sim[i++ % ctx.sim.length];
        if (n.silent || !ctx.store.get('sensors', n.sid)) continue;
        const gateway = gateways.find((g) => g.farmId === n.farm.id);
        await processReading(ctx, gateway, { node: n.node, ...step(n, ctx.demoRand) }, { simulated: true });
      }
    } catch (e) { console.error('[demo]', e.message); } finally { busy = false; }
  }, 4000);
  timer.unref();
  return () => clearInterval(timer);
}
