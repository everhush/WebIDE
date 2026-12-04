import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
const root=resolve(process.argv[2]); const port=Number(process.argv[3]);
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.svg':'image/svg+xml','.woff2':'font/woff2','.ttf':'font/ttf','.woff':'font/woff','.cjs':'text/javascript','.mjs':'text/javascript','.png':'image/png','.ico':'image/x-icon','.webp':'image/webp','.mp3':'audio/mpeg'};
createServer(async(req,res)=>{
  res.setHeader('Cross-Origin-Opener-Policy','same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy','credentialless');
  res.setHeader('Cross-Origin-Resource-Policy','cross-origin');
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Permissions-Policy','cross-origin-isolated=(self "http://127.0.0.1:3001")');
  res.setHeader('X-Content-Type-Options','nosniff');
  try{
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!file.startsWith(root+'/')||!(await stat(file)).isFile()) throw Error();
    res.setHeader('Content-Type',types[extname(file)]??'application/octet-stream');res.end(await readFile(file));
  }catch{res.statusCode=404;res.end('Not found');}
}).listen(port,'127.0.0.1');
