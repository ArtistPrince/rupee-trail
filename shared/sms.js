import { toPaise } from './money.js';
import { findDate, findTime, dayNumber, indiaNow } from './dates.js';
import { bankFromSms } from './banks.js';
import { cleanName } from './labels.js';

const OUT = /\b(debited|debit of|spent|sent|paid|withdrawn|withdrawal of|deducted|purchase of|transferred|dr\.?(?= from| on|,))/i;
const IN = /\b(credited|received|deposited|refunded|reversed|credit of|cr\.?(?= to| in|,))/i;
const REFUND = /\b(?:has been|is|was|been|successfully) (?:reversed|refunded)|\breversal\b|\brefund (?:of|for|credited|has|amount|processed)|\brefunded\b|credited back|\breversed (?:to|in)\b/i;
const MONEY = /(?:(?:\brs\b\.?|\binr\b\.?|₹|\brupees\b)\s*:?\s*)(\d[\d,]*(?:\.\d{1,2})?)/gi;
const NOT_THE_AMOUNT = /(bal(?:ance)?|limit|lmt|avl|avbl|aval|available|outstanding|charges?|total due|min due)[^\d]{0,18}$/i;

const OTP = /\b(?:otp|one[- ]time (?:password|pin)|verification code|security code)\b[^.]{0,40}?\b\d{4,8}\b|\b\d{4,8}\b\s*(?:is|as)\s+(?:your|the|an?)?\s*[\w\s]{0,30}\b(?:otp|one[- ]time (?:password|pin)|code|password)\b/i;
const FAILED = /\b(?:failed|declined|unsuccessful|not (?:been )?(?:processed|successful|completed)|rejected|could not be|insufficient (?:funds|balance))\b/i;
const FUTURE = /\bwill be (?:auto[- ]?)?(?:debited|deducted|charged|credited)|\bto be debited\b|\bis due\b|\bdue (?:on|date|by)\b|\bdue of\b|(?:total|min(?:imum)?) (?:amt|amount) due|\bupcoming\b|\bscheduled\b|\bmandate\b.{0,60}\b(?:created|registered|revoked|successfully set|request)\b|\bhas requested\b|\brequested (?:money|payment|rs|inr)\b|\bcollect request\b|\bpayment request\b|\breminder\b/i;
const PROMO = /\b(?:loan|offer|apply|pre-?approved|eligible|win|coupon|discount|voucher|upto|up to|lakh)\b/i;

function account(text) {
  const t = text.replace(/[\w.-]+@[\w.-]+/g, ' ');
  const card = /credit card\s*(?:no\.?|number|ending(?: with| in)?|a\/c)?\s*[:.]?\s*[xX*•.]*\s*(\d{3,6})\b/i.exec(t);
  const acct = /(?:\ba\/c|\bacct?|\baccount|\bac|\ba\/c no)\b\.?\s*(?:no\.?|number|ending(?: with| in)?)?\s*[:.\-]?\s*([xX*•.\d]{2,}\d)(?!\d)/i.exec(t);
  const debit = /card\s*(?:no\.?|number|ending(?: with| in)?)?\s*[:.]?\s*[xX*•.]*\s*(\d{4})\b/i.exec(t);
  if (card && (!acct || card.index < acct.index) && /credit card/i.test(t)) return { last4: card[1].slice(-4), kind: 'card' };
  if (acct) {
    // A masked number like XXXX1234 keeps only the digits after the mask.
    const tail = /(\d+)$/.exec(acct[1])[1];
    if (tail.length >= 2) return { last4: tail.slice(-4), kind: 'bank' };
  }
  if (debit) return { last4: debit[1], kind: 'bank' };
  return { last4: null, kind: 'bank' };
}

