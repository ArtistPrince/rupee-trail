// Vercel can hand a function a request whose body it has already read. Both shapes must work.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp } from '../server/app.js';
import { connectLite } from '../server/lite.js';

test('works when the host has already read and parsed the body', async () => {
  process.env.APP_PASSWORD ||= 'correct horse battery';
  const db = await connectLite(), app = createApp(async () => db);
  const server = createServer(async (req, res) => {
    const parts = []; for await (const p of req) parts.push(p);
    const raw = Buffer.concat(parts), type = req.headers['content-type'] || '';
    Object.defineProperty(req, 'body', { configurable: true, enumerable: true, writable: true, value: !raw.length ? undefined : type.includes('json') ? JSON.parse(raw) : raw.toString() });
    app(req, res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`, h = { 'content-type': 'application/json', 'x-rupee-trail': '1' };
  const send = async (path, body, more = {}) => { const r = await fetch(base + path, { method: 'POST', headers: { ...h, ...more }, body: JSON.stringify(body) }); return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], data: await r.json() }; };
  const { status, cookie } = await send('/api/login', { password: process.env.APP_PASSWORD });
  assert.equal(status, 200);
  const { data: { key } } = await send('/api/phone-keys', { name: 'iPhone' }, { cookie });
  const sms = await send('/api/sms', { message: 'Rs.250.00 debited from A/c XX4821 on 05-12-26 to VPA swiggy@ybl. UPI Ref 736512340001. -PNB', sender: 'AD-PNBSMS' }, { authorization: `Bearer ${key}` });
  assert.equal(sms.status, 200);
  const list = await fetch(`${base}/api/entries?month=2026-12`, { headers: { cookie } }).then((r) => r.json());
  assert.equal(list.length, 1); assert.equal(list[0].amount, 25000); assert.equal(list[0].label, 'Swiggy');
  server.close(); await db.close();
});
