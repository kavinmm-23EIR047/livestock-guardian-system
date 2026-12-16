import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';
import { Tenant, User, Session, DeviceKey, AuditLog, query, isDuplicate } from './models.js';
import { HttpError, str, isEmail, isId, isTimezone, sha256, token, encrypt, withTimeout } from './util.js';
import { authRouter, requireAuth, requireCan, audit, hashPassword, createCustomer } from './auth.js';
import { getContext, replaceContext, closeContext } from './tenancy.js';
import { FirebaseStore, parseDatabaseURL, parseServiceAccount, verifyAccess, ROOT_PATH } from './stores/firebase.js';
import { crudRouter, importRows, titleOf } from './crud.js';
import { dashboard, history, live, milkSummary, report } from './insights.js';
import { ingestBatch } from './telemetry.js';
import { channels } from './notify.js';
import { SCHEMA, THRESHOLD_FIELDS, DEFAULT_SETTINGS, REPORT_MODULE } from '../shared/schema.js';
import { can, TENANT_ROLES, ROLES } from '../shared/roles.js';

/** Opens the caller's own farm store. The tenant always comes from the session, never from the request. */
async function withStore(req, res, next) {
  if (!req.tenant) throw new HttpError(403, 'This account is not linked to a farm.');
  req.ctx = await getContext(req.tenant);
  next();
}

export function createApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  app.use(helmet({
    strictTransportSecurity: config.secureCookies,
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }, // OpenStreetMap tiles need a referrer
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", ...(config.production ? [] : ["'unsafe-eval'"])],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        workerSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  }));

  const api = express.Router();
  app.use('/api', api);
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.get('/health', (req, res) => res.json({ ok: true }));

  // ---------- devices ----------
  const deviceLimiter = rateLimit({
    windowMs: 60e3, limit: 1200, // one key can serve many Wi-Fi collars
    standardHeaders: 'draft-8', legacyHeaders: false,
    keyGenerator: (req) => sha256(str(req.get('x-device-key'), 100) || `ip:${req.ip}`),
    validate: { keyGeneratorIpFallback: false },
    message: { error: 'Too many requests from this gateway.' },
  });
  api.post('/ingest', deviceLimiter, express.json({ limit: '256kb' }), async (req, res) => {
    const key = str(req.get('x-device-key'), 100);
    const device = key && await DeviceKey.findOne({ keyHash: sha256(key) });
    if (!device) throw new HttpError(401, 'Unknown device key.');
    const tenant = await Tenant.findOne({ id: device.tenantId });
    if (!tenant || tenant.suspended || tenant.mode !== 'cloud') throw new HttpError(403, 'This farm account is not active.');
    const ctx = await getContext(tenant);
    const gateway = ctx.store.get('gateways', device.gatewayId);
    if (!gateway) throw new HttpError(410, 'This gateway was removed.');
    const results = await ingestBatch(ctx, gateway, req.body);
    res.json({ ok: true, accepted: results.filter((r) => r.ok).length, rejected: results.filter((r) => !r.ok).length, results, serverTime: Date.now() });
  });

  // ---------- browser API ----------
  api.use(rateLimit({ windowMs: 60e3, limit: 1200, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests. Wait a minute.' } }));
  api.use(cookieParser());
  const bigJson = express.json({ limit: '4mb' });
  const smallJson = express.json({ limit: '200kb' });
  api.use((req, res, next) => (req.path === '/animals/import' || req.path.endsWith('/photo') ? bigJson : smallJson)(req, res, next));
  api.use((req, res, next) => {
    req.body ??= {};
    if (typeof req.body !== 'object' || Array.isArray(req.body)) throw new HttpError(400, 'Send a JSON object.');
    next();
  });

  api.use('/auth', authRouter);
  api.use(requireAuth);

  platformRoutes(api);
  cloudRoutes(api);
  userRoutes(api);

  api.get('/audit', requireCan('audit'), async (req, res) => {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const filter = { tenantId: req.tenant.id };
    const [total, rows] = await Promise.all([AuditLog.count(filter), AuditLog.find(filter, { order: 'at DESC', limit: 50, offset: (page - 1) * 50 })]);
    res.json({ total, rows: rows.map((r) => ({ id: r.id, at: r.at, userName: r.userName, action: r.action, detail: r.detail })) });
  });

  // Everything below works on the customer's own cloud (or the demo farm).
  api.use(withStore);
  farmRoutes(api);
  api.use('/c', crudRouter);

  api.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  api.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (res.headersSent) return res.end();
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That file or request is too large.' });
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'The request could not be read.' });
    console.error('[api]', req.method, req.path, err);
    return res.status(500).json({ error: 'Something went wrong on the server. Try again.' });
  });
  return app;
}

