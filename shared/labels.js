// Turns the name inside a payment into a label and a category.
// To teach it another shop, add a line: [pattern, label, category].
const BRANDS = [
  [/swiggy ?instamart|instamart/, 'Swiggy Instamart', 'groceries'], [/swiggy|bundl ?tech/, 'Swiggy', 'food'],
  [/zomato/, 'Zomato', 'food'], [/blinkit|grofers|blink ?commerce/, 'Blinkit', 'groceries'], [/zepto|kiranakart/, 'Zepto', 'groceries'],
  [/big ?basket|innovative retail/, 'BigBasket', 'groceries'], [/dmart|avenue super/, 'DMart', 'groceries'], [/jio ?mart/, 'JioMart', 'groceries'],
  [/reliance (fresh|smart)|smart bazaar/, 'Reliance Smart', 'groceries'], [/milkbasket/, 'Milkbasket', 'groceries'], [/country delight/, 'Country Delight', 'groceries'],
  [/licious/, 'Licious', 'groceries'], [/nature'?s basket/, "Nature's Basket", 'groceries'], [/more (retail|megastore)/, 'More', 'groceries'],
  [/domino'?s|jubilant food/, "Domino's", 'food'], [/mcdonald|hardcastle/, "McDonald's", 'food'], [/\bkfc\b|sapphire foods|devyani/, 'KFC', 'food'],
  [/burger king/, 'Burger King', 'food'], [/pizza hut/, 'Pizza Hut', 'food'], [/starbucks/, 'Starbucks', 'food'], [/chaayos/, 'Chaayos', 'food'],
  [/chai point/, 'Chai Point', 'food'], [/haldiram/, 'Haldiram', 'food'], [/eatsure|faasos|rebel foods|behrouz/, 'EatSure', 'food'], [/third wave/, 'Third Wave Coffee', 'food'],
  [/rapido|roppen/, 'Rapido', 'travel'], [/\buber\b/, 'Uber', 'travel'], [/\bola ?(cabs|money)?\b|ani tech/, 'Ola', 'travel'], [/namma ?yatri|juspay.*yatri/, 'Namma Yatri', 'travel'],
  [/blusmart/, 'BluSmart', 'travel'], [/\bbmtc\b/, 'BMTC', 'travel'], [/\bbmrcl?\b|namma metro|bangalore metro/, 'Namma Metro', 'travel'], [/\bdmrc\b|delhi metro/, 'Delhi Metro', 'travel'],
  [/\bupmrc\b|lucknow metro/, 'UP Metro', 'travel'], [/upsrtc/, 'UPSRTC', 'travel'], [/ksrtc/, 'KSRTC', 'travel'],
  [/irctc|indian railways|\buts\b.*rail/, 'IRCTC', 'travel'], [/red ?bus/, 'redBus', 'trips'], [/abhibus/, 'AbhiBus', 'trips'],
  [/make ?my ?trip|\bmmt\b/, 'MakeMyTrip', 'trips'], [/goibibo/, 'Goibibo', 'trips'], [/ixigo|le travenues/, 'ixigo', 'trips'], [/cleartrip/, 'Cleartrip', 'trips'], [/easemytrip/, 'EaseMyTrip', 'trips'],
  [/indigo|interglobe/, 'IndiGo', 'trips'], [/air india/, 'Air India', 'trips'], [/akasa/, 'Akasa Air', 'trips'], [/\boyo\b|oravel/, 'OYO', 'trips'], [/airbnb/, 'Airbnb', 'trips'], [/booking\.com/, 'Booking.com', 'trips'],
  [/amazon ?prime|prime ?video/, 'Amazon Prime', 'subscriptions'], [/amazon|\bamzn\b/, 'Amazon', 'shopping'], [/flipkart/, 'Flipkart', 'shopping'], [/myntra/, 'Myntra', 'shopping'],
  [/meesho|fashnear/, 'Meesho', 'shopping'], [/\bajio\b/, 'AJIO', 'shopping'], [/nykaa/, 'Nykaa', 'shopping'], [/snapdeal/, 'Snapdeal', 'shopping'], [/tata ?cliq/, 'Tata CLiQ', 'shopping'],
  [/decathlon/, 'Decathlon', 'shopping'], [/zudio/, 'Zudio', 'shopping'], [/westside|trent ltd/, 'Westside', 'shopping'], [/max fashion/, 'Max Fashion', 'shopping'], [/pantaloons/, 'Pantaloons', 'shopping'],
  [/\bboat\b|imagine marketing/, 'boAt', 'gadgets'], [/lifestyle/, 'Lifestyle', 'shopping'], [/\bikea\b/, 'IKEA', 'furniture'], [/pepperfry/, 'Pepperfry', 'furniture'], [/furlenco/, 'Furlenco', 'furniture'], [/rentomojo/, 'RentoMojo', 'furniture'], [/lenskart/, 'Lenskart', 'health'],
  [/croma|infiniti retail/, 'Croma', 'gadgets'], [/reliance digital/, 'Reliance Digital', 'gadgets'], [/vijay sales/, 'Vijay Sales', 'gadgets'],
  [/netflix/, 'Netflix', 'subscriptions'], [/hotstar/, 'JioHotstar', 'subscriptions'], [/spotify/, 'Spotify', 'subscriptions'], [/youtube/, 'YouTube', 'subscriptions'], [/google ?(play|one|cloud|services)/, 'Google', 'subscriptions'],
  [/apple ?(services|\.com|india|media)|itunes/, 'Apple', 'subscriptions'], [/sony ?liv/, 'SonyLIV', 'subscriptions'], [/zee5/, 'ZEE5', 'subscriptions'], [/openai|chatgpt/, 'ChatGPT', 'subscriptions'], [/anthropic|claude/, 'Claude', 'subscriptions'],
  [/book ?my ?show|bigtree/, 'BookMyShow', 'fun'], [/\bpvr\b|\binox\b/, 'PVR INOX', 'fun'], [/district (movie|event|by)/, 'District', 'fun'], [/dream ?11/, 'Dream11', 'fun'], [/steam ?games|valve/, 'Steam', 'fun'],
  [/airtel ?(xstream|broadband|fiber)/, 'Airtel Xstream', 'internet'], [/jio ?fiber/, 'JioFiber', 'internet'], [/act ?(fibernet|broadband)|atria convergence/, 'ACT Fibernet', 'internet'], [/hathway/, 'Hathway', 'internet'], [/excitel/, 'Excitel', 'internet'], [/\bbsnl\b/, 'BSNL', 'mobile'],
  [/airtel ?(dth|digital)/, 'Airtel DTH', 'tv'], [/tata ?(play|sky)/, 'Tata Play', 'tv'], [/dish ?tv/, 'Dish TV', 'tv'], [/airtel/, 'Airtel', 'mobile'], [/\bjio\b|reliance jio/, 'Jio', 'mobile'], [/vodafone|\bvi\b (recharge|prepaid|postpaid)/, 'Vi', 'mobile'],
  [/bescom/, 'BESCOM', 'electricity'], [/uppcl|pvvnl|mvvnl|dvvnl|puvvnl|kesco/, 'UPPCL', 'electricity'], [/\bnpcl\b|noida power/, 'Noida Power', 'electricity'], [/\bbses\b/, 'BSES', 'electricity'], [/tata power/, 'Tata Power', 'electricity'], [/msedcl|mahavitaran/, 'Mahavitaran', 'electricity'], [/torrent power/, 'Torrent Power', 'electricity'], [/adani (electricity|energy)/, 'Adani Electricity', 'electricity'],
  [/bwssb/, 'BWSSB', 'water'], [/indane|indian ?oil.*lpg/, 'Indane', 'gas'], [/bharat ?gas/, 'Bharat Gas', 'gas'], [/hp ?gas/, 'HP Gas', 'gas'], [/indraprastha gas|\bigl\b/, 'IGL', 'gas'], [/gail gas/, 'GAIL Gas', 'gas'],
  [/nobroker/, 'NoBroker', 'rent'], [/mygate/, 'MyGate', 'society'], [/urban ?company|urbanclap/, 'Urban Company', 'repairs'], [/bisleri/, 'Bisleri', 'drinking-water'],
  [/indian ?oil|\biocl\b/, 'IndianOil', 'fuel'], [/bharat petroleum|\bbpcl\b/, 'Bharat Petroleum', 'fuel'], [/hindustan petroleum|\bhpcl\b/, 'HP Petrol', 'fuel'], [/shell india|shell petrol/, 'Shell', 'fuel'],
  [/fastag|\bnetc\b/, 'FASTag', 'toll'], [/park\+|parkplus/, 'Park+', 'toll'],
  [/apollo ?(pharmacy|24|health)/, 'Apollo Pharmacy', 'health'], [/pharmeasy/, 'PharmEasy', 'health'], [/1mg/, 'Tata 1mg', 'health'], [/netmeds/, 'Netmeds', 'health'], [/medplus/, 'MedPlus', 'health'], [/practo/, 'Practo', 'health'], [/cult ?fit|curefit/, 'cult.fit', 'personal'],
  [/unacademy/, 'Unacademy', 'education'], [/physics ?wallah/, 'Physics Wallah', 'education'], [/udemy/, 'Udemy', 'education'], [/coursera/, 'Coursera', 'education'],
  [/zerodha/, 'Zerodha', 'stocks'], [/groww|nextbillion/, 'Groww', 'mutual-funds'], [/upstox|rksv/, 'Upstox', 'stocks'], [/angel ?(one|broking)/, 'Angel One', 'stocks'], [/ind ?money/, 'INDmoney', 'mutual-funds'], [/kuvera/, 'Kuvera', 'mutual-funds'], [/paytm money/, 'Paytm Money', 'mutual-funds'], [/et ?money/, 'ET Money', 'mutual-funds'],
  [/indian clearing corp|\biccl\b|bse ?star|nse clearing|\bnsccl\b/, 'Mutual fund', 'mutual-funds'],
  [/\blic\b (of|premium|india)|licindia|life insurance corp/, 'LIC', 'insurance'], [/policy ?bazaar/, 'Policybazaar', 'insurance'], [/\backo\b/, 'ACKO', 'insurance'],
  [/\bcred\b(?! ?it)|cred\.club/, 'CRED', 'card-bill'],
];

const WORDS_OUT = [
  [/house ?rent|room ?rent|flat ?rent|\brent\b/, 'rent'], [/electric|bijli|power bill|vidyut/, 'electricity'], [/water (bill|board|tax)|jal (board|nigam|sansthan)/, 'water'],
  [/\blpg\b|gas (agency|cylinder|bill)/, 'gas'], [/broadband|wi-?fi|fibernet|internet/, 'internet'], [/recharge|prepaid|postpaid/, 'mobile'],
  [/society|maintenance|apartment owners|\brwa\b/, 'society'], [/\bmaid\b|\bcook\b/, 'help'], [/water (can|supply|supplier)|\baqua\b/, 'drinking-water'],
  [/security deposit/, 'deposit'], [/nagar nigam|municipal|house tax|property tax/, 'house-tax'],
  [/mutual fund|\bsip\b|\bamc\b|\bbse\b/, 'mutual-funds'], [/\bppf\b|\bnps\b|sukanya/, 'ppf'], [/\b(fd|rd) ?(booking|instal|opening|a\/c)|fixed deposit|recurring deposit|term deposit|\btdr\b/, 'fd'], [/digital gold|safegold|augmont|sovereign gold/, 'gold'], [/securities|stock ?brok|demat/, 'stocks'],
  [/credit card (bill|payment)|\bcc ?(bill|pay(ment)?)\b|card ?bill|payment towards.*credit card/, 'card-bill'],
  [/atm|cash (wdl|withdrawal|with)|\bnwd\b|\bawb\b/, 'cash'], [/\bemi\b|loan|bajaj fin/, 'emi'], [/insurance|premium/, 'insurance'],
  [/petrol|petroleum|fuel|filling station|service station/, 'fuel'], [/restaurant|cafe|\bdhaba\b|bakery|sweets|biryani|pizza|burger|\bfoods?\b|kitchen|\btea\b|chai|juice|canteen|hotel (?!.*room)|tiffin|bhojanalaya|darshini|\bmess\b/, 'food'],
  [/grocer|kirana|super ?market|\bmart\b|provision|vegetable|fruits?|dairy|milk|general store/, 'groceries'], [/medical|pharma|chemist|hospital|clinic|diagnos|patholog|\bdr\.? /, 'health'],
  [/\bauto\b|\bcab\b|taxi|metro|bus service|railway/, 'travel'], [/salon|parlou?r|barber|\bspa\b/, 'personal'], [/laundry|dry ?clean/, 'laundry'],
  [/school|college|university|exam|tuition|coaching|institute|academy|books?tore|stationer/, 'education'], [/parking|\btoll\b/, 'toll'],
  [/electronics|mobile (shop|store|world)|computers?/, 'gadgets'], [/garments|fashion|footwear|shoes|textile|cloth|jewell/, 'shopping'], [/cinema|theatre|gaming/, 'fun'], [/temple|mandir|trust|foundation|donation/, 'donation'],
  [/sms (chrg|charges)|(amb|min bal|annual|service|debit card|card) (chrg|charge|fee)|\bgst\b|\bchgs?\b|\bcharges\b/, 'charges'],
];
const WORDS_IN = [
  [/salary|\bsal\b|payroll|stipend/, 'salary'], [/int(erest)?[ .]?(pd|paid|credit|cr)|credit interest|savings? interest|\bint\b.*(sb|sav)|interest/, 'interest'],
  [/cash ?back|reward|scratch card/, 'cashback'], [/payment (has been )?received towards.*card|towards your .*credit card/, 'card-bill'],
  [/mutual fund|redemption|dividend|zerodha|groww|upstox|clearing corp/, 'other-earning'],
];

const NOISE = new Set(['upi', 'p2p', 'p2m', 'p2a', 'payment', 'payment from phone', 'pay', 'paid', 'sent', 'using', 'paytm', 'phonepe', 'gpay', 'google pay', 'bharatpe', 'collect', 'request', 'transfer', 'trf', 'mob', 'na', 'null', 'none', 'dr', 'cr', 'self', 'imps', 'neft', 'rtgs', 'merchant', 'unknown', 'user', 'customer', 'intent', 'mandate', 'debit', 'credit', 'no remarks', 'upi payment', 'pos', 'ecom', 'by', 'to', 'from', 'your account', 'account', 'a/c', 'bank', 'ltd', 'pvt']);

/** Cleans a raw name. Returns null when nothing in it names a person or shop. */
export function cleanName(raw) {
  if (!raw) return null;
  let s = String(raw).replace(/[\w.+-]+@[\w.-]+/g, ' ').replace(/\b(upi|imps|neft|rtgs|pos|ecom)[-/:]+/gi, ' ')
    .replace(/[_*|]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.,:;\-/&]+|[\s.,:;\-/&(]+$/g, '').trim();
  s = s.replace(/^(m\/s|mr|mrs|ms|shri|smt|dr)\.? +/i, (m) => (/^dr/i.test(m) ? m : '')).replace(/\b(pvt|private|ltd|limited|llp)\b\.?/gi, '').replace(/\s+/g, ' ').trim();
  if (s.length < 3 || NOISE.has(s.toLowerCase())) return null;
  const letters = (s.match(/[\p{L}]/gu) || []).length;
  if (letters < 3 || letters < s.length * 0.5) return null;
  if (/^[xX\s]+$/.test(s)) return null;
  return s.slice(0, 48);
}
const title = (s) => (s === s.toUpperCase() || s === s.toLowerCase() ? s.toLowerCase().replace(/(^|[\s.(-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : s);

/** The label and category a payment can be given with no help. Either may be null. */
export function autoLabel({ payee, vpa, narration, direction, isRefund }) {
  const names = [payee, vpa?.split('@')[0]].filter(Boolean).join(' | ').toLowerCase().replace(/[._]/g, ' ');
  const all = `${names} | ${(narration || '').toLowerCase()}`;
  const brand = BRANDS.find(([re]) => re.test(names)) || BRANDS.find(([re]) => re.test(all));
  const name = cleanName(payee);
  if (direction === 'in') {
    const w = WORDS_IN.find(([re]) => re.test(all));
    if (isRefund && brand) return { label: brand[1], category: brand[2] };
    if (w && !isRefund) return { label: brand?.[1] || (name && title(name)) || null, category: w[1] };
    return { label: brand?.[1] || (name && title(name)) || null, category: null };
  }
  if (brand) return { label: brand[1], category: brand[2] };
  const w = WORDS_OUT.find(([re]) => re.test(all));
  const plain = { cash: 'Cash withdrawal', charges: 'Bank charges' }[w?.[1]];
  return { label: plain || (name && title(name)) || null, category: w?.[1] || null };
}

/** Every key a payee can be remembered by, strongest first. */
export function payeeKeys({ payee, vpa, narration }) {
  const names = [payee, vpa?.split('@')[0]].filter(Boolean).join(' | ').toLowerCase().replace(/[._]/g, ' ');
  const keys = [];
  const brand = BRANDS.find(([re]) => re.test(names)) || (!cleanName(payee) && BRANDS.find(([re]) => re.test((narration || '').toLowerCase())));
  if (brand) keys.push(`brand:${brand[1].toLowerCase()}`);
  if (vpa) keys.push(`vpa:${vpa.toLowerCase()}`);
  const n = cleanName(payee);
  if (n) keys.push(`name:${n.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}`);
  return keys;
}

/** 'same', 'different' or 'unknown', for deciding whether two records name the same payee. */
export function comparePayees(a, b) {
  const ka = payeeKeys(a), kb = payeeKeys(b);
  if (ka.some((k) => kb.includes(k))) return 'same';
  const brandA = ka.find((k) => k.startsWith('brand:')), brandB = kb.find((k) => k.startsWith('brand:'));
  if (brandA && brandB) return 'different';
  const words = (p) => (cleanName(p.payee) || '').toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 2 && !NOISE.has(w));
  const wa = words(a), wb = words(b);
  if (!wa.length || !wb.length) return 'unknown';
  // Banks cut names short, so "RAHUL SHA" should still meet "RAHUL SHARMA".
  const hit = wa.some((x) => wb.some((y) => x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x)))));
  return hit ? 'same' : 'different';
}

const BANKISH = /^(yesb|hdfc|icic|utib|sbin|punb|kkbk|barb|ubin|cnrb|airp|pytm|ibkl|idib|ioba|ratn|fdrl|idfb|indb|ybl|axl|ibl|okaxis|oksbi|okicici|okhdfcbank|paytm|ptys|ptaxis|apl|upi)\w{0,7}$/i;

/** Reads a bank statement's narration: UPI/DR/512345678901/NAME/BANK/upi-id/note and its cousins. */
export function readNarration(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim().replace(/^(?:to|by) (?:transfer|clearing|debit card)\s*[-:/]?\s*/i, '').replace(/\s*transfer (?:to|from) \d{4,}.*$/i, '');
  const tight = t.replace(/\s*([/@])\s*/g, '$1');
  const ref = /(?<![\dA-Za-z])0*(?!0{12})(\d{12})(?!\d)/.exec(tight)?.[1] || null;
  const vpa = /([a-z0-9][\w.-]{1,60}@[a-z][a-z0-9]{1,20})(?![\w.])/i.exec(tight)?.[1]?.toLowerCase() || null;
  const isRefund = /refund|revers(al|ed)|\brev[-/: ]|\/rev\b|returned|\brfnd\b|\brtn\b/i.test(t);
  let payee = null;
  if (/^(upi|imps|neft|rtgs|mmt|vps|ecom|pos|mob|int|trf)(?![a-z])|upi/i.test(t)) {
    const parts = tight.split(/[/:]|(?<=\w)-(?=[A-Z ]{3,})/i).map((p) => p.trim());
    payee = parts.find((p) => {
      const n = cleanName(p);
      return n && !p.includes('@') && !BANKISH.test(p) && !/\d{5,}/.test(p) && !/^(upi|imps|neft|rtgs)(?![a-z])[\s_\d-]*(in|out|cr|dr|p2a|p2p|p2m)?$/i.test(p);
    }) || null;
  }
  if (!payee) {
    const m = /\b(?:to|from|by|at)\s+(?!transfer|upi|neft|imps|clearing|cash)([A-Za-z][A-Za-z .&']{2,40})/i.exec(t);
    payee = m ? m[1] : null;
  }
  return { ref, vpa, payee: cleanName(payee), isRefund };
}

/** Hides long numbers that aren't the UPI reference, so no full account or card number is ever saved. */
export function maskNumbers(text, ref) {
  return String(text || '').replace(/\d{9,}/g, (n) => (ref && n.endsWith(ref) ? n : `••${n.slice(-4)}`)).slice(0, 300);
}
