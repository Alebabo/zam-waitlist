import { SPORTS } from '../../app/domain.js';

const API = 'https://api.resend.com';
const FROM = process.env.RESEND_FROM || 'Zam <noreply@zamspielen.de>';
const LOGO = 'https://zamspielen.de/apple-touch-icon.png';

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const euro = (cents) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(cents / 100);
const day = (d) => new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d));
const when = (b) => `${day(b.day)}, ${b.start} Uhr`;
const stamp = (s) => `${day(s.slice(0, 10))}, ${s.slice(11)} Uhr`;

function layout({ title, lines, code, button, url }) {
  const p = 'margin:0 0 14px;font-size:16px;line-height:1.6;color:#2F5A47';
  const html = `<!doctype html><html lang="de"><body style="margin:0;background:#F7F3EC">
<div style="padding:32px 16px;font-family:'DM Sans',Arial,Helvetica,sans-serif;color:#0F2A20">
<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:8px;padding:28px">
<img src="${LOGO}" width="44" height="44" alt="Zam" style="display:block;border-radius:6px">
<h1 style="margin:24px 0 12px;font-size:26px;line-height:1.2;font-weight:800">${esc(title)}</h1>
${lines.map((l) => `<p style="${p}">${esc(l)}</p>`).join('\n')}
${code ? `<p style="margin:22px 0;padding:18px 0;background:#E3EEE6;border-radius:7px;text-align:center;font-size:34px;font-weight:800;letter-spacing:8px;color:#0F3D2E">${code}</p>` : ''}
${url ? `<a href="${esc(url)}" style="display:inline-block;margin-top:8px;padding:15px 22px;border-radius:7px;background:#0F3D2E;color:#fff;font-size:15px;font-weight:700;text-decoration:none">${esc(button)}</a>` : ''}
</div></div></body></html>`;
  const text = [title, '', ...lines, ...(code ? ['', code] : []), ...(url ? ['', `${button}: ${url}`] : []), '', 'Zam, zamspielen.de'].join('\n');
  return { html, text };
}

async function send(messages) {
  if (!process.env.RESEND_API_KEY) {
    if (process.env.VERCEL) throw new Error('RESEND_API_KEY fehlt');
    for (const m of messages) console.log(`[mail] ${m.to}: ${m.subject}`);
    return;
  }
  for (let i = 0; i < messages.length; i += 100) {
    const r = await fetch(`${API}/emails/batch`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(messages.slice(i, i + 100)),
    });
    if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
  }
}

export const sendCode = (email, code) => send([{
  from: FROM, to: email, subject: `${code} ist dein Zam-Code`,
  ...layout({
    title: 'Dein Code für Zam',
    lines: ['Gib diesen Code ein, um deine E-Mail zu bestätigen. Er gilt 10 Minuten.'],
    code,
  }),
}]);

