import fs from 'node:fs';
import crypto from 'node:crypto';

if (fs.existsSync('.env')) {
  console.log('.env already exists, nothing changed.');
} else {
  const password = crypto.randomBytes(9).toString('base64url');
  const text = fs.readFileSync('.env.example', 'utf8')
    .replace('JWT_SECRET=', `JWT_SECRET=${crypto.randomBytes(48).toString('base64url')}`)
    .replace('ENCRYPTION_KEY=', `ENCRYPTION_KEY=${crypto.randomBytes(32).toString('hex')}`)
    .replace('SUPERADMIN_EMAIL=', 'SUPERADMIN_EMAIL=admin@livestock.local')
    .replace('SUPERADMIN_PASSWORD=', `SUPERADMIN_PASSWORD=${password}`);
  fs.writeFileSync('.env', text, { mode: 0o600 });
  console.log('Created .env with new secrets.');
  console.log(`Platform administrator: admin@livestock.local / ${password}`);
}
