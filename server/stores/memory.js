import { SCHEMA, INTERNAL } from '../../shared/schema.js';

export const COLLECTIONS = { ...SCHEMA, ...INTERNAL };

/**
 * In-memory farm store. Used directly for the demo workspace and as the read mirror of FirebaseStore.
 * Writes: multi([[collection, id, value|null], ...]) is atomic; put/patch/remove are built on it.
 */
export class MemoryStore {
  constructor() {
    this.kind = 'demo';
    this.data = Object.fromEntries(Object.keys(COLLECTIONS).map((c) => [c, new Map()]));
    this.history = new Map();
    this.photos = new Map();
    this.onChange = () => {};
  }

  all(col) { return [...this.data[col].values()]; }
  get(col, id) { return this.data[col].get(id) || null; }
  count(col) { return this.data[col].size; }

  async multi(ops) {
    const changed = new Set();
    for (const [col, id, value] of ops) {
      if (value === null) this.data[col].delete(id);
      else this.data[col].set(id, clean({ ...value, id }));
      changed.add(col);
    }
    for (const c of changed) this.onChange(c);
  }

  put(col, id, value) { return this.multi([[col, id, value]]); }
  patch(col, id, partial) {
    const cur = this.get(col, id);
    return cur ? this.put(col, id, { ...cur, ...partial }) : Promise.resolve();
  }
  remove(col, id) { return this.multi([[col, id, null]]); }

  async addReading(animalId, reading) {
    const list = this.history.get(animalId) || [];
    const last = list.at(-1);
    if (last && last.ts >= reading.ts) {
      const i = list.findIndex((r) => r.ts >= reading.ts);
      list.splice(i, list[i].ts === reading.ts ? 1 : 0, reading);
    } else list.push(reading);
    if (list.length > 3000) list.splice(0, list.length - 3000);
    this.history.set(animalId, list);
  }
  async readings(animalId, { from = 0, to = Date.now(), limit = 5000 } = {}) {
    return (this.history.get(animalId) || []).filter((r) => r.ts >= from && r.ts <= to).slice(-limit);
  }
  async removeReadings(animalId) { this.history.delete(animalId); this.photos.delete(animalId); }
  async pruneReadings(before) {
    for (const [k, v] of this.history) this.history.set(k, v.filter((r) => r.ts >= before));
  }

  async getPhoto(id) { return this.photos.get(id) || null; }
  async setPhoto(id, dataUrl) { if (dataUrl) this.photos.set(id, dataUrl); else this.photos.delete(id); }
  async close() {}
}

/** Firebase rejects undefined and drops null, so both are removed everywhere. */
export function clean(v) {
  if (Array.isArray(v)) return v.map(clean);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== null && x !== '').map(([k, x]) => [k, clean(x)]));
  }
  return v;
}
