// The starting categories. You can rename them, move them to another group or add your own in the app.
// Household bill types follow the Bharat Connect (Bharat BillPay) biller list.
export const GROUPS = [
  { id: 'flat', name: 'Flat', hint: 'Rent, bills and running the home' },
  { id: 'normal', name: 'Normal', hint: 'Everyday needs' },
  { id: 'extra', name: 'Extra', hint: 'Things you chose to spend on' },
  { id: 'invest', name: 'Investments', hint: 'Money put away to grow' },
  { id: 'earning', name: 'Earnings', hint: 'Money that is really yours' },
  { id: 'none', name: 'Not counted', hint: 'Moves between accounts and card bills' },
];
const c = (id, grp, name, icon) => ({ id, grp, name, icon });
export const CATEGORIES = [
  c('rent', 'flat', 'Rent', '🏠'), c('electricity', 'flat', 'Electricity', '💡'), c('water', 'flat', 'Water bill', '🚰'),
  c('gas', 'flat', 'Cooking gas', '🔥'), c('internet', 'flat', 'Wi-Fi and internet', '📶'), c('mobile', 'flat', 'Mobile recharge', '📱'),
  c('tv', 'flat', 'TV and DTH', '📺'), c('society', 'flat', 'Society maintenance', '🏢'), c('help', 'flat', 'Maid and cook', '🧹'),
  c('drinking-water', 'flat', 'Drinking water', '💧'), c('furniture', 'flat', 'Furniture and appliances', '🛋️'), c('repairs', 'flat', 'Repairs', '🔧'),
  c('deposit', 'flat', 'Security deposit', '🔑'), c('house-tax', 'flat', 'House and city tax', '🏛️'),

  c('food', 'normal', 'Food and eating out', '🍽️'), c('groceries', 'normal', 'Groceries', '🛒'), c('travel', 'normal', 'Cabs, bus and metro', '🛺'),
  c('fuel', 'normal', 'Fuel', '⛽'), c('health', 'normal', 'Medicine and doctor', '💊'), c('personal', 'normal', 'Salon and personal care', '💈'),
  c('laundry', 'normal', 'Laundry', '🧺'), c('education', 'normal', 'Education and exam fees', '🎓'), c('toll', 'normal', 'FASTag and parking', '🛣️'),
  c('insurance', 'normal', 'Insurance', '☂️'), c('emi', 'normal', 'EMI and loans', '🏦'), c('charges', 'normal', 'Bank charges', '🧾'),
  c('cash', 'normal', 'Cash taken out', '💵'), c('family', 'normal', 'Sent to family', '👪'), c('other', 'normal', 'Other', '📦'),

  c('shopping', 'extra', 'Shopping', '🛍️'), c('gadgets', 'extra', 'Gadgets and electronics', '🎧'), c('fun', 'extra', 'Movies and fun', '🎬'),
  c('subscriptions', 'extra', 'Subscriptions', '🔁'), c('trips', 'extra', 'Trips and hotels', '🧳'), c('gifts', 'extra', 'Gifts', '🎁'),
  c('donation', 'extra', 'Donation', '🪔'), c('friends', 'extra', 'Sent to friends', '🤝'),

  c('mutual-funds', 'invest', 'Mutual funds and SIP', '📈'), c('stocks', 'invest', 'Stocks', '📊'), c('fd', 'invest', 'FD and RD', '🏛'),
  c('ppf', 'invest', 'PPF and NPS', '🛡️'), c('gold', 'invest', 'Gold', '🪙'), c('other-invest', 'invest', 'Other investment', '🌱'),

  c('salary', 'earning', 'Salary', '💼'), c('freelance', 'earning', 'Freelance and business', '🧑‍💻'), c('interest', 'earning', 'Interest', '➕'),
  c('cashback', 'earning', 'Cashback and rewards', '🎉'), c('from-people', 'earning', 'From family and friends', '🙌'), c('other-earning', 'earning', 'Other earning', '💰'),

  c('own-transfer', 'none', 'Own transfer', '🔄'), c('card-bill', 'none', 'Credit card bill', '💳'),
];
