import type { PoolClient } from 'pg';
import { ApiError } from './errors.js';
import { verifyPassword, verifyTotp } from './security.js';

export type FinanceCredentials = { adminId: string; adminPassword: string; adminTotp?: string };

/** Lock ordering shared with cancellation: active admin, booking, then money rows. */
export async function financeReauth(client: PoolClient, input: FinanceCredentials) {
  const user = (await client.query<{ password_hash: string; totp_secret: string }>(
    "SELECT password_hash,totp_secret FROM users WHERE id=$1 AND role='admin' AND is_active=true FOR UPDATE", [input.adminId])).rows[0];
  // Session authentication has already required MFA. Password confirms this action.
  // Continue validating codes when an older client explicitly supplies one.
  if (!user || !await verifyPassword(input.adminPassword, user.password_hash)
    || (input.adminTotp !== undefined && !verifyTotp(user.totp_secret, input.adminTotp))) throw new ApiError(400, 'Reauthentication failed');
}

export function financeSimulationEnabled(env: NodeJS.ProcessEnv = process.env) {
  return ['development','test'].includes(env.NODE_ENV ?? '') && env.DEV_FINANCE_SIMULATION === 'true' && env.DEV_BROWSER_MOCK === 'true'
    && env.MOYASAR_LIVE !== 'true' && env.ENABLE_LIVE_BOOKING !== 'true'
    && !env.MOYASAR_SECRET_KEY && !env.MOYASAR_PUBLISHABLE_KEY && !env.MOYASAR_WEBHOOK_SECRET;
}

export function requireFinanceSimulation(provider: string) {
  if (!financeSimulationEnabled() || provider !== 'mock') throw new ApiError(503, 'Finance simulation requires local mock payments; real money execution is disabled');
}
