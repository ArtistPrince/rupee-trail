import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as XLSX from '@e965/xlsx';
import { readStatement } from '../shared/files.js';

const dir = new URL('./files/', import.meta.url);
const truth = JSON.parse(readFileSync(new URL('truth.json', dir)));
const read = (name, password) => readStatement(new Uint8Array(readFileSync(new URL(name, dir))), name, password, { pdfjs, loadXlsx: async () => XLSX });
const key = (r) => [r.date, r.amount, r.direction, r.balance, r.ref];

for (const [name, bank, last4, password] of [['pnb-withdrawal-deposit.pdf', 'PNB', '1234'], ['pnb-locked.pdf', 'PNB', '1234', 'SAMPLE123'], ['hdfc-style.pdf', 'HDFC', '5678'], ['sbi-style.pdf', 'SBI', '9012'], ['pnb.xls', 'PNB', '1234'], ['real-dates.xlsx', 'PNB', '1234'], ['locked.xlsx', 'PNB', '1234', 'SAMPLE123'], ['sbi-text.xls', 'SBI', '9012']]) {
  test(`${name}: every row, amount, direction, balance and reference`, async () => {
    const r = await read(name, password);
    assert.equal(r.kind, 'bank'); assert.equal(r.bank, bank); assert.equal(r.last4, last4);
    const got = r.rows.map(key), want = name === 'pnb.xls' ? [...truth].reverse() : truth;
    assert.equal(got.length, want.length);
    got.forEach((g, i) => assert.deepEqual(g, want[i], JSON.stringify(r.rows[i])));
    assert.equal(r.proof.checked, truth.length - 1); assert.deepEqual(r.proof.wrong, []);
    assert.equal(r.unsure, 0);
    const sw = r.rows.find((x) => /swiggy/i.test(x.narration.replace(/\s/g, '')));
    assert.match(sw.payee || sw.vpa, /swiggy/i);
  });
}
for (const name of ['phonepe.pdf', 'gpay.pdf', 'paytm.pdf', 'paytm.xlsx']) {
  test(`${name}: every payment, with its reference and time`, async () => {
    const r = await read(name);
    assert.equal(r.kind, 'app');
    assert.deepEqual(r.rows.map((x) => [x.date, x.amount, x.direction, x.ref]), truth.filter((t) => t[4]).map((t) => [t[0], t[1], t[2], t[4]]));
    assert.ok(r.rows.every((x) => x.time && x.payee), JSON.stringify(r.rows.find((x) => !x.time || !x.payee)));
    assert.ok(r.rows.every((x) => x.last4 && '1234'.endsWith(x.last4)), JSON.stringify(r.rows[0]));
  });
}
test('locked files say so, and a wrong password is refused', async () => {
  for (const f of ['pnb-locked.pdf', 'locked.xlsx']) { await assert.rejects(read(f), { code: 'PASSWORD_NEEDED' }); await assert.rejects(read(f, 'nope'), { code: 'PASSWORD' }); }
});
test('a scanned page is recognised', async () => assert.equal((await read('scan.pdf')).kind, 'scan'));
