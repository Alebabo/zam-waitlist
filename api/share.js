// Einladungsseite /g/<code> mit eigener Link-Vorschau (WhatsApp und Co. führen kein JavaScript aus)
// und das öffentliche Gruppenbild dazu. Den Code kennt nur, wer eingeladen ist.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { invitation } from '../app/domain.js';
import { hasDb, migrate, sql } from './_lib/db.js';

export const imageUrl = (code, group) => (group.image ? `/api/share?image=${code}&v=${group.image}` : null);

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let page;
const shell = () => (page ??= readFile(join(process.cwd(), 'app/index.html'), 'utf8').catch((e) => { page = undefined; throw e; }));

export function withPreview(html, { title, description, image, url }) {
  const tags = { 'og:title': title, 'og:description': description, 'og:image': image, 'og:url': url };
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/(<meta property="(og:[a-z]+)" content=")[^"]*"/g, (all, start, key) => (tags[key] ? `${start}${esc(tags[key])}"` : all));
}

async function invite(code) {
  if (!hasDb || !/^\w{6,20}$/.test(code)) return null;
  await migrate();
  const [row] = await sql`
    select g.data, u.name from zam.groups g join zam.users u on u.id = (g.data->>'adminId')::uuid where g.code = ${code}`;
  return row;
}

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.query.image) {
    if (!hasDb) return res.status(404).end();
    await migrate();
    const [img] = await sql`
      select i.bytes, i.type from zam.group_images i join zam.groups g on g.id = i.group_id where g.code = ${String(req.query.image)}`;
    if (!img) return res.status(404).end();
    res.setHeader('Content-Type', img.type);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.status(200).send(img.bytes);
  }
  const code = String(req.query.code ?? ''), local = /^(localhost|127\.)/.test(req.headers.host);
  const site = `${local ? 'http' : 'https'}://${req.headers.host}`;
  let html = await shell();
  try {
    const row = await invite(code);
    if (row) html = withPreview(html, {
      ...invitation(row.data.name, row.name),
      image: site + (imageUrl(code, row.data) ?? '/app/share.jpg'),
      url: `${site}/g/${code}`,
    });
  } catch (e) { console.error('Vorschau', e); } // Die Seite selbst geht auch ohne Vorschau.
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).send(html);
}
