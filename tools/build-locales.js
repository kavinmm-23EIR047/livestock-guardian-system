// Turns locales/phrases.txt into one JSON file per language. Run with: npm run locales
import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(import.meta.dirname, '..', 'locales');
const CODES = ['ta', 'hi', 'te', 'kn', 'ml'];
const out = Object.fromEntries(CODES.map((c) => [c, {}]));
const problems = [];
const gaps = (s) => (s.match(/\{\w+\}/g) || []).sort().join();

for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.txt')).sort()) {
  fs.readFileSync(path.join(dir, file), 'utf8').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const [en, ...rest] = line.split('|').map((s) => s.trim());
    if (rest.length !== CODES.length || rest.some((s) => !s)) { problems.push(`${file}:${i + 1} needs ${CODES.length} translations: ${en}`); return; }
    CODES.forEach((c, n) => {
      if (gaps(rest[n]) !== gaps(en)) problems.push(`${file}:${i + 1} ${c} must keep the same {gaps}: ${en}`);
      out[c][en] = rest[n];
    });
  });
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
for (const c of CODES) fs.writeFileSync(path.join(dir, `${c}.json`), `${JSON.stringify(out[c], null, 1)}\n`);
console.log(`${Object.keys(out.ta).length} phrases in ${CODES.length} languages`);
