import { eq } from 'drizzle-orm';
import { normalizeIranMobile } from '@avajeh/shared';
import { createDb, createPool } from '../db/database';
import { users } from '../db/schema';

/** تعیین نقش ادمین برای یک شماره موبایل: node dist/scripts/make-admin.js 09123456789 [admin|editor|customer] */
async function main() {
  const [rawMobile, role = 'admin'] = process.argv.slice(2);
  const mobile = rawMobile && normalizeIranMobile(rawMobile);
  if (!mobile || !['admin', 'editor', 'customer'].includes(role)) throw new Error('استفاده: make-admin <موبایل> [admin|editor|customer]');
  const pool = createPool(process.env.DATABASE_URL!);
  try {
    const db = createDb(pool);
    const [u] = await db.insert(users).values({ mobile, role: role as 'admin' })
      .onConflictDoUpdate({ target: users.mobile, set: { role: role as 'admin', updatedAt: new Date() } }).returning({ id: users.id });
    const [check] = await db.select({ role: users.role }).from(users).where(eq(users.id, u.id));
    console.log(`نقش ${mobile}: ${check.role}`);
  } finally { await pool.end(); }
}
main().catch((e) => { console.error(e.message); process.exit(1); });
