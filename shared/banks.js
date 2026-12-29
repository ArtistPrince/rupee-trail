// To add a bank: one line here. `ifsc` is the first four letters of its IFSC codes,
// `sender` is part of its SMS sender name, `text` is how it signs or names itself.
export const BANKS = [
  { id: 'PNB', name: 'Punjab National Bank', ifsc: 'PUNB', sender: /PNB/, text: /\bPNB\b|punjab national bank/i },
  { id: 'SBI', name: 'State Bank of India', ifsc: 'SBIN', sender: /SBI|ATMSBI/, text: /\bSBI\b|state bank of india/i },
  { id: 'HDFC', name: 'HDFC Bank', ifsc: 'HDFC', sender: /HDFC/, text: /\bHDFC ?Bank\b|\bHDFC\b/i },
  { id: 'ICICI', name: 'ICICI Bank', ifsc: 'ICIC', sender: /ICICI/, text: /\bICICI\b/i },
  { id: 'AXIS', name: 'Axis Bank', ifsc: 'UTIB', sender: /AXIS/, text: /\bAxis ?Bank\b/i },
  { id: 'KOTAK', name: 'Kotak Mahindra Bank', ifsc: 'KKBK', sender: /KOTAK/, text: /\bKotak\b/i },
  { id: 'BOB', name: 'Bank of Baroda', ifsc: 'BARB', sender: /BOB/, text: /bank of baroda|\bBOB\b/i },
  { id: 'CANARA', name: 'Canara Bank', ifsc: 'CNRB', sender: /CANBNK|CANARA/, text: /\bCanara\b/i },
  { id: 'UNION', name: 'Union Bank of India', ifsc: 'UBIN', sender: /UNIONB|UBIN/, text: /union bank/i },
  { id: 'BOI', name: 'Bank of India', ifsc: 'BKID', sender: /BOIIND|BOI/, text: /(?<!state |union |central )bank of india|\bBOI\b/i },
  { id: 'INDIAN', name: 'Indian Bank', ifsc: 'IDIB', sender: /INDBNK/, text: /\bindian bank\b/i },
  { id: 'CENTRAL', name: 'Central Bank of India', ifsc: 'CBIN', sender: /CENTBK|CBIN/, text: /central bank of india|\bCBoI\b/i },
  { id: 'IOB', name: 'Indian Overseas Bank', ifsc: 'IOBA', sender: /IOBCHN|IOB/, text: /indian overseas/i },
  { id: 'UCO', name: 'UCO Bank', ifsc: 'UCBA', sender: /UCOBNK/, text: /\bUCO\b/i },
  { id: 'IDBI', name: 'IDBI Bank', ifsc: 'IBKL', sender: /IDBI/, text: /\bIDBI\b/i },
  { id: 'IDFC', name: 'IDFC FIRST Bank', ifsc: 'IDFB', sender: /IDFC/, text: /\bIDFC\b/i },
  { id: 'INDUS', name: 'IndusInd Bank', ifsc: 'INDB', sender: /INDUSB/, text: /\bIndusInd\b/i },
  { id: 'YES', name: 'YES Bank', ifsc: 'YESB', sender: /YESBNK/, text: /\bYES ?Bank\b/i },
  { id: 'FEDERAL', name: 'Federal Bank', ifsc: 'FDRL', sender: /FEDBNK|FEDFIB/, text: /federal bank/i },
  { id: 'AUBANK', name: 'AU Small Finance Bank', ifsc: 'AUBL', sender: /AUBANK/, text: /\bAU (?:small finance )?bank\b/i },
  { id: 'BANDHAN', name: 'Bandhan Bank', ifsc: 'BDBL', sender: /BDNSMS|BANDHN/, text: /\bBandhan\b/i },
  { id: 'IPPB', name: 'India Post Payments Bank', ifsc: 'IPOS', sender: /IPBMSG|IPPB/, text: /india post payments|\bIPPB\b/i },
  { id: 'AIRTEL', name: 'Airtel Payments Bank', ifsc: 'AIRP', sender: /AIRBNK/, text: /airtel payments bank/i },
  { id: 'SLICE', name: 'slice', ifsc: 'NESF', sender: /SLICE/, text: /\bslice\b/i },
];
const byId = Object.fromEntries(BANKS.map((b) => [b.id, b]));
export const bankName = (id) => byId[id]?.name || id || 'Bank account';

const withoutUpiIds = (t) => t.replace(/[\w.-]+@[\w.-]+/g, ' ');

export function bankFromSms(text, sender) {
  if (sender) {
    const s = String(sender).toUpperCase();
    // Sender looks like "VM-PNBSMS-S": use the middle part.
    const hit = BANKS.find((b) => b.sender.test(s));
    if (hit && !/^\+?\d+$/.test(s)) return hit.id;
  }
  const t = withoutUpiIds(text);
  const signed = /-\s*([A-Za-z][A-Za-z ]{1,25})\s*\.?\s*$/.exec(t);
  if (signed) {
    const hit = BANKS.find((b) => b.text.test(signed[1]));
    if (hit) return hit.id;
  }
  let best = null;
  for (const b of BANKS) {
    const m = b.text.exec(t);
    if (m && (!best || m.index < best.at)) best = { id: b.id, at: m.index };
  }
  return best?.id || null;
}

export function bankFromStatement(text) {
  const ifsc = /\b([A-Z]{4})0[A-Z0-9]{6}\b/.exec(text);
  const hit = ifsc && BANKS.find((b) => b.ifsc === ifsc[1]);
  if (hit) return hit.id;
  return BANKS.find((b) => b.text.test(withoutUpiIds(text)))?.id || null;
}
