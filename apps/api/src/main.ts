import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { INestApplication } from '@nestjs/common';
import { AppModule } from './app.module';
import { ENV, Env } from './config/env';

export function configureApp(app: INestApplication): void {
  const env = app.get<Env>(ENV);
  app.setGlobalPrefix('api/v1');
  app.enableCors({ origin: env.WEB_ORIGIN.split(','), credentials: false });
  app.enableShutdownHooks();
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  const env = app.get<Env>(ENV);
  await app.listen(env.API_PORT);
  console.log(`API آواژه روی پورت ${env.API_PORT} اجرا شد`);
}

if (require.main === module) bootstrap();
