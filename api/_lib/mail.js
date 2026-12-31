import { SPORTS, host, paypalUrl } from '../../app/domain.js';
import { a, b, i, letter } from './letter.js';

const API = 'https://api.resend.com';
const FROM = process.env.RESEND_FROM || 'Zam <noreply@zamspielen.de>';
const REPLY_TO = process.env.RESEND_REPLY_TO || 'alessandro@zamspielen.de';

const euro = (cents) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(cents / 100);
const day = (d) => new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d));
const where = (game) => game.booking.place + (game.map ? `\n🗺️ ${a('In Google Maps öffnen', game.map)}` : '');
const when = (k) => `${day(k.day)}, ${k.start} Uhr`;
const stamp = (s) => `${day(s.slice(0, 10))}, ${s.slice(11)} Uhr`;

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
  from: FROM, reply_to: REPLY_TO, to: email, subject: `${code} ist dein Zam-Code 🔑`,
  ...letter({
    lines: ['Hier ist dein Code für Zam:', b(code), `Er gilt ${b('10 Minuten')}. ${i('Du wolltest dich gar nicht anmelden? Dann ignorier diese Mail einfach.')}`],
  }),
}]);

const BALL = { fussball: '⚽', padel: '🎾', squash: '🎾', volleyball: '🏐', basketball: '🏀', badminton: '🏸' };

const templates = {
  poll: ({ group, game, sport, by, ball }) => ({
    subject: `${sport} mit ${group.name}: Wann kannst du? ${ball}`,
    lines: [`${b(by)} sucht einen Termin für ${b(sport)} mit ${i(group.name)}, geplant sind ${game.spots} Leute.`, 'Trag kurz ein, wann du Zeit hast. Zam findet dann den besten Termin.'],
    link: 'Zeiten eintragen',
  }),
  'remind-poll': ({ group, sport, by }) => ({
    subject: `Deine Zeiten fehlen noch: ${sport} mit ${group.name} ⏰`,
    lines: [`${b(by)} wartet noch auf deine Antwort für ${b(sport)} mit ${i(group.name)}.`, 'Dauert keine Minute, versprochen.'],
    link: 'Zeiten eintragen',
  }),
  'new-days': ({ group, sport, by }) => ({
    subject: `Neue Tage für ${sport} mit ${group.name} 📅`,
    lines: [`${b(by)} hat die Tage für ${b(sport)} mit ${i(group.name)} geändert.`, 'Schau kurz, wann du kannst, und trag es ein.'],
    link: 'Zeiten eintragen',
  }),
  promoted: ({ group, admin }) => ({
    subject: `Du bist jetzt Admin von ${group.name} 💪`,
    lines: [`Ab jetzt bist du ${b('Admin')} von ${i(group.name)}. Du kannst Spiele ansetzen, buchen und absagen und die Gruppe verwalten.`, `Das Geld läuft weiter über ${b(admin)}.`],
    link: 'Zur Gruppe',
  }),
  cashier: ({ group }) => ({
    subject: `Du hast jetzt die Kasse von ${group.name} 💶`,
    lines: [`Ab jetzt läuft das Geld von ${i(group.name)} über ${b('dich')}.`, `Trag am besten gleich deinen ${b('PayPal-Link')} ein, damit die anderen an dich zahlen können.`],
    link: 'Zur Gruppe',
  }),
  'till-moved': ({ group, by }) => ({
    subject: `${by} hat jetzt die Kasse von ${group.name} 💶`,
    lines: [`${b(by)} hat die Kasse von ${i(group.name)} übernommen. Das Geld läuft ab jetzt nicht mehr über dich, dein PayPal-Link ist aus der Gruppe entfernt.`, `Du bleibst ${b('Admin')} und kannst weiter Spiele ansetzen, buchen und absagen.`],
    link: 'Zur Gruppe',
  }),
  booked: ({ game, sport, admin, player, ball }) => {
    const k = game.booking, inside = player?.state === 'in';
    return {
      subject: `${sport} steht: ${when(k)} ${ball}`,
      lines: [
        `${b(`${sport} steht!`)} 🎉`,
        `📅 ${b(when(k))}\n📍 ${where(game)}`,
        ...(inside
          ? [k.price ? `Du bist dabei. Dein Anteil sind ${b(euro(k.price))}, bitte per PayPal an ${admin} bis ${b(stamp(k.payBy))}.` : 'Du bist dabei.',
            i(`Kostenlos absagen kannst du bis ${stamp(k.cancelUntil)}.`)]
          : [player ? `Alle Plätze sind vergeben. Du stehst auf der ${b('Warteliste')} und rückst nach, wenn jemand absagt.`
            : 'Zu dieser Zeit hattest du dich nicht eingetragen. Wenn es doch geht, kannst du noch dazukommen.']),
      ],
      link: inside && k.price ? 'Zum Bezahlen' : 'Spiel ansehen',
    };
  },
  'remind-pay': ({ game, sport, admin }) => ({
    subject: `Noch offen: ${euro(game.booking.price)} für ${sport} 💸`,
    lines: [`Für ${b(sport)} am ${when(game.booking)} sind noch ${b(euro(game.booking.price))} offen. Schick sie bitte per PayPal an ${admin}.`, i('Schon gezahlt? Dann tipp im Spiel auf „Ich hab gezahlt“.')],
    link: 'Zum Bezahlen',
  }),
  paid: ({ game, sport, admin }) => ({
    subject: `Zahlung bestätigt: ${euro(game.booking.price)} für ${sport} ✅`,
    lines: [`Deine Zahlung ist da. ${b(admin)} hat ${b(euro(game.booking.price))} von dir bekommen.`, `Wir sehen uns beim ${b(sport)}:`, `📅 ${b(when(game.booking))}\n📍 ${where(game)}`],
    link: 'Spiel ansehen',
  }),
  'new-price': ({ game, sport, by }) => ({
    subject: `Neuer Preis: ${euro(game.booking.price)} für ${sport} 💶`,
    lines: [`${b(by)} hat die Zahl der Leute für ${b(sport)} am ${when(game.booking)} geändert.`,
      game.booking.price ? `Dein Anteil ist jetzt ${b(euro(game.booking.price))}. Zahl bitte bis ${b(stamp(game.booking.payBy))} per PayPal.` : `Du musst ${b('nichts mehr zahlen')}.`],
    link: 'Spiel ansehen',
  }),
  'moved-up': ({ game, sport, admin }) => ({
    subject: `Du bist nachgerückt: ${sport}, ${when(game.booking)} 🙌`,
    lines: [`Ein Platz ist frei geworden und ${b('du bist dabei')}! 🎉`, `📅 ${b(when(game.booking))}\n📍 ${where(game)}`,
      ...(game.booking.price ? [`Dein Anteil sind ${b(euro(game.booking.price))}, bitte per PayPal an ${admin}.`] : []), i('Passt es doch nicht? Dann sag bitte gleich ab.')],
    link: 'Spiel ansehen',
  }),
  'dropped-out': ({ game, sport, who }) => {
    const p = game.players.find((x) => x.id === who.id);
    return {
      subject: `${who.name} hat abgesagt: ${sport}, ${when(game.booking)} 😕`,
      lines: [`${b(who.name)} ist bei ${b(sport)} am ${when(game.booking)} nicht mehr dabei.`,
        p?.refund === 'due' ? `Bitte schick ${b(`${euro(game.booking.price)} zurück`)} und hak es in der Kasse ab.`
          : p?.late ? 'Die Absagefrist war vorbei. Der Betrag bleibt fällig, bis jemand einspringt.' : 'Es ist nichts zurückzuzahlen.'],
      link: 'Zum Spiel',
    };
  },
  dropped: ({ game, sport, by }) => ({
    subject: `Du bist nicht mehr eingetragen: ${sport}, ${when(game.booking)}`,
    lines: [`${b(by)} hat dich aus ${b(sport)} am ${when(game.booking)} ausgetragen.`, 'Falls du schon gezahlt hast, bekommst du das Geld zurück.'],
    link: 'Spiel ansehen', bye: 'Bis zum nächsten Mal',
  }),
  off: ({ game, sport, by }) => ({
    subject: `Abgesagt: ${sport}${game.booking ? `, ${when(game.booking)}` : ''} 😕`,
    lines: [`Leider fällt ${b(sport)}${game.booking ? ` am ${when(game.booking)}` : ''} aus. ${by} hat das Spiel abgesagt.`,
      ...(game.booking?.price ? [`Was du gezahlt hast, bekommst du ${b('per PayPal zurück')}.`] : [])],
    link: 'Zur Gruppe', bye: 'Bis zum nächsten Mal',
  }),
};

