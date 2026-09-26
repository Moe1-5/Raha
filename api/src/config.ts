import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required. Copy .env.example to .env.');
  return url;
}

export const port = Number(process.env.PORT ?? 4100);
export const isProduction = process.env.NODE_ENV === 'production';
export const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean);
