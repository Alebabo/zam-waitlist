/**
 * Zam-Mails lesen sich wie eine normale Nachricht: kein Layout, keine Bilder, keine Buttons.
 * HTML steckt nur für fett, kursiv und Links drin. Wer reinen Text liest, bekommt denselben Text ohne.
 */
const [B, B_, I, I_] = ['\uE000', '\uE001', '\uE002', '\uE003'];
export const b = (v) => B + v + B_;
export const i = (v) => I + v + I_;

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const rich = (v) => esc(v).replaceAll(B, '<b>').replaceAll(B_, '</b>').replaceAll(I, '<i>').replaceAll(I_, '</i>').replaceAll('\n', '<br>');
const plain = (v) => String(v).replace(/[\uE000-\uE003]/g, '');

/** lines: Absätze. link: { text, url }. after: Absätze unter dem Link. */
export function letter({ name, lines, link, after = [], bye = 'Bis bald auf dem Platz' }) {
  const hi = `Servus${name ? ` ${name}` : ''} 👋`;
  const p = (l) => `<p>${rich(l)}</p>`;
  const html = [p(hi), ...lines.map(p), ...(link ? [`<p>👉 <b><a href="${esc(link.url)}">${esc(link.text)}</a></b></p>`] : []), ...after.map(p)].join('\n');
  const text = [hi, ...lines, ...(link ? [`👉 ${link.text}:\n${link.url}`] : []), ...after].map(plain).join('\n\n');
  return {
    html: `<!doctype html><html lang="de"><meta charset="utf-8"><body>\n${html}\n<p>${esc(bye)}<br><b>Dein Zam-Team</b> 💚<br><i>Zusammen spielen.</i> <a href="https://zamspielen.de">zamspielen.de</a></p>\n</body></html>`,
    text: `${text}\n\n${bye}\nDein Zam-Team 💚\nZusammen spielen. zamspielen.de`,
  };
}
