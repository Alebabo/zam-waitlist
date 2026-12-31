import test from 'node:test';
import assert from 'node:assert/strict';
import { act, deadlines, available, joinGroup, newGroup, nowLocal, paypalHandle, paypalUrl, phase, pricePerPerson, repriced, suggest, suggestPrice, till, view, whatsappCode, mapsUrl } from '../app/domain.js';

const NOW = '2027-01-04T10:00';
const DAY = '2027-01-07';
const slot = (hs, day = DAY) => hs.map((h) => `${day}T${h}`);

function setup(n = 4, spots = 3) {
  let g = newGroup({ name: 'Kicker', paypal: 'https://paypal.me/toni' }, 'a', NOW);
  for (const id of ['b', 'c', 'd', 'e'].slice(0, n - 1)) g = joinGroup(g, id, NOW);
  return act(g, 'a', 'createGame', { id: 'g1', sport: 'fussball', days: [DAY, '2027-01-08'], from: 17, to: 22, minutes: 60, spots }, NOW).group;
}
const A = (g, uid, action, args = {}, now = NOW) => act(g, uid, action, { game: 'g1', ...args }, now).group;
async function answered(n = 4, spots = 3) {
  let g = setup(n, spots);
  for (const m of g.members) { g = A(g, m.id, 'avail', { cells: slot([19]) }); await new Promise((r) => setTimeout(r, 2)); }
  return g;
}
const BOOK = { day: DAY, start: '19:00', minutes: 60, place: 'Halle', cost: 3000, price: 1100, spots: 3, payBy: '2027-01-06T18:00', cancelUntil: '2027-01-06T18:00' };
const booked = async (n, over = {}) => A(await answered(n), 'a', 'book', { ...BOOK, ...over });
const P = (g, id) => g.games[0].players.find((p) => p.id === id);

test('Preis: Platz durch alle geteilt, auf den Cent aufgerundet, ohne Aufschlag', () => {
  assert.equal(pricePerPerson(8000, 10), 800);
  assert.equal(pricePerPerson(7800, 9), 867);
  assert.equal(pricePerPerson(0, 4), 0);
});

test('PayPal-Links in allen üblichen Formen', () => {
  for (const v of ['toni', '@toni', 'paypal.me/toni', 'https://www.paypal.me/toni/5', 'https://www.paypal.com/paypalme/toni', 'https://paypal.com/de/paypalme/toni?x=1', 'https://www.paypal.com/de-DE/paypalme/toni']) assert.equal(paypalHandle(v), 'toni', v);
  for (const v of ['javascript:alert(1)', 'https://evil.de/toni', 'to ni', 'https://www.paypal.com/paypalme/my/profile', 'paypal.me/my']) assert.throws(() => paypalHandle(v), v);
  assert.equal(paypalUrl('toni', 880), 'https://www.paypal.com/paypalme/toni/8.80EUR');
});

test('Bester Termin: meiste Leute, bei Gleichstand der frühere; Dauer zählt', () => {
  let g = setup();
  g = A(g, 'a', 'avail', { cells: slot([18, 19, 20]) });
  g = A(g, 'b', 'avail', { cells: [...slot([19, 20]), ...slot([20], '2027-01-08')] });
  assert.deepEqual(suggest(g.games[0], NOW).map((s) => [s.day, s.start, s.who.length]), [[DAY, '19:00', 2], ['2027-01-08', '20:00', 1]]);
  g.games[0].minutes = 90;
  assert.equal(suggest(g.games[0], NOW)[0].start, '19:00');
  assert.deepEqual(available(g.games[0], DAY, '19:30', 90), ['a', 'b']);
  assert.deepEqual(available(g.games[0], DAY, '20:30', 60), []);
  g.games[0].minutes = 60;
  assert.equal(suggest(g.games[0], `${DAY}T20:00`)[0].day, '2027-01-08');
});

test('Zeiten außerhalb des Fensters werden verworfen; Nachbessern behält die Reihenfolge', async () => {
  let g = A(setup(), 'b', 'avail', { cells: [...slot([19]), ...slot(['03']), 'quatsch', '2030-01-01T19'] });
  assert.deepEqual(g.games[0].avail.b.cells, slot([19]));
  const at = g.games[0].avail.b.at;
  await new Promise((r) => setTimeout(r, 3));
  g = A(g, 'b', 'avail', { cells: slot([20]) });
  assert.equal(g.games[0].avail.b.at, at);
  assert.deepEqual(A(g, 'b', 'avail', { cells: [], none: true }).games[0].avail.b.cells, []);
  assert.equal(A(g, 'b', 'avail', { cells: [] }).games[0].avail.b, undefined);
});

