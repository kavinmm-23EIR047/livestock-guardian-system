import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';
import { Tenant, User, Session, AuditLog } from './models.js';
import { HttpError, str, isEmail, isTimezone, sha256, token } from './util.js';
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
  AuditLog.create({ tenantId: req.user.tenantId, userId: req.user._id, userName: req.user.name, action, detail: String(detail).slice(0, 300) })
    .catch((e) => console.error('[audit]', e.message));
}

/** Resolves a signed cookie to a live session. Used by both HTTP requests and Socket.IO connections. */
export async function authenticate(cookieValue) {
  if (!cookieValue) return null;
  let payload;
  try { payload = jwt.verify(cookieValue, config.jwtSecret, { algorithms: ['HS256'] }); } catch { return null; }
  const session = await Session.findById(payload.sid);
  if (!session || session.expiresAt < new Date()) return null;
  const user = await User.findById(session.userId);
  if (!user?.active) return null;
  const tenant = user.tenantId ? await Tenant.findById(user.tenantId) : null;
  if (user.role !== 'superadmin' && (!tenant || tenant.suspended)) return null;
  if (Date.now() - session.lastSeenAt > 5 * 60e3) Session.updateOne({ _id: session._id }, { lastSeenAt: new Date() }).catch(() => {});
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
  const session = await Session.create({ userId: user._id, userAgent: str(req.get('user-agent'), 200), ip: req.ip, expiresAt });
  const value = jwt.sign({ sid: String(session._id) }, config.jwtSecret, { expiresIn: `${config.sessionDays}d`, algorithm: 'HS256' });
  res.cookie(COOKIE, value, { ...cookieOptions, expires: expiresAt });
  await User.updateOne({ _id: user._id }, { lastLoginAt: new Date() });
}

export function profile(user, tenant) {
  return {
    id: String(user._id), name: user.name, email: user.email, phone: user.phone || '', role: user.role, roleName: ROLES[user.role],
    mustChangePassword: user.mustChangePassword,
    tenant: tenant ? { id: String(tenant._id), name: tenant.name, mode: tenant.mode, projectId: tenant.firebase?.projectId || null } : null,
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

export const authRouter = express.Router();

authRouter.post('/register', signupLimiter, async (req, res) => {
  const name = str(req.body.name, 80), farmName = str(req.body.farmName, 80), email = str(req.body.email).toLowerCase();
  if (!name) throw new HttpError(400, 'Enter your name.');
  if (!farmName) throw new HttpError(400, 'Enter your farm or company name.');
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
  const passwordHash = await hashPassword(checkPassword(req.body.password));
  if (await User.exists({ email })) throw new HttpError(409, 'An account with this email already exists. Log in instead.');
  const timezone = isTimezone(str(req.body.timezone, 60)) ? str(req.body.timezone, 60) : undefined;
  const tenant = await Tenant.create({ name: farmName, timezone: timezone || undefined });
  let user;
  try {
    user = await User.create({ tenantId: tenant._id, name, email, passwordHash, role: 'owner' });
  } catch (e) {
    await Tenant.deleteOne({ _id: tenant._id });
    if (e.code === 11000) throw new HttpError(409, 'An account with this email already exists. Log in instead.');
    throw e;
  }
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
  const tenant = user.tenantId ? await Tenant.findById(user.tenantId) : null;
  if (tenant?.suspended) throw new HttpError(403, 'This farm account is suspended. Contact the platform administrator.');
  await startSession(req, res, user);
  audit({ user }, 'Logged in');
  res.json(profile(user, tenant));
});

authRouter.post('/forgot', signupLimiter, async (req, res) => {
  const user = await User.findOne({ email: str(req.body.email).toLowerCase(), active: true });
  if (user) {
    const raw = token();
    await User.updateOne({ _id: user._id }, { resetHash: sha256(raw), resetExpires: new Date(Date.now() + 3600e3) });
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
  const user = await User.findOneAndUpdate(
    { resetHash: sha256(str(req.body.token, 100)), resetExpires: { $gt: new Date() } },
    { passwordHash, mustChangePassword: false, $unset: { resetHash: 1, resetExpires: 1 } },
  );
  if (!user) throw new HttpError(400, 'This reset link has expired or was already used. Ask for a new one.');
  await Session.deleteMany({ userId: user._id });
  res.json({ ok: true });
});

authRouter.post('/logout', async (req, res) => {
  const auth = await authenticate(req.cookies?.[COOKIE]);
  if (auth) await Session.deleteOne({ _id: auth.session._id });
  res.clearCookie(COOKIE, cookieOptions).json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => res.json(profile(req.user, req.tenant)));

authRouter.patch('/me', requireAuth, async (req, res) => {
  const name = str(req.body.name, 80);
  if (!name) throw new HttpError(400, 'Enter your name.');
  req.user.set({ name, phone: str(req.body.phone, 20) });
  await req.user.save();
  res.json(profile(req.user, req.tenant));
});

authRouter.post('/password', requireAuth, limiter, async (req, res) => {
  if (!(await bcrypt.compare(str(req.body.current, 200), req.user.passwordHash))) throw new HttpError(400, 'Your current password is incorrect.');
  req.user.set({ passwordHash: await hashPassword(checkPassword(req.body.password)), mustChangePassword: false });
  await req.user.save();
  await Session.deleteMany({ userId: req.user._id, _id: { $ne: req.session._id } });
  audit(req, 'Changed password');
  res.json({ ok: true });
});

authRouter.get('/sessions', requireAuth, async (req, res) => {
  const list = await Session.find({ userId: req.user._id }).sort({ lastSeenAt: -1 }).limit(50).lean();
  res.json(list.map((s) => ({ id: s._id, userAgent: s.userAgent, ip: s.ip, lastSeenAt: s.lastSeenAt, current: s._id.equals(req.session._id) })));
});

authRouter.delete('/sessions/:id', requireAuth, async (req, res) => {
  if (!/^[0-9a-f]{24}$/.test(req.params.id)) throw new HttpError(404, 'Session not found.');
  await Session.deleteOne({ _id: req.params.id, userId: req.user._id });
  res.json({ ok: true });
});
