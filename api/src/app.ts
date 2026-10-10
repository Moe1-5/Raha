import Fastify from 'fastify';
import { trustedProxyAddresses } from './config.js';
import { registerErrorHandler } from './http/error-handler.js';
import { registerSecurityHeaders } from './http/security-headers.js';
import { registerApiRoutes } from './routes/index.js';

export function buildApp() {
  const app = Fastify({ logger: true, bodyLimit: 64 * 1024, trustProxy: trustedProxyAddresses.length ? trustedProxyAddresses : false });

  registerErrorHandler(app);
  registerSecurityHeaders(app);
  registerApiRoutes(app);

  return app;
}
