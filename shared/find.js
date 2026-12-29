/** Looks through payments by name, note, category or amount. An amount matches from its first digit, so 50 finds ₹50 and ₹500 but not ₹150. */
export function findPayments(list, text, categories) {
  const ask = text.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!ask) return list;
  const names = new Map(categories.map((c) => [c.id, c.name.toLowerCase()]));
  const digits = ask.replace(/^(?:₹|rs\.?|inr)\s*/, '').replace(/[,\s]/g, ''), number = /^\d+(?:\.\d{0,2})?$/.test(digits);
  const has = (e, word, more = []) => [e.label, e.payee, e.note, names.get(e.category_id), ...more].some((x) => x?.toLowerCase().includes(word));
  if (!number) { const words = ask.split(' '); return list.filter((e) => words.every((w) => has(e, w, [e.vpa]))); }
  const paise = Math.round(Number(digits) * 100), amounts = (e) => [e.amount, e.remaining];
  // A UPI ID is often a phone number, so digits don't look there. A long number may be the bank's reference.
  const hit = list.filter((e) => amounts(e).some((a) => (a / 100).toFixed(2).startsWith(digits)) || has(e, digits) || (digits.length >= 6 && e.ref?.includes(digits)));
  const exact = (e) => amounts(e).includes(paise);
  return [...hit.filter(exact), ...hit.filter((e) => !exact(e))];
}
