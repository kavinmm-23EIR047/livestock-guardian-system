import express from 'express';
import { SCHEMA } from '../shared/schema.js';
import { can } from '../shared/roles.js';
import { DeviceKey } from './models.js';
import { HttpError, newId, timeId, localDate, addDays, isEmail, str } from './util.js';
import { audit } from './auth.js';
import { checkStock, clear } from './alerts.js';

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
const today = (ctx) => localDate(Date.now(), ctx.settings().timezone);
export const titleOf = (col, row) => (row ? String(row[SCHEMA[col].title] ?? row.id) : '');

// ---------- validation ----------

function coerce(ctx, field, raw) {
  const { label, type } = field;
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (type === 'polygon') {
    const pts = Array.isArray(raw) ? raw.map((p) => ({ lat: Number(p?.lat), lng: Number(p?.lng) })) : [];
    if (pts.length < 3 || pts.length > 200 || pts.some((p) => !(Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180))) throw new HttpError(400, 'Draw at least three points on the map.');
    return pts;
  }
  if (type === 'bool') return raw === true || raw === 'true';
  if (typeof raw !== 'string' && typeof raw !== 'number') throw new HttpError(400, `${label} is not valid.`);
  const s = str(raw, type === 'textarea' ? 2000 : 200);
  if (!s) return undefined;
  if (type === 'number') {
    const n = Number(s);
    if (!Number.isFinite(n)) throw new HttpError(400, `${label} must be a number.`);
    if (field.min !== undefined && n < field.min) throw new HttpError(400, `${label} must be ${field.min} or more.`);
    if (field.max !== undefined && n > field.max) throw new HttpError(400, `${label} must be ${field.max} or less.`);
    return n;
  }
  if (type === 'date') {
    if (!isDate(s)) throw new HttpError(400, `${label} must be a date like 2026-01-31.`);
    if (field.past && s > today(ctx)) throw new HttpError(400, `${label} cannot be in the future.`);
  }
  if (type === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) throw new HttpError(400, `${label} must be a time like 06:30.`);
  if (type === 'email' && !isEmail(s)) throw new HttpError(400, `${label} is not a valid email address.`);
  if (type === 'tel' && !/^[+\d][\d\s-]{5,18}$/.test(s)) throw new HttpError(400, `${label} is not a valid phone number.`);
  if (type === 'select' && !field.options.includes(s)) throw new HttpError(400, `${label} must be one of: ${field.options.join(', ')}.`);
  if (type === 'ref' && !ctx.store.get(field.ref, s)) throw new HttpError(400, `${label} was not found. It may have been deleted.`);
  if (field.pattern && !new RegExp(field.pattern).test(s)) throw new HttpError(400, `${label}: ${field.hint || 'invalid format'}.`);
  return s;
}

function validate(ctx, col, input, existing = null, extraRows = []) {
  const row = { ...existing };
  for (const field of SCHEMA[col].fields) {
    const { name } = field;
    if (field.readOnly || (existing && field.createOnly)) continue;
    if (existing && !(name in input)) continue;
    let v = coerce(ctx, field, input[name]);
    if (v === undefined && !existing && field.default !== undefined) v = field.default;
    if (v === undefined && field.required) throw new HttpError(400, `${field.label} is required.`);
    if (v === undefined) delete row[name];
    else row[name] = v;
    if (field.unique && v !== undefined) {
      const same = (o) => o.id !== existing?.id && String(o[name] ?? '').toLowerCase() === String(v).toLowerCase();
      if (ctx.store.all(col).some(same) || extraRows.some(same)) {
        throw new HttpError(409, field.type === 'ref' ? `${titleOf(field.ref, ctx.store.get(field.ref, v))} already has a ${SCHEMA[col].singular}.` : `${field.label} ${v} is already in use.`);
      }
    }
  }
  rules[col]?.(ctx, row, existing);
  const { windowDays } = SCHEMA[col];
  if (windowDays && row.date && row.date < addDays(today(ctx), -windowDays + 2)) throw new HttpError(400, `Date must be within the last ${windowDays} days.`);
  return row;
}

const samePair = (ctx, col, row, key) => ctx.store.all(col).some((o) => o.id !== row.id && o.date === row.date && o[key] === row[key]);

