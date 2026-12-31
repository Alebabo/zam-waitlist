// Integrationstest gegen echtes Postgres: TEST_DATABASE_URL=postgres://… npm test
// Achtung: legt Daten im Schema "zam" an und löscht das Schema vorher. Nur mit Wegwerf-Datenbank.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';

const url = process.env.TEST_DATABASE_URL;
const opt = { skip: url ? false : 'TEST_DATABASE_URL fehlt' };
let base, server, sql, log;

before(async () => {
  if (!url) return;
  Object.assign(process.env, { DATABASE_URL: url, PORT: '0', ZAM_ADMIN_EMAILS: 'admin@example.com, bild@example.com' });
  delete process.env.RESEND_API_KEY;
  ({ sql } = await import('../api/_lib/db.js'));
  await sql`drop schema if exists zam cascade`;
  log = [];
  console.log = (m) => log.push(String(m));
  ({ server } = await import('../dev.js'));
  await new Promise((r) => (server.listening ? r() : server.once('listening', r)));
  base = `http://localhost:${server.address().port}`;
});
after(async () => { if (url) { server.close(); server.closeAllConnections(); await sql.end(); } });

function client() {
  let cookie = '';
  const call = async (op, body = {}, headers = {}) => {
    const r = await fetch(`${base}/api/app`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: JSON.stringify({ op, ...body }) });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: r.status, set, ...(await r.json()) };
  };
  call.cookie = () => cookie;
  return call;
}
const codeFor = (email) => log.findLast((l) => l.startsWith(`[code] ${email}`)).split(' ')[2];
async function login(email, name) {
  const c = client();
  await c('start', { email });
  const v = await c('verify', { email, code: codeFor(email) });
  assert.equal(v.me.name, null);
  if (name) assert.equal((await c('profile', { name })).me.name, name);
  return c;
}

test('Anmeldung: Code, Name Pflicht, Bild optional, Code nur einmal gültig', opt, async () => {
  const c = client();
  assert.equal((await c('start', { email: 'keine-mail' })).status, 400);
  await c('start', { email: ' Toni@Example.com ' });
  const code = codeFor('toni@example.com');
  const wrong = code === '000000' ? '111111' : '000000';
  assert.equal((await c('verify', { email: 'toni@example.com', code: wrong })).status, 400);
  const v = await c('verify', { email: 'toni@example.com', code });
  assert.match(v.set, /HttpOnly; SameSite=Lax/);
  assert.equal((await client()('verify', { email: 'toni@example.com', code })).status, 400);
  assert.equal((await c('home')).status, 403);
  assert.equal((await c('profile', { name: ' ' })).status, 400);
  assert.equal((await c('profile', { name: 'Toni', avatar: 'data:image/png;base64,PHN2Zz4=' })).status, 400);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const p = await c('profile', { name: 'Toni', avatar: png });
  const img = await fetch(base + p.me.avatar, { headers: { cookie: c.cookie() } });
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal((await img.arrayBuffer()).byteLength, 70);
  assert.equal((await fetch(base + p.me.avatar)).status, 401);
  await c('logout');
  assert.equal((await c('me')).me, null);
});

test('Nach fünf Fehlversuchen ist der Code gesperrt, auch parallel', opt, async () => {
  const c = client(), email = 'brute@example.com';
  await c('start', { email });
  const code = codeFor(email), wrong = code === '000000' ? '111111' : '000000';
  await Promise.all(Array.from({ length: 12 }, () => c('verify', { email, code: wrong })));
  assert.equal((await c('verify', { email, code })).status, 400);
});

test('Mail-Bombing wird begrenzt', opt, async () => {
  const c = client(), s = [];
  for (let i = 0; i < 6; i++) s.push((await c('start', { email: 'opfer@example.com' })).status);
  assert.deepEqual(s, [200, 200, 200, 200, 200, 429]);
});

