import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSms } from '../shared/sms.js';
import { autoLabel } from '../shared/labels.js';

// Every message here is made up, written in the wording banks are known to use.
const at = new Date('2026-12-12T13:45:00Z'); // 7:15 pm in India
const read = (t, sender) => parseSms(t, { receivedAt: at, sender });
const cases = [
  ['PNB UPI debit', 'A/c XX1234 debited INR 120.00 Dt 12-12-26 19:10:11 thru UPI:512345678901.Bal INR 5432.10 Not u?Fwd this SMS to 9264092640 to block UPI.Download PNB ONE-PNB', 'VM-PNBSMS-S',
    { amount: 12000, direction: 'out', date: '2026-12-12', time: '19:10', ref: '512345678901', bank: 'PNB', last4: '1234', balance: 543210, payee: null }],
  ['PNB UPI credit', 'Ac XXXXXXXX00001234 Credited with Rs.500.00 , 12-12-2026 10:11:12 thru UPI/512345678902 From RAHUL SHARMA/. Aval Bal 5932.10 CR -PNB', null,
    { amount: 50000, direction: 'in', time: '10:11', ref: '512345678902', bank: 'PNB', last4: '1234', payee: 'RAHUL SHARMA', balance: 593210 }],
  ['PNB credit, "by name thru UPI"', 'Dear Customer, your A/c X1234 is credited by INR 250 on 12-12-26 by ANITA VERMA thru UPI:512345678903.Bal INR 6182.10-PNB', null,
    { amount: 25000, direction: 'in', payee: 'ANITA VERMA', bank: 'PNB' }],
  ['PNB credit card', 'PNB Credit Card 4321 debited with Rs.270 [CODE:VG9918] at swiggy.pay@mbk on 04-12-2026 20:44 through UPI: 627768901810 Avl limit Rs. 48882.5. -PNB', null,
    { amount: 27000, direction: 'out', date: '2026-12-04', time: '20:44', ref: '627768901810', last4: '4321', accountKind: 'card', vpa: 'swiggy.pay@mbk' }],
  ['PNB card bill received', 'Thank you Rs.668.79/- has been received as payment towards your PNB credit card  XX4321 via Online Payment. Your available credit limit is Rs.50000. - PNB', null,
    { amount: 66879, direction: 'in', accountKind: 'card' }],
  ['PNB ATM', 'A/c XX1234 debited INR 2000.00 Dt 11-12-26 18:02 ATM withdrawal at PNB LUCKNOW.Bal INR 3432.10-PNB', null, { amount: 200000, direction: 'out', channel: 'ATM', hint: 'atm' }],
  ['SBI UPI, no rupee sign', 'Dear UPI user A/C X1001 debited by 305.0 on date 08Dec26 trf to AAHARA CAFE Refno 100000000001 If not u? call-18001234567 for other services-9223766666-SBI', null,
    { amount: 30500, direction: 'out', date: '2026-12-08', time: null, ref: '100000000001', bank: 'SBI', last4: '1001', payee: 'AAHARA CAFE' }],
  ['ICICI UPI debit', 'ICICI Bank Acct XX123 debited for Rs 250.00 on 11-Dec-26; SWIGGY credited. UPI:600000000001. Call 18002662 for dispute.', null,
    { amount: 25000, direction: 'out', last4: '123', bank: 'ICICI', payee: 'SWIGGY', ref: '600000000001' }],
  ['HDFC sent', 'Sent Rs.120.00\nFrom HDFC Bank A/C *5678\nTo ZOMATO LIMITED\nOn 12/12/26\nRef 612345678901\nNot You?\nCall 18002586161/SMS BLOCK UPI to 7308080808', null,
    { amount: 12000, direction: 'out', last4: '5678', bank: 'HDFC', payee: 'ZOMATO', ref: '612345678901' }],
  ['Axis', 'INR 99.00 debited\nA/c no. XX9012\n12-12-26, 18:15:12\nUPI/P2M/712345678901/BLINKIT\nNot you? SMS BLOCKUPI Cust ID to 919951860002\nAxis Bank', null,
    { amount: 9900, direction: 'out', time: '18:15', last4: '9012', bank: 'AXIS', payee: 'BLINKIT' }],
  ['Kotak', 'Sent Rs.45.00 from Kotak Bank AC X7788 to rapido.bike@ybl on 12-12-26.UPI Ref 812345678901. Not you, https://kotak.com/KBANKT/Fraud', null,
    { amount: 4500, direction: 'out', bank: 'KOTAK', last4: '7788', vpa: 'rapido.bike@ybl' }],
  ['Bank of Baroda', 'Rs.120.00 Dr. from A/C XXXXXX3456 and Cr. to chai.shop@ybl. Ref:912345678901. AvlBal:Rs5000.00(2026:12:12 13:10:11). Not you? Call 18005700-BOB', null,
    { amount: 12000, direction: 'out', bank: 'BOB', last4: '3456', ref: '912345678901' }],
  ['Refund', 'Dear Customer, Refund of Rs.349.00 from MYNTRA has been credited to your A/c XX1234 on 10-12-26. UPI Ref 512345678999 -PNB', null,
    { amount: 34900, direction: 'in', isRefund: true, payee: 'MYNTRA' }],
  ['Reversal', 'Rs 500.00 debited from A/c XX1234 on 12-12-26 has been reversed. Ref 512345678111 -PNB', null, { amount: 50000, direction: 'in', isRefund: true }],
  ['NEFT salary', 'Your A/c XX1234 is credited with INR 45,000.00 on 01-12-26 by NEFT from ACME SOFTWARE PVT LTD Ref HDFCN52026120112345678 SALARY. Bal INR 46,200.00 -PNB', null,
    { amount: 4500000, direction: 'in', date: '2026-12-01', hint: 'salary', payee: 'ACME SOFTWARE' }],
];
for (const [name, text, sender, want] of cases) {
  test(`reads: ${name}`, () => {
    const got = read(text, sender);
    assert.equal(got.kind, 'payment', JSON.stringify(got));
    for (const [k, v] of Object.entries(want)) assert.deepEqual(got[k], v, `${k}: ${JSON.stringify(got)}`);
  });
}

