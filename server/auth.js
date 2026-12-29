import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const sha = (t) => createHash('sha256').update(String(t)).digest('hex');
const DAYS = 60;

export function passwordProblem() {
  const p = process.env.APP_PASSWORD || '';
  if (!p) return 'APP_PASSWORD is not set';
  if (p.length < 12) return 'APP_PASSWORD must be at least 12 characters';
  return null;
}
let cache = null;
function derived() {
  const p = process.env.APP_PASSWORD;
  if (cache?.p !== p) cache = { p, key: scryptSync(p, 'rupee-trail-login', 32) };
  return cache.key;
}
const samePassword = (given) => timingSafeEqual(scryptSync(String(given).slice(0, 200), 'rupee-trail-login', 32), derived());
// Sessions are tied to the password, so changing the password signs every device out.
const sessionHash = (token) => createHmac('sha256', derived()).update(token).digest('hex');

const cookie = (req) => /(?:^|;\s*)rt=([A-Za-z0-9_-]{43})/.exec(req.headers.cookie || '')?.[1];
const setCookie = (req, res, value, age) => {
  const secure = req.headers['x-forwarded-proto'] === 'https' || process.env.VERCEL ? '; Secure' : '';
  res.setHeader('Set-Cookie', `rt=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`);
};
// Vercel sets x-forwarded-for itself and overwrites anything the caller sent.
const caller = (req) => sha(String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim()).slice(0, 24);

export async function login(db, req, res) {
  const who = caller(req);
  await db.query("delete from login_tries where at < now() - interval '1 day'");
  const [t] = await db.query("select count(*) filter (where who = $1 and at > now() - interval '15 minutes')::int as mine, count(*) filter (where at > now() - interval '1 hour')::int as everyone from login_tries", [who]);
  if (t.mine >= 6 || t.everyone >= 60) return res.status(429).json({ error: 'Too many wrong tries. Wait 15 minutes, then try again.' });
  if (!samePassword(req.body?.password || '')) {
    await db.query('insert into login_tries (who) values ($1)', [who]);
    return res.status(401).json({ error: 'That password is not right.' });
  }
  await db.query('delete from login_tries where who = $1', [who]);
  await db.query('delete from sessions where expires_at < now()');
  const token = randomBytes(32).toString('base64url');
  const ua = String(req.headers['user-agent'] || '');
  const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : /Mac OS/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows laptop' : 'Browser';
  await db.query(`insert into sessions (token_hash, expires_at, device) values ($1, now() + interval '${DAYS} days', $2)`, [sessionHash(token), device]);
  setCookie(req, res, token, DAYS * 86400);
  res.json({ ok: true });
}
export async function signedIn(db, req) {
  const token = cookie(req);
  if (!token || passwordProblem()) return false;
  const rows = await db.query('select 1 from sessions where token_hash = $1 and expires_at > now()', [sessionHash(token)]);
  return rows.length === 1;
}
export async function logout(db, req, res, everywhere) {
  if (everywhere) await db.query('delete from sessions');
  else if (cookie(req)) await db.query('delete from sessions where token_hash = $1', [sessionHash(cookie(req))]);
  setCookie(req, res, '', 0);
  res.json({ ok: true });
}
export const checkPassword = (given) => samePassword(given || '');

/** The iPhone's key. It can only hand in messages; it can't read anything back. */
export const newPhoneKey = () => `rt_${randomBytes(32).toString('base64url')}`;
export async function phoneKey(db, req) {
  const given = /^Bearer\s+(rt_[A-Za-z0-9_-]{43})$/.exec(String(req.headers.authorization || '').trim())?.[1];
  if (!given) return null;
  return (await db.query('select id from phone_keys where key_hash = $1', [sha(given)]))[0] || null;
}
