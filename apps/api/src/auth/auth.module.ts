import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ENV, Env } from '../config/env';
import { AuthController, MeController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { OtpService } from './otp.service';
import { TokenService } from './token.service';
import { ConsoleSmsProvider, SMS_PROVIDER } from './sms/sms.provider';
import { KavenegarSmsProvider } from './sms/kavenegar.provider';

@Module({
  imports: [JwtModule.registerAsync({ inject: [ENV], useFactory: (env: Env) => ({ secret: env.JWT_SECRET }) })],
  controllers: [AuthController, MeController],
  providers: [OtpService, TokenService, AuthGuard, ConsoleSmsProvider, {
    provide: SMS_PROVIDER, inject: [ENV, ConsoleSmsProvider],
    useFactory: (env: Env, consoleSms: ConsoleSmsProvider) => env.SMS_PROVIDER === 'kavenegar'
      ? new KavenegarSmsProvider(env.KAVENEGAR_API_KEY!, env.KAVENEGAR_TEMPLATE!, env.KAVENEGAR_API_BASE)
      : consoleSms,
  }],
  exports: [TokenService, AuthGuard],
})
export class AuthModule {}