// Mails, in denen jemand etwas zahlen soll. Sie führen direkt zu PayPal, der Betrag ist schon eingetragen.
const TO_PAY = ['booked', 'remind-pay', 'new-price', 'moved-up'];
const owes = (group, game, p) => group.paypal && game?.booking?.price > 0 && p && p.id !== host(group, game) && p.pay === 'open' && (p.state === 'in' || p.late);

/** Verschickt die Mails einer Aktion. users: { id: { name, email } } */
export async function sendMails(mails, { group, code, users, site }) {
  const out = [];
  for (const mail of mails) {
    const game = group.games.find((g) => g.id === mail.gameId);
    for (const id of mail.to) {
      if (!users[id]) continue;
      const player = game?.players.find((p) => p.id === id);
      const { subject, link, ...body } = templates[mail.type]({
        group, game, sport: game && SPORTS[game.sport].name, ball: BALL[game?.sport] ?? '🙌', admin: users[group.adminId].name, by: (users[mail.by] ?? users[group.adminId]).name,
        who: users[mail.who], player,
      });
      const url = `${site}/app/g/${code}${game ? `/${game.id}` : ''}`;
      const pay = TO_PAY.includes(mail.type) && owes(group, game, player);
      out.push({ from: FROM, reply_to: REPLY_TO, to: users[id].email, subject, ...letter({
        ...body, name: users[id].name.split(' ')[0],
        link: pay ? { text: `${euro(game.booking.price)} mit PayPal zahlen`, url: paypalUrl(group.paypal, game.booking.price) } : { text: link, url },
        after: pay ? [`Danach bitte im Spiel auf „Ich hab gezahlt“ tippen.\n${a('Zum Spiel', url)}`] : [],
      }) });
    }
  }
  if (out.length) await send(out);
}
