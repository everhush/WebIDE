import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { readdir, readFile, writeFile, mkdir, unlink, stat, rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { join, relative, resolve, extname } from "node:path";
import { execFileSync } from "node:child_process";

const LIMIT = 25 * 1024 * 1024;
function exactOrigin(value) {
  const url = new URL(value ?? "");
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw Error("An exact HTTPS origin is required");
  return url.origin;
}
function workerName(value) {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(value)) throw Error("Invalid Worker name");
  return value;
}
const appOrigin = exactOrigin(process.env.WEBIDE_APP_ORIGIN);
const runtimeOrigin = exactOrigin(process.env.WEBIDE_RUNTIME_ORIGIN);
if (appOrigin === runtimeOrigin) throw Error("Playground and runtime must use different origins");
const appName = workerName(process.env.WEBIDE_APP_WORKER ?? "webide");
const runtimeName = workerName(process.env.WEBIDE_RUNTIME_WORKER ?? "webide-runtime");
const input = resolve(process.env.WEBIDE_DEPLOY_INPUTS_DIR ?? ".data/deploy-inputs");
const archive = join(input, "code-oss.tgz");
const expected = process.env.CODE_OSS_SHA256 ?? (await readFile(join(input, "code-oss.sha256"), "utf8")).trim();
if (!/^[a-f0-9]{64}$/.test(expected) || createHash("sha256").update(await readFile(archive)).digest("hex") !== expected) throw Error("Code-OSS archive checksum mismatch");
const env = {...process.env, CODE_OSS_ARCHIVE:archive, CODE_OSS_SHA256:expected, WEBIDE_REQUIRE_CODE_OSS:"1", WEBIDE_RUNTIME_ORIGIN:runtimeOrigin, WEBIDE_ASSET_DIR:join(input,"runtime"), WEBIDE_APP_ORIGINS:appOrigin};
execFileSync("npm", ["run", "build"], {stdio:"inherit",env});
await rm("dist/runtime",{recursive:true,force:true});
execFileSync("npm", ["run", "build:runtime"], {stdio:"inherit",env});
await mkdir("dist/cloudflare",{recursive:true});
const common = {"Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Embedder-Policy":"credentialless","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"cross-origin"};
const types = {".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".wasm":"application/wasm",".json":"application/json",".css":"text/css; charset=utf-8"};
async function prepare(target,root,name,headers) {
  const compressed = {};
  async function walk(dir) {
    for (const entry of await readdir(dir,{withFileTypes:true})) {
      const file = join(dir,entry.name);
      if (entry.isDirectory()) { await walk(file); continue; }
      if (!entry.isFile()) throw Error("Unexpected symlink or non-file: "+file);
      if ((await stat(file)).size <= LIMIT) continue;
      const pathname = "/" + relative(root,file).split("/").map(encodeURIComponent).join("/");
      const digest = createHash("sha256").update(pathname).digest("hex");
      const encodedPath = "/__webide_gzip/" + digest + ".gz";
      const dest = join(root,encodedPath.slice(1));
      await mkdir(join(root,"__webide_gzip"),{recursive:true});
      await pipeline(createReadStream(file),createGzip({level:9}),createWriteStream(dest));
      if ((await stat(dest)).size > LIMIT) throw Error("Compressed asset exceeds Cloudflare limit: "+pathname);
      compressed[pathname] = {path:encodedPath,type:types[extname(file)]??"application/octet-stream"};
      await unlink(file);
    }
  }
  await walk(root);
  await writeFile(join(root,"_headers"),"/*\n"+Object.entries(headers).map(([k,v])=>"  "+k+": "+v).join("\n")+"\n");
  const worker = `const compressed = ${JSON.stringify(compressed)};\nconst securityHeaders = ${JSON.stringify(headers)};\n` + await readFile("scripts/cloudflare-asset-worker.mjs","utf8");
  await writeFile("dist/cloudflare/"+target+".mjs",worker);
  const config = {name,main:target+".mjs",compatibility_date:"2026-12-10",workers_dev:true,preview_urls:false,assets:{directory:relative("dist/cloudflare",root),binding:"ASSETS",html_handling:"none",run_worker_first:["/",...Object.keys(compressed),"/__webide_gzip/*"]}};
  await writeFile("dist/cloudflare/"+target+".json",JSON.stringify(config,null,2)+"\n");
  console.log(target+": "+Object.keys(compressed).length+" oversized assets staged as gzip");
}
await prepare("runtime","dist/runtime",runtimeName,{...common,"Access-Control-Allow-Origin":"*"});
await prepare("playground","dist/demo",appName,{...common,"Permissions-Policy":'cross-origin-isolated=(self "'+runtimeOrigin+'")'});
