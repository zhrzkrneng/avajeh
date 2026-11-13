import { Controller, Get, Header, Inject } from '@nestjs/common';
import { ENV, Env } from '../config/env';

/** تنظیمات عمومی که صفحه‌ی راهنما نمایش می‌دهد؛ تا متن راهنما هیچ‌وقت با رفتار واقعی سامانه ناهماهنگ نشود. */
@Controller('public-config')
export class PublicConfigController {
  constructor(@Inject(ENV) private readonly env: Env) {}

  @Get() @Header('Cache-Control', 'public, max-age=300')
  get() { return { maxDownloadDevices: this.env.MAX_DOWNLOAD_DEVICES, offlineLicenseDays: this.env.OFFLINE_LICENSE_DAYS }; }
}
