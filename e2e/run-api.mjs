// اجرای API برای آزمون مرورگر: پایگاه داده‌ی جدا را از صفر می‌سازد، سپس API را اجرا می‌کند
// و خروجی را در e2e/.out/api.log می‌نویسد (کد ورود پیامکی در حالت توسعه در این لاگ چاپ می‌شود).
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { E2E_ENV } from './env.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.join(here, '..', 'apps', 'api');
const require = createRequire(path.join(apiDir, 'package.json'));
const { Client } = require('pg');
const { runMigrations } = require(path.join(apiDir, 'dist', 'db', 'migrate.js'));

const out = path.join(here, '.out');
mkdirSync(out, { recursive: true });
rmSync(E2E_ENV.STORAGE_DIR, { recursive: true, force: true });

// ساخت پایگاه داده‌ی آزمون (اگر نیست) و پاک کردن کامل آن
const admin = new Client({ connectionString: E2E_ENV.DATABASE_URL.replace(/\/[^/]+$/, '/postgres') });
await admin.connect();
const db = new URL(E2E_ENV.DATABASE_URL).pathname.slice(1);
const exists = await admin.query('select 1 from pg_database where datname = $1', [db]);
if (!exists.rowCount) await admin.query(`create database "${db}"`);
await admin.end();
const c = new Client({ connectionString: E2E_ENV.DATABASE_URL });
await c.connect();
await c.query('drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;');
await c.end();
await runMigrations(E2E_ENV.DATABASE_URL);

const log = createWriteStream(path.join(out, 'api.log'));
const child = spawn(process.execPath, [path.join(apiDir, 'dist', 'main.js')], { cwd: apiDir, env: { ...process.env, ...E2E_ENV }, stdio: ['ignore', 'pipe', 'pipe'] });
child.stdout.pipe(log); child.stderr.pipe(log);
child.stdout.pipe(process.stdout);
const stop = () => child.kill('SIGTERM');
process.on('SIGTERM', stop); process.on('SIGINT', stop);
child.on('exit', (code) => process.exit(code ?? 0));
