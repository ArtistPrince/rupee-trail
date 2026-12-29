import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { addPerson, spaceOf } from './db.js';

export const sha = (t) => createHash('sha256').update(String(t)).digest('hex');
const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const DAYS = 60, SHORTEST = 10;

// ---- Passwords: only a salted scrypt hash is kept ----
const stretch = (password, salt) => new Promise((ok, no) => { scrypt(password, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))); });
export async function hashOf(password) { const salt = randomBytes(16); return `${salt.toString('hex')}:${(await stretch(password, salt)).toString('hex')}`; }
const NOBODY = `${'0'.repeat(32)}:${'0'.repeat(64)}`;
/** An unknown email takes as long as a wrong password, so the wait doesn't tell which it was. */
async function matches(given, pass) {
  const [salt, key] = (pass || NOBODY).split(':');
  const same = timingSafeEqual(await stretch(String(given ?? '').slice(0, 200), Buffer.from(salt, 'hex')), Buffer.from(key, 'hex'));
  return same && Boolean(pass);
}
function newPassword(v) {
  const s = String(v ?? '');
  if (s.length < SHORTEST) throw bad(`Choose a password with at least ${SHORTEST} characters.`);
  if (s.length > 200) throw bad('That password is too long.');
  return s;
}
const emailOf = (v) => String(v ?? '').normalize('NFKC').trim().toLowerCase().slice(0, 254);
function realEmail(v) { const e = emailOf(v); if (!/^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>.]{2,}$/.test(e)) throw bad('Enter a full email address.'); return e; }

// ---- Limits. A try is written down before the password is checked, so many at once don't slip through ----
// Vercel sets x-forwarded-for itself and overwrites anything the caller sent.
const caller = (req) => sha(String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim()).slice(0, 24);
async function attempt(root, kind, who, most, everyone, span, message) {
  await root.query("delete from diary.tries where at < now() - interval '1 day'");
  const id = randomUUID();
  await root.query('insert into diary.tries (id, kind, who) values ($1,$2,$3)', [id, kind, who]);
  const [t] = await root.query('select count(*) filter (where who = $2)::int as mine, count(*)::int as everyone from diary.tries where kind = $1 and at > now() - $3::interval', [kind, who, span]);
  if (t.mine > most || t.everyone > everyone) throw bad(message, 429);
}
const WAIT = 'Too many wrong tries. Wait 15 minutes, then try again.';

// ---- Staying signed in ----
const cookie = (req) => /(?:^|;\s*)rt=([A-Za-z0-9_-]{43})/.exec(req.headers.cookie || '')?.[1];
const setCookie = (req, res, value, age) => {
  const secure = req.headers['x-forwarded-proto'] === 'https' || process.env.VERCEL ? '; Secure' : '';
  res.setHeader('Set-Cookie', `rt=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`);
};
async function enter(root, req, res, person) {
  await root.query('delete from diary.sessions where expires_at < now()');
  const token = randomBytes(32).toString('base64url');
  const ua = String(req.headers['user-agent'] || '');
  const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : /Mac OS/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows laptop' : 'Browser';
  await root.query(`insert into diary.sessions (token_hash, person_id, expires_at, device) values ($1, $2, now() + interval '${DAYS} days', $3)`, [sha(token), person.id, device]);
  setCookie(req, res, token, DAYS * 86400);
  return { ok: true };
}

export async function login(root, req, res) {
  const who = caller(req), email = emailOf(req.body?.email);
  await attempt(root, 'login', who, 6, 300, '15 minutes', WAIT);
  await attempt(root, 'email', sha(email).slice(0, 24), 20, 2000, '15 minutes', WAIT);
  const [p] = await root.query('select id, pass from diary.people where email = $1', [email]);
  if (!(await matches(req.body?.password, p?.pass))) throw bad('That email or password is not right.', 401);
  await root.query("delete from diary.tries where kind = 'login' and who = $1", [who]);
  return enter(root, req, res, p);
}

/** Payments from before there were accounts, until their owner takes them. */
export const waitingSpace = async (root) => (await root.query("select id, space from diary.people where space = 'public' and email is null"))[0] || null;

/** Makes an account. With the password the app had before there were accounts, it also takes over the payments from then. */
export async function signUp(root, req, res) {
  const email = realEmail(req.body?.email), password = newPassword(req.body?.password), who = caller(req);
  if (req.body?.old) {
    await attempt(root, 'old', who, 6, 60, '15 minutes', WAIT);
    const before = process.env.APP_PASSWORD || '';
    if (!before || !timingSafeEqual(Buffer.from(sha(req.body.old)), Buffer.from(sha(before)))) throw bad('The old app password is not right.', 403);
    const pass = await hashOf(password);
    if ((await root.query('select 1 from diary.people where email = $1', [email])).length) throw bad('There is already an account with this email. Use another email for your old payments.', 409);
    const [p] = await root.query("update diary.people set email = $1, pass = $2 where space = 'public' and email is null returning id", [email, pass]);
    if (!p) throw bad('The old payments already belong to an account. Sign in to it.', 409);
    return enter(root, req, res, p);
  }
  await attempt(root, 'signup', who, 5, 50, '1 hour', 'Too many new accounts from here. Try again in an hour.');
  const p = await addPerson(root, { email, pass: await hashOf(password) });
  if (!p) throw bad('There is already an account with this email. Sign in instead.', 409);
  return enter(root, req, res, p);
}

export async function signedIn(root, req) {
  const token = cookie(req);
  if (!token) return null;
  return (await root.query('select p.id, p.email, p.space from diary.sessions s join diary.people p on p.id = s.person_id where s.token_hash = $1 and s.expires_at > now()', [sha(token)]))[0] || null;
}
export async function logout(db, req, res, everywhere) {
  if (everywhere) { await db.root.query('delete from diary.sessions where person_id = $1', [db.person]); await db.query('delete from push_devices'); }
  else if (cookie(req)) await db.root.query('delete from diary.sessions where token_hash = $1', [sha(cookie(req))]);
  setCookie(req, res, '', 0);
  res.json({ ok: true });
}
export async function checkPassword(db, given) {
  await attempt(db.root, 'check', db.person, 10, 1000, '15 minutes', WAIT);
  const [p] = await db.root.query('select pass from diary.people where id = $1', [db.person]);
  if (!(await matches(given, p?.pass))) throw bad('That password is not right.', 403);
  await db.root.query("delete from diary.tries where kind = 'check' and who = $1", [db.person]);
}
/** Every other device is signed out, in case someone else knew the old one. */
export async function changePassword(db, req) {
  const next = newPassword(req.body?.next);
  await checkPassword(db, req.body?.password);
  await db.root.query('update diary.people set pass = $2 where id = $1', [db.person, await hashOf(next)]);
  await db.root.query('delete from diary.sessions where person_id = $1 and token_hash <> $2', [db.person, sha(cookie(req) || '')]);
  return { ok: true };
}

/** The phone's key. It can only hand in messages to its owner's space; it can't read anything back. */
export const newPhoneKey = () => `rt_${randomBytes(32).toString('base64url')}`;
export async function phoneKey(root, req) {
  const given = /^Bearer\s+(rt_[A-Za-z0-9_-]{43})$/.exec(String(req.headers.authorization || '').trim())?.[1];
  if (!given) return null;
  const [k] = await root.query('select k.id, p.id as person_id, p.space from diary.phone_keys k join diary.people p on p.id = k.person_id where k.key_hash = $1', [sha(given)]);
  return k ? { id: k.id, db: await spaceOf(root, { id: k.person_id, space: k.space }) } : null;
}
