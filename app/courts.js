import { html } from './vendor/preact-htm.js';

// Spielfelder von oben, Linien nach den echten Proportionen auf 160 × 100 gelegt.
const LINES = {
  fussball: html`<path d="M80 5v90"/><circle cx="80" cy="50" r="14"/><circle class="dot" cx="80" cy="50" r="1.2"/>
    <path d="M5 26a18 18 0 0 1 18 18v12a18 18 0 0 1-18 18M155 26a18 18 0 0 0-18 18v12a18 18 0 0 0 18 18"/>
    <path d="M5 43H1.5v14H5M155 43h3.5v14H155"/>`,
  volleyball: html`<path class="net" d="M80 0v100"/>`,
  padel: html`<path class="net" d="M80 5v90"/><path d="M28 5v90M132 5v90M28 50h104"/>`,
  badminton: html`<path class="net" d="M80 0v100"/><path d="M5 12h150M5 88h150M59 5v90M101 5v90M5 50h54M101 50h54M13 5v90M147 5v90"/>`,
  squash: html`<path class="net" d="M5 5v90"/><path d="M92 5v90M92 50h63M92 32h25V5M92 68h25v27"/>`,
  basketball: html`<path d="M80 5v90"/><circle cx="80" cy="50" r="11"/>
    <path d="M5 38h32v24H5M155 38h-32v24h32"/><path d="M37 38a12 12 0 0 1 0 24M123 38a12 12 0 0 0 0 24"/>
    <path d="M5 11h14a39 39 0 0 1 0 78H5M155 11h-14a39 39 0 0 0 0 78h14"/>`,
};

export const Court = ({ sport, children }) => html`
  <div class="court">
    <svg viewBox="0 0 160 100" aria-hidden="true"><rect x="5" y="5" width="150" height="90"/>${LINES[sport]}</svg>
    ${children}
  </div>`;

// Aufstellung einer Hälfte: x 0 = eigene Grundlinie, 1 = Mittellinie.
const HALF = {
  1: [[0.5, 0.5]],
  2: [[0.48, 0.27], [0.48, 0.73]],
  3: [[0.24, 0.5], [0.68, 0.24], [0.68, 0.76]],
  4: [[0.16, 0.5], [0.46, 0.2], [0.46, 0.8], [0.76, 0.5]],
  5: [[0.14, 0.5], [0.42, 0.2], [0.42, 0.8], [0.76, 0.3], [0.76, 0.7]],
  6: [[0.14, 0.5], [0.4, 0.18], [0.4, 0.82], [0.48, 0.5], [0.8, 0.27], [0.8, 0.73]],
};
function half(n) {
  if (HALF[n]) return HALF[n];
  const cols = Math.ceil(n / 4);
  return Array.from({ length: n }, (_, i) => {
    const c = i % cols, inCol = Math.floor((n - c - 1) / cols) + 1, r = Math.floor(i / cols);
    return [0.14 + (c / Math.max(1, cols - 1)) * 0.68, (r + 0.5) / inCol];
  });
}

/** Positionen in Prozent, abwechselnd links und rechts besetzt. */
export function lineup(sport, n) {
  if (sport === 'squash' && n <= 4) return [[72, 30], [72, 72], [42, 30], [42, 72]].slice(0, n);
  const left = half(Math.ceil(n / 2)), right = half(Math.floor(n / 2));
  return Array.from({ length: n }, (_, i) => {
    const [x, y] = (i % 2 ? right : left)[i >> 1];
    const px = 5 + x * 43;
    return [i % 2 ? 100 - px : px, 6 + y * 88];
  });
}