function reference(text) {
  const named = /\b(?:upi|ref(?:erence)?|refno|rrn|utr|txn|imps|neft)[^\dA-Za-z]{0,3}(?:(?:ref|reference|no|id|num|number|txn|transaction|rrn|utr|is)\b[^\dA-Za-z]{0,3}){0,4}(\d{12})(?!\d)/i.exec(text);
  if (named) return named[1];
  const inPath = /\/(\d{12})(?=\/|\b)/.exec(text);
  if (inPath) return inPath[1];
  const loose = /(?<![\dxX*.])(\d{12})(?![\d.])/.exec(text);
  if (loose) return loose[1];
  const utr = /\b([A-Z]{4}[A-Z0-9]?\d{10,17})\b/.exec(text);
  return utr ? utr[1] : null;
}

const STOP = String.raw`(?=\s*(?:\.(?:\s|$|[A-Z])|;|,|\(|\bon\b|\bref|\bupi\b|\bvia\b|\bthru\b|\bthrough\b|\busing\b|\bavl|\baval|\bavail|\bbal\b|\bnot you|\bif not|\bimps\b|\bneft\b|\brrn\b|\butr\b|\bdt\b|\bis\b|\bhas\b|\bfor\b|-\s*[A-Z]{3,}\s*$|\/|$))`;
const PAYEE_OUT = [
  new RegExp(String.raw`\btrf to\s+(.+?)${STOP}`, 'i'),
  new RegExp(String.raw`;\s*(.+?)\s+credited`, 'i'),
  new RegExp(String.raw`\bat\s+(?!\d)(.+?)${STOP}`, 'i'),
  new RegExp(String.raw`\btowards\s+(.+?)${STOP}`, 'i'),
  new RegExp(String.raw`\b(?:cr\.? to|to)\s+(?!block|report|know|your|avoid|stop|\d{7,}|a\/c|the)(.+?)${STOP}`, 'i'),
];
const PAYEE_IN = [
  new RegExp(String.raw`\bfrom\s+(?!your|a\/c|ac\b|\d)(.+?)${STOP}`, 'i'),
  new RegExp(String.raw`\bby\s+(?!rs|inr|₹|\d|upi|imps|neft|a\/c|transfer|clearing)(.+?)${STOP}`, 'i'),
];

function payee(text, direction) {
  const vpa = /([a-z0-9][\w.-]{1,60}@[a-z][a-z0-9]{1,20})\b(?!\.\w)/i.exec(text)?.[1]?.toLowerCase() || null;
  const path = /\bupi\/(?:(?:p2[pma]|dr|cr)\/)?\d{12}\/([^/]{3,50}?)(?=\/|\.\s|\s+not you|\s+on\b|$)/i.exec(text)
    || /\bupi[/:-]\s*\d{12}[-/]([A-Za-z][^/.,;]{2,50})/i.exec(text);
  const tries = [path?.[1]];
  for (const re of direction === 'in' ? PAYEE_IN : PAYEE_OUT) tries.push(re.exec(text)?.[1]);
  const inBrackets = vpa && new RegExp(`${vpa.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\(([^)]+)\\)`, 'i').exec(text)?.[1];
  for (const t of [inBrackets, ...tries]) {
    const n = cleanName(t?.replace(/^(vpa|upi id)\s+/i, ''));
    if (n && !/\b(a\/c|acct?|account|bank\b.*\d)\b/i.test(n)) return { payee: n, vpa };
  }
  return { payee: null, vpa };
}

/**
 * Reads one message.
 * { kind: 'payment', ... }  a completed payment
 * { kind: 'ignore', why }   OTPs, failed or future payments, offers and personal messages: never stored
 * { kind: 'unread' }        looks like a real payment but the amount or direction is unclear
 */
