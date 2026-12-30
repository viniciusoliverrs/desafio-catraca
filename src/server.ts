import { createApp } from './app.js';
import { getConfig } from './config.js';
import { runMigrations } from './db/migrate.js';
import { closePool } from './db/pool.js';
import { runSeed } from './db/seed.js';

async function main(): Promise<void> {
  const config = getConfig();
  await runMigrations();
  await runSeed();

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`Catraca listening on http://localhost:${config.port}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error('Failed to start Catraca:', err);
  process.exit(1);
});
