// Demo ohne Server: dieselben Spielregeln wie in der echten App, Daten nur im Speicher.
import { act, addDays, cell, newGroup, nowLocal, view } from './domain.js';

const NAMES = ['Toni Huber', 'Mia Schuster', 'Emre Yıldız', 'Lena Wagner', 'Jonas Beck', 'Sofia Conti', 'Ben Adler', 'Luca Marin', 'Hannah Vogt', 'David Okafor', 'Paul Lechner', 'Nour Haddad'];
const users = Object.fromEntries(NAMES.map((name, i) => [`u${i}`, { id: `u${i}`, name, email: `${name.split(' ')[0].toLowerCase()}@example.com`, avatar: null }]));
const ids = Object.keys(users);
export const ROLES = [['u0', 'Admin'], ['u1', 'Mitspieler']];
let uid = 'u0';
export const become = (id) => { uid = id; };

const now = nowLocal(), today = now.slice(0, 10), T = (i) => new Date(Date.now() - 864e5 + i * 6e4).toISOString();
const days = Array.from({ length: 7 }, (_, i) => addDays(today, i + 2));
// Je Person: Tag-Index → [von, bis)
const free = {
  u0: { 0: [18, 21], 2: [17, 22], 3: [19, 22], 5: [17, 20] }, u2: { 0: [17, 19], 2: [18, 21], 4: [18, 22] },
  u3: { 1: [17, 20], 2: [18, 22], 3: [18, 21] }, u4: { 2: [19, 22], 3: [17, 22], 6: [17, 20] },
  u5: { 0: [19, 22], 2: [17, 21], 5: [18, 21] }, u6: { 1: [18, 22], 2: [19, 21], 3: [19, 21] },
  u7: { 2: [18, 22], 4: [17, 21] }, u8: { 0: [18, 20], 3: [18, 22], 5: [17, 21] }, u9: { 2: [17, 22], 3: [20, 22], 6: [18, 22] },
};
const avail = Object.fromEntries(Object.entries(free).map(([id, d], i) => [id, {
  at: T(i), cells: Object.entries(d).flatMap(([k, [a, b]]) => Array.from({ length: b - a }, (_, j) => cell(days[k], a + j))),
}]));
const paid = { u1: 'open', u2: 'paid', u3: 'paid', u4: 'claimed', u5: 'paid', u6: 'open', u7: 'paid', u8: 'paid', u10: 'claimed' };
const kick = addDays(today, 3), before = addDays(today, 2), gone = addDays(today, -6);
const player = (id, state, pay, i) => ({ id, state, pay, refund: null, late: false, at: T(i) });
const base = { from: 17, to: 22, minutes: 60, spots: 10, at: now, avail: {}, players: [], booking: null, remindedAt: null };

const group = {
  name: 'Donnerstagskicker', paypal: 'tonihuber', whatsapp: 'DemoGruppe2027', adminId: 'u0', banned: [],
  members: ids.map((id) => ({ id, at: now })),
  games: [
    { ...base, id: 'alt', sport: 'basketball', place: 'Westpark', days: [gone], status: 'booked', spots: 6,
      booking: { day: gone, start: '18:00', minutes: 60, place: 'Halle am Westpark', cost: 4200, price: 750, spots: 6, payBy: `${gone}T12:00`, cancelUntil: `${gone}T12:00`, at: now },
      players: ['u0', 'u1', 'u3', 'u5', 'u7', 'u9'].map((id, i) => player(id, 'in', 'paid', i)) },
    { ...base, id: 'fix', sport: 'fussball', place: 'Soccerhalle Fröttmaning', map: 'https://www.google.com/maps/search/?api=1&query=Fr%C3%B6ttmaning', days: [kick], status: 'booked',
      booking: { day: kick, start: '19:00', minutes: 60, place: 'Soccerhalle Fröttmaning, Platz 2', cost: 8000, price: 850, spots: 10, payBy: `${before}T18:00`, cancelUntil: `${before}T18:00`, at: now },
      players: [player('u0', 'in', 'paid', 0), ...Object.entries(paid).map(([id, pay], i) => player(id, 'in', pay, i + 1)), player('u11', 'wait', 'open', 11)] },
    { ...base, id: 'offen', sport: 'volleyball', place: '', days, status: 'open', spots: 8, minutes: 90, avail },
  ],
};
const other = { name: 'Padel am Sonntag', paypal: 'tonihuber', adminId: 'u0', banned: [], members: ['u0', 'u1', 'u4', 'u8'].map((id) => ({ id, at: now })), games: [] };
const groups = { demo: group, padel: other };
const show = (code) => ({ code, ...view(groups[code], uid, users) });
const me = () => ({ ...users[uid], mayCreate: uid === 'u0' });

export async function api(op, b) {
  await new Promise((r) => setTimeout(r, 120));
  switch (op) {
    case 'me': return { me: me() };
    case 'home': return { groups: Object.keys(groups).filter((c) => groups[c].members.some((m) => m.id === uid)).map(show) };
    case 'group': return { group: show(b.code) };
    case 'profile': users[uid] = { ...users[uid], name: b.name.trim(), ...(b.avatar === undefined ? {} : { avatar: b.avatar }) }; return { me: me() };
    case 'createGroup': {
      const code = `neu${Object.keys(groups).length}`;
      groups[code] = newGroup(b, uid, nowLocal());
      return { code };
    }
    case 'groupImage': groups[b.code] = { ...groups[b.code], image: b.args.image }; return { group: show(b.code) };
    case 'act': {
      const args = { ...b.args };
      if (b.action === 'receipt') args.v = args.file && URL.createObjectURL(new Blob([Uint8Array.from(atob(args.file.split(',')[1]), (c) => c.charCodeAt(0))], { type: args.file.match(/^data:([^;]+)/)[1] }));
      if (b.action === 'createGame') args.id = Math.random().toString(36).slice(2, 10);
      groups[b.code] = act(groups[b.code], uid, b.action, args).group;
      return { group: groups[b.code].members.some((m) => m.id === uid) ? show(b.code) : null, id: args.id };
    }
    default: throw new Error('In der Demo nicht verfügbar.');
  }
}
