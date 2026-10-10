import type { FastifyInstance } from 'fastify';
import { pool } from '../db.js';

export function registerHealthRoutes(app: FastifyInstance): void {
  app.get('/health', async () => {
    await pool.query('SELECT 1');
    return { ok: true };
  });
}
