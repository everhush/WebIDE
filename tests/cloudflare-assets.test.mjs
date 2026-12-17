import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync, gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";

const preamble = 'const compressed = {"/big.js": {path:"/__webide_gzip/test.gz",type:"text/javascript; charset=utf-8"}};\nconst securityHeaders = {"Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Embedder-Policy":"credentialless"};\n';
const source = preamble + readFileSync(new URL("../scripts/cloudflare-asset-worker.mjs",import.meta.url),"utf8");
const { default: handler } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const raw = "verified bytes";
const gzip = gzipSync(raw);
const env = {ASSETS:{fetch:async request=>new Response(request.method==="HEAD"?null:new URL(request.url).pathname.endsWith("test.gz")?gzip:"index",{headers:{"Content-Type":"application/octet-stream"}})}};
function request(path,init) {return new Request("https://example.invalid"+path,init);}

test("original asset URL serves the verified gzip bytes and JavaScript MIME type", async () => {
  const result=await handler.fetch(request("/big.js",{headers:{"Accept-Encoding":"gzip, deflate, br"}}),env);
  assert.equal(result.status,200);
  assert.equal(result.headers.get("Content-Encoding"),"gzip");
  assert.equal(result.headers.get("Content-Type"),"text/javascript; charset=utf-8");
  assert.equal(gunzipSync(Buffer.from(await result.arrayBuffer())).toString(),raw);
});
test("identity requests receive decompressed bytes and HEAD has no body", async () => {
  const result=await handler.fetch(request("/big.js",{headers:{"Accept-Encoding":"gzip;q=0, identity"}}),env);
  assert.equal(result.headers.get("Content-Encoding"),null);
  assert.equal(await result.text(),raw);
  assert.equal(await (await handler.fetch(request("/big.js",{method:"HEAD"}),env)).text(),"");
});
test("root retains cross-origin isolation, internal compressed asset paths are not publicly routed",async()=>{
  const result=await handler.fetch(request("/"),env);
  assert.equal(await result.text(),"index");
  assert.equal(result.headers.get("Cross-Origin-Embedder-Policy"),"credentialless");
  assert.equal((await handler.fetch(request("/__webide_gzip/test.gz"),env)).status,404);
});
