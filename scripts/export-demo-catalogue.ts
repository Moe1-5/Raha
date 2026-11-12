import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { dirname,resolve,sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDemoCatalogue,demoImageKind } from '../src/lib/demo-catalogue';

// Only the checked-in production baseline; never read manually edited review data.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const catalogue=buildDemoCatalogue(),publicRoot=resolve(root,'public'),destination=resolve(root,'.demo','catalogue');
await mkdir(destination,{recursive:true});
for(const photo of [...catalogue.hotels.flatMap(h=>h.content.photos),...catalogue.media.flatMap(m=>m.photos)]) {
  if(demoImageKind(photo.src)!=='asset')throw new Error('Production baseline cannot contain review uploads');
  const path=resolve(publicRoot,'.'+photo.src);
  if(!path.startsWith(publicRoot+sep))throw new Error('Asset is outside the public catalogue');
  await readFile(path);
}
await writeFile(resolve(destination,'catalogue.json'),JSON.stringify(catalogue,null,2)+'\n',{mode:0o600});
console.log(`Prepared ${catalogue.hotels.length} production hotels and ${catalogue.hotels.reduce((n,h)=>n+h.content.photos.length,0)} original hotel photos. All manual review edits and uploads excluded.`);

