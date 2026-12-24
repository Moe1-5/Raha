import { Client } from 'pg';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { demoSeedingEnabled } from '../demo-environment.js';

// Never uses the application's configured database or production secrets.
const url = new URL(process.env.TEST_DATABASE_ADMIN_URL || '');
const reviewUrl = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
const dockerReview = url.hostname === 'postgres' && reviewUrl?.hostname === 'postgres' && (reviewUrl.pathname === '/raha_review' || (reviewUrl.pathname === '/raha_demo' && demoSeedingEnabled()))
  && url.origin === reviewUrl.origin && url.username === reviewUrl.username && url.password === reviewUrl.password
  && process.env.NODE_ENV === 'development' && process.env.DEV_BROWSER_MOCK === 'true' && process.env.DEV_LOCAL_MAILPIT === 'true'
  && process.env.MOYASAR_LIVE !== 'true' && process.env.ENABLE_LIVE_BOOKING !== 'true';
if ((!['localhost','127.0.0.1'].includes(url.hostname) && !dockerReview) || url.pathname!=='/postgres' || url.protocol!=='postgres:' || process.env.NODE_ENV==='production') {
  throw new Error('Explicit loopback or isolated Docker review /postgres test administrator URL required');
}
const name=`raha_remaining_test_${randomBytes(8).toString('hex')}`;
const client=new Client({connectionString:url.href});
await client.connect();
let created=false;
try {
  await client.query(`CREATE DATABASE "${name}" TEMPLATE template0 ENCODING 'UTF8'`); created=true;
  url.pathname=`/${name}`;
  const env={...process.env,DATABASE_URL:url.href,NODE_ENV:'development',DEV_BROWSER_MOCK:'true',DEV_FINANCE_SIMULATION:'true',DEV_LOCAL_MAILPIT:'false',DEV_DEMO_PASSWORD_LOGIN:'false',DEV_WHATSAPP_PILOT_PASSWORD_LOGIN:'false',EMAIL_WORKER_ENABLED:'false',MOYASAR_LIVE:'false',ENABLE_LIVE_BOOKING:'false',ENABLE_WHATSAPP_RESERVATIONS:'false',MOYASAR_SECRET_KEY:'',MOYASAR_PUBLISHABLE_KEY:'',MOYASAR_WEBHOOK_SECRET:'',BOOKING_ACCESS_SECRET:randomBytes(32).toString('hex'),EMAIL_OUTBOX_KEY:randomBytes(32).toString('hex'),ALLOWED_ORIGINS:'http://127.0.0.1:4177',IMAGE_STORAGE_PROVIDER:'filesystem',IMAGE_UPLOAD_DIR:'',R2_ENDPOINT:'',R2_BUCKET:'',R2_ACCESS_KEY_ID:'',R2_SECRET_ACCESS_KEY:''};
  const suites=['migrate',...(process.argv.includes('--core')?['test:whatsapp','test:integration']:[]),'test:discount-media','test:r2-integration',...(process.argv.includes('--regression')?['test:remaining','test:admin-city','test:images','test:shared-login','test:admin-review']:[]),...(process.argv.includes('--demo')?['test:demo']:[])];
  for(const suite of suites){const result=spawnSync('bun',['run',suite],{env,encoding:'utf8',maxBuffer:32*1024*1024,shell:false});process.stdout.write((result.stdout||'').split('\n').filter(line=>!/^# \{"level":/.test(line)).join('\n'));process.stderr.write(result.stderr||'');if(result.error)throw result.error;if(result.status!==0)throw new Error(`${suite} failed`);}
  if(process.argv.includes('--production-smoke')) {
    const build=spawnSync('bun',['run','build'],{env,stdio:'inherit',shell:false});
    if(build.error)throw build.error;if(build.status!==0)throw new Error('API production build failed');
    for (const whatsapp of ['false', 'true']) {
      const result=spawnSync('node',['dist/cli/production-smoke.js'],{env:{...env,NODE_ENV:'production',DEV_BROWSER_MOCK:'false',DEV_FINANCE_SIMULATION:'false',DEV_LOCAL_MAILPIT:'false',DEV_DEMO_SEEDING:'false',DEV_DEMO_PASSWORD_LOGIN:'false',ALLOWED_ORIGINS:'https://release.example.invalid',ENABLE_WHATSAPP_RESERVATIONS:whatsapp,WHATSAPP_RESERVATION_NUMBER:'+966500000001'},encoding:'utf8',shell:false});
      process.stdout.write((result.stdout||'').split('\n').filter(line=>!/^\{"level":/.test(line)).join('\n'));
      process.stderr.write(result.stderr||'');if(result.error)throw result.error;if(result.status!==0)throw new Error('Compiled production-mode smoke failed');
    }
  }
} finally {
  if(created && /^raha_remaining_test_[a-f0-9]+$/.test(name)) await client.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  await client.end();
}
