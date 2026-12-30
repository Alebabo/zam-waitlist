import { html, render, useEffect, useMemo, useRef, useState } from './vendor/preact-htm.js';
import {
  addDays, addMinutes, available, cell, DEFAULT_MARGIN, DURATIONS, missing, paypalUrl, phase, pricePerPerson,
  SPORTS, suggest, till,
} from './domain.js';
import { Court, lineup } from './courts.js';

const DEMO = globalThis.ZAM_DEMO || location.pathname.startsWith('/app/demo');
const LOGO = globalThis.ZAM_LOGO || '/favicon.svg';

/* ---------- Server ---------- */
let demo;
async function api(op, body = {}) {
  if (DEMO) {
    demo ??= await import('./demo.js');
    return demo.api(op, body);
  }
  let r;
  try {
    r = await fetch('/api/app', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, ...body }) });
  } catch { throw new Error('Keine Verbindung. Prüf dein Netz und probier es nochmal.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Da ist etwas schiefgegangen. Probier es nochmal.'), { status: r.status });
  return d;
}

/* ---------- Router ---------- */
const listeners = new Set();
let demoPath = '/app';
const path = () => (DEMO ? demoPath : location.pathname);
function go(to, replace) {
  if (DEMO) demoPath = to;
  else history[replace ? 'replaceState' : 'pushState'](null, '', to);
  scrollTo(0, 0);
  listeners.forEach((f) => f());
}
addEventListener('popstate', () => listeners.forEach((f) => f()));
const Link = ({ to, children, ...p }) => html`<a href=${DEMO ? '#' : to} ...${p} onClick=${(e) => {
  if (!DEMO && (e.metaKey || e.ctrlKey || e.shiftKey || e.button)) return;
  e.preventDefault(); go(to);
}}>${children}</a>`;

/* ---------- Format ---------- */
const fmt = (o) => { const f = new Intl.DateTimeFormat('de-DE', { ...o, timeZone: 'UTC' }); return (d) => f.format(new Date(d)); };
const dWeekday = fmt({ weekday: 'short' });
const dMonth = fmt({ month: 'short' });
const dDate = fmt({ day: 'numeric', month: 'numeric' });
const dLong = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const dMid = (d) => `${dWeekday(d)} ${Number(d.slice(8, 10))}. ${dMonth(d).replace('.', '')}`;
const euro = (c) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(c / 100);
const time = (t) => t.replace(/^0/, '').replace(':00', '');
const at = (s) => `${dMid(s.slice(0, 10))}, ${time(s.slice(11))} Uhr`;
const first = (n) => n.split(' ')[0];
const list = (names) => new Intl.ListFormat('de-DE').format(names);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const parseEuro = (v) => { const n = Number(String(v).replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Math.round(n * 100); };
const centsInput = (c) => (c / 100).toFixed(2).replace('.', ',');
const hours = (m) => `${m} Minuten`;

/* ---------- Bausteine ---------- */
const ICONS = {
  check: 'M4.5 12.5l5 5 10-11', close: 'M6 6l12 12M18 6L6 18', back: 'M14.5 5l-7 7 7 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  link: 'M10 14a4 4 0 0 0 5.7 0l3.5-3.5a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0l-3.5 3.5a4 4 0 0 0 5.7 5.7l1.5-1.5',
  camera: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4',
};
const Icon = ({ n }) => html`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d=${ICONS[n]}/></svg>`;

const TINTS = ['a', 'b', 'c', 'd', 'e'];
const tint = (id) => TINTS[[...id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length];
const initials = (n) => { const w = n.split(' '); return (w[0][0] + (w.length > 1 ? w.at(-1)[0] : w[0][1] ?? '')).toUpperCase(); };
const Avatar = ({ p, size = 40 }) => html`<span class=${`av av-${tint(p.id)}`} style=${`--s:${size}px`} title=${p.name}>
  ${p.avatar ? html`<img src=${p.avatar} alt="" width=${size} height=${size}/>` : html`<span aria-hidden="true">${initials(p.name)}</span>`}</span>`;

const Stack = ({ people, max = 6, size = 32 }) => html`<span class="stack">
  ${people.slice(0, max).map((p) => html`<${Avatar} key=${p.id} p=${p} size=${size}/>`)}
  ${people.length > max && html`<span class="more">+${people.length - max}</span>`}</span>`;

let toastFn = () => {};
const toast = (msg, bad) => toastFn({ msg, bad, t: Date.now() });
function Toasts() {
  const [t, set] = useState(null);
  toastFn = set;
  useEffect(() => { if (!t) return; const x = setTimeout(() => set(null), t.bad ? 6000 : 3200); return () => clearTimeout(x); }, [t]);
  return html`<div class="toasts" role="status" aria-live="polite">${t && html`<div key=${t.t} class=${`toast${t.bad ? ' bad' : ''}`}>${t.msg}</div>`}</div>`;
}

function Button({ kind = 'main', busy, class: c = '', children, ...p }) {
  return html`<button type="button" ...${p} class=${`btn ${kind} ${c}`} aria-busy=${busy ? 'true' : undefined} disabled=${busy || p.disabled}>${children}</button>`;
}
/** Führt async-Arbeit aus, sperrt solange den Button und zeigt Fehler als Toast. */
function useBusy() {
  const [busy, set] = useState(null);
  const run = async (key, fn) => {
    if (busy) return;
    set(key);
    try { return await fn(); } catch (e) { toast(e.message, true); } finally { set(null); }
  };
  return [busy, run];
}

function Dialog({ title, onClose, children, wide }) {
  const ref = useRef();
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.open && d.close(); }, []);
  return html`<dialog ref=${ref} class=${wide ? 'wide' : ''} aria-label=${title} onCancel=${(e) => { e.preventDefault(); onClose(); }}
    onMouseDown=${(e) => e.target === ref.current && onClose()}>
    <div class="dlg"><header><h2>${title}</h2><button type="button" class="round" aria-label="Schließen" onClick=${onClose}><${Icon} n="close"/></button></header>
    ${children}</div></dialog>`;
}
const Confirm = ({ title, text, yes, onYes, onClose }) => {
  const [busy, run] = useBusy();
  return html`<${Dialog} title=${title} onClose=${onClose}><p class="lead">${text}</p>
    <footer><${Button} kind="ghost" onClick=${onClose}>Zurück<//><${Button} kind="danger" busy=${busy} onClick=${() => run(1, async () => { await onYes(); onClose(); })}>${yes}<//></footer><//>`;
};

const Field = ({ label, hint, error, children, class: c = '' }) => html`<label class=${`field ${c}`}><span class="lb">${label}</span>${children}
  ${error ? html`<span class="err" role="alert">${error}</span>` : hint && html`<span class="hint">${hint}</span>`}</label>`;

function Stepper({ value, min, max, onChange, label }) {
  const set = (v) => onChange(Math.min(max, Math.max(min, v)));
  return html`<div class="stepper" role="group" aria-label=${label}>
    <button type="button" aria-label="Weniger" disabled=${value <= min} onClick=${() => set(value - 1)}><${Icon} n="minus"/></button>
    <output>${value}</output>
    <button type="button" aria-label="Mehr" disabled=${value >= max} onClick=${() => set(value + 1)}><${Icon} n="plus"/></button></div>`;
}
const Segments = ({ options, value, onChange, label }) => html`<div class="segs" role="radiogroup" aria-label=${label}>
  ${options.map(([v, t]) => html`<button key=${v} type="button" role="radio" aria-checked=${v === value} onClick=${() => onChange(v)}>${t}</button>`)}</div>`;

