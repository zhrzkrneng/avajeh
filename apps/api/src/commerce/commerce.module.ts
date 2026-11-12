import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ENV, Env } from '../config/env';
import { AccessService } from './access.service';
import { CartService } from './cart.service';
import { CheckoutService } from './checkout.service';
import { SubscriptionService } from './subscription.service';
import { DevGateway, PAYMENT_GATEWAY } from './gateway';
import { ZarinpalGateway } from './zarinpal.gateway';
import { AdminCouponsController, CartController, MyCommerceController, PaymentsController, SubscriptionsController } from './commerce.controllers';

@Module({
  imports: [AuthModule, CatalogModule],
  controllers: [CartController, SubscriptionsController, MyCommerceController, PaymentsController, AdminCouponsController],
  providers: [
    AccessService, CartService, CheckoutService, SubscriptionService,
    {
      provide: PAYMENT_GATEWAY, inject: [ENV],
      useFactory: (env: Env) => env.PAYMENT_GATEWAY === 'zarinpal'
        ? new ZarinpalGateway(env.ZARINPAL_MERCHANT_ID!, env.ZARINPAL_API_BASE ?? (env.ZARINPAL_SANDBOX ? 'https://sandbox.zarinpal.com' : 'https://payment.zarinpal.com'))
        : new DevGateway(env.JWT_SECRET + ':pay', env.API_PUBLIC_URL),
    },
  ],
  exports: [AccessService],
})
export class CommerceModule {}
