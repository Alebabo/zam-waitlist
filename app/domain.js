// Spielregeln von Zam. Reine Funktionen ohne I/O: der Server führt sie unter
// einem Row-Lock aus, die Demo direkt im Browser.
// Alle Zeiten sind lokale Münchner Zeit als "YYYY-MM-DDTHH:MM", vergleichbar als String.

export class Err extends Error {}
const need = (ok, msg) => { if (!ok) throw new Err(msg); };

export const SPORTS = {
  fussball: { name: 'Fußball', spots: 10, minutes: 60 },
  volleyball: { name: 'Beachvolleyball', spots: 4, minutes: 90 },
  padel: { name: 'Padel', spots: 4, minutes: 90 },
  badminton: { name: 'Badminton', spots: 4, minutes: 60 },
  squash: { name: 'Squash', spots: 2, minutes: 60 },
  basketball: { name: 'Basketball', spots: 6, minutes: 60 },
};
/** Fristen als Vorschlag: zahlen bis zum Vorabend, kostenlos absagen bis 48 Stunden vorher (so lange storniert die SoccArena kostenlos). */
export function deadlines(day, start, now) {
  const kick = `${day}T${start}`, eve = `${addDays(day, -1)}T18:00`, twoDays = addMinutes(kick, -48 * 60), soonest = addMinutes(now, 60);
  const hourBefore = addMinutes(kick, -60), late = hourBefore > now ? hourBefore : kick;
  const payBy = eve > soonest ? eve : late;
  return { payBy, cancelUntil: twoDays > soonest ? twoDays : payBy, short: twoDays <= soonest };
}
/** Hallen, die Zam je Sportart zum Buchen vorschlägt. */
export const VENUES = {
  fussball: { name: 'SoccArena Olympiapark', url: 'https://www.olympiapark.de/de/sport/soccarena' },
};
export const DURATIONS = [60, 90, 120];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const STAMP = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;
const realDay = (d) => DAY.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
// Reihenfolge der Antworten auf die Millisekunde, damit "wer zuerst kommt" eindeutig bleibt.
const stamp = () => new Date().toISOString();
const pad = (n) => String(n).padStart(2, '0');

export const nowLocal = (date = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(date).replace(' ', 'T');

export const addDays = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
export const addMinutes = (stamp, n) => new Date(Date.parse(stamp + 'Z') + n * 6e4).toISOString().slice(0, 16);
export const cell = (day, hour) => `${day}T${pad(hour)}`;

const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const int = (v, lo, hi, msg) => { need(Number.isInteger(v) && v >= lo && v <= hi, msg); return v; };

/** Nimmt paypal.me-Links, paypal.com/paypalme-Links, @name oder den nackten Namen. */
export function paypalHandle(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return '';
  const m = raw.match(/^(?:https?:\/\/)?(?:www\.)?(?:paypal\.me\/|paypal\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?paypalme\/|@)?([A-Za-z0-9]{1,20})(?:[/?].*)?$/i);
  need(m, 'Das ist kein PayPal.me-Link. Er sieht so aus: paypal.me/deinname');
  // paypal.com/paypalme/my/… ist die eigene Verwaltungsseite, kein Name.
  need(m[1].toLowerCase() !== 'my', 'Das ist nur deine eigene PayPal-Seite. Nimm den Link zum Teilen, er sieht so aus: paypal.me/deinname');
  return m[1];
}
/** Ohne „EUR“: Mit Währung öffnet die PayPal-App nur das Profil, ohne Betrag. Es gilt dann die Hauptwährung des Kontos. */
export const paypalUrl = (handle, cents) => `https://paypal.me/${handle}/${(cents / 100).toFixed(2)}`;

/** Nimmt den Einladungslink einer WhatsApp-Gruppe, auch mitten im Text, den WhatsApp dazu kopiert. */
export function whatsappCode(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return '';
  const m = raw.match(/(?:^|[\s/])chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9_-]{10,40})(?![A-Za-z0-9_-])/i);
  need(m, 'Das ist kein WhatsApp-Gruppenlink. Er beginnt mit chat.whatsapp.com/');
  return m[1];
}
/** Nimmt einen Google-Maps-Link, auch mitten im geteilten Text. Andere Ziele bleiben draußen. */
export function mapsUrl(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return '';
  for (const word of raw.split(/\s+/)) {
    if (!/^(https?:\/\/)?[a-z.]*(google|goo)\./i.test(word)) continue;
    let u;
    try { u = new URL(/^https?:/i.test(word) ? word : `https://${word}`); } catch { continue; }
    const google = /^(www\.)?google\.(com?\.)?[a-z]{2,3}$/.test(u.hostname), maps = /^maps\.google\.(com?\.)?[a-z]{2,3}$/.test(u.hostname);
    const ok = u.hostname === 'maps.app.goo.gl' ? u.pathname.length > 1
      : u.hostname === 'goo.gl' ? u.pathname.startsWith('/maps/') : maps || (google && /^\/maps(\/|$)/.test(u.pathname));
    if (!ok || u.username || u.password || u.port || u.href.length > 1500) continue;
    u.protocol = 'https:';
    return u.href;
  }
  throw new Err('Das ist kein Google-Maps-Link. Tipp in Google Maps auf „Teilen“ und kopier den Link.');
}
export const whatsappUrl = (code) => `https://chat.whatsapp.com/${code}`;

