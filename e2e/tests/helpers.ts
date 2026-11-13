import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import { expect, type Page } from '@playwright/test';
import { API_URL, E2E_ENV } from '../env.mjs';

const OUT = path.join(__dirname, '..', '.out');
const LOG = path.join(OUT, 'api.log');
const STATE = path.join(OUT, 'state.json');

export const MOBILES = { admin: '09120000101', buyer: '09120000102' };

/** کدهای ورود چاپ‌شده در لاگ API (پیامک console در حالت توسعه) */
const codes = (mobile: string) => [...readFileSync(LOG, 'utf8').matchAll(new RegExp(`${mobile}: (\\d{5})`, 'g'))].map((m) => m[1]);
export async function waitForNewCode(mobile: string, before: number): Promise<string> {
  for (let i = 0; i < 100; i++) { const c = codes(mobile); if (c.length > before) return c[c.length - 1]; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`کد ورود برای ${mobile} در لاگ پیدا نشد`);
}
export const codeCount = (mobile: string) => (existsSync(LOG) ? codes(mobile).length : 0);

/** ورود از راه API (برای آماده‌سازی) */
export async function apiLogin(mobile: string): Promise<string> {
  const n = codeCount(mobile);
  const req = () => fetch(`${API_URL}/auth/otp/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mobile }) });
  let r1 = await req();
  if (r1.status === 429) { await new Promise((r) => setTimeout(r, 1200)); r1 = await req(); } // فاصله‌ی ۱ ثانیه‌ای آزمون
  if (!r1.ok) throw new Error(`otp request ${r1.status}`);
  const code = await waitForNewCode(mobile, n);
  const r2 = await fetch(`${API_URL}/auth/otp/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mobile, code }) });
  return (await r2.json()).accessToken;
}

/** ورود مثل کاربر واقعی: صفحه‌ی ورود سایت و کد پیامکی */
export async function uiLogin(page: Page, mobile: string, next = '/account') {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  const n = codeCount(mobile);
  await page.locator('#mobile').fill(mobile);
  await page.getByRole('button', { name: 'دریافت کد' }).click();
  const code = await waitForNewCode(mobile, n);
  await page.locator('#code').fill(code);
  await page.getByRole('button', { name: 'ورود', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export function makeAdmin(mobile: string) {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'apps', 'api', 'dist', 'scripts', 'make-admin.js'), mobile], { env: { ...process.env, DATABASE_URL: E2E_ENV.DATABASE_URL }, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout);
}

export interface State { bookId: string; slug: string; title: string }
export const saveState = (s: State) => writeFileSync(STATE, JSON.stringify(s));
export const state = (): State => JSON.parse(readFileSync(STATE, 'utf8'));
export const FIXTURES = path.join(__dirname, '..', '..', 'apps', 'api', 'test', 'fixtures');

/** بدون اسکرول افقی در عرض موبایل */
export async function noHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}