const rules = {
  animals(ctx, a) {
    if (a.shedId && ctx.store.get('sheds', a.shedId)?.farmId !== a.farmId) throw new HttpError(400, 'That shed belongs to a different farm.');
    if (a.gender === 'Male' && a.lactation && a.lactation !== 'Not applicable') throw new HttpError(400, 'Lactation status applies to female animals only.');
  },
  milk(ctx, m) {
    if (m.morning === undefined && m.evening === undefined) throw new HttpError(400, 'Enter the morning or evening quantity.');
    if (samePair(ctx, 'milk', m, 'animalId')) throw new HttpError(409, 'A milk record for this animal and date already exists. Edit that one instead.');
  },
  attendance(ctx, a) {
    if (samePair(ctx, 'attendance', a, 'employeeId')) throw new HttpError(409, 'Attendance for this employee and date already exists. Edit that one instead.');
  },
  milkSales(ctx, s) { s.amount = Number((s.litres * s.rate).toFixed(2)); },
  vaccinations(ctx, v) {
    if (v.status === 'Given') v.givenDate ||= today(ctx);
    else if (v.givenDate) throw new HttpError(400, 'Set the status to Given when entering a given date.');
  },
};

// ---------- side effects: extra writes saved atomically with the record ----------

const effects = {
  vaccinations(ctx, row, existing) {
    if (row.status !== 'Given' || existing?.status === 'Given' || !row.repeatDays) return [];
    const dueDate = addDays(row.givenDate, row.repeatDays);
    const already = ctx.store.all('vaccinations').some((v) => v.status === 'Due' && v.animalId === row.animalId && v.name === row.name && v.id !== row.id);
    if (already) return [];
    const { animalId, kind, name, repeatDays } = row;
    return [['vaccinations', newId(), { animalId, kind, name, repeatDays, dueDate, status: 'Due', createdAt: Date.now() }]];
  },
  stockMovements(ctx, row) { return stockOps(ctx, row, 1); },
};

function stockOps(ctx, m, sign) {
  const item = ctx.store.get('inventory', m.itemId);
  if (!item) return [];
  const quantity = Number(((item.quantity || 0) + sign * (m.direction === 'Stock in' ? m.quantity : -m.quantity)).toFixed(3));
  if (quantity < 0) throw new HttpError(400, `Only ${item.quantity || 0} ${item.unit} of ${item.name} in stock.`);
  const cost = sign > 0 && m.direction === 'Stock in' && m.unitCost !== undefined ? { unitCost: m.unitCost } : {};
  if (m.unitCost === undefined && item.unitCost !== undefined) m.unitCost = item.unitCost;
  return [['inventory', item.id, { ...item, ...cost, quantity }]];
}

// ---------- computed values added to every row sent to the browser ----------

export function liveOf(ctx, sensor) {
  const { offlineMinutes } = ctx.settings().thresholds;
  return {
    id: sensor.id, nodeId: sensor.nodeId, lastSeenAt: sensor.lastSeenAt || null, last: sensor.last || null, fix: sensor.fix || null,
    zone: sensor.zone || null, outside: Boolean(sensor.outsideSince), faults: sensor.faults || null,
    online: Boolean(sensor.lastSeenAt && Date.now() - sensor.lastSeenAt < offlineMinutes * 60e3),
  };
}

export function sensorsByAnimal(ctx) {
  return new Map(ctx.store.all('sensors').filter((s) => s.animalId).map((s) => [s.animalId, s]));
}

function decorate(ctx, col, rows) {
  if (col === 'animals') {
    const sensors = sensorsByAnimal(ctx);
    return rows.map((a) => ({ ...a, sensor: sensors.has(a.id) ? liveOf(ctx, sensors.get(a.id)) : null }));
  }
  if (col === 'sensors') return rows.map((s) => ({ ...s, ...liveOf(ctx, s) }));
  if (col === 'gateways') return rows.map((g) => ({ ...g, online: liveOf(ctx, g).online }));
  if (col === 'inventory') return rows.map((i) => ({ ...i, low: Boolean(i.reorderLevel && (i.quantity || 0) <= i.reorderLevel) }));
  if (col === 'milk') return rows.map((m) => ({ ...m, total: Number(((m.morning || 0) + (m.evening || 0)).toFixed(1)) }));
  return rows;
}

/** A record's farm, directly or through its animal. */
export const farmOf = (ctx, row) => row.farmId || (row.animalId && ctx.store.get('animals', row.animalId)?.farmId);