/* ---------- Kopfzeile ---------- */
const Shell = ({ me, back, children, narrow }) => html`
  <a class="skip" href="#main">Zum Inhalt</a>
  <header class="top"><div class="wrap">
    <${Link} to="/app" class="logo" aria-label="Zam, zur Übersicht"><img src=${LOGO} alt="" width="44" height="44"/><//>
    ${back && html`<${Link} to=${back.to} class="back"><${Icon} n="back"/><span>${back.label}</span><//>`}
    ${me?.name && html`<${Link} to="/app/profil" class="who" aria-label=${`Profil von ${me.name}`}><span>${first(me.name)}</span><${Avatar} p=${me} size=${40}/><//>`}
  </div></header>
  <main id="main" class=${`wrap${narrow ? ' narrow' : ''}`}>${children}</main>`;

/* ---------- Anmelden ---------- */
function Entry({ invite, plain, children }) {
  return html`<div class=${`entry${plain ? ' plain' : ''}`}>
    <div class="entry-form"><div class="entry-in">
      <img class="entry-logo" src=${LOGO} alt="Zam" width="56" height="56"/>
      ${children}
    </div></div>
    <div class="entry-art">
      <${Court} sport="fussball">${lineup('fussball', 10).map(([x, y], i) => html`<span key=${i} class=${`spot${i < 9 ? ' filled' : ' you'}`} style=${`left:${x}%;top:${y}%`}><i>${i === 9 ? 'du' : ''}</i></span>`)}<//>
      <p class="entry-line">${invite ? html`Ein Platz<br/>ist noch frei.` : html`Zehn Leute.<br/>Ein Termin.`}</p>
    </div>
  </div>`;
}

function Login({ invite, onDone }) {
  const [step, setStep] = useState('mail');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const codeRef = useRef();
  useEffect(() => { if (step === 'code') codeRef.current?.focus(); }, [step]);
  useEffect(() => { if (!wait) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);

  const attempt = async (fn) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(e.message); setCode(''); codeRef.current?.focus(); } finally { setBusy(false); }
  };
  const start = () => attempt(async () => { await api('start', { email }); setStep('code'); setCode(''); setWait(30); });
  const verify = (c) => attempt(async () => onDone((await api('verify', { email, code: c })).me));

  if (step === 'mail') return html`<${Entry} invite=${invite}>
    <h1>${invite ? html`${invite.name}` : 'Servus bei Zam'}</h1>
    <p class="lead">${invite ? `${invite.admin} hat dich eingeladen. ${plural(invite.count, 'Person ist', 'Leute sind')} schon dabei.` : 'Melde dich mit deiner E-Mail an. Ein Passwort brauchst du nicht.'}</p>
    <form novalidate onSubmit=${(e) => { e.preventDefault(); if (!busy) start(); }}>
      <${Field} label="Deine E-Mail" error=${error}><input type="email" name="email" autocomplete="email" inputmode="email" spellcheck="false" placeholder="deine@mail.de" value=${email} aria-invalid=${!!error} onInput=${(e) => setEmail(e.target.value)}/><//>
      <${Button} type="submit" busy=${busy}>${busy ? 'Code wird geschickt …' : 'Code schicken'}<//>
    </form><//>`;

  return html`<${Entry} invite=${invite} plain>
    <h1>Schau in dein Postfach</h1>
    <p class="lead">Wir haben einen Code an <b>${email.trim()}</b> geschickt. Er gilt 10 Minuten.</p>
    <form novalidate onSubmit=${(e) => { e.preventDefault(); if (!busy) verify(code); }}>
      <${Field} label="Code aus der Mail" error=${error}>
        <span class=${`code${error ? ' bad' : ''}`}>
          <input ref=${codeRef} name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" value=${code} aria-invalid=${!!error} disabled=${busy}
            onInput=${(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); e.target.value = v; setCode(v); if (v.length === 6) verify(v); }}/>
          ${Array.from({ length: 6 }, (_, i) => html`<i key=${i} aria-hidden="true" class=${i === code.length ? 'cur' : ''}>${code[i] ?? ''}</i>`)}
        </span><//>
      <${Button} type="submit" busy=${busy} disabled=${code.length < 6}>${busy ? 'Einen Moment …' : 'E-Mail bestätigen'}<//>
    </form>
    <div class="under"><button type="button" class="text" disabled=${wait > 0 || busy} onClick=${start}>${wait ? `Neuer Code in ${wait} s` : 'Neuen Code schicken'}</button>
      <button type="button" class="text" onClick=${() => { setStep('mail'); setError(''); }}>Andere E-Mail</button></div><//>`;
}

