import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { actor } from '../../http/authentication.js';
import { parse,uuid } from '../../http/validation.js';
import { demoSeedingEnabled,demoSeedStatus,seedDemo } from '../../demo-seed.js';
import { ApiError } from '../../errors.js';
import { consumePublicRateLimit } from '../../rate-limit.js';
export function registerDemoRoutes(app:FastifyInstance) {
  app.get('/v1/admin/demo',async request=>{if(!demoSeedingEnabled())throw new ApiError(404,'Demo seeding is unavailable in this environment');await actor(request,'admin');return demoSeedStatus();});
  app.post('/v1/admin/demo/seed',async(request,reply)=>{
    if(!demoSeedingEnabled())throw new ApiError(404,'Demo seeding is unavailable in this environment');
    const user=await actor(request,'admin'),input=parse(z.object({profile:z.enum(['preview','dense']),runId:uuid,adminPassword:z.string().min(1).max(200),acknowledge:z.literal('SYNTHETIC DATA ONLY')}).strict(),request.body);
    const limit=await consumePublicRateLimit('credential_reauth',user.id,10,900);if(!limit.allowed)return reply.header('Retry-After',String(limit.retryAfterSeconds)).code(429).send({error:'Too many authentication attempts. Please try again later.'});
    return seedDemo({...input,adminId:user.id});
  });
}
