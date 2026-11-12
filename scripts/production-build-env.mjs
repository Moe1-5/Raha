export function validateProductionBuildEnvironment(env) {
  if (env.RAHA_PRODUCTION_RELEASE !== 'true') return;
  if (env.VITE_DEMO_ENV === 'true') throw new Error('Production release cannot include the demo ribbon or seed interface.');
  const base = env.VITE_API_BASE_URL || '';
  if (!base) {
    if (env.VITE_ENABLE_RESERVATIONS === 'true') throw new Error('Reservation release requires a configured production API URL.');
    return; // Existing static marketing-only release remains supported.
  }
  if (base.startsWith('/') && !base.startsWith('//') && env.RAHA_SAME_ORIGIN_API === 'true') return;
  let url; try { url = new URL(base); } catch { throw new Error('Production API must use HTTPS, or an explicitly configured same-origin reverse proxy.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash
    || /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])$/i.test(url.hostname)
    || url.hostname.endsWith('.trycloudflare.com')) throw new Error('Production API must use a permanent HTTPS host without credentials, not a local/demo tunnel.');
}
