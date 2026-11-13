// سرو فایل‌های ایستای نسخه‌ی وب اپ؛ مسیرهای پویا (book/[slug]) به صفحه‌ی ساخته‌شده‌ی خودشان می‌روند.
import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
const dir = '/srv/app';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
http.createServer((req, res) => {
  const u = decodeURIComponent((req.url ?? '/').split('?')[0]);
  for (const c of [u, `${u}.html`, path.join(u, 'index.html'), u.startsWith('/book/') ? '/book/[slug].html' : null, '/index.html']) {
    if (!c) continue;
    const f = path.join(dir, path.normalize(c));
    if (f.startsWith(dir) && existsSync(f) && statSync(f).isFile()) { res.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); return createReadStream(f).pipe(res); }
  }
  res.writeHead(404); res.end();
}).listen(8090, '0.0.0.0');
