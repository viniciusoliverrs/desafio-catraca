import { runMigrations } from '../../src/db/migrate.js';
import { closePool, getPool } from '../../src/db/pool.js';
import { runSeed } from '../../src/db/seed.js';

export async function resetDatabase(): Promise<void> {
  await runMigrations();
  const pool = getPool();
  // Truncate existing domain tables if they exist
  const tablesResult = await pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables
     WHERE schemaname = 'public'
       AND tablename IN ('tickets', 'events', 'sessions', 'users')`,
  );
  const existing = tablesResult.rows.map((r) => r.tablename);
  if (existing.length > 0) {
    await pool.query(`TRUNCATE ${existing.join(', ')} RESTART IDENTITY CASCADE`);
  }
  await runSeed();
}

export async function teardownDatabase(): Promise<void> {
  await closePool();
}
