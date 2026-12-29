// A small Postgres that runs inside Node, for the tests and the demo. Vercel never loads this file.
import { PGlite } from '@electric-sql/pglite';
import { prepare } from './db.js';

export async function connectLite(dir) {
  const lite = new PGlite(dir);
  const wrap = (c) => ({ query: async (t, p) => (await c.query(t, p)).rows, exec: (t) => c.exec(t) });
  return prepare({ ...wrap(lite), tx: (fn) => lite.transaction((t) => fn(wrap(t))), close: () => lite.close() });
}

