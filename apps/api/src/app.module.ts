import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import { ENV, Env, loadEnv } from './config/env';
import { RATE_LIMITER, RateLimiter } from './common/rate-limiter';
import { DB, PG_POOL, createDb, createPool } from './db/database';
import { AuthModule } from './auth/auth.module';
import { HealthController } from './health/health.controller';
import { PublicConfigController } from './health/public-config.controller';
import { PlansController } from './plans/plans.controller';
import { CatalogModule } from './catalog/catalog.module';
import { CommerceModule } from './commerce/commerce.module';
import { MediaModule } from './media/media.module';
import { AdminModule } from './admin/admin.module';
import { ReviewsModule } from './reviews/reviews.module';

@Global()
@Module({
  providers: [
    { provide: ENV, useFactory: () => loadEnv() },
    { provide: PG_POOL, inject: [ENV], useFactory: (env: Env) => createPool(env.DATABASE_URL) },
    { provide: DB, inject: [PG_POOL], useFactory: (pool: Pool) => createDb(pool) },
    { provide: RATE_LIMITER, useValue: new RateLimiter() },
  ],
  exports: [ENV, PG_POOL, DB, RATE_LIMITER],
})
class CoreModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}
  async onApplicationShutdown() { await this.pool.end(); }
}

@Module({
  imports: [CoreModule, AuthModule, CatalogModule, CommerceModule, MediaModule, AdminModule, ReviewsModule],
  controllers: [HealthController, PlansController, PublicConfigController],
})
export class AppModule {}
