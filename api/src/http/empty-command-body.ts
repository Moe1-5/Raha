import type { FastifyInstance } from 'fastify';
import { ApiError } from '../errors.js';

// Proxies can frame a bodyless command as an empty chunked stream. Fastify
// otherwise rejects that stream before the authenticated route can handle it.
export function registerEmptyCommandBody(app: FastifyInstance) {
  app.addContentTypeParser('*', { parseAs: 'buffer' }, (request, body, done) => {
    if (!request.headers['content-type'] && body.length === 0
      && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
      done(null, undefined);
      return;
    }
    done(new ApiError(415, 'Unsupported content type'));
  });
}
