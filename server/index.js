// One process: Next.js serves the pages, Express the API, Socket.IO the live updates.
import http from 'node:http';
import next from 'next';
import cookie from 'cookie';
import { Server } from 'socket.io';
import { config, ROOT } from './config.js';
import { connectDatabase, purgeExpired, User, Tenant } from './models.js';
import { createApp } from './app.js';
import { authenticate, hashPassword, checkPassword, createCustomer } from './auth.js';
import { setIo, warmUp, openContexts, closeContext } from './tenancy.js';
import { startJobs } from './jobs.js';

async function ensureSuperadmin() {
  const { email, password } = config.superadmin;
  if (!email || !password || await User.count({ role: 'superadmin' })) return;
  await User.create({ name: 'Platform administrator', email: email.trim().toLowerCase(), role: 'superadmin', passwordHash: await hashPassword(checkPassword(password)) });
  console.log(`Created platform administrator ${email}`);
}

try {
  await connectDatabase(config.databaseUrl);
  await purgeExpired();
} catch (e) {
  console.error(`Cannot connect to PostgreSQL (${e.message || e.code}). Check DATABASE_URL.`);
  process.exit(1);
}
// The shared demo login. Reset on every start, so a visitor cannot lock others out of it.
async function ensureDemoAccount() {
  if (!config.demo) return;
  const { email, password, name, farm } = config.demo;
  // Remove the earlier "demo@livestock.local" sample account, replaced by this one.
  const old = await User.findOne({ email: 'demo@livestock.local', role: 'owner' });
  if (old && email !== old.email) {
    const oldTenant = await Tenant.findOne({ id: old.tenantId });
    if (oldTenant?.name === 'Demo Dairy Farm' && oldTenant.mode !== 'cloud') await Tenant.delete({ id: oldTenant.id });
  }
  const passwordHash = await hashPassword(checkPassword(password));
  let user = await User.findOne({ email });
  if (!user) {
    ({ user } = await createCustomer({ farmName: farm, name, email, passwordHash }));
    console.log(`Created sample customer login ${email}`);
  } else if (user.role !== 'owner' || !user.tenantId) {
    return console.warn(`Demo login skipped: ${email} is already used by another account.`);
  }
  await User.update({ id: user.id }, { name, passwordHash, active: true, mustChangePassword: false });
  const tenant = await Tenant.findOne({ id: user.tenantId });
  if (tenant.mode !== 'cloud') await Tenant.update({ id: tenant.id }, { name: farm, mode: 'demo', suspended: false });
}

await ensureSuperadmin();
await ensureDemoAccount();

const server = http.createServer();
const web = next({ dev: !config.production, dir: ROOT, port: config.port, httpServer: server });
await web.prepare();

const app = createApp();
const pages = web.getRequestHandler();
app.use((req, res) => pages(req, res));
server.on('request', app);

const io = new Server(server, { path: '/live', serveClient: false, maxHttpBufferSize: 1e4 });
io.use(async (socket, done) => {
  try {
    const auth = await authenticate(cookie.parse(socket.handshake.headers.cookie || '').lgs_session);
    if (!auth?.tenant) return done(new Error('unauthorised'));
    socket.data.sid = socket.handshake.headers.cookie;
    socket.join(`tenant:${auth.tenant.id}`); // the only room a client can ever be in
    return done();
  } catch (e) { return done(e); }
});
// Revoked sessions lose the live feed too, not only the API.
setInterval(async () => {
  for (const s of io.sockets.sockets.values()) {
    const auth = await authenticate(cookie.parse(s.data.sid || '').lgs_session).catch(() => undefined);
    if (auth === null) s.disconnect(true);
  }
}, 60e3).unref();
setIo(io);

server.listen(config.port, () => console.log(`Livestock Guardian is running at ${config.appUrl} (${config.production ? 'production' : 'development'})`));
warmUp().catch((e) => console.error('[warm-up]', e.message));
startJobs();

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(0), 8000).unref();
  io.close();
  for (const ctx of await openContexts()) await closeContext(ctx.tenantId).catch(() => {});
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
