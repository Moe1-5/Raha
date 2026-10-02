import { buildApp } from './app.js';
import { host, port, validateRuntimeConfiguration } from './config.js';
import { pool } from './db.js';
import { startEmailWorker, validateEmailConfiguration } from './notifications.js';

const app = buildApp();
let stopEmailWorker: () => Promise<void> = async () => {};
let stopping: Promise<void> | undefined;

async function shutdown() {
  stopping ??= (async () => {
    await app.close();
    await stopEmailWorker();
    await pool.end();
  })();
  await stopping;
}

process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });

try {
  validateRuntimeConfiguration();
  validateEmailConfiguration();
  await app.listen({ port, host });
  stopEmailWorker = startEmailWorker(() => app.log.error('Email delivery worker encountered an error'));
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
  await shutdown();
}
