import { initializeApp, cert, deleteApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { MemoryStore, COLLECTIONS, clean } from './memory.js';
import { HttpError, addDays, withTimeout } from '../util.js';
import { config } from '../config.js';

export const ROOT_PATH = 'livestockGuardian';
const SLOW = 'Your Firebase database did not respond in time. Check that the project is active and try again.';

/** Accepts only Realtime Database hosts, so a tenant cannot point the server at an arbitrary address. */
export function parseDatabaseURL(input) {
  let url;
  try { url = new URL(String(input).trim()); } catch { throw new HttpError(400, 'Enter the full Database URL, starting with https://'); }
  if (url.protocol !== 'https:' || url.port || url.username || !/^[a-z0-9-]+(\.[a-z0-9-]+)?\.(firebaseio\.com|firebasedatabase\.app)$/.test(url.hostname)) {
    throw new HttpError(400, 'That is not a Realtime Database URL. It looks like https://your-project-default-rtdb.firebaseio.com');
  }
  return `https://${url.hostname}`;
}

/** Only the three fields needed are taken; token endpoints inside an uploaded file are ignored. */
export function parseServiceAccount(input) {
  let sa = input;
  if (typeof sa === 'string') {
    try { sa = JSON.parse(sa); } catch { throw new HttpError(400, 'The service account file is not valid JSON.'); }
  }
  const { project_id: projectId, client_email: clientEmail, private_key: privateKey } = sa || {};
  if (sa?.type !== 'service_account' || ![projectId, clientEmail, privateKey].every((v) => typeof v === 'string' && v)) {
    throw new HttpError(400, 'This is not a Firebase service account key. In Firebase open Project settings, Service accounts, then Generate new private key.');
  }
  return { projectId, clientEmail, privateKey };
}

/** Firebase rule files may contain comments and a comma after the last entry. JSON.parse accepts neither. */
export function parseRules(text) {
  const outsideStrings = (input, pattern) => input.replace(new RegExp(`"(?:\\\\.|[^"\\\\])*"|${pattern}`, 'g'), (m) => (m[0] === '"' ? m : ''));
  return JSON.parse(outsideStrings(outsideStrings(text, '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/'), ',(?=\\s*[}\\]])'));
}

/** One request per likely mistake, so the customer gets a specific reason instead of a timeout. */
export async function verifyAccess({ databaseURL, ...account }) {
  let credential;
  try { credential = cert(account); } catch { throw new HttpError(400, 'The private key inside the service account file is damaged. Generate a new key.'); }
  if (config.emulator) return;
  let accessToken;
  try {
    ({ access_token: accessToken } = await withTimeout(credential.getAccessToken(), 15000, SLOW));
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, 'Google rejected this service account key. It may have been deleted or disabled. Generate a new key.');
  }
  let res;
  try {
    res = await fetch(`${databaseURL}/${ROOT_PATH}/_meta.json`, {
      headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error', signal: AbortSignal.timeout(15000),
    });
  } catch { throw new HttpError(400, 'Could not reach that Database URL. Copy it again from Realtime Database in the Firebase console.'); }
  if (res.status === 404) throw new HttpError(400, 'No Realtime Database exists at that URL. Create one in the Firebase console, then copy its URL.');
  if (res.status === 401 || res.status === 403) throw new HttpError(400, 'This service account has no access to that database. The Firebase ID, key and Database URL must come from the same project.');
  if (!res.ok) throw new HttpError(400, `Firebase answered with an error (${res.status}). Try again shortly.`);
}

