import { randomUUID } from 'node:crypto';
import { STEPS, SHARED_STEPS } from './schema.js';
import { CATEGORIES } from '../shared/categories.js';

// Everyone who signs in has a space: a Postgres schema with a full set of tables that only they use.
// `connect` gives the whole database, which only signing in needs. `spaceOf` gives one person's space, and
// everything else in the app works with that. A space can't see any other: its search path holds only itself.

const SPACE = /^(public|u_[0-9a-f]{32})$/;
const pathOf = (space) => { if (!SPACE.test(space)) throw new Error('Not a space'); return `set local search_path to "${space}"`; };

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
    // Neon shares connections between callers, so the space is set inside each transaction and ends with it.
    async tx(fn, space) {
      const c = await pool.connect();
      try {
        await c.query(space ? `begin; ${pathOf(space)}` : 'begin');
        const out = await fn({ query: async (t, p) => (await c.query(t, p)).rows, exec: (t) => c.query(t) });
        await c.query('commit');
        return out;
      } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
    },
    close: () => pool.end(),
  });
}

const LOCK = 727001;
/** One change at a time in each space. */
export const lock = (t) => t.query('select pg_advisory_xact_lock($1::int, hashtext(current_schema()))', [LOCK]);
const lockAll = (t) => t.query('select pg_advisory_xact_lock($1::bigint)', [LOCK]);

/** Makes the tables for people, sign-ins and iPhone keys. Payments from before there were accounts stay where they are, waiting for their owner. */
export async function prepare(root) {
  await root.tx(async (t) => {
    await lockAll(t);
    await t.exec('create schema if not exists diary; create table if not exists diary.schema_steps (n int primary key, at timestamptz not null default now())');
    const [{ n }] = await t.query('select coalesce(max(n), 0)::int as n from diary.schema_steps');
    for (let i = n; i < SHARED_STEPS.length; i++) {
      await t.exec(SHARED_STEPS[i]);
      await t.query('insert into diary.schema_steps (n) values ($1)', [i + 1]);
      if (i === 0 && (await t.query("select to_regclass('public.phone_keys') is not null and to_regclass('public.entries') is not null as old"))[0].old) {
        const [p] = await t.query("insert into diary.people (id, space) values ($1, 'public') returning id", [randomUUID()]);
        await t.query('insert into diary.phone_keys (id, person_id, key_hash, name, created_at, last_used_at, received, saved) select id, $1, key_hash, name, created_at, last_used_at, received, saved from public.phone_keys', [p.id]);
        await t.query("insert into diary.settings (key, value) select key, value from public.settings where key = 'vapid'");
      }
    }
  });
  root.ready = new Set();
  return root;
}

/** Makes or updates the tables of one space. The search path must already be set. */
export async function prepareSpace(t) {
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
}

/** One person's space. `person` is a row of diary.people. */
export async function spaceOf(root, person) {
  const { id, space } = person;
  if (!root.ready.has(space)) { await root.tx(prepareSpace, space); root.ready.add(space); }
  return { person: id, root, query: (q, p) => root.tx((t) => t.query(q, p), space), tx: (fn) => root.tx(fn, space) };
}

/** Adds a person with an empty space. Gives null if the email is taken. */
export async function addPerson(root, { email, pass }) {
  const id = randomUUID(), space = `u_${id.replaceAll('-', '')}`;
  return root.tx(async (t) => {
    const [p] = await t.query('insert into diary.people (id, email, pass, space) values ($1,$2,$3,$4) on conflict (email) do nothing returning id, email, space', [id, email, pass, space]);
    if (!p) return null;
    await t.exec(`create schema "${space}"; ${pathOf(space)}`);
    await prepareSpace(t);
    return p;
  });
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