/** Preis pro Person in Cent: die Platzkosten geteilt durch alle, auf den Cent aufgerundet. */
export const pricePerPerson = (cost, people) => Math.ceil(cost / people);
/** Vorschlag obendrauf pro Person, in Cent. Kostet der Platz nichts, bleibt auch das Spiel kostenlos. */
export const EXTRA = 50;
export const suggestPrice = (cost, people) => (cost ? pricePerPerson(cost, people) + EXTRA : 0);
/** Neuer Preis bei anderer Teilnehmerzahl. Was beim Buchen obendrauf kam, bleibt gleich. */
export const repriced = ({ cost, price, spots }, people) => (price ? pricePerPerson(cost, people) + Math.max(0, price - pricePerPerson(cost, spots)) : 0);

/** Welche Stundenfelder ein Termin berührt. */
function cellsFor(day, startMin, minutes) {
  const out = [];
  for (let h = Math.floor(startMin / 60); h * 60 < startMin + minutes; h++) out.push(cell(day, h));
  return out;
}
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Wer zu einem Termin kann, in der Reihenfolge der Antworten. */
export function available(game, day, start, minutes = game.minutes) {
  const cells = cellsFor(day, toMin(start), minutes);
  return Object.entries(game.avail)
    .filter(([, a]) => cells.every((c) => a.cells.includes(c)))
    .sort(([, a], [, b]) => a.at.localeCompare(b.at))
    .map(([id]) => id);
}

/** Alle möglichen Termine, bester zuerst: meiste Leute, dann frühester Termin. */
export function rank(game, now) {
  const list = [];
  for (const day of game.days) {
    for (let h = game.from; h * 60 + game.minutes <= game.to * 60; h++) {
      const start = `${pad(h)}:00`;
      if (`${day}T${start}` <= now) continue;
      const who = available(game, day, start);
      if (who.length) list.push({ day, start, who });
    }
  }
  return list.sort((a, b) => b.who.length - a.who.length || `${a.day}${a.start}`.localeCompare(`${b.day}${b.start}`));
}

/** Bester Termin plus Alternativen an anderen Tagen. */
export function suggest(game, now, max = 3) {
  const seen = new Set();
  return rank(game, now).filter((s) => !seen.has(s.day) && seen.add(s.day)).slice(0, max);
}

export function phase(game, now) {
  if (game.status === 'off') return 'off';
  if (game.status === 'booked') {
    return addMinutes(`${game.booking.day}T${game.booking.start}`, game.booking.minutes) <= now ? 'played' : 'booked';
  }
  return `${game.days.at(-1)}T${pad(game.to - 1)}:59` < now ? 'expired' : 'open';
}

export const newGroup = ({ name, paypal, whatsapp }, adminId, now) => {
  name = text(name, 40);
  need(name.length >= 2, 'Gib der Gruppe einen Namen.');
  return { name, paypal: paypalHandle(paypal), whatsapp: whatsappCode(whatsapp), adminId, members: [{ id: adminId, at: now }], banned: [], games: [] };
};

