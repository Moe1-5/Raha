import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serverHost, validateRuntimeConfiguration, moyasarKeysMatchMode } from './config.js';
import { financeSimulationEnabled } from './finance-security.js';

test('server binds to loopback locally and all interfaces in production by default', () => {
  assert.equal(serverHost('development', ''), '127.0.0.1');
  assert.equal(serverHost('production', ''), '0.0.0.0');
});

test('an explicit server host overrides the environment default', () => {
  assert.equal(serverHost('production', ' 10.0.0.5 '), '10.0.0.5');
});

test('production starts only with safe private configuration and no development checkout', () => {
  const env = { NODE_ENV: 'production', BOOKING_ACCESS_SECRET: 'production-test-secret-at-least-32-characters', ALLOWED_ORIGINS: 'https://raha.example' };
  assert.doesNotThrow(() => validateRuntimeConfiguration(env));
  assert.throws(() => validateRuntimeConfiguration({ ...env, BOOKING_ACCESS_SECRET: '' }), /BOOKING_ACCESS_SECRET/);
  assert.throws(() => validateRuntimeConfiguration({ ...env, DEV_BROWSER_MOCK: 'true' }), /mock checkout/);
  assert.throws(() => validateRuntimeConfiguration({ ...env, DEV_FINANCE_SIMULATION: 'true' }), /Finance simulation/);
  assert.throws(() => validateRuntimeConfiguration({ ...env, ENABLE_LIVE_BOOKING: 'true' }), /Moyasar live configuration/);
  assert.throws(() => validateRuntimeConfiguration({ ...env, ALLOWED_ORIGINS: 'http://raha.example' }), /HTTPS/);
  for (const value of ['*', 'true', '0.0.0.0/0', '::/0']) assert.throws(() => validateRuntimeConfiguration({ ...env, TRUSTED_PROXY_ADDRESSES: value }), /arbitrary reverse proxies/);
});

test('invalid ports and non-origin browser allowlist entries are rejected', () => {
  for (const port of ['0', '65536', 'not-a-number', '1.5']) assert.throws(() => validateRuntimeConfiguration({ PORT: port }), /PORT/);
  for (const origin of ['https://raha.example/path', 'https://raha.example/', 'https://user:password@raha.example', 'file:///tmp']) {
    assert.throws(() => validateRuntimeConfiguration({ ALLOWED_ORIGINS: origin }), /ALLOWED_ORIGINS/);
  }
  assert.doesNotThrow(() => validateRuntimeConfiguration({ NODE_ENV: 'development', ALLOWED_ORIGINS: 'http://127.0.0.1:4175', PORT: '4100' }));
});

test('Moyasar test/live keys cannot be mixed or silently fall back to mock mode', () => {
  const sandbox = { MOYASAR_SECRET_KEY: 'sk_test_fixture', MOYASAR_PUBLISHABLE_KEY: 'pk_test_fixture', MOYASAR_WEBHOOK_SECRET: 'fixture-only' };
  assert.equal(moyasarKeysMatchMode(sandbox), true);
  assert.equal(moyasarKeysMatchMode({ ...sandbox, MOYASAR_LIVE: 'true' }), false);
  assert.throws(() => validateRuntimeConfiguration({ ...sandbox, MOYASAR_PUBLISHABLE_KEY: 'pk_live_fixture' }), /matching test\/live/);
  assert.throws(() => validateRuntimeConfiguration({ MOYASAR_SECRET_KEY: 'sk_test_fixture' }), /Moyasar/);
  assert.doesNotThrow(() => validateRuntimeConfiguration(sandbox));
});

test('finance simulation requires an explicit local environment, mock mode and no provider credentials', () => {
  const local = { NODE_ENV:'development',DEV_FINANCE_SIMULATION:'true',DEV_BROWSER_MOCK:'true' };
  assert.equal(financeSimulationEnabled(local),true);
  for (const NODE_ENV of ['production','prod','',undefined]) assert.equal(financeSimulationEnabled({...local,NODE_ENV}),false);
  for (const field of ['DEV_FINANCE_SIMULATION','DEV_BROWSER_MOCK']) assert.equal(financeSimulationEnabled({...local,[field]:'false'}),false);
  for (const field of ['MOYASAR_LIVE','ENABLE_LIVE_BOOKING','MOYASAR_SECRET_KEY','MOYASAR_PUBLISHABLE_KEY','MOYASAR_WEBHOOK_SECRET']) assert.equal(financeSimulationEnabled({...local,[field]:'true'}),false);
});
