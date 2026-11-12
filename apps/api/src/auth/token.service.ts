import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { DB, Database } from '../db/database';
import { sessions, users } from '../db/schema';

export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_DAYS = 30;

export interface AuthUser { id: string; role: 'customer' | 'editor' | 'admin' }
export interface TokenPair { accessToken: string; refreshToken: string; expiresIn: number }

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

@Injectable()
export class TokenService {
  constructor(@Inject(DB) private readonly db: Database, private readonly jwt: JwtService) {}

  private sign(user: AuthUser): string {
    return this.jwt.sign({ sub: user.id, role: user.role }, { expiresIn: ACCESS_TTL_SECONDS });
  }

  /** توکن بازیابی به شکل «شناسه‌ی نشست.راز» است؛ فقط هش راز در پایگاه داده ذخیره می‌شود. */
  async issue(user: AuthUser, userAgent?: string): Promise<TokenPair> {
    const secret = randomBytes(32).toString('base64url');
    const [s] = await this.db.insert(sessions).values({
      userId: user.id, refreshHash: sha(secret), userAgent: userAgent?.slice(0, 300),
      expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * 86400_000),
    }).returning({ id: sessions.id });
    return { accessToken: this.sign(user), refreshToken: `${s.id}.${secret}`, expiresIn: ACCESS_TTL_SECONDS };
  }

  private async findSession(refreshToken: string) {
    const [id, secret] = refreshToken.split('.');
    if (!id || !secret || !/^[0-9a-f-]{36}$/.test(id)) throw new UnauthorizedException({ message: 'نشست نامعتبر است' });
    const [row] = await this.db.select({ s: sessions, role: users.role }).from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.id, id), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date()))).limit(1);
    if (!row) throw new UnauthorizedException({ message: 'نشست منقضی شده است؛ دوباره وارد شوید' });
    const ok = timingSafeEqual(Buffer.from(row.s.refreshHash, 'hex'), Buffer.from(sha(secret), 'hex'));
    if (!ok) {
      // استفاده‌ی دوباره از توکن قدیمی = احتمال سرقت؛ نشست باطل می‌شود
      await this.db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, id));
      throw new UnauthorizedException({ message: 'نشست نامعتبر است؛ دوباره وارد شوید' });
    }
    return row;
  }

  /** چرخش توکن: راز قبلی بی‌اعتبار می‌شود. */
  async refresh(refreshToken: string): Promise<TokenPair> {
    const row = await this.findSession(refreshToken);
    const secret = randomBytes(32).toString('base64url');
    await this.db.update(sessions).set({ refreshHash: sha(secret) }).where(eq(sessions.id, row.s.id));
    return { accessToken: this.sign({ id: row.s.userId, role: row.role }), refreshToken: `${row.s.id}.${secret}`, expiresIn: ACCESS_TTL_SECONDS };
  }

  async revoke(refreshToken: string): Promise<void> {
    const row = await this.findSession(refreshToken);
    await this.db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, row.s.id));
  }

  verifyAccess(token: string): AuthUser {
    try {
      const p = this.jwt.verify<{ sub: string; role: AuthUser['role'] }>(token);
      return { id: p.sub, role: p.role };
    } catch {
      throw new UnauthorizedException({ message: 'لطفاً دوباره وارد شوید' });
    }
  }
}
