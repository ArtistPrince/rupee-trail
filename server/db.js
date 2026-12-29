import { STEPS } from './schema.js';
import { CATEGORIES } from '../shared/categories.js';

/** Wraps node-postgres (Neon, or any Postgres) in one small shape. server/lite.js gives the tests and the demo the same shape. */
export async function connect(url) {
  if (!url) throw Object.assign(new Error('DATABASE_URL is not set'), { setup: 'DATABASE_URL' });
  const { default: pg } = await import('pg');
  const u = new URL(url);
  const local = ['localhost', '127.0.0.1', '::1'].includes(u.hostname);
  for (const k of ['sslmode', 'channel_binding', 'sslrootcert']) u.searchParams.delete(k);
  // bigint columns hold paise. They stay far below 2^53, so plain numbers are safe.
  pg.types.setTypeParser(20, Number);
  const pool = new pg.Pool({ connectionString: u.toString(), ssl: local ? false : { rejectUnauthorized: true }, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 15000 });
  pool.on('error', () => {}); // Neon closes idle connections when it sleeps; the next query opens a new one.
  return prepare({
    query: async (t, p) => (await pool.query(t, p)).rows,
    exec: (t) => pool.query(t),
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const out = await fn({ query: async (t, p) => (await c.query(t, p)).rows, exec: (t) => c.query(t) });
        await c.query('commit');
        return out;
      } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
    },
    close: () => pool.end(),
  });
}

const LOCK = 727001;
export const lock = (t) => t.query('select pg_advisory_xact_lock($1::bigint)', [LOCK]);

export async function prepare(db) {
  await db.tx(async (t) => {
    await lock(t);
    await t.exec('create table if not exists schema_steps (n int primary key, at timestamptz not null default now())');
    const [{ n }] = await t.query('select coalesce(max(n), 0)::int as n from schema_steps');
    for (let i = n; i < STEPS.length; i++) {
      await t.exec(STEPS[i]);
      await t.query('insert into schema_steps (n) values ($1)', [i + 1]);
      if (i === 0) {
        await insertMany(t, 'categories', ['id', 'name', 'grp', 'icon', 'sort'], CATEGORIES.map((c, k) => [c.id, c.name, c.grp, c.icon, k * 10]));
      }
    }
  });
  return db;
}

export async function insertMany(t, table, cols, rows, tail = '') {
  const size = Math.floor(30000 / cols.length);
  for (let i = 0; i < rows.length; i += size) {
    const part = rows.slice(i, i + size);
    let n = 0;
    const values = part.map((r) => `(${r.map(() => `$${++n}`).join(',')})`).join(',');
    await t.query(`insert into ${table} (${cols.join(',')}) values ${values} ${tail}`, part.flat());
  }
}
