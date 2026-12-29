import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { analyse, style } from './lib/stylist.js';
import { chat } from './lib/chat.js';
import { hasKey, MODEL, AppError } from './lib/sarvam.js';

const PORT = Number(process.env.PORT) || 3000;
const LIMIT = 6 * 1024 * 1024;
const FILES = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/chat.js': ['chat.js', 'text/javascript'],
  '/styles.css': ['styles.css', 'text/css']
};
const ROUTES = { '/api/analyze': analyse, '/api/style': style, '/api/chat': chat };

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

async function readJson(req) {
  let size = 0; const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > LIMIT) throw new AppError(413, 'The photo is too large.');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) || {}; }
  catch { throw new AppError(400, 'Bad request.'); }
}

http.createServer(async (req, res) => {
  try {
    // Only answer pages opened on this computer, so other websites cannot spend your credits.
    if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) throw new AppError(403, 'Forbidden');
    const path = new URL(req.url, 'http://localhost').pathname;
    if (req.method === 'GET' && path === '/api/health') return send(res, 200, { keySet: hasKey(), model: MODEL });
    if (req.method === 'GET' && FILES[path]) {
      const [file, type] = FILES[path];
      return send(res, 200, await readFile(new URL(`./public/${file}`, import.meta.url)), type);
    }
    if (req.method === 'POST' && ROUTES[path]) {
      if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError(415, 'Send JSON.');
      return send(res, 200, await ROUTES[path](await readJson(req)));
    }
    throw new AppError(404, 'Not found');
  } catch (e) {
    if (!(e instanceof AppError)) console.error(e);
    send(res, e.status || 500, { error: e instanceof AppError ? e.message : 'Something went wrong on the server.' });
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`StyleSync is running at http://localhost:${PORT}  (model: ${MODEL})`);
  if (!hasKey()) console.log('Warning: SARVAM_API_KEY is not set in this terminal.');
});
