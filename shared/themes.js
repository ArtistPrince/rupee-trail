// The looks a person can choose from in Settings. kinds are the groups it is listed under; bar is the colour around the phone's clock.
export const THEMES = [
  { id: 'classic', kinds: 'calm', name: 'Classic', about: 'Clean cards. Turns dark when your phone does.', bar: '#eef1f6' },
  { id: 'blocks', kinds: 'bright', name: 'Colour blocks', about: 'Bright tiles. A bigger tile means more spent.', bar: '#17102b' },
  { id: 'dial', kinds: 'dark', name: 'Month dial', about: 'Dark. The month is a clock with a bar for each day.', bar: '#20122e' },
  { id: 'passbook', kinds: 'calm', name: 'Passbook', about: 'Reads line by line, with highlighter colours.', bar: '#7d1a30' },
  { id: 'rupee', kinds: 'indian', name: 'Rupee', about: 'Fine engraved patterns, made around the ₹ sign.', bar: '#e9e2f3' },
  { id: 'executive', kinds: 'calm', name: 'Executive', about: 'Calm and exact. Follows each rupee from earned to saved.', bar: '#f4f6f8' },
  { id: 'paper', kinds: 'calm', name: 'Morning paper', about: 'Your month as front-page news.', bar: '#fbfaf6' },
  { id: 'palace', kinds: 'indian dark', name: 'Palace', about: 'Emerald and gold, with windows that fill as you spend.', bar: '#07302a' },
  { id: 'skyline', kinds: 'bright', name: 'City skyline', about: 'Each day is a building in the evening light.', bar: '#fff3ea' },
  { id: 'kites', kinds: 'indian bright', name: 'Kite festival', about: 'Playful. The biggest kites are your biggest costs.', bar: '#cfeeff' },
  { id: 'metro', kinds: 'calm bright', name: 'Metro map', about: 'Each kind of spending is a line, each category a station.', bar: '#f2f5f7' },
  { id: 'scoreboard', kinds: 'bright', name: 'Scoreboard', about: 'The month in lights, as at a cricket ground.', bar: '#dff0c9' },
  { id: 'masala', kinds: 'indian bright', name: 'Masala box', about: 'Seven bowls of spice. A fuller bowl cost more.', bar: '#fff4d9' },
  { id: 'marigold', kinds: 'indian bright', name: 'Marigold', about: 'A door garland with one flower for each day.', bar: '#fff6ea' },
  { id: 'truck', kinds: 'indian bright', name: 'Truck art', about: 'The painted back of a highway truck.', bar: '#fff1c7' },
  { id: 'stars', kinds: 'dark', name: 'Night sky', about: 'Every payment is a star you can tap.', bar: '#0b1437' },
  { id: 'trail', kinds: 'calm', name: 'Mountain trail', about: 'The month as a climb, with last month behind it.', bar: '#f3f7f0' },
  { id: 'terminal', kinds: 'dark', name: 'Terminal', about: 'Typed out line by line on a dark screen.', bar: '#0d1110' },
  { id: 'wallet', kinds: 'bright', name: 'Wallet', about: 'A card for each kind of spending, in stitched leather.', bar: '#ece9f7' },
  { id: 'words', kinds: 'bright', name: 'Big words', about: 'No charts at the top, only one large sentence.', bar: '#d9f56b' },
];
export const KINDS_OF_THEME = [['', 'All'], ['calm', 'Calm'], ['bright', 'Bright'], ['indian', 'Indian'], ['dark', 'Dark']];
export const isTheme = (id) => THEMES.some((t) => t.id === id);
