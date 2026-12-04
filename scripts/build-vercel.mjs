import { execFileSync } from "node:child_process";
import { mkdir, rm, cp, writeFile } from "node:fs/promises";
const target=process.env.WEBIDE_DEPLOY_TARGET??"playground";
if(!["playground","runtime"].includes(target)) throw Error("Invalid WEBIDE_DEPLOY_TARGET");
const headers={"Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Embedder-Policy":"credentialless","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"cross-origin"};
function httpsOrigin(value){const u=new URL(value??"");if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash)throw Error("An exact HTTPS origin is required");return u.origin;}
if(target==="playground"){
  const runtime=httpsOrigin(process.env.WEBIDE_RUNTIME_ORIGIN);
  headers["Permissions-Policy"]='cross-origin-isolated=(self "'+runtime+'")';
  execFileSync("npm",["run","build"],{stdio:"inherit"});
}else{
  const origins=(process.env.WEBIDE_APP_ORIGINS??"").split(",").map(httpsOrigin);
  headers["Access-Control-Allow-Origin"]="*";
  await mkdir("dist",{recursive:true});
  execFileSync("npm",["run","build:runtime"],{stdio:"inherit",env:{...process.env,WEBIDE_APP_ORIGINS:origins.join(",")}});
}
await rm(".vercel/output",{recursive:true,force:true});
await mkdir(".vercel/output/static",{recursive:true});
await cp(target==="runtime"?"dist/runtime":"dist/demo",".vercel/output/static",{recursive:true});
await writeFile(".vercel/output/config.json",JSON.stringify({version:3,routes:[{src:"/.*",headers,continue:true},{src:"^/$",dest:"/index.html"},{handle:"filesystem"}]},null,2));
