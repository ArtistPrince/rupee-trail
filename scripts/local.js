// Runs the whole app on this computer.
//   npm run demo   made-up payments in a database that vanishes when you stop it
//   npm start      your own database, from DATABASE_URL in .env
import express from 'express';
import { existsSync, readFileSync } from 'node:fs';
import { createApp } from '../server/app.js';
import { connect } from '../server/db.js';

const demo = process.argv.includes('--demo');
if (!demo && existsSync('.env')) process.loadEnvFile('.env');
let db = null;
const getDb = async () => (db ||= demo ? (await import('../server/lite.js')).connectLite() : connect(process.env.DATABASE_URL));
if (demo) {
  const { fill } = await import('./sample.js'), { addPerson, spaceOf } = await import('../server/db.js'), { hashOf } = await import('../server/auth.js');
  const root = await getDb();
  await fill(await spaceOf(root, await addPerson(root, { email: 'demo@example.com', pass: await hashOf('demo-password') })));
}

const { headers } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)));
const web = express();
// The same safety headers as on Vercel. The https-only one is left out because this runs on http.
web.use((req, res, next) => { for (const h of headers[0].headers) if (h.key !== 'Strict-Transport-Security') res.setHeader(h.key, h.value); next(); });
const api = createApp(getDb);
web.use((req, res, next) => (req.path.startsWith('/api/') ? api(req, res, next) : next()));
web.use(express.static('dist'));
web.use((req, res) => res.sendFile('index.html', { root: 'dist' }));
const port = Number(process.env.PORT || 4310);
web.listen(port, '127.0.0.1', () => console.log(`My Expense Diary: http://localhost:${port}${demo ? '   demo@example.com, demo-password' : ''}`));
