import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { StorageService } from './storage/storage.service';
import { PayloadTooLargeFilter } from './common/http-error.filter';
import { AppModule } from './app.module';
import { ENV, Env } from './config/env';
import { RATE_LIMITER, RateLimiter, tooMany } from './common/rate-limiter';
import type { NextFunction, Request, Response } from 'express';

/** مسیرهایی که در سقف عمومی شمرده نمی‌شوند: تکه‌های پخش و دانلود (با لینک امضاشده محافظت می‌شوند)، فایل‌های عمومی، بررسی سلامت */
const UNLIMITED = /^\/api\/v1\/(stream\/|files\/|health$)/;

export function configureApp(app: INestApplication): void {
  const env = app.get<Env>(ENV);
  const express = app as NestExpressApplication;
  // پشت Caddy: IP واقعی کاربر از X-Forwarded-For (فقط به تعداد پروکسی‌های مورد اعتماد)
  express.set('trust proxy', env.TRUST_PROXY);
  app.setGlobalPrefix('api/v1');
  // credentials برای کوکی توکن بازیابی وب؛ فقط مبدأهای مشخص پذیرفته می‌شوند
  app.enableCors({ origin: env.WEB_ORIGIN.split(','), credentials: true });
  const limiter = app.get<RateLimiter>(RATE_LIMITER);
  express.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'OPTIONS' || UNLIMITED.test(req.path)) return next();
    const r = limiter.hit(`api:${req.ip}`, env.RATE_LIMIT_API_PER_MIN, 60_000);
    if (r.ok) return next();
    res.setHeader('Retry-After', String(r.retryAfter));
    res.status(429).json(tooMany(r.retryAfter));
  });
  app.enableShutdownHooks();
  app.useGlobalFilters(new PayloadTooLargeFilter());
  // فقط جلدها عمومی‌اند؛ پوشه‌ی private هرگز سرو نمی‌شود
  (app as NestExpressApplication).useStaticAssets(app.get(StorageService).coversDir, { prefix: '/api/v1/files/covers/', maxAge: '30d', immutable: true, index: false, dotfiles: 'deny' });
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  const env = app.get<Env>(ENV);
  await app.listen(env.API_PORT);
  console.log(`API آواژه روی پورت ${env.API_PORT} اجرا شد`);
}

if (require.main === module) bootstrap();
