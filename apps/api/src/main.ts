import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { StorageService } from './storage/storage.service';
import { PayloadTooLargeFilter } from './common/http-error.filter';
import { AppModule } from './app.module';
import { ENV, Env } from './config/env';

export function configureApp(app: INestApplication): void {
  const env = app.get<Env>(ENV);
  app.setGlobalPrefix('api/v1');
  app.enableCors({ origin: env.WEB_ORIGIN.split(','), credentials: false });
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