function query(ctx, col, q) {
  const { fields } = SCHEMA[col];
  let rows = ctx.store.all(col);
  for (const field of fields) {
    const want = str(q[`f_${field.name}`], 100);
    if (want) rows = rows.filter((r) => String(r[field.name] ?? '').toLowerCase() === want.toLowerCase());
  }
  if (q.farm) rows = rows.filter((r) => farmOf(ctx, r) === q.farm);
  if (q.animal) rows = rows.filter((r) => r.animalId === q.animal);
  if (isDate(str(q.from))) rows = rows.filter((r) => r.date >= q.from);
  if (isDate(str(q.to))) rows = rows.filter((r) => r.date <= q.to);

  const textOf = (r, f) => {
    if (f.type !== 'ref') return r[f.name];
    const target = ctx.store.get(f.ref, r[f.name]);
    const { title, subtitle } = SCHEMA[f.ref];
    return target && [target[title], target[subtitle]].filter(Boolean).join(' ');
  };
  const term = str(q.q, 80).toLowerCase();
  if (term) {
    const searchable = fields.filter((f) => !['number', 'polygon', 'datetime', 'bool'].includes(f.type));
    rows = rows.filter((r) => searchable.some((f) => String(textOf(r, f) ?? '').toLowerCase().includes(term)));
  }
  const natural = fields.some((f) => f.name === 'date') ? 'date' : col === 'alerts' ? 'createdAt' : SCHEMA[col].title;
  const sort = fields.find((f) => f.name === q.sort) || fields.find((f) => f.name === natural);
  const dir = q.dir === 'desc' || (!q.sort && ['date', 'createdAt'].includes(natural)) ? -1 : 1;
  const keyed = rows.map((r) => [textOf(r, sort), r]);
  keyed.sort(([a], [b]) => {
    if (a === undefined || b === undefined) return (a === undefined) - (b === undefined);
    return dir * (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true }));
  });
  return keyed.map(([, r]) => r);
}

// ---------- routes ----------

export const crudRouter = express.Router();

crudRouter.param('col', (req, res, next, col) => {
  if (!Object.hasOwn(SCHEMA, col)) throw new HttpError(404, 'Unknown collection.');
  const level = { GET: 'r', POST: 'w', PUT: 'w', DELETE: 'd' }[req.method];
  if (!can(req.user.role, SCHEMA[col].module, level)) throw new HttpError(403, 'Your role does not allow this.');
  if (req.method !== 'GET' && SCHEMA[col].system) throw new HttpError(405, 'These records are managed by the system.');
  next();
});

function find(req) {
  const row = req.ctx.store.get(req.params.col, req.params.id);
  if (!row) throw new HttpError(404, `This ${SCHEMA[req.params.col].singular} no longer exists.`);
  return row;
}

crudRouter.get('/:col', (req, res) => {
  const rows = query(req.ctx, req.params.col, req.query);
  const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 10000);
  const page = Math.max(Number(req.query.page) || 1, 1);
  res.json({ total: rows.length, rows: decorate(req.ctx, req.params.col, rows.slice((page - 1) * limit, page * limit)) });
});

crudRouter.get('/:col/:id', (req, res) => res.json(decorate(req.ctx, req.params.col, [find(req)])[0]));

const idFor = (col, row) => (SCHEMA[col].windowDays ? timeId(row.date) : newId());

crudRouter.post('/:col', async (req, res) => {
  const { ctx, params: { col } } = req;
  const saved = await ctx.exclusive(async () => {
    const row = validate(ctx, col, req.body);
    const id = idFor(col, row);
    const extra = effects[col]?.(ctx, row, null) || [];
    await ctx.store.multi([[col, id, { ...row, createdAt: Date.now() }], ...extra]);
    return ctx.store.get(col, id);
  });
  await after(ctx, col, saved);
  audit(req, `Added ${SCHEMA[col].singular}`, titleOf(col, saved));
  res.status(201).json(decorate(ctx, col, [saved])[0]);
});

crudRouter.put('/:col/:id', async (req, res) => {
  const { ctx, params: { col, id } } = req;
  if (SCHEMA[col].noEdit) throw new HttpError(405, 'Delete this entry and add a corrected one instead.');
  const saved = await ctx.exclusive(async () => {
    const existing = find(req);
    const row = validate(ctx, col, req.body, existing);
    const extra = effects[col]?.(ctx, row, existing) || [];
    await ctx.store.multi([[col, id, { ...row, updatedAt: Date.now() }], ...extra]);
    return ctx.store.get(col, id);
  });
  await after(ctx, col, saved);
  audit(req, `Updated ${SCHEMA[col].singular}`, titleOf(col, saved));
  res.json(decorate(ctx, col, [saved])[0]);
});