// ---------- platform operator: accounts only, never farm data ----------

function platformRoutes(api) {
  api.get('/platform/tenants', requireCan('platform'), async (req, res) => {
    res.json(await query(`
      SELECT t.id, t.name, t.mode, t.firebase->>'projectId' AS project_id, t.suspended, t.created_at,
        (SELECT json_build_object('name', u.name, 'email', u.email) FROM users u WHERE u.tenant_id = t.id AND u.role = 'owner' ORDER BY u.created_at, u.id LIMIT 1) AS owner,
        (SELECT count(*)::int FROM users u WHERE u.tenant_id = t.id) AS users,
        (SELECT max(u.last_login_at) FROM users u WHERE u.tenant_id = t.id) AS last_login_at,
        (SELECT count(*)::int FROM device_keys d WHERE d.tenant_id = t.id) AS gateways
      FROM tenants t ORDER BY t.created_at DESC`));
  });

  const login = (body) => {
    const name = str(body.name, 80), email = str(body.email).toLowerCase();
    if (!name) throw new HttpError(400, 'Enter a name.');
    if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
    return { name, email };
  };
  const findTenant = async (req) => {
    const tenant = isId(req.params.id) && await Tenant.findOne({ id: req.params.id });
    if (!tenant) throw new HttpError(404, 'Customer not found.');
    return tenant;
  };

  api.post('/platform/tenants', requireCan('platform', 'w'), async (req, res) => {
    const farmName = str(req.body.farmName, 80);
    if (!farmName) throw new HttpError(400, 'Enter the farm or company name.');
    const owner = login(req.body);
    const password = token(9);
    const { tenant, user } = await createCustomer({ farmName, ...owner, passwordHash: await hashPassword(password), mustChangePassword: true });
    audit(req, 'Added customer', `${tenant.name} (${user.email})`);
    res.status(201).json({ id: tenant.id, name: user.name, email: user.email, temporaryPassword: password });
  });

  api.patch('/platform/tenants/:id', requireCan('platform', 'w'), async (req, res) => {
    const tenant = await findTenant(req);
    const suspended = req.body.suspended === true;
    await Tenant.update({ id: tenant.id }, { suspended });
    if (suspended) await closeContext(tenant.id);
    audit(req, suspended ? 'Suspended customer' : 'Reactivated customer', tenant.name);
    res.json({ ok: true });
  });

  // The owner's login: correct the name or email, or issue a new temporary password.
  api.patch('/platform/tenants/:id/login', requireCan('platform', 'w'), async (req, res) => {
    const tenant = await findTenant(req);
    const [owner] = await User.find({ tenantId: tenant.id, role: 'owner' }, { order: 'created_at, id', limit: 1 });
    if (!owner) throw new HttpError(404, 'This customer has no owner login.');
    const reset = req.body.resetPassword === true;
    const temporaryPassword = reset ? token(9) : undefined;
    // Reset links that were already emailed stop working in both cases.
    const patch = {
      ...(reset ? { passwordHash: await hashPassword(temporaryPassword), mustChangePassword: true, active: true } : login(req.body)),
      resetHash: null, resetExpires: null,
    };
    let user;
    try { user = await User.update({ id: owner.id }, patch); } catch (e) {
      if (isDuplicate(e)) throw new HttpError(409, 'This email already has an account.');
      throw e;
    }
    if (reset || user.email !== owner.email) await Session.delete({ userId: user.id });
    audit(req, reset ? 'Reset customer password' : 'Changed customer login', `${tenant.name} (${user.email})`);
    res.json({ name: user.name, email: user.email, temporaryPassword });
  });
}

// ---------- each customer's own Firebase ----------

