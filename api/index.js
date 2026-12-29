// Vercel runs this one function for every /api address. The connection is kept between calls.
import { createApp } from '../server/app.js';
import { connect } from '../server/db.js';

let db = null;
const getDb = () => (db ||= connect(process.env.DATABASE_URL).catch((e) => { db = null; throw e; }));
export default createApp(getDb);
