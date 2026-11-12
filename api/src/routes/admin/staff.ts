import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, transaction } from '../../db.js';
import { ApiError } from '../../errors.js';
import { audit } from '../../inventory.js';
import { hashPassword, newTotpSecret } from '../../security.js';
import { consumePublicRateLimit } from '../../rate-limit.js';
import { resetStaffCredentials } from '../../account-credentials.js';
import { pageFields, pageResult } from '../../pagination.js';
import { parse, uuid } from '../../http/validation.js';
import { actor } from '../../http/authentication.js';

export function registerAdminStaffRoutes(app: FastifyInstance): void {
  app.post('/v1/admin/staff/:staffId/reset-credentials', async (request, reply) => {
    const user = await actor(request, 'admin');
    const limit = await consumePublicRateLimit('admin_login', request.ip, 20, 15 * 60);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many authentication attempts. Please try again later.' });
    const accountLimit = await consumePublicRateLimit('credential_reauth', user.id, 10, 15 * 60);
    if (!accountLimit.allowed) return reply.header('Retry-After', String(accountLimit.retryAfterSeconds)).code(429).send({ error: 'Too many credential changes. Please try again later.' });
    const { staffId } = parse(z.object({ staffId: uuid }), request.params);
    const input = parse(z.object({ adminPassword: z.string().min(1).max(200), adminTotp: z.string().regex(/^\d{6}$/).optional(), newPassword: z.string().min(12, 'Team password must contain 12 to 200 characters').max(200, 'Team password must contain 12 to 200 characters'), resetTotp: z.boolean().default(false), note: z.string().trim().min(5).max(2000) }).strict(), request.body);
    reply.header('Cache-Control', 'no-store');
    return resetStaffCredentials({ ...input, adminId: user.id, staffId });
  });

  app.post('/v1/admin/staff', async (request, reply) => {
    const user = await actor(request, 'admin');
    const input = parse(z.object({ email: z.email().max(254), password: z.string().min(16).max(200), fullName: z.string().trim().min(2).max(150).optional(), phone: z.string().trim().min(5).max(40).optional(), hotelIds: z.array(uuid).min(1).max(20) }), request.body);
    const secret = newTotpSecret();
    const passwordHash = await hashPassword(input.password);
    const created = await transaction(async (client) => {
      const result = await client.query<{ id: string }>(
        `INSERT INTO users (email,password_hash,role,totp_secret,full_name,phone) VALUES ($1,$2,'hotel_staff',$3,$4,$5) RETURNING id`,
        [input.email, passwordHash, secret, input.fullName ?? null, input.phone ?? null]);
      for (const hotelId of new Set(input.hotelIds)) await client.query('INSERT INTO user_hotel_assignments (user_id,hotel_id) VALUES ($1,$2)', [result.rows[0]!.id, hotelId]);
      await audit(client, user.id, 'staff.create', 'user', result.rows[0]!.id, { hotelIds: input.hotelIds });
      return result.rows[0]!;
    });
    return reply.code(201).send({ ...created, totpSecret: secret, warning: 'Show this secret to staff securely once; it will not be returned again.' });
  });

  app.get('/v1/admin/staff', async (request) => {
    await actor(request, 'admin');
    const { search, ...page } = parse(z.object({ ...pageFields, search: z.string().trim().max(150).default('') }), request.query);
    const result = await pool.query(`SELECT u.id,u.email,u.full_name AS "fullName",u.phone,u.is_active AS "isActive",u.created_at AS "createdAt",
      COALESCE(array_agg(a.hotel_id) FILTER (WHERE a.hotel_id IS NOT NULL),'{}') AS "hotelIds"
      FROM users u LEFT JOIN user_hotel_assignments a ON a.user_id=u.id
      WHERE u.role='hotel_staff' AND ($3='' OR strpos(lower(u.email),lower($3))>0 OR strpos(lower(u.full_name),lower($3))>0 OR strpos(u.phone,$3)>0 OR strpos(u.id::text,$3)>0)
      GROUP BY u.id ORDER BY u.created_at DESC,u.id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset, search]);
    return pageResult('staff', result.rows, page);
  });

  app.patch('/v1/admin/staff/:staffId', async (request) => {
    const user = await actor(request, 'admin');
    const { staffId } = parse(z.object({ staffId: uuid }), request.params);
    const input = parse(z.object({ isActive: z.boolean().optional(), fullName: z.string().trim().min(2).max(150).optional(), phone: z.string().trim().min(5).max(40).optional() }).strict().refine(value => Object.keys(value).length>0), request.body);
    const { isActive } = input;
    return transaction(async (client) => {
      const changed = await client.query(`UPDATE users SET is_active=COALESCE($2,is_active),full_name=COALESCE($3,full_name),phone=COALESCE($4,phone) WHERE id=$1 AND role='hotel_staff' RETURNING id`, [staffId, isActive ?? null, input.fullName ?? null, input.phone ?? null]);
      if (!changed.rowCount) throw new ApiError(404, 'Staff account not found');
      if (isActive === false) await client.query('DELETE FROM sessions WHERE user_id=$1', [staffId]);
      await audit(client, user.id, isActive === undefined ? 'staff.profile' : 'staff.active', 'user', staffId, { ...(isActive === undefined ? {} : { isActive }), profileUpdated: input.fullName !== undefined || input.phone !== undefined });
      return { id: staffId, isActive };
    });
  });

  app.put('/v1/admin/staff/:staffId/hotels', async (request) => {
    const user = await actor(request, 'admin');
    const { staffId } = parse(z.object({ staffId: uuid }), request.params);
    const { hotelIds } = parse(z.object({ hotelIds: z.array(uuid).min(1).max(20) }), request.body);
    return transaction(async (client) => {
      const staff = await client.query("SELECT id FROM users WHERE id=$1 AND role='hotel_staff' FOR UPDATE", [staffId]);
      if (!staff.rowCount) throw new ApiError(404, 'Staff account not found');
      await client.query('DELETE FROM user_hotel_assignments WHERE user_id=$1', [staffId]);
      for (const hotelId of new Set(hotelIds)) await client.query('INSERT INTO user_hotel_assignments (user_id,hotel_id) VALUES ($1,$2)', [staffId, hotelId]);
      await audit(client, user.id, 'staff.assign_hotels', 'user', staffId, { hotelIds });
      return { id: staffId, hotelIds: [...new Set(hotelIds)] };
    });
  });
}