function cloudRoutes(api) {
  api.get('/cloud', requireCan('cloud'), async (req, res) => {
    const { tenant } = req;
    const out = {
      mode: tenant.mode, projectId: tenant.firebase?.projectId || null, databaseURL: tenant.firebase?.databaseURL || null,
      clientEmail: tenant.firebase?.clientEmail || null, connectedAt: tenant.firebase?.connectedAt || null, path: ROOT_PATH,
    };
    if (tenant.mode === 'cloud') {
      try {
        const ctx = await getContext(tenant);
        const started = Date.now();
        await withTimeout(ctx.store.root.child('_meta').once('value'), 15000, 'Firebase did not respond in time.');
        out.reachable = true;
        out.latencyMs = Date.now() - started;
        out.rulesOpen = await ctx.store.rulesOpen().catch(() => null);
        out.animals = ctx.store.count('animals');
      } catch { out.reachable = false; }
    }
    res.json(out);
  });

  api.post('/cloud/connect', requireCan('cloud', 'w'), async (req, res) => {
    const { tenant } = req;
    const typed = str(req.body.projectId, 100);
    if (!/^[a-z0-9-]{4,40}$/.test(typed)) throw new HttpError(400, 'Enter your Firebase ID. It is the Project ID in Firebase Project settings.');
    const account = parseServiceAccount(req.body.serviceAccount);
    if (account.projectId !== typed) throw new HttpError(400, `The key file belongs to the Firebase project "${account.projectId}", not "${typed}".`);
    const databaseURL = parseDatabaseURL(req.body.databaseURL);
    if ((await query("SELECT 1 FROM tenants WHERE firebase->>'projectId' = $1 AND id <> $2", [typed, tenant.id])).length) {
      throw new HttpError(409, 'This Firebase project is already connected to another customer account. Every customer needs a separate project.');
    }
    await verifyAccess({ ...account, databaseURL });
    const store = await FirebaseStore.open({ name: `t-${tenant.id}`, databaseURL, ...account });
    try {
      // Proves write access before anything is saved.
      await withTimeout(store.root.child('_meta').update({ app: 'Livestock Guardian System', farm: tenant.name, connectedAt: Date.now() }), 15000, 'Firebase did not accept a test write in time.');
      if (tenant.firebase?.projectId !== typed) await DeviceKey.delete({ tenantId: tenant.id });
      const { clientEmail, privateKey } = account;
      Object.assign(tenant, await Tenant.update({ id: tenant.id }, { mode: 'cloud', firebase: { projectId: typed, databaseURL, clientEmail, credential: encrypt(JSON.stringify({ clientEmail, privateKey }), tenant.id), connectedAt: new Date() } }));
    } catch (e) {
      await store.close();
      if (isDuplicate(e)) throw new HttpError(409, 'This Firebase project is already connected to another customer account.');
      throw e;
    }
    await replaceContext(tenant, store);
    audit(req, 'Connected Firebase', typed);
    res.json({ mode: 'cloud', projectId: typed, rulesOpen: await store.rulesOpen().catch(() => null) });
  });

  api.post('/cloud/lock-rules', requireCan('cloud', 'w'), async (req, res) => {
    if (req.tenant.mode !== 'cloud') throw new HttpError(409, 'Connect your Firebase project first.');
    const ctx = await getContext(req.tenant);
    await ctx.store.lockRules();
    audit(req, 'Locked database rules', req.tenant.firebase.projectId);
    res.json({ ok: true });
  });

  api.post('/cloud/demo', requireCan('cloud', 'w'), async (req, res) => {
    if (req.tenant.mode === 'cloud') throw new HttpError(409, 'Disconnect Firebase before opening the demo farm.');
    Object.assign(req.tenant, await Tenant.update({ id: req.tenant.id }, { mode: 'demo' }));
    await getContext(req.tenant);
    audit(req, 'Opened demo farm');
    res.json({ mode: 'demo' });
  });

  api.delete('/cloud', requireCan('cloud', 'd'), async (req, res) => {
    const { tenant } = req;
    const { projectId } = tenant.firebase || {};
    if (tenant.mode === 'cloud' && str(req.body.confirm) !== projectId) throw new HttpError(400, 'Type the Firebase ID to confirm.');
    await closeContext(tenant.id);
    await DeviceKey.delete({ tenantId: tenant.id });
    await Tenant.update({ id: tenant.id }, { mode: 'none', firebase: null });
    audit(req, projectId ? 'Disconnected Firebase' : 'Closed demo farm', projectId);
    res.json({ mode: 'none' });
  });
}

// ---------- team ----------

