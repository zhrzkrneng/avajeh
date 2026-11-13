import path from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb, createPool } from './database';
import { seedEssentials } from './seed';

/** اجرای مهاجرت‌ها و داده‌های پایه (طرح‌های اشتراک). */
export async function runMigrations(url: string): Promise<void> {
  const pool = createPool(url);
  try {
    const db = createDb(pool);
    await migrate(db, { migrationsFolder: path.resolve(__dirname, '../../drizzle') });
    await seedEssentials(db);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL تنظیم نشده است');
  runMigrations(url)
    .then(() => console.log('مهاجرت پایگاه داده انجام شد'))
    .catch((e) => { console.error(e); process.exit(1); });
}