export function joinGroup(group, uid, now) {
  if (group.members.some((m) => m.id === uid)) return group;
  need(!group.banned.includes(uid), 'Du bist nicht mehr Teil dieser Gruppe. Melde dich beim Admin.');
  need(group.members.length < 60, 'Die Gruppe ist voll.');
  return { ...group, members: [...group.members, { id: uid, at: now }] };
}

const inGame = (g) => g.players.filter((p) => p.state === 'in');
/** Bei wem das Geld eines Spiels liegt. Bleibt nach einem Adminwechsel, wer gebucht hat. */
export const isAdmin = (group, uid) => uid === group.adminId || (group.admins ?? []).includes(uid);
export const host = (group, game) => game.booking?.by ?? group.adminId;
const hasPaid = (p) => p.pay !== 'open';

/** Rückt Wartende nach, solange Plätze frei sind. */
function fill(game) {
  const up = [];
  while (inGame(game).length < game.booking.spots) {
    const next = game.players.filter((p) => p.state === 'wait').sort((a, b) => a.at.localeCompare(b.at))[0];
    if (!next) break;
    next.state = 'in';
    up.push(next.id);
  }
  return up;
}

/** Der Platz ist wieder vergeben (oder das Spiel fällt aus): Geld zurück, nichts mehr offen. */
function release(p, hostId) {
  p.late = false;
  if (hasPaid(p) && p.id !== hostId && p.refund !== 'done') p.refund = 'due';
}

function dropOut(group, game, p, { late }) {
  const wasIn = p.state === 'in';
  p.state = 'out';
  if (!wasIn) return [];
  const up = fill(game);
  if (late && !up.length) p.late = true;
  else release(p, host(group, game));
  return up;
}

