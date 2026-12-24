import { isAbsolute, resolve } from 'node:path';

export type ImageStorageProvider = 'filesystem' | 'r2';
export type R2ImageConfiguration = { endpoint: string; bucket: string; prefix: string; accessKeyId: string; secretAccessKey: string };

export function imageStorageProvider(env: NodeJS.ProcessEnv = process.env): ImageStorageProvider {
  const provider = env.IMAGE_STORAGE_PROVIDER || 'filesystem';
  if (provider !== 'filesystem' && provider !== 'r2') throw new Error('IMAGE_STORAGE_PROVIDER must be filesystem or r2');
  return provider;
}

export function filesystemImageDirectory(env: NodeJS.ProcessEnv = process.env): string {
  if (env.IMAGE_UPLOAD_DIR && !isAbsolute(env.IMAGE_UPLOAD_DIR)) throw new Error('IMAGE_UPLOAD_DIR must be absolute');
  if (!env.IMAGE_UPLOAD_DIR && env.NODE_ENV === 'production') throw new Error('Filesystem images require persistent IMAGE_UPLOAD_DIR');
  return env.IMAGE_UPLOAD_DIR || resolve(process.cwd(), 'uploads');
}

export function r2ImageConfiguration(env: NodeJS.ProcessEnv = process.env): R2ImageConfiguration {
  let url: URL;
  try { url = new URL(env.R2_ENDPOINT || ''); } catch { throw new Error('R2_ENDPOINT must be the HTTPS Cloudflare R2 S3 endpoint'); }
  if (url.protocol !== 'https:' || !/^[a-f0-9]{32}(?:\.(?:eu|us|fedramp))?\.r2\.cloudflarestorage\.com$/.test(url.hostname)
    || url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('R2_ENDPOINT must be the HTTPS Cloudflare R2 S3 endpoint without bucket, credentials or query');
  }
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(env.R2_BUCKET || '')) throw new Error('R2_BUCKET must be a valid bucket name');
  const prefix = env.R2_IMAGE_PREFIX || 'raha/images';
  if (prefix.length > 160 || !prefix.split('/').every(part => /^[a-zA-Z0-9_-]+$/.test(part))) {
    throw new Error('R2_IMAGE_PREFIX must contain non-empty letters, digits, hyphen or underscore path segments');
  }
  if (!/^[^\s]{16,256}$/.test(env.R2_ACCESS_KEY_ID || '')) throw new Error('R2_ACCESS_KEY_ID is required for R2 storage');
  if (!/^[^\s]{32,256}$/.test(env.R2_SECRET_ACCESS_KEY || '')) throw new Error('R2_SECRET_ACCESS_KEY is required for R2 storage');
  return { endpoint: url.origin, bucket: env.R2_BUCKET!, prefix, accessKeyId: env.R2_ACCESS_KEY_ID!, secretAccessKey: env.R2_SECRET_ACCESS_KEY! };
}

export function validateImageStorageConfiguration(env: NodeJS.ProcessEnv = process.env): void {
  if (imageStorageProvider(env) === 'r2') r2ImageConfiguration(env);
  else if (env.IMAGE_UPLOAD_DIR && !isAbsolute(env.IMAGE_UPLOAD_DIR)) throw new Error('IMAGE_UPLOAD_DIR must be absolute');
}
