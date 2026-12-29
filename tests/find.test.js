import test from 'node:test';
import assert from 'node:assert/strict';
import { findPayments } from '../shared/find.js';

const cats = [{ id: 'food', name: 'Food and eating out' }, { id: 'cabs', name: 'Cabs, bus and metro' }];
const p = (id, rupees, o = {}) => ({ id, amount: rupees * 100, remaining: rupees * 100, label: null, payee: null, vpa: null, note: null, ref: null, category_id: null, ...o });
const list = [p('a', 500, { label: 'Swiggy', category_id: 'food' }), p('b', 50, { label: 'Tea', note: 'with Rohit', category_id: 'food' }), p('c', 150, { payee: 'RAPIDO', vpa: '5000012345@ybl', category_id: 'cabs' }), p('d', 1952.5, { ref: '600000000050' }), { ...p('e', 900), remaining: 5000 }];
const ids = (text) => findPayments(list, text, cats).map((e) => e.id).join('');

test('payments are found by name, note, category or amount', () => {
  assert.equal(ids('  '), 'abcde');
  assert.equal(ids('swig'), 'a'); assert.equal(ids('rapido'), 'c'); assert.equal(ids('ROHIT'), 'b');
  assert.equal(ids('food'), 'ab'); assert.equal(ids('food tea'), 'b'); assert.equal(ids('metro'), 'c'); assert.equal(ids('zzz'), '');
  assert.equal(ids('50'), 'bea', 'exact amounts come first, what is left of a payment included, and ₹150 and phone numbers stay out');
  for (const t of ['1952', '1,952', '₹1,952.50', 'Rs. 1952.5']) assert.equal(ids(t), 'd', t);
  assert.equal(ids('600000000050'), 'd');
});
