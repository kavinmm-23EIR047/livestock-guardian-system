import { MemoryStore } from './stores/memory.js';
import { FirebaseStore } from './stores/firebase.js';
import { DEFAULT_SETTINGS } from '../shared/schema.js';
import { Tenant } from './models.js';
import { HttpError, decrypt } from './util.js';
import { seedDemo, startSimulator } from './demo.js';
import { flushStats } from './telemetry.js';

const MAX_DEMOS = 40;
const DEMO_IDLE_MS = 2 * 3600e3;
const contexts = new Map(); // tenantId -> Promise<ctx>
let io = null;
export const setIo = (server) => { io = server; };

/** Everything the server holds for one customer. Nothing here is ever shared between tenants. */
function createContext(tenant, store) {
  const tenantId = String(tenant._id);
  const ctx = {
    tenantId,
    tenantName: tenant.name,
    store,
    demo: store.kind === 'demo',
    streaks: new Map(),
    raising: new Set(),
    stats: new Map(),
    lastUsed: Date.now(),
    settings() {
      const s = store.get('settings', 'main') || {};
      return {
        ...DEFAULT_SETTINGS, timezone: tenant.timezone || DEFAULT_SETTINGS.timezone, ...s,
        thresholds: { ...DEFAULT_SETTINGS.thresholds, ...s.thresholds },
        notify: { ...DEFAULT_SETTINGS.notify, ...s.notify },
      };
    },
    emit(event, payload) { io?.to(`tenant:${tenantId}`).emit(event, payload); },
    // Serialises read-modify-write sequences (stock levels, uniqueness checks) within one tenant.
    queue: Promise.resolve(),
    exclusive(fn) {
      const run = ctx.queue.then(fn);
      ctx.queue = run.catch(() => {});
      return run;
    },
  };
  const pending = new Set();
  let timer = null;
  store.onChange = (col) => {
    pending.add(col);
    if (col === 'alerts') ctx.alertIndex = null;
    timer ??= setTimeout(() => { ctx.emit('change', [...pending]); pending.clear(); timer = null; }, 400);
  };
  return ctx;
}

async function open(tenant) {
  if (tenant.mode === 'demo') {
    if (contexts.size > MAX_DEMOS) await evictIdleDemos(0.25);
    const ctx = createContext(tenant, new MemoryStore());
    await seedDemo(ctx);
    ctx.stop = startSimulator(ctx);
    return ctx;
  }
  const { projectId, databaseURL, credential } = tenant.firebase;
  const account = JSON.parse(decrypt(credential, tenant._id));
  return createContext(tenant, await FirebaseStore.open({ name: `t-${tenant._id}`, databaseURL, projectId, ...account }));
}

export async function getContext(tenant) {
  if (tenant.mode === 'none') throw new HttpError(409, 'Connect your Firebase project first.', { code: 'CLOUD_REQUIRED' });
  const id = String(tenant._id);
  let p = contexts.get(id);
  if (!p) {
    p = open(tenant);
    contexts.set(id, p);
    p.catch(() => { if (contexts.get(id) === p) contexts.delete(id); });
  }
  try {
    const ctx = await p;
    ctx.lastUsed = Date.now();
    return ctx;
  } catch (e) {
    console.error(`[tenant ${id}] could not open store: ${e.message}`);
    throw new HttpError(503, 'Your Firebase project cannot be reached right now. Check the connection in Settings.', { code: 'CLOUD_UNREACHABLE' });
  }
}

/** Adopt an already opened and verified store (used when a customer connects their Firebase). */
export async function replaceContext(tenant, store) {
  await closeContext(tenant._id);
  const ctx = createContext(tenant, store);
  contexts.set(String(tenant._id), Promise.resolve(ctx));
  return ctx;
}

export async function closeContext(tenantId) {
  const id = String(tenantId);
  const p = contexts.get(id);
  contexts.delete(id);
  const ctx = await p?.catch(() => null);
  if (!ctx) return;
  ctx.stop?.();
  await flushStats(ctx).catch(() => {});
  await ctx.store.close();
}

export async function evictIdleDemos(factor = 1) {
  for (const p of [...contexts.values()]) {
    const ctx = await p.catch(() => null);
    if (ctx?.demo && Date.now() - ctx.lastUsed > DEMO_IDLE_MS * factor) await closeContext(ctx.tenantId);
  }
}

export async function openContexts() {
  const all = await Promise.all([...contexts.values()].map((p) => p.catch(() => null)));
  return all.filter(Boolean);
}

/** Cloud tenants stay connected so offline and missing-cattle checks run even when nobody is logged in. */
export async function warmUp() {
  const tenants = await Tenant.find({ mode: 'cloud', suspended: false });
  for (const t of tenants) await getContext(t).catch(() => {});
}
