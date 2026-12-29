import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/gallery.css', ['gallery.css', 'text/css; charset=utf-8']],
  ['/update.js', ['update.js', 'text/javascript; charset=utf-8']],
  ['/update.css', ['update.css', 'text/css; charset=utf-8']],
  ['/gallery.js', ['gallery.js', 'text/javascript; charset=utf-8']],
]);

// No uploads, proxy, directory access or generic command endpoint.
export function serve(root, port = 4423, control) {
  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    const fail = code => res.writeHead(code).end();
    if (req.headers.host !== '127.0.0.1:' + server.address().port) return fail(403);
    if (control && req.url === '/preview-update') {
      try { return await control(req, res); } catch { return fail(503); }
    }
    if (!['GET','HEAD'].includes(req.method)) return fail(405);
    const path = req.url;
    let type, file;
    if (assets.has(path)) {
      const [asset, mime] = assets.get(path);
      type = mime;
      file = new URL(asset, import.meta.url);
    } else if (path === '/index.json') {
      type = 'application/json';
      file = join(root, 'public/index.json');
    } else if (/^\/media\/[a-f0-9]{64}\.png$/.test(path)) {
      type = 'image/png';
      file = join(root, 'public', path.slice(1));
      res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
    } else return fail(404);
    try {
      const bytes = await readFile(file);
      res.setHeader('Content-Type', type);
      res.end(bytes);
    } catch (error) {
      if (path === '/index.json' && error.code === 'ENOENT') {
        res.setHeader('Content-Type', type);
        return res.end('{"format":1,"cards":[]}');
      }
      fail(error.code === 'ENOENT' ? 404 : 500);
    }
  });
  return server.listen(port, '127.0.0.1', () => {
    if (port) console.log('Gallery: http://127.0.0.1:' + port + '/');
  });
}
