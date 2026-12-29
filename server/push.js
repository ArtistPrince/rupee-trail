import * as webpush from 'web-push';
import { remindersFor } from './dues.js';

// The key pair that proves notifications come from this app is made once and kept in the database. Everyone shares it.
async function vapid({ root }) {
  const [row] = await root.query("select value from diary.settings where key = 'vapid'");
  if (row) return row.value;
  await root.query("insert into diary.settings (key, value) values ('vapid', $1::jsonb) on conflict do nothing", [JSON.stringify(webpush.generateVAPIDKeys())]);
  return (await root.query("select value from diary.settings where key = 'vapid'"))[0].value;
}
export const publicKey = async (db) => (await vapid(db)).publicKey;

// Notifications may only go to the push services browsers really use.
const PUSH_HOSTS = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
export function goodEndpoint(url) { try { const u = new URL(url); return u.protocol === 'https:' && PUSH_HOSTS.test(u.hostname); } catch { return false; } }

export async function push(db, message, send = webpush.sendNotification) {
  const keys = await vapid(db);
  const devices = await db.query('select * from push_devices');
  const subject = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://example.com';
  let ok = 0;
  await Promise.all(devices.map(async (d) => {
    try {
      await send({ endpoint: d.endpoint, keys: d.keys }, JSON.stringify(message), { TTL: 86400, vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey } });
      ok++;
    } catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await db.query('delete from push_devices where endpoint = $1', [d.endpoint]); }
  }));
  return ok;
}

/** Runs once a day. Safe to call again: a reminder already recorded in `sent` is skipped. */
export async function dailyReminders(db, today, send) {
  let count = 0;
  for (const r of await remindersFor(db, today)) {
    const fresh = await db.query('insert into sent (key, title, body) values ($1,$2,$3) on conflict do nothing returning key', [r.key, r.title, r.body]);
    if (fresh.length) { await push(db, { title: r.title, body: r.body, url: r.url }, send); count++; }
  }
  return count;
}
