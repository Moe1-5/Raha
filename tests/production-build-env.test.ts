import { test, expect } from 'bun:test';
import { validateProductionBuildEnvironment as validate } from '../scripts/production-build-env.mjs';
test('release build rejects demo mode, incomplete booking connection and transient/insecure API URLs', () => {
  for (const change of [
    { VITE_DEMO_ENV: 'true' }, { VITE_ENABLE_RESERVATIONS: 'true' },
    { VITE_API_BASE_URL: 'http://api.example' }, { VITE_API_BASE_URL: 'https://localhost' },
    { VITE_API_BASE_URL: 'https://client.trycloudflare.com' },
    { VITE_API_BASE_URL: 'https://user:password@api.example' },
    { VITE_API_BASE_URL: '/backend' }, { VITE_API_BASE_URL: '//untrusted.example' },
  ]) expect(() => validate({ RAHA_PRODUCTION_RELEASE: 'true', ...change })).toThrow();
});
test('static production, permanent HTTPS and explicitly routed same-origin API builds are permitted', () => {
  for (const change of [{}, { VITE_API_BASE_URL: 'https://api.raha.example', VITE_ENABLE_RESERVATIONS: 'true' },
    { VITE_API_BASE_URL: '/backend', RAHA_SAME_ORIGIN_API: 'true', VITE_ENABLE_RESERVATIONS: 'true' }]) {
    expect(() => validate({ RAHA_PRODUCTION_RELEASE: 'true', ...change })).not.toThrow();
  }
  expect(() => validate({ VITE_DEMO_ENV: 'true', VITE_API_BASE_URL: '/backend' })).not.toThrow();
});
