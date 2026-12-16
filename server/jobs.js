import { openContexts, evictIdleDemos, warmUp } from './tenancy.js';
import { checkSilence, checkSchedules } from './alerts.js';
import { flushStats } from './telemetry.js';
import { purgeExpired } from './models.js';
import { COLLECTIONS } from './stores/memory.js';
import { addDays } from './util.js';

async function each(name, fn) {
  for (const ctx of await openContexts()) {
    await fn(ctx).catch((e) => console.error(`[job ${name}] tenant ${ctx.tenantId}: ${e.message}`));
  }
}

/** Drop records that slid out of the live window from memory; they stay in the customer's Firebase. */
async function trimWindows(ctx) {
  for (const [col, { windowDays }] of Object.entries(COLLECTIONS)) {
    if (!windowDays) continue;
    const cutoff = addDays(new Date().toISOString().slice(0, 10), -windowDays).replaceAll('-', '');
    for (const id of ctx.store.data[col].keys()) if (id < cutoff) ctx.store.data[col].delete(id);
  }
}

function every(ms, fn) {
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await fn(); } catch (e) { console.error('[job]', e.message); } finally { busy = false; }
  }, ms).unref();
}

export function startJobs() {
  every(60e3, async () => {
    await each('stats', flushStats);
    await each('silence', checkSilence);
  });
  every(10 * 60e3, async () => {
    await warmUp(); // reconnects any cloud that was unreachable earlier
    await each('schedules', checkSchedules);
    await evictIdleDemos();
  });
  every(12 * 3600e3, async () => {
    await purgeExpired().catch((e) => console.error('[job purge]', e.message));
    await each('trim', trimWindows);
    await each('retention', (ctx) => ctx.store.pruneReadings(Date.now() - ctx.settings().retentionDays * 864e5));
  });
  setTimeout(() => each('schedules', checkSchedules), 15e3).unref();
}
