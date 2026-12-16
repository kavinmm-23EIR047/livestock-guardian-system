// Translations. English text is the key, so a missing translation simply shows in English.
// Words live in locales/app.txt and locales/home.txt; run "npm run locales" after changing it.
export const LANGUAGES = [['en', 'English'], ['ta', 'தமிழ்'], ['hi', 'हिन्दी'], ['te', 'తెలుగు'], ['kn', 'ಕನ್ನಡ'], ['ml', 'മലയാളം']];
export const STORAGE_KEY = 'lgs-language';

const LOADERS = {
  ta: () => import('@/locales/ta.json'), hi: () => import('@/locales/hi.json'), te: () => import('@/locales/te.json'),
  kn: () => import('@/locales/kn.json'), ml: () => import('@/locales/ml.json'),
};
let current = 'en';
let words = {};
let patterns = [];

/** Loads a language. Only LanguageProvider calls this, because it also redraws the page. */
export async function loadLanguage(code) {
  const next = LOADERS[code] ? (await LOADERS[code]()).default : {};
  words = next;
  current = LOADERS[code] ? code : 'en';
  // Phrases with {gaps} double as patterns for messages the server has already filled in.
  patterns = Object.keys(next).filter((k) => k.includes('{')).sort((a, b) => b.length - a.length).map((k) => {
    const names = [];
    const source = k.split(/\{(\w+)\}/).map((part, i) => {
      if (i % 2) { names.push(part); return '(.+?)'; }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('');
    return [new RegExp(`^${source}$`), names, next[k]];
  });
  return current;
}

const fill = (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)) : text);

/** tr('Add {x}', { x: 'farm' }). Anything that is not text is returned unchanged. */
export function tr(text, vars) {
  if (typeof text !== 'string' || !text) return text;
  const key = text.trim();
  const found = words[key];
  return fill(found ? text.replace(key, () => found) : text, vars);
}

/** For finished sentences from the server, such as "C-0007 (Tulsi): heart rate 130 BPM". */
export function trMessage(text) {
  if (typeof text !== 'string' || current === 'en') return text;
  if (words[text]) return words[text];
  for (const [re, names, to] of patterns) {
    const m = re.exec(text);
    if (m) return fill(to, Object.fromEntries(names.map((n, i) => [n, tr(m[i + 1])])));
  }
  return text;
}

/** Locale for dates, for example ta-IN. */
export const locale = () => `${current}-IN`;