function userRoutes(api) {
  const view = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone || '', role: u.role, active: u.active, lastLoginAt: u.lastLoginAt || null });
  const findUser = async (req) => {
    const user = isId(req.params.id) && await User.findOne({ id: req.params.id, tenantId: req.tenant.id });
    if (!user) throw new HttpError(404, 'User not found.');
    return user;
  };
  const role = (v) => {
    if (!TENANT_ROLES.includes(v)) throw new HttpError(400, 'Choose a role.');
    return v;
  };

  api.get('/users', requireCan('users'), async (req, res) => {
    res.json((await User.find({ tenantId: req.tenant.id }, { order: 'created_at' })).map(view));
  });

  api.post('/users', requireCan('users', 'w'), async (req, res) => {
    const name = str(req.body.name, 80), email = str(req.body.email).toLowerCase();
    if (!name) throw new HttpError(400, 'Enter a name.');
    if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
    const password = token(9);
    try {
      const user = await User.create({ tenantId: req.tenant.id, name, email, phone: str(req.body.phone, 20), role: role(req.body.role), passwordHash: await hashPassword(password), mustChangePassword: true });
      audit(req, 'Added user', `${email} as ${ROLES[user.role]}`);
      res.status(201).json({ ...view(user), temporaryPassword: password });
    } catch (e) {
      if (isDuplicate(e)) throw new HttpError(409, 'This email already has an account.');
      throw e;
    }
  });

  api.patch('/users/:id', requireCan('users', 'w'), async (req, res) => {
    const user = await findUser(req);
    if (user.id === req.user.id) throw new HttpError(400, 'Another owner must change your own role or access.');
    if (req.body.role !== undefined) user.role = role(req.body.role);
    if (req.body.active !== undefined) user.active = req.body.active === true;
    let temporaryPassword;
    if (req.body.resetPassword === true) {
      temporaryPassword = token(9);
      Object.assign(user, { passwordHash: await hashPassword(temporaryPassword), mustChangePassword: true });
    }
    const { active, passwordHash, mustChangePassword } = user;
    await User.update({ id: user.id }, { role: user.role, active, passwordHash, mustChangePassword });
    if (!user.active || temporaryPassword) await Session.delete({ userId: user.id });
    audit(req, 'Updated user', `${user.email}: ${ROLES[user.role]}, ${user.active ? 'active' : 'deactivated'}`);
    res.json({ ...view(user), temporaryPassword });
  });

  api.delete('/users/:id', requireCan('users', 'd'), async (req, res) => {
    const user = await findUser(req);
    if (user.id === req.user.id) throw new HttpError(400, 'You cannot delete your own account.');
    await User.delete({ id: user.id }); // their sessions go with them
    audit(req, 'Deleted user', user.email);
    res.json({ ok: true });
  });
}

// ---------- farm data ----------

