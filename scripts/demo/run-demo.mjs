// اجرای نسخه‌ی نمایشی آواژه برای پیش‌نمایش در محیط توسعه (نه برای سرور واقعی).
// درگاه ۸۰۸۰: وب‌سایت + API روی یک مبدأ | درگاه ۸۰۹۰: نسخه‌ی وب اپ موبایل + API
// پیش‌نیاز ساخت: scripts/demo/README.md
import http from 'node:http';
import { spawn } from 'node:child_process';
import { cpSync, createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const API_PORT = 4000, WEB_PORT = 3000, SITE_PORT = Number(process.env.SITE_PORT ?? 8080), APP_PORT = Number(process.env.APP_PORT ?? 8090);
const mobileDir = path.join(root, 'scripts', 'demo', '.out', 'mobile');

// تنظیمات از .env ریشه (همان پایگاه داده‌ی توسعه با کتاب‌های نمونه) + حالت نمایشی
const fileEnv = existsSync(path.join(root, '.env'))
  ? Object.fromEntries(readFileSync(path.join(root, '.env'), 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]))
  : {};
const apiEnv = { ...process.env, ...fileEnv, NODE_ENV: 'development', DEMO_MODE: 'true', PAYMENT_GATEWAY: 'dev', SMS_PROVIDER: 'console', API_PORT: String(API_PORT), TRUST_PROXY: '1' };

const kids = [];
const run = (name, cmd, args, opts) => { const c = spawn(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], ...opts }); c.on('exit', (code) => console.log(`[${name}] پایان با کد ${code}`)); kids.push(c); };
run('api', process.execPath, [path.join(root, 'apps/api/dist/main.js')], { cwd: path.join(root, 'apps/api'), env: apiEnv });

const standalone = path.join(root, 'apps/web/.next/standalone/apps/web');
cpSync(path.join(root, 'apps/web/.next/static'), path.join(standalone, '.next/static'), { recursive: true });
cpSync(path.join(root, 'apps/web/public'), path.join(standalone, 'public'), { recursive: true });
run('web', process.execPath, [path.join(standalone, 'server.js')], { env: { ...process.env, PORT: String(WEB_PORT), HOSTNAME: '127.0.0.1', API_INTERNAL_URL: `http://127.0.0.1:${API_PORT}/api/v1` } });

/** فرستادن درخواست به سرویس داخلی، با سربرگ‌ها و کوکی‌ها، به‌صورت جریانی (برای تکه‌های صوت و ویدیو) */
function forward(req, res, port) {
  const headers = { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress ?? '', 'x-forwarded-host': req.headers.host ?? '', 'x-forwarded-proto': req.headers['x-forwarded-proto'] ?? 'http' };
  const up = http.request({ host: '127.0.0.1', port, method: req.method, path: req.url, headers }, (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); });
  up.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' }); res.end('سرویس هنوز آماده نیست؛ چند ثانیه‌ی دیگر صفحه را دوباره باز کنید.'); });
  req.pipe(up);
}

http.createServer((req, res) => forward(req, res, req.url.startsWith('/api/') ? API_PORT : WEB_PORT)).listen(SITE_PORT, '0.0.0.0', () => console.log(`وب‌سایت نمایشی: http://localhost:${SITE_PORT}`));

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
/** فایل‌های ایستای نسخه‌ی وب اپ؛ مسیرهای پویا (book/[slug]) به همان صفحه‌ی ساخته‌شده می‌روند */
function serveApp(req, res) {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const cands = [u, `${u}.html`, path.join(u, 'index.html'), u.startsWith('/book/') ? '/book/[slug].html' : null, '/index.html'].filter(Boolean);
  for (const c of cands) {
    const f = path.join(mobileDir, path.normalize(c));
    if (f.startsWith(mobileDir) && existsSync(f) && statSync(f).isFile()) { res.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); return createReadStream(f).pipe(res); }
  }
  res.writeHead(404); res.end();
}
if (existsSync(mobileDir)) http.createServer((req, res) => (req.url.startsWith('/api/') ? forward(req, res, API_PORT) : serveApp(req, res))).listen(APP_PORT, '0.0.0.0', () => console.log(`اپ موبایل (نسخه‌ی وب): http://localhost:${APP_PORT}`));
else console.log('نسخه‌ی وب اپ ساخته نشده است (scripts/demo/README.md)');

const stop = () => { for (const k of kids) k.kill('SIGTERM'); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
