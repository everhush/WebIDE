const vscode = require("vscode");
const host = (name,...args)=>vscode.commands.executeCommand("webide.host."+name,...args);
const encoder=new TextEncoder(), decoder=new TextDecoder("utf-8",{fatal:true});
const root=vscode.Uri.parse("webide:/workspace");
function relative(uri){if(uri.scheme!=="webide"||!(uri.path==="/workspace"||uri.path.startsWith("/workspace/")))throw vscode.FileSystemError.NoPermissions(uri);return uri.path.slice("/workspace".length).replace(/^\//,"");}
function uri(path){return root.with({path:"/workspace"+(path?"/"+path:"")});}
let terminal, timer, refreshTimer, lastTree="", statusBar, closing=false;
const emitter=new vscode.EventEmitter();
async function tree(){return host("tree");}
async function refresh(){try{const t=await tree();const next=JSON.stringify(t);if(next!==lastTree){lastTree=next;emitter.fire([{type:vscode.FileChangeType.Changed,uri:root}]);}}catch{}}
const provider={
 onDidChangeFile:emitter.event,
 watch(){return new vscode.Disposable(()=>{});},
 async stat(u){const p=relative(u);if(!p)return {type:vscode.FileType.Directory,ctime:0,mtime:0,size:0};const t=await tree();if(t.dirs.includes(p))return {type:vscode.FileType.Directory,ctime:0,mtime:0,size:0};if(!t.files.includes(p))throw vscode.FileSystemError.FileNotFound(u);const content=await host("read",p);return {type:vscode.FileType.File,ctime:0,mtime:0,size:encoder.encode(content).length};},
 async readDirectory(u){const p=relative(u), prefix=p?p+"/":"";const t=await tree();if(p&&!t.dirs.includes(p))throw vscode.FileSystemError.FileNotFound(u);const entries=new Map();for(const dir of t.dirs){if(dir.startsWith(prefix)&&dir!==p){const part=dir.slice(prefix.length);if(part&&!part.includes("/"))entries.set(part,vscode.FileType.Directory);}}for(const file of t.files){if(file.startsWith(prefix)){const part=file.slice(prefix.length);if(part&&!part.includes("/"))entries.set(part,vscode.FileType.File);}}return [...entries];},
 async readFile(u){return encoder.encode(await host("read",relative(u)));},
 async writeFile(u,bytes,options){const p=relative(u);const t=await tree();const exists=t.files.includes(p);if(t.dirs.includes(p))throw vscode.FileSystemError.FileIsADirectory(u);if(exists&&!options.overwrite)throw vscode.FileSystemError.FileExists(u);if(!exists&&!options.create)throw vscode.FileSystemError.FileNotFound(u);await host("write",p,decoder.decode(bytes));emitter.fire([{type:exists?vscode.FileChangeType.Changed:vscode.FileChangeType.Created,uri:u},{type:vscode.FileChangeType.Changed,uri:root}]);},
 async createDirectory(u){await host("mkdir",relative(u));emitter.fire([{type:vscode.FileChangeType.Created,uri:u},{type:vscode.FileChangeType.Changed,uri:root}]);},
 async rename(a,b,options){await host("rename",relative(a),relative(b),options.overwrite);emitter.fire([{type:vscode.FileChangeType.Deleted,uri:a},{type:vscode.FileChangeType.Created,uri:b},{type:vscode.FileChangeType.Changed,uri:root}]);},
 async delete(u,options){await host("delete",relative(u),options.recursive);emitter.fire([{type:vscode.FileChangeType.Deleted,uri:u},{type:vscode.FileChangeType.Changed,uri:root}]);}
};
function terminalOptions(){
 const write=new vscode.EventEmitter(), end=new vscode.EventEmitter();
 let active=true, ready=false, draining=false, inputQueue=Promise.resolve();
 const pty={
  onDidWrite:write.event,onDidClose:end.event,
  open(){write.fire("Starting browser Linux…\r\n");host("start").then(()=>{if(!active)return;ready=true;write.fire("Linux ready\r\n");return host("terminalInput","\n");}).catch(e=>write.fire("\r\n"+String(e)+"\r\n"));timer=setInterval(async()=>{if(!active||draining)return;draining=true;try{const data=await host("terminalDrain");if(data)write.fire(data);}catch{}finally{draining=false;}},100);},
  close(){active=false;clearInterval(timer);terminal=undefined;write.dispose();end.dispose();},
  handleInput(input){if(ready)inputQueue=inputQueue.then(()=>host("terminalInput",input)).catch(e=>write.fire("\r\n"+String(e)+"\r\n"));}
 };
 return {name:"Linux",pty};
}
function openTerminal(){if(terminal){terminal.show();return;}terminal=vscode.window.createTerminal(terminalOptions());terminal.show();}
function activate(context){
 context.subscriptions.push(vscode.workspace.registerFileSystemProvider("webide",provider,{isCaseSensitive:true}),emitter);
 statusBar=vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left,100);statusBar.text="$(sync~spin) Starting Linux";statusBar.command="webide.linux.terminal";statusBar.show();context.subscriptions.push(statusBar);
 context.subscriptions.push(vscode.commands.registerCommand("webide.linux.terminal",openTerminal),
 vscode.commands.registerCommand("webide.linux.preview",async()=>{const value=await vscode.window.showInputBox({prompt:"Guest HTTP port",value:"3000",validateInput:x=>/^\d+$/.test(x)&&Number(x)>=1024&&Number(x)<=65535?undefined:"Enter a port from 1024 to 65535"});if(!value)return;try{const url=await host("preview",Number(value));await vscode.env.openExternal(vscode.Uri.parse(url));}catch(e){vscode.window.showErrorMessage(String(e));}}),
 vscode.commands.registerCommand("webide.linux.refresh",async()=>{await refresh();const t=await tree();emitter.fire(t.files.map(p=>({type:vscode.FileChangeType.Changed,uri:uri(p)})));}),
 vscode.commands.registerCommand("webide.linux.reset",async()=>{const confirmed=await vscode.window.showWarningMessage("Reset Linux and discard workspace changes?",{modal:true},"Reset");if(confirmed!=="Reset")return;terminal?.dispose();statusBar.text="$(sync~spin) Starting Linux";try{await host("reset");statusBar.text="$(check) Linux ready";await refresh();openTerminal();}catch(e){statusBar.text="$(error) Linux unavailable";vscode.window.showErrorMessage(String(e));}}));
 refreshTimer=setInterval(()=>{if(!closing)void refresh();},4000);
 context.subscriptions.push(new vscode.Disposable(()=>{closing=true;clearInterval(refreshTimer);clearInterval(timer);terminal?.dispose();}));
 void host("start").then(async()=>{const s=await host("status");statusBar.text="$(check) Linux ready";statusBar.tooltip="Browser Linux ready in "+s.elapsedMs+" ms";openTerminal();await refresh();if(!vscode.window.activeTextEditor)try{await vscode.window.showTextDocument(uri("main.py"),{preserveFocus:true});}catch(e){console.warn("Initial editor could not open:",e);}}).catch(e=>{statusBar.text="$(error) Linux unavailable";statusBar.tooltip=String(e);vscode.window.showErrorMessage(String(e));});
}
module.exports={activate};