test('Ganzer Ablauf mit gleichzeitigen Antworten', opt, async () => {
  const admin = await login('admin@example.com', 'Ada Admin');
  const { code } = await admin('createGroup', { name: 'Kicker', paypal: 'paypal.me/ada' });
  const inv = await client()('invite', { code });
  assert.deepEqual([inv.name, inv.admin, inv.count], ['Kicker', 'Ada', 1]);
  const people = await Promise.all(['b', 'c', 'd', 'e'].map((x) => login(`${x}@example.com`, `${x}${x}`)));
  assert.equal((await people[0]('group', { code })).status, 404);
  await Promise.all(people.map((p) => p('join', { code })));
  const day = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), prev = new Date(Date.now() + 4 * 864e5).toISOString().slice(0, 10);
  const made = await admin('act', { code, action: 'createGame', args: { id: 'boese', sport: 'padel', days: [day], from: 18, to: 21, minutes: 60, spots: 4 } });
  assert.notEqual(made.id, 'boese');
  assert.equal(made.group.members.length, 5);
  const game = made.id, all = [admin, ...people];
  await Promise.all(all.map((p) => p('act', { code, action: 'avail', args: { game, cells: [`${day}T19`] } })));
  const g = (await admin('group', { code })).group;
  assert.equal(Object.keys(g.games[0].avail).length, 5);
  const b = await admin('act', { code, action: 'book', args: { game, day, start: '19:00', minutes: 60, place: 'Court 1', cost: 4000, price: 1100, spots: 4, payBy: `${prev}T18:00`, cancelUntil: `${prev}T18:00` } });
  assert.equal(b.group.games[0].players.filter((p) => p.state === 'in').length, 4);
  assert.equal(log.filter((l) => l.startsWith('[mail]') && l.includes('Padel steht')).length, 4);
  const mine = (await people[0]('group', { code })).group;
  assert.equal(JSON.stringify(mine).includes('margin'), false);
  assert.equal(JSON.stringify(mine).includes('example.com'), false);
  assert.equal((await people[0]('act', { code, action: 'paid', args: { game, uid: 'x' } })).status, 400);
  await admin('act', { code, action: 'kick', args: { uid: mine.people && Object.keys(mine.people).find((i) => mine.people[i].name === 'bb') } });
  assert.equal((await people[0]('group', { code })).status, 404);
  assert.equal((await people[0]('join', { code })).status, 400);
});