function farmRoutes(api) {
  const farm = (req) => str(req.query.farm, 40);
  const getAnimal = (req) => {
    const a = req.ctx.store.get('animals', req.params.id);
    if (!a) throw new HttpError(404, 'This animal no longer exists.');
    return a;
  };

  api.get('/dashboard', requireCan('dashboard'), async (req, res) => {
    const out = dashboard(req.ctx, farm(req));
    if (can(req.user.role, 'audit')) {
      out.activity = (await AuditLog.find({ tenantId: req.tenant.id }, { order: 'at DESC', limit: 7 })).map((r) => ({ id: r.id, at: r.at, userName: r.userName, action: r.action, detail: r.detail }));
    }
    res.json(out);
  });
  api.get('/live', requireCan('monitoring'), (req, res) => res.json(live(req.ctx, farm(req))));
  api.get('/milk/summary', requireCan('milk'), (req, res) => res.json(milkSummary(req.ctx, farm(req))));

  /** Names for dropdowns and table links. Labels only, so roles never receive records they cannot open. */
  api.get('/lookups', (req, res) => {
    const cols = ['farms', 'sheds', 'groups', 'animals', 'vets', 'employees', 'suppliers', 'inventory'];
    res.json(Object.fromEntries(cols.map((c) => [c, req.ctx.store.all(c).map((r) => ({
      id: r.id, label: titleOf(c, r), sub: r[SCHEMA[c].subtitle], farmId: r.farmId, off: ['Sold', 'Deceased', 'Left'].includes(r.status) || undefined,
    })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))])));
  });

  api.post('/animals/import', requireCan('cattle', 'w'), importRows);
  api.get('/animals/:id/history', requireCan('monitoring'), async (req, res) => {
    getAnimal(req);
    res.json(await history(req.ctx, req.params.id, Math.min(Math.max(Number(req.query.hours) || 24, 1), 24 * 90)));
  });
  api.get('/animals/:id/photo', requireCan('cattle'), async (req, res) => {
    const dataUrl = getAnimal(req).photoAt && await req.ctx.store.getPhoto(req.params.id);
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
    if (!m) throw new HttpError(404, 'No photo.');
    res.set('Cache-Control', 'private, max-age=86400').type(m[1]).send(Buffer.from(m[2], 'base64'));
  });
  api.put('/animals/:id/photo', requireCan('cattle', 'w'), async (req, res) => {
    const a = getAnimal(req);
    const { image } = req.body;
    if (image !== null && (typeof image !== 'string' || image.length > 400_000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image))) throw new HttpError(400, 'Choose a JPEG, PNG or WebP photo.');
    await req.ctx.store.setPhoto(a.id, image);
    await req.ctx.store.patch('animals', a.id, { photoAt: image ? Date.now() : null });
    audit(req, image ? 'Updated photo' : 'Removed photo', a.tag);
    res.json({ photoAt: image ? Date.now() : null });
  });
  api.post('/animals/:id/found', requireCan('alerts', 'w'), async (req, res) => {
    const a = getAnimal(req);
    const { store } = req.ctx;
    await store.patch('animals', a.id, { missing: null, missingSince: null });
    for (const al of store.all('alerts').filter((x) => x.animalId === a.id && x.type === 'Missing cattle' && x.status !== 'Resolved')) {
      await store.patch('alerts', al.id, { status: 'Resolved', resolvedAt: Date.now(), resolvedBy: req.user.name, resolution: 'Marked as found' });
    }
    audit(req, 'Marked as found', a.tag);
    res.json({ ok: true });
  });

  api.post('/gateways/:id/key', requireCan('devices', 'w'), async (req, res) => {
    if (req.ctx.demo) throw new HttpError(409, 'Real devices need your own cloud. Connect Firebase first.');
    const g = req.ctx.store.get('gateways', req.params.id);
    if (!g) throw new HttpError(404, 'This gateway no longer exists.');
    const key = `lgs_${token(24)}`;
    await DeviceKey.delete({ tenantId: req.tenant.id, gatewayId: g.id });
    await DeviceKey.create({ tenantId: req.tenant.id, gatewayId: g.id, keyHash: sha256(key), hint: key.slice(-4) });
    await req.ctx.store.patch('gateways', g.id, { keyHint: key.slice(-4) });
    audit(req, 'Created device key', g.name);
    res.status(201).json({ key }); // shown once, only the hash is kept
  });

  // Alerts are raised by the system; people acknowledge, assign and resolve them.
  api.get('/alerts/assignees', requireCan('alerts', 'w'), async (req, res) => {
    res.json((await User.find({ tenantId: req.tenant.id, active: true })).map((u) => ({ id: u.id, name: u.name, role: ROLES[u.role] })));
  });
  api.post('/alerts/:id/:action', requireCan('alerts', 'w'), async (req, res) => {
    const { store } = req.ctx;
    const alert = store.get('alerts', req.params.id);
    if (!alert) throw new HttpError(404, 'This alert no longer exists.');
    if (alert.status === 'Resolved') throw new HttpError(409, 'This alert is already resolved.');
    const now = Date.now();
    let patch;
    if (req.params.action === 'acknowledge') patch = { status: 'Acknowledged', acknowledgedBy: req.user.name, acknowledgedAt: now };
    else if (req.params.action === 'resolve') patch = { status: 'Resolved', resolvedBy: req.user.name, resolvedAt: now, resolution: str(req.body.note, 500) };
    else if (req.params.action === 'assign') {
      const user = isId(req.body.userId) && await User.findOne({ id: req.body.userId, tenantId: req.tenant.id, active: true });
      if (!user) throw new HttpError(400, 'Choose who should handle this alert.');
      patch = { assignedTo: user.name, assignedToId: user.id, ...(alert.status === 'Open' && { status: 'Acknowledged', acknowledgedBy: req.user.name, acknowledgedAt: now }) };
    } else throw new HttpError(404, 'Unknown action.');
    await store.patch('alerts', alert.id, patch);
    audit(req, `Alert: ${req.params.action}`, alert.message);
    res.json(store.get('alerts', alert.id));
  });

  api.get('/reports/:type', requireCan('reports'), async (req, res) => {
    const { type } = req.params;
    if (!can(req.user.role, (Object.hasOwn(REPORT_MODULE, type) && REPORT_MODULE[type]) || 'none')) throw new HttpError(403, 'Your role does not allow this report.');
    const date = /^\d{4}-\d{2}-\d{2}$/;
    const from = str(req.query.from), to = str(req.query.to);
    if (!date.test(from) || !date.test(to) || from > to) throw new HttpError(400, 'Choose a start date that is before the end date.');
    res.json(await report(req.ctx, type, { from, to, farmId: farm(req) }));
  });

  api.get('/settings', requireCan('settings'), (req, res) => res.json({ ...req.ctx.settings(), channels, demo: req.ctx.demo }));
  api.put('/settings', requireCan('settings', 'w'), async (req, res) => {
    const { ctx, body } = req;
    const cur = ctx.settings();
    const next = { timezone: cur.timezone, retentionDays: cur.retentionDays, thresholds: cur.thresholds, notify: cur.notify, review: cur.review };
    if (body.thresholds) {
      const t = {};
      for (const f of THRESHOLD_FIELDS) {
        const v = Number(body.thresholds[f.name]);
        if (!Number.isFinite(v) || v < f.min || v > f.max) throw new HttpError(400, `${f.label}: enter a value from ${f.min} to ${f.max}.`);
        t[f.name] = v;
      }
      if (t.bodyTempLow >= t.bodyTempHigh) throw new HttpError(400, 'The low temperature limit must be below the high limit.');
      if (t.heartRateLow >= t.heartRateHigh) throw new HttpError(400, 'The low heart rate limit must be below the high limit.');
      if (t.missingMinutes < t.offlineMinutes) throw new HttpError(400, 'Missing time must be at least the offline time.');
      if (Object.keys(t).some((k) => t[k] !== cur.thresholds[k])) next.review = null; // changed limits need a new veterinary review
      next.thresholds = t;
    }
    if (body.notify) {
      const list = (v) => (Array.isArray(v) ? v.map((x) => str(x, 200)).filter(Boolean) : []);
      const n = { minPriority: SCHEMA.alerts.fields[0].options.includes(body.notify.minPriority) ? body.notify.minPriority : DEFAULT_SETTINGS.notify.minPriority, emails: list(body.notify.emails), sms: list(body.notify.sms), whatsapp: list(body.notify.whatsapp) };
      if (n.emails.length + n.sms.length + n.whatsapp.length > 20) throw new HttpError(400, 'Use at most 20 recipients in total.');
      const badEmail = n.emails.find((e) => !isEmail(e));
      if (badEmail) throw new HttpError(400, `${badEmail} is not a valid email address.`);
      const badPhone = [...n.sms, ...n.whatsapp].find((p) => !/^\+[1-9]\d{7,14}$/.test(p));
      if (badPhone) throw new HttpError(400, `${badPhone}: use the international format, for example +919876543210.`);
      next.notify = n;
    }
    if (body.timezone !== undefined) {
      if (!isTimezone(str(body.timezone, 60))) throw new HttpError(400, 'Unknown timezone.');
      next.timezone = str(body.timezone, 60);
    }
    if (body.retentionDays !== undefined) {
      const d = Number(body.retentionDays);
      if (!Number.isInteger(d) || d < 7 || d > 365) throw new HttpError(400, 'Keep sensor history between 7 and 365 days.');
      next.retentionDays = d;
    }
    await ctx.store.put('settings', 'main', next);
    audit(req, 'Changed settings');
    res.json({ ...ctx.settings(), channels, demo: ctx.demo });
  });
  api.post('/settings/review', requireCan('settings'), async (req, res) => {
    if (req.user.role !== 'vet') throw new HttpError(403, 'Only a veterinary doctor can confirm the limits.');
    const { ctx } = req;
    const { timezone, retentionDays, thresholds, notify } = ctx.settings();
    await ctx.store.put('settings', 'main', { timezone, retentionDays, thresholds, notify, review: { by: req.user.name, at: Date.now() } });
    audit(req, 'Reviewed health limits');
    res.json({ ...ctx.settings(), channels, demo: ctx.demo });
  });
}