test('Buchen: wer zuerst geantwortet hat ist drin, der Rest wartet', async () => {
  const g = await booked(4);
  assert.deepEqual(g.games[0].players.map((p) => [p.id, p.state, p.pay]), [['a', 'in', 'paid'], ['b', 'in', 'open'], ['c', 'in', 'open'], ['d', 'wait', 'open']]);
  assert.deepEqual(till(g, g.games[0]), { received: 0, expected: 2200, cost: 3000, own: 1100, rest: 300, people: 2 });
});

test('Rechtzeitig absagen: Geld zurück, Warteliste rückt nach', async () => {
  let g = A(await booked(4), 'b', 'claim');
  const r = act(g, 'b', 'cancel', { game: 'g1' }, NOW);
  assert.equal(P(r.group, 'b').refund, 'due');
  assert.equal(P(r.group, 'd').state, 'in');
  assert.deepEqual(r.mails.map((m) => [m.type, m.to]), [['moved-up', ['d']], ['dropped-out', ['a']]]);
  assert.equal(P(A(r.group, 'a', 'refunded', { uid: 'b' }), 'b').refund, 'done');
});

test('Zu spät absagen: Betrag bleibt fällig, bis jemand einspringt', async () => {
  const LATE = '2027-01-07T09:00';
  let g = A(await booked(3), 'b', 'cancel', {}, LATE);
  assert.equal(P(g, 'b').late, true);
  g = A(g, 'b', 'claim', {}, LATE);
  g = joinGroup(g, 'z', LATE);
  g = A(g, 'z', 'join', {}, LATE);
  assert.equal(P(g, 'z').state, 'in');
  assert.deepEqual([P(g, 'b').late, P(g, 'b').refund], [false, 'due']);
});

test('Wieder einsteigen nach Rückzahlung heißt neu zahlen, vorher nicht', async () => {
  let g = A(await booked(3), 'a', 'paid', { uid: 'b' });
  g = A(g, 'b', 'cancel');
  assert.equal(P(A(g, 'b', 'join'), 'b').pay, 'paid');
  g = A(g, 'a', 'refunded', { uid: 'b' });
  assert.deepEqual([P(A(g, 'b', 'join'), 'b').pay, P(A(g, 'b', 'join'), 'b').refund], ['open', null]);
});

test('Spiel absagen: alle Zahler bekommen Geld zurück, Buchung ist dann nicht mehr umkehrbar', async () => {
  let g = A(await booked(3), 'a', 'paid', { uid: 'b' });
  assert.throws(() => A(g, 'a', 'unbook'), /gezahlt/);
  g = A(g, 'a', 'callOff');
  assert.deepEqual([P(g, 'b').refund, P(g, 'c').refund, P(g, 'a').refund], ['due', null, null]);
  assert.throws(() => A(g, 'c', 'join'));
});

test('Nur der Admin darf buchen, Zahlungen bestätigen, entfernen', async () => {
  const g = await booked(3);
  for (const [a, x] of [['settings', { name: 'xx' }], ['book', BOOK], ['paid', { uid: 'b' }], ['refunded', { uid: 'b' }], ['kick', { uid: 'c' }], ['callOff'], ['unbook'], ['drop', { uid: 'c' }], ['remind'], ['createGame']]) assert.throws(() => A(g, 'b', a, x), /Admin/, a);
  assert.throws(() => A(g, 'fremd', 'join'), /nicht in dieser Gruppe/);
  assert.throws(() => A(g, 'b', 'constructor'), /Unbekannte/);
});

test('Mitglieder sehen weder Kosten noch Marge noch fremde Zahlungen', async () => {
  const g = A(await booked(3), 'a', 'paid', { uid: 'c' });
  const v = view(g, 'b', {}, NOW).games[0];
  assert.equal('cost' in v.booking || 'margin' in v.booking, false);
  assert.equal(v.players.find((p) => p.id === 'c').pay, undefined);
  assert.equal(v.players.find((p) => p.id === 'b').pay, 'open');
  assert.equal(view(g, 'a', {}, NOW).games[0].booking.cost, 3000);
});

test('Entfernte Mitglieder kommen nicht über den Link zurück', async () => {
  const g = act(await booked(4), 'a', 'kick', { uid: 'b' }, NOW).group;
  assert.equal(P(g, 'd').state, 'in');
  assert.throws(() => joinGroup(g, 'b', NOW), /Admin/);
});

