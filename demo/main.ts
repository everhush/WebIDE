import { TryNixEnvironment, createEnvironmentArtifact, workspacePathSchema, type WorkspaceSession, type PreviewHandle } from "../src/index";
declare const __RUNTIME_ORIGIN__: string;
const starter = {"main.py":"print('Hello from Linux!')\n","index.html":"<!doctype html><h1>Hello from the Linux guest</h1>","README.md":"# Browser Linux workspace\n\nOpen the integrated Linux terminal and run `python3 main.py`.\nRun `python3 -m http.server 3000`, then use **Linux: Open Port** in the Command Palette.\nAll execution takes place inside the browser VM.\n"};
const manifest = {version:1,architecture:"x86_64",runtime:"trynix-qemu-wasm",storePaths:["/nix/store/bszqvgwpxb1gq1xpx8s6qv92wgb9dqli-python3-3.12.14"],caches:[{url:"https://cache.nixos.org",key:"cache.nixos.org-1:6NCHdD59X431o0gWypbMrAURkbJ16ZPMQFGspcDShjY="}],environment:{NO_COLOR:"1"}};
const container=document.createElement("div");container.hidden=true;document.body.append(container);
const environment=new TryNixEnvironment(container,__RUNTIME_ORIGIN__);
let boot:Promise<WorkspaceSession>|undefined, session:WorkspaceSession|undefined, unsubscribe:(()=>void)|undefined, buffer="", status="Starting Linux…", lastError="", elapsedMs=0;
const previews=new Map<number,PreviewHandle>();
const quote=(s:string)=>"'"+s.replaceAll("'","'\\''")+"'";
function start(){
  if(!boot){
    status="Starting Linux…";lastError="";buffer="";const begin=performance.now();
    boot=(async()=>{
      const artifact=await createEnvironmentArtifact(manifest,starter,location.href);
      let s:WorkspaceSession|undefined;
      for(let attempt=0;attempt<2;attempt++){
        try{s=await environment.start(artifact);break;}
        catch(e){if(attempt===1||!/(?:Failed to fetch|NetworkError|net::ERR_TIMED_OUT)/i.test(String(e)))throw e;status="Retrying Linux network connection…";await new Promise(resolve=>setTimeout(resolve,1200));}
      }
      if(!s)throw Error("Linux environment could not start");
      try {
        const proof=await s.exec("printf WEBIDE_READY; pwd");
        if(proof.exitCode!==0||!proof.stdout.includes("WEBIDE_READY")||!proof.stdout.includes("/workspace"))throw Error("Guest readiness command failed");
      }catch(e){await s.dispose();throw e;}
      session=s;unsubscribe=s.terminal().subscribe(out=>{buffer=(buffer+out).slice(-200000);});
      elapsedMs=Math.round(performance.now()-begin);status="Linux ready";s.terminal().write("\n");return s;
    })().catch(e=>{status="Linux unavailable";lastError=String(e);throw e;});
    void boot.catch(()=>{});
  }
  return boot;
}
const path=(value:unknown)=>workspacePathSchema.parse(value);
const relative=(value:unknown)=>path(value);
async function run(command:string){const s=await start();const result=await s.exec(command);if(result.exitCode!==0)throw Error(result.stderr||result.stdout||"Linux command failed");return result.stdout;}
async function list(){const s=await start();const files=await s.fs.list();return files;}
let cachedTree: {at:number;value:Promise<{files:string[];dirs:string[]}>}|undefined;
function invalidate(){cachedTree=undefined;}
function tree(){if(cachedTree&&performance.now()-cachedTree.at<750)return cachedTree.value;const value=loadTree();cachedTree={at:performance.now(),value};void value.catch(()=>{if(cachedTree?.value===value)invalidate();});return value;}
async function loadTree(){const files=await list();const dirs=new Set<string>();for(const file of files){const parts=file.split("/");parts.pop();while(parts.length){dirs.add(parts.join("/"));parts.pop();}}const raw=await run("find . -type d -print");for(const line of raw.split(/\r?\n/)){if(line.startsWith("./"))try{dirs.add(path(line.slice(2)));}catch{}}return {files,dirs:[...dirs]};}
async function reset(){invalidate();if(boot)await boot.catch(()=>{});for(const p of previews.values())await p.close().catch(()=>{});previews.clear();unsubscribe?.();if(session)await session.dispose().catch(()=>{});session=undefined;boot=undefined;return start().then(()=>true);}
function command(id:string,handler:(...args:any[])=>unknown){return {id:"webide.host."+id,handler};}
export const linuxCommands=[
  command("start",()=>start().then(()=>true)),
  command("status",()=>({status,error:lastError,elapsedMs})),
  command("tree",tree),
  command("read",async(p)=> (await start()).fs.read(relative(p))),
  command("write",async(p,content)=>{if(typeof content!=="string")throw Error("Only UTF-8 text files are supported");await (await start()).fs.write(relative(p),content);invalidate();}),
  command("mkdir",async(p)=>{await run("mkdir -p -- "+quote(relative(p)));invalidate();}),
  command("rename",async(a,b,overwrite)=>{a=relative(a);b=relative(b);if(!overwrite){const t=await tree();if(t.files.includes(b)||t.dirs.includes(b))throw Error("Target exists");}await run("mv -- "+quote(a)+" "+quote(b));invalidate();}),
  command("delete",async(p,recursive)=>{p=relative(p);const t=await tree();if(t.dirs.includes(p)){await run((recursive?"rm -rf -- ":"rmdir -- ")+quote(p));}else await (await start()).fs.remove(p);invalidate();}),
  command("terminalInput",async(input)=>{if(typeof input==="string"&&input.length<=65536){const terminal=(await start()).terminal();for(let offset=0;offset<input.length;offset+=8000)terminal.write(input.slice(offset,offset+8000));}}),
  command("terminalDrain",()=>{const output=buffer;buffer="";return output;}),
  command("preview",async(port)=>{if(!Number.isInteger(port)||port<1024||port>65535)throw Error("Invalid port");let handle=previews.get(port);if(!handle){handle=await (await start()).expose(port);previews.set(port,handle);}return handle.url;}),
  command("reset",reset)
];
void start();
