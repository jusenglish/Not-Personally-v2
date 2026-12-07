import {createServer} from 'node:http';
import {openRooms} from './storage.mjs';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {networkInterfaces} from 'node:os';
import QRCode from './vendor/QRCode/index.js';
import {api} from './api.mjs';

const root=dirname(fileURLToPath(import.meta.url));
const path=process.env.ROOM_DB || join(root,'data','rooms.sqlite');
const db=openRooms(path);
const publicFiles={'/':['index.html','text/html'],'/style.css':['style.css','text/css'],'/app.js':['app.js','application/javascript']};
const addresses=Object.values(networkInterfaces()).flat().filter(n=>!n.internal && n.family==='IPv4').map(n=>n.address);
const port=Number(process.env.PORT || 3125);

function qr(text) {
  const code=new QRCode(-1,1);
  code.addData(text);code.make();
  const n=code.getModuleCount();
  let path='';
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) if(code.isDark(y,x)) path+='M'+(x+4)+' '+(y+4)+'h1v1h-1z';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+(n+8)+' '+(n+8)+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="'+path+'"/></svg>';
}
createServer(async (req,res)=>{
  const send=(status,type,data)=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(data);};
  try {
    const origin=(process.env.RENDER || req.socket.encrypted?'https://':'http://')+req.headers.host;
    const url=new URL(req.url,origin);
    if(url.pathname==='/healthz') return send(200,'application/json','{"ok":true}');
    if(url.pathname==='/join-origin') {
      const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
      const lan=addresses.find(a=>!a.startsWith('192.168.56.')) || addresses[0];
      return send(200,'application/json',JSON.stringify({origin:local && lan?'http://'+lan+':'+port:null}));
    }
    if(url.pathname==='/qr.svg') {
      const link=url.searchParams.get('link') || '';
      if(link.length>512 || !/^https?:\/\//.test(link)) return send(400,'text/plain','Invalid link');
      return send(200,'image/svg+xml',qr(link));
    }
    if(url.pathname.startsWith('/api/')) {
      let body='';req.setEncoding('utf8');
      for await(const chunk of req) {body+=chunk;if(body.length>3000) return send(413,'application/json','{"error":"Request too large."}');}
      const request=new Request(url,{headers:req.headers,method:req.method,body:req.method==='POST'?body:undefined});
      const result=await api(request,db);
      return send(result.status,'application/json',await result.text());
    }
    const file=Object.hasOwn(publicFiles,url.pathname) && publicFiles[url.pathname];
    if(file && req.method==='GET') return send(200,file[1]+'; charset=utf-8',readFileSync(join(root,'public',file[0])));
    send(404,'text/plain','Not found');
  } catch (e) {console.error('Request failed:',e.name);send(500,'application/json','{"error":"Server unavailable. Retry shortly."}');}
}).listen(port,'0.0.0.0',()=>console.log('Hot Seat on port '+port+' · '+addresses.map(a=>'http://'+a+':'+port).join(' · ')));

