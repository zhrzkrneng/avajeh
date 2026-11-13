// اجرای وب‌سایت ساخته‌شده (خروجی standalone) برای آزمون مرورگر.
// پیش‌نیاز: ساخت با NEXT_PUBLIC_API_URL آزمون (npm run build:web در همین پوشه یا CI).
import { spawn } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { E2E_ENV, WEB_PORT } from './env.mjs';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'web');
const standalone = path.join(web, '.next', 'standalone', 'apps', 'web');
if (!existsSync(path.join(standalone, 'server.js'))) { console.error('وب‌سایت ساخته نشده است: NEXT_PUBLIC_API_URL=' + E2E_ENV.API_PUBLIC_URL + '/api/v1 npm run build -w @avajeh/web'); process.exit(1); }
cpSync(path.join(web, '.next', 'static'), path.join(standalone, '.next', 'static'), { recursive: true });
cpSync(path.join(web, 'public'), path.join(standalone, 'public'), { recursive: true });
const child = spawn(process.execPath, [path.join(standalone, 'server.js')], { env: { ...process.env, PORT: String(WEB_PORT), HOSTNAME: '127.0.0.1' }, stdio: 'inherit' });
const stop = () => child.kill('SIGTERM');
process.on('SIGTERM', stop); process.on('SIGINT', stop);
child.on('exit', (code) => process.exit(code ?? 0));
