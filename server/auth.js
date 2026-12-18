import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';
import { Tenant, User, Session, AuditLog, query, isDuplicate } from './models.js';
import { HttpError, str, isEmail, isId, isTimezone, sha256, token } from './util.js';
import { can, ROLES } from '../shared/roles.js';
import { channels, sendMail } from './notify.js';

const COOKIE = 'lgs_session';
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: config.secureCookies, path: '/' };
// Compared when the account does not exist, so response time does not reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync(token(), 11);

export const hashPassword = (p) => bcrypt.hash(p, 11);

export function checkPassword(p) {
  if (typeof p !== 'string' || p.length < 8) throw new HttpError(400, 'Use a password with at least 8 characters.');
  if (Buffer.byteLength(p) > 72) throw new HttpError(400, 'Use a password shorter than 72 characters.');
  return p;
}

export function audit(req, action, detail = '') {
  AuditLog.create({ tenantId: req.user.tenantId, userId: req.user.id, userName: req.user.name, action, detail: String(detail).slice(0, 300) })
    .catch((e) => console.error('[audit]', e.message));
}

/** Resolves a signed cookie to a live session. Used by both HTTP requests and Socket.IO connections. */
export async function authenticate(cookieValue) {
  if (!cookieValue) return null;
  let payload;
  try { payload = jwt.verify(cookieValue, config.jwtSecret, { algorithms: ['HS256'] }); } catch { return null; }
  if (!isId(payload.sid)) return null;
  const session = await Session.findOne({ id: payload.sid });
  if (!session || session.expiresAt < new Date()) return null;
  const user = await User.findOne({ id: session.userId });
  if (!user?.active) return null;
  const tenant = user.tenantId ? await Tenant.findOne({ id: user.tenantId }) : null;
  if (user.role !== 'superadmin' && (!tenant || tenant.suspended)) return null;
  if (Date.now() - session.lastSeenAt > 5 * 60e3) Session.update({ id: session.id }, { lastSeenAt: new Date() }).catch(() => {});
  return { session, user, tenant };
}

export async function requireAuth(req, res, next) {
  const auth = await authenticate(req.cookies?.[COOKIE]);
  if (!auth) throw new HttpError(401, 'Please log in.');
  Object.assign(req, auth);
  next();
}

export const requireCan = (module, level) => (req, res, next) => {
  if (!can(req.user.role, module, level)) throw new HttpError(403, 'Your role does not allow this.');
  next();
};

async function startSession(req, res, user) {
  const expiresAt = new Date(Date.now() + config.sessionDays * 864e5);
  const session = await Session.create({ userId: user.id, userAgent: str(req.get('user-agent'), 200), ip: req.ip, expiresAt });
  const value = jwt.sign({ sid: session.id }, config.jwtSecret, { expiresIn: `${config.sessionDays}d`, algorithm: 'HS256' });
  res.cookie(COOKIE, value, { ...cookieOptions, expires: expiresAt });
  await User.update({ id: user.id }, { lastLoginAt: new Date() });
}

export function profile(user, tenant) {
  return {
    id: user.id, name: user.name, email: user.email, phone: user.phone || '', role: user.role, roleName: ROLES[user.role],
    mustChangePassword: user.mustChangePassword,
    tenant: tenant ? { id: tenant.id, name: tenant.name, mode: tenant.mode, projectId: tenant.firebase?.projectId || null } : null,
  };
}

const limiter = rateLimit({
  windowMs: 15 * 60e3, limit: 20, skipSuccessfulRequests: true, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Too many attempts. Wait 15 minutes and try again.' },
});
const signupLimiter = rateLimit({
  windowMs: 3600e3, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Too many requests. Try again in an hour.' },
});

/** A farm account with its owner's login. Used by sign-up and by the platform administrator. */
export async function createCustomer({ farmName, timezone, ...owner }) {
  const tenant = await Tenant.create({ name: farmName, timezone });
  try {
    return { tenant, user: await User.create({ ...owner, tenantId: tenant.id, role: 'owner' }) };
  } catch (e) {
    await Tenant.delete({ id: tenant.id });
    if (isDuplicate(e)) throw new HttpError(409, 'An account with this email already exists.');
    throw e;
  }
}

export const authRouter = express.Router();

authRouter.post('/register', signupLimiter, async (req, res) => {
  const name = str(req.body.name, 80), farmName = str(req.body.farmName, 80), email = str(req.body.email).toLowerCase();
  if (!name) throw new HttpError(400, 'Enter your name.');
  if (!farmName) throw new HttpError(400, 'Enter your farm or company name.');
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
  const passwordHash = await hashPassword(checkPassword(req.body.password));
  if (await User.count({ email })) throw new HttpError(409, 'An account with this email already exists. Log in instead.');
  const timezone = isTimezone(str(req.body.timezone, 60)) ? str(req.body.timezone, 60) : undefined;
  const { tenant, user } = await createCustomer({ farmName, timezone, name, email, passwordHash });
  await startSession(req, res, user);
  audit({ user }, 'Created the farm account');
  res.status(201).json(profile(user, tenant));
});

