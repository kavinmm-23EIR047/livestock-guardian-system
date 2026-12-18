import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile) && process.env.LGS_SKIP_ENV_FILE !== '1') process.loadEnvFile(envFile);

const env = process.env;
const production = process.argv.includes('--production') || env.NODE_ENV === 'production';
if (production) process.env.NODE_ENV = 'production';

function secret(name, test, hint) {
  if (!env[name] || !test(env[name])) {
    throw new Error(`${name} is missing or invalid (${hint}). Set it in .env, or in the Environment settings of your host.`);
  }
  return env[name];
}

export const config = {
  production,
  port: Number(env.PORT) || 3000,
  appUrl: (env.APP_URL || `http://localhost:${Number(env.PORT) || 3000}`).replace(/\/$/, ''),
  // Main database only. Customers' own Firebase projects are connected inside the app.
  databaseUrl: secret('DATABASE_URL', (v) => /^postgres(ql)?:\/\//.test(v), 'postgresql://user:password@host:5432/database'),
  jwtSecret: secret('JWT_SECRET', (v) => v.length >= 32, 'at least 32 characters'),
  encryptionKey: Buffer.from(secret('ENCRYPTION_KEY', (v) => /^[0-9a-f]{64}$/i.test(v), '64 hex characters'), 'hex'),
  trustProxy: Number(env.TRUST_PROXY) || 0,
  // Cookies are marked Secure only when the site is really served over https.
  secureCookies: (env.APP_URL || '').startsWith('https://'),
  sessionDays: 7,
  superadmin: { email: env.SUPERADMIN_EMAIL, password: env.SUPERADMIN_PASSWORD },
  // A ready-made customer login on the sample farm, for showing the product. Set DEMO_LOGIN=off to remove it.
  demo: env.DEMO_LOGIN === 'off' ? null : {
    email: (env.DEMO_EMAIL || 'ravi@greenvalleydairy.in').trim().toLowerCase(),
    password: env.DEMO_PASSWORD || 'GreenValley@2026',
    name: env.DEMO_NAME || 'Ravi Kumar',
    farm: env.DEMO_FARM || 'Green Valley Dairy',
  },
  smtp: env.SMTP_HOST ? {
    host: env.SMTP_HOST, port: Number(env.SMTP_PORT) || 587, secure: Number(env.SMTP_PORT) === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  } : null,
  mailFrom: env.MAIL_FROM || env.SMTP_USER,
  twilio: env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN ? {
    sid: env.TWILIO_ACCOUNT_SID, token: env.TWILIO_AUTH_TOKEN,
    smsFrom: env.TWILIO_SMS_FROM, whatsappFrom: env.TWILIO_WHATSAPP_FROM,
  } : null,
  emulator: Boolean(env.FIREBASE_DATABASE_EMULATOR_HOST),
};
