// One-off developer tool: renders the PWA icons from public/assets/veloquid.svg. Output PNGs are committed.
// `sharp` is only a transitive dependency of Next.js, so this is not part of the build or the container.
import {createRequire} from 'node:module';import {readFileSync,readdirSync,mkdirSync} from 'node:fs';import {resolve,dirname,join} from 'node:path';import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const pnpm=join(root,'node_modules/.pnpm'),dir=readdirSync(pnpm).find(d=>d.startsWith('sharp@'));
const sharp=createRequire(join(pnpm,dir,'node_modules/'))('sharp');
const logo=readFileSync(join(root,'public/assets/veloquid.svg'));
mkdirSync(join(root,'public/icons'),{recursive:true});
async function icon(file,size,scale){
 const inner=Math.round(size*scale),art=await sharp(logo,{density:600}).resize(inner,inner).png().toBuffer();
 await sharp({create:{width:size,height:size,channels:4,background:'#0b0f1a'}}).composite([{input:art,gravity:'centre'}]).png().toFile(join(root,'public/icons',file));
}
await icon('icon-192.png',192,0.78);await icon('icon-512.png',512,0.78);
await icon('icon-maskable-512.png',512,0.58);await icon('apple-touch-icon.png',180,0.78);