const templates = {
  poll: ({ group, game, sport, admin }) => ({
    subject: `${sport} mit ${group.name}: Wann kannst du?`,
    title: `${sport}: Wann kannst du?`,
    lines: [`${admin} sucht einen Termin für ${game.spots} Leute. Trag ein, wann du Zeit hast, dann findet Zam den besten.`],
    button: 'Zeiten eintragen',
  }),
  'remind-poll': ({ group, sport, admin }) => ({
    subject: `Deine Zeiten fehlen noch: ${sport} mit ${group.name}`,
    title: 'Deine Zeiten fehlen noch',
    lines: [`${admin} wartet noch auf deine Antwort für ${sport}. Dauert keine Minute.`],
    button: 'Zeiten eintragen',
  }),
  'new-days': ({ group, sport, admin }) => ({
    subject: `Neue Tage für ${sport} mit ${group.name}`,
    title: 'Neue Tage zur Auswahl',
    lines: [`${admin} hat die Tage für ${sport} geändert. Schau, wann du kannst, und trag es ein.`],
    button: 'Zeiten eintragen',
  }),
  promoted: ({ group }) => ({
    subject: `Du bist jetzt Admin von ${group.name}`,
    title: 'Du bist jetzt Admin',
    lines: [`Du setzt ab jetzt die Spiele bei ${group.name} an und buchst sie. Trag deinen PayPal-Link ein, damit die anderen an dich zahlen können.`],
    button: 'Zur Gruppe',
  }),
  booked: ({ game, sport, admin, player }) => {
    const b = game.booking;
    const inside = player?.state === 'in';
    return {
      subject: `${sport} steht: ${when(b)}`,
      title: `${sport} steht`,
      lines: [
        `${when(b)}, ${b.place}.`,
        inside
          ? b.price ? `Du bist dabei. Zahl bitte ${euro(b.price)} per PayPal an ${admin}, spätestens ${stamp(b.payBy)}.` : 'Du bist dabei.'
          : player ? 'Alle Plätze sind vergeben. Du stehst auf der Warteliste und rückst nach, wenn jemand absagt.'
            : 'Zu dieser Zeit hattest du dich nicht eingetragen. Wenn es doch geht, kannst du noch dazukommen.',
        ...(inside ? [`Absagen kannst du kostenlos bis ${stamp(b.cancelUntil)}.`] : []),
      ],
      button: inside && b.price ? 'Zum Bezahlen' : 'Spiel ansehen',
    };
  },
  'remind-pay': ({ game, sport, admin }) => ({
    subject: `Noch offen: ${euro(game.booking.price)} für ${sport}`,
    title: `${euro(game.booking.price)} sind noch offen`,
    lines: [`Für ${sport} am ${when(game.booking)}. Bitte per PayPal an ${admin}. Schon gezahlt? Dann tipp im Spiel auf „Ich hab gezahlt“.`],
    button: 'Zum Bezahlen',
  }),
  paid: ({ game, sport, admin }) => ({
    subject: `Zahlung bestätigt: ${euro(game.booking.price)} für ${sport}`,
    title: 'Deine Zahlung ist da',
    lines: [`${admin} hat ${euro(game.booking.price)} von dir bekommen. ${sport} am ${when(game.booking)}, ${game.booking.place}.`],
    button: 'Spiel ansehen',
  }),
  'new-price': ({ game, sport, admin }) => ({
    subject: `Neuer Preis: ${euro(game.booking.price)} für ${sport}`,
    title: `Neuer Preis: ${euro(game.booking.price)}`,
    lines: [`${admin} hat die Zahl der Leute für ${sport} am ${when(game.booking)} geändert.`,
      game.booking.price ? `Dein Anteil ist jetzt ${euro(game.booking.price)}. Zahl bitte bis ${stamp(game.booking.payBy)} per PayPal.` : 'Du musst nichts mehr zahlen.'],
    button: 'Spiel ansehen',
  }),
  'moved-up': ({ game, sport, admin }) => ({
    subject: `Du bist nachgerückt: ${sport}, ${when(game.booking)}`,
    title: 'Du bist nachgerückt',
    lines: [`Ein Platz ist frei geworden: ${when(game.booking)}, ${game.booking.place}.`,
      ...(game.booking.price ? [`Zahl bitte ${euro(game.booking.price)} per PayPal an ${admin}. Passt es doch nicht, sag gleich ab.`] : [])],
    button: 'Spiel ansehen',
  }),
  'dropped-out': ({ game, sport, who }) => {
    const p = game.players.find((x) => x.id === who.id);
    return {
      subject: `${who.name} hat abgesagt: ${sport}, ${when(game.booking)}`,
      title: `${who.name} hat abgesagt`,
      lines: [p?.refund === 'due' ? `Bitte schick ${euro(game.booking.price)} zurück und hak es in der Kasse ab.`
        : p?.late ? 'Die Absagefrist war vorbei. Der Betrag bleibt fällig, bis jemand einspringt.' : 'Es ist nichts zurückzuzahlen.'],
      button: 'Zum Spiel',
    };
  },
  dropped: ({ game, sport, admin }) => ({
    subject: `Du bist nicht mehr eingetragen: ${sport}, ${when(game.booking)}`,
    title: 'Du bist nicht mehr eingetragen',
    lines: [`${admin} hat dich aus ${sport} am ${when(game.booking)} ausgetragen. Falls du schon gezahlt hast, bekommst du das Geld zurück.`],
    button: 'Spiel ansehen',
  }),
  off: ({ game, sport, admin }) => ({
    subject: `Abgesagt: ${sport}${game.booking ? `, ${when(game.booking)}` : ''}`,
    title: `${sport} fällt aus`,
    lines: [game.booking?.price ? `${admin} hat das Spiel abgesagt. Was du gezahlt hast, bekommst du per PayPal zurück.` : `${admin} hat das Spiel abgesagt.`],
    button: 'Zur Gruppe',
  }),
};

/** Verschickt die Mails einer Aktion. users: { id: { name, email } } */
export async function sendMails(mails, { group, code, users, site }) {
  const out = [];
  for (const mail of mails) {
    const game = group.games.find((g) => g.id === mail.gameId);
    for (const id of mail.to) {
      if (!users[id]) continue;
      const { subject, ...body } = templates[mail.type]({
        group, game, sport: game && SPORTS[game.sport].name, admin: users[group.adminId].name,
        who: users[mail.who], player: game?.players.find((p) => p.id === id),
      });
      out.push({ from: FROM, to: users[id].email, subject, ...layout({ ...body, url: `${site}/app/g/${code}${game ? `/${game.id}` : ''}` }) });
    }
  }
  if (out.length) await send(out);
}