/** Schneidet mittig quadratisch zu und verkleinert, bevor irgendetwas hochgeladen wird. */
async function shrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bmp) throw new Error('Dieses Bild lässt sich nicht öffnen. Nimm ein JPG oder PNG.');
  const s = Math.min(bmp.width, bmp.height), c = document.createElement('canvas');
  c.width = c.height = 320;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 320, 320);
  x.imageSmoothingQuality = 'high';
  x.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 320, 320);
  return c.toDataURL('image/jpeg', 0.85);
}
function ProfileForm({ me, onDone, cta }) {
  const [name, setName] = useState(me.name ?? '');
  const [pic, setPic] = useState(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const shown = pic === undefined ? me.avatar : pic;
  const file = useRef(), input = useRef();
  const save = async (e) => {
    e.preventDefault();
    if (name.trim().length < 2) { setError('Trag deinen Namen ein, damit die anderen dich erkennen.'); input.current.focus(); return; }
    setBusy(true); setError('');
    try { onDone((await api('profile', { name, avatar: pic })).me); } catch (x) { setError(x.message); } finally { setBusy(false); }
  };
  return html`<form novalidate onSubmit=${save}>
    <div class="pic">
      <button type="button" class="pic-btn" onClick=${() => file.current.click()} aria-label=${shown ? 'Anderes Bild wählen' : 'Profilbild wählen'}>
        ${shown ? html`<img src=${shown} alt="Dein Profilbild" width="88" height="88"/>` : html`<${Icon} n="camera"/>`}</button>
      <div><b>Profilbild</b><span class="hint">Freiwillig. Hilft, dich in der Halle zu finden.</span>
        <span class="pic-act"><button type="button" class="text" onClick=${() => file.current.click()}>${shown ? 'Ändern' : 'Bild wählen'}</button>
        ${shown && html`<button type="button" class="text" onClick=${() => setPic(null)}>Entfernen</button>`}</span></div>
      <input ref=${file} type="file" accept="image/*" hidden onChange=${async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) try { setPic(await shrink(f)); } catch (x) { toast(x.message, true); } }}/>
    </div>
    <${Field} label="Dein Name" error=${error}><input ref=${input} name="name" autocomplete="name" maxlength="40" placeholder="Vor- und Nachname" value=${name} aria-invalid=${!!error} onInput=${(e) => setName(e.target.value)}/><//>
    <${Button} type="submit" busy=${busy}>${cta}<//></form>`;
}

function Profile({ me, setMe }) {
  const [busy, run] = useBusy();
  return html`<${Shell} me=${me} narrow back=${{ to: '/app', label: 'Übersicht' }}><h1 class="page">Dein Profil</h1>
    <section class="panel pad"><${ProfileForm} me=${me} cta="Profil speichern" onDone=${(m) => { setMe(m); toast('Profil gespeichert'); }}/></section>
    <p class="account">Angemeldet als ${me.email}. ${!DEMO && html`<button type="button" class="text" disabled=${busy} onClick=${() => run(1, async () => { await api('logout'); setMe(null); go('/app'); })}>Abmelden</button>`}</p><//>`;
}

/* ---------- Übersicht ---------- */
function GroupForm({ group, onSave, cta }) {
  const [name, setName] = useState(group?.name ?? '');
  const [paypal, setPaypal] = useState(group?.paypal ? `paypal.me/${group.paypal}` : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return html`<form novalidate onSubmit=${async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await onSave({ name, paypal }); } catch (x) { setError(x.message); } finally { setBusy(false); } }}>
    <${Field} label="Name der Gruppe"><input name="group" maxlength="40" autocomplete="off" placeholder="Donnerstagskicker" value=${name} onInput=${(e) => setName(e.target.value)}/><//>
    <${Field} label="Dein PayPal.me-Link" hint="Hierhin zahlen die anderen. Du kannst ihn auch später eintragen."><input name="paypal" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url" placeholder="paypal.me/deinname" value=${paypal} onInput=${(e) => setPaypal(e.target.value)}/><//>
    ${error && html`<p class="err" role="alert">${error}</p>`}
    <${Button} type="submit" busy=${busy}>${cta}<//></form>`;
}

let opened = false; // Mit nur einer Gruppe direkt dort landen, aber nur beim Start.
function Home({ me }) {
  const [groups, setGroups] = useState(null);
  const [fail, setFail] = useState('');
  const [creating, setCreating] = useState(false);
  const load = () => { setFail(''); api('home').then((d) => { if (!DEMO && !opened && d.groups.length === 1) go(`/app/g/${d.groups[0].code}`, true); else setGroups(d.groups); opened = true; }).catch((e) => setFail(e.message)); };
  useEffect(load, []);
  const create = async (v) => { const { code } = await api('createGroup', v); toast('Gruppe angelegt'); go(`/app/g/${code}`); };
  if (fail) return html`<${Shell} me=${me}><${Problem} text=${fail} retry=${load}/><//>`;
  if (!groups) return html`<${Shell} me=${me}><${Loading}/><//>`;
  if (!groups.length) return html`<${Shell} me=${me} narrow><h1 class="page">Servus, ${first(me.name)}</h1>
    ${me.mayCreate ? html`<p class="lead">Leg deine Gruppe an. Danach bekommst du einen Link zum Einladen.</p>
      <section class="panel pad"><${GroupForm} cta="Gruppe anlegen" onSave=${create}/></section>`
      : html`<p class="lead">Du bist noch in keiner Gruppe. Öffne den Einladungslink, den du bekommen hast.</p>`}<//>`;
  return html`<${Shell} me=${me}>
    <div class="head"><h1 class="page">Deine Gruppen</h1>${me.mayCreate && html`<${Button} kind="ghost" onClick=${() => setCreating(true)}><${Icon} n="plus"/>Neue Gruppe<//>`}</div>
    <div class="groups">${groups.map((g) => {
      const live = g.games.filter((x) => ['open', 'booked'].includes(phase(x, g.now)));
      const act = live.map((x) => todo(g, x, me.id)).find((t) => t.hot);
      return html`<${Link} key=${g.code} to=${`/app/g/${g.code}`} class="group"><h2>${g.name}</h2>
        <${Stack} people=${g.members.map((m) => g.people[m.id])}/>
        <p class=${act ? 'flag' : 'muted'}>${act ? act.text : live.length ? plural(live.length, 'Spiel läuft', 'Spiele laufen') : 'Gerade nichts geplant'}</p><//>`;
    })}</div>
    ${creating && html`<${Dialog} title="Neue Gruppe" onClose=${() => setCreating(false)}><${GroupForm} cta="Gruppe anlegen" onSave=${create}/><//>`}<//>`;
}
const Loading = () => html`<div class="loading" role="status"><span class="ball"></span>Lädt …</div>`;
const Problem = ({ text, retry }) => html`<div class="empty"><h2>${text}</h2>${retry && html`<${Button} kind="ghost" onClick=${retry}>Nochmal laden<//>`}</div>`;

/** Was bei einem Spiel als Nächstes ansteht. hot = diese Person ist dran. */
function todo(g, game, uid) {
  const ph = phase(game, g.now), me = game.players.find((p) => p.id === uid), b = game.booking;
  if (ph === 'open') {
    if (!game.avail[uid]) return { hot: true, text: 'Trag deine Zeiten ein' };
    const n = Object.keys(game.avail).length;
    if (g.isAdmin && n === g.members.length) return { hot: true, text: 'Alle haben geantwortet. Buch den Platz' };
    return { text: `${n} von ${g.members.length} haben geantwortet` };
  }
  if (ph === 'expired') return { text: 'Ohne Termin abgelaufen' };
  if (ph === 'off') {
    const back = game.players.filter((p) => p.refund === 'due').length;
    return g.isAdmin && back ? { hot: true, text: `Abgesagt, ${plural(back, 'Rückzahlung', 'Rückzahlungen')} offen` } : { text: 'Abgesagt' };
  }
  if (g.isAdmin) {
    const check = game.players.filter((p) => p.pay === 'claimed' && !p.refund).length, back = game.players.filter((p) => p.refund === 'due').length;
    if (back) return { hot: true, text: `${plural(back, 'Rückzahlung', 'Rückzahlungen')} offen` };
    if (check) return { hot: true, text: `${plural(check, 'Zahlung', 'Zahlungen')} prüfen` };
    const open = missing(g, game, g.now).length;
    return { text: open ? `${plural(open, 'Zahlung', 'Zahlungen')} offen` : b.price ? 'Alles bezahlt' : ph === 'played' ? 'Gespielt' : 'Steht' };
  }
  if (me && b.price && me.pay === 'open' && (me.state === 'in' || me.late)) return { hot: true, text: `${euro(b.price)} zahlen${me.late ? '' : ` bis ${dMid(b.payBy.slice(0, 10))}`}` };
  if (me?.refund === 'due') return { text: 'Abgesagt, dein Geld kommt zurück' };
  if (me?.state === 'wait') return { text: 'Du stehst auf der Warteliste' };
  if (ph === 'played') return { text: me?.state === 'in' ? 'Gespielt' : 'Ohne dich gespielt' };
  if (me?.state === 'in') return { text: me.pay === 'claimed' ? 'Dabei, Zahlung gemeldet' : 'Du bist dabei' };
  const free = b.spots - game.players.filter((p) => p.state === 'in').length;
  return { text: free > 0 ? plural(free, 'Platz frei', 'Plätze frei') : 'Ausgebucht' };
}

/* ---------- Gruppe ---------- */
const inviteUrl = (code) => (DEMO ? `https://zamspielen.de/g/${code}` : `${location.origin}/g/${code}`);
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Link kopiert'); } catch { prompt('Link kopieren:', text); }
}
function Invite({ g }) {
  const url = inviteUrl(g.code);
  const msg = `Spiel mit bei ${g.name}: ${url}`;
  return html`<div class="invite"><code translate="no">${url.replace(/^https?:\/\//, '')}</code>
    <${Button} onClick=${() => copy(url)}><${Icon} n="link"/>Link kopieren<//>
    <a class="btn ghost" target="_blank" rel="noopener noreferrer" href=${`https://wa.me/?text=${encodeURIComponent(msg)}`}>Per WhatsApp</a></div>`;
}

function GroupPage({ g, me, act }) {
  const [dlg, setDlg] = useState(null);
  const people = g.members.map((m) => g.people[m.id]);
  const by = (f) => g.games.filter((x) => f.includes(phase(x, g.now)));
  // Was fest steht zuerst, dann nach Datum.
  const sortKey = (x) => (x.booking ? `${x.booking.day}T${x.booking.start}` : x.days[0]);
  const live = by(['open', 'booked']).sort((a, b) => !a.booking - !b.booking || sortKey(a).localeCompare(sortKey(b)));
  const past = by(['played', 'off', 'expired']).sort((a, b) => sortKey(b).localeCompare(sortKey(a)));
  const close = () => setDlg(null);
  return html`<${Shell} me=${me} back=${{ to: '/app', label: 'Alle Gruppen' }}>
    <div class="head"><h1 class="page big">${g.name}</h1>
      ${g.isAdmin && live.length > 0 && html`<${Button} onClick=${() => setDlg({ t: 'new' })}><${Icon} n="plus"/>Spiel ansetzen<//>`}</div>
    <div class="cols">
      <div class="col-main">
        ${g.isAdmin && people.length === 1 && html`<section class="panel pad start"><h2>Hol deine Leute rein</h2><p class="lead">Schick den Link in euren Chat. Wer ihn öffnet, meldet sich an und ist in der Gruppe.</p><${Invite} g=${g}/></section>`}
        ${live.map((x, i) => html`<${GameCard} key=${x.id} g=${g} game=${x} me=${me} lead=${i === 0}/>`)}
        ${!live.length && html`<section class="none"><${Court} sport="fussball"/><div><h2>Kein Spiel geplant</h2>
          <p>${g.isAdmin ? 'Setz eins an. Alle tragen ein, wann sie können, und Zam sucht den besten Termin.' : `Sobald ${first(g.people[g.adminId].name)} eins ansetzt, bekommst du eine Mail.`}</p>
          ${g.isAdmin && html`<${Button} kind="mint" onClick=${() => setDlg({ t: 'new' })}>Spiel ansetzen<//>`}</div></section>`}
        ${past.length > 0 && html`<section class="past"><h2>Vorbei</h2><ul>${past.map((x) => { const t = todo(g, x, me.id); return html`<li key=${x.id}><${Link} to=${`/app/g/${g.code}/${x.id}`}>
          <b>${SPORTS[x.sport].name}</b><span>${x.booking ? dMid(x.booking.day) : `${dMid(x.days[0])} bis ${dMid(x.days.at(-1))}`}</span><span class=${t.hot ? 'flag' : 'muted'}>${t.text}</span><//></li>`; })}</ul></section>`}
      </div>
      <aside class="col-side">
        <section class="panel"><div class="side-head"><h2>${plural(people.length, 'Person', 'Leute')}</h2>
          ${g.isAdmin && html`<button type="button" class="round" aria-label="Gruppe bearbeiten" title="Gruppe bearbeiten" onClick=${() => setDlg({ t: 'settings' })}><${Icon} n="gear"/></button>`}</div>
          <button type="button" class="add" onClick=${() => setDlg({ t: 'invite' })}><${Icon} n="plus"/>Leute einladen</button>
          <ul class="people">${people.map((p) => html`<li key=${p.id}><${Avatar} p=${p}/><span class="nm">${p.name}</span>
            ${p.id === g.adminId && html`<span class="muted">Admin</span>`}</li>`)}</ul></section>
        ${g.isAdmin && html`<p class="paypal">${g.paypal ? html`Geld geht an <b translate="no">paypal.me/${g.paypal}</b>` : html`Es fehlt noch dein PayPal-Link. `}<button type="button" class="text" onClick=${() => setDlg({ t: 'settings' })}>${g.paypal ? 'Ändern' : 'Eintragen'}</button></p>`}
        ${!g.isAdmin && html`<p class="paypal"><button type="button" class="text" onClick=${() => setDlg({ t: 'leave' })}>Gruppe verlassen</button></p>`}
      </aside>
    </div>
    ${dlg?.t === 'invite' && html`<${Dialog} title="Leute einladen" onClose=${close}><p class="lead">Wer diesen Link öffnet, kann der Gruppe beitreten.</p><${Invite} g=${g}/><//>`}
    ${dlg?.t === 'settings' && html`<${Dialog} title="Gruppe bearbeiten" onClose=${close}><${GroupForm} group=${g} cta="Speichern" onSave=${async (v) => { await act('settings', v); close(); toast('Gespeichert'); }}/>
      ${people.length > 1 && html`<details class="kick"><summary>Jemanden entfernen</summary><ul class="people">${people.filter((p) => p.id !== g.adminId).map((p) => html`<li key=${p.id}><${Avatar} p=${p}/><span class="nm">${p.name}</span><button type="button" class="text" aria-label=${`${p.name} entfernen`} onClick=${() => setDlg({ t: 'kick', p })}>Entfernen</button></li>`)}</ul></details>`}<//>`}
    ${dlg?.t === 'new' && html`<${Dialog} wide title="Spiel ansetzen" onClose=${close}><${NewGame} g=${g} onSave=${async (v) => { const r = await act('createGame', v); toast('Angesetzt. Alle bekommen eine Mail'); go(`/app/g/${g.code}/${r.id}`); }}/><//>`}
    ${dlg?.t === 'kick' && html`<${Confirm} title=${`${first(dlg.p.name)} entfernen?`} text="Die Person verliert den Zugang und wird aus kommenden Spielen ausgetragen. Über den Einladungslink kommt sie nicht mehr rein." yes="Entfernen" onYes=${() => act('kick', { uid: dlg.p.id })} onClose=${close}/>`}
    ${dlg?.t === 'leave' && html`<${Confirm} title="Gruppe verlassen?" text="Du wirst aus allen kommenden Spielen ausgetragen. Mit dem Einladungslink kannst du später wiederkommen." yes="Verlassen" onYes=${async () => { await act('leave'); go('/app'); }} onClose=${close}/>`}
  <//>`;
}

function GameCard({ g, game, me, lead }) {
  const b = game.booking, t = todo(g, game, me.id), to = `/app/g/${g.code}/${game.id}`;
  const top = !b && suggest(game, g.now, 1)[0];
  const inn = game.players.filter((p) => p.state === 'in');
  return html`<${Link} to=${to} class=${`game${b ? ' set' : ''}${lead ? ' lead-game' : ''}`}>
    <div class="game-t"><p class="game-s">${SPORTS[game.sport].name}${(b?.place || game.place) && html`<span>${b?.place || game.place}</span>`}</p>
      <h2>${b ? html`${dMid(b.day)}<br/>${time(b.start)} Uhr` : html`Termin wird<br/>gesucht`}</h2>
      ${!b && html`<p class="game-n">${top ? html`Vorne liegt <b>${dMid(top.day)}, ${time(top.start)} Uhr</b> mit ${plural(top.who.length, 'Person', 'Leuten')}` : `Zwischen ${dMid(game.days[0])} und ${dMid(game.days.at(-1))}`}</p>`}
      <p class=${t.hot ? 'flag' : 'game-f'}>${t.text}</p></div>
    <${Pitch} g=${g} sport=${game.sport} spots=${b?.spots ?? game.spots} ids=${b ? inn.map((p) => p.id) : (top?.who ?? []).slice(0, game.spots)} ghost=${!b} small/>
  <//>`;
}

/** Aufstellung: jeder Platz ein Punkt auf dem Feld. */
function Pitch({ g, sport, spots, ids, ghost, small, mark, me }) {
  const pos = useMemo(() => lineup(sport, spots), [sport, spots]);
  return html`<div class=${`pitch${small ? ' small' : ''}${spots > 12 ? ' many' : ''}${ghost ? ' ghost' : ''}`} role="img" aria-label=${ids.length ? `${ids.length} von ${spots} Plätzen: ${list(ids.map((i) => g.people[i].name))}` : `${spots} freie Plätze`}>
    <${Court} sport=${sport}>${pos.map(([x, y], i) => { const p = g.people[ids[i]]; return html`<span key=${i} class=${`spot${p ? ' filled' : ''}`} style=${`left:${x}%;top:${y}%`}>
      ${p ? html`<${Avatar} p=${p} size=${0}/>${mark?.(p.id) && html`<span class=${`mk ${mark(p.id)}`}></span>`}${!small && html`<b>${p.id === me ? 'Du' : first(p.name)}</b>`}` : html`<i></i>`}</span>`; })}<//></div>`;
}

/* ---------- Spiel ansetzen ---------- */
function NewGame({ g, onSave }) {
  const last = g.games.at(-1), today = g.now.slice(0, 10);
  const [f, setF] = useState(() => ({
    sport: last?.sport ?? 'fussball', days: Array.from({ length: 7 }, (_, i) => addDays(today, i + 1)),
    from: last?.from ?? 17, to: last?.to ?? 22, minutes: last?.minutes ?? 60, spots: last?.spots ?? 10, place: last?.place ?? '',
  }));
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const all = Array.from({ length: 14 }, (_, i) => addDays(today, i + 1));
  return html`<form novalidate onSubmit=${async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await onSave(f); } catch (x) { setError(x.message); setBusy(false); } }}>
    <fieldset><legend class="lb">Sportart</legend><div class="sports">${Object.entries(SPORTS).map(([k, s]) => html`<label key=${k}><input type="radio" name="sport" checked=${f.sport === k} onChange=${() => set({ sport: k, spots: s.spots, minutes: s.minutes })}/>
      <${Court} sport=${k}/><span>${s.name.replace('volley', '\u00ADvolley')}</span></label>`)}</div></fieldset>
    <fieldset><legend class="lb">Welche Tage kommen infrage?</legend><div class="days">${all.map((d) => html`<label key=${d}><input type="checkbox" checked=${f.days.includes(d)} onChange=${() => set({ days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort() })}/><span>${dWeekday(d)}<b>${dDate(d)}</b></span></label>`)}</div></fieldset>
    <div class="row2">
      <fieldset><legend class="lb">Uhrzeit</legend><div class="range">
        <select aria-label="Frühestens" value=${f.from} onChange=${(e) => { const v = +e.target.value; set({ from: v, to: Math.max(f.to, v + 2 > 24 ? 24 : v + 2) }); }}>${Array.from({ length: 17 }, (_, i) => i + 6).map((h) => html`<option key=${h} value=${h}>${h} Uhr</option>`)}</select><span>bis</span>
        <select aria-label="Spätestens" value=${f.to} onChange=${(e) => set({ to: +e.target.value })}>${Array.from({ length: 24 - f.from }, (_, i) => f.from + 1 + i).map((h) => html`<option key=${h} value=${h}>${h} Uhr</option>`)}</select></div></fieldset>
      <fieldset><legend class="lb">Spieldauer in Minuten</legend><${Segments} label="Spieldauer" options=${DURATIONS.map((m) => [m, `${m}`])} value=${f.minutes} onChange=${(minutes) => set({ minutes })}/></fieldset></div>
    <div class="row2"><fieldset><legend class="lb">Leute auf dem Platz</legend><${Stepper} label="Leute" value=${f.spots} min=${2} max=${30} onChange=${(spots) => set({ spots })}/></fieldset>
      <${Field} label="Ort, falls schon klar"><input name="place" autocomplete="off" maxlength="80" placeholder="Soccerhalle Fröttmaning" value=${f.place} onInput=${(e) => set({ place: e.target.value })}/><//></div>
    ${error && html`<p class="err" role="alert">${error}</p>`}
    <footer><${Button} type="submit" busy=${busy}>Zeiten abfragen<//></footer></form>`;
}

/* ---------- Belegungsplan ---------- */
const hoursOf = (game) => Array.from({ length: game.to - game.from }, (_, i) => game.from + i);
function Hours({ game }) {
  const hs = hoursOf(game), step = hs.length > 11 ? 3 : hs.length > 6 ? 2 : 1;
  return html`<div class="hours" aria-hidden="true">${hs.map((h, i) => html`<span key=${h}>${i % step === 0 ? h : ''}</span>`)}</div>`;
}
const DayLabel = ({ d }) => html`<span class="dl"><b>${dWeekday(d)}</b>${dDate(d)}</span>`;

function Paint({ game, uid, now, onSave }) {
  const hs = hoursOf(game), server = game.avail[uid];
  const [sel, setSel] = useState(() => new Set(server?.cells));
  const [state, setState] = useState('');
  const drag = useRef(null), pending = useRef(0), chain = useRef(Promise.resolve()), box = useRef(), selRef = useRef(sel), serverRef = useRef();
  const [focus, setFocus] = useState([0, 0]);
  selRef.current = sel; serverRef.current = server;
  useEffect(() => { if (!drag.current && !pending.current) setSel(new Set(server?.cells)); }, [server?.cells.join()]);

  const isPast = (d, h) => cell(d, h) + ':59' < now;
  const save = (cells, none) => {
    pending.current++; setState('Speichert …');
    chain.current = chain.current.then(() => onSave(cells, none)).then(() => { pending.current--; if (!pending.current) setState('Gespeichert'); },
      (e) => { pending.current--; setState(''); setSel(new Set(serverRef.current?.cells)); toast(e.message, true); });
  };
  const at = (e) => { const c = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-c]'); return c && box.current.contains(c) ? c.dataset.c.split(',').map(Number) : null; };
  const paint = (d2, h2) => {
    const { base, on, d, h } = drag.current, next = new Set(base);
    for (let i = Math.min(d, d2); i <= Math.max(d, d2); i++) for (let j = Math.min(h, h2); j <= Math.max(h, h2); j++) {
      if (isPast(game.days[i], hs[j])) continue;
      const c = cell(game.days[i], hs[j]);
      on ? next.add(c) : next.delete(c);
    }
    setSel(next); selRef.current = next;
  };
  const down = (e) => {
    if (e.button) return;
    const c = at(e); if (!c) return;
    box.current.setPointerCapture(e.pointerId);
    drag.current = { base: new Set(sel), on: !sel.has(cell(game.days[c[0]], hs[c[1]])), d: c[0], h: c[1] };
    paint(...c);
  };
  const up = () => { if (!drag.current) return; drag.current = null; save([...selRef.current], false); };
  const key = (e, d, h) => {
    const mv = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (mv) { e.preventDefault(); const n = [Math.min(game.days.length - 1, Math.max(0, d + mv[0])), Math.min(hs.length - 1, Math.max(0, h + mv[1]))]; setFocus(n); box.current.querySelector(`[data-c="${n}"]`).focus(); }
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); drag.current = { base: new Set(sel), on: !sel.has(cell(game.days[d], hs[h])), d, h }; paint(d, h); up(); }
  };
  const row = (d) => { const cs = hs.filter((h) => !isPast(d, h)).map((h) => cell(d, h)), next = new Set(sel), full = cs.every((c) => sel.has(c)); cs.forEach((c) => (full ? next.delete(c) : next.add(c))); setSel(next); save([...next], false); };
  const none = server && !server.cells.length && !sel.size;
  return html`<div class="plan paint" style=${`--n:${hs.length}`}>
    <${Hours} game=${game}/>
    <div ref=${box} role="grid" aria-label="Deine Zeiten" aria-multiselectable="true" onPointerDown=${down} onPointerMove=${(e) => { const c = drag.current && at(e); if (c) paint(...c); }} onPointerUp=${up}
      onPointerCancel=${() => { if (drag.current) { setSel(drag.current.base); drag.current = null; } }}>
      ${game.days.map((d, i) => html`<div key=${d} class="pr" role="row"><button type="button" class="dl-btn" aria-label=${`${dLong(d)} ganz auswählen`} onClick=${() => row(d)}><${DayLabel} d=${d}/></button>
        <div class="strip">${hs.map((h, j) => { const on = sel.has(cell(d, h)), l = on && !sel.has(cell(d, h - 1)), r = on && !sel.has(cell(d, h + 1));
          let end = h; if (l) while (sel.has(cell(d, end + 1)) && end + 1 < game.to) end++;
          return html`<div key=${h} role="gridcell" data-c=${`${i},${j}`} aria-selected=${on} aria-label=${`${dLong(d)}, ${h} bis ${h + 1} Uhr`} aria-disabled=${isPast(d, h)} tabindex=${focus[0] === i && focus[1] === j ? 0 : -1} onKeyDown=${(e) => key(e, i, j)}
            class=${`c${on ? ' on' : ''}${l ? ' l' : ''}${r ? ' r' : ''}${isPast(d, h) ? ' gone' : ''}`}>${l && html`<span class="run" style=${`--w:${end - h + 1}`}>${end - h >= 1 ? `${h} bis ${end + 1}` : h}</span>`}</div>`; })}</div></div>`)}
    </div>
    <div class="plan-foot"><button type="button" class=${`text${none ? ' on' : ''}`} aria-pressed=${none} onClick=${() => { setSel(new Set()); save([], !none); }}>${none ? html`<${Icon} n="check"/>Du kannst an keinem Tag` : 'Ich kann an keinem Tag'}</button>
      <span class="saved" role="status">${state === 'Gespeichert' && html`<${Icon} n="check"/>`}${state}</span></div></div>`;
}

function Heat({ g, game, pick, onPick }) {
  const hs = hoursOf(game), total = Math.max(1, Object.keys(game.avail).length);
  const count = (d, h) => Object.values(game.avail).filter((a) => a.cells.includes(cell(d, h))).length;
  const inPick = (d, h) => pick && d === pick.day && h >= +pick.start.slice(0, 2) && h * 60 < +pick.start.slice(0, 2) * 60 + game.minutes;
  return html`<div class="plan heat" style=${`--n:${hs.length}`}><${Hours} game=${game}/>
    ${game.days.map((d) => html`<div key=${d} class="pr"><${DayLabel} d=${d}/><div class="strip">${hs.map((h) => { const n = count(d, h), lvl = n ? Math.ceil((n / total) * 5) : 0, p = inPick(d, h);
      const last = Math.floor(game.to - game.minutes / 60);
      return html`<button key=${h} type="button" class=${`c h${lvl}${p ? ' p' : ''}${p && !inPick(d, h - 1) ? ' pl' : ''}${p && !inPick(d, h + 1) ? ' pr2' : ''}`} aria-label=${`${dLong(d)}, ${h} Uhr: ${n} können`} onClick=${() => onPick(d, `${String(Math.min(h, last)).padStart(2, '0')}:00`)}>${n || ''}</button>`; })}</div></div>`)}
  </div>`;
}

/* ---------- Spiel: Termin finden ---------- */
function OpenGame({ g, game, me, act, setDlg }) {
  const top = useMemo(() => suggest(game, g.now), [game, g.now]);
  const [own, setOwn] = useState(null);
  const pick = own ?? top[0], names = (ids) => list(ids.map((i) => (i === me.id ? 'du' : first(g.people[i].name))));
  const who = pick ? available(game, pick.day, pick.start) : [];
  const answered = Object.keys(game.avail), miss = missing(g, game, g.now), cant = answered.filter((i) => !who.includes(i));
  const [busy, run] = useBusy();
  const best = pick && top[0] && pick.day === top[0].day && pick.start === top[0].start;
  return html`<div class="cols open">
    <section class="panel pad col-main"><h2>Wann kannst du?</h2><p class="lead">Wisch über die Stunden, in denen du Zeit hast.</p>
      <${Paint} game=${game} uid=${me.id} now=${g.now} onSave=${(cells, none) => act('avail', { game: game.id, cells, none })}/></section>
    <section class="col-side best"><div class="best-top">
      ${pick ? html`<p>${best ? 'Zam schlägt vor' : 'Dein ausgewählter Termin'}</p><h2>${dMid(pick.day)}<br/>${time(pick.start)} Uhr</h2>
        <div class="fill" role="img" aria-label=${`${who.length} von ${game.spots} Leuten`}>${Array.from({ length: Math.min(game.spots, 30) }, (_, i) => html`<i key=${i} class=${i < who.length ? 'on' : ''}></i>`)}</div>
        <p class="best-n">${who.length >= game.spots ? html`<b>Genug Leute.</b> ${who.length} können${who.length > game.spots ? `, ${who.length - game.spots} davon auf Reserve` : ''}.` : html`<b>${who.length} von ${game.spots}.</b> ${plural(game.spots - who.length, 'Person fehlt', 'Leute fehlen')} noch.`}</p>
        ${who.length > 0 && html`<${Stack} people=${who.map((i) => g.people[i])} max=${8} size=${36}/>`}
        ${cant.length > 0 && html`<p class="best-c">Kann nicht: ${names(cant)}</p>`}
        ${g.isAdmin && html`<${Button} kind="mint" onClick=${() => setDlg({ t: 'book', pick })}>Diesen Termin buchen<//>`}
        ${top.length > 1 && html`<div class="alts"><p>Auch möglich</p>${top.filter((s) => s.day !== pick.day || s.start !== pick.start).slice(0, 2).map((s) => html`<button key=${s.day} type="button" onClick=${() => setOwn(s)}><span>${dMid(s.day)}, ${time(s.start)} Uhr</span><b>${s.who.length}</b></button>`)}</div>`}`
        : html`<p>Zam sucht</p><h2>Noch keine<br/>Zeiten da</h2><p class="best-n">Sobald die Ersten eintragen, wann sie können, steht hier der beste Termin.</p>`}
    </div></section>
    <section class="panel pad col-main"><h2>Alle zusammen</h2><p class="lead">Je dunkler, desto mehr Leute können. Tipp auf eine Stunde, um den Termin zu prüfen.</p>
      <${Heat} g=${g} game=${game} pick=${pick} onPick=${(day, start) => setOwn({ day, start })}/></section>
    <section class="col-side panel answers"><div class="side-head"><h2>${answered.length} von ${g.members.length} haben geantwortet</h2></div>
      ${miss.length > 0 ? html`<ul class="people">${miss.map((i) => html`<li key=${i}><${Avatar} p=${g.people[i]}/><span class="nm">${g.people[i].name}</span><span class="muted">fehlt</span></li>`)}</ul>
        ${g.isAdmin && html`<button type="button" class="add" disabled=${busy} onClick=${() => run(1, async () => { await act('remind', { game: game.id }); toast('Erinnerung verschickt'); })}>Per Mail erinnern</button>`}` : html`<p class="side-p">Alle sind durch.</p>`}
      </section></div>`;
}

function BookForm({ g, game, pick, onSave }) {
  const min = (a, b) => (a < b ? a : b);
  const initial = () => {
    const kick = `${pick.day}T${pick.start}`, day = `${addDays(pick.day, -1)}T18:00`;
    const soon = day > addMinutes(g.now, 60) ? day : min(addMinutes(kick, -60), kick);
    return { day: pick.day, start: pick.start, minutes: game.minutes, place: game.place, cost: '', margin: DEFAULT_MARGIN, spots: Math.min(game.spots, Math.max(2, available(game, pick.day, pick.start).length)), price: null, payBy: soon > g.now ? soon : kick, cancelUntil: soon > g.now ? soon : kick };
  };
  const [f, setF] = useState(initial), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const cost = parseEuro(f.cost) || 0, auto = pricePerPerson(cost, f.margin, f.spots), price = f.price === null ? auto : parseEuro(f.price) || 0;
  const rest = price * f.spots - cost, can = TIME_OK.test(f.start) && f.day ? available(game, f.day, f.start, f.minutes).length : 0;
  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (!f.cost.trim()) return setError('Was kostet der Platz? Trag 0 ein, wenn er nichts kostet.');
    setBusy(true);
    try { await onSave({ ...f, cost, price, payBy: f.payBy, cancelUntil: f.cancelUntil }); } catch (x) { setError(x.message); setBusy(false); }
  };
  return html`<form novalidate onSubmit=${submit}>
    <p class="lead">Buch den Platz zuerst bei der Halle. Trag dann hier ein, was ausgemacht ist.</p>
    <div class="row3"><${Field} label="Tag"><input type="date" value=${f.day} min=${g.now.slice(0, 10)} onInput=${(e) => set({ day: e.target.value })}/><//>
      <${Field} label="Anpfiff"><input type="time" value=${f.start} onInput=${(e) => set({ start: e.target.value })}/><//>
      <${Field} label="Dauer"><select value=${f.minutes} onChange=${(e) => set({ minutes: +e.target.value })}>${[...new Set([60, 90, 120, game.minutes])].sort((a, b) => a - b).map((m) => html`<option key=${m} value=${m}>${hours(m)}</option>`)}</select><//></div>
    <p class=${`avail-n${can < f.spots ? ' few' : ''}`}>${can >= f.spots ? `Zu dieser Zeit können ${can} Leute.` : `Zu dieser Zeit ${can === 1 ? 'kann 1 Person' : `können ${can} Leute`}, du planst mit ${f.spots}.`}</p>
    <${Field} label="Ort"><input name="place" autocomplete="off" maxlength="80" placeholder="Soccerhalle Fröttmaning, Platz 2" value=${f.place} onInput=${(e) => set({ place: e.target.value })}/><//>
    <div class="price"><div class="row3">
      <${Field} label="Platz kostet"><span class="unit"><input inputmode="decimal" autocomplete="off" placeholder="80,00" value=${f.cost} onInput=${(e) => set({ cost: e.target.value, price: null })}/><i>€</i></span><//>
      <${Field} label="Deine Marge"><span class="unit"><input type="number" inputmode="numeric" min="0" max="100" value=${f.margin} onInput=${(e) => set({ margin: Math.min(100, Math.max(0, Math.round(+e.target.value || 0))), price: null })}/><i>%</i></span><//>
      <div class="field"><span class="lb">Leute</span><${Stepper} label="Leute" value=${f.spots} min=${2} max=${30} onChange=${(spots) => set({ spots, price: null })}/></div></div>
      <div class="sum"><label><span>Pro Person</span><span class="unit big"><input aria-label="Preis pro Person" inputmode="decimal" autocomplete="off" value=${f.price === null ? centsInput(auto) : f.price} onInput=${(e) => set({ price: e.target.value })} onBlur=${() => f.price !== null && set({ price: centsInput(price) })}/><i>€</i></span></label>
        <p>${cost || price ? html`${f.spots} mal ${euro(price)} sind ${euro(price * f.spots)}.<br/><b class=${rest < 0 ? 'neg' : ''}>${rest < 0 ? `Dir fehlen ${euro(-rest)}.` : `Dir bleiben ${euro(rest)}.`}</b>` : 'Trag ein, was der Platz kostet.'}</p></div>
      <p class="hint">Kosten und Marge siehst nur du. Die anderen sehen den Preis pro Person.</p></div>
    <div class="row2"><${Field} label="Zahlen bis"><input type="datetime-local" value=${f.payBy} onInput=${(e) => set({ payBy: e.target.value })}/><//>
      <${Field} label="Kostenlos absagen bis"><input type="datetime-local" value=${f.cancelUntil} onInput=${(e) => set({ cancelUntil: e.target.value })}/><//></div>
    ${price > 0 && !g.paypal && html`<p class="err">Dir fehlt noch ein PayPal-Link. Trag ihn zuerst in der Gruppe ein.</p>`}
    ${error && html`<p class="err" role="alert">${error}</p>`}
    <footer><${Button} type="submit" busy=${busy}>Spiel fest eintragen<//></footer></form>`;
}
const TIME_OK = /^\d\d:\d\d$/;