const never = [
  '482913 is your OTP for transaction of Rs 500.00 on A/c XX1234. Do not share it with anyone -PNB',
  'OTP for UPI registration is 482913. Never share. PNB',
  'Your OTP is 4829 to pay Rs.1,200 debited from A/c XX1234 at Amazon',
  'UPI txn of Rs 200 from A/c XX1234 failed. Ref 512345678901. Amount not debited -PNB',
  'Rs 649.00 will be debited from A/c XX1234 on 15-12-26 for NETFLIX mandate -PNB',
  'Your credit card bill of Rs 5,400 is due on 18-12-26. Total amount due Rs 5,400 Card XX4321',
  'Congratulations! Personal loan offer of Rs 5,00,000 credited instantly in your account. Apply now',
  'bhai Rs. 500 maine tere account me credited kar diye',
  'Hey, are you free for two hours? I paid Rs 200 for the cab',
  'ZOMATO has requested Rs 250 on UPI. On approval, Rs 250 will be debited from your A/c XX1234',
  'Your SIP mandate of Rs 5000 has been registered for A/c XX1234',
  'Get Rs.100 cashback up to Rs 500 on recharge. Offer valid till Sunday',
];
for (const t of never) test(`ignores: ${t.slice(0, 44)}`, () => assert.equal(read(t).kind, 'ignore', JSON.stringify(read(t))));

test('two shops in one second keep their own reference', () => {
  assert.notEqual(read(cases[0][1]).ref, read(cases[0][1].replace('8901', '8902')).ref);
});
test('labels', () => {
  const l = (o) => autoLabel({ direction: 'out', ...o });
  assert.deepEqual(l({ payee: 'SWIGGY' }), { label: 'Swiggy', category: 'food' });
  assert.deepEqual(l({ vpa: 'zomato-order@ptybl' }), { label: 'Zomato', category: 'food' });
  assert.deepEqual(l({ payee: 'BLINK COMMERCE PVT LTD' }), { label: 'Blinkit', category: 'groceries' });
  assert.deepEqual(l({ vpa: 'rapido.bike@ybl' }), { label: 'Rapido', category: 'travel' });
  assert.deepEqual(l({ payee: 'RAMESH KUMAR' }), { label: 'Ramesh Kumar', category: null });
  assert.deepEqual(l({ vpa: '9876543210@ybl' }), { label: null, category: null });
  assert.deepEqual(l({ narration: 'ATM withdrawal' }), { label: 'Cash withdrawal', category: 'cash' });
  assert.deepEqual(autoLabel({ direction: 'in', payee: 'MYNTRA', isRefund: true }), { label: 'Myntra', category: 'shopping' });
  assert.equal(autoLabel({ direction: 'in', payee: 'ACME', narration: 'salary' }).category, 'salary');
});
