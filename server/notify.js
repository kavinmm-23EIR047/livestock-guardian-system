import nodemailer from 'nodemailer';
import { config } from './config.js';

const transport = config.smtp ? nodemailer.createTransport(config.smtp) : null;
export const channels = {
  email: Boolean(transport && config.mailFrom),
  sms: Boolean(config.twilio?.smsFrom),
  whatsapp: Boolean(config.twilio?.whatsappFrom),
};

export async function sendMail(to, subject, text) {
  if (!channels.email) return false;
  await transport.sendMail({ from: config.mailFrom, to, subject, text });
  return true;
}

async function twilio(from, to, body) {
  const { sid, token } = config.twilio;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}` },
    body: new URLSearchParams({ From: from, To: to, Body: body }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Twilio answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

const rank = { Low: 1, Medium: 2, High: 3, Critical: 4 };
const HOURLY_LIMIT = 30; // per farm, so a faulty sensor cannot run up an SMS bill

export async function notifyAlert(ctx, alert) {
  if (ctx.demo) return;
  const { notify, timezone } = ctx.settings();
  if (rank[alert.priority] < rank[notify.minPriority]) return;
  const now = Date.now();
  ctx.sent = (ctx.sent || []).filter((t) => now - t < 3600e3);
  if (ctx.sent.length >= HOURLY_LIMIT) {
    console.warn(`[notify] hourly limit reached for tenant ${ctx.tenantId}`);
    return;
  }
  ctx.sent.push(now);

  const when = new Date(alert.createdAt).toLocaleString('en-IN', { timeZone: timezone });
  const subject = `${alert.simulated ? '[SIMULATED] ' : ''}${alert.priority}: ${alert.message}`;
  const text = [
    subject,
    '',
    `Type: ${alert.type}`,
    alert.value !== undefined && `Reading: ${alert.value} ${alert.unit || ''}`,
    `Time: ${when}`,
    alert.lat !== undefined && `Location: https://www.openstreetmap.org/?mlat=${alert.lat}&mlon=${alert.lng}#map=17/${alert.lat}/${alert.lng}`,
    `Recommended action: ${alert.action}`,
    '',
    `${ctx.tenantName} on Livestock Guardian: ${config.appUrl}/alerts`,
  ].filter((l) => l !== false).join('\n');
  const short = `${subject}. ${alert.action}`.slice(0, 300);

  const jobs = [];
  if (channels.email && notify.emails.length) jobs.push(sendMail(notify.emails.join(','), subject, text));
  if (channels.sms) for (const n of notify.sms) jobs.push(twilio(config.twilio.smsFrom, n, short));
  if (channels.whatsapp) for (const n of notify.whatsapp) jobs.push(twilio(`whatsapp:${config.twilio.whatsappFrom}`, `whatsapp:${n}`, short));
  for (const r of await Promise.allSettled(jobs)) if (r.status === 'rejected') console.error('[notify]', r.reason.message);
}
