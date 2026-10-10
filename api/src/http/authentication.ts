import { type FastifyRequest } from 'fastify';
import { pool } from '../db.js';
import { ApiError } from '../errors.js';
import { tokenHash } from '../security.js';

export type Actor = { id: string; email: string; role: 'admin' | 'hotel_staff' };

export async function actor(request: FastifyRequest, role?: Actor['role']): Promise<Actor> {
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) throw new ApiError(401, 'Authentication required');
  const token = authorization.slice(7);
  if (token.length < 32 || token.length > 256) throw new ApiError(401, 'Invalid session');
  const result = await pool.query<Actor>(
    `SELECT u.id,u.email,u.role FROM sessions s JOIN users u ON u.id=s.user_id
       WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active=true`, [tokenHash(token)]);
  const user = result.rows[0];
  if (!user) throw new ApiError(401, 'Invalid or expired session');
  if (role && user.role !== role) throw new ApiError(403, 'Insufficient permissions');
  return user;
}

export async function assigned(actorId: string, hotelId: string): Promise<void> {
  const found = await pool.query('SELECT 1 FROM user_hotel_assignments WHERE user_id=$1 AND hotel_id=$2', [actorId, hotelId]);
  if (!found.rowCount) throw new ApiError(403, 'Hotel is not assigned to this account');
}
