import { html, render, useEffect, useMemo, useRef, useState } from './vendor/preact-htm.js';
import {
  addDays, addMinutes, available, cell, DURATIONS, host, invitation, missing, paypalUrl, phase, repriced, suggestPrice, EXTRA,
  SPORTS, suggest, till, VENUES, deadlines, whatsappUrl,
} from './domain.js';
import { BALLS } from './balls.js';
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
  pin: 'M12 21s-6.5-5.8-6.5-11a6.5 6.5 0 0 1 13 0c0 5.2-6.5 11-6.5 11zM12 12.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z',
  down: 'M5 9l7 7 7-7', check: 'M4.5 12.5l5 5 10-11', close: 'M6 6l12 12M18 6L6 18', back: 'M14.5 5l-7 7 7 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  link: 'M10 14a4 4 0 0 0 5.7 0l3.5-3.5a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0l-3.5 3.5a4 4 0 0 0 5.7 5.7l1.5-1.5',
  camera: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z',
  people: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 19.5c.4-3.6 3-5.5 6.5-5.5s6.1 1.9 6.5 5.5M16 5a3.3 3.3 0 0 1 0 6.2M18 14.5c2 .7 3.2 2.4 3.5 5',
  dots: 'M12 5.5v.01M12 12v.01M12 18.5v.01', next: 'M9.5 5l7 7-7 7', cal: 'M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4',
  file: 'M6.5 3.5h7l4 4v13h-11zM13.5 3.5v4h4M9.5 12.5h5M9.5 16h5',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4',
};
const Icon = ({ n }) => html`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d=${ICONS[n]}/></svg>`;

const WhatsApp = () => html`<svg class="i wa" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>`;

/** Das PayPal-Logo mit Schriftzug. Pfade aus npm payment-icons 1.2.1 (MPL-2.0). */
const PayPalWord = () => html`<svg class="pp-word" viewBox="54 149 642 173" aria-hidden="true"><path fill="#003087" d="M163.273 158.458c-8.024-5.516-18.495-8.281-31.412-8.281H81.85c-3.96 0-6.147 1.98-6.563 5.936L54.973 283.638c-.212 1.253.102 2.398.937 3.44.83 1.043 1.874 1.562 3.125 1.562h23.754c4.166 0 6.456-1.976 6.876-5.938l5.626-34.38c.205-1.666.938-3.02 2.188-4.064 1.25-1.04 2.813-1.722 4.688-2.035 1.876-.309 3.644-.465 5.314-.465 1.665 0 3.644.105 5.94.313 2.29.208 3.75.31 4.375.31 17.919 0 31.983-5.05 42.195-15.159 10.207-10.104 15.316-24.117 15.316-42.04 0-12.292-4.014-21.2-12.034-26.724zm-25.785 38.29c-1.045 7.295-3.751 12.085-8.127 14.378-4.376 2.295-10.627 3.436-18.752 3.436l-10.315.313 5.314-33.444c.415-2.29 1.769-3.436 4.063-3.436h5.94c8.33 0 14.377 1.2 18.128 3.593 3.749 2.398 5 7.454 3.749 15.16zM411.6 200.497c0-1.04-.42-2.03-1.248-2.967-.836-.937-1.775-1.408-2.813-1.408H383.47c-2.297 0-4.17 1.047-5.626 3.125l-33.13 48.761-13.752-46.884c-1.046-3.332-3.337-5.002-6.877-5.002h-23.444c-1.045 0-1.983.47-2.811 1.408-.836.936-1.25 1.929-1.25 2.967 0 .42 2.032 6.565 6.094 18.442 4.062 11.878 8.438 24.694 13.127 38.448 4.69 13.75 7.135 21.047 7.345 21.876-17.087 23.34-25.63 35.842-25.63 37.506 0 2.711 1.354 4.064 4.064 4.064h24.067c2.292 0 4.166-1.04 5.626-3.124l79.703-115.024c.414-.415.623-1.14.623-2.188zM280.64 196.122h-23.755c-2.921 0-4.689 3.438-5.314 10.315-5.626-8.33-15.525-12.504-29.694-12.504-15.003 0-27.767 5.627-38.289 16.88-10.524 11.252-15.783 24.486-15.783 39.695 0 12.297 3.595 22.09 10.784 29.38 7.19 7.297 16.824 10.94 28.911 10.94 5.832 0 11.878-1.253 18.128-3.751 6.25-2.5 11.252-5.833 15.003-10.002-.836 2.5-1.25 4.689-1.25 6.562 0 3.338 1.353 5 4.062 5h21.567c3.956 0 6.25-1.975 6.876-5.937l12.815-81.577c.205-1.25-.107-2.395-.938-3.438-.834-1.04-1.874-1.563-3.124-1.563zm-40.79 61.73c-5.314 5.11-11.829 7.657-19.534 7.657-6.046 0-10.89-1.664-14.535-5-3.648-3.328-5.47-7.913-5.47-13.752 0-7.705 2.603-14.22 7.815-19.535 5.206-5.313 11.666-7.97 19.378-7.97 5.832 0 10.676 1.72 14.535 5.157 3.852 3.438 5.782 8.18 5.782 14.223 0 7.71-2.657 14.12-7.97 19.22z"/><path fill="#009CDE" d="M691.026 150.177H667.9c-2.298 0-3.65 1.146-4.063 3.438l-20.318 130.023-.313.625c0 1.047.418 2.032 1.253 2.97.829.936 1.875 1.406 3.124 1.406h20.63c3.954 0 6.142-1.976 6.565-5.938l20.315-127.838v-.31c0-2.917-1.36-4.376-4.066-4.376zM635.705 196.122h-23.756c-2.919 0-4.685 3.438-5.31 10.315-5.424-8.33-15.316-12.504-29.696-12.504-15.003 0-27.768 5.627-38.287 16.88-10.525 11.252-15.784 24.486-15.784 39.695 0 12.297 3.593 22.09 10.781 29.38 7.19 7.297 16.826 10.94 28.915 10.94 6.04 0 12.188-1.253 18.439-3.751 6.251-2.5 11.144-5.833 14.692-10.002 0 .21-.212 1.145-.626 2.812-.42 1.67-.626 2.922-.626 3.75 0 3.338 1.351 5 4.065 5h21.568c3.953 0 6.249-1.975 6.873-5.937l12.816-81.577c.205-1.25-.107-2.395-.939-3.438-.835-1.04-1.875-1.563-3.125-1.563zm-40.788 61.574c-5.314 5.21-11.72 7.813-19.222 7.813-6.046 0-10.938-1.664-14.69-5-3.752-3.328-5.628-7.913-5.628-13.752 0-7.705 2.604-14.22 7.815-19.535 5.204-5.313 11.669-7.97 19.38-7.97 5.828 0 10.674 1.72 14.532 5.157 3.852 3.438 5.784 8.18 5.784 14.223 0 7.5-2.659 13.858-7.971 19.064zM518.338 158.458c-8.023-5.516-18.492-8.281-31.411-8.281H437.23c-4.17 0-6.463 1.98-6.877 5.936l-20.315 127.524c-.211 1.253.101 2.398.937 3.44.827 1.043 1.874 1.562 3.125 1.562h25.628c2.5 0 4.167-1.353 5.002-4.063l5.627-36.254c.206-1.667.936-3.021 2.187-4.065 1.251-1.04 2.812-1.722 4.69-2.034 1.874-.31 3.642-.466 5.313-.466 1.665 0 3.644.105 5.937.313 2.292.208 3.754.31 4.375.31 17.922 0 31.985-5.05 42.196-15.158 10.21-10.105 15.316-24.118 15.316-42.04 0-12.292-4.013-21.2-12.033-26.724zm-32.037 51.417c-4.585 3.125-11.461 4.687-20.628 4.687l-10.003.313 5.315-33.444c.413-2.29 1.766-3.436 4.062-3.436h5.624c4.583 0 8.23.208 10.943.624 2.705.42 5.313 1.718 7.813 3.906 2.502 2.189 3.75 5.367 3.75 9.535 0 8.75-2.294 14.688-6.876 17.815z"/></svg>`;
const PayPal = () => html`<svg class="i wa" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.607 4.653H8.941L6.645 19.251H1.82L4.862 0h7.995c3.754 0 6.375 2.294 6.473 5.513-.648-.478-2.105-.86-3.722-.86m6.57 5.546c0 3.41-3.01 6.853-6.958 6.853h-2.493L11.595 24H6.74l1.845-11.538h3.592c4.208 0 7.346-3.634 7.153-6.949a5.24 5.24 0 0 1 2.848 4.686M9.653 5.546h6.408c.907 0 1.942.222 2.363.541-.195 2.741-2.655 5.483-6.441 5.483H8.714Z"/></svg>`;

