import { createServer } from 'node:http';
import { createApp } from '../server/app.js';
import { connect } from '../server/db.js';
import { connectLite } from '../server/lite.js';

/** A real server on a throwaway database. Set TEST_DATABASE_URL to run on real Postgres; otherwise PGlite is used. */
export async function start() {
  process.env.APP_PASSWORD ||= 'correct horse battery';
  let db;
  if (process.env.TEST_DATABASE_URL) {
    const { default: pg } = await import('pg');
    const c = new pg.Client(process.env.TEST_DATABASE_URL); await c.connect(); await c.query('drop schema public cascade; create schema public'); await c.end();
    db = await connect(process.env.TEST_DATABASE_URL);
  } else db = await connectLite();
  const server = createServer(createApp(async () => db));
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
  return { db, base, call, ok, signIn: () => ok('POST', '/api/login', { password: process.env.APP_PASSWORD }), signOut: () => { cookie = ''; }, stop: async () => { server.close(); await db.close(); } };
}
