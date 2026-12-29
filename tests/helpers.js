import { createServer } from 'node:http';
import { createApp } from '../server/app.js';
import { addPerson, connect, spaceOf } from '../server/db.js';
import { hashOf } from '../server/auth.js';
import { connectLite } from '../server/lite.js';

/** A throwaway database. Set TEST_DATABASE_URL to use real Postgres, where everything in it is erased; otherwise PGlite is used. `first` is SQL to run before the app sees it. */
export async function freshDatabase({ first } = {}) {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return connectLite({ first });
  const { default: pg } = await import('pg');
  const c = new pg.Client(url); await c.connect();
  for (const { n } of (await c.query("select nspname as n from pg_namespace where nspname in ('public', 'diary') or nspname like 'u\\_%'")).rows) await c.query(`drop schema "${n}" cascade`);
  await c.query('create schema public'); if (first) await c.query(first); await c.end();
  return connect(url);
}

/** A real server with one person signed up. */
export async function start() {
  process.env.APP_PASSWORD ||= 'correct horse battery';
  const root = await freshDatabase();
  const email = 'me@example.com', db = await spaceOf(root, await addPerson(root, { email, pass: await hashOf(process.env.APP_PASSWORD) }));
  const server = createServer(createApp(async () => root));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-rupee-trail': '1', cookie, ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const t = await res.text(); let data; try { data = JSON.parse(t); } catch { data = t; }
    return { status: res.status, data, headers: res.headers };
  };
  const ok = async (...a) => { const r = await call(...a); if (r.status !== 200) throw new Error(`${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
  return { db, root, email, base, call, ok, signIn: () => ok('POST', '/api/login', { email, password: process.env.APP_PASSWORD }), signOut: () => { cookie = ''; }, stop: async () => { server.close(); await root.close(); } };
}
