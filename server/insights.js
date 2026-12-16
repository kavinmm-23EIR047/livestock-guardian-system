// Read-only summaries: dashboard, live view, history and the downloadable reports.
import { SCHEMA } from '../shared/schema.js';
import { HttpError, addDays, localDate } from './util.js';
import { farmOf, liveOf, sensorsByAnimal, titleOf } from './crud.js';
import { flushStats } from './telemetry.js';

const round = (n, d = 1) => Number((n || 0).toFixed(d));
const sum = (rows, fn) => rows.reduce((t, r) => t + (fn(r) || 0), 0);
const litres = (m) => (m.morning || 0) + (m.evening || 0);
const groupBy = (rows, fn) => Map.groupBy(rows, fn);
const avg = (total, n) => (n ? round(total / n) : undefined);

export function live(ctx, farmId) {
  const sensors = sensorsByAnimal(ctx);
  return ctx.store.all('animals')
    .filter((a) => a.status === 'Active' && sensors.has(a.id) && (!farmId || a.farmId === farmId))
    .map((a) => ({ id: a.id, tag: a.tag, name: a.name, type: a.type, breed: a.breed, farmId: a.farmId, healthStatus: a.healthStatus, missing: Boolean(a.missing), sensor: liveOf(ctx, sensors.get(a.id)) }))
    .sort((x, y) => x.tag.localeCompare(y.tag, undefined, { numeric: true }));
}

/** Averages raw readings into at most `points` buckets. Gaps stay gaps. */
export async function history(ctx, animalId, hours, points = 240) {
  const to = Date.now();
  const from = to - hours * 3600e3;
  const rows = await ctx.store.readings(animalId, { from, to, limit: 20000 });
  const size = (to - from) / points;
  return [...groupBy(rows, (r) => Math.floor((r.ts - from) / size)).values()].map((g) => {
    const last = g.at(-1);
    const mean = (k) => {
      const v = g.filter((r) => r[k] !== undefined);
      return avg(sum(v, (r) => r[k]), v.length);
    };
    return { ts: last.ts, bodyTemp: mean('bodyTemp'), heartRate: mean('heartRate'), ambientTemp: mean('ambientTemp'), battery: last.battery, lat: last.lat, lng: last.lng, sim: last.sim };
  });
}

export function dashboard(ctx, farmId) {
  const { store } = ctx;
  const today = localDate(Date.now(), ctx.settings().timezone);
  const mine = (rows) => (farmId ? rows.filter((r) => farmOf(ctx, r) === farmId) : rows);
  const animals = mine(store.all('animals')).filter((a) => a.status === 'Active');
  const ids = new Set(animals.map((a) => a.id));
  const sensors = store.all('sensors').filter((s) => (farmId ? ids.has(s.animalId) : true)).map((s) => liveOf(ctx, s));
  const gateways = mine(store.all('gateways')).map((g) => liveOf(ctx, g));
  const devices = [...sensors, ...gateways];
  const milkByDay = groupBy(mine(store.all('milk')), (m) => m.date);
  const soon = addDays(today, ctx.settings().thresholds.dueSoonDays);
  const count = (s) => animals.filter((a) => a.healthStatus === s).length;

  const hourly = groupBy(mine(store.all('herdHourly')).filter((h) => h.hour > Date.now() - 24 * 3600e3), (h) => h.hour);
  const herd = [...hourly].sort(([a], [b]) => a - b).map(([hour, g]) => ({
    hour,
    tempAvg: avg(sum(g, (x) => x.tSum), sum(g, (x) => x.tN)), tempMax: Math.max(...g.map((x) => x.tMax ?? 0)) || undefined,
    heartAvg: avg(sum(g, (x) => x.hSum), sum(g, (x) => x.hN)), heartMax: Math.max(...g.map((x) => x.hMax ?? 0)) || undefined,
  }));

  const month = addDays(today, -29);
  const farms = store.all('farms').filter((fm) => !farmId || fm.id === farmId).map((fm) => {
    const own = animals.filter((a) => a.farmId === fm.id);
    const milk = store.all('milk').filter((m) => m.date >= month && farmOf(ctx, m) === fm.id);
    return {
      id: fm.id, name: fm.name, cattle: own.length, healthyPct: own.length ? Math.round((own.filter((a) => a.healthStatus === 'Healthy').length / own.length) * 100) : null,
      milk30: round(sum(milk, litres), 0), openAlerts: store.all('alerts').filter((a) => a.farmId === fm.id && a.status !== 'Resolved').length,
    };
  });

  const openAlerts = mine(store.all('alerts')).filter((a) => a.status !== 'Resolved');
  const milkDay = (d) => round(sum(milkByDay.get(d) || [], litres));
  return {
    today,
    counts: {
      total: animals.length, healthy: count('Healthy'), sick: count('Sick'), observation: count('Under observation'),
      missing: animals.filter((a) => a.missing).length, milkToday: milkDay(today), milkYesterday: milkDay(addDays(today, -1)),
      devicesOnline: devices.filter((d) => d.online).length, devicesOffline: devices.filter((d) => !d.online).length,
      alerts: openAlerts.length, critical: openAlerts.filter((a) => a.priority === 'Critical').length,
      vaccinationsDue: mine(store.all('vaccinations')).filter((v) => v.status === 'Due' && v.dueDate <= soon && ids.has(v.animalId)).length,
      farms: farmId ? 1 : store.count('farms'),
    },
    herd,
    milk: Array.from({ length: 30 }, (_, i) => {
      const date = addDays(today, i - 29);
      const g = milkByDay.get(date) || [];
      return { date, morning: round(sum(g, (m) => m.morning)), evening: round(sum(g, (m) => m.evening)) };
    }),
    alerts: openAlerts.sort((a, b) => b.createdAt - a.createdAt).slice(0, 7),
    farms,
  };
}

