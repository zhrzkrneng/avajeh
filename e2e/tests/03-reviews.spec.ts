import { test, expect } from '@playwright/test';
import { MOBILES, state, uiLogin } from './helpers.ts';

test('نظر خریدار ← تأیید مدیر ← نمایش عمومی با برچسب «خریدار» و بدون شماره', async ({ browser }) => {
  const s = state();
  const buyer = await (await browser.newContext()).newPage();
  await uiLogin(buyer, MOBILES.buyer, `/books/${s.slug}`);
  await buyer.goto(`/books/${encodeURIComponent(s.slug)}`);
  await buyer.locator('.star-pick label').nth(4).click();
  await buyer.locator('#rv').fill('گوینده‌ی خوبی دارد (نظر نمونه‌ی آزمون).');
  await buyer.getByRole('button', { name: 'ثبت نظر' }).click();
  await expect(buyer.getByText('در انتظار تأیید')).toBeVisible();

  const admin = await (await browser.newContext()).newPage();
  await uiLogin(admin, MOBILES.admin, '/admin/reviews');
  await admin.goto('/admin/reviews');
  await admin.getByRole('button', { name: 'تأیید و انتشار' }).first().click();
  await expect(admin.getByText('نظر منتشر شد')).toBeVisible();

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/books/${encodeURIComponent(s.slug)}`);
  const section = visitor.locator('section[aria-labelledby="reviews-h"]');
  await expect(section.getByText('گوینده‌ی خوبی دارد')).toBeVisible();
  await expect(section.locator('.badge-ok', { hasText: 'خریدار' })).toBeVisible();
  expect(await section.innerText()).not.toContain('0912');
});