/* ---------- Spiel: gebucht ---------- */
function ics(g, game) {
  if (DEMO) return toast('In der App lädst du hier den Kalendereintrag');
  const b = game.booking, s = `${b.day}T${b.start}`, z = (x) => `${x.replace(/[-:]/g, '')}00`, t = (x) => x.replace(/([\\,;])/g, '\\$1');
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Zam//DE', 'BEGIN:VEVENT', `UID:${game.id}@zamspielen.de`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART:${z(s)}`, `DTEND:${z(addMinutes(s, b.minutes))}`, `SUMMARY:${t(`${SPORTS[game.sport].name}, ${g.name}`)}`, `LOCATION:${t(b.place)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar' })); a.download = 'zam.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Ticket({ g, game, me, act, setDlg }) {
  const b = game.booking, p = game.players.find((x) => x.id === me.id), admin = first(g.people[g.adminId].name);
  const [busy, run] = useBusy();
  const started = `${b.day}T${b.start}` <= g.now, free = b.spots - game.players.filter((x) => x.state === 'in').length;
  const go2 = (k, a, args, msg) => run(k, async () => { await act(a, { game: game.id, ...args }); msg && toast(msg); });
  const owes = p && b.price > 0 && p.pay !== 'paid' && (p.state === 'in' || p.late) && !g.isAdmin;
  const cancel = p && p.state !== 'out' && !started && html`<button type="button" class="text quiet" onClick=${() => setDlg({ t: 'cancel' })}>${p.state === 'wait' ? 'Von der Warteliste streichen' : 'Absagen'}</button>`;

  if (!p || (p.state === 'out' && !p.late)) return html`<section class="ticket"><h2>${started ? 'Ohne dich' : p ? 'Du hast abgesagt' : 'Du bist nicht dabei'}</h2>
    ${p?.refund && html`<p>${p.refund === 'due' ? `${admin} schickt dir ${euro(b.price)} zurück.` : `${euro(b.price)} sind an dich zurückgegangen.`}</p>`}
    ${!started && html`<p>${free > 0 ? `Passt es doch? ${free === 1 ? 'Ein Platz ist' : `${free} Plätze sind`} noch frei.` : 'Alle Plätze sind vergeben. Auf der Warteliste rückst du nach, wenn jemand absagt.'}</p>
    <${Button} busy=${busy} onClick=${() => go2(1, 'join', {}, free > 0 ? 'Du bist dabei' : 'Du stehst auf der Warteliste')}>${free > 0 ? 'Doch mitspielen' : 'Auf die Warteliste'}<//>`}</section>`;
  if (p.state === 'wait') return html`<section class="ticket"><h2>Warteliste</h2><p>Sobald jemand absagt, rückst du nach und bekommst eine Mail. Zahlen musst du noch nichts.</p>${cancel}</section>`;

  return html`<section class=${`ticket${owes && p.pay === 'open' ? ' due' : ''}`}>
    ${owes ? p.pay === 'open' ? html`
        <p class="t-label">${p.late ? 'Zu spät abgesagt, noch offen' : 'Dein Anteil'}</p><p class="amount">${euro(b.price)}</p>
        <p>${p.late ? 'Springt jemand für dich ein, musst du nichts zahlen.' : html`Bitte bis <b>${at(b.payBy)}</b> an ${admin}.`}</p>
        <a class="btn main" target="_blank" rel="noopener noreferrer" href=${paypalUrl(g.paypal, b.price)} onClick=${(e) => { if (DEMO) { e.preventDefault(); toast(`Hier öffnet sich PayPal mit ${euro(b.price)}`); } }}>Mit PayPal zahlen</a>
        <${Button} kind="ghost" busy=${busy} onClick=${() => go2(1, 'claim', {}, `${admin} prüft deine Zahlung`)}>Ich hab gezahlt<//>`
      : html`<h2>Zahlung gemeldet</h2><p>${admin} schaut nach, ob ${euro(b.price)} angekommen sind.</p><button type="button" class="text" disabled=${busy} onClick=${() => go2(1, 'claim', { undo: true })}>Doch noch nicht gezahlt</button>`
      : html`<h2>${p.late ? 'Zu spät abgesagt' : started ? 'Du warst dabei' : 'Du bist dabei'}</h2><p>${p.late ? 'Springt jemand für dich ein, bekommst du dein Geld zurück.' : g.isAdmin ? 'Als Admin zahlst du nichts über PayPal.' : b.price ? `${euro(b.price)} sind bei ${admin} angekommen.` : 'Kostet nichts.'}</p>`}
    ${p.state === 'in' && !started && html`<div class="t-foot"><button type="button" class="text" onClick=${() => ics(g, game)}>In den Kalender</button>${cancel}</div>`}</section>`;
}

const PAY = { open: 'offen', claimed: 'gemeldet', paid: 'bezahlt' };
function Till({ g, game, act, setDlg }) {
  const t = till(g, game), b = game.booking, [busy, run] = useBusy(), ph = phase(game, g.now), [edit, setEdit] = useState(false);
  const rows = game.players.filter((p) => p.id !== g.adminId && (p.state === 'in' || p.late || p.refund));
  const rank2 = (p) => (p.refund === 'due' ? 0 : p.pay === 'claimed' ? 1 : p.pay === 'open' ? 2 : 3);
  rows.sort((a, c) => rank2(a) - rank2(c));
  const open = missing(g, game, g.now).length;
  const doit = (p, a, args) => run(p.id, () => act(a, { game: game.id, uid: p.id, ...args }));
  return html`<section class="panel till"><div class="side-head"><h2>Kasse</h2>${b.price > 0 && ph !== 'off' && html`<p><b>${euro(t.received)}</b> von ${euro(t.expected)}</p>`}</div>
    ${ph !== 'off' && b.price > 0 && html`<div class="bar" aria-hidden="true"><i style=${`width:${t.expected ? (t.received / t.expected) * 100 : 0}%`}></i></div>`}
    <ul class="people">${rows.map((p) => { const w = g.people[p.id]; return html`<li key=${p.id}><${Avatar} p=${w}/><span class="nm">${w.name}
        <small>${p.refund === 'due' ? `${euro(b.price)} zurückzahlen${p.pay === 'claimed' ? ', Eingang war nicht bestätigt' : ''}` : p.refund === 'done' ? 'zurückgezahlt' : p.late ? `spät abgesagt, ${PAY[p.pay]}` : b.price ? PAY[p.pay] : 'dabei'}</small></span>
      ${edit ? p.state === 'in' && html`<button type="button" class="text" aria-label=${`${w.name} austragen`} onClick=${() => { setEdit(false); setDlg({ t: 'drop', p: w }); }}>Austragen</button>`
        : p.refund === 'due' ? html`<${Button} kind="sm sun" busy=${busy === p.id} onClick=${() => doit(p, 'refunded')}>Erledigt<//>`
        : p.refund === 'done' ? html`<button type="button" class="tick on" aria-label=${`Rückzahlung an ${w.name} wieder öffnen`} onClick=${() => doit(p, 'refunded', { undo: true })}><${Icon} n="check"/></button>`
        : b.price > 0 && ph !== 'off' && (p.pay === 'claimed' ? html`<${Button} kind="sm sun" busy=${busy === p.id} onClick=${() => doit(p, 'paid')}>Ist da<//>`
        : html`<button type="button" class=${`tick${p.pay === 'paid' ? ' on' : ''}`} aria-pressed=${p.pay === 'paid'} aria-label=${`${w.name} hat bezahlt`} title=${p.pay === 'paid' ? 'Bezahlt' : 'Als bezahlt markieren'} disabled=${busy === p.id} onClick=${() => doit(p, 'paid', { undo: p.pay === 'paid' })}><${Icon} n="check"/></button>`)}</li>`; })}
      ${!rows.length && html`<li class="muted">Noch niemand außer dir.</li>`}</ul>
    ${open > 0 && html`<button type="button" class="add" disabled=${busy} onClick=${() => run('r', async () => { await act('remind', { game: game.id }); toast('Erinnerung verschickt'); })}>${plural(open, 'Person', 'Leute')} ans Zahlen erinnern</button>`}
    ${ph !== 'off' && html`<dl class="calc"><div><dt>Platz</dt><dd>${euro(t.cost)}</dd></div>${t.own > 0 && html`<div><dt>Dein eigener Anteil</dt><dd>${euro(t.own)}</dd></div>`}<div class="tot"><dt>${t.margin < 0 ? 'Es fehlen' : 'Marge, wenn alle zahlen'}</dt><dd class=${t.margin < 0 ? 'neg' : ''}>${euro(Math.abs(t.margin))}</dd></div></dl>`}
    ${ph === 'booked' && rows.some((p) => p.state === 'in') && html`<button type="button" class="add thin" onClick=${() => setEdit(!edit)}>${edit ? 'Fertig' : 'Jemanden austragen'}</button>`}</section>`;
}

function BookedGame({ g, game, me, act, setDlg }) {
  const b = game.booking, inn = game.players.filter((p) => p.state === 'in'), wait = game.players.filter((p) => p.state === 'wait');
  const mark = g.isAdmin && b.price ? (id) => { const p = game.players.find((x) => x.id === id); return p.pay === 'paid' ? 'paid' : p.pay === 'claimed' ? 'claimed' : 'open'; } : null;
  const off = game.status === 'off';
  return html`<div class=${`cols booked${g.isAdmin ? ' by-admin' : ''}`}>
    <div class="col-main"><${Pitch} g=${g} sport=${game.sport} spots=${b.spots} ids=${inn.map((p) => p.id)} mark=${mark} me=${me.id}/>
      <p class="cap">${inn.length} von ${b.spots} Plätzen besetzt. Die Teams macht ihr vor Ort aus.${mark && html`<span class="legend"><i class="mk paid"></i>bezahlt<i class="mk claimed"></i>gemeldet<i class="mk open"></i>offen</span>`}</p>
      ${wait.length > 0 && html`<div class="waiting"><h2>Warteliste</h2><${Stack} people=${wait.map((p) => g.people[p.id])} max=${10} size=${36}/><p>${list(wait.map((p) => (p.id === me.id ? 'Du' : first(g.people[p.id].name))))}</p></div>`}</div>
    <div class="col-side">${!off && html`<${Ticket} ...${{ g, game, me, act, setDlg }}/>`}${g.isAdmin && html`<${Till} ...${{ g, game, act, setDlg }}/>`}
      ${off && !g.isAdmin && html`<section class="ticket"><h2>Fällt aus</h2><p>${game.players.find((p) => p.id === me.id)?.refund ? `Du bekommst ${euro(b.price)} per PayPal zurück.` : 'Du musst nichts zahlen.'}</p></section>`}</div></div>`;
}

function GamePage({ g, game, me, act }) {
  const [dlg, setDlg] = useState(null), close = () => setDlg(null), b = game.booking, ph = phase(game, g.now), s = SPORTS[game.sport].name;
  const late = b && g.now > b.cancelUntil, mine = game.players.find((p) => p.id === me.id);
  const id = { game: game.id };
  const someonePaid = game.players.some((p) => p.id !== g.adminId && p.pay !== 'open');
  return html`<${Shell} me=${me} back=${{ to: `/app/g/${g.code}`, label: g.name }}>
    <div class="head game-head"><div><h1 class="page big">${b ? html`${dMid(b.day)}, ${time(b.start)} Uhr` : s}</h1>
      <p class="sub">${b ? `${s}, ${hours(b.minutes)}. ${b.place}` : `${hours(game.minutes)} mit ${game.spots} Leuten${game.place ? `. ${game.place}` : ''}`}</p></div>
      ${ph === 'off' && html`<span class="stamp">Abgesagt</span>`}${ph === 'played' && html`<span class="stamp done">Gespielt</span>`}</div>
    ${b ? html`<${BookedGame} ...${{ g, game, me, act, setDlg }}/>` : ph === 'open' ? html`<${OpenGame} ...${{ g, game, me, act, setDlg }}/>`
      : html`<div class="empty"><h2>${ph === 'off' ? 'Dieses Spiel wurde abgesagt.' : 'Für dieses Spiel hat sich kein Termin gefunden.'}</h2></div>`}
    ${g.isAdmin && ['open', 'booked'].includes(ph) && html`<p class="danger-row">${ph === 'booked' && !someonePaid && html`<button type="button" class="text quiet" onClick=${() => setDlg({ t: 'unbook' })}>Buchung zurücknehmen</button>`}<button type="button" class="text quiet" onClick=${() => setDlg({ t: 'off' })}>Spiel absagen</button></p>`}
    ${dlg?.t === 'book' && html`<${Dialog} wide title="Spiel buchen" onClose=${close}><${BookForm} g=${g} game=${game} pick=${dlg.pick} onSave=${async (v) => { await act('book', { ...id, ...v }); close(); scrollTo(0, 0); toast('Das Spiel steht. Alle bekommen eine Mail'); }}/><//>`}
    ${dlg?.t === 'cancel' && html`<${Confirm} title=${mine?.state === 'wait' ? 'Von der Warteliste streichen?' : 'Wirklich absagen?'} yes=${mine?.state === 'wait' ? 'Streichen' : 'Absagen'} text=${mine?.state === 'wait' ? 'Du rückst dann nicht mehr nach.' : g.isAdmin ? 'Dein Platz wird frei. Das Spiel läuft weiter.' : !b.price ? 'Dein Platz wird frei.' : late ? `Die Frist ist seit ${at(b.cancelUntil)} vorbei. ${euro(b.price)} musst du nur dann nicht zahlen, wenn jemand für dich einspringt.` : mine?.pay === 'open' ? 'Dein Platz wird frei. Du musst nichts zahlen.' : `Dein Platz wird frei und du bekommst ${euro(b.price)} zurück.`} onYes=${async () => { await act('cancel', id); toast('Du hast abgesagt'); }} onClose=${close}/>`}
    ${dlg?.t === 'drop' && html`<${Confirm} title=${`${first(dlg.p.name)} austragen?`} text="Der Platz wird frei. Wer auf der Warteliste steht, rückt nach. Schon gezahltes Geld schickst du zurück." yes="Austragen" onYes=${() => act('drop', { ...id, uid: dlg.p.id })} onClose=${close}/>`}
    ${dlg?.t === 'unbook' && html`<${Confirm} title="Buchung zurücknehmen?" text="Das Spiel geht zurück in die Terminsuche. Alle eingetragenen Zeiten bleiben erhalten." yes="Zurücknehmen" onYes=${() => act('unbook', id)} onClose=${close}/>`}
    ${dlg?.t === 'off' && html`<${Confirm} title="Spiel absagen?" text=${someonePaid ? 'Alle bekommen eine Mail. In der Kasse siehst du, wem du Geld zurückschicken musst. Denk daran, auch bei der Halle abzusagen.' : 'Alle bekommen eine Mail. Das lässt sich nicht rückgängig machen.'} yes="Spiel absagen" onYes=${() => act('callOff', id)} onClose=${close}/>`}
  <//>`;
}

/* ---------- Laden und Routen ---------- */
function GroupRoute({ code, gameId, me }) {
  const [g, setG] = useState(null), [fail, setFail] = useState('');
  const edits = useRef(0);
  const load = async () => {
    const n = edits.current;
    try { const d = await api('group', { code }); if (n === edits.current) { setG(d.group); setFail(''); } } catch (e) { if (!g || e.status === 404) setFail(e.message); }
  };
  useEffect(() => {
    opened = true; setG(null); load();
    const tick = () => document.visibilityState === 'visible' && load();
    const t = setInterval(tick, DEMO ? 1e9 : 20000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, [code, me.id]);
  const act = async (action, args = {}) => {
    edits.current++;
    const n = edits.current;
    const d = await api('act', { code, action, args });
    if (d.group && n === edits.current) setG(d.group);
    if (d.mailFailed) toast('Gespeichert, aber die Mails gingen nicht raus.', true);
    return d;
  };
  useEffect(() => { document.title = g ? `${g.name} · Zam` : 'Zam'; }, [g?.name]);
  if (fail) return html`<${Shell} me=${me}><${Problem} text=${fail} retry=${load}/><//>`;
  if (!g) return html`<${Shell} me=${me}><${Loading}/><//>`;
  if (!gameId) return html`<${GroupPage} g=${g} me=${me} act=${act}/>`;
  const game = g.games.find((x) => x.id === gameId);
  return game ? html`<${GamePage} key=${gameId} g=${g} game=${game} me=${me} act=${act}/>` : html`<${Shell} me=${me} back=${{ to: `/app/g/${code}`, label: g.name }}><${Problem} text="Dieses Spiel gibt es nicht mehr."/><//>`;
}

function InviteRoute({ code, me, setMe }) {
  const [inv, setInv] = useState(null), [fail, setFail] = useState(''), [busy, run] = useBusy();
  useEffect(() => { api('invite', { code }).then(setInv).catch((e) => setFail(e.message)); }, [code]);
  if (fail) return html`<${Shell} me=${me}><${Problem} text=${fail}/><//>`;
  if (!inv) return html`<${Shell}><${Loading}/><//>`;
  if (!me) return html`<${Login} invite=${inv} onDone=${setMe}/>`;
  if (!me.name) return html`<${Welcome} me=${me} setMe=${setMe} invite=${inv}/>`;
  return html`<${Entry} invite=${inv}><h1>${inv.name}</h1><p class="lead">${inv.admin} hat dich eingeladen. ${plural(inv.count, 'Person ist', 'Leute sind')} schon dabei.</p>
    <${Button} busy=${busy} onClick=${() => run(1, async () => { await api('join', { code }); go(`/app/g/${code}`, true); })}>Gruppe beitreten<//>
    <p class="account">Angemeldet als ${me.name}.</p><//>`;
}
const Welcome = ({ me, setMe, invite }) => html`<${Entry} invite=${invite} plain><h1>Wie heißt du?</h1><p class="lead">So sehen dich die anderen in der Gruppe.</p><${ProfileForm} me=${me} cta="Weiter" onDone=${setMe}/><//>`;

function App() {
  const [, bump] = useState(0), [me, setMe] = useState(undefined), [fail, setFail] = useState('');
  const load = () => { setFail(''); api('me').then((d) => setMe(d.me)).catch((e) => setFail(e.message)); };
  useEffect(() => { const f = () => bump((n) => n + 1); listeners.add(f); load(); return () => listeners.delete(f); }, []);
  const p = path().split('/').filter(Boolean);
  let page;
  if (fail) page = html`<${Shell}><${Problem} text=${fail} retry=${load}/><//>`;
  else if (me === undefined) page = html`<${Shell}><${Loading}/><//>`;
  else if (p[0] === 'g' && p[1]) page = html`<${InviteRoute} key=${p[1]} code=${p[1]} me=${me} setMe=${setMe}/>`;
  else if (!me) page = html`<${Login} onDone=${setMe}/>`;
  else if (!me.name) page = html`<${Welcome} me=${me} setMe=${setMe}/>`;
  else if (p[1] === 'g' && p[2]) page = html`<${GroupRoute} key=${p[2]} code=${p[2]} gameId=${p[3]} me=${me}/>`;
  else if (p[1] === 'profil') page = html`<${Profile} me=${me} setMe=${setMe}/>`;
  else page = html`<${Home} key=${me.id} me=${me}/>`;
  return html`${DEMO && demo && html`<div class="demo"><span><b>Demo.</b> Ansicht als</span>${demo.ROLES.map(([id, label]) => html`<button key=${id} type="button" aria-pressed=${me?.id === id} onClick=${() => { demo.become(id); load(); }}>${label}</button>`)}</div>`}
    ${page}<${Toasts}/>`;
}
render(html`<${App}/>`, document.getElementById('app'));
