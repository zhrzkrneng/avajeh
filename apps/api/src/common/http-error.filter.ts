import { ArgumentsHost, Catch, ExceptionFilter, HttpException, PayloadTooLargeException } from '@nestjs/common';
import { Response } from 'express';

/** ترجمه‌ی خطاهای داخلی کتابخانه‌ها (مثل حجم زیاد فایل) به پیام فارسی. */
@Catch(PayloadTooLargeException)
export class PayloadTooLargeFilter implements ExceptionFilter {
  catch(_e: HttpException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(413).json({ message: 'حجم فایل بیش از حد مجاز است' });
  }
}
