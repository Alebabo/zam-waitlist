import test from 'node:test';
import assert from 'node:assert/strict';

const sent = [];
process.env.RESEND_API_KEY = 'test';
globalThis.fetch = async (url, o = {}) => {
  if (o.body && String(url).includes('/emails')) sent.push(...[JSON.parse(o.body)].flat());
  return { ok: !String(url).includes('/contacts/neu') || o.method === 'PATCH', status: 404, json: async () => ({}), text: async () => '' };
};
const { sendCode, sendMails } = await import('../api/_lib/mail.js');
const join = (await import('../api/join.js')).default, confirm = (await import('../api/confirm.js')).default;
const res = () => { const r = { setHeader() {}, status: (c) => (r.code = c, r), json: (b) => (r.body = b, r), send: (b) => (r.body = b, r) }; return r; };

const users = { a: { name: 'Toni Huber', email: 'a@example.com' }, b: { name: 'Mia <i>Schuster', email: 'b@example.com' }, c: { name: 'Ben Adler', email: 'c@example.com' } };
const booking = { day: '2027-01-26', start: '19:00', minutes: 60, place: 'SoccArena <Platz 2>', price: 860, payBy: '2027-01-25T18:00', cancelUntil: '2027-01-24T19:00' };
const group = { name: 'Isar & Kicker', adminId: 'a', games: [
  { id: 'g', sport: 'fussball', map: 'https://www.google.com/maps?q=a&b="x', spots: 10, booking, players: [{ id: 'a', state: 'in' }, { id: 'b', state: 'in' }, { id: 'c', state: 'wait', refund: 'due' }] },
  { id: 'o', sport: 'squash', spots: 2, booking: null, players: [] }] };

const TYPES = ['booked', 'remind-pay', 'paid', 'new-price', 'moved-up', 'dropped-out', 'dropped', 'off'];

test('Mails: normaler Text, nur fett, kursiv und Links, Eingaben bleiben Text', async () => {
  await sendCode('b@example.com', '482913');
  await sendMails([
    ...['poll', 'remind-poll', 'new-days', 'off'].map((type) => ({ type, to: ['b'], gameId: 'o' })), { type: 'promoted', to: ['b'] }, { type: 'cashier', to: ['b'] }, { type: 'till-moved', to: ['b'] },
    ...TYPES.map((type) => ({ type, to: ['b'], who: 'c', gameId: 'g' })), { type: 'booked', to: ['c'], gameId: 'g' },
  ], { group, code: 'abc', users, site: 'https://zamspielen.de' });
  const r = res();
  await join({ method: 'POST', body: { email: 'neu@example.com' } }, r);
  assert.equal(r.code, 200);
  const q = new URL(sent.at(-1).text.match(/https:\S+confirm\S+/)[0]).searchParams, c = res();
  await confirm({ method: 'POST', body: Object.fromEntries(q) }, c);
  assert.equal(c.code, 200);

  assert.equal(sent.length, 19);
  for (const m of sent) {
    const tags = new Set([...m.html.matchAll(/<\/?([a-z]+)/g)].map((x) => x[1]));
    for (const t of tags) assert.ok(['html', 'meta', 'body', 'p', 'b', 'i', 'a', 'br'].includes(t), `${m.subject}: ${t}`);
    assert.equal((m.html.match(/<b>/g) || []).length, (m.html.match(/<\/b>/g) || []).length);
    for (const v of [m.html, m.text, m.subject]) assert.doesNotMatch(v, /undefined|null|NaN|\\n|[\uE000-\uE006]|\[object/, m.subject);
    assert.doesNotMatch(m.text, /<b>|&amp;/);
    assert.match(m.html, /Servus/);
    assert.equal(m.reply_to, 'alessandro@zamspielen.de', m.subject);
  }
  const set = sent.find((m) => m.subject.startsWith('Fußball steht'));
  assert.match(set.html, /SoccArena &lt;Platz 2&gt;/);
  assert.match(set.html, /<a href="https:\/\/www\.google\.com\/maps\?q=a&amp;b=&quot;x">In Google Maps öffnen<\/a>/);
  assert.match(set.text, /In Google Maps öffnen: https:/);
  if (process.env.MAIL_OUT) (await import('node:fs')).writeFileSync(process.env.MAIL_OUT, JSON.stringify(sent));
});

test('Mails zum Bezahlen führen direkt zu PayPal, mit Betrag', async () => {
  const player = (id, x) => ({ id, state: 'in', pay: 'open', ...x });
  const mails = async (g, to, type) => {
    sent.length = 0;
    await sendMails([{ type, to, gameId: 'g' }], { group: { ...group, paypal: 'toni', ...g, games: [{ ...group.games[0], players: [player('a'), player('b'), player('c', { pay: 'paid' })] }] }, code: 'abc', users, site: 'https://zamspielen.de' });
    return sent.map((m) => m.html);
  };
  const link = '<a href="https://www.paypal.com/paypalme/toni/8.60EUR">8,60\u00a0€ mit PayPal zahlen</a>';
  for (const type of ['booked', 'remind-pay', 'new-price', 'moved-up']) {
    const [mia] = await mails({}, ['b'], type);
    assert.ok(mia.includes(link), type);
    assert.ok(mia.includes('<a href="https://zamspielen.de/app/g/abc/g">Zum Spiel</a>'), type);
  }
  for (const html of await mails({}, ['a', 'c'], 'booked')) assert.doesNotMatch(html, /paypalme/); // Kasse und wer schon gezahlt hat
  assert.doesNotMatch((await mails({ paypal: '' }, ['b'], 'booked'))[0], /paypalme/);
  assert.doesNotMatch((await mails({}, ['b'], 'paid'))[0], /paypalme/);
});
