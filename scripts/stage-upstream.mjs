import { readFile, mkdir, copyFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
const source=resolve(process.argv[2]??"");
const target=resolve(process.argv[3]??".data/pinned-runtime");
const pins=JSON.parse(await readFile("runtime/engine-pins.json","utf8"));
const dirs=(await readdir(source,{withFileTypes:true})).filter(x=>x.isDirectory()&&/^js\.[a-f0-9]+$/.test(x.name));
if(dirs.length!==1) throw Error("Expected one upstream versioned JavaScript directory");
for(const file of pins.files){
  const upstream=file.path==="pty.js"?"vendor/xterm-pty.js":file.path.startsWith("upstream/js/")?file.path.replace("upstream/js/",dirs[0].name+"/"):file.path.replace(/^upstream\//,"");
  const from=resolve(source,upstream),to=resolve(target,file.path);
  if(!from.startsWith(source+"/")||!to.startsWith(target+"/"))throw Error("Invalid asset path");
  const actual=createHash("sha256").update(await readFile(from)).digest("hex");
  if(actual!==file.sha256)throw Error("Pinned upstream build mismatch: "+file.path+" expected "+file.sha256+" received "+actual);
  await mkdir(dirname(to),{recursive:true});await copyFile(from,to);
  console.log("Verified",file.path,actual);
}