const actions = {
  // ---- alle ----
  avail({ game, uid, now, args }) {
    need(phase(game, now) === 'open', 'Die Abstimmung ist schon zu.');
    const valid = new Set(game.days.flatMap((d) =>
      Array.from({ length: game.to - game.from }, (_, i) => cell(d, game.from + i))));
    const cells = [...new Set(Array.isArray(args.cells) ? args.cells : [])].filter((c) => valid.has(c)).sort();
    if (!cells.length && !args.none) delete game.avail[uid];
    // Wer nachbessert, behält seinen Platz in der Reihenfolge.
    else game.avail[uid] = { cells, at: game.avail[uid]?.at ?? stamp() };
  },
  join({ group, game, uid, now }) {
    need(phase(game, now) === 'booked' && `${game.booking.day}T${game.booking.start}` > now, 'Dafür ist es zu spät.');
    let p = game.players.find((x) => x.id === uid);
    need(!p || p.state === 'out', 'Du bist schon dabei.');
    if (!p) game.players.push((p = { id: uid, pay: 'open', refund: null, late: false }));
    else {
      if (p.refund === 'done') p.pay = 'open';
      p.refund = null;
      p.late = false;
    }
    if (uid === host(group, game)) p.pay = 'paid';
    p.at = stamp();
    p.state = 'wait';
    const up = fill(game);
    // Springt jemand für eine späte Absage ein, ist diese wieder frei.
    if (up.includes(uid)) {
      const late = game.players.find((x) => x.state === 'out' && x.late);
      if (late) release(late, host(group, game));
    }
  },
  cancel({ group, game, uid, now }) {
    need(phase(game, now) === 'booked' && `${game.booking.day}T${game.booking.start}` > now, 'Das Spiel läuft schon oder ist vorbei.');
    const p = game.players.find((x) => x.id === uid);
    need(p && p.state !== 'out', 'Du bist gar nicht eingetragen.');
    const up = dropOut(group, game, p, { late: now > game.booking.cancelUntil });
    return [
      { type: 'moved-up', to: up },
      ...(uid === group.adminId ? [] : [{ type: 'dropped-out', to: [group.adminId], who: uid }]),
    ];
  },
  claim({ game, uid, args }) {
    const p = game.players?.find((x) => x.id === uid);
    need(p && (p.state === 'in' || p.late), 'Du bist bei diesem Spiel nicht dabei.');
    need(p.pay !== 'paid', 'Deine Zahlung ist schon bestätigt.');
    p.pay = args.undo ? 'open' : 'claimed';
  },
  leave({ group, uid, now }) {
    need(uid !== group.adminId, 'Über dich läuft das Geld. Übergib zuerst die Kasse.');
    return removeMember(group, uid, now, true);
  },

  // ---- nur Admin ----
  settings: admin(({ group, uid, args }) => {
    const name = text(args.name, 40);
    need(name.length >= 2, 'Gib der Gruppe einen Namen.');
    // Das Geld läuft über eine Person. Nur sie ändert, wohin gezahlt wird.
    const paypal = uid === group.adminId ? paypalHandle(args.paypal) : group.paypal;
    need(paypal || !group.games.some((g) => g.status === 'booked' && g.booking.price), 'Für gebuchte Spiele braucht es einen PayPal-Link.');
    if ('whatsapp' in args) group.whatsapp = whatsappCode(args.whatsapp);
    group.name = name;
    group.paypal = paypal;
  }),
  promote: admin(({ group, args }) => {
    need(group.members.some((m) => m.id === args.uid), 'Diese Person ist nicht in der Gruppe.');
    need(!isAdmin(group, args.uid), 'Diese Person ist schon Admin.');
    group.admins = [...(group.admins ?? []), args.uid];
    return [{ type: 'promoted', to: [args.uid] }];
  }),
  demote: admin(({ group, args }) => {
    need(args.uid !== group.adminId, 'Über diese Person läuft das Geld. Übergib zuerst die Kasse.');
    group.admins = (group.admins ?? []).filter((id) => id !== args.uid);
  }),
  // Übergibt die Kasse. Wer sie bisher hatte, bleibt Admin.
  handover: admin(({ group, uid, now, args }) => {
    need(uid === group.adminId, 'Die Kasse kann nur übergeben, wer sie gerade hat.');
    need(args.uid !== group.adminId, 'Du hast die Kasse schon.');
    need(group.members.some((m) => m.id === args.uid), 'Diese Person ist nicht in der Gruppe.');
    moveTill(group, args.uid, now);
    return [{ type: 'cashier', to: [args.uid] }];
  }),
  // Holt die Kasse zu sich. Der Server lässt das nur für das Zam-Team zu.
  takeover: admin(({ group, uid, now }) => {
    const before = group.adminId;
    need(uid !== before, 'Du hast die Kasse schon.');
    moveTill(group, uid, now);
    return [{ type: 'till-moved', to: [before] }];
  }),
  kick: admin(({ group, uid, now, args }) => {
    need(args.uid !== uid, 'Dich selbst kannst du nicht entfernen.');
    need(args.uid !== group.adminId, 'Über diese Person läuft das Geld. Sie kann nicht entfernt werden.');
    need(group.members.some((m) => m.id === args.uid), 'Diese Person ist nicht in der Gruppe.');
    group.banned.push(args.uid);
    return removeMember(group, args.uid, now, false);
  }),
  createGame: admin(({ group, uid, now, args }) => {
    need(SPORTS[args.sport], 'Wähle eine Sportart.');
    const days = readDays(args.days, now);
    const from = int(args.from, 6, 23, 'Prüfe die Uhrzeiten.');
    const to = int(args.to, 7, 24, 'Prüfe die Uhrzeiten.');
    need(DURATIONS.includes(args.minutes), 'Wähle eine Spieldauer.');
    need((to - from) * 60 >= args.minutes, 'Das Zeitfenster ist kürzer als das Spiel.');
    need(group.games.filter((g) => ['open', 'booked'].includes(phase(g, now))).length < 8, 'Es laufen schon acht Spiele. Schließ erst eins ab.');
    group.games.push({
      id: args.id, sport: args.sport, place: text(args.place, 80), map: mapsUrl(args.map), days, from, to, minutes: args.minutes,
      spots: int(args.spots, 2, 30, 'Es braucht 2 bis 30 Leute.'),
      status: 'open', at: now, avail: {}, booking: null, players: [], remindedAt: null,
    });
    return [{ type: 'poll', gameId: args.id, to: others(group, uid) }];
  }),
  days: admin(({ group, game, uid, now, args }) => {
    need(game.status === 'open', 'Dieses Spiel ist schon gebucht oder abgesagt.');
    const days = readDays(args.days, now), added = days.some((d) => !game.days.includes(d));
    game.days = days;
    for (const [id, a] of Object.entries(game.avail)) {
      const cells = a.cells.filter((c) => days.includes(c.slice(0, 10)));
      // Wessen Zeiten alle weg sind, oder wer nie konnte, wird zu den neuen Tagen neu gefragt.
      if (cells.length || (!a.cells.length && !added)) a.cells = cells;
      else delete game.avail[id];
    }
    game.remindedAt = null;
    return added ? [{ type: 'new-days', to: others(group, uid) }] : [];
  }),
  book: admin(({ group, game, uid, now, args }) => {
    need(game.status === 'open', 'Dieses Spiel ist schon gebucht oder abgesagt.');
    need(realDay(args.day) && TIME.test(args.start), 'Prüfe Tag und Uhrzeit.');
    const start = `${args.day}T${args.start}`;
    need(start > now, 'Der Termin liegt in der Vergangenheit.');
    const minutes = int(args.minutes, 30, 240, 'Prüfe die Spieldauer.');
    const place = text(args.place, 80);
    need(place, 'Wo wird gespielt? Trag den Ort ein.');
    const map = 'map' in args ? mapsUrl(args.map) : game.map ?? '';
    const cost = int(args.cost, 0, 200000, 'Prüfe die Platzkosten.');
    const price = int(args.price, 0, 50000, 'Prüfe den Preis pro Person.');
    const spots = int(args.spots, 2, 30, 'Es braucht 2 bis 30 Leute.');
    need(!price || group.paypal, 'Es fehlt noch der PayPal-Link der Gruppe.');
    need(STAMP.test(args.payBy) && args.payBy > now && args.payBy <= start, 'Die Zahlungsfrist muss zwischen jetzt und Anpfiff liegen.');
    need(STAMP.test(args.cancelUntil) && args.cancelUntil <= start, 'Die Absagefrist muss vor dem Anpfiff liegen.');
    Object.assign(game, {
      status: 'booked', map,
      booking: { day: args.day, start: args.start, minutes, place, cost, price, spots, payBy: args.payBy, cancelUntil: args.cancelUntil, at: now },
      remindedAt: null,
    });
    const can = available(game, args.day, args.start, minutes);
    // Der Admin bucht und spielt mit, wenn er kann. Danach zählt, wer zuerst geantwortet hat.
    can.sort((a, b) => (b === group.adminId) - (a === group.adminId));
    game.players = can.map((id, i) => ({
      id, state: i < spots ? 'in' : 'wait', pay: id === group.adminId ? 'paid' : 'open', refund: null, late: false,
      at: game.avail[id].at,
    }));
    return [{ type: 'booked', to: others(group, uid) }];
  }),
  map: admin(({ game, now, args }) => {
    need(['open', 'booked'].includes(phase(game, now)), 'Das Spiel ist schon vorbei.');
    game.map = mapsUrl(args.map);
  }),
  // Die Datei selbst liegt außerhalb der Gruppe, hier steht nur ihr Verweis.
  receipt: admin(({ game, args }) => {
    need(game.booking, 'Buch zuerst den Termin.');
    game.receipt = args.v || null;
  }),
  unbook: admin(({ group, game, now }) => {
    need(phase(game, now) === 'booked', 'Hier gibt es keine Buchung.');
    need(!game.players.some((p) => p.id !== host(group, game) && hasPaid(p)), 'Es wurde schon gezahlt. Sag das Spiel stattdessen ab.');
    Object.assign(game, { status: 'open', booking: null, receipt: null, players: [], remindedAt: null });
  }),
  callOff: admin(({ group, game, uid, now }) => {
    need(['open', 'booked'].includes(phase(game, now)), 'Das Spiel ist schon vorbei.');
    const booked = game.status === 'booked';
    game.status = 'off';
    if (booked) for (const p of game.players) release(p, host(group, game));
    return [{ type: 'off', to: booked ? game.players.filter((p) => p.state !== 'out').map((p) => p.id) : others(group, uid) }];
  }),
  // Löscht endgültig. Gebuchte Spiele erst absagen, damit alle Bescheid wissen, und nie mit offener Rückzahlung.
  remove: admin(({ group, game, now }) => {
    need(phase(game, now) !== 'booked', 'Sag das Spiel zuerst ab, damit alle Bescheid bekommen.');
    need(!game.players.some((p) => p.refund === 'due'), 'Schick zuerst das Geld zurück und hak es in der Kasse ab.');
    group.games = group.games.filter((g) => g !== game);
  }),
  paid: admin(({ group, game, args }) => {
    const p = game.players.find((x) => x.id === args.uid);
    need(p && p.id !== host(group, game) && !p.refund, 'Das lässt sich nicht ändern.');
    const fresh = !args.undo && p.pay !== 'paid';
    p.pay = args.undo ? 'open' : 'paid';
    return fresh ? [{ type: 'paid', to: [p.id] }] : [];
  }),
  resize: admin(({ group, game, now, args }) => {
    const spots = int(args.spots, 2, 30, 'Es braucht 2 bis 30 Leute.');
    if (game.status === 'open') { game.spots = spots; return []; }
    need(phase(game, now) === 'booked', 'Das Spiel ist schon vorbei.');
    const b = game.booking, by = host(group, game), inn = inGame(game).length;
    need(spots >= inn, `${inn} Leute sind schon dabei. Trag erst jemanden aus.`);
    const price = int(args.price ?? b.price, 0, 50000, 'Prüfe den Preis pro Person.'), changed = price !== b.price;
    need(!changed || !game.players.some((p) => p.id !== by && hasPaid(p)), 'Es hat schon jemand gezahlt, der Preis bleibt deshalb gleich.');
    need(!price || group.paypal, 'Es fehlt noch der PayPal-Link der Gruppe.');
    const told = game.players.filter((p) => p.id !== by && (p.state === 'in' || p.late)).map((p) => p.id);
    b.spots = spots;
    b.price = price;
    return [{ type: 'moved-up', to: fill(game) }, { type: 'new-price', to: changed ? told : [] }];
  }),
  refunded: admin(({ game, args }) => {
    const p = game.players.find((x) => x.id === args.uid);
    need(p?.refund, 'Hier ist nichts zurückzuzahlen.');
    p.refund = args.undo ? 'due' : 'done';
  }),
  drop: admin(({ group, game, now, args }) => {
    need(phase(game, now) === 'booked', 'Das Spiel ist schon vorbei.');
    const p = game.players.find((x) => x.id === args.uid);
    need(p && p.state !== 'out', 'Diese Person ist nicht eingetragen.');
    return [{ type: 'moved-up', to: dropOut(group, game, p, { late: false }) }, { type: 'dropped', to: [p.id] }];
  }),
  remind: admin(({ group, game, uid, now }) => {
    need(!game.remindedAt || addMinutes(game.remindedAt, 12 * 60) <= now, 'Du hast heute schon erinnert. Frühestens nach 12 Stunden wieder.');
    const to = missing(group, game, now).filter((id) => id !== uid);
    need(to.length, 'Niemand mehr zu erinnern.');
    game.remindedAt = now;
    return [{ type: game.status === 'open' ? 'remind-poll' : 'remind-pay', to }];
  }),
};

