import { BadRequestException, PipeTransform } from '@nestjs/common';
import { ZodSchema } from 'zod';

/** اعتبارسنجی بدنه‌ی درخواست با zod؛ پیام خطا به فارسی برمی‌گردد. */
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodSchema<T>) {}
  transform(value: unknown): T {
    const r = this.schema.safeParse(value);
    if (!r.success) throw new BadRequestException({ message: r.error.issues[0]?.message ?? 'درخواست نامعتبر است' });
    return r.data;
  }
}
