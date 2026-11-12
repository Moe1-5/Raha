import { randomBytes } from 'node:crypto';
import { mkdir,writeFile,access } from 'node:fs/promises';
import { dirname,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),dir=resolve(root,'.demo');
await mkdir(dir,{recursive:true});
try{await access(resolve(dir,'demo.env'));console.log('Existing demo configuration retained. No credentials rotated.');process.exit(0);}catch{}
const password=()=>randomBytes(24).toString('base64url');
function totpSecret(){let bits=0,value=0,out='';for(const byte of randomBytes(20)){value=(value<<8)|byte;bits+=8;while(bits>=5){out+='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(value>>>(bits-5))&31];bits-=5;}}return out;}
const admin=password(),staff=password(),customer=password(),gate=password(),adminTotp=totpSecret(),staffTotp=totpSecret();
const values={DEMO_DATABASE_PASSWORD:password(),DEMO_GATE_USER:'client',DEMO_GATE_PASSWORD:gate,DEMO_GATE_EXPIRES_AT:new Date(Date.now()+2*3600000).toISOString(),DEMO_ADMIN_PASSWORD:admin,DEMO_ADMIN_TOTP:adminTotp,DEMO_STAFF_PASSWORD:staff,DEMO_STAFF_TOTP:staffTotp,DEMO_CUSTOMER_PASSWORD:customer,DEMO_BOOKING_SECRET:randomBytes(32).toString('hex'),DEMO_EMAIL_KEY:randomBytes(32).toString('hex')};
await writeFile(resolve(dir,'demo.env'),Object.entries(values).map(([key,value])=>`${key}=${value}`).join('\n')+'\n',{mode:0o600,flag:'wx'});
await writeFile(resolve(dir,'client-access.md'),`# Private demo access — do not commit or publish\n\nSite gate: client / ${gate}\nGate expires: ${values.DEMO_GATE_EXPIRES_AT}\n\nAdmin: demo-admin@example.invalid\nPassword: ${admin}\nNew authenticator enrollment: otpauth://totp/Raha%20Demo:demo-admin%40example.invalid?secret=${adminTotp}&issuer=Raha%20Demo\n\nStaff: demo-staff@example.invalid\nPassword: ${staff}\nNew authenticator enrollment: otpauth://totp/Raha%20Demo:demo-staff%40example.invalid?secret=${staffTotp}&issuer=Raha%20Demo\n\nSynthetic customer password: ${customer}\nUse a demo-...@example.invalid account shown in Customers.\n\nThese are newly generated demo-only credentials. Existing review and production credentials were not read, copied or changed.\n`,{mode:0o600,flag:'wx'});
console.log('New demo-only configuration created. Private access instructions: .demo/client-access.md. Credentials were not printed.');