export function milkSummary(ctx, farmId) {
  const { store } = ctx;
  const today = localDate(Date.now(), ctx.settings().timezone);
  const from = addDays(today, -29);
  const rows = store.all('milk').filter((m) => !farmId || farmOf(ctx, m) === farmId);
  const days = groupBy(rows.filter((m) => m.date >= from), (m) => m.date);
  const months = groupBy(rows, (m) => m.date.slice(0, 7));
  const recent = groupBy(rows.filter((m) => m.date >= from), (m) => m.animalId);
  const within = (a, b) => round(sum(rows.filter((m) => m.date >= a && m.date <= b), litres));
  const sales = store.all('milkSales').filter((s) => s.date >= from && (!farmId || s.farmId === farmId));
  const quality = rows.filter((m) => m.date >= from && m.fat !== undefined);
  return {
    week: within(addDays(today, -6), today), lastWeek: within(addDays(today, -13), addDays(today, -7)), month: within(from, today),
    revenue: round(sum(sales, (s) => s.amount), 0), pending: round(sum(sales.filter((s) => s.payment === 'Pending'), (s) => s.amount), 0),
    fat: avg(sum(quality, (m) => m.fat), quality.length),
    daily: Array.from({ length: 30 }, (_, i) => {
      const date = addDays(today, i - 29);
      const g = days.get(date) || [];
      return { date, morning: round(sum(g, (m) => m.morning)), evening: round(sum(g, (m) => m.evening)) };
    }),
    monthly: [...months].sort(([a], [b]) => a.localeCompare(b)).slice(-12).map(([m, g]) => ({ month: m, litres: round(sum(g, litres), 0) })),
    top: [...recent].map(([id, g]) => ({ id, tag: titleOf('animals', store.get('animals', id)), perDay: round(sum(g, litres) / new Set(g.map((m) => m.date)).size) }))
      .sort((a, b) => b.perDay - a.perDay).slice(0, 10),
  };
}

// ---------- reports: every one returns { columns, rows, summary } ----------

const col = (key, label) => ({ key, label });

