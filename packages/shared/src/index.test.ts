import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatToman, normalizeIranMobile, toLatinDigits, toPersianDigits } from './index';

test('ارقام فارسی و لاتین', () => {
  assert.equal(toPersianDigits('2025'), '۲۰۲۵');
  assert.equal(toLatinDigits('۰۹۱۲'), '0912');
  assert.equal(toLatinDigits('٠٩١٢'), '0912');
});

test('قالب‌بندی تومان', () => {
  assert.equal(formatToman(150000), '۱۵۰٬۰۰۰');
  assert.equal(formatToman(2000000), '۲٬۰۰۰٬۰۰۰');
  assert.equal(formatToman(0), '۰');
  assert.equal(formatToman(-50000), '−۵۰٬۰۰۰');
});

test('نرمال‌سازی موبایل', () => {
  assert.equal(normalizeIranMobile('09123456789'), '09123456789');
  assert.equal(normalizeIranMobile('۰۹۱۲ ۳۴۵ ۶۷۸۹'), '09123456789');
  assert.equal(normalizeIranMobile('+989123456789'), '09123456789');
  assert.equal(normalizeIranMobile('00989123456789'), '09123456789');
  assert.equal(normalizeIranMobile('9123456789'), '09123456789');
  assert.equal(normalizeIranMobile('0912345678'), null);
  assert.equal(normalizeIranMobile('08123456789'), null);
  assert.equal(normalizeIranMobile('abc'), null);
});

import { applyDiscount } from './index';
test('اعمال تخفیف', () => {
  assert.equal(applyDiscount(150000, 20), 120000);
  assert.equal(applyDiscount(99999, 0), 99999);
  assert.equal(applyDiscount(100000, 100), 0);
  assert.equal(applyDiscount(100000, 150), 0);
});