test('Fristen und Preise werden geprüft', async () => {
  const g = await answered(3);
  for (const bad of [{ day: '2027-01-03' }, { day: '2027-02-31' }, { start: '25:00' }, { price: -1 }, { price: 1.5 }, { cost: NaN }, { payBy: '2027-01-08T10:00' }, { cancelUntil: 'x' }, { place: ' ' }]) assert.throws(() => A(g, 'a', 'book', { ...BOOK, ...bad }), JSON.stringify(bad));
  g.paypal = '';
  assert.throws(() => A(g, 'a', 'book', BOOK), /PayPal/);
  assert.equal(A(g, 'a', 'book', { ...BOOK, price: 0 }).games[0].status, 'booked');
});

test('Phasen und Münchner Zeit', async () => {
  const g = await booked(3);
  assert.equal(phase(g.games[0], '2027-01-07T19:30'), 'booked');
  assert.equal(phase(g.games[0], '2027-01-07T20:00'), 'played');
  assert.equal(nowLocal(new Date('2027-07-01T22:30:00Z')), '2027-07-02T00:30');
  assert.equal(nowLocal(new Date('2027-01-01T23:05:00Z')), '2027-01-02T00:05');
});

test('WhatsApp-Link: auch mitten im kopierten Text, sonst nichts', () => {
  const code = 'AbCdEf12345GhIjKlMnOpQ';
  for (const v of [code, `https://chat.whatsapp.com/${code}`, `chat.whatsapp.com/${code}?mode=ac_t`, `https://chat.whatsapp.com/invite/${code}`, `Öffne diesen Link, um beizutreten: https://chat.whatsapp.com/${code}`].slice(1)) assert.equal(whatsappCode(v), code, v);
  assert.equal(whatsappCode(''), '');
  for (const v of ['https://wa.me/49123', `https://evil.de/?chat.whatsapp.com/`, `https://evilchat.whatsapp.com.evil.de/${code}`, 'javascript:alert(1)']) assert.throws(() => whatsappCode(v), v);
});

test('Kasse übergeben: erst nach der Abrechnung, dann ohne altes PayPal', async () => {
  let g = await booked(3);
  assert.throws(() => A(g, 'b', 'handover', { uid: 'b' }), /nur der Admin/);
  assert.throws(() => A(g, 'a', 'handover', { uid: 'b' }), /abgerechnet/);
  const later = '2027-01-08T10:00';
  assert.throws(() => A(g, 'a', 'handover', { uid: 'b' }, later), /abgerechnet/);
  g = A(g, 'a', 'paid', { uid: 'b' }); g = A(g, 'a', 'paid', { uid: 'c' });
  const before = till(g, g.games[0]);
  const r = act(g, 'a', 'handover', { uid: 'b' }, later);
  assert.deepEqual(r.mails.map((m) => [m.type, m.to]), [['cashier', ['b']]]);
  g = r.group;
  assert.equal(g.adminId, 'b');
  assert.equal(g.paypal, '');
  assert.deepEqual(till(g, g.games[0]), before);
  assert.deepEqual(g.admins, ['a']);
  assert.throws(() => A(g, 'a', 'handover', { uid: 'c' }, later), /gerade hat/);
  assert.equal(A(g, 'a', 'leave', {}, later).members.length, 2);
  assert.throws(() => A(setup(), 'a', 'handover', { uid: 'fremd' }), /nicht in der Gruppe/);
});

test('Tage ändern: passende Zeiten bleiben, alle anderen werden neu gefragt', () => {
  let g = setup();
  g = A(g, 'a', 'avail', { cells: slot([18, 19]) });
  g = A(g, 'b', 'avail', { cells: slot([19], '2027-01-08') });
  g = A(g, 'c', 'avail', { cells: [], none: true });
  const r = act(g, 'a', 'days', { game: 'g1', days: ['2027-01-25', DAY] }, NOW);
  const game = r.group.games[0];
  assert.deepEqual(game.days, [DAY, '2027-01-25']);
  assert.deepEqual(Object.keys(game.avail), ['a']);
  assert.equal(r.mails[0].type, 'new-days');
  assert.deepEqual(act(g, 'a', 'days', { game: 'g1', days: [DAY] }, NOW).mails, []);
  assert.throws(() => A(g, 'b', 'days', { days: [DAY] }), /nur der Admin/);
  assert.throws(() => A(g, 'a', 'days', { days: ['2027-01-03'] }), /gehen nicht/);
  assert.throws(() => A(g, 'a', 'days', { days: ['2028-06-01'] }), /gehen nicht/);
  // Abgelaufene Suche geht mit neuen Tagen weiter.
  assert.equal(phase(A(g, 'a', 'days', { days: ['2027-01-25'] }, '2027-01-12T10:00').games[0], '2027-01-12T10:00'), 'open');
});

