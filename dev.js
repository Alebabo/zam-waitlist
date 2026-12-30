// Lokaler Server, der Vercels statische Auslieferung, Rewrites und Functions nachbildet.
// DATABASE_URL=postgres://… npm run dev
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const root = import.meta.dirname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const isFile = (p) => stat(p).then((s) => s.isFile(), () => false);
const { headers = [] } = JSON.parse(await readFile(join(root, 'vercel.json')));

export const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const path = normalize(url.pathname);
  res.status = (n) => { res.statusCode = n; return res; };
  res.json = (d) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(d)); };
  res.send = (d) => res.end(d);
  if (/^\/(app|g)(\/|$)/.test(path)) for (const h of headers[0]?.headers ?? []) res.setHeader(h.key, h.value);
  const invite = path.match(/^\/g\/(\w+)$/);
  if (invite) url.searchParams.set('code', invite[1]);
  const api = invite ? ['', 'share'] : path.match(/^\/api\/(\w+)$/);
  if (api) {
    let raw = '';
    for await (const c of req) raw += c;
    req.query = Object.fromEntries(url.searchParams);
    try { req.body = JSON.parse(raw); } catch { req.body = undefined; }
    return (await import(`./api/${api[1]}.js`)).default(req, res);
  }
  let file = join(root, path);
  if (!(await isFile(file))) file = path === '/' ? join(root, 'index.html') : /^\/(app|g)(\/|$)/.test(path) ? join(root, 'app/index.html') : null;
  if (!file) return res.status(404).end();
  res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
  res.end(await readFile(file));
}).listen(process.env.PORT ?? 3000, () => console.log(`http://localhost:${server.address().port}/app`));
