import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.argv[2] ?? 4173);
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

createServer(async (request, response) => {
  const reply = (status) => response.writeHead(status).end();
  if (!['GET', 'HEAD'].includes(request.method)) return reply(405);
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (pathname.split('/').some((segment) => segment === '..' || segment.includes('\\'))) return reply(404);
    const file = resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    if (!file.startsWith(resolve(root) + sep) || !mime[extname(file)]) return reply(404);
    const info = await stat(file);
    if (!info.isFile()) return reply(404);
    response.writeHead(200, {
      'Content-Type': mime[extname(file)],
      'Content-Length': info.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (request.method === 'HEAD') return response.end();
    createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch {
    return reply(404);
  }
}).listen(port, '127.0.0.1', () => console.log('TFT 플랜 연습실 — http://127.0.0.1:' + port));
