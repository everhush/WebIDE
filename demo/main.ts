import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { TryNixEnvironment, CodeOssEditor, environmentManifestSchema, type WorkspaceSession, type ProcessHandle, type PreviewHandle } from "../src/index";
declare const __RUNTIME_ORIGIN__: string;
declare const __CODE_OSS_AVAILABLE__: boolean;
const get = <T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const status=get<HTMLOutputElement>("status"), manifest=get<HTMLTextAreaElement>("manifest"), source=get<HTMLTextAreaElement>("source"), output=get<HTMLPreElement>("output"), preview=get<HTMLIFrameElement>("web-preview");
const starter={"main.py":"print('Hello from Linux!')\n","index.html":"<!doctype html><h1>Hello from the Linux guest</h1>"};
manifest.value=JSON.stringify({version:1,architecture:"x86_64",runtime:"trynix-qemu-wasm",storePaths:["/nix/store/bszqvgwpxb1gq1xpx8s6qv92wgb9dqli-python3-3.12.14"],caches:[{url:"https://cache.nixos.org",key:"cache.nixos.org-1:6NCHdD59X431o0gWypbMrAURkbJ16ZPMQFGspcDShjY="}],environment:{NO_COLOR:"1"}},null,2);
source.value=starter["main.py"];
const term=new Terminal({convertEol:true});const fit=new FitAddon();term.loadAddon(fit);term.open(get("terminal"));fit.fit();new ResizeObserver(()=>fit.fit()).observe(get("terminal"));
let session:WorkspaceSession|undefined, editor:CodeOssEditor|undefined, process:ProcessHandle|undefined, handle:PreviewHandle|undefined, busy=false;
let unsubscribe:(()=>void)|undefined;
term.onData(data=>session?.terminal().write(data));
function state(message:string){status.textContent=message;get<HTMLButtonElement>("boot").disabled=busy||!!session; for(const id of ["reset","dispose","run","preview","save","refresh"])get<HTMLButtonElement>(id).disabled=busy||!session;}
async function action(fn:()=>Promise<void>){if(busy)return;busy=true;state("Working…");try{await fn();state(session?"Linux ready":"Not started");}catch(error){state("Error: "+String(error));}finally{busy=false;const msg=status.textContent??"";state(msg);}}
async function refresh(){if(!session)return;const files:Record<string,string>={};for(const path of await session.fs.list())if(/\.(py|html|js|ts|json|css|txt|md)$/.test(path))files[path]=await session.fs.read(path);if(editor)await editor.load(files,"main.py");else source.value=files["main.py"]??"";}
async function save(){if(!session)return;const files=editor?await editor.save():{"main.py":source.value};for(const [path,text] of Object.entries(files))await session.fs.write(path,text);}
async function closePreview(){preview.hidden=true;preview.removeAttribute("src");await handle?.close();handle=undefined;await process?.stop();process=undefined;}
get("boot").onclick=()=>void action(async()=>{const parsed=environmentManifestSchema.parse(JSON.parse(manifest.value));const bytes=new TextEncoder().encode(JSON.stringify(parsed));const digest="sha256:"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");const environment=new TryNixEnvironment(get("runtime"),__RUNTIME_ORIGIN__);const started=performance.now();session=await environment.start({reference:{version:1,digest,manifestUrl:new URL("/manifest.json",location.href).href},manifest:parsed,starter});unsubscribe=session.terminal().subscribe(text=>term.write(text));const result=await session.exec("printf WEBIDE_READY; pwd");if(result.exitCode!==0||!result.stdout.includes("WEBIDE_READY")||!result.stdout.includes("/workspace")){await session.dispose();session=undefined;throw Error("Guest command readiness failed");}output.textContent="Guest command ready in "+Math.round(performance.now()-started)+" ms\n"+result.stdout;await refresh();});
get("save").onclick=()=>void action(save);
get("refresh").onclick=()=>void action(refresh);
get("run").onclick=()=>void action(async()=>{await save();const result=await session!.exec("python3 main.py");output.textContent=result.stdout+result.stderr+"\nExit: "+result.exitCode;});
get("preview").onclick=()=>void action(async()=>{await save();await closePreview();process=await session!.spawn("python3 -m http.server 3000 --bind 127.0.0.1",{timeoutMs:0});const ready=await session!.exec("(for i in $(seq 1 30); do python3 -c 'import urllib.request; urllib.request.urlopen(\"http://127.0.0.1:3000/\", timeout=1)' && exit 0; sleep 1; done; exit 1)",{timeoutMs:90000});if(ready.exitCode!==0)throw Error("Guest HTTP server did not become ready");handle=await session!.expose(3000);preview.src=handle.url;preview.hidden=false;});
get("reset").onclick=()=>void action(async()=>{await closePreview();await session!.reset();term.clear();await refresh();});
get("dispose").onclick=()=>void action(async()=>{try{await closePreview();}finally{unsubscribe?.();await session!.dispose();session=undefined;}});
if(__CODE_OSS_AVAILABLE__){editor=new CodeOssEditor(get("editor"));get("editor-status").textContent="Loading Code-OSS";editor.ready().then(()=>{source.hidden=true;get("fallback-label").hidden=true;get("editor-status").textContent="Code-OSS ready";if(session)void action(refresh);}).catch(error=>{editor?.dispose();editor=undefined;get("editor-status").textContent=String(error);});}else get("editor-status").textContent="Code-OSS assets not staged; text editor available.";