authRouter.post('/login', limiter, async (req, res) => {
  const email = str(req.body.email).toLowerCase();
  const user = email ? await User.findOne({ email }) : null;
  const ok = await bcrypt.compare(str(req.body.password, 200), user?.passwordHash || DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Email or password is incorrect.');
  if (!user.active) throw new HttpError(403, 'This account has been deactivated. Contact your farm owner.');
  const tenant = user.tenantId ? await Tenant.findOne({ id: user.tenantId }) : null;
  if (tenant?.suspended) throw new HttpError(403, 'This farm account is suspended. Contact the platform administrator.');
  await startSession(req, res, user);
  audit({ user }, 'Logged in');
  res.json(profile(user, tenant));
});

// One-click login to the shared demo farm, used by the button on the login page.
authRouter.get('/demo', (req, res) => res.json({ enabled: Boolean(config.demo) }));
authRouter.post('/demo', limiter, async (req, res) => {
  const user = config.demo && await User.findOne({ email: config.demo.email, role: 'owner', active: true });
  if (!user) throw new HttpError(404, 'The demo login is turned off.');
  const tenant = await Tenant.findOne({ id: user.tenantId });
  await startSession(req, res, user);
  res.json(profile(user, tenant));
});

authRouter.post('/forgot', signupLimiter, async (req, res) => {
  const user = await User.findOne({ email: str(req.body.email).toLowerCase(), active: true });
  if (user) {
    const raw = token();
    await User.update({ id: user.id }, { resetHash: sha256(raw), resetExpires: new Date(Date.now() + 3600e3) });
    const link = `${config.appUrl}/reset?token=${raw}`;
    if (channels.email) {
      sendMail(user.email, 'Reset your Livestock Guardian password', `Open this link within one hour to choose a new password:\n\n${link}\n\nIf you did not ask for this, ignore this email.`)
        .catch((e) => console.error('[mail]', e.message));
    } else if (!config.production) console.log(`[dev] password reset link for ${user.email}: ${link}`);
  }
  res.json({ emailConfigured: channels.email });
});

authRouter.post('/reset', limiter, async (req, res) => {
  const passwordHash = await hashPassword(checkPassword(req.body.password));
  const [user] = await query(
    `UPDATE users SET password_hash = $1, must_change_password = false, reset_hash = NULL, reset_expires = NULL
     WHERE reset_hash = $2 AND reset_expires > now() RETURNING *`,
    [passwordHash, sha256(str(req.body.token, 100))],
  );
  if (!user) throw new HttpError(400, 'This reset link has expired or was already used. Ask for a new one.');
  await Session.delete({ userId: user.id });
  res.json({ ok: true });
});

authRouter.post('/logout', async (req, res) => {
  const auth = await authenticate(req.cookies?.[COOKIE]);
  if (auth) await Session.delete({ id: auth.session.id });
  res.clearCookie(COOKIE, cookieOptions).json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => res.json(profile(req.user, req.tenant)));

authRouter.patch('/me', requireAuth, async (req, res) => {
  const name = str(req.body.name, 80);
  if (!name) throw new HttpError(400, 'Enter your name.');
  res.json(profile(await User.update({ id: req.user.id }, { name, phone: str(req.body.phone, 20) }), req.tenant));
});

authRouter.post('/password', requireAuth, limiter, async (req, res) => {
  if (req.user.email === config.demo?.email) throw new HttpError(403, 'The demo login password cannot be changed.');
  if (!(await bcrypt.compare(str(req.body.current, 200), req.user.passwordHash))) throw new HttpError(400, 'Your current password is incorrect.');
  await User.update({ id: req.user.id }, { passwordHash: await hashPassword(checkPassword(req.body.password)), mustChangePassword: false });
  await query('DELETE FROM sessions WHERE user_id = $1 AND id <> $2', [req.user.id, req.session.id]);
  audit(req, 'Changed password');
  res.json({ ok: true });
});

authRouter.get('/sessions', requireAuth, async (req, res) => {
  const list = await Session.find({ userId: req.user.id }, { order: 'last_seen_at DESC', limit: 50 });
  res.json(list.map((s) => ({ id: s.id, userAgent: s.userAgent, ip: s.ip, lastSeenAt: s.lastSeenAt, current: s.id === req.session.id })));
});

authRouter.delete('/sessions/:id', requireAuth, async (req, res) => {
  if (!isId(req.params.id)) throw new HttpError(404, 'Session not found.');
  await Session.delete({ id: req.params.id, userId: req.user.id });
  res.json({ ok: true });
});