/** Zahlungen gehen an das PayPal, das bisher eingetragen war. Darum erst abrechnen, dann wechseln. */
function moveTill(group, uid, now) {
  const open = group.games.find((g) => g.booking?.price && (phase(g, now) === 'booked' || missing(group, g, now).length
    || g.players.some((p) => p.refund === 'due' || (p.pay === 'claimed' && !p.refund))));
  need(!open, open && `${SPORTS[open.sport].name} am ${open.booking.day.split('-').reverse().slice(0, 2).map(Number).join('.')}. ist noch nicht gespielt und abgerechnet. Erst danach kann die Kasse wechseln.`);
  for (const g of group.games) if (g.booking) g.booking.by ??= group.adminId;
  group.admins = [...(group.admins ?? []).filter((id) => id !== uid), group.adminId];
  group.adminId = uid;
  group.paypal = '';
}

function readDays(input, now) {
  const today = now.slice(0, 10), days = [...new Set(Array.isArray(input) ? input : [])].sort();
  need(days.length >= 1, 'Wähle mindestens einen Tag.');
  need(days.length <= 14 && days.every((d) => realDay(d) && d >= today && d <= addDays(today, 366)), 'Diese Tage gehen nicht.');
  return days;
}
function admin(fn) {
  return Object.assign(fn, { adminOnly: true });
}
const others = (group, uid) => group.members.map((m) => m.id).filter((id) => id !== uid);

