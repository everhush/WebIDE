import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { build } from 'esbuild';
import { applyEngineCompatibility, applyCacheCompatibility } from '../runtime/engine-compat.ts';
const root = resolve('dist/runtime');
const pins = JSON.parse(await readFile('runtime/engine-pins.json','utf8'));
const origins = (process.env.WEBIDE_APP_ORIGINS ?? 'http://127.0.0.1:3000').split(',').map(x=>new URL(x.trim()).origin);
if (origins.some(o=>!o.startsWith('https://') && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(o))) throw Error('Only HTTPS or loopback app origins are allowed.');
await mkdir(root,{recursive:true});
for (const file of pins.files) {
  const target = resolve(root,file.path);
  if (!target.startsWith(root+'/')) throw Error('Invalid pinned asset path');
  const local = process.env.WEBIDE_ASSET_DIR ? resolve(process.env.WEBIDE_ASSET_DIR,file.path) : null;
  let bytes;
  if (local) bytes = await readFile(local);
  else {
    const response = await fetch(file.url,{credentials:'omit',signal:AbortSignal.timeout(180000)});
    if (!response.ok) throw Error('Asset unavailable: '+file.path+' ('+response.status+')');
    bytes = Buffer.from(await response.arrayBuffer());
  }
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual!==file.sha256) throw Error('Asset integrity failed: '+file.path+' expected '+file.sha256+' received '+actual+'; use the pinned upstream Nix build (see README).');
  await mkdir(dirname(target),{recursive:true}); await writeFile(target,bytes);
}
for (const [path, patch] of [['qemu/out.js',applyEngineCompatibility],['upstream/js/cache.js',applyCacheCompatibility]]) {
  const p=resolve(root,path); await writeFile(p,patch(await readFile(p,'utf8')));
}
await writeFile(resolve(root,'engine-pins.json'),JSON.stringify(pins));
await writeFile(resolve(root,'config.json'),JSON.stringify({appOrigins:origins}));
for (const name of ['frame','preview-host','preview-worker']) await build({entryPoints:['runtime/'+name+'.ts'],bundle:true,format:'esm',platform:'browser',outfile:resolve(root,name+'.js'),target:'es2022'});
await writeFile(resolve(root,'index.html'),'<!doctype html><html lang="en"><meta charset="utf-8"><title>Linux runtime</title><script src="/pty.js"></script><script src="/upstream/vendor/xzwasm.js"></script><script src="/upstream/vendor/fzstd.js"></script><script type="module" src="/frame.js"></script></html>');
await writeFile(resolve(root,'preview-host.html'),'<!doctype html><html lang="en"><title>HTTP bridge</title><script type="module" src="/preview-host.js"></script></html>');
