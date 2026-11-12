import { createServer,request as proxyRequest } from 'node:http';
import { createHash,createHmac,timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve,extname,sep } from 'node:path';
const user=process.env.DEMO_GATE_USER,password=process.env.DEMO_GATE_PASSWORD,expires=Date.parse(process.env.DEMO_GATE_EXPIRES_AT||''),root=resolve('/app/public');
if(!user||!password||password.length<24||!Number.isFinite(expires))throw new Error('A separate demo gate and fixed expiry are required');
const expected=createHash('sha256').update('Basic '+Buffer.from(user+':'+password).toString('base64')).digest();
const signature=createHmac('sha256',password).update(String(expires)).digest('hex'),cookie=expires+'.'+signature;
const cookieHash=createHash('sha256').update(cookie).digest();
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
createServer(async(req,res)=>{
  res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Cache-Control','no-store');
  if(req.url==='/health'){res.end('demo');return;}
  if(Date.now()>=expires){res.writeHead(403);res.end('Temporary demo access has expired.');return;}
  const session=String(req.headers.cookie||'').split(';').map(c=>c.trim()).find(c=>c.startsWith('raha_demo_gate='))?.slice(15)||'';
  const authorized=timingSafeEqual(createHash('sha256').update(session).digest(),cookieHash);
  if(!authorized) {
    if(!timingSafeEqual(createHash('sha256').update(req.headers.authorization||'').digest(),expected)){res.setHeader('WWW-Authenticate','Basic realm="Raha temporary demo"');res.writeHead(401);res.end('Demo access password required.');return;}
    const secure=req.headers['x-forwarded-proto']==='https';
    res.setHeader('Set-Cookie',`raha_demo_gate=${cookie}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.max(0,Math.floor((expires-Date.now())/1000))}${secure?'; Secure':''}`);
  }
  if(req.headers.origin){let origin;try{origin=new URL(req.headers.origin);}catch{res.writeHead(403);res.end();return;}if(origin.host!==req.headers.host){res.writeHead(403);res.end('Cross-origin demo request denied');return;}}
  let path;try{path=decodeURIComponent(new URL(req.url,'http://demo').pathname);}catch{res.writeHead(400);res.end();return;}
  if(path.startsWith('/backend/')) {
    if(Number(req.headers['content-length']||0)>6*1024*1024){res.writeHead(413);res.end();return;}
    const headers={...req.headers,host:'backend:4101'};delete headers.origin;delete headers.cookie;delete headers['x-forwarded-for'];delete headers['x-forwarded-host'];delete headers['x-forwarded-proto'];
    if(headers.authorization?.startsWith('Basic '))delete headers.authorization;
    const proxy=proxyRequest({hostname:'backend',port:4101,path:path.slice(8)+new URL(req.url,'http://demo').search,method:req.method,headers},upstream=>{
      const filtered={...upstream.headers};delete filtered['set-cookie'];res.writeHead(upstream.statusCode||502,filtered);upstream.pipe(res);
    });proxy.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end('Demo backend unavailable');});req.on('aborted',()=>proxy.destroy());req.pipe(proxy);return;
  }
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}
  const file=resolve(root,'.'+path);
  if((file!==root&&!file.startsWith(root+sep))||path.split('/').some(p=>p.startsWith('.'))){res.writeHead(404);res.end();return;}
  let target=file;
  try{if(!(await stat(file)).isFile())target=resolve(root,'index.html');}catch{if(extname(path)){res.writeHead(404);res.end();return;}target=resolve(root,'index.html');}
  res.setHeader('Content-Type',types[extname(target)]||'application/octet-stream');
  if(req.method==='HEAD'){res.end();return;}createReadStream(target).on('error',()=>res.destroy()).pipe(res);
}).listen(8080,'0.0.0.0',()=>console.log('Protected built demo ready. No source files, database, inbox or secrets are served.'));
