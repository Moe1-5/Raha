import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { parse } from "../http/validation.js";
import { consumePublicRateLimit } from "../rate-limit.js";
import { sharedLogin, verifySharedLogin } from "../shared-login.js";
import { requestCustomerAccess } from "../customer-accounts.js";
import { operationsLoginWindow, sharedLoginLimit } from "../login-limits.js";

export function registerAccessRoutes(app: FastifyInstance): void {
  app.post("/v1/access/login", async (request, reply) => {
    const input = parse(
      z
        .object({
          email: z.email().max(254),
          password: z.string().min(1).max(200),
        })
        .strict(),
      request.body,
    );
    const limit = await sharedLoginLimit(input.email, request.ip);
    if (!limit.allowed)
      return reply
        .header(
          "Retry-After",
          String(limit.retryAfterSeconds),
        )
        .code(429)
        .send({ error: "Too many login attempts. Please try again later." });
    return sharedLogin(input.email, input.password);
  });
  app.post("/v1/access/verify", async (request, reply) => {
    const input = parse(
      z
        .object({
          challengeToken: z.string().min(32).max(256),
          code: z.string().regex(/^\d{6}$/),
        })
        .strict(),
      request.body,
    );
    const limit = await consumePublicRateLimit(
      "admin_login",
      `operations-verify-v2:${request.ip}`,
      30,
      operationsLoginWindow,
    );
    if (!limit.allowed)
      return reply
        .header("Retry-After", String(limit.retryAfterSeconds))
        .code(429)
        .send({ error: "Too many verification attempts." });
    return verifySharedLogin(input.challengeToken, input.code);
  });
  app.post("/v1/access/register", async (request, reply) => {
    const input = parse(
      z
        .object({
          email: z.email().max(254),
          password: z.string().min(16).max(200),
          fullName: z.string().trim().min(2).max(150).optional(),
          phone: z.string().trim().min(5).max(40).optional(),
        })
        .strict(),
      request.body,
    );
    const limit = await consumePublicRateLimit(
      "customer_access_request",
      request.ip,
      5,
      900,
    );
    if (!limit.allowed)
      return reply
        .header("Retry-After", String(limit.retryAfterSeconds))
        .code(429)
        .send({ error: "Too many registration attempts." });
    return reply
      .code(202)
      .send(await requestCustomerAccess(input.email, input.password, input));
  });
}
