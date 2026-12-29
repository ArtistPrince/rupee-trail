// A small Postgres that runs inside Node, for the tests and the demo. Vercel never loads this file.
import { PGlite } from '@electric-sql/pglite';
import { prepare } from './db.js';

/** `first` is SQL to run before the app sees the database, so a test can start from an older version. */
export async function connectLite({ first } = {}) {
  const lite = new PGlite();
  if (first) await lite.exec(first);
  const wrap = (c) => ({ query: async (t, p) => (await c.query(t, p)).rows, exec: (t) => c.exec(t) });
  return prepare({
    query: wrap(lite).query,
    tx: (fn, space) => lite.transaction(async (t) => { if (space) { if (!/^(public|u_[0-9a-f]{32})$/.test(space)) throw new Error('Not a space'); await t.exec(`set local search_path to "${space}"`); } return fn(wrap(t)); }),
    close: () => lite.close(),
  });
}
