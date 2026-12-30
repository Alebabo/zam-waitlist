import test from 'node:test';
import assert from 'node:assert/strict';
import { act, available, joinGroup, newGroup, nowLocal, paypalHandle, paypalUrl, phase, pricePerPerson, suggest, till, view } from '../app/domain.js';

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
const BOOK = { day: DAY, start: '19:00', minutes: 60, place: 'Halle', cost: 3000, margin: 10, price: 1100, spots: 3, payBy: '2027-01-06T18:00', cancelUntil: '2027-01-06T18:00' };
const booked = async (n, over = {}) => A(await answered(n), 'a', 'book', { ...BOOK, ...over });
const P = (g, id) => g.games[0].players.find((p) => p.id === id);

test('Preis: 10 % Marge, auf 10 Cent aufgerundet, ohne Gleitkommafehler', () => {
  assert.equal(pricePerPerson(8000, 10, 10), 880);
  assert.equal(pricePerPerson(8500, 10, 10), 940);
  assert.equal(pricePerPerson(0, 10, 10), 0);
  for (let c = 1; c < 20000; c += 37) for (let n = 2; n < 15; n++) assert.ok(pricePerPerson(c, 10, n) * n * 100 >= c * 110);
});

test('PayPal-Links in allen üblichen Formen', () => {
  for (const v of ['toni', '@toni', 'paypal.me/toni', 'https://www.paypal.me/toni/5', 'https://www.paypal.com/paypalme/toni', 'https://paypal.com/de/paypalme/toni?x=1']) assert.equal(paypalHandle(v), 'toni', v);
  for (const v of ['javascript:alert(1)', 'https://evil.de/toni', 'to ni']) assert.throws(() => paypalHandle(v), v);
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
  assert.deepEqual(till(g, g.games[0]), { received: 0, expected: 2200, cost: 3000, own: 1100, margin: 300, people: 2 });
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
