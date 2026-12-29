import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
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

/** Before there were accounts, the app had one password, APP_PASSWORD. The first person to give it with their email becomes the owner of the payments from then, and keeps it as their password. */
async function firstOwner(root, email, given) {
  const before = process.env.APP_PASSWORD || '';
  if (!before || !timingSafeEqual(Buffer.from(sha(given ?? '')), Buffer.from(sha(before)))) return null;
  if (!(await root.query("select 1 from diary.people where space = 'public' and email is null")).length) return null;
  const pass = await hashOf(before), address = realEmail(email);
  return (await root.query("update diary.people set email = $1, pass = $2 where space = 'public' and email is null and not exists (select 1 from diary.people where email = $1) returning id", [address, pass]))[0] || null;
}

export async function login(root, req, res) {
  const who = caller(req), email = emailOf(req.body?.email);
  await attempt(root, 'login', who, 6, 300, '15 minutes', WAIT);
  await attempt(root, 'email', sha(email).slice(0, 24), 20, 2000, '15 minutes', WAIT);
  let [p] = await root.query('select id, pass from diary.people where email = $1', [email]);
  const right = await matches(req.body?.password, p?.pass);
  if (!p) p = await firstOwner(root, email, req.body?.password);
  else if (!right) p = null;
  if (!p) throw bad('That email or password is not right.', 401);
  await root.query("delete from diary.tries where kind = 'login' and who = $1", [who]);
  return enter(root, req, res, p);
}

/** Makes an account with an empty space. */
export async function signUp(root, req, res) {
  const email = realEmail(req.body?.email), password = newPassword(req.body?.password), who = caller(req);
  await attempt(root, 'signup', who, 5, 50, '1 hour', 'Too many new accounts from here. Try again in an hour.');
  // The owner may pick Sign up by mistake. Their old password still brings them to their own payments.
  const p = await firstOwner(root, email, password) || await addPerson(root, { email, pass: await hashOf(password) });
  if (!p) throw bad('There is already an account with this email. Sign in instead.', 409);
  return enter(root, req, res, p);
}

// ---- Forgot password: a code by email, good for 15 minutes, 5 guesses and one use ----
/** The answer is the same whether or not the email has an account. */
export async function forgot(root, req, send) {
  const email = realEmail(req.body?.email), SLOW = 'You have asked for several codes. Wait an hour, then try again.';
  await attempt(root, 'forgot', caller(req), 6, 100, '1 hour', SLOW);
  await attempt(root, 'forgot-email', sha(email).slice(0, 24), 4, 100, '1 hour', SLOW);
  const [p] = await root.query('select id from diary.people where email = $1', [email]);
  if (p) {
    const code = String(randomInt(1000000)).padStart(6, '0');
    await root.query("insert into diary.resets (person_id, code, expires_at) values ($1, $2, now() + interval '15 minutes') on conflict (person_id) do update set code = excluded.code, tries = 0, expires_at = excluded.expires_at", [p.id, await hashOf(code)]);
    try {
      await send({ to: email, subject: `${code} is your My Expense Diary code`, text: `Your code is ${code}\n\nEnter it in My Expense Diary to choose a new password. It works for 15 minutes.\n\nIf you didn't ask for this, you can ignore this email. Your password stays the same. Don't share the code with anyone.` });
    } catch (e) { console.error('mail', e.code || e.name, e.responseCode || ''); throw bad('The email could not be sent. Try again in a few minutes.', 503); }
  }
  return { ok: true };
}
export async function reset(root, req, res) {
  const next = newPassword(req.body?.password), email = emailOf(req.body?.email);
  await attempt(root, 'reset', caller(req), 15, 300, '15 minutes', WAIT);
  // The guess is counted before it is checked, so many at once don't get extra tries.
  const [r] = await root.query('update diary.resets r set tries = tries + 1 from diary.people p where p.id = r.person_id and p.email = $1 and r.expires_at > now() and r.tries < 5 returning r.person_id as id, r.code', [email]);
  if (!(await matches(String(req.body?.code ?? '').replace(/\s/g, ''), r?.code))) throw bad('That code is not right, or it has run out. You can ask for a new one.', 403);
  if (!(await root.query('delete from diary.resets where person_id = $1 and code = $2 returning person_id', [r.id, r.code])).length) throw bad('That code is used. Ask for a new one.', 403);
  await root.query('update diary.people set pass = $2 where id = $1', [r.id, await hashOf(next)]);
  await root.query('delete from diary.sessions where person_id = $1', [r.id]);
  return enter(root, req, res, r);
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
  await db.root.query('delete from diary.resets where person_id = $1', [db.person]);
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