const REPORT = {
  cattle: ({ animals, name }) => ({
    columns: [col('tag', 'Cattle ID'), col('name', 'Name'), col('type', 'Type'), col('breed', 'Breed'), col('gender', 'Gender'), col('dob', 'Born'), col('weight', 'Weight (kg)'), col('farm', 'Farm'), col('shed', 'Shed'), col('healthStatus', 'Health'), col('lactation', 'Lactation'), col('status', 'Herd status')],
    rows: animals.map((a) => ({ ...a, farm: name('farms', a.farmId), shed: name('sheds', a.shedId) })),
    summary: [['Animals', animals.length], ['Active', animals.filter((a) => a.status === 'Active').length]],
  }),
  health: ({ animals, stats, alerts, medical }) => {
    const byAnimal = groupBy(stats, (d) => d.animalId);
    const rows = animals.filter((a) => a.status === 'Active').map((a) => {
      const d = byAnimal.get(a.id) || [];
      return {
        tag: a.tag, name: a.name, healthStatus: a.healthStatus, tempAvg: avg(sum(d, (x) => x.tSum), sum(d, (x) => x.tN)), tempMax: max(d, 'tMax'),
        heartAvg: avg(sum(d, (x) => x.hSum), sum(d, (x) => x.hN)), heartMax: max(d, 'hMax'),
        alerts: alerts.filter((x) => x.animalId === a.id).length, treatments: medical.filter((m) => m.animalId === a.id).length,
      };
    });
    return { columns: [col('tag', 'Cattle ID'), col('name', 'Name'), col('healthStatus', 'Health'), col('tempAvg', 'Avg temp (°C)'), col('tempMax', 'Max temp (°C)'), col('heartAvg', 'Avg heart rate'), col('heartMax', 'Max heart rate'), col('alerts', 'Alerts'), col('treatments', 'Treatments')], rows };
  },
  sensor: ({ stats, name }) => ({
    columns: [col('date', 'Date'), col('tag', 'Cattle ID'), col('n', 'Readings'), col('tempMin', 'Min temp (°C)'), col('tempAvg', 'Avg temp (°C)'), col('tempMax', 'Max temp (°C)'), col('heartMin', 'Min heart rate'), col('heartAvg', 'Avg heart rate'), col('heartMax', 'Max heart rate'), col('ambient', 'Avg ambient (°C)')],
    rows: stats.map((d) => ({ date: d.date, tag: name('animals', d.animalId), n: Math.max(d.tN || 0, d.hN || 0, d.fixes || 0), tempMin: d.tMin, tempAvg: avg(d.tSum, d.tN), tempMax: d.tMax, heartMin: d.hMin, heartAvg: avg(d.hSum, d.hN), heartMax: d.hMax, ambient: avg(d.aSum, d.aN) })),
    summary: [['Animal days', stats.length]],
  }),
  abnormal: ({ alerts, time, name }) => alertTable(alerts.filter((a) => ['High body temperature', 'Low body temperature', 'Abnormal heart rate'].includes(a.type)), time, name),
  missing: ({ alerts, time, name }) => alertTable(alerts.filter((a) => a.type === 'Missing cattle'), time, name),
  gps: ({ stats, name, alerts, animal }) => ({
    columns: [col('date', 'Date'), col('tag', 'Cattle ID'), col('farm', 'Farm'), col('fixes', 'GPS fixes'), col('km', 'Distance (km)'), col('violations', 'Boundary alerts')],
    rows: stats.filter((d) => d.fixes).map((d) => ({
      date: d.date, tag: name('animals', d.animalId), farm: name('farms', animal(d.animalId)?.farmId), fixes: d.fixes, km: round(d.km, 2),
      violations: alerts.filter((a) => a.animalId === d.animalId && a.day === d.date && ['Outside boundary', 'Restricted area'].includes(a.type)).length,
    })),
  }),
  milk: ({ rows: all, name }) => {
    const rows = all('milk');
    return {
      columns: [col('date', 'Date'), col('tag', 'Cattle ID'), col('morning', 'Morning (L)'), col('evening', 'Evening (L)'), col('total', 'Total (L)'), col('fat', 'Fat (%)'), col('snf', 'SNF (%)')],
      rows: rows.map((m) => ({ ...m, tag: name('animals', m.animalId), total: round(litres(m)) })),
      summary: [['Total milk', `${round(sum(rows, litres))} L`], ['Animals milked', new Set(rows.map((m) => m.animalId)).size]],
    };
  },
  vaccination: ({ store, inRange, mine, name }) => {
    const rows = mine(store.all('vaccinations')).filter((v) => inRange(v.givenDate || v.dueDate));
    return {
      columns: [col('tag', 'Cattle ID'), col('kind', 'Kind'), col('name', 'Vaccine or medicine'), col('dueDate', 'Due'), col('givenDate', 'Given'), col('status', 'Status'), col('vet', 'Given by'), col('batchNo', 'Batch')],
      rows: rows.map((v) => ({ ...v, tag: name('animals', v.animalId), vet: name('vets', v.vetId) })),
      summary: [['Given', rows.filter((v) => v.status === 'Given').length], ['Still due', rows.filter((v) => v.status === 'Due').length]],
    };
  },
  medical: ({ medical, name }) => ({
    columns: [col('date', 'Date'), col('tag', 'Cattle ID'), col('diagnosis', 'Diagnosis'), col('treatment', 'Treatment'), col('medicine', 'Medicine'), col('vet', 'Doctor'), col('outcome', 'Outcome'), col('nextCheckup', 'Next checkup')],
    rows: medical.map((m) => ({ ...m, tag: name('animals', m.animalId), vet: name('vets', m.vetId) })),
  }),
  vetExpense: ({ medical, store, inRange, mine, name }) => {
    const rows = [
      ...medical.filter((m) => m.cost).map((m) => ({ date: m.date, tag: name('animals', m.animalId), item: m.diagnosis, kind: 'Treatment', vet: name('vets', m.vetId), cost: m.cost })),
      ...mine(store.all('vaccinations')).filter((v) => v.cost && v.givenDate && inRange(v.givenDate)).map((v) => ({ date: v.givenDate, tag: name('animals', v.animalId), item: v.name, kind: v.kind, vet: name('vets', v.vetId), cost: v.cost })),
    ].sort((a, b) => b.date.localeCompare(a.date));
    return {
      columns: [col('date', 'Date'), col('tag', 'Cattle ID'), col('kind', 'Kind'), col('item', 'For'), col('vet', 'Doctor'), col('cost', 'Expense (₹)')],
      rows, summary: [['Total expense', `₹${round(sum(rows, (r) => r.cost), 2)}`]],
    };
  },
  feed: ({ store, inRange, farmId }) => {
    const feed = ['Hay and fodder', 'Concentrate feed', 'Mineral supplement'];
    const rows = store.all('inventory').filter((i) => feed.includes(i.category) && (!farmId || i.farmId === farmId)).map((i) => {
      const moves = store.all('stockMovements').filter((m) => m.itemId === i.id && inRange(m.date));
      const out = moves.filter((m) => m.direction === 'Stock out');
      return { item: i.name, category: i.category, unit: i.unit, used: round(sum(out, (m) => m.quantity), 2), received: round(sum(moves.filter((m) => m.direction === 'Stock in'), (m) => m.quantity), 2), stock: i.quantity || 0, cost: round(sum(out, (m) => m.quantity * (m.unitCost || 0)), 2) };
    });
    return {
      columns: [col('item', 'Feed'), col('category', 'Category'), col('received', 'Received'), col('used', 'Consumed'), col('stock', 'In stock'), col('unit', 'Unit'), col('cost', 'Consumption cost (₹)')],
      rows, summary: [['Feed cost', `₹${round(sum(rows, (r) => r.cost), 2)}`]],
    };
  },
  inventoryCost: ({ store, farmId, name }) => {
    const rows = store.all('inventory').filter((i) => !farmId || i.farmId === farmId).map((i) => ({ ...i, quantity: i.quantity || 0, supplier: name('suppliers', i.supplierId), value: round((i.quantity || 0) * (i.unitCost || 0), 2) }));
    return {
      columns: [col('name', 'Item'), col('category', 'Category'), col('quantity', 'In stock'), col('unit', 'Unit'), col('unitCost', 'Unit cost (₹)'), col('value', 'Value (₹)'), col('supplier', 'Supplier'), col('expiry', 'Expiry')],
      rows, summary: [['Stock value', `₹${round(sum(rows, (r) => r.value), 2)}`]],
    };
  },
  attendance: ({ rows, name }) => {
    const list = rows('attendance');
    return {
      columns: [col('date', 'Date'), col('employee', 'Employee'), col('status', 'Status'), col('checkIn', 'Check in'), col('checkOut', 'Check out')],
      rows: list.map((a) => ({ ...a, employee: name('employees', a.employeeId) })),
      summary: ['Present', 'Half day', 'Absent', 'Leave'].map((s) => [s, list.filter((a) => a.status === s).length]),
    };
  },
  performance: ({ store, rows, farmId }) => {
    const attendance = groupBy(rows('attendance'), (a) => a.employeeId);
    const work = groupBy(rows('workRecords'), (w) => w.employeeId);
    const tasks = groupBy(store.all('tasks').filter((t) => t.employeeId), (t) => t.employeeId);
    return {
      columns: [col('code', 'Employee ID'), col('name', 'Name'), col('role', 'Role'), col('days', 'Days recorded'), col('attendance', 'Attendance (%)'), col('hours', 'Hours logged'), col('tasks', 'Tasks assigned (all time)'), col('done', 'Tasks done (all time)')],
      rows: store.all('employees').filter((e) => e.status === 'Active' && (!farmId || e.farmId === farmId)).map((e) => {
        const a = attendance.get(e.id) || [], t = tasks.get(e.id) || [];
        const present = sum(a, (x) => ({ Present: 1, 'Half day': 0.5 })[x.status]);
        return { code: e.code, name: e.name, role: e.role, days: a.length, attendance: a.length ? Math.round((present / a.length) * 100) : undefined, hours: round(sum(work.get(e.id) || [], (w) => w.hours)), tasks: t.length, done: t.filter((x) => x.status === 'Done').length };
      }),
    };
  },
  farm: ({ store, rows, medical, inRange, alerts, farmId, animal }) => ({
    columns: [col('farm', 'Farm'), col('cattle', 'Active cattle'), col('healthy', 'Healthy (%)'), col('milk', 'Milk (L)'), col('revenue', 'Milk sales (₹)'), col('feed', 'Feed cost (₹)'), col('vet', 'Treatment cost (₹)'), col('balance', 'Sales less feed and treatment (₹)'), col('alerts', 'Alerts raised')],
    rows: store.all('farms').filter((fm) => !farmId || fm.id === farmId).map((fm) => {
      const own = store.all('animals').filter((a) => a.farmId === fm.id && a.status === 'Active');
      const revenue = sum(store.all('milkSales').filter((s) => s.farmId === fm.id && inRange(s.date)), (s) => s.amount);
      const items = new Set(store.all('inventory').filter((i) => i.farmId === fm.id && !['Medicine', 'Equipment'].includes(i.category)).map((i) => i.id));
      const feed = sum(store.all('stockMovements').filter((m) => items.has(m.itemId) && m.direction === 'Stock out' && inRange(m.date)), (m) => m.quantity * (m.unitCost || 0));
      const vet = sum(medical.filter((m) => animal(m.animalId)?.farmId === fm.id), (m) => m.cost);
      return {
        farm: fm.name, cattle: own.length, healthy: own.length ? Math.round((own.filter((a) => a.healthStatus === 'Healthy').length / own.length) * 100) : undefined,
        milk: round(sum(rows('milk').filter((m) => animal(m.animalId)?.farmId === fm.id), litres)), revenue: round(revenue, 2), feed: round(feed, 2), vet: round(vet, 2),
        balance: round(revenue - feed - vet, 2), alerts: alerts.filter((a) => a.farmId === fm.id).length,
      };
    }),
  }),
};

