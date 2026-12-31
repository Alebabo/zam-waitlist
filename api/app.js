import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { act, Err, isAdmin, joinGroup, newGroup, nowLocal, view } from '../app/domain.js';
import { allow, hasDb, migrate, sql } from './_lib/db.js';
import { sendCode, sendMails } from './_lib/mail.js';
import { imageUrl } from './share.js';

const COOKIE = 'zam_session';
const DAYS = 365; // Verlängert sich bei jedem Besuch, siehe me()
const SECRET = process.env.RESEND_API_KEY || 'nur-lokal';
const sha = (v) => createHash('sha256').update(v).digest('hex');
const codeHash = (email, code) => createHmac('sha256', SECRET).update(`login:${email}:${code}`).digest('hex');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ADMINS = (process.env.ZAM_ADMIN_EMAILS || '').toLowerCase().split(/[\s,]+/).filter(Boolean);
const mayCreate = (user) => !ADMINS.length || ADMINS.includes(user.email);

// Signierter Link statt Cookie: PDFs öffnen auf dem iPhone oft in einem Fenster ohne Anmeldung.
// Nur Mitglieder bekommen ihn. Er gilt 7 bis 8 Tage und bleibt einen Tag lang gleich.
const receiptSig = (code, game, v, exp) => createHmac('sha256', SECRET).update(`receipt:${code}:${game}:${v}:${exp}`).digest('base64url');
const receiptUrl = (code, g) => {
  const exp = Math.floor(Date.now() / 864e5) + 8;
  return `/api/app?${new URLSearchParams({ receipt: g.receipt, code, game: g.id, exp, sig: receiptSig(code, g.id, g.receipt, exp) })}`;
};

class Http extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const cookie = (req) => (req.headers.cookie || '').match(new RegExp(`(?:^|; )${COOKIE}=([\\w-]+)`))?.[1];
const setCookie = (req, res, value, days) => {
  const local = /^(localhost|127\.)/.test(req.headers.host || '');
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${days * 86400}${local ? '' : '; Secure'}`);
};
const avatarUrl = (u) => (u.has_avatar ? `/api/app?avatar=${u.id}&v=${u.avatar_v}` : null);
const me = (u) => ({ id: u.id, email: u.email, name: u.name, avatar: avatarUrl(u), mayCreate: mayCreate(u), team: ADMINS.includes(u.email) });
const dress = (code, data, uid, users) => {
  const v = view(data, uid, users);
  return { code, ...v, image: imageUrl(code, data), games: v.games.map((g) => (g.receipt ? { ...g, receipt: receiptUrl(code, g) } : g)) };
};
const show = async (code, data, uid) => dress(code, data, uid, await usersOf(data));
const site = (req) => `${/^(localhost|127\.)/.test(req.headers.host) ? 'http' : 'https'}://${req.headers.host}`;

async function currentUser(req) {
  const token = cookie(req);
  if (!token) return null;
  const [u] = await sql`
    select u.id, u.email, u.name, u.avatar_v, u.avatar is not null as has_avatar
    from zam.sessions s join zam.users u on u.id = s.user_id
    where s.hash = ${sha(token)} and s.expires_at > now()`;
  return u ?? null;
}

async function usersOf(group) {
  const ids = new Set(group.members.map((m) => m.id));
  for (const g of group.games) for (const p of g.players) ids.add(p.id);
  const rows = await sql`
    select id, email, name, avatar_v, avatar is not null as has_avatar from zam.users where id in ${sql([...ids])}`;
  return Object.fromEntries(rows.map((u) => [u.id, { name: u.name, email: u.email, avatar: avatarUrl(u) }]));
}

/** Lädt eine Gruppe, wendet fn unter Sperre an und speichert sie samt Mitgliederindex. */
const change = (code, fn, also) => sql.begin(async (tx) => {
  const [row] = await tx`select id, data from zam.groups where code = ${code} for update`;
  if (!row) throw new Http(404, 'Diese Gruppe gibt es nicht.');
  const result = fn(row.data);
  if (result.group !== row.data) {
    const ids = result.group.members.map((m) => m.id);
    await tx`update zam.groups set data = ${tx.json(result.group)} where id = ${row.id}`;
    await tx`delete from zam.members where group_id = ${row.id} and user_id not in ${tx(ids)}`;
    // Dateien gelöschter Spiele und zurückgenommener Buchungen gehen mit.
    const kept = result.group.games.filter((g) => g.receipt).map((g) => g.id);
    await tx`delete from zam.receipts where group_id = ${row.id} and not (game_id = any(${kept}))`;
    await tx`insert into zam.members ${tx(ids.map((user_id) => ({ group_id: row.id, user_id })))} on conflict do nothing`;
  }
  await also?.(tx, row.id);
  return result;
});

// 31 Zeichen ohne Verwechslungsgefahr, 10 Stellen: nicht zu erraten.
const inviteCode = () => Array.from({ length: 10 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[randomInt(31)]).join('');

function readImage(dataUrl, max = 150_000) {
  const m = String(dataUrl).match(/^data:image\/(jpeg|webp|png);base64,([A-Za-z0-9+/=]+)$/);
  const bytes = m && Buffer.from(m[2], 'base64');
  const real = bytes && (
    (m[1] === 'jpeg' && bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])))
    || (m[1] === 'png' && bytes.subarray(1, 4).toString() === 'PNG')
    || (m[1] === 'webp' && bytes.subarray(8, 12).toString() === 'WEBP'));
  if (!real) throw new Http(400, 'Dieses Bild geht nicht. Nimm ein JPG oder PNG.');
  if (bytes.length > max) throw new Http(400, 'Das Bild ist zu groß.');
  return { bytes, type: `image/${m[1]}` };
}

