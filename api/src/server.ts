import { buildApp } from './app.js';
import { port } from './config.js';
import { pool } from './db.js';

const app = buildApp();

async function shutdown() {
  await app.close();
  await pool.end();
}

process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });

try {
  await app.listen({ port, host: '127.0.0.1' });
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
  await shutdown();
}