test('Teilnehmerzahl: Warteliste rückt nach, nie unter die Dabeien, Preis nach erster Zahlung fest', async () => {
  assert.equal(A(setup(), 'a', 'resize', { spots: 8 }).games[0].spots, 8);
  const g = await booked(5);
  assert.throws(() => A(g, 'b', 'resize', { spots: 4 }), /nur der Admin/);
  assert.throws(() => A(g, 'a', 'resize', { spots: 2 }), /schon dabei/);
  const r = act(g, 'a', 'resize', { game: 'g1', spots: 4, price: 830 }, NOW);
  assert.equal(P(r.group, 'd').state, 'in');
  assert.equal(P(r.group, 'e').state, 'wait');
  assert.deepEqual(r.mails.map((m) => [m.type, m.to]), [['moved-up', ['d']], ['new-price', ['b', 'c']]]);
  const claimed = A(g, 'b', 'claim');
  assert.throws(() => A(claimed, 'a', 'resize', { spots: 4, price: 830 }), /schon jemand gezahlt/);
  assert.equal(A(claimed, 'a', 'resize', { spots: 4 }).games[0].booking.price, 1100);
});

test('Zahlung bestätigt: genau eine Mail an die Person', async () => {
  const g = A(await booked(3), 'b', 'claim');
  const r = act(g, 'a', 'paid', { game: 'g1', uid: 'b' }, NOW);
  assert.deepEqual(r.mails.map((m) => [m.type, m.to]), [['paid', ['b']]]);
  assert.deepEqual(act(r.group, 'a', 'paid', { game: 'g1', uid: 'b' }, NOW).mails, []);
  assert.deepEqual(act(r.group, 'a', 'paid', { game: 'g1', uid: 'b', undo: true }, NOW).mails, []);
});

test('Fristen: 48 Stunden vorher absagen, bei kurzfristigen Spielen wie die Zahlung', () => {
  assert.deepEqual(deadlines('2027-01-07', '19:00', NOW), { payBy: '2027-01-06T18:00', cancelUntil: '2027-01-05T19:00', short: false });
  assert.deepEqual(deadlines('2027-01-05', '20:00', NOW), { payBy: '2027-01-04T18:00', cancelUntil: '2027-01-04T18:00', short: true });
  assert.deepEqual(deadlines('2027-01-04', '10:30', NOW), { payBy: '2027-01-04T10:30', cancelUntil: '2027-01-04T10:30', short: true });
});

test('Spiel löschen: nur Admin, nie gebucht, nie mit offener Rückzahlung', async () => {
  const open = setup();
  assert.throws(() => A(open, 'b', 'remove'), /nur der Admin/);
  const r = act(open, 'a', 'remove', { game: 'g1' }, NOW);
  assert.equal(r.group.games.length, open.games.length - 1);
  assert.deepEqual(r.mails, []);
  const g = A(await booked(3), 'b', 'claim');
  assert.throws(() => A(g, 'a', 'remove'), /zuerst ab/);
  const off = A(g, 'a', 'callOff');
  assert.throws(() => A(off, 'a', 'remove'), /Geld zurück/);
  assert.equal(A(A(off, 'a', 'refunded', { uid: 'b' }), 'a', 'remove').games.length, 0);
});

test('Mehrere Admins: alle dürfen alles, das Geld läuft über eine Person', () => {
  const r = act(setup(), 'a', 'promote', { uid: 'b' }, NOW), g = r.group;
  assert.deepEqual(r.mails.map((m) => [m.type, m.to]), [['promoted', ['b']]]);
  assert.deepEqual([view(g, 'a', {}).isAdmin, view(g, 'b', {}).isAdmin, view(g, 'c', {}).isAdmin], [true, true, false]);
  let n = act(g, 'b', 'settings', { name: 'Neu', paypal: 'paypal.me/bneu' }, NOW).group;
  assert.deepEqual([n.name, n.paypal], ['Neu', g.paypal]);
  n = A(n, 'b', 'resize', { spots: 3 });
  const bk = act(n, 'b', 'book', { game: 'g1', ...BOOK }, NOW);
  assert.deepEqual([bk.mails[0].by, bk.mails[0].to.includes('a'), bk.mails[0].to.includes('b')], ['b', true, false]);
  n = bk.group;
  const pays = (id) => n.games[0].players.find((p) => p.id === id)?.pay;
  if (pays('b')) assert.equal(pays('b'), 'open');
  assert.throws(() => A(n, 'b', 'kick', { uid: 'a' }), /läuft das Geld/);
  assert.throws(() => A(n, 'b', 'demote', { uid: 'a' }), /läuft das Geld/);
  assert.throws(() => A(n, 'b', 'handover', { uid: 'b' }), /gerade hat/);
  assert.throws(() => A(n, 'a', 'leave'), /läuft das Geld/);
  n = A(A(n, 'b', 'callOff'), 'b', 'promote', { uid: 'c' });
  assert.deepEqual(A(n, 'b', 'kick', { uid: 'c' }).admins, ['b']);
  assert.throws(() => A(A(n, 'c', 'demote', { uid: 'b' }), 'b', 'callOff'), /nur der Admin/);
  for (const k of ['settings', 'resize', 'book', 'callOff', 'remove', 'kick', 'promote', 'demote', 'handover', 'createGame']) assert.throws(() => A(g, 'c', k, {}), /nur der Admin/, k);
});

