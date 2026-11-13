import { test, expect } from '@playwright/test';
import { MOBILES, state, uiLogin } from './helpers.ts';

test.describe.configure({ mode: 'serial' });

test('بازدیدکننده: صفحه‌ی اصلی و صفحه‌ی کتاب با دو بسته و پیش‌نمایش', async ({ page }) => {
  const s = state();
  // فهرست صفحه‌ی اصلی تا ۳۰ ثانیه کش می‌شود؛ کتاب تازه حداکثر پس از آن ظاهر می‌شود
  await expect(async () => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: new RegExp(s.title) }).first()).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 45_000, intervals: [3000] });
  await page.goto(`/books/${encodeURIComponent(s.slug)}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(s.title);
  await expect(page.getByRole('radio', { name: /فقط فایل صوتی/ })).toBeVisible();
  await expect(page.getByRole('radio', { name: /صوتی \+ تصویری/ })).toBeVisible();
  await expect(page.getByText('نظرات کاربران')).toBeVisible();
});

test('خرید: ورود با کد پیامکی ← سبد ← درگاه آزمایشی ← پرداخت موفق ← کتابخانه ← پخش', async ({ page }) => {
  const s = state();
  await uiLogin(page, MOBILES.buyer, `/books/${s.slug}`);
  await page.goto(`/books/${encodeURIComponent(s.slug)}`);
  await page.getByRole('radio', { name: /فقط فایل صوتی/ }).click();
  await page.getByRole('button', { name: 'افزودن به سبد خرید' }).click();
  await page.goto('/cart');
  await expect(page.getByText(s.title)).toBeVisible();
  await page.getByRole('button', { name: 'پرداخت و ثبت سفارش' }).click();
  // صفحه‌ی درگاه آزمایشی سرور
  await expect(page.getByRole('heading', { name: 'درگاه پرداخت آزمایشی' })).toBeVisible();
  await page.getByRole('link', { name: 'پرداخت موفق' }).click();
  await expect(page.getByRole('heading', { name: 'پرداخت موفق بود' })).toBeVisible();
  await page.goto('/library');
  await expect(page.getByText(s.title)).toBeVisible();
  await page.getByRole('link', { name: 'پخش صوت' }).first().click();
  await expect(page.locator('.player-stage')).toBeVisible();
});

test('توکن ورود در localStorage نیست و ورود پس از بارگذاری دوباره می‌ماند', async ({ page }) => {
  await uiLogin(page, MOBILES.buyer);
  const ls = await page.evaluate(() => Object.keys(localStorage));
  expect(ls).not.toContain('avajeh.refresh');
  expect(ls).not.toContain('avajeh.access');
  await page.reload();
  await expect(page.getByRole('button', { name: /خروج/ })).toBeVisible();
});