/** PDF oder Foto. Vercel nimmt höchstens 4,5 MB je Anfrage an, als base64 sind das gut 3 MB. */
function readReceipt(dataUrl) {
  const pdf = String(dataUrl).match(/^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/);
  if (!pdf) return readImage(dataUrl, 3_000_000);
  const bytes = Buffer.from(pdf[1], 'base64');
  if (bytes.subarray(0, 5).toString() !== '%PDF-') throw new Http(400, 'Diese Datei ist kein PDF.');
  if (bytes.length > 3_000_000) throw new Http(400, 'Das PDF ist zu groß. Höchstens 3 MB.');
  return { bytes, type: 'application/pdf' };
}

// ---- ohne Anmeldung ----
const open = {
  async me({ user, req, res }) {
    if (user) {
      // Höchstens einmal am Tag verlängern. Wer Zam benutzt, muss sich so nie neu anmelden.
      const token = cookie(req);
      const [renewed] = await sql`
        update zam.sessions set expires_at = now() + ${DAYS} * interval '1 day'
        where hash = ${sha(token)} and expires_at < now() + ${DAYS - 1} * interval '1 day' returning hash`;
      if (renewed) setCookie(req, res, token, DAYS);
    }
    return { me: user && me(user) };
  },

  async invite({ body }) {
    const [row] = await sql`select data from zam.groups where code = ${String(body.code)}`;
    if (!row) throw new Http(404, 'Diesen Einladungslink gibt es nicht. Frag nach einem neuen.');
    const users = await usersOf(row.data);
    return { name: row.data.name, admin: users[row.data.adminId].name.split(' ')[0], count: row.data.members.length, image: imageUrl(body.code, row.data) };
  },

  async start({ body, req }) {
    const email = String(body.email || '').trim().toLowerCase();
    if (!EMAIL.test(email) || email.length > 254) throw new Http(400, 'Diese E-Mail stimmt nicht. Prüf sie nochmal.');
    const ip = String(req.headers['x-real-ip'] || req.socket?.remoteAddress || '');
    if (!(await allow(`ip:${sha(ip)}`, 40, 3600))) throw new Http(429, 'Zu viele Versuche. Probier es in einer Stunde nochmal.');
    if (!(await allow(`mail:${sha(email)}`, 5, 900))) throw new Http(429, 'Du hast schon mehrere Codes bekommen. Warte 15 Minuten.');
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    await sql`
      insert into zam.codes (email, hash, expires_at) values (${email}, ${codeHash(email, code)}, now() + interval '10 minutes')
      on conflict (email) do update set hash = excluded.hash, tries = 0, expires_at = excluded.expires_at`;
    if (!process.env.VERCEL && !process.env.RESEND_API_KEY) console.log(`[code] ${email} ${code}`);
    try { await sendCode(email, code); } catch (e) {
      console.error('Login-Mail', e);
      throw new Http(502, 'Die Mail ging nicht raus. Probier es gleich nochmal.');
    }
    return { email };
  },

  async verify({ body, req, res }) {
    const email = String(body.email || '').trim().toLowerCase();
    const code = String(body.code || '').replace(/\D/g, '');
    // Erst zählen, dann vergleichen: parallele Versuche umgehen das Limit nicht.
    const [row] = await sql`
      update zam.codes set tries = tries + 1
      where email = ${email} and tries < 5 and expires_at > now() returning hash`;
    if (!row) throw new Http(400, 'Der Code ist abgelaufen. Lass dir einen neuen schicken.');
    if (!timingSafeEqual(Buffer.from(row.hash), Buffer.from(codeHash(email, code)))) throw new Http(400, 'Der Code stimmt nicht.');
    const used = await sql`delete from zam.codes where email = ${email} and hash = ${row.hash} returning email`;
    if (!used.length) throw new Http(400, 'Der Code wurde schon benutzt.');
    await sql`insert into zam.users (email) values (${email}) on conflict (email) do nothing`;
    const [u] = await sql`select id, email, name, avatar_v, avatar is not null as has_avatar from zam.users where email = ${email}`;
    const token = randomBytes(32).toString('base64url');
    await sql`delete from zam.sessions where expires_at < now()`;
    await sql`insert into zam.sessions (hash, user_id, expires_at) values (${sha(token)}, ${u.id}, now() + ${DAYS} * interval '1 day')`;
    setCookie(req, res, token, DAYS);
    return { me: me(u) };
  },

  async logout({ req, res }) {
    const token = cookie(req);
    if (token) await sql`delete from zam.sessions where hash = ${sha(token)}`;
    setCookie(req, res, '', 0);
    return {};
  },
};

