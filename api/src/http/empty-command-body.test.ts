import assert from 'node:assert/strict';
import { test } from 'node:test';
import Fastify from 'fastify';
import { registerEmptyCommandBody } from './empty-command-body.js';

test('empty chunked commands work while unsupported nonempty bodies remain rejected', async () => {
  const app = Fastify();
  registerEmptyCommandBody(app);
  app.route({ method: ['POST', 'PUT', 'PATCH', 'DELETE'], url: '/command', handler: request => ({ body: request.body ?? null }) });
  try {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      const empty = await app.inject({ method, url: '/command', headers: { 'transfer-encoding': 'chunked' } });
      assert.equal(empty.statusCode, 200, empty.body);
      assert.deepEqual(empty.json(), { body: null });
    }
    const nonempty = await app.inject({ method: 'POST', url: '/command', headers: { 'transfer-encoding': 'chunked' }, payload: Buffer.from('untyped data') });
    assert.equal(nonempty.statusCode, 415);
    const unsupported = await app.inject({ method: 'POST', url: '/command', headers: { 'content-type': 'application/unsupported' }, payload: '' });
    assert.equal(unsupported.statusCode, 415);
    const json = await app.inject({ method: 'POST', url: '/command', payload: { value: 1 } });
    assert.equal(json.statusCode, 200);
    assert.deepEqual(json.json(), { body: { value: 1 } });
    const malformed = await app.inject({ method: 'POST', url: '/command', headers: { 'content-type': 'application/json' }, payload: '{' });
    assert.equal(malformed.statusCode, 400);
  } finally {
    await app.close();
  }
});
