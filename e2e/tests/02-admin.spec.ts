import { test, expect } from '@playwright/test';
import { MOBILES, state, uiLogin } from './helpers.ts';

test('پنل ادمین: داشبورد فروش امروز، سفارش و کاربر', async ({ page }) => {
  const s = state();
  await uiLogin(page, MOBILES.admin, '/admin');
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'داشبورد' })).toBeVisible();
  await expect(page.locator('.stat').first()).toContainText('۱۰۰٬۰۰۰');
  await page.goto('/admin/orders');
  await expect(page.locator('table tbody tr')).toHaveCount(1);
  await page.locator('table tbody tr').first().click();
  await expect(page.getByText(s.title)).toBeVisible();
  await expect(page.getByText('موفق').first()).toBeVisible();
  await page.goto('/admin/users');
  await page.locator('#uq').fill(MOBILES.buyer.slice(-4));
  await expect(page.locator('table tbody tr')).toHaveCount(1);
});

test('بازدیدکننده‌ی واردنشده به پنل و API مدیر دسترسی ندارد', async ({ page, request }) => {
  // مشتری عادی به مسیرهای مدیر دسترسی ندارد
  const r = await request.get('http://localhost:4100/api/v1/admin/dashboard');
  expect(r.status()).toBe(401);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login/);
});