export function parseSms(raw, { sender = null, receivedAt = new Date() } = {}) {
  const text = String(raw || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (text.length < 15) return { kind: 'ignore', why: 'too short' };
  if (OTP.test(text)) return { kind: 'ignore', why: 'otp' };

  const refund = REFUND.test(text);
  if (FAILED.test(text) && !refund) return { kind: 'ignore', why: 'failed' };
  if (FUTURE.test(text)) return { kind: 'ignore', why: 'not paid yet' };

  const out = OUT.exec(text), inn = IN.exec(text);
  if (!out && !inn) return { kind: 'ignore', why: 'no payment' };

  const acc = account(text);
  const ref = reference(text);
  const isBank = acc.last4 || ref;
  if (!isBank) {
    const looks = /\b(a\/c|acct|account|upi|debit card|credit card)\b/i.test(text) && !PROMO.test(text) && (sender ? !/^\+?\d{8,}$/.test(sender) : true) && bankFromSms(text, sender);
    return looks ? { kind: 'unread' } : { kind: 'ignore', why: 'not a bank message' };
  }
  if (PROMO.test(text) && !ref && !/debited|spent|withdrawn/i.test(text) && /\b(loan|offer|apply|eligible|pre-?approved)\b/i.test(text)) return { kind: 'ignore', why: 'offer' };

  let direction = !inn || (out && out.index < inn.index) ? 'out' : 'in';
  if (refund) direction = 'in';
  else if (/credited to (?:the )?beneficiary/i.test(text)) direction = 'out';
  else if (/\bsent to your\b/i.test(text)) direction = 'in';

  let amount = null, m;
  MONEY.lastIndex = 0;
  while ((m = MONEY.exec(text))) {
    if (NOT_THE_AMOUNT.test(text.slice(Math.max(0, m.index - 32), m.index))) continue;
    amount = toPaise(m[1]);
    break;
  }
  if (!amount) {
    const bare = /\b(?:debited|credited)\s+(?:by|for|with)\s+(\d[\d,]*(?:\.\d{1,2})?)(?![\d-])/i.exec(text);
    if (bare) amount = toPaise(bare[1]);
  }
  if (!amount || (/\b(?:USD|EUR|GBP|AED|SGD|THB)\s*\d/.test(text) && !/(?:rs\.?|inr|₹)\s*[\d,.]+\s*(?:spent|debited)|(?:spent|debited).{0,12}(?:rs\.?|inr|₹)/i.test(text))) return { kind: 'unread' };

  const now = indiaNow(receivedAt);
  const d = findDate(text);
  const good = d && dayNumber(d.date) <= dayNumber(now.date) + 1 && dayNumber(d.date) >= dayNumber(now.date) - 800;
  let time = null;
  if (good) {
    const around = `${text.slice(d.index + d.length, d.index + d.length + 22)}`;
    time = findTime(around)?.time || findTime(text.slice(Math.max(0, d.index - 14), d.index))?.time || null;
  }
  const date = good ? d.date : now.date;
  const bal = /(?:avl|aval|avbl|available|avail|a\/c|clear|updated|total)?\.?\s*\bbal(?:ance)?\b\.?\s*(?:is|:|-|amt|in a\/c [\w*]+ is)*\s*(?:rs\.?|inr|₹)?\s*:?\s*(\d[\d,]*(?:\.\d{1,2})?)/i.exec(text);

  return {
    kind: 'payment', amount, direction, isRefund: refund, date,
    time: time || (good && d.date !== now.date ? null : now.time), timeApprox: !time,
    ref, ...payee(text, direction), bank: bankFromSms(text, sender), last4: acc.last4, accountKind: acc.kind,
    balance: bal && acc.kind === 'bank' ? toPaise(bal[1]) : null,
    channel: /\bupi\b|@/i.test(text) ? 'UPI' : /\batm\b|withdrawn/i.test(text) ? 'ATM' : /\bimps\b/i.test(text) ? 'IMPS' : /\bneft\b/i.test(text) ? 'NEFT' : /card/i.test(text) ? 'Card' : null,
    hint: /\batm\b|withdrawn/i.test(text) ? 'atm' : /\bsalary\b/i.test(text) ? 'salary' : /\binterest\b/i.test(text) ? 'interest' : /cash ?back/i.test(text) ? 'cashback'
      : direction === 'in' && acc.kind === 'card' && !refund ? 'payment received towards your credit card' : /towards.{0,20}credit card|credit card (?:bill )?payment/i.test(text) ? 'credit card payment' : '',
  };
}
