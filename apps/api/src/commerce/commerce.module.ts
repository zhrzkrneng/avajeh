import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ENV, Env, publicBase } from '../config/env';
import { AccessService } from './access.service';
import { CartService } from './cart.service';
import { CheckoutService } from './checkout.service';
import { SubscriptionService } from './subscription.service';
import { DevGateway, PAYMENT_GATEWAY } from './gateway';
import { ZarinpalGateway } from './zarinpal.gateway';
import { AdminCouponsController, AdminStoreController, CartController, MyCommerceController, PaymentsController, StoreBillingController, SubscriptionsController } from './commerce.controllers';
import { StoreBillingService } from './store.service';
import { BazaarValidator, MyketValidator, STORE_VALIDATORS, StoreValidators } from './store-validators';

@Module({
  imports: [AuthModule, CatalogModule],
  controllers: [CartController, SubscriptionsController, MyCommerceController, PaymentsController, AdminCouponsController, StoreBillingController, AdminStoreController],
  providers: [
    AccessService, CartService, CheckoutService, SubscriptionService, StoreBillingService,
    {
      // هر فروشگاه فقط وقتی فعال است که توکن API سرورش تنظیم شده باشد
      provide: STORE_VALIDATORS, inject: [ENV],
      useFactory: (env: Env): StoreValidators => ({
        ...(env.BAZAAR_API_TOKEN ? { bazaar: new BazaarValidator({ base: env.BAZAAR_API_BASE, packageName: env.ANDROID_PACKAGE, token: env.BAZAAR_API_TOKEN, header: env.BAZAAR_AUTH_HEADER }) } : {}),
        ...(env.MYKET_ACCESS_TOKEN ? { myket: new MyketValidator({ base: env.MYKET_API_BASE, packageName: env.ANDROID_PACKAGE, token: env.MYKET_ACCESS_TOKEN }) } : {}),
      }),
    },
    {
      provide: PAYMENT_GATEWAY, inject: [ENV],
      useFactory: (env: Env) => env.PAYMENT_GATEWAY === 'zarinpal'
        ? new ZarinpalGateway(env.ZARINPAL_MERCHANT_ID!, env.ZARINPAL_API_BASE ?? (env.ZARINPAL_SANDBOX ? 'https://sandbox.zarinpal.com' : 'https://payment.zarinpal.com'))
        : new DevGateway(env.JWT_SECRET + ':pay', publicBase(env)),
    },
  ],
  exports: [AccessService, CheckoutService, SubscriptionService, CartService, StoreBillingService],
})
export class CommerceModule {}