// ---- mit bestätigter E-Mail ----
const authed = {
  async profile({ user, body }) {
    const name = String(body.name || '').replace(/\s+/g, ' ').trim();
    if (name.length < 2 || name.length > 40) throw new Http(400, 'Wie heißt du? Mindestens 2 Zeichen.');
    await sql`update zam.users set name = ${name} where id = ${user.id}`;
    if (body.avatar === null) {
      await sql`update zam.users set avatar = null, avatar_type = null where id = ${user.id}`;
    } else if (body.avatar) {
      const { bytes, type } = readImage(body.avatar);
      await sql`update zam.users set avatar = ${bytes}, avatar_type = ${type}, avatar_v = avatar_v + 1 where id = ${user.id}`;
    }
    const [u] = await sql`select id, email, name, avatar_v, avatar is not null as has_avatar from zam.users where id = ${user.id}`;
    return { me: me(u) };
  },
};

// ---- mit Profil ----
const named = {
  async home({ user }) {
    const rows = await sql`
      select g.code, g.data from zam.groups g join zam.members m on m.group_id = g.id
      where m.user_id = ${user.id} order by g.created_at`;
    const groups = await Promise.all(rows.map((r) => show(r.code, r.data, user.id)));
    return { groups };
  },
  async createGroup({ user, body }) {
    if (!mayCreate(user)) throw new Http(403, 'Im Piloten legt nur das Zam-Team Gruppen an.');
    if (!(await allow(`group:${user.id}`, 10, 86400))) throw new Http(429, 'Mehr als zehn Gruppen am Tag gehen nicht.');
    const code = inviteCode();
    const group = newGroup(body, user.id, nowLocal());
    await sql.begin(async (tx) => {
      const [{ id }] = await tx`insert into zam.groups (code, data) values (${code}, ${tx.json(group)}) returning id`;
      await tx`insert into zam.members (group_id, user_id) values (${id}, ${user.id})`;
    });
    return { code };
  },
  async join({ user, body }) {
    const code = String(body.code);
    await change(code, (g) => ({ group: joinGroup(g, user.id, nowLocal()) }));
    return { code };
  },
  async group({ user, body }) {
    const [row] = await sql`
      select g.code, g.data from zam.groups g join zam.members m on m.group_id = g.id
      where g.code = ${String(body.code)} and m.user_id = ${user.id}`;
    if (!row) throw new Http(404, 'Diese Gruppe gibt es nicht, oder du bist kein Mitglied.');
    return { group: await show(row.code, row.data, user.id) };
  },
  async groupImage({ user, body }) {
    const code = String(body.code), data = body.args?.image;
    const image = data === null ? null : readImage(data, 400_000);
    const { group } = await change(code, (g) => {
      if (!isAdmin(g, user.id)) throw new Http(403, 'Das kann nur der Admin.');
      return { group: { ...g, image: image && Date.now().toString(36) } };
    }, (tx, id) => (image
      ? tx`insert into zam.group_images (group_id, bytes, type) values (${id}, ${image.bytes}, ${image.type})
          on conflict (group_id) do update set bytes = excluded.bytes, type = excluded.type`
      : tx`delete from zam.group_images where group_id = ${id}`));
    return { group: await show(code, group, user.id) };
  },
  async act({ user, body, req }) {
    if (body.action === 'takeover' && !ADMINS.includes(user.email)) throw new Http(403, 'Das kann nur das Zam-Team.');
    const code = String(body.code);
    const args = { ...(body.args && typeof body.args === 'object' ? body.args : {}) };
    if (body.action === 'createGame') args.id = randomUUID().slice(0, 8);
    let also;
    if (body.action === 'receipt') {
      const file = args.file === null ? null : readReceipt(args.file), game = String(args.game);
      args.v = file && randomUUID().slice(0, 8);
      if (file) also = (tx, id) => tx`
        insert into zam.receipts (group_id, game_id, v, bytes, type) values (${id}, ${game}, ${args.v}, ${file.bytes}, ${file.type})
        on conflict (group_id, game_id) do update set v = excluded.v, bytes = excluded.bytes, type = excluded.type`;
    }
    const { group, mails } = await change(code, (g) => act(g, user.id, String(body.action), args), also);
    const users = await usersOf(group);
    // Die Aktion ist gespeichert. Eine kaputte Mail macht sie nicht rückgängig.
    let mailFailed = false;
    try { await sendMails(mails, { group, code, users, site: site(req) }); } catch (e) {
      mailFailed = true;
      console.error('Mails', body.action, e);
    }
    const stays = group.members.some((m) => m.id === user.id);
    return { group: stays ? dress(code, group, user.id, users) : null, id: args.id, mailFailed };
  },
};

