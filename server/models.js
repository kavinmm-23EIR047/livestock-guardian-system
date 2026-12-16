// Main database (PostgreSQL): customer accounts, logins, device keys and the audit log.
// Farm data is never stored here - it lives in each customer's own Firebase project.
import pg from 'pg';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  suspended boolean NOT NULL DEFAULT false,
  -- none: must connect a cloud or start the demo. demo: temporary sample farm. cloud: customer's Firebase.
  mode text NOT NULL DEFAULT 'none' CHECK (mode IN ('none', 'demo', 'cloud')),
  -- projectId, databaseURL, clientEmail, credential (encrypted service account), connectedAt
  firebase jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- One Firebase project can belong to one customer only.
CREATE UNIQUE INDEX IF NOT EXISTS tenants_firebase_project ON tenants ((firebase->>'projectId'));

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  phone text,
  password_hash text NOT NULL,
  role text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  must_change_password boolean NOT NULL DEFAULT false,
  reset_hash text,
  reset_expires timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS users_tenant ON users (tenant_id);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_agent text,
  ip text,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS device_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  gateway_id text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  hint text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS device_keys_tenant ON device_keys (tenant_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid,
  user_id uuid,
  user_name text,
  action text,
  detail text,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_tenant ON audit_logs (tenant_id, at DESC);
`;

let pool;
export const query = async (sql, values) => (await pool.query(sql, values)).rows.map(toObject);
export const isDuplicate = (e) => e.code === '23505';

const column = (key) => `"${key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}"`;
const toObject = (row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), v]));

/** Small helper for one table. Keys always come from our own code; values are always sent as parameters. */
function table(name) {
  const where = (filter, values) => Object.entries(filter).map(([k, v]) => {
    if (v === undefined) throw new Error(`${name}: filter "${k}" is undefined`);
    values.push(v);
    return `${column(k)} = $${values.length}`;
  }).join(' AND ') || 'true';
  return {
    async create(data) {
      const entries = Object.entries(data).filter(([, v]) => v !== undefined);
      const [row] = await query(
        `INSERT INTO ${name} (${entries.map(([k]) => column(k)).join(', ')}) VALUES (${entries.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
        entries.map(([, v]) => v),
      );
      return row;
    },
    async find(filter = {}, { order = '', limit, offset = 0 } = {}) {
      const values = [];
      let sql = `SELECT * FROM ${name} WHERE ${where(filter, values)}${order && ` ORDER BY ${order}`}`;
      if (limit) {
        values.push(limit, offset);
        sql += ` LIMIT $${values.length - 1} OFFSET $${values.length}`;
      }
      return query(sql, values);
    },
    async findOne(filter) { return (await this.find(filter, { limit: 1 }))[0] || null; },
    async count(filter = {}) {
      const values = [];
      return (await query(`SELECT count(*)::int AS n FROM ${name} WHERE ${where(filter, values)}`, values))[0].n;
    },
    async update(filter, patch) {
      const values = Object.values(patch);
      const set = Object.keys(patch).map((k, i) => `${column(k)} = $${i + 1}`).join(', ');
      return (await query(`UPDATE ${name} SET ${set} WHERE ${where(filter, values)} RETURNING *`, values))[0] || null;
    },
    async delete(filter) {
      const values = [];
      await query(`DELETE FROM ${name} WHERE ${where(filter, values)}`, values);
    },
  };
}

export const Tenant = table('tenants');
export const User = table('users');
export const Session = table('sessions');
export const DeviceKey = table('device_keys');
export const AuditLog = table('audit_logs');

export async function connectDatabase(url) {
  pool = new pg.Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 10000 });
  pool.on('error', (e) => console.error('[database]', e.message)); // a dropped idle connection must not stop the server
  await pool.query(SCHEMA_SQL);
}
export const closeDatabase = () => pool.end();

export async function purgeExpired() {
  await pool.query('DELETE FROM sessions WHERE expires_at < now()');
  await pool.query("DELETE FROM audit_logs WHERE at < now() - interval '180 days'");
}
