import type { FastifyInstance } from 'fastify';
import { ApiError } from '../errors.js';

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ApiError) return reply.code(error.statusCode).send({ error: error.message });
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') return reply.code(409).send({ error: 'Record already exists' });
    if (error && typeof error === 'object' && 'statusCode' in error && typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 500) {
      // Parser errors can contain fragments of submitted credentials. Keep
      // their response generic and do not log the rejected request body.
      const message = error.statusCode === 413 ? 'Request body is too large'
        : error.statusCode === 415 ? 'Unsupported content type' : 'Invalid request';
      return reply.code(error.statusCode).send({ error: message });
    }
    app.log.error(error);
    return reply.code(500).send({ error: 'Internal server error' });
  });
}
