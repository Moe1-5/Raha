import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool } from '../../db.js';
import { pageFields, pageResult } from '../../pagination.js';
import { parse } from '../../http/validation.js';
import { actor } from '../../http/authentication.js';

export function registerAdminAuditRoutes(app: FastifyInstance): void {
  app.get('/v1/admin/audit', async (request) => {
    await actor(request, 'admin');
    const page = parse(z.object({ ...pageFields, limit: pageFields.limit.default(50) }), request.query);
    const result = await pool.query(`SELECT a.id,a.action,a.target_type AS "targetType",a.target_id AS "targetId",
      a.details,a.created_at AS "createdAt",u.email AS "actorEmail"
      FROM audit_events a LEFT JOIN users u ON u.id=a.actor_user_id ORDER BY a.id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset]);
    return pageResult('events', result.rows, page);
  });
}