test('Google-Maps-Link: nur Google Maps, nur Admins, bleibt beim Buchen erhalten', () => {
  for (const [v, want] of [['', ''], ['https://maps.app.goo.gl/AbC123?g_st=ic', 'https://maps.app.goo.gl/AbC123?g_st=ic'], ['maps.app.goo.gl/AbC123', 'https://maps.app.goo.gl/AbC123'],
    ['Schau mal: SoccArena\nhttps://maps.app.goo.gl/AbC123', 'https://maps.app.goo.gl/AbC123'], ['http://goo.gl/maps/xyz', 'https://goo.gl/maps/xyz'],
    ['https://www.google.de/maps/place/Olympiapark', 'https://www.google.de/maps/place/Olympiapark'], ['https://www.google.co.uk/maps?q=a', 'https://www.google.co.uk/maps?q=a'], ['https://maps.google.com/?q=1,2', 'https://maps.google.com/?q=1,2']]) assert.equal(mapsUrl(v), want, v);
  for (const v of ['quatsch', 'javascript:alert(1)//google.com/maps', 'https://evil.de/google.com/maps', 'https://google.com.evil.de/maps', 'https://www.google.com/url?q=evil', 'https://www.google.com/mapsevil', 'https://google.com@evil.de/maps', 'https://x:y@google.com/maps', 'https://maps.app.goo.gl/', 'https://goo.gl/abc']) assert.throws(() => mapsUrl(v), /kein Google-Maps-Link/, v);
  const map = 'https://maps.app.goo.gl/AbC123';
  assert.throws(() => A(setup(), 'b', 'map', { map }), /nur der Admin/);
  let g = A(setup(), 'a', 'map', { map });
  assert.equal(view(g, 'b', {}).games[0].map, map);
  g = A(g, 'a', 'book', BOOK);
  assert.equal(view(g, 'b', {}).games[0].map, map);
  assert.equal(A(g, 'a', 'map', { map: '' }).games[0].map, '');
  assert.throws(() => A(A(g, 'a', 'callOff'), 'a', 'map', { map }), /vorbei/);
});

test('Aufschlag: 50 Cent pro Person als Vorschlag, gleich bei anderer Teilnehmerzahl', () => {
  assert.equal(suggestPrice(8000, 10), 850);
  assert.equal(suggestPrice(0, 10), 0);
  assert.equal(repriced({ cost: 8000, price: 850, spots: 10 }, 8), 1050);
  assert.equal(repriced({ cost: 8000, price: 800, spots: 10 }, 8), 1000);
  assert.equal(repriced({ cost: 8000, price: 700, spots: 10 }, 8), 1000);
  assert.equal(repriced({ cost: 8000, price: 0, spots: 10 }, 8), 0);
});

test('Kasse übernehmen: erst nach der Abrechnung, vorheriger Kassenwart bleibt Admin', async () => {
  let g = A(await booked(3), 'a', 'promote', { uid: 'b' });
  const later = '2027-01-08T10:00';
  assert.throws(() => A(g, 'c', 'takeover', {}, later), /nur der Admin/);
  assert.throws(() => A(g, 'b', 'takeover', {}, later), /abgerechnet/);
  g = A(A(g, 'a', 'paid', { uid: 'b' }), 'a', 'paid', { uid: 'c' });
  const before = till(g, g.games[0]), r = act(g, 'b', 'takeover', {}, later);
  assert.deepEqual([r.group.adminId, r.group.admins, r.group.paypal], ['b', ['a'], '']);
  assert.deepEqual(r.mails.map((m) => [m.type, m.to, m.by]), [['till-moved', ['a'], 'b']]);
  assert.deepEqual(till(r.group, r.group.games[0]), before);
});
