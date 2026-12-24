import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pilotPasswordLoginEnabled } from './demo-environment.js';
import { validateRuntimeConfiguration } from './config.js';
import { productionReadiness } from './production-readiness.js';

const pilot = () => ({
  NODE_ENV: 'development', HOST: '127.0.0.1', DATABASE_URL: 'postgres://fixture@127.0.0.1/raha_whatsapp_pilot',
  DEV_WHATSAPP_PILOT_PASSWORD_LOGIN: 'true', ENABLE_WHATSAPP_RESERVATIONS: 'true', WHATSAPP_RESERVATION_NUMBER: '+60104228944',
  ENABLE_LIVE_BOOKING: 'false', MOYASAR_LIVE: 'false',
  DEMO_GATE_USER: 'pilot', DEMO_GATE_PASSWORD: 'SyntheticPilotGatePassword2026!',
  DEMO_GATE_EXPIRES_AT: new Date(Date.now() + 86_400_000).toISOString(), SMTP_HOST: 'smtp.gmail.com',
});

test('real-email pilot password login requires its isolated database, loopback API and expiring private gate', () => {
  assert.equal(pilotPasswordLoginEnabled(pilot()), true);
  assert.doesNotThrow(() => validateRuntimeConfiguration(pilot()));
  for (const change of [
    { NODE_ENV: 'production' }, { NODE_ENV: 'test' }, { NODE_ENV: '' },
    { DATABASE_URL: 'postgres://fixture@127.0.0.1/raha_production' },
    { DATABASE_URL: 'postgres://fixture@external.example/raha_whatsapp_pilot' },
    { DATABASE_URL: 'https://127.0.0.1/raha_whatsapp_pilot' }, { DATABASE_URL: '' },
    { HOST: '0.0.0.0' }, { HOST: '' }, { ENABLE_WHATSAPP_RESERVATIONS: 'false' },
    { ENABLE_LIVE_BOOKING: 'true' }, { MOYASAR_LIVE: 'true' },
    { MOYASAR_SECRET_KEY: 'configured' }, { MOYASAR_PUBLISHABLE_KEY: 'configured' }, { MOYASAR_WEBHOOK_SECRET: 'configured' },
    { DEMO_GATE_USER: '' }, { DEMO_GATE_PASSWORD: 'short' }, { DEMO_GATE_EXPIRES_AT: 'invalid' },
    { DEMO_GATE_EXPIRES_AT: new Date(Date.now() - 1000).toISOString() },
    { DEMO_GATE_EXPIRES_AT: new Date(Date.now() + 9 * 86_400_000).toISOString() },
  ]) {
    const env = { ...pilot(), ...change };
    assert.equal(pilotPasswordLoginEnabled(env), false, JSON.stringify(change));
    assert.throws(() => validateRuntimeConfiguration(env));
  }
  assert.equal(pilotPasswordLoginEnabled({ ...pilot(), DEV_WHATSAPP_PILOT_PASSWORD_LOGIN: 'false' }), false);
  assert.equal(pilotPasswordLoginEnabled({ ...pilot(), DEV_WHATSAPP_PILOT_PASSWORD_LOGIN: undefined }), false);
});

test('production preflight reports the pilot bypass as a blocker', () => {
  const issues = productionReadiness({ ...pilot(), NODE_ENV: 'production' });
  assert.ok(issues.some(issue => issue.check === 'DEV_WHATSAPP_PILOT_PASSWORD_LOGIN'));
});
