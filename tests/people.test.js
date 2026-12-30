// Several people on one app: nobody sees, changes or fills anyone else's data, and payments from before accounts keep their owner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp } from '../server/app.js';
import { freshDatabase } from './helpers.js';
import { STEPS } from '../server/schema.js';
import { sha } from '../server/auth.js';
import { CATEGORIES } from '../shared/categories.js';

const PASS = 'a long enough one', OLD = 'the old app password';
async function serve(t, options) {
  const root = await freshDatabase(options), sent = [], server = createServer(createApp(async () => root, { send: async (m) => sent.push(m) }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`; let ip = 0;
  // Each browser has its own cookie and its own address.
  const browser = () => {
    let cookie = ''; const from = `10.0.0.${++ip}`;
    return async (method, path, body, headers = {}) => {
      const res = await fetch(`${base}/api${path}`, { method, headers: { 'content-type': 'application/json', 'x-rupee-trail': '1', 'x-forwarded-for': from, cookie, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      const t = await res.text(); let data; try { data = JSON.parse(t); } catch { data = t; }
      return { status: res.status, data };
    };
  };
  t.after(async () => { server.closeAllConnections(); server.close(); await root.close(); });
  return { root, browser, sent };
}
const DAY = '2026-12-05';
const sms = (amt, ref) => ({ message: `Rs.${amt} debited from A/c XX4821 on 05-12-26 to VPA swiggy@ybl. UPI Ref ${ref}. -PNB`, sender: 'AD-PNBSMS' });

test('two people never see or change each other’s data', async (t) => {
  const s = await serve(t), a = s.browser(), b = s.browser();
  assert.equal((await a('POST', '/signup', { email: ' Asha@Example.com ', password: PASS })).status, 200);
  assert.equal((await b('POST', '/signup', { email: 'bala@example.com', password: PASS })).status, 200);
  assert.equal((await a('GET', '/base')).data.email, 'asha@example.com');

  await a('POST', '/entries', { direction: 'out', amount: 12300, label: 'Asha only', date: DAY });
  const [entry] = (await a('GET', `/entries?day=${DAY}`)).data; assert.equal(entry.amount, 12300);
  const { key } = (await a('POST', '/phone-keys', { name: 'iPhone' })).data;
  assert.equal((await a('POST', '/dues', { person: 'Aman', amount: 5000, given_on: DAY })).status, 200);
  await a('POST', '/theme', { theme: 'paper' });

  // Bala's screens are empty.
  const base = (await b('GET', '/base')).data; assert.deepEqual(base.accounts, []); assert.equal(base.theme, 'classic');
  for (const p of ['/base', '/summary?month=2026-12', '/dues', '/todo', '/logs', '/imports', '/export.csv', '/entries?month=2026-12', '/phone-keys']) {
    const r = await b('GET', p); assert.equal(r.status, 200, p); assert.ok(!/Asha|Aman|12300|123\.00/.test(JSON.stringify(r.data)), p);
  }

  assert.equal((await b('GET', `/entries/${entry.id}`)).status, 404);

  // Knowing an id is not enough to change or delete anything.
  const [{ id: keyId }] = (await a('GET', '/phone-keys')).data;
  await b('PATCH', `/entries/${entry.id}`, { label: 'Changed' }); await b('DELETE', `/entries/${entry.id}`); await b('DELETE', `/phone-keys/${keyId}`);
  assert.equal((await a('GET', `/entries?day=${DAY}`)).data[0].label, 'Asha only');
  assert.equal((await a('GET', '/phone-keys')).data.length, 1);

  // Asha's phone fills only Asha's account, and Bala erasing leaves Asha's alone.
  assert.equal((await s.browser()('POST', '/sms', sms('250.00', '736512340001'), { authorization: `Bearer ${key}` })).status, 200);
  assert.equal((await a('GET', `/entries?day=${DAY}`)).data.length, 2); assert.deepEqual((await b('GET', `/entries?day=${DAY}`)).data, []);
  assert.equal((await b('POST', '/erase', { password: PASS })).status, 200);
  assert.equal((await a('GET', `/entries?day=${DAY}`)).data.length, 2);

  // Many requests at once from both stay in their own space.
  const mixed = await Promise.all(Array.from({ length: 30 }, (_, i) => (i % 2 ? a : b)('GET', `/entries?day=${DAY}`)));
  mixed.forEach((r, i) => assert.equal(r.data.length, i % 2 ? 2 : 0));
});

test('accounts: what is refused, and signing out everywhere touches only you', async (t) => {
  const s = await serve(t), a = s.browser(), a2 = s.browser(), b = s.browser();
  assert.equal((await a('POST', '/signup', { email: 'not an email', password: PASS })).status, 400);
  assert.equal((await a('POST', '/signup', { email: 'asha@example.com', password: 'short' })).status, 400);
  assert.equal((await a('POST', '/signup', { email: 'asha@example.com', password: PASS })).status, 200);
  assert.equal((await b('POST', '/signup', { email: 'ASHA@example.com', password: 'another long one' })).status, 409);
  assert.equal((await b('GET', '/base')).status, 401);
  const wrong = await b('POST', '/login', { email: 'asha@example.com', password: 'wrong password' }), nobody = await b('POST', '/login', { email: 'nobody@example.com', password: PASS });
  assert.deepEqual(wrong, nobody); assert.equal(wrong.status, 401);
  assert.equal((await b('POST', '/signup', { email: 'bala@example.com', password: PASS })).status, 200);
  assert.equal((await a2('POST', '/login', { email: 'asha@example.com', password: PASS })).status, 200);

  assert.equal((await a('POST', '/password', { password: 'wrong password', next: 'a brand new one' })).status, 403);
  assert.equal((await a('POST', '/password', { password: PASS, next: 'a brand new one' })).status, 200);
  assert.equal((await a2('GET', '/base')).status, 401); assert.equal((await a('GET', '/base')).status, 200);
  assert.equal((await a2('POST', '/login', { email: 'asha@example.com', password: PASS })).status, 401);
  assert.equal((await a2('POST', '/login', { email: 'asha@example.com', password: 'a brand new one' })).status, 200);
  await a('POST', '/logout', { everywhere: true });
  assert.equal((await a2('GET', '/base')).status, 401); assert.equal((await b('GET', '/base')).status, 200);

  const stored = JSON.stringify(await s.root.query('select * from diary.people')); assert.ok(!stored.includes(PASS) && !stored.includes('brand new'));
});

test('payments from before accounts wait for the old password, and the phone keeps working', async (t) => {
  const before = process.env.APP_PASSWORD; process.env.APP_PASSWORD = OLD;
  t.after(() => { if (before === undefined) delete process.env.APP_PASSWORD; else process.env.APP_PASSWORD = before; });
  const key = `rt_${'k'.repeat(43)}`;
  // The database exactly as the version without accounts left it.
  const first = `create table schema_steps (n int primary key, at timestamptz not null default now()); ${STEPS[0]}; insert into schema_steps (n) values (1);
    ${CATEGORIES.map((c, k) => `insert into categories (id, name, grp, icon, sort) values ('${c.id}', '${c.name.replaceAll("'", "''")}', '${c.grp}', '${c.icon}', ${k * 10});`).join('')}
    insert into entries (id, direction, amount, date, label) values ('11111111-1111-4111-8111-111111111111', 'out', 4200, '${DAY}', 'From before');
    insert into settings (key, value) values ('theme', '"paper"'), ('vapid', '{"publicKey":"old-public","privateKey":"old-private"}');
    insert into phone_keys (id, key_hash, name, received) values ('22222222-2222-4222-8222-222222222222', '${sha(key)}', 'iPhone', 2);`;
  const s = await serve(t, { first }), other = s.browser(), owner = s.browser(), phone = s.browser();

  // The phone goes on saving before the owner has made an account.
  assert.equal((await phone('POST', '/sms', sms('99.00', '736512340009'), { authorization: `Bearer ${key}` })).status, 200);

  // Someone new gets an empty account; a wrong password gets nothing, and an odd email can't take it.
  assert.equal((await other('POST', '/signup', { email: 'new@example.com', password: PASS })).status, 200);
  assert.deepEqual((await other('GET', `/entries?day=${DAY}`)).data, []);
  assert.equal((await owner('POST', '/login', { email: 'owner@example.com', password: 'a guess at it' })).status, 401);
  assert.equal((await owner('POST', '/login', { email: 'owner', password: OLD })).status, 400);
  assert.equal((await owner('POST', '/login', { email: 'new@example.com', password: OLD })).status, 401);
  assert.equal((await owner('GET', '/base')).status, 401);

  assert.equal((await owner('POST', '/login', { email: 'Owner@example.com', password: OLD })).status, 200);
  assert.deepEqual((await owner('GET', `/entries?day=${DAY}`)).data.map((e) => e.amount).sort((x, y) => x - y), [4200, 9900]);
  assert.equal((await owner('GET', '/base')).data.theme, 'paper');
  assert.equal((await owner('GET', '/phone-keys')).data[0].received, 3);
  assert.equal((await owner('GET', '/push-key')).data.key, 'old-public');
  assert.equal((await s.browser()('POST', '/login', { email: 'owner@example.com', password: OLD })).status, 200);
  // It can be taken only once.
  assert.equal((await s.browser()('POST', '/login', { email: 'late@example.com', password: OLD })).status, 401);
  const late = s.browser(); assert.equal((await late('POST', '/signup', { email: 'late@example.com', password: OLD })).status, 200);
  assert.deepEqual((await late('GET', `/entries?day=${DAY}`)).data, []);
});

test('forgot password: a code by email, once, for its owner only', async (t) => {
  const s = await serve(t), a = s.browser(), b = s.browser(), c = s.browser(), NEW = 'chosen after the code';
  await a('POST', '/signup', { email: 'asha@example.com', password: PASS }); await b('POST', '/signup', { email: 'bala@example.com', password: PASS });

  // An email without an account gets the same answer, and nothing is sent.
  const known = await c('POST', '/forgot', { email: 'Asha@example.com' }), unknown = await c('POST', '/forgot', { email: 'nobody@example.com' });
  assert.deepEqual(known, unknown); assert.equal(known.status, 200);
  assert.equal(s.sent.length, 1); assert.equal(s.sent[0].to, 'asha@example.com');
  const code = /\b(\d{6})\b/.exec(s.sent[0].text)[1], other = code === '000000' ? '000001' : '000000';
  assert.ok(!JSON.stringify(await s.root.query('select * from diary.resets')).includes(code));

  const use = (email, given, password = NEW) => c('POST', '/reset', { email, code: given, password });
  assert.equal((await use('asha@example.com', other)).status, 403);
  assert.equal((await use('bala@example.com', code)).status, 403); assert.equal((await use('asha@example.com', '')).status, 403);
  assert.equal((await use('asha@example.com', code, 'short')).status, 400);
  assert.equal((await use('asha@example.com', code)).status, 200);
  assert.equal((await c('GET', '/base')).data.email, 'asha@example.com');
  // Everyone who was signed in to that account is out, the old password is gone, and the code can't be used again.
  assert.equal((await a('GET', '/base')).status, 401); assert.equal((await b('GET', '/base')).status, 200);
  assert.equal((await a('POST', '/login', { email: 'asha@example.com', password: PASS })).status, 401); assert.equal((await a('POST', '/login', { email: 'asha@example.com', password: NEW })).status, 200);
  assert.equal((await use('asha@example.com', code)).status, 403);

  // Five wrong guesses at once use the code up, and so does time.
  await c('POST', '/forgot', { email: 'asha@example.com' }); const second = /\b(\d{6})\b/.exec(s.sent.at(-1).text)[1], wrong = second === '000000' ? '000001' : '000000';
  await Promise.all(Array.from({ length: 5 }, () => use('asha@example.com', wrong)));
  assert.equal((await use('asha@example.com', second)).status, 403);
  await c('POST', '/forgot', { email: 'asha@example.com' }); const third = /\b(\d{6})\b/.exec(s.sent.at(-1).text)[1];
  await s.root.query("update diary.resets set expires_at = now() - interval '1 second'");
  assert.equal((await use('asha@example.com', third)).status, 403);

  // Nobody can flood an inbox.
  const codes = []; for (let i = 0; i < 3; i++) codes.push((await s.browser()('POST', '/forgot', { email: 'asha@example.com' })).status);
  assert.deepEqual(codes, [200, 429, 429]);
});
