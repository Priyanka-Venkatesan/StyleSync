import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash, timingSafeEqual } from 'node:crypto';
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

// Online mode: set APP_PASSWORD. Without it the app only works on this computer.
const PASSWORD = process.env.APP_PASSWORD || '';
const HOSTED = Boolean(PASSWORD);
if ((process.env.RENDER && !HOSTED) || (HOSTED && PASSWORD.length < 12)) {
  console.error('Set APP_PASSWORD to at least 12 characters before putting the app online.');
  process.exit(1);
}

// A shared cap on AI requests, to protect your Sarvam credits. Resets when the server restarts.
const MAX_PER_HOUR = Number(process.env.MAX_AI_REQUESTS_PER_HOUR) || 60;
let recent = [];
function countRequest() {
  const cutoff = Date.now() - 3_600_000;
  recent = recent.filter(t => t > cutoff);
  if (recent.length >= MAX_PER_HOUR) throw new AppError(429, 'Hourly limit reached. Try again later.');
  recent.push(Date.now());
}

const hash = s => createHash('sha256').update(s).digest();
function passwordOk(header = '') {
  const decoded = Buffer.from(header.replace(/^Basic /, ''), 'base64').toString('utf8');
  const given = decoded.slice(decoded.indexOf(':') + 1); // any user name is accepted
  return header.startsWith('Basic ') && timingSafeEqual(hash(given), hash(PASSWORD));
}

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
    if (HOSTED) {
      if (!passwordOk(req.headers.authorization)) {
        res.setHeader('WWW-Authenticate', 'Basic realm="StyleSync", charset="UTF-8"');
        throw new AppError(401, 'Password required.');
      }
    } else if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) {
      // Only answer pages opened on this computer, so other websites cannot spend your credits.
      throw new AppError(403, 'Forbidden');
    }
    const path = new URL(req.url, 'http://localhost').pathname;
    if (req.method === 'GET' && path === '/api/health') return send(res, 200, { keySet: hasKey(), model: MODEL });
    if (req.method === 'GET' && FILES[path]) {
      const [file, type] = FILES[path];
      return send(res, 200, await readFile(new URL(`./public/${file}`, import.meta.url)), type);
    }
    if (req.method === 'POST' && ROUTES[path]) {
      if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError(415, 'Send JSON.');
      const body = await readJson(req);
      countRequest();
      return send(res, 200, await ROUTES[path](body));
    }
    throw new AppError(404, 'Not found');
  } catch (e) {
    if (!(e instanceof AppError)) console.error(e);
    send(res, e.status || 500, { error: e instanceof AppError ? e.message : 'Something went wrong on the server.' });
  }
}).listen(PORT, HOSTED ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`StyleSync is running ${HOSTED ? 'online, password protected,' : `at http://localhost:${PORT}`} on port ${PORT}  (model: ${MODEL})`);
  if (!hasKey()) console.log('Warning: SARVAM_API_KEY is not set in this terminal.');
});