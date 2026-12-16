import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET ||= 'x'.repeat(32);
process.env.DATABASE_URL ||= 'postgresql://unused/unused';
process.env.ENCRYPTION_KEY ||= 'a'.repeat(64);
const { parseRules } = await import('../server/stores/firebase.js');

test('reads the rules Firebase creates in test mode: comments and a trailing comma', () => {
  const text = '{\n  "rules": {\n    ".read": "now < 1799865000000",  // 2027-01-14\n    ".write": "now < 1799865000000",  // 2027-01-14\n  }\n}';
  assert.deepEqual(parseRules(text), { rules: { '.read': 'now < 1799865000000', '.write': 'now < 1799865000000' } });
});

test('leaves commas and slashes inside strings alone', () => {
  const text = '{"rules": {".read": "root.val() === \'a,}//b\'", /* note */ ".write": false}}';
  assert.deepEqual(parseRules(text), { rules: { '.read': "root.val() === 'a,}//b'", '.write': false } });
});