test('Gruppenbild und Link-Vorschau: nur Admin ändert, Crawler sehen es ohne Anmeldung', opt, async () => {
  const admin = await login('bild@example.com', 'Resi "R" Bild'), other = await login('gast@example.com', 'Gast');
  const { code } = await admin('createGroup', { name: 'Kicker <b>&"', whatsapp: 'https://chat.whatsapp.com/AbCdEf12345GhIjKlMnOpQ' });
  await other('join', { code });
  const page = async (c = code) => { const r = await fetch(`${base}/g/${c}`); return { csp: r.headers.get('content-security-policy'), status: r.status, html: await r.text() }; };
  let p = await page();
  assert.match(p.csp, /default-src/);
  assert.match(p.html, /og:title" content="Spiel mit bei Kicker &lt;b&gt;&amp;&quot;"/);
  assert.match(p.html, /og:image" content="http:[^"]+\/app\/share\.jpg"/);
  assert.match(p.html, /og:description" content="Resi lädt dich ein/);
  assert.equal(p.html.includes('chat.whatsapp.com'), false);
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  assert.equal((await other('groupImage', { code, args: { image } })).status, 403);
  assert.equal((await admin('groupImage', { code, args: { image: 'data:image/png;base64,PHN2Zz4=' } })).status, 400);
  const { group } = await admin('groupImage', { code, args: { image } });
  const url = (await page()).html.match(/og:image" content="([^"]+)"/)[1].replaceAll('&amp;', '&');
  assert.equal(url, base + group.image);
  const img = await fetch(url);
  assert.deepEqual([img.status, img.headers.get('content-type'), (await img.arrayBuffer()).byteLength], [200, 'image/png', 70]);
  assert.equal((await client()('invite', { code })).image, group.image);
  assert.equal(JSON.stringify(await client()('invite', { code })).includes('AbCdEf'), false);
  assert.equal((await other('group', { code })).group.whatsapp, 'AbCdEf12345GhIjKlMnOpQ');
  assert.equal((await admin('groupImage', { code, args: { image: null } })).group.image, null);
  assert.equal((await fetch(url)).status, 404);
  p = await page('gibtsnicht1');
  assert.equal(p.status, 200);
  assert.match(p.html, /og:title" content="Spiel mit bei Zam"/);
  const uid = group.members.find((m) => m.id !== group.adminId).id;
  assert.equal((await admin('act', { code, action: 'promote', args: { uid } })).group.isAdmin, true);
  assert.equal((await other('group', { code })).group.isAdmin, true);
  assert.ok(log.some((l) => l.startsWith('[mail] gast@example.com: Du bist jetzt Admin')));
  assert.equal((await other('act', { code, action: 'takeover' })).status, 403);
  await admin('act', { code, action: 'handover', args: { uid } });
  assert.equal((await other('group', { code })).group.adminId, uid);
  assert.notEqual((await admin('act', { code, action: 'takeover' })).group.adminId, uid);
  assert.ok(log.some((l) => l.startsWith('[mail] gast@example.com: Resi "R" Bild hat jetzt die Kasse')));
});

test('Fremde Formulare und Methoden werden abgelehnt', opt, async () => {
  assert.equal((await client()('me', {}, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await fetch(`${base}/api/app`)).status, 405);
  assert.equal((await client()('constructor')).status, 401);
});

test('Angemeldet bleiben: jeder Besuch verlängert um ein Jahr, höchstens einmal am Tag', opt, async () => {
  const c = await login('bleibt@example.com', 'Bea'), call = () => fetch(`${base}/api/app`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: c.cookie() }, body: '{"op":"me"}' });
  assert.equal((await call()).headers.get('set-cookie'), null);
  await sql`update zam.sessions set expires_at = now() + interval '3 days' where user_id = (select id from zam.users where email = 'bleibt@example.com')`;
  const r = await call();
  assert.match(r.headers.get('set-cookie'), /Max-Age=31536000/);
  assert.equal(r.headers.get('set-cookie').split(';')[0], c.cookie());
  const [s] = await sql`select expires_at > now() + interval '364 days' as ok from zam.sessions where user_id = (select id from zam.users where email = 'bleibt@example.com')`;
  assert.equal(s.ok, true);
  await sql`update zam.sessions set expires_at = now() - interval '1 second' where user_id = (select id from zam.users where email = 'bleibt@example.com')`;
  assert.equal((await (await call()).json()).me, null);
});

test('Auftragsbestätigung: Admin lädt hoch, Gruppe öffnet, Fremde nicht', opt, async () => {
  const boss = client();
  await boss('start', { email: 'bild@example.com' });
  await boss('verify', { email: 'bild@example.com', code: codeFor('bild@example.com') });
  await boss('profile', { name: 'Resi' });
  const { code } = await boss('createGroup', { name: 'Belege', paypal: 'resi' });
  const mate = await login('beleg@example.com', 'Bert');
  await mate('join', { code });
  const day = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  const { id: game } = await boss('act', { code, action: 'createGame', args: { sport: 'fussball', place: '', days: [day], from: 17, to: 22, minutes: 60, spots: 10 } });
  const pdf = `data:application/pdf;base64,${Buffer.from('%PDF-1.4 Test').toString('base64')}`;
  const send = (c, file, extra) => c('act', { code, action: 'receipt', args: { game, file, ...extra } });
  assert.equal((await send(boss, pdf)).status, 400, 'erst nach dem Buchen');
  const b = await boss('act', { code, action: 'book', args: { game, day, start: '18:00', minutes: 60, place: 'Halle', cost: 5100, price: 900, spots: 6, payBy: `${day}T12:00`, cancelUntil: `${day}T12:00` } });
  assert.equal(b.status, 200, b.error);
  assert.equal((await send(mate, pdf)).status, 400);
  assert.equal((await send(boss, `data:application/pdf;base64,${Buffer.from('<html>').toString('base64')}`)).status, 400);
  assert.equal((await send(boss, 'data:text/html;base64,PGI+')).status, 400);
  assert.equal((await send(boss, undefined, { v: 'geschmuggelt' })).status, 400);
  assert.equal((await send(boss, `data:application/pdf;base64,${Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(3_000_000)]).toString('base64')}`)).status, 400);
  assert.equal((await send(boss, pdf)).status, 200);
  const link = async () => (await mate('group', { code })).group.games[0].receipt;
  const url = base + await link(), r = await fetch(url);
  assert.deepEqual([r.status, r.headers.get('content-type'), await r.text()], [200, 'application/pdf', '%PDF-1.4 Test']);
  assert.match(r.headers.get('content-disposition'), /^inline/);
  assert.equal((await fetch(url.replace(/sig=.{4}/, 'sig=AAAA'))).status, 404);
  assert.equal((await fetch(url.replace(/exp=(\d+)/, (_, n) => `exp=${+n + 99}`))).status, 404);
  await send(boss, pdf);
  assert.equal((await fetch(url)).status, 404, 'ersetzte Datei ist weg');
  assert.equal((await fetch(base + await link())).status, 200);
  await send(boss, null);
  assert.equal(await link(), null);
  await send(boss, pdf);
  await boss('act', { code, action: 'unbook', args: { game } });
  assert.equal((await sql`select 1 from zam.receipts`).length, 0);
});
