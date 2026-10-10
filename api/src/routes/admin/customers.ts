import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, transaction } from '../../db.js';
import { ApiError } from '../../errors.js';
import { audit } from '../../inventory.js';
import { pageFields, pageResult } from '../../pagination.js';
import { parse, uuid } from '../../http/validation.js';
import { actor } from '../../http/authentication.js';

export function registerAdminCustomersRoutes(app: FastifyInstance): void {
  app.get('/v1/admin/customers', async request => {
    await actor(request, 'admin');
    const { search, ...page } = parse(z.object({ ...pageFields, search: z.string().trim().max(150).default('') }), request.query);
    const result = await pool.query(`SELECT c.id,c.email,c.is_active AS "isActive",c.created_at AS "createdAt",
      COALESCE(c.full_name,latest.guest_name) AS "fullName",COALESCE(c.phone,latest.guest_phone) AS phone,latest.check_in AS "lastCheckIn",
      CASE WHEN c.full_name IS NOT NULL AND c.phone IS NOT NULL THEN 'profile' ELSE 'booking' END AS "contactSource",
      (SELECT count(*)::integer FROM bookings b WHERE b.customer_id=c.id) AS "bookingCount"
      FROM customer_accounts c LEFT JOIN LATERAL (
        SELECT guest_name,guest_phone,check_in FROM bookings WHERE customer_id=c.id ORDER BY created_at DESC,id DESC LIMIT 1
      ) latest ON true
      WHERE $3='' OR strpos(lower(c.email),lower($3))>0 OR strpos(c.id::text,$3)>0
        OR strpos(lower(c.full_name),lower($3))>0 OR strpos(c.phone,$3)>0
        OR EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id=c.id AND
          (strpos(lower(b.guest_name),lower($3))>0 OR strpos(b.guest_phone,$3)>0))
      ORDER BY c.created_at DESC,c.id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset, search]);
    return pageResult('customers', result.rows, page);
  });

  app.patch('/v1/admin/customers/:customerId', async request => {
    const user = await actor(request, 'admin');
    const { customerId } = parse(z.object({ customerId: uuid }), request.params);
    const { isActive } = parse(z.object({ isActive: z.boolean() }), request.body);
    return transaction(async client => {
      const identity = await client.query<{ email: string }>('SELECT email FROM customer_accounts WHERE id=$1', [customerId]);
      if (!identity.rows[0]) throw new ApiError(404, 'Customer not found');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,5))', [identity.rows[0].email.toLowerCase()]);
      const changed = await client.query<{ email: string }>('UPDATE customer_accounts SET is_active=$2 WHERE id=$1 RETURNING id,email', [customerId, isActive]);
      if (!changed.rowCount) throw new ApiError(404, 'Customer not found');
      if (!isActive) {
        await client.query('UPDATE customer_password_resets SET consumed_at=now() WHERE customer_id=$1 AND consumed_at IS NULL', [customerId]);
        await client.query('DELETE FROM customer_sessions WHERE customer_id=$1', [customerId]);
        await client.query('UPDATE customer_access_challenges SET consumed_at=now() WHERE email=lower($1) AND consumed_at IS NULL', [changed.rows[0]!.email]);
        await client.query(`UPDATE email_outbox SET state='failed',encrypted_payload=NULL,lease_token=NULL,last_error_code='ACCOUNT_DISABLED'
          WHERE (kind='customer_access' OR (kind='account_security' AND deduplication_key LIKE 'customer-password-reset:%')) AND recipient=lower($1) AND state<>'sent'`, [changed.rows[0]!.email]);
      }
      await audit(client, user.id, 'customer.active', 'customer', customerId, { isActive });
      return { id: customerId, isActive };
    });
  });
}
