import { isAbsolute } from 'node:path';
import { validateRuntimeConfiguration } from './config.js';
import { imageStorageProvider, r2ImageConfiguration } from './image-storage-config.js';

export type ReadinessIssue = { check: string; message: string };
/** Configuration-only checks. Never connects, charges, sends email, or prints values. */
export function productionReadiness(env: NodeJS.ProcessEnv, launch = false): ReadinessIssue[] {
  const issues: ReadinessIssue[] = [];
  const require = (valid: unknown, check: string, message: string) => { if (!valid) issues.push({ check, message }); };
  require(env.NODE_ENV === 'production', 'environment', 'NODE_ENV must be production.');
  try { validateRuntimeConfiguration(env); }
  catch { issues.push({ check: 'runtime', message: 'Runtime configuration is invalid; check origins, secrets, payment mode and disabled demo flags.' }); }
  let db: URL | undefined;
  try { db = new URL(env.DATABASE_URL || ''); } catch { /* Report only names, never credentials. */ }
  let databasePassword = '';
  try { databasePassword = decodeURIComponent(db?.password || ''); } catch { db = undefined; }
  require(db && ['postgres:', 'postgresql:'].includes(db.protocol) && db.hostname && db.username && db.pathname.length > 1,
    'database', 'Configure a dedicated PostgreSQL DATABASE_URL.');
  require(db && !/(demo|review|test)/i.test(db.pathname) && !['raha-local-only', 'postgres', 'password'].includes(databasePassword),
    'database-isolation', 'Do not use a demo/review/test database or known sample database password.');
  require(env.ALLOWED_ORIGINS?.split(',').some(value => value.trim()), 'origins', 'Configure exact approved HTTPS frontend origins.');
  if (launch || env.PUBLIC_SITE_URL) {
    let site: URL | undefined;
    try { site = new URL(env.PUBLIC_SITE_URL || ''); } catch { /* No private settings in errors. */ }
    require(site && site.protocol === 'https:' && !site.username && !site.password && site.pathname === '/' && !site.search && !site.hash
      && !/^(localhost|127(?:\.\d{1,3}){3}|\[::1\])$/i.test(site.hostname) && !site.hostname.endsWith('.trycloudflare.com')
      && env.ALLOWED_ORIGINS?.split(',').some(value => value.trim() === site!.origin),
    'public-site', 'Configure a permanent HTTPS PUBLIC_SITE_URL matching an approved frontend origin for hotel check-in links.');
  }
  try {
    if (imageStorageProvider(env) === 'r2') r2ImageConfiguration(env);
    else require(env.IMAGE_UPLOAD_DIR && isAbsolute(env.IMAGE_UPLOAD_DIR), 'images', 'Configure an absolute IMAGE_UPLOAD_DIR on persistent storage.');
  } catch { issues.push({ check: 'images', message: 'Configure valid IMAGE_STORAGE_PROVIDER settings and complete private R2 credentials when selected.' }); }
  require(!env.TRUSTED_PROXY_ADDRESSES?.split(',').some(value => ['*', 'true', '0.0.0.0/0', '::/0'].includes(value.trim())),
    'proxy', 'Trust only the actual hosting proxy addresses, never every proxy.');
  for (const key of ['DEV_DEMO_PASSWORD_LOGIN', 'DEV_WHATSAPP_PILOT_PASSWORD_LOGIN', 'DEV_DEMO_SEEDING', 'DEV_BROWSER_MOCK', 'DEV_FINANCE_SIMULATION', 'DEV_LOCAL_MAILPIT', 'SMTP_INSECURE_LOCAL']) {
    require(!env[key] || env[key] === 'false', key, `${key} must be false or unset.`);
  }
  for (const key of ['ADMIN_PASSWORD', 'ADMIN_RECOVERY_CONFIRM_EMAIL', 'REVIEW_ADMIN_PASSWORD', 'REVIEW_STAFF_PASSWORD', 'DEMO_ADMIN_PASSWORD', 'DEMO_STAFF_PASSWORD', 'DEMO_CUSTOMER_PASSWORD', 'DEMO_GATE_PASSWORD']) {
    require(!env[key], key, `Remove ${key} from the running production service.`);
  }
  require(env.SMTP_HOST && !/^(mailpit|localhost|127\.0\.0\.1|::1)$/i.test(env.SMTP_HOST), 'email-host', 'Configure the real transactional email provider.');
  require(env.EMAIL_FROM && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.EMAIL_FROM) && !/@.*(?:example\.(?:com|invalid)|localhost)$/i.test(env.EMAIL_FROM),
    'email-sender', 'Configure the provider-approved real sender address.');
  require(/^[a-f0-9]{64}$/i.test(env.EMAIL_OUTBOX_KEY || ''), 'email-key', 'Configure the private 32-byte email encryption key as 64 hexadecimal characters.');
  const smtpPort = Number(env.SMTP_PORT || 587);
  require(Number.isInteger(smtpPort) && smtpPort > 0 && smtpPort < 65536 && !!env.SMTP_USER === !!env.SMTP_PASSWORD,
    'email-transport', 'Use a valid SMTP port and matching SMTP username/password configuration.');
  require(env.EMAIL_WORKER_ENABLED === 'true' || env.EMAIL_DELIVERY_SCHEDULED === 'true',
    'email-delivery', 'Enable the email worker, or explicitly attest an externally configured delivery scheduler.');
  if (launch && env.ENABLE_WHATSAPP_RESERVATIONS !== 'true') require(env.MOYASAR_LIVE === 'true' && env.ENABLE_LIVE_BOOKING === 'true'
    && env.MOYASAR_SECRET_KEY?.startsWith('sk_live_') && env.MOYASAR_PUBLISHABLE_KEY?.startsWith('pk_live_') && env.MOYASAR_WEBHOOK_SECRET,
    'live-booking', 'Live launch needs approved matching live payment keys, webhook secret and both live flags.');
  return issues;
}