/** A customer's own Realtime Database, mirrored in memory so lists, search and live screens stay fast. */
export class FirebaseStore extends MemoryStore {
  static async open({ name, databaseURL, ...account }) {
    const store = new FirebaseStore();
    store.kind = 'cloud';
    store.app = initializeApp({ credential: cert(account), databaseURL }, `${name}-${Date.now()}`);
    store.db = getDatabase(store.app);
    store.root = store.db.ref(ROOT_PATH);
    store.listeners = [];
    try {
      await withTimeout(Promise.all(Object.entries(COLLECTIONS).map(([c, s]) => store.#mirror(c, s))), 25000, SLOW);
    } catch (e) {
      await store.close();
      throw e;
    }
    store.ready = true;
    return store;
  }

  async #mirror(col, { windowDays }) {
    let q = this.root.child(col);
    if (windowDays) q = q.orderByKey().startAt(addDays(new Date().toISOString().slice(0, 10), -windowDays).replaceAll('-', ''));
    this.listeners.push(q);
    const upsert = (snap) => {
      const v = snap.val();
      if (!v || typeof v !== 'object') return; // ignore stray values typed into the Firebase console
      this.data[col].set(snap.key, { ...v, id: snap.key });
      if (this.ready) this.onChange(col);
    };
    const fail = (e) => console.error(`[firebase] listener on ${col} stopped: ${e.message}`);
    q.on('child_added', upsert, fail);
    q.on('child_changed', upsert, fail);
    q.on('child_removed', (snap) => { this.data[col].delete(snap.key); if (this.ready) this.onChange(col); }, fail);
    await q.once('value');
  }

  // Local listeners fire as soon as update() is called, so the mirror is current before the await returns.
  async multi(ops) {
    const updates = {};
    for (const [col, id, value] of ops) updates[`${col}/${id}`] = value === null ? null : clean({ ...value, id });
    await this.#write(this.root.update(updates));
  }
  #write(p) { return withTimeout(p, 15000, SLOW); }

  async addReading(animalId, r) { await this.#write(this.root.child(`readings/${animalId}/${r.ts}`).set(clean(r))); }
  async readings(animalId, { from = 1e12, to = Date.now(), limit = 5000 } = {}) {
    const snap = await this.#write(this.root.child(`readings/${animalId}`).orderByKey()
      .startAt(String(Math.max(from, 1e12))).endAt(String(to)).limitToLast(limit).once('value'));
    const out = [];
    snap.forEach((c) => { out.push(c.val()); });
    return out;
  }
  async removeReadings(animalId) {
    await this.#write(this.root.update({ [`readings/${animalId}`]: null, [`photos/${animalId}`]: null }));
  }
  async pruneReadings(before) {
    for (const animalId of this.data.animals.keys()) {
      const ref = this.root.child(`readings/${animalId}`);
      const snap = await this.#write(ref.orderByKey().endAt(String(before)).limitToFirst(5000).once('value'));
      if (snap.exists()) await this.#write(ref.update(Object.fromEntries(Object.keys(snap.val()).map((k) => [k, null]))));
    }
  }

  async getPhoto(id) { return (await this.#write(this.root.child(`photos/${id}`).once('value'))).val(); }
  async setPhoto(id, dataUrl) { await this.#write(this.root.child(`photos/${id}`).set(dataUrl || null)); }

  // The Admin SDK's rules calls ignore the emulator, so the documented REST endpoint is used directly.
  async #rules(method, body) {
    const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
    const { databaseURL, credential } = this.app.options;
    const base = host ? `http://${host}/.settings/rules.json?ns=${new URL(databaseURL).hostname.split('.')[0]}` : `${databaseURL}/.settings/rules.json`;
    const bearer = host ? 'owner' : (await this.#write(credential.getAccessToken())).access_token;
    const res = await fetch(base, { method, body, redirect: 'error', headers: { Authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new HttpError(502, 'Firebase did not allow access to the database rules. Check the service account permissions.');
    return res.text();
  }
  async rulesOpen() {
    const { rules } = parseRules(await this.#rules('GET'));
    const open = (r) => r && typeof r === 'object' && (isOpen(r['.read']) || isOpen(r['.write']));
    return Boolean(open(rules) || open(rules?.[ROOT_PATH]));
  }
  async lockRules() {
    await this.#rules('PUT', JSON.stringify({ rules: { '.read': false, '.write': false } }));
  }

  async close() {
    this.ready = false;
    for (const q of this.listeners) q.off();
    await deleteApp(this.app).catch(() => {});
  }
}

// "true", or Firebase's time-limited test mode rule ("now < 1770000000000").
const isOpen = (v) => v === true || (typeof v === 'string' && (v.trim() === 'true' || /^\s*now\s*</.test(v)));
