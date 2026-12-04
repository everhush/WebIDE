import { build } from 'esbuild';
import { mkdir, cp, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
const root='dist/demo';
await rm(root,{recursive:true,force:true});await mkdir(root,{recursive:true});
const runtimeOrigin=new URL(process.env.WEBIDE_RUNTIME_ORIGIN??'http://127.0.0.1:3001').origin;
await build({entryPoints:['demo/main.ts'],bundle:true,format:'esm',platform:'browser',outfile:root+'/linux.js',target:'es2022',define:{'__RUNTIME_ORIGIN__':JSON.stringify(runtimeOrigin)}});
if(process.env.CODE_OSS_ARCHIVE){
  execFileSync(process.execPath,['scripts/stage-code-oss.mjs'],{stdio:'inherit'});
  await mkdir(root+'/webide-linux',{recursive:true});
  await cp('demo/extension.json',root+'/webide-linux/package.json');
  await cp('demo/extension.cjs',root+'/webide-linux/extension.js');
  await writeFile(root+'/webide-linux/package.nls.json','{}');
  await cp('demo/index.html',root+'/index.html');
}else{
  await writeFile(root+'/index.html','<!doctype html><html lang="en"><meta charset="utf-8"><title>Code - OSS Web</title><style>body{margin:0;display:grid;place-items:center;height:100vh;background:#1f1f1f;color:#ccc;font:14px system-ui}</style><p role="status">Code - OSS assets are not staged. Build with the verified Code - OSS archive.</p></html>');
  if(process.env.WEBIDE_REQUIRE_CODE_OSS==='1')throw Error("Code-OSS archive required for showcase deployment");
}
