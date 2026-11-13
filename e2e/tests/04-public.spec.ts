import { test, expect } from '@playwright/test';
import { noHorizontalScroll, state } from './helpers.ts';

test('راهنما: پرسش با صفحه‌کلید باز می‌شود و عددها از سرور آمده‌اند', async ({ page }) => {
  await page.goto('/help');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('راهنمای پخش و دانلود');
  const first = page.locator('details.faq').first();
  await first.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(first).toHaveAttribute('open', '');
  await expect(page.getByText(/حداکثر روی ۳ دستگاه/)).toBeAttached();
});

test('robots.txt و نقشه‌ی سایت؛ درباره و همکاری بدون متن مالک منتشر نمی‌شوند', async ({ request }) => {
  const s = state();
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Disallow: /admin');
  const map = await (await request.get('/sitemap.xml')).text();
  expect(map).toContain(encodeURIComponent(s.slug));
  expect((await request.get('/about')).status()).toBe(404);
  expect((await request.get('/partners')).status()).toBe(404);
});

test('عرض موبایل: بدون اسکرول افقی در صفحه‌های اصلی', async ({ browser }) => {
  const s = state();
  const page = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
  for (const p of ['/', `/books/${encodeURIComponent(s.slug)}`, '/subscription', '/help', '/login']) {
    await page.goto(p);
    await noHorizontalScroll(page);
  }
});
