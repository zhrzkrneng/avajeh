import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@avajeh/shared'],
  poweredByHeader: false,
  // خروجی مستقل برای Docker: فقط فایل‌های لازم برای اجرا (بدون node_modules کامل)
  output: 'standalone',
  outputFileTracingRoot: root,
};
export default nextConfig;
