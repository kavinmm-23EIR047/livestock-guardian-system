import { locale, tr } from './i18n';

export const fmtNumber = (n, digits = 1) => (n === undefined || n === null ? '' : new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits }).format(n));
export const fmtMoney = (n) => (n === undefined || n === null ? '' : `₹${fmtNumber(n, 2)}`);
export const fmtDate = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const fmtShortDate = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : '');
export const fmtTime = (ts) => (ts ? new Date(ts).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
export const fmtHour = (ts) => new Date(ts).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });

export function ago(ts) {
  if (!ts) return tr('never');
  const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000);
  if (s < 60) return tr('just now');
  if (s < 3600) return tr('{n} min ago', { n: Math.floor(s / 60) });
  if (s < 86400) return tr('{n} h ago', { n: Math.floor(s / 3600) });
  return tr('{n} days ago', { n: Math.floor(s / 86400) });
}

export function age(dob) {
  if (!dob) return '';
  const months = Math.floor((Date.now() - Date.parse(dob)) / (30.44 * 864e5));
  if (months < 24) return tr('{n} months', { n: months });
  return tr('{n} years', { n: Math.floor(months / 12) });
}

export const todayLocal = () => new Date().toLocaleDateString('en-CA');
export const daysAgo = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA');