async function sendReceipt(req, res) {
  const [v, code, game, exp, sig] = ['receipt', 'code', 'game', 'exp', 'sig'].map((k) => String(req.query[k] ?? ''));
  const good = Buffer.from(receiptSig(code, game, v, exp)), given = Buffer.from(sig);
  const ok = good.length === given.length && timingSafeEqual(good, given) && Number(exp) > Date.now() / 864e5;
  const [f] = ok ? await sql`
    select r.bytes, r.type from zam.receipts r join zam.groups g on g.id = r.group_id
    where g.code = ${code} and r.game_id = ${game} and r.v = ${v}` : [];
  if (!f) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(404).send('Diese Datei gibt es nicht mehr, oder der Link ist abgelaufen. Öffne sie nochmal in Zam.');
  }
  res.setHeader('Content-Type', f.type);
  res.setHeader('Content-Disposition', `inline; filename="Auftragsbestaetigung.${f.type.split('/')[1]}"`);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex');
  return res.status(200).send(f.bytes);
}

async function sendAvatar(req, res) {
  const id = String(req.query.avatar);
  const [u] = /^[0-9a-f-]{36}$/.test(id) ? await sql`select avatar, avatar_type from zam.users where id = ${id}` : [];
  if (!u?.avatar) return res.status(404).end();
  res.setHeader('Content-Type', u.avatar_type);
  res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  return res.status(200).send(u.avatar);
}

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    if (!hasDb) throw new Http(503, 'Die Datenbank ist noch nicht verbunden.');
    await migrate();
    if (req.method === 'GET' && req.query.avatar) {
      if (!(await currentUser(req))) return res.status(401).end();
      return await sendAvatar(req, res);
    }
    if (req.method === 'GET' && req.query.receipt) return await sendReceipt(req, res);
    if (req.method !== 'POST') throw new Http(405, 'Nur POST.');
    // Zusammen mit SameSite=Lax der CSRF-Schutz: Formulare fremder Seiten können kein JSON senden.
    if (!String(req.headers['content-type']).startsWith('application/json')) throw new Http(415, 'Nur JSON.');
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const op = String(body.op);
    const user = await currentUser(req);
    const ctx = { user, body, req, res };
    res.setHeader('Cache-Control', 'no-store');
    if (Object.hasOwn(open, op)) return res.status(200).json(await open[op](ctx));
    if (!user) throw new Http(401, 'Bitte melde dich an.');
    if (Object.hasOwn(authed, op)) return res.status(200).json(await authed[op](ctx));
    if (!Object.hasOwn(named, op)) throw new Http(400, 'Unbekannte Anfrage.');
    if (!user.name) throw new Http(403, 'Trag zuerst deinen Namen ein.');
    return res.status(200).json(await named[op](ctx));
  } catch (e) {
    if (e instanceof Http) return res.status(e.status).json({ error: e.message });
    if (e instanceof Err) return res.status(400).json({ error: e.message });
    console.error('App-API', e);
    return res.status(500).json({ error: 'Da ist etwas schiefgegangen. Probier es nochmal.' });
  }
}
