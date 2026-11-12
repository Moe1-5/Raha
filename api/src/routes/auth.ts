import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, transaction } from '../db.js';
import { ApiError } from '../errors.js';
import { randomToken, tokenHash, verifyPassword, verifyTotp } from '../security.js';
import { consumePublicRateLimit } from '../rate-limit.js';
import { changeAccountPassword } from '../account-credentials.js';
import { parse } from '../http/validation.js';
import { actor, type Actor } from '../http/authentication.js';

export function registerAuthRoutes(app: FastifyInstance): void {
  app.post('/v1/auth/login', async (request, reply) => {
    const input = parse(z.object({ email: z.email().max(254), password: z.string().min(1), totp: z.string().regex(/^\d{6}$/) }), request.body);
    const networkLimit = await consumePublicRateLimit('admin_login', `legacy-login-v2:${request.ip}`, 20, 5 * 60);
    if (!networkLimit.allowed) return reply.header('Retry-After', String(networkLimit.retryAfterSeconds)).code(429)
      .send({ error: `Too many login attempts from this network. Try again in ${networkLimit.retryAfterSeconds} seconds.` });
    const subjectHash = tokenHash(`legacy-login-v2:${input.email.trim().toLowerCase()}`);
    const attempts = await pool.query<{ attempts: number; retry_after_seconds: number }>(`INSERT INTO auth_rate_limits (subject_hash,attempts,window_end)
      VALUES ($1,1,now() + interval '5 minutes') ON CONFLICT (subject_hash) DO UPDATE SET
      attempts=CASE WHEN auth_rate_limits.window_end<=now() THEN 1 ELSE LEAST(auth_rate_limits.attempts+1,11) END,
      window_end=CASE WHEN auth_rate_limits.window_end<=now() THEN now() + interval '5 minutes' ELSE auth_rate_limits.window_end END
      RETURNING attempts,GREATEST(1,CEIL(EXTRACT(EPOCH FROM window_end-now())))::integer AS retry_after_seconds`, [subjectHash]);
    if (attempts.rows[0]!.attempts > 10) return reply.header('Retry-After', String(attempts.rows[0]!.retry_after_seconds)).code(429)
      .send({ error: 'Too many login attempts. Try again later.' });
    // Serialize session creation with password/TOTP resets so old credentials
    // cannot issue a new session after a concurrent reset has committed.
    reply.header('Cache-Control', 'no-store');
    return transaction(async client => {
      const user = await client.query<{ id: string; email: string; role: Actor['role']; password_hash: string; totp_secret: string }>(
        `SELECT id,email,role,password_hash,totp_secret FROM users WHERE lower(email)=lower($1) AND is_active=true FOR UPDATE`, [input.email]);
      const found = user.rows[0];
      // Password check still runs for unknown users to reduce account enumeration by timing.
      const fallbackHash = 'scrypt:00000000000000000000000000000000:' + '0'.repeat(128);
      const passwordOk = await verifyPassword(input.password, found?.password_hash ?? fallbackHash);
      if (!found || !passwordOk || !verifyTotp(found.totp_secret, input.totp)) throw new ApiError(401, 'Invalid credentials');
      await client.query('DELETE FROM auth_rate_limits WHERE subject_hash=$1', [subjectHash]);
      const token = randomToken();
      await client.query('INSERT INTO sessions (user_id,token_hash,expires_at) VALUES ($1,$2,now() + interval \'8 hours\')', [found.id, tokenHash(token)]);
      return { token, expiresInSeconds: 28800, user: { id: found.id, email: found.email, role: found.role } };
    });
  });

  app.get('/v1/auth/me', async (request) => ({ user: await actor(request) }));

  app.post('/v1/auth/logout', async (request) => {
    await actor(request);
    await pool.query('DELETE FROM sessions WHERE token_hash=$1', [tokenHash(request.headers.authorization!.slice(7))]);
    return { ok: true };
  });

  app.post('/v1/auth/password', async (request, reply) => {
    const user = await actor(request);
    const limit = await consumePublicRateLimit('admin_login', request.ip, 20, 15 * 60);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many authentication attempts. Please try again later.' });
    const accountLimit = await consumePublicRateLimit('credential_reauth', user.id, 10, 15 * 60);
    if (!accountLimit.allowed) return reply.header('Retry-After', String(accountLimit.retryAfterSeconds)).code(429).send({ error: 'Too many credential changes. Please try again later.' });
    const input = parse(z.object({ currentPassword: z.string().min(1).max(200), totp: z.string().regex(/^\d{6}$/).optional(), newPassword: z.string().min(12, 'Team password must contain 12 to 200 characters').max(200, 'Team password must contain 12 to 200 characters') }).strict(), request.body);
    reply.header('Cache-Control', 'no-store');
    return changeAccountPassword(user.id, input.currentPassword, input.totp, input.newPassword);
  });
}