/** Auf wen gerade gewartet wird: Antworten bei offener, Zahlungen bei gebuchter Runde. */
export function missing(group, game, now) {
  const ph = phase(game, now);
  if (ph === 'open') return others(group, group.adminId).filter((id) => !game.avail[id]);
  if (ph !== 'booked' && ph !== 'played') return [];
  if (!game.booking.price) return [];
  return game.players.filter((p) => p.id !== host(group, game) && p.pay === 'open' && (p.state === 'in' || p.late)).map((p) => p.id);
}

function removeMember(group, uid, now, own) {
  const mails = [];
  group.members = group.members.filter((m) => m.id !== uid);
  if (group.admins) group.admins = group.admins.filter((id) => id !== uid);
  for (const game of group.games) {
    const ph = phase(game, now);
    if (ph === 'open') delete game.avail[uid];
    if (ph !== 'booked') continue;
    const p = game.players.find((x) => x.id === uid);
    if (!p || p.state === 'out') continue;
    const up = dropOut(group, game, p, { late: own && now > game.booking.cancelUntil });
    mails.push({ type: 'moved-up', gameId: game.id, to: up });
  }
  return mails;
}

/** Führt eine Aktion aus. Gibt die neue Gruppe und die zu verschickenden Mails zurück. */
export function act(group, uid, action, args = {}, now = nowLocal()) {
  const fn = Object.hasOwn(actions, action) ? actions[action] : null;
  need(fn, 'Unbekannte Aktion.');
  need(group.members.some((m) => m.id === uid), 'Du bist nicht in dieser Gruppe.');
  need(!fn.adminOnly || isAdmin(group, uid), 'Das kann nur der Admin.');
  const next = structuredClone(group);
  const game = next.games.find((g) => g.id === args.game);
  need(game || ['leave', 'settings', 'kick', 'promote', 'demote', 'handover', 'takeover', 'createGame'].includes(action), 'Dieses Spiel gibt es nicht mehr.');
  const mails = (fn({ group: next, game, uid, now, args }) ?? [])
    .map((m) => ({ gameId: args.game, by: uid, ...m }))
    .filter((m) => m.to.length);
  return { group: next, mails };
}

