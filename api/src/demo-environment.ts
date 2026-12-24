export function demoSeedingEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  let url: URL; try { url = new URL(env.DATABASE_URL || ''); } catch { return false; }
  const dedicated = url.pathname === '/raha_demo' || (env.NODE_ENV === 'test' && /^\/raha_remaining_test_[a-f0-9]+$/.test(url.pathname));
  return dedicated && ['postgres', '127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    && ['development', 'test'].includes(env.NODE_ENV || '') && env.DEV_DEMO_SEEDING === 'true'
    && env.DEV_BROWSER_MOCK === 'true' && env.DEV_FINANCE_SIMULATION === 'true'
    && env.MOYASAR_LIVE !== 'true' && env.ENABLE_LIVE_BOOKING !== 'true'
    && !env.MOYASAR_SECRET_KEY && !env.MOYASAR_PUBLISHABLE_KEY && !env.MOYASAR_WEBHOOK_SECRET
    && env.SMTP_HOST === 'mailpit' && env.DEV_LOCAL_MAILPIT === 'true';
}

// Only the explicitly isolated, synthetic demo may use password-only team login.
// Keep the separate access gate and its fixed expiry mandatory.
export function demoPasswordLoginEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DEV_DEMO_PASSWORD_LOGIN === 'true' && demoSeedingEnabled(env)
    && !!env.DEMO_GATE_USER && (env.DEMO_GATE_PASSWORD?.length ?? 0) >= 24
    && Date.parse(env.DEMO_GATE_EXPIRES_AT || '') > Date.now();
}

// The real-email WhatsApp pilot is separate from the Mailpit-only synthetic demo.
// This opt-in expires with its private gateway; it can never enable production login.
export function pilotPasswordLoginEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  let url: URL; try { url = new URL(env.DATABASE_URL || ''); } catch { return false; }
  const expiry = Date.parse(env.DEMO_GATE_EXPIRES_AT || '');
  return env.DEV_WHATSAPP_PILOT_PASSWORD_LOGIN === 'true' && env.NODE_ENV === 'development'
    && ['postgres:', 'postgresql:'].includes(url.protocol) && url.pathname === '/raha_whatsapp_pilot'
    && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    && ['127.0.0.1', 'localhost', '::1'].includes(env.HOST || '')
    && env.ENABLE_WHATSAPP_RESERVATIONS === 'true' && env.ENABLE_LIVE_BOOKING !== 'true' && env.MOYASAR_LIVE !== 'true'
    && !env.MOYASAR_SECRET_KEY && !env.MOYASAR_PUBLISHABLE_KEY && !env.MOYASAR_WEBHOOK_SECRET
    && !!env.DEMO_GATE_USER?.trim() && (env.DEMO_GATE_PASSWORD?.length ?? 0) >= 24
    && expiry > Date.now() && expiry <= Date.now() + 8 * 86_400_000;
}
