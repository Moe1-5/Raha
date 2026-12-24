import { existsSync } from 'node:fs';
import { demoPasswordLoginEnabled, pilotPasswordLoginEnabled } from './demo-environment.js';
import { validateImageStorageConfiguration } from './image-storage-config.js';

if (existsSync('.env')) process.loadEnvFile('.env');

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required. Copy .env.example to .env.');
  return url;
}

export const port = Number(process.env.PORT ?? 4100);
export const isProduction = process.env.NODE_ENV === 'production';
export function serverHost(environment = process.env.NODE_ENV, configuredHost = process.env.HOST): string {
  return configuredHost?.trim() || (environment === 'production' ? '0.0.0.0' : '127.0.0.1');
}
export const host = serverHost();
export const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean);
export const trustedProxyAddresses = (process.env.TRUSTED_PROXY_ADDRESSES ?? '').split(',').map((address) => address.trim()).filter(Boolean);

export function moyasarKeysMatchMode(env: NodeJS.ProcessEnv = process.env): boolean {
  const mode = env.MOYASAR_LIVE === 'true' ? 'live' : 'test';
  return !!env.MOYASAR_SECRET_KEY?.startsWith(`sk_${mode}_`) && env.MOYASAR_SECRET_KEY.length > 8
    && !!env.MOYASAR_PUBLISHABLE_KEY?.startsWith(`pk_${mode}_`) && env.MOYASAR_PUBLISHABLE_KEY.length > 8
    && !!env.MOYASAR_WEBHOOK_SECRET;
}

export function validateRuntimeConfiguration(env: NodeJS.ProcessEnv = process.env): void {
  validateImageStorageConfiguration(env);
  if (env.ENABLE_WHATSAPP_RESERVATIONS === 'true') {
    if (!/^\+[1-9]\d{7,14}$/.test(env.WHATSAPP_RESERVATION_NUMBER || '')) throw new Error('WhatsApp reservations require an international WHATSAPP_RESERVATION_NUMBER');
    if (env.ENABLE_LIVE_BOOKING === 'true' || env.MOYASAR_LIVE === 'true') throw new Error('WhatsApp reservations and live gateway checkout cannot be enabled together');
  }
  if (env.DEV_DEMO_PASSWORD_LOGIN === 'true' && !demoPasswordLoginEnabled(env)) {
    throw new Error('Password-only demo login requires an isolated mock demo and an unexpired private access gate');
  }
  if (env.DEV_WHATSAPP_PILOT_PASSWORD_LOGIN === 'true' && !pilotPasswordLoginEnabled(env)) {
    throw new Error('Password-only pilot login requires the isolated local WhatsApp pilot and an unexpired private access gate');
  }
  const configuredPort = Number(env.PORT ?? 4100);
  if (!Number.isInteger(configuredPort) || configuredPort < 1 || configuredPort > 65535) throw new Error('PORT must be an integer from 1 to 65535');
  for (const origin of (env.ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean)) {
    let url: URL;
    try { url = new URL(origin); } catch { throw new Error('ALLOWED_ORIGINS must contain valid HTTP(S) origins'); }
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) throw new Error('ALLOWED_ORIGINS must contain origins without paths, credentials or trailing slashes');
    if (env.NODE_ENV === 'production' && url.protocol !== 'https:') throw new Error('Production browser origins must use HTTPS');
  }
  if ((env.MOYASAR_SECRET_KEY || env.MOYASAR_PUBLISHABLE_KEY || env.MOYASAR_WEBHOOK_SECRET) && !moyasarKeysMatchMode(env)) {
    throw new Error('Moyasar requires matching test/live secret and publishable keys plus a webhook secret');
  }
  if (env.NODE_ENV !== 'production') return;
  if ((env.TRUSTED_PROXY_ADDRESSES || '').split(',').some(value => ['*', 'true', '0.0.0.0/0', '::/0'].includes(value.trim()))) {
    throw new Error('Production must not trust arbitrary reverse proxies');
  }
  if (env.DEV_DEMO_SEEDING === 'true') throw new Error('Demo seeding must be disabled in production');
  if (env.DEV_FINANCE_SIMULATION === 'true') throw new Error('Finance simulation must be disabled in production');
  if (env.DEV_LOCAL_MAILPIT === 'true') throw new Error('Local review email inbox must be disabled in production');
  if (!env.BOOKING_ACCESS_SECRET || env.BOOKING_ACCESS_SECRET.length < 32) throw new Error('Production requires a private BOOKING_ACCESS_SECRET of at least 32 characters');
  if (env.DEV_BROWSER_MOCK === 'true') throw new Error('Development mock checkout must be disabled in production');
  if (env.ENABLE_LIVE_BOOKING === 'true' && (env.MOYASAR_LIVE !== 'true' || !env.MOYASAR_SECRET_KEY || !env.MOYASAR_PUBLISHABLE_KEY || !env.MOYASAR_WEBHOOK_SECRET)) {
    throw new Error('Live booking requires complete approved Moyasar live configuration');
  }
}