async function after(ctx, col, row) {
  if (col === 'stockMovements') await checkStock(ctx, ctx.store.get('inventory', row.itemId));
  if (col === 'inventory') await checkStock(ctx, row);
  if (col === 'vaccinations' && row.status !== 'Due') await clear(ctx, 'Vaccination due', row.id, true);
  if (col === 'medicalRecords' && row.outcome === 'Recovered') await clear(ctx, 'Medical follow-up', row.id, true);
}

/** What else must change when this record goes: restrict refuses, clear empties the link, cascade deletes too. */
function deletionOps(ctx, col, id) {
  const ops = [[col, id, null]];
  for (const [other, schema] of Object.entries(SCHEMA)) {
    for (const field of schema.fields.filter((f) => f.type === 'ref' && f.ref === col)) {
      const used = ctx.store.all(other).filter((r) => r[field.name] === id);
      if (!used.length) continue;
      const mode = field.onDelete || 'restrict';
      if (mode === 'restrict') throw new HttpError(409, `Cannot delete: still used in ${schema.label} (${used.length}). Move or delete those first.`);
      for (const r of used) ops.push([other, r.id, mode === 'clear' ? { ...r, [field.name]: null } : null]);
    }
  }
  return ops;
}

crudRouter.delete('/:col/:id', async (req, res) => {
  const { ctx, params: { col, id } } = req;
  const row = await ctx.exclusive(async () => {
    const existing = find(req);
    const extra = col === 'stockMovements' ? stockOps(ctx, existing, -1) : [];
    await ctx.store.multi([...deletionOps(ctx, col, id), ...extra]);
    return existing;
  });
  if (col === 'animals') await ctx.store.removeReadings(id);
  if (col === 'gateways') {
    await DeviceKey.deleteMany({ tenantId: req.tenant._id, gatewayId: id });
    await clear(ctx, 'Device offline', id, true);
  }
  if (col === 'sensors') for (const t of ['Device offline', 'Low battery', 'Sensor fault']) await clear(ctx, t, id, true);
  if (col === 'vaccinations') await clear(ctx, 'Vaccination due', id, true);
  if (col === 'medicalRecords') await clear(ctx, 'Medical follow-up', id, true);
  if (col === 'inventory') await clear(ctx, 'Low stock', id, true);
  audit(req, `Deleted ${SCHEMA[col].singular}`, titleOf(col, row));
  res.json({ ok: true });
});

/** Bulk import. Columns may use field names or labels; links may use names instead of ids. Good rows are saved, bad rows reported. */
export async function importRows(req, res) {
  const { ctx } = req;
  const rows = req.body.rows;
  if (!Array.isArray(rows) || !rows.length) throw new HttpError(400, 'The file has no rows.');
  if (rows.length > 2000) throw new HttpError(400, 'Import at most 2000 rows at a time.');
  const { fields } = SCHEMA.animals;
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const byHeader = new Map(fields.flatMap((f) => [[norm(f.name), f], [norm(f.label), f]]));

  const result = await ctx.exclusive(async () => {
    const good = [];
    const errors = [];
    rows.forEach((raw, i) => {
      try {
        const input = {};
        for (const [header, value] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
          const field = byHeader.get(norm(header));
          if (!field || value === null || value === '') continue;
          input[field.name] = value;
          if (field.type === 'select') input[field.name] = field.options.find((o) => o.toLowerCase() === String(value).trim().toLowerCase()) ?? value;
          if (field.type === 'ref') {
            const want = String(value).trim().toLowerCase();
            const hit = ctx.store.all(field.ref).find((r) => r.id === value || (String(r[SCHEMA[field.ref].title]).toLowerCase() === want && (field.name !== 'shedId' || !input.farmId || r.farmId === input.farmId)));
            if (!hit) throw new HttpError(400, `${field.label} "${str(value, 40)}" does not exist.`);
            input[field.name] = hit.id;
          }
        }
        good.push({ ...validate(ctx, 'animals', input, null, good), id: newId(), createdAt: Date.now() });
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
        errors.push({ row: i + 2, error: e.message }); // row 1 is the header
      }
    });
    if (good.length) await ctx.store.multi(good.map((r) => ['animals', r.id, r]));
    return { created: good.length, errors };
  });
  audit(req, 'Imported cattle', `${result.created} added, ${result.errors.length} rejected`);
  res.json(result);
}