function max(rows, key) {
  const v = rows.map((r) => r[key]).filter((x) => x !== undefined);
  return v.length ? Math.max(...v) : undefined;
}

const alertTable = (alerts, time, name) => ({
  columns: [col('raised', 'Raised'), col('tag', 'Cattle ID'), col('type', 'Alert'), col('priority', 'Priority'), col('value', 'Reading'), col('unit', 'Unit'), col('lat', 'Latitude'), col('lng', 'Longitude'), col('status', 'Status'), col('resolvedBy', 'Resolved by')],
  rows: alerts.map((a) => ({ ...a, raised: time(a.createdAt), tag: name('animals', a.animalId) })),
  summary: [['Alerts', alerts.length], ['Not resolved', alerts.filter((a) => a.status !== 'Resolved').length]],
});

export async function report(ctx, type, { from, to, farmId }) {
  if (!Object.hasOwn(REPORT, type)) throw new HttpError(404, 'Unknown report.');
  await flushStats(ctx);
  const { store } = ctx;
  const { timezone } = ctx.settings();
  const inRange = (d) => d && d >= from && d <= to;
  const mine = (rows) => (farmId ? rows.filter((r) => farmOf(ctx, r) === farmId) : rows);
  const newest = (a, b) => String(b.date).localeCompare(String(a.date));
  const inFarm = (r) => !farmId || (r.employeeId ? store.get('employees', r.employeeId)?.farmId === farmId : farmOf(ctx, r) === farmId);
  const out = REPORT[type]({
    store, farmId, inRange, mine,
    animals: mine(store.all('animals')).sort((a, b) => a.tag.localeCompare(b.tag, undefined, { numeric: true })),
    rows: (c) => store.all(c).filter((r) => inRange(r.date) && inFarm(r)).sort(newest),
    stats: mine(store.all('dailyStats')).filter((d) => inRange(d.date)).sort(newest),
    medical: mine(store.all('medicalRecords')).filter((m) => inRange(m.date)).sort(newest),
    alerts: mine(store.all('alerts')).map((a) => ({ ...a, day: localDate(a.createdAt, timezone) })).filter((a) => inRange(a.day)).sort((a, b) => b.createdAt - a.createdAt),
    animal: (id) => store.get('animals', id),
    name: (c, id) => (id && SCHEMA[c] ? titleOf(c, store.get(c, id)) : ''),
    time: (ts) => new Date(ts).toLocaleString('en-IN', { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' }),
  });
  const keys = out.columns.map((c) => c.key);
  return { ...out, rows: out.rows.map((r) => Object.fromEntries(keys.map((k) => [k, r[k]]))) };
}