// Wer kein Foto hat, bekommt einen Ball. Sorte und Farbe hängen an der Person und bleiben immer gleich.
const TINTS = ['a', 'b', 'c', 'd', 'e'];
const hash = (id) => { const n = [...id].reduce((s, c) => Math.imul(s ^ c.charCodeAt(0), 16777619), 2166136261); return (n ^ (n >>> 15)) >>> 0; };
const Ball = ({ n }) => { const b = BALLS[n % BALLS.length]; return html`<svg viewBox="0 0 100 100" aria-hidden="true">${b.soft && html`<path class="soft" d=${b.soft}/>`}${b.fill && html`<path d=${b.fill}/>`}<path class="seam" d=${b.line}/></svg>`; };
const Avatar = ({ p, size = 40 }) => { const n = hash(p.id); return html`<span class=${`av av-${TINTS[n % 5]}`} style=${`--s:${size}px`} title=${p.name}>
  ${p.avatar ? html`<img src=${p.avatar} alt="" width=${size} height=${size}/>` : html`<${Ball} n=${Math.floor(n / 5)}/>`}</span>`; };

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
const Confirm = ({ title, text, yes, no = 'Zurück', onYes, onClose, kind = 'danger' }) => {
  const [busy, run] = useBusy();
  return html`<${Dialog} title=${title} onClose=${onClose}><p class="lead">${text}</p>
    <footer><${Button} kind="ghost" onClick=${onClose}>${no}<//><${Button} kind=${kind} busy=${busy} onClick=${() => run(1, async () => { await onYes(); onClose(); })}>${yes}<//></footer><//>`;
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

/** Drei-Punkte-Menü. items: [Text, Aktion, gefährlich?] */
function Menu({ label, items }) {
  const [open, setOpen] = useState(false), box = useRef(), btn = useRef();
  useEffect(() => {
    if (!open) return;
    const list = box.current.querySelector('[role=menu]');
    list.querySelector('button').focus({ preventScroll: true });
    list.scrollIntoView({ block: 'nearest' });
    const away = (e) => !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const key = (e) => {
    if (e.key === 'Escape') { setOpen(false); btn.current.focus(); }
    if (e.key === 'Tab') setOpen(false);
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || !open) return;
    e.preventDefault();
    const all = [...box.current.querySelectorAll('[role=menuitem]')];
    all.at((all.indexOf(document.activeElement) + step) % all.length).focus();
  };
  return html`<span class="menu" ref=${box} onKeyDown=${key}>
    <button ref=${btn} type="button" class="round sm" aria-label=${label} aria-haspopup="menu" aria-expanded=${open} onClick=${() => setOpen(!open)}><${Icon} n="dots"/></button>
    ${open && html`<div class="menu-list" role="menu" aria-label=${label}>${items.map(([text, fn, bad]) => html`<button key=${text} type="button" role="menuitem" class=${bad ? 'bad' : ''} onClick=${() => { setOpen(false); fn(); }}>${text}</button>`)}</div>`}</span>`;
}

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
    ${invite?.image ? html`<div class="entry-art photo"><img src=${invite.image} alt=""/></div>` : html`<div class="entry-art">
      <${Court} sport="fussball">${lineup('fussball', 10).map(([x, y], i) => html`<span key=${i} class=${`spot${i < 9 ? ' filled' : ' you'}`} style=${`left:${x}%;top:${y}%`}><i>${i === 9 ? 'du' : ''}</i></span>`)}<//>
      <p class="entry-line">${invite ? html`Ein Platz<br/>ist noch frei.` : html`Zehn Leute.<br/>Ein Termin.`}</p>
    </div>`}
  </div>`;
}

/** Merkt sich, wohin der Code ging. Lädt der Browser neu, während man im Postfach ist, gilt er weiter. */
const pending = {
  get() { try { const p = JSON.parse(localStorage.getItem('zam-code')); return p && Date.now() - p.at < 600_000 ? p.email : ''; } catch { return ''; } },
  set(email) { try { if (email) localStorage.setItem('zam-code', JSON.stringify({ email, at: Date.now() })); else localStorage.removeItem('zam-code'); } catch { /* privater Modus */ } },
};

function Login({ invite, onDone }) {
  const [step, setStep] = useState(() => (pending.get() ? 'code' : 'mail'));
  const [email, setEmail] = useState(pending.get);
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
  const start = () => attempt(async () => { await api('start', { email }); pending.set(email); setStep('code'); setCode(''); setWait(30); });
  const verify = (c) => attempt(async () => { const d = await api('verify', { email, code: c }); pending.set(''); onDone(d.me); });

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
      <button type="button" class="text" onClick=${() => { pending.set(''); setStep('mail'); setError(''); }}>Andere E-Mail</button></div><//>`;
}

/** Schneidet auf das Zielformat zu und verkleinert, bevor irgendetwas hochgeladen wird. */
async function shrink(file, w = 320, h = 320, maxLength = 200_000) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bmp) throw new Error('Dieses Bild lässt sich nicht öffnen. Nimm ein JPG oder PNG.');
  const s = Math.min(bmp.width / w, bmp.height / h), c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.imageSmoothingQuality = 'high';
  // Bei Hochformat etwas höher ansetzen, dort sind meistens die Gesichter.
  x.drawImage(bmp, (bmp.width - s * w) / 2, (bmp.height - s * h) * (w > h ? 0.38 : 0.5), s * w, s * h, 0, 0, w, h);
  let q = 0.85, url;
  do { url = c.toDataURL('image/jpeg', q); q -= 0.1; } while (url.length > maxLength && q > 0.3);
  return url;
}
/** Bestätigung zum Hochladen: PDF bleibt, wie es ist. Fotos werden ganz gezeigt, nur kleiner. */
async function readDoc(file) {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > 3_000_000) throw new Error('Das PDF ist zu groß. Höchstens 3 MB.');
    const url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('Diese Datei lässt sich nicht lesen.')); r.readAsDataURL(file); });
    return `data:application/pdf;base64,${url.split(',')[1] ?? ''}`;
  }
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bmp) throw new Error('Diese Datei geht nicht. Nimm ein PDF oder ein Foto.');
  const s = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  return shrink(file, Math.round(bmp.width * s), Math.round(bmp.height * s), 2_000_000);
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
function GroupForm({ group, holder = true, onSave, cta }) {
  const [name, setName] = useState(group?.name ?? '');
  const [paypal, setPaypal] = useState(group?.paypal ? `paypal.me/${group.paypal}` : '');
  const [whatsapp, setWhatsapp] = useState(group?.whatsapp ? whatsappUrl(group.whatsapp) : '');
  const [image, setImage] = useState(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef(), shown = image === undefined ? group?.image : image;
  return html`<form novalidate onSubmit=${async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await onSave({ name, paypal, whatsapp }, image); } catch (x) { setError(x.message); } finally { setBusy(false); } }}>
    <${Field} label="Name der Gruppe"><input name="group" maxlength="40" autocomplete="off" placeholder="Donnerstagskicker" value=${name} onInput=${(e) => setName(e.target.value)}/><//>
    <div class="field"><span class="lb">Gruppenbild</span>
      <button type="button" class="cover-btn" onClick=${() => file.current.click()} aria-label=${shown ? 'Anderes Gruppenbild wählen' : 'Gruppenbild wählen'}>${shown ? html`<img src=${shown} alt="Gruppenbild"/>` : html`<${Icon} n="camera"/><span>Bild wählen</span>`}</button>
      ${shown ? html`<span class="pic-act"><button type="button" class="text" onClick=${() => file.current.click()}>Ändern</button><button type="button" class="text" onClick=${() => setImage(null)}>Entfernen</button></span>`
        : html`<span class="hint">Freiwillig. Erscheint auch in WhatsApp, wenn du die Gruppe teilst.</span>`}
      <input ref=${file} type="file" name="cover" accept="image/*" hidden onChange=${async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) try { setImage(await shrink(f, 1200, 630, 390_000)); } catch (x) { toast(x.message, true); } }}/></div>
    <${Field} label="Link eurer WhatsApp-Gruppe" hint="In WhatsApp: Gruppe öffnen, auf den Namen tippen, dann „Einladen per Link“. Den Link sehen nur Mitglieder."><input name="whatsapp" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url" placeholder="chat.whatsapp.com/…" value=${whatsapp} onInput=${(e) => setWhatsapp(e.target.value)}/><//>
    ${holder && html`<${Field} label="Dein PayPal.me-Link" hint="Hierhin zahlen die anderen. Du kannst ihn auch später eintragen."><input name="paypal" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url" placeholder="paypal.me/deinname" value=${paypal} onInput=${(e) => setPaypal(e.target.value)}/><//>`}
    ${error && html`<p class="err" role="alert">${error}</p>`}
    <footer><${Button} type="submit" busy=${busy}>${cta}<//></footer></form>`;
}

let opened = false; // Mit nur einer Gruppe direkt dort landen, aber nur beim Start.
function Home({ me }) {
  const [groups, setGroups] = useState(null);
  const [fail, setFail] = useState('');
  const [creating, setCreating] = useState(false);
  const load = () => { setFail(''); api('home').then((d) => { if (!DEMO && !opened && d.groups.length === 1) go(`/app/g/${d.groups[0].code}`, true); else setGroups(d.groups); opened = true; }).catch((e) => setFail(e.message)); };
  useEffect(load, []);
  const create = async (v, image) => {
    const { code } = await api('createGroup', v);
    toast('Gruppe angelegt');
    if (image) await api('groupImage', { code, args: { image } }).catch((e) => toast(`Gruppe angelegt, aber ohne Bild. ${e.message}`, true));
    go(`/app/g/${code}`);
  };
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
      return html`<${Link} key=${g.code} to=${`/app/g/${g.code}`} class="group">${g.image && html`<img class="cover" src=${g.image} alt="" loading="lazy"/>`}<h2>${g.name}</h2>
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
  const owe = me && b.price && me.pay === 'open' && (me.state === 'in' || me.late);
  if (g.isAdmin && !owe) {
    const check = game.players.filter((p) => p.pay === 'claimed' && !p.refund).length, back = game.players.filter((p) => p.refund === 'due').length;
    if (back) return { hot: true, text: `${plural(back, 'Rückzahlung', 'Rückzahlungen')} offen` };
    if (check) return { hot: true, text: `${plural(check, 'Zahlung', 'Zahlungen')} prüfen` };
    const open = missing(g, game, g.now).length;
    return { text: open ? `${plural(open, 'Zahlung', 'Zahlungen')} offen` : b.price ? 'Alles bezahlt' : ph === 'played' ? 'Gespielt' : 'Steht' };
  }
  if (owe) return { hot: true, text: `${euro(b.price)} zahlen${me.late ? '' : ` bis ${dMid(b.payBy.slice(0, 10))}`}` };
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
/** Der Text zum Link, passend zu dem, was in der Gruppe gerade ansteht. *fett* und _kursiv_ versteht WhatsApp. */
const BALL = { fussball: '⚽', volleyball: '🏐', padel: '🎾', badminton: '🏸', squash: '🎾', basketball: '🏀' };
const bold = (v) => `*${String(v).replace(/[*_~`]/g, ' ').trim()}*`, italic = (v) => `_${String(v).replace(/[*_~`]/g, ' ').trim()}_`;
function shareText(g) {
  const live = g.games.filter((x) => ['open', 'booked'].includes(phase(x, g.now)));
  const set = live.find((x) => x.booking && x.players.filter((p) => p.state === 'in').length < x.booking.spots);
  if (set) {
    const b = set.booking, free = b.spots - set.players.filter((p) => p.state === 'in').length;
    return `Servus! 👋 Wir spielen ${bold(SPORTS[set.sport].name)} ${BALL[set.sport]}\n\n📅 ${bold(`${dLong(b.day)}, ${time(b.start)} Uhr`)}\n📍 ${b.place}\n\n${bold(free === 1 ? 'Ein Platz ist noch frei.' : `${free} Plätze sind noch frei.`)} Bist du dabei?`;
  }
  const poll = live.find((x) => !x.booking);
  if (poll) return `Servus! 👋 Wir suchen einen Termin für ${bold(SPORTS[poll.sport].name)} ${BALL[poll.sport]}\n\nTrag kurz ein, ${bold('wann du kannst')}. 📅 Wir nehmen den Tag, an dem die meisten Zeit haben.\n\n${italic('Dauert keine Minute.')}`;
  return `Servus! 👋 Komm in unsere Gruppe ${bold(g.name)} 🙌\n\nHier machen wir aus, wann wir das nächste Mal spielen. ${italic('Komm dazu, dann bist du beim nächsten Termin dabei.')}`;
}
/** Zeigt *fett* und _kursiv_ so, wie WhatsApp es darstellt. */
const waText = (t) => t.split(/(\*[^*\n]+\*|_[^_\n]+_)/).map((x) => (/^\*.+\*$/.test(x) ? html`<b>${x.slice(1, -1)}</b>` : /^_.+_$/.test(x) ? html`<i>${x.slice(1, -1)}</i>` : x));

function Invite({ g, onImage }) {
  const url = inviteUrl(g.code), short = url.replace(/^https?:\/\//, ''), text = shareText(g), card = invitation(g.name, g.people[g.adminId].name);
  return html`<div class="invite">
    <div class="bubble" aria-label="So sieht deine Nachricht aus"><img src=${g.image || globalThis.ZAM_SHARE || '/app/share.jpg'} alt=${g.image ? 'Gruppenbild' : ''}/>
      <div class="bubble-c"><b>${card.title}</b><span>${card.description}</span></div>
      <p>${waText(text)}</p><code translate="no">${short}</code></div>
    ${g.isAdmin && !g.image && html`<button type="button" class="text" onClick=${onImage}>Eigenes Gruppenbild verwenden</button>`}
    <a class="btn main" target="_blank" rel="noopener noreferrer" href=${`https://api.whatsapp.com/send?text=${encodeURIComponent(`${text}\n\n${url}`)}`}><${WhatsApp}/>In WhatsApp teilen</a>
    <${Button} kind="ghost" onClick=${() => copy(url)}><${Icon} n="link"/>Link kopieren<//></div>`;
}

function GroupPage({ g, me, act }) {
  const [dlg, setDlg] = useState(null), [tab, setTab] = useState('games');
  const holder = g.adminId === me.id, rank = (id) => (id === g.adminId ? 2 : g.admins.includes(id) ? 1 : 0);
  const people = g.members.map((m) => g.people[m.id]).sort((a, b) => rank(b.id) - rank(a.id));
  const by = (...f) => g.games.filter((x) => f.includes(phase(x, g.now)));
  const sortKey = (x) => (x.booking ? `${x.booking.day}T${x.booking.start}` : x.days[0]);
  const up = (a, b) => sortKey(a).localeCompare(sortKey(b));
  const sections = [['Steht fest', by('booked').sort(up)], ['Termin gesucht', by('open').sort(up)], ['Vorbei', by('played', 'off', 'expired').sort(up).reverse()]].filter(([, x]) => x.length);
  const live = by('booked', 'open').length, close = () => setDlg(null), settings = () => setDlg({ t: 'settings' });
  const save = async (v, image) => { await act('settings', v); if (image !== undefined) await act('image', { image }); close(); toast('Gespeichert'); };
  const tabBtn = (id, label, n) => html`<button type="button" role="tab" id=${`tab-${id}`} aria-controls=${`pane-${id}`} aria-selected=${tab === id} onClick=${() => setTab(id)}>${label}<span>${n}</span></button>`;
  return html`<${Shell} me=${me} back=${{ to: '/app', label: 'Alle Gruppen' }}>
    ${g.image && html`<img class="cover hero" src=${g.image} alt=""/>`}
    <div class="g-head"><div><h1 class="page">${g.name}</h1><p class="muted">${holder ? 'Du hast die Kasse' : g.isAdmin ? 'Du bist Admin' : g.admins.length ? `Admins sind ${list([g.adminId, ...g.admins].map((id) => first(g.people[id].name)))}` : `Admin ist ${g.people[g.adminId].name}`}</p></div>
      ${g.isAdmin && html`<button type="button" class="round" aria-label="Gruppe bearbeiten" title="Gruppe bearbeiten" onClick=${settings}><${Icon} n="gear"/></button>`}</div>
    <div class="g-acts">
      ${g.whatsapp ? html`<a class="btn ghost sm" target="_blank" rel="noopener noreferrer" href=${whatsappUrl(g.whatsapp)} onClick=${(e) => { if (DEMO) { e.preventDefault(); toast('Hier öffnet sich eure WhatsApp-Gruppe'); } }}><${WhatsApp}/>WhatsApp-Gruppe</a>`
        : g.isAdmin && html`<${Button} kind="ghost sm" onClick=${settings}><${WhatsApp}/>WhatsApp verknüpfen<//>`}
      <${Button} kind="ghost sm" onClick=${() => setDlg({ t: 'invite' })}><${Icon} n="plus"/>Einladen<//></div>
    <div class="tabs" role="tablist">${tabBtn('games', 'Spiele', live)}${tabBtn('people', 'Leute', people.length)}</div>
    <div class="cols group-cols" data-tab=${tab}>
      <div class="col-main" id="pane-games" role="tabpanel" aria-labelledby="tab-games">
        ${g.isAdmin && live > 0 && html`<${Button} class="new-game" onClick=${() => setDlg({ t: 'new' })}><${Icon} n="plus"/>Spiel ansetzen<//>`}
        ${!live && html`<section class="none"><${Court} sport="fussball"/><div><h2>Kein Spiel geplant</h2>
          <p>${g.isAdmin ? 'Setz eins an. Alle tragen ein, wann sie können, und Zam sucht den besten Termin.' : 'Sobald eins angesetzt wird, bekommst du eine Mail.'}</p>
          ${g.isAdmin && html`<${Button} kind="mint" onClick=${() => setDlg({ t: 'new' })}>Spiel ansetzen<//>`}</div></section>`}
        ${sections.map(([title, games]) => html`<section key=${title} class=${`games${title === 'Vorbei' ? ' past' : ''}`}><h2>${title}</h2><ul class="panel">${games.map((x) => html`<li key=${x.id}><${GameRow} g=${g} game=${x} me=${me}/></li>`)}</ul></section>`)}
      </div>
      <aside class="col-side" id="pane-people" role="tabpanel" aria-labelledby="tab-people">
        <section class="panel"><div class="side-head"><h2>${plural(people.length, 'Person', 'Leute')}</h2></div>
          <ul class="people">${people.map((p) => html`<li key=${p.id}><${Avatar} p=${p}/><span class="nm">${p.name}</span>
            ${rank(p.id) > 0 && html`<span class="tag">${p.id === g.adminId ? 'Kasse' : 'Admin'}</span>`}${g.isAdmin && p.id !== g.adminId && p.id !== me.id && html`<${Menu} label=${`Optionen für ${p.name}`} items=${[rank(p.id) ? ['Adminrechte entziehen', () => act('demote', { uid: p.id }).then(() => toast(`${first(p.name)} ist kein Admin mehr`), (e) => toast(e.message, true))] : ['Zum Admin ernennen', () => setDlg({ t: 'promote', p })], ...(holder ? [['Kasse übergeben', () => setDlg({ t: 'handover', p })]] : []), ['Rauswerfen', () => setDlg({ t: 'kick', p }), true]]}/>`}</li>`)}</ul>
          <button type="button" class="add" onClick=${() => setDlg({ t: 'invite' })}><${Icon} n="plus"/>Leute einladen</button></section>
        ${g.isAdmin && html`<p class="paypal">${g.paypal ? html`<button type="button" class="pp-info" aria-label="Wohin geht das Geld?" onClick=${() => setDlg({ t: 'money' })}><${PayPalWord}/><i aria-hidden="true">i</i></button>`
          : html`${holder ? 'Es fehlt noch dein PayPal-Link. ' : `Es fehlt noch der PayPal-Link von ${first(g.people[g.adminId].name)}.`}${holder && html`<button type="button" class="text" onClick=${settings}>Eintragen</button>`}`}</p>`}
        ${g.isAdmin && !holder && me.team && html`<p class="paypal"><button type="button" class="text" onClick=${() => setDlg({ t: 'takeover' })}>Kasse übernehmen</button></p>`}
        ${!holder && html`<p class="paypal"><button type="button" class="text" onClick=${() => setDlg({ t: 'leave' })}>Gruppe verlassen</button></p>`}
      </aside>
    </div>
    ${dlg?.t === 'invite' && html`<${Dialog} title="Leute einladen" onClose=${close}><${Invite} g=${g} onImage=${settings}/><//>`}
    ${dlg?.t === 'money' && html`<${Dialog} title="PayPal" onClose=${close}><p class="lead">Das Geld geht an ${holder ? 'dich' : first(g.people[g.adminId].name)}:<br/><b translate="no">paypal.me/${g.paypal}</b></p>
      ${holder && html`<footer><${Button} kind="ghost" onClick=${settings}>Link ändern<//></footer>`}<//>`}
    ${dlg?.t === 'settings' && html`<${Dialog} title="Gruppe bearbeiten" onClose=${close}><${GroupForm} group=${g} holder=${holder} cta="Speichern" onSave=${save}/><//>`}
    ${dlg?.t === 'new' && html`<${Dialog} wide title="Spiel ansetzen" onClose=${close}><${NewGame} g=${g} onSave=${async (v) => { const r = await act('createGame', v); toast('Angesetzt. Alle bekommen eine Mail'); go(`/app/g/${g.code}/${r.id}`); }}/><//>`}
    ${dlg?.t === 'kick' && html`<${Confirm} title=${`${first(dlg.p.name)} rauswerfen?`} text=${`Die Person verliert den Zugang und wird aus kommenden Spielen ausgetragen. Über den Einladungslink kommt sie nicht mehr rein.${g.whatsapp ? ' Aus der WhatsApp-Gruppe musst du sie dort selbst entfernen.' : ''}`} yes="Rauswerfen" onYes=${() => act('kick', { uid: dlg.p.id })} onClose=${close}/>`}
    ${dlg?.t === 'promote' && html`<${Confirm} kind="main" title=${`${first(dlg.p.name)} zum Admin ernennen?`} text=${`${first(dlg.p.name)} kann dann alles in der Gruppe: Spiele ansetzen, buchen und absagen, Zahlungen abhaken, Leute rauswerfen und weitere Admins ernennen. Du bleibst Admin. Das Geld läuft weiter über ${holder ? 'dich' : first(g.people[g.adminId].name)}.`} yes="Ernennen" onYes=${async () => { await act('promote', { uid: dlg.p.id }); toast(`${first(dlg.p.name)} ist jetzt Admin`); }} onClose=${close}/>`}
    ${dlg?.t === 'handover' && html`<${Confirm} kind="main" title=${`Kasse an ${first(dlg.p.name)} übergeben?`} text=${`Ab dann zahlen alle an ${first(dlg.p.name)}. Dein PayPal-Link wird entfernt, ${first(dlg.p.name)} trägt den eigenen ein. Du bleibst Admin, kannst dir die Kasse aber nicht selbst zurückholen.`} yes="Übergeben" onYes=${async () => { await act('handover', { uid: dlg.p.id }); toast(`${first(dlg.p.name)} hat jetzt die Kasse`); }} onClose=${close}/>`}
    ${dlg?.t === 'takeover' && html`<${Confirm} kind="main" title="Kasse übernehmen?" text=${`Ab dann zahlen alle an dich. Der PayPal-Link von ${first(g.people[g.adminId].name)} wird entfernt, du trägst danach deinen ein. ${first(g.people[g.adminId].name)} bleibt Admin und bekommt eine Mail.`} yes="Übernehmen" onYes=${async () => { await act('takeover'); toast('Du hast jetzt die Kasse. Trag deinen PayPal-Link ein'); }} onClose=${close}/>`}
    ${dlg?.t === 'leave' && html`<${Confirm} title="Gruppe verlassen?" text="Du wirst aus allen kommenden Spielen ausgetragen. Mit dem Einladungslink kannst du später wiederkommen." yes="Verlassen" onYes=${async () => { await act('leave'); go('/app'); }} onClose=${close}/>`}
  <//>`;
}

/** Eine Zeile je Spiel: Datum links, was ansteht rechts darunter. */
function GameRow({ g, game, me }) {
  const b = game.booking, t = todo(g, game, me.id), top = !b && game.status === 'open' && suggest(game, g.now, 1)[0];
  const place = b?.place || game.place, inn = game.players.filter((p) => p.state === 'in').length;
  const range = game.days.length > 1 ? `${dMid(game.days[0])} bis ${dMid(game.days.at(-1))}` : dMid(game.days[0]);
  return html`<${Link} to=${`/app/g/${g.code}/${game.id}`} class="g-row">
    ${b ? html`<span class="tile"><i>${dWeekday(b.day)}</i><b>${Number(b.day.slice(8))}</b><i>${dMonth(b.day).replace('.', '')}</i></span>` : html`<span class="tile open"><b>?</b></span>`}
    <span class="g-row-t"><b>${SPORTS[game.sport].name}${b ? `, ${time(b.start)} Uhr` : ''}</b>
      ${b ? html`<span>${place}</span><span>${inn} von ${b.spots} dabei</span>` : html`<span>${top ? `Vorne: ${dMid(top.day)}, ${time(top.start)} Uhr mit ${plural(top.who.length, 'Person', 'Leuten')}` : range}</span>`}
      <span class=${t.hot ? 'flag' : 'tag'}>${t.text}</span></span>
    <${Icon} n="next"/><//>`;
}

/** Aufstellung: jeder Platz ein Punkt auf dem Feld. */
function Pitch({ g, sport, spots, ids, mark, me }) {
  const pos = useMemo(() => lineup(sport, spots), [sport, spots]);
  return html`<div class=${`pitch${spots > 12 ? ' many' : ''}`} role="img" aria-label=${ids.length ? `${ids.length} von ${spots} Plätzen: ${list(ids.map((i) => g.people[i].name))}` : `${spots} freie Plätze`}>
    <${Court} sport=${sport}>${pos.map(([x, y], i) => { const p = g.people[ids[i]]; return html`<span key=${i} class=${`spot${p ? ' filled' : ''}`} style=${`left:${x}%;top:${y}%`}>
      ${p ? html`<${Avatar} p=${p} size=${0}/>${mark?.(p.id) && html`<span class=${`mk ${mark(p.id)}`}></span>`}<b>${p.id === me ? 'Du' : first(p.name)}</b>` : html`<i></i>`}</span>`; })}<//></div>`;
}

/* ---------- Spiel ansetzen ---------- */
/** Startdatum über den Kalender des Geräts, darunter die 14 Tage ab dort zum An- und Abwählen. */
function DayPicker({ value, onChange, today }) {
  const [start, setStart] = useState(value[0] ?? addDays(today, 1)), last = addDays(today, 365);
  const jump = (v) => {
    if (!v || v < today || v > last) return;
    setStart(v);
    onChange(Array.from({ length: 7 }, (_, i) => addDays(v, i)));
  };
  return html`<div class="picker">
    <${Field} label="Ab welchem Tag?"><span class="date"><input type="date" name="from" value=${start} min=${today} max=${last} onChange=${(e) => jump(e.target.value)}/><${Icon} n="cal"/></span><//>
    <fieldset><legend class="lb">Welche Tage kommen infrage?</legend><div class="days">${Array.from({ length: 14 }, (_, i) => addDays(start, i)).map((d) => html`<label key=${d}><input type="checkbox" checked=${value.includes(d)} onChange=${() => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d].sort())}/><span>${dWeekday(d)}<b>${dDate(d)}</b></span></label>`)}</div></fieldset></div>`;
}
const MapField = ({ value, onInput }) => html`<${Field} label="Google-Maps-Link, freiwillig" hint="In Google Maps den Ort öffnen, auf „Teilen“ tippen und den Link kopieren."><input name="map" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url" placeholder="maps.app.goo.gl/…" value=${value} onInput=${(e) => onInput(e.target.value)}/><//>`;
/** Neuer Ort: Ein Link, der noch zum alten gehört, fällt weg. */
const moved = (f, place, was) => (was.map && f.map === was.map && !place.startsWith(was.place) ? { place, map: '' } : { place });

function EditMap({ game, onSave }) {
  const [map, setMap] = useState(game.map ?? ''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  return html`<form novalidate onSubmit=${async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await onSave(map); } catch (x) { setError(x.message); setBusy(false); } }}>
    <${MapField} value=${map} onInput=${setMap}/>
    ${error && html`<p class="err" role="alert">${error}</p>`}
    <footer><${Button} type="submit" busy=${busy}>Speichern<//></footer></form>`;
}

function EditReceipt({ game, onSave }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(''), input = useRef();
  const save = async (kind, get) => { setBusy(kind); setError(''); try { await onSave(await get()); } catch (x) { setError(x.message); setBusy(''); } };
  return html`<p class="lead">PDF oder Foto. Alle in der Gruppe können die Bestätigung öffnen und sehen damit auch, was darauf steht, zum Beispiel den Platzpreis.</p>
    <input ref=${input} type="file" name="receipt" accept="application/pdf,image/*" hidden onChange=${(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) save('up', () => readDoc(f)); }}/>
    ${error && html`<p class="err" role="alert">${error}</p>`}
    <footer><${Button} busy=${busy === 'up'} disabled=${!!busy} onClick=${() => input.current.click()}>${game.receipt ? 'Andere Datei wählen' : 'Datei wählen'}<//>
      ${game.receipt && html`<${Button} kind="ghost" busy=${busy === 'del'} disabled=${!!busy} onClick=${() => save('del', () => null)}>Entfernen<//>`}</footer>`;
}

function EditDays({ g, game, onSave }) {
  const today = g.now.slice(0, 10), keep = game.days.filter((d) => d >= today);
  const [days, setDays] = useState(keep.length ? keep : Array.from({ length: 7 }, (_, i) => addDays(today, i + 1)));
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const lost = Object.values(game.avail).some((a) => a.cells.some((c) => !days.includes(c.slice(0, 10))));
  return html`<form novalidate onSubmit=${async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await onSave(days); } catch (x) { setError(x.message); setBusy(false); } }}>
    <${DayPicker} value=${days} onChange=${setDays} today=${today}/>
    ${lost && html`<p class="hint">Zeiten, die Leute schon an gestrichenen Tagen eingetragen haben, fallen weg.</p>`}
    ${error && html`<p class="err" role="alert">${error}</p>`}
    <footer><${Button} type="submit" busy=${busy}>Tage übernehmen<//></footer></form>`;
}

function NewGame({ g, onSave }) {
  const last = g.games.at(-1), today = g.now.slice(0, 10);
  const [f, setF] = useState(() => ({
    sport: last?.sport ?? 'fussball', days: Array.from({ length: 7 }, (_, i) => addDays(today, i + 1)),
    from: last?.from ?? 17, to: last?.to ?? 22, minutes: last?.minutes ?? 60, spots: last?.spots ?? 10, place: last?.place ?? '', map: last?.map ?? '',
  }));
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  return html`<form novalidate onSubmit=${async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await onSave(f); } catch (x) { setError(x.message); setBusy(false); } }}>
    <fieldset><legend class="lb">Sportart</legend><div class="sports">${Object.entries(SPORTS).map(([k, s]) => html`<label key=${k}><input type="radio" name="sport" checked=${f.sport === k} onChange=${() => set({ sport: k, spots: s.spots, minutes: s.minutes })}/>
      <${Court} sport=${k}/><span>${s.name.replace('volley', '\u00ADvolley')}</span></label>`)}</div></fieldset>
    <${DayPicker} value=${f.days} onChange=${(days) => set({ days })} today=${today}/>
    <div class="row2">
      <fieldset><legend class="lb">Uhrzeit</legend><div class="range">
        <select aria-label="Frühestens" value=${f.from} onChange=${(e) => { const v = +e.target.value; set({ from: v, to: Math.max(f.to, v + 2 > 24 ? 24 : v + 2) }); }}>${Array.from({ length: 17 }, (_, i) => i + 6).map((h) => html`<option key=${h} value=${h}>${h} Uhr</option>`)}</select><span>bis</span>
        <select aria-label="Spätestens" value=${f.to} onChange=${(e) => set({ to: +e.target.value })}>${Array.from({ length: 24 - f.from }, (_, i) => f.from + 1 + i).map((h) => html`<option key=${h} value=${h}>${h} Uhr</option>`)}</select></div></fieldset>
      <fieldset><legend class="lb">Spieldauer in Minuten</legend><${Segments} label="Spieldauer" options=${DURATIONS.map((m) => [m, `${m}`])} value=${f.minutes} onChange=${(minutes) => set({ minutes })}/></fieldset></div>
    <div class="row2"><fieldset><legend class="lb">Leute auf dem Platz</legend><${Stepper} label="Leute" value=${f.spots} min=${2} max=${30} onChange=${(spots) => set({ spots })}/></fieldset>
      <${Field} label="Ort, falls schon klar"><input name="place" autocomplete="off" maxlength="80" placeholder=${VENUES[f.sport]?.name ?? 'Halle oder Platz'} value=${f.place} onInput=${(e) => set(moved(f, e.target.value, last ?? {}))}/><//></div>
    <${MapField} value=${f.map} onInput=${(map) => set({ map })}/>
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
  // Immer nur ein Kalender: entweder deine Zeiten oder die von allen. Wer noch fehlt, startet bei seinen eigenen.
  const mine = game.avail[me.id], [edit, setEdit] = useState(!mine), toggle = useRef();
  useEffect(() => { if (!mine) setEdit(true); }, [!mine]);
  const days = mine ? game.days.filter((d) => mine.cells.some((c) => c.startsWith(d))) : [];
  const sum = !mine ? 'Du hast noch nichts eingetragen' : !days.length ? 'Du kannst an keinem Tag' : `Du kannst ${days.slice(0, 3).map((d) => `${dWeekday(d)} ${dDate(d)}`).join(', ')}${days.length > 3 ? ` und an ${plural(days.length - 3, 'weiteren Tag', 'weiteren Tagen')}` : ''}`;
  return html`<div class=${`cols open${edit ? ' edit' : ''}`}>
    <section class="panel mine"><h2><button ref=${toggle} type="button" aria-expanded=${edit} aria-controls="mine" onClick=${() => setEdit(!edit)}><span>${mine ? 'Verfügbarkeit anpassen' : 'Verfügbarkeit eintragen'}<small>${sum}</small></span><${Icon} n="down"/></button></h2>
      <div id="mine" class="mine-b" hidden=${!edit}><p class="lead">Wisch über die Stunden, in denen du Zeit hast.</p>
      <${Paint} key=${game.days.join()} game=${game} uid=${me.id} now=${g.now} onSave=${(cells, none) => act('avail', { game: game.id, cells, none })}/>
      ${mine && html`<${Button} onClick=${() => { setEdit(false); toggle.current.focus(); }}>Fertig<//>`}</div></section>
    <section class="col-side best"><div class="best-top">
      ${pick ? html`<p>${best ? 'Zam schlägt vor' : 'Dein ausgewählter Termin'}</p><h2>${dMid(pick.day)}<br/>${time(pick.start)} Uhr</h2>
        <div class="fill" role="img" aria-label=${`${who.length} von ${game.spots} Leuten`}>${Array.from({ length: Math.min(game.spots, 30) }, (_, i) => html`<i key=${i} class=${i < who.length ? 'on' : ''}></i>`)}</div>
        <p class="best-n">${who.length >= game.spots ? html`<b>Genug Leute.</b> ${who.length} können${who.length > game.spots ? `, ${who.length - game.spots} davon auf Reserve` : ''}.` : html`<b>${who.length} von ${game.spots}.</b> ${plural(game.spots - who.length, 'Person fehlt', 'Leute fehlen')} noch.`}</p>
        ${who.length > 0 && html`<${Stack} people=${who.map((i) => g.people[i])} max=${8} size=${36}/>`}
        ${cant.length > 0 && html`<p class="best-c">Kann nicht: ${names(cant)}</p>`}
        ${g.isAdmin && html`<${Button} kind="mint" onClick=${() => setDlg({ t: 'book', pick })}>Diesen Termin buchen<//>`}
        ${top.length > 1 && html`<div class="alts"><p>Auch möglich</p>${top.filter((s) => s.day !== pick.day || s.start !== pick.start).slice(0, 2).map((s) => html`<button key=${s.day} type="button" onClick=${() => setOwn(s)}><span>${dMid(s.day)}, ${time(s.start)} Uhr</span><b>${s.who.length}</b></button>`)}</div>`}`
        : html`<p>Zam sucht</p><h2>Noch keine<br/>Zeiten da</h2><p class="best-n">Sobald die Ersten eintragen, wann sie können, steht hier der beste Termin.</p>`}
    </div>${VENUES[game.sport] && (!game.place || game.place === VENUES[game.sport].name) && html`<${Venue} sport=${game.sport} admin=${g.isAdmin} when=${pick}/>`}</section>
    ${!edit && html`<section class="panel pad col-main all"><h2>Wann alle können</h2><p class="lead">Je dunkler, desto mehr Leute können. Tipp auf eine Stunde, um den Termin zu prüfen.</p>
      <${Heat} g=${g} game=${game} pick=${pick} onPick=${(day, start) => setOwn({ day, start })}/></section>`}
    <section class="col-side panel answers"><div class="side-head"><h2>${answered.length} von ${g.members.length} haben geantwortet</h2></div>
      ${miss.length > 0 ? html`<ul class="people">${miss.map((i) => html`<li key=${i}><${Avatar} p=${g.people[i]}/><span class="nm">${g.people[i].name}</span><span class="muted">fehlt</span></li>`)}</ul>
        ${g.isAdmin && html`<button type="button" class="add" disabled=${busy} onClick=${() => run(1, async () => { await act('remind', { game: game.id }); toast('Erinnerung verschickt'); })}>Per Mail erinnern</button>`}` : html`<p class="side-p">${answered.length === g.members.length ? 'Alle sind durch.' : g.isAdmin ? 'Nur du fehlst noch.' : `Nur ${first(g.people[g.adminId].name)} fehlt noch.`}</p>`}
      </section></div>`;
}

/** Halle zum Buchen. Das Bild ist gezeichnet, bis es ein Foto mit Freigabe gibt. */
function Venue({ sport, admin, when }) {
  const v = VENUES[sport];
  return html`<div class="panel venue"><div class="venue-art">${v.image ? html`<img src=${v.image} alt=${v.name}/>` : html`<${Court} sport=${sport}/>`}</div>
    <div class="venue-t"><h2>${v.name}</h2><p>${admin ? when ? `Schau, ob am ${dMid(when.day)} um ${time(when.start)} Uhr ein Platz frei ist, und buch ihn dort.` : 'Hier kannst du den Platz buchen, sobald der Termin steht.' : 'Der Vorschlag für die Halle. Gebucht ist noch nichts.'}</p>
    <a class="btn ghost" target="_blank" rel="noopener noreferrer" href=${v.url}>${admin ? 'Platz in der SoccArena buchen' : 'Halle ansehen'}</a></div></div>`;
}

/** Reicht das Geld für den Platz? Ein paar Cent vom Aufrunden zählen nicht als Überschuss. */
const covers = (rest, people) => (rest < 0 ? `Dir fehlen ${euro(-rest)}.` : rest < people ? 'Damit ist der Platz bezahlt.' : `Das sind ${euro(rest)} mehr, als der Platz kostet.`);

function Resize({ g, game, onSave }) {
  const b = game.booking, inn = game.players.filter((p) => p.state === 'in').length;
  const [spots, setSpots] = useState(b?.spots ?? game.spots), [own, setOwn] = useState(null);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const locked = b && game.players.some((p) => p.id !== host(g, game) && p.pay !== 'open');
  const auto = !b ? 0 : spots === b.spots ? b.price : repriced(b, spots);
  const price = !b || locked ? b?.price : own === null ? auto : parseEuro(own) || 0, rest = b && price * spots - b.cost;
  return html`<form novalidate onSubmit=${async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await onSave({ spots, price }); } catch (x) { setError(x.message); setBusy(false); } }}>
    <div class="field"><span class="lb">Leute auf dem Platz</span><${Stepper} label="Leute" value=${spots} min=${b ? Math.max(2, inn) : 2} max=${30} onChange=${(v) => { setSpots(v); setOwn(null); }}/>
      ${b && html`<span class="hint">${inn} sind schon dabei. Für weniger Plätze trag zuerst jemanden aus.</span>`}</div>
    ${b && (b.cost > 0 || b.price > 0) && html`<div class="price"><div class="sum bare">${locked ? html`<p><b>Der Preis bleibt bei ${euro(b.price)}</b>, weil schon jemand gezahlt hat.</p>`
      : html`<label><span>Pro Person</span><span class="unit big"><input aria-label="Preis pro Person" inputmode="decimal" autocomplete="off" value=${own ?? centsInput(auto)} onInput=${(e) => setOwn(e.target.value)}/><i>€</i></span></label>`}
      <p>${spots} mal ${euro(price)} sind ${euro(price * spots)}.<br/><b class=${rest < 0 ? 'neg' : ''}>${covers(rest, spots)}</b></p></div>
      ${price !== b.price && html`<p class="hint">Alle, die dabei sind, bekommen eine Mail mit dem neuen Preis.</p>`}</div>`}
    ${error && html`<p class="err" role="alert">${error}</p>`}
    <footer><${Button} type="submit" busy=${busy}>Übernehmen<//></footer></form>`;
}

function BookForm({ g, game, pick, onSave }) {
  const initial = () => ({ day: pick.day, start: pick.start, minutes: game.minutes, place: game.place || VENUES[game.sport]?.name || '', map: game.map ?? '', cost: '', spots: Math.min(game.spots, Math.max(2, available(game, pick.day, pick.start).length)), price: null, payBy: null, cancelUntil: null });
  const [f, setF] = useState(initial), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  // Die Fristen wandern mit dem Termin mit, bis der Admin sie selbst setzt.
  const due = f.day && TIME_OK.test(f.start) ? deadlines(f.day, f.start, g.now) : { payBy: '', cancelUntil: '' };
  const payBy = f.payBy ?? due.payBy, cancelUntil = f.cancelUntil ?? due.cancelUntil;
  const cost = parseEuro(f.cost) || 0, auto = suggestPrice(cost, f.spots), price = f.price === null ? auto : parseEuro(f.price) || 0;
  const rest = price * f.spots - cost, can = TIME_OK.test(f.start) && f.day ? available(game, f.day, f.start, f.minutes).length : 0;
  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (!f.cost.trim()) return setError('Was kostet der Platz? Trag 0 ein, wenn er nichts kostet.');
    setBusy(true);
    try { await onSave({ ...f, cost, price, payBy, cancelUntil }); } catch (x) { setError(x.message); setBusy(false); }
  };
  return html`<form novalidate onSubmit=${submit}>
    <p class="lead">Buch den Platz zuerst bei der Halle. Trag dann hier ein, was ausgemacht ist.${VENUES[game.sport] && html` <a target="_blank" rel="noopener noreferrer" href=${VENUES[game.sport].url}>${VENUES[game.sport].name} öffnen</a>`}</p>
    <div class="row3"><${Field} label="Tag"><input type="date" value=${f.day} min=${g.now.slice(0, 10)} onInput=${(e) => set({ day: e.target.value })}/><//>
      <${Field} label="Anpfiff"><input type="time" value=${f.start} onInput=${(e) => set({ start: e.target.value })}/><//>
      <${Field} label="Dauer"><select value=${f.minutes} onChange=${(e) => set({ minutes: +e.target.value })}>${[...new Set([60, 90, 120, game.minutes])].sort((a, b) => a - b).map((m) => html`<option key=${m} value=${m}>${hours(m)}</option>`)}</select><//></div>
    <p class=${`avail-n${can < f.spots ? ' few' : ''}`}>${can >= f.spots ? `Zu dieser Zeit können ${can} Leute.` : `Zu dieser Zeit ${can === 1 ? 'kann 1 Person' : `können ${can} Leute`}, du planst mit ${f.spots}.`}</p>
    <${Field} label="Ort"><input name="place" autocomplete="off" maxlength="80" placeholder="Halle, Platz 2" value=${f.place} onInput=${(e) => set(moved(f, e.target.value, game))}/><//>
    <${MapField} value=${f.map} onInput=${(map) => set({ map })}/>
    <div class="price"><div class="row2">
      <${Field} label="Platz kostet"><span class="unit"><input inputmode="decimal" autocomplete="off" placeholder="80,00" value=${f.cost} onInput=${(e) => set({ cost: e.target.value, price: null })}/><i>€</i></span><//>
      <div class="field"><span class="lb">Leute</span><${Stepper} label="Leute" value=${f.spots} min=${2} max=${30} onChange=${(spots) => set({ spots, price: null })}/></div></div>
      <div class="sum"><label><span>Pro Person</span><span class="unit big"><input aria-label="Preis pro Person" inputmode="decimal" autocomplete="off" value=${f.price === null ? centsInput(auto) : f.price} onInput=${(e) => set({ price: e.target.value })} onBlur=${() => f.price !== null && set({ price: centsInput(price) })}/><i>€</i></span></label>
        <p>${cost || price ? html`${f.spots} mal ${euro(price)} sind ${euro(price * f.spots)}.<br/><b class=${rest < 0 ? 'neg' : ''}>${covers(rest, f.spots)}</b>` : 'Trag ein, was der Platz kostet.'}</p></div>
      <p class="hint">Vorschlag: Platz geteilt durch alle, plus ${euro(EXTRA)} pro Person für euch. Du kannst den Preis ändern. Die Aufteilung sehen nur Admins.</p></div>
    <div class="row2"><${Field} label="Zahlen bis"><input type="datetime-local" value=${payBy} onInput=${(e) => set({ payBy: e.target.value })}/><//>
      <${Field} label="Kostenlos absagen bis"><input type="datetime-local" value=${cancelUntil} onInput=${(e) => set({ cancelUntil: e.target.value })}/><//></div>
    <p class="hint">${due.short ? 'Bis zum Spiel sind es weniger als 48 Stunden. Prüf, ob du bei der Halle noch kostenlos stornieren kannst.' : 'Vorschlag für die Absage: 48 Stunden vorher. Prüf, bis wann du bei der Halle selbst stornieren kannst.'}</p>
    ${price > 0 && !g.paypal && html`<p class="err">Es fehlt noch der PayPal-Link. ${first(g.people[g.adminId].name)} muss ihn zuerst in der Gruppe eintragen.</p>`}
    ${error && html`<p class="err" role="alert">${error}</p>`}
    <footer><${Button} type="submit" busy=${busy}>Spiel fest eintragen<//></footer></form>`;
}
const TIME_OK = /^\d\d:\d\d$/;

/* ---------- Spiel: gebucht ---------- */
function ics(g, game) {
  if (DEMO) return toast('In der App lädst du hier den Kalendereintrag');
  const b = game.booking, s = `${b.day}T${b.start}`, z = (x) => `${x.replace(/[-:]/g, '')}00`, t = (x) => x.replace(/([\\,;])/g, '\\$1');
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Zam//DE', 'BEGIN:VEVENT', `UID:${game.id}@zamspielen.de`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART:${z(s)}`, `DTEND:${z(addMinutes(s, b.minutes))}`, `SUMMARY:${t(`${SPORTS[game.sport].name}, ${g.name}`)}`, `LOCATION:${t(b.place)}`, ...(game.map ? [`DESCRIPTION:${t(game.map)}`] : []), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar' })); a.download = 'zam.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Ticket({ g, game, me, act, setDlg }) {
  const b = game.booking, p = game.players.find((x) => x.id === me.id), admin = first(g.people[g.adminId].name);
  const [busy, run] = useBusy();
  const started = `${b.day}T${b.start}` <= g.now, free = b.spots - game.players.filter((x) => x.state === 'in').length;
  const go2 = (k, a, args, msg) => run(k, async () => { await act(a, { game: game.id, ...args }); msg && toast(msg); });
  // PayPal.me meldet nichts zurück. Darum fragen wir nach, sobald die Person wieder in der App ist.
  const sent = useRef(false);
  useEffect(() => {
    const back = () => { if (sent.current && document.visibilityState === 'visible') { sent.current = false; setDlg({ t: 'paid' }); } };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  const holder = host(g, game) === me.id;
  const owes = p && b.price > 0 && p.pay !== 'paid' && (p.state === 'in' || p.late) && !holder;
  const cancel = p && p.state !== 'out' && !started && html`<button type="button" class="text quiet" onClick=${() => setDlg({ t: 'cancel' })}>${p.state === 'wait' ? 'Von der Warteliste streichen' : 'Absagen'}</button>`;

  if (!p || (p.state === 'out' && !p.late)) return html`<section class="ticket"><h2>${started ? 'Ohne dich' : p ? 'Du hast abgesagt' : 'Du bist nicht dabei'}</h2>
    ${p?.refund && html`<p>${p.refund === 'due' ? `${admin} schickt dir ${euro(b.price)} zurück.` : `${euro(b.price)} sind an dich zurückgegangen.`}</p>`}
    ${!started && html`<p>${free > 0 ? `Passt es doch? ${free === 1 ? 'Ein Platz ist' : `${free} Plätze sind`} noch frei.` : 'Alle Plätze sind vergeben. Auf der Warteliste rückst du nach, wenn jemand absagt.'}</p>
    <${Button} busy=${busy} onClick=${() => go2(1, 'join', {}, free > 0 ? 'Du bist dabei' : 'Du stehst auf der Warteliste')}>${free > 0 ? 'Doch mitspielen' : 'Auf die Warteliste'}<//>`}</section>`;
  if (p.state === 'wait') return html`<section class="ticket"><h2>Warteliste</h2><p>Sobald jemand absagt, rückst du nach und bekommst eine Mail. Zahlen musst du noch nichts.</p>${cancel}</section>`;

  return html`<section class=${`ticket${owes && p.pay === 'open' ? ' due' : ''}`}>
    ${!owes && p.state === 'in' && b.price > 0 && !holder && html`<p class="ok"><${Icon} n="check"/>Zahlung bestätigt</p>`}
    ${owes ? p.pay === 'open' ? html`
        <p class="t-label">${p.late ? 'Zu spät abgesagt, noch offen' : 'Dein Anteil'}</p><p class="amount">${euro(b.price)}</p>
        <p>${p.late ? 'Springt jemand für dich ein, musst du nichts zahlen.' : html`Bitte bis <b>${at(b.payBy)}</b> an ${admin}.`}</p>
        <a class="btn paypal-btn" target="_blank" rel="noopener noreferrer" href=${paypalUrl(g.paypal, b.price)} onClick=${(e) => { if (DEMO) { e.preventDefault(); toast(`Hier öffnet sich PayPal mit ${euro(b.price)}`); setDlg({ t: 'paid' }); } else sent.current = true; }}><${PayPal}/>Mit PayPal zahlen</a>
        <${Button} kind="ghost" busy=${busy} onClick=${() => go2(1, 'claim', {}, `${admin} prüft deine Zahlung`)}>Ich hab gezahlt<//>`
      : html`<h2>Zahlung gemeldet</h2><p>${admin} schaut nach, ob ${euro(b.price)} angekommen sind.</p><button type="button" class="text" disabled=${busy} onClick=${() => go2(1, 'claim', { undo: true })}>Doch noch nicht gezahlt</button>`
      : html`<h2>${p.late ? 'Zu spät abgesagt' : started ? 'Du warst dabei' : 'Du bist dabei'}</h2><p>${p.late ? 'Springt jemand für dich ein, bekommst du dein Geld zurück.' : holder ? 'Das Geld läuft über dich, du zahlst nichts über PayPal.' : b.price ? `${euro(b.price)} sind bei ${admin} angekommen.` : 'Kostet nichts.'}</p>`}
    ${p.state === 'in' && !started && html`<div class="t-foot"><button type="button" class="text" onClick=${() => ics(g, game)}>In den Kalender</button>${cancel}</div>`}</section>`;
}

const PAY = { open: 'offen', claimed: 'gemeldet', paid: 'bezahlt' };
function Till({ g, game, me, act, setDlg }) {
  const t = till(g, game), b = game.booking, [busy, run] = useBusy(), ph = phase(game, g.now), [edit, setEdit] = useState(false);
  const rows = game.players.filter((p) => p.id !== host(g, game) && (p.state === 'in' || p.late || p.refund));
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
      ${!rows.length && html`<li class="muted">Noch niemand muss zahlen.</li>`}</ul>
    ${b.price > 0 && ph !== 'off' && g.paypal && html`<a class="add" target="_blank" rel="noopener noreferrer" href=${paypalUrl(g.paypal, b.price)} onClick=${(e) => { if (DEMO) { e.preventDefault(); toast(`Hier öffnet sich PayPal mit ${euro(b.price)}`); } }}><${PayPal}/><span>Zahlungslink ansehen<small>paypal.me/${g.paypal}, ${euro(b.price)}</small></span></a>`}
    ${open > 0 && html`<button type="button" class="add" disabled=${busy} onClick=${() => run('r', async () => { await act('remind', { game: game.id }); toast('Erinnerung verschickt'); })}>${plural(open, 'Person', 'Leute')} ans Zahlen erinnern</button>`}
    ${ph !== 'off' && html`<dl class="calc"><div><dt>Platz</dt><dd>${euro(t.cost)}</dd></div>${t.own > 0 && html`<div><dt>${host(g, game) === me.id ? 'Dein eigener Anteil' : `Anteil von ${first(g.people[host(g, game)].name)}`}</dt><dd>${euro(t.own)}</dd></div>`}${(t.rest < 0 || t.rest >= b.spots) && html`<div class="tot"><dt>${t.rest < 0 ? 'Es fehlen' : 'Übrig, wenn alle zahlen'}</dt><dd class=${t.rest < 0 ? 'neg' : ''}>${euro(Math.abs(t.rest))}</dd></div>`}</dl>`}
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
    <div class="col-side">${!off && html`<${Ticket} ...${{ g, game, me, act, setDlg }}/>`}${g.isAdmin && html`<${Till} ...${{ g, game, me, act, setDlg }}/>`}
      ${off && host(g, game) !== me.id && html`<section class="ticket"><h2>Fällt aus</h2><p>${game.players.find((p) => p.id === me.id)?.refund ? `Du bekommst ${euro(b.price)} per PayPal zurück.` : 'Du musst nichts zahlen.'}</p></section>`}</div></div>`;
}

function GamePage({ g, game, me, act }) {
  const [dlg, setDlg] = useState(null), close = () => setDlg(null), b = game.booking, ph = phase(game, g.now), s = SPORTS[game.sport].name;
  const late = b && g.now > b.cancelUntil, mine = game.players.find((p) => p.id === me.id);
  const id = { game: game.id }, live = ['open', 'booked'].includes(ph);
  const someonePaid = game.players.some((p) => p.id !== host(g, game) && p.pay !== 'open');
  return html`<${Shell} me=${me} back=${{ to: `/app/g/${g.code}`, label: g.name }}>
    <div class="head game-head"><div><h1 class="page big">${b ? html`${dMid(b.day)}, ${time(b.start)} Uhr` : s}</h1>
      <p class="sub">${b ? `${s}, ${hours(b.minutes)}. ${b.place}` : `${hours(game.minutes)} mit ${game.spots} Leuten${game.place ? `. ${game.place}` : ''}`}</p>
      ${(game.map || (g.isAdmin && live)) && html`<p class="where">${game.map && html`<a class="text" target="_blank" rel="noopener noreferrer" href=${game.map}><${Icon} n="pin"/>In Google Maps öffnen</a>`}${g.isAdmin && live && html`<button type="button" class=${`text${game.map ? ' quiet' : ''}`} onClick=${() => setDlg({ t: 'map' })}>${game.map ? 'Ändern' : html`<${Icon} n="pin"/>Google-Maps-Link hinzufügen`}</button>`}</p>`}
      ${b && (game.receipt || (g.isAdmin && game.status === 'booked')) && html`<p class="where">${game.receipt && html`<a class="text" target="_blank" rel="noopener" href=${game.receipt}><${Icon} n="file"/>Auftragsbestätigung ansehen</a>`}${g.isAdmin && game.status === 'booked' && html`<button type="button" class=${`text${game.receipt ? ' quiet' : ''}`} onClick=${() => setDlg({ t: 'receipt' })}>${game.receipt ? 'Ändern' : html`<${Icon} n="file"/>Auftragsbestätigung hochladen`}</button>`}</p>`}</div>
      ${g.isAdmin && ['open', 'booked'].includes(ph) && html`<div class="g-acts">${ph === 'open' && html`<${Button} kind="ghost sm" onClick=${() => setDlg({ t: 'days' })}><${Icon} n="cal"/>Tage ändern<//>`}<${Button} kind="ghost sm" onClick=${() => setDlg({ t: 'resize' })}><${Icon} n="people"/>Teilnehmer: ${b?.spots ?? game.spots}<//></div>`}
      ${ph === 'off' && html`<span class="stamp">Abgesagt</span>`}${ph === 'played' && html`<span class="stamp done">Gespielt</span>`}</div>
    ${b ? html`<${BookedGame} ...${{ g, game, me, act, setDlg }}/>` : ph === 'open' ? html`<${OpenGame} ...${{ g, game, me, act, setDlg }}/>`
      : html`<div class="empty"><h2>${ph === 'off' ? 'Dieses Spiel wurde abgesagt.' : 'Für dieses Spiel hat sich kein Termin gefunden.'}</h2>${ph === 'expired' && g.isAdmin && html`<${Button} onClick=${() => setDlg({ t: 'days' })}>Neue Tage wählen<//>`}</div>`}
    ${g.isAdmin && ['open', 'booked'].includes(ph) && html`<p class="danger-row">${ph === 'booked' && !someonePaid && html`<button type="button" class="text quiet" onClick=${() => setDlg({ t: 'unbook' })}>Buchung zurücknehmen</button>`}<button type="button" class="text quiet" onClick=${() => setDlg({ t: 'off' })}>Spiel absagen</button>${ph === 'open' && html`<button type="button" class="text quiet" onClick=${() => setDlg({ t: 'remove' })}>Spiel löschen</button>`}</p>`}
    ${g.isAdmin && ph !== 'booked' && ph !== 'open' && html`<p class="danger-row"><button type="button" class="text quiet" onClick=${() => setDlg({ t: 'remove' })}>Spiel löschen</button></p>`}
    ${dlg?.t === 'book' && html`<${Dialog} wide title="Spiel buchen" onClose=${close}><${BookForm} g=${g} game=${game} pick=${dlg.pick} onSave=${async (v) => { await act('book', { ...id, ...v }); close(); scrollTo(0, 0); toast('Das Spiel steht. Alle bekommen eine Mail'); }}/><//>`}
    ${dlg?.t === 'resize' && html`<${Dialog} title="Teilnehmerzahl" onClose=${close}><${Resize} g=${g} game=${game} onSave=${async (v) => { await act('resize', { ...id, ...v }); close(); toast('Teilnehmerzahl geändert'); }}/><//>`}
    ${dlg?.t === 'paid' && mine?.pay === 'open' && html`<${Confirm} kind="main" title="Hat es geklappt?" no="Noch nicht" yes="Ja, gezahlt" text=${`Hast du ${euro(b.price)} an ${first(g.people[g.adminId].name)} geschickt? Dann geben wir Bescheid. Sobald das Geld bestätigt ist, bekommst du eine Mail.`} onYes=${async () => { await act('claim', id); toast('Zahlung gemeldet'); }} onClose=${close}/>`}
    ${dlg?.t === 'map' && html`<${Dialog} title="Google-Maps-Link" onClose=${close}><${EditMap} game=${game} onSave=${async (map) => { await act('map', { ...id, map }); close(); toast(map.trim() ? 'Link gespeichert' : 'Link entfernt'); }}/><//>`}
    ${dlg?.t === 'receipt' && html`<${Dialog} title="Auftragsbestätigung" onClose=${close}><${EditReceipt} game=${game} onSave=${async (file) => { await act('receipt', { ...id, file }); close(); toast(file ? 'Bestätigung hochgeladen' : 'Bestätigung entfernt'); }}/><//>`}
    ${dlg?.t === 'days' && html`<${Dialog} title="Tage ändern" onClose=${close}><${EditDays} g=${g} game=${game} onSave=${async (days) => { await act('days', { ...id, days }); close(); toast('Tage geändert'); }}/><//>`}
    ${dlg?.t === 'cancel' && html`<${Confirm} title=${mine?.state === 'wait' ? 'Von der Warteliste streichen?' : 'Wirklich absagen?'} yes=${mine?.state === 'wait' ? 'Streichen' : 'Absagen'} text=${mine?.state === 'wait' ? 'Du rückst dann nicht mehr nach.' : mine?.id === host(g, game) ? 'Dein Platz wird frei. Das Spiel läuft weiter.' : !b.price ? 'Dein Platz wird frei.' : late ? `Die Frist ist seit ${at(b.cancelUntil)} vorbei. ${euro(b.price)} musst du nur dann nicht zahlen, wenn jemand für dich einspringt.` : mine?.pay === 'open' ? 'Dein Platz wird frei. Du musst nichts zahlen.' : `Dein Platz wird frei und du bekommst ${euro(b.price)} zurück.`} onYes=${async () => { await act('cancel', id); toast('Du hast abgesagt'); }} onClose=${close}/>`}
    ${dlg?.t === 'drop' && html`<${Confirm} title=${`${first(dlg.p.name)} austragen?`} text="Der Platz wird frei. Wer auf der Warteliste steht, rückt nach. Schon gezahltes Geld schickst du zurück." yes="Austragen" onYes=${() => act('drop', { ...id, uid: dlg.p.id })} onClose=${close}/>`}
    ${dlg?.t === 'unbook' && html`<${Confirm} title="Buchung zurücknehmen?" text="Das Spiel geht zurück in die Terminsuche. Alle eingetragenen Zeiten bleiben erhalten." yes="Zurücknehmen" onYes=${() => act('unbook', id)} onClose=${close}/>`}
    ${dlg?.t === 'remove' && html`<${Confirm} title="Spiel löschen?" text=${`Das Spiel verschwindet für alle, ${b ? 'auch die Kasse' : 'samt allen eingetragenen Zeiten'}. Es geht keine Mail raus und es lässt sich nicht rückgängig machen.`} yes="Löschen" onYes=${async () => { await act('remove', id); toast('Spiel gelöscht'); go(`/app/g/${g.code}`, true); }} onClose=${close}/>`}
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
    const d = await api(action === 'image' ? 'groupImage' : 'act', { code, action, args });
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
