import { defineConfig, devices } from '@playwright/test';
import { API_URL, WEB_URL } from './env.mjs';

/**
 * آزمون سرتاسری آواژه. فایل‌ها به ترتیب نام اجرا می‌شوند (۱ کارگر)، چون هر مرحله روی داده‌ی مرحله‌ی قبل ساخته می‌شود:
 * آماده‌سازی (کتاب نمونه) ← خرید ← پنل ادمین ← نظرات ← صفحه‌های عمومی.
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: '.out/report' }]] : 'list',
  outputDir: '.out/results',
  use: { baseURL: WEB_URL, locale: 'fa-IR', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'setup', testMatch: /00-setup\.spec\.ts/ },
    { name: 'desktop', dependencies: ['setup'], testMatch: /0[1-9]-.*\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
  ],
  webServer: [
    { command: 'node run-api.mjs', url: `${API_URL}/health`, timeout: 120_000, reuseExistingServer: false },
    { command: 'node run-web.mjs', url: WEB_URL, timeout: 120_000, reuseExistingServer: false },
  ],
});