/** Titel und Text der Link-Vorschau, gleich auf dem Server und beim Teilen. */
export const invitation = (group, admin) => ({
  title: `Spiel mit bei ${group}`,
  description: `${admin.split(' ')[0]} lädt dich ein. Trag ein, wann du kannst, und Zam findet den Termin.`,
});

/** Kassenstand für den Admin, in Cent. */
export function till(group, game) {
  const { price, cost } = game.booking;
  const by = host(group, game);
  const due = game.players.filter((p) => p.id !== by && (p.state === 'in' || p.late));
  const self = game.players.some((p) => p.id === by && p.state === 'in');
  const received = due.filter((p) => p.pay === 'paid').length * price;
  const expected = due.length * price;
  return { received, expected, cost, own: self ? price : 0, rest: expected + (self ? price : 0) - cost, people: due.length };
}

/** Was eine Person sehen darf: Kosten und fremde Zahlungen bleiben beim Admin. */
export function view(group, uid, users, now = nowLocal()) {
  const admin = isAdmin(group, uid);
  const ids = new Set(group.members.map((m) => m.id));
  for (const g of group.games) for (const p of g.players) ids.add(p.id);
  const { banned, ...rest } = group;
  return {
    ...rest,
    admins: group.admins ?? [],
    isAdmin: admin,
    now,
    people: Object.fromEntries([...ids].map((id) => [id, { id, name: users[id]?.name ?? 'Ehemaliges Mitglied', avatar: users[id]?.avatar ?? null }])),
    games: group.games.map((g) => {
      if (admin) return g;
      const { remindedAt, ...pub } = g;
      if (!g.booking) return pub;
      const { cost, margin, ...booking } = g.booking; // margin steht nur noch in alten Buchungen
      return { ...pub, booking, players: g.players.map((p) => (p.id === uid ? p : { id: p.id, state: p.state, at: p.at })) };
    }),
  };
}
