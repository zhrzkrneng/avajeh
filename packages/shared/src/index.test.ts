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

import { formatDuration, formatSize } from './index';
test('مدت و حجم', () => {
  assert.equal(formatDuration(22320), '۶ ساعت و ۱۲ دقیقه');
  assert.equal(formatDuration(3120), '۵۲ دقیقه');
  assert.equal(formatDuration(7200), '۲ ساعت');
  assert.equal(formatDuration(45), '۴۵ ثانیه');
  assert.equal(formatDuration(null), '—');
  assert.equal(formatSize(340 * 1024 * 1024), '۳۴۰ مگابایت');
  assert.equal(formatSize(1.2 * 1024 ** 3), '۱٫۲ گیگابایت');
  assert.equal(formatSize(12348), '۱۲ کیلوبایت');
});

import { addMonths } from './index';
test('افزودن ماه', () => {
  assert.equal(addMonths(new Date('2026-01-31T10:00:00Z'), 1).toISOString(), '2026-02-28T10:00:00.000Z');
  assert.equal(addMonths(new Date('2028-01-31T00:00:00Z'), 1).toISOString(), '2028-02-29T00:00:00.000Z');
  assert.equal(addMonths(new Date('2026-11-12T08:00:00Z'), 12).toISOString(), '2027-11-12T08:00:00.000Z');
  assert.equal(addMonths(new Date('2026-08-31T00:00:00Z'), 6).toISOString(), '2027-02-28T00:00:00.000Z');
});

import { maskMobile, watermarkText } from './index';
test('پوشاندن شماره برای واترمارک', () => {
  assert.equal(maskMobile('09125550001'), '۰۹۱۲***۰۰۰۱');
  assert.equal(maskMobile('+989125550001'), '۰۹۱۲***۰۰۰۱');
  assert.equal(watermarkText('09121234567'), 'آواژه · \u2066۰۹۱۲***۴۵۶۷\u2069');
});
