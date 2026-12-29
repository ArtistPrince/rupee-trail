/** Two dues belong to the same person when the names match, whatever the capitals or spaces. */
export const personKey = (name) => String(name || '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

/** Open dues, one per person, oldest first inside. Each due keeps its own payment, date and note. */
export function byPerson(dues) {
  const open = dues.filter((d) => d.status === 'open');
  return [...Map.groupBy(open, (d) => personKey(d.person))].map(([key, l]) => {
    const list = [...l].sort((a, b) => (a.given_on < b.given_on ? -1 : a.given_on > b.given_on ? 1 : 0)), sum = (k) => list.reduce((n, d) => n + d[k], 0);
    return { key, person: list[0].person, list, ids: list.map((d) => d.id), left: sum('left'), paid: sum('paid'), settled: sum('settled'), given_on: list[0].given_on, match: list.find((d) => d.match)?.match || null };
  });
}

/** People who already owe something and whose name fits what is being typed. */
export function samePeople(people, typed) {
  const k = personKey(typed);
  if (k.length < 2) return [];
  return people.filter((p) => p.key.includes(k) || (p.key.length > 2 && ` ${k} `.includes(` ${p.key} `))).sort((a, b) => (b.key === k) - (a.key === k)).slice(0, 4);
}
