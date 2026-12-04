'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {loadConfiguration}=require('../bridge/config.cjs');
const {ChatBridge}=require('./chat.cjs');
const {browserSessions,readCookie,sessionCookie}=require('./browser-sessions.cjs');
async function createWebServer({runtime,rpc,codexHome,identity,port=0,requireMacGeneration=null}){
 const config=loadConfiguration(runtime),bridge=new ChatBridge({runtime,rpc,codexHome,identity,workspace:config.workspace});
 const sessions=browserSessions(bridge);
 let accessKey=config.access_key,publicURL=config.public_url,publicHost=new URL(config.public_url).host;let failed=0,windowStart=Date.now();
 const server=http.createServer(async(req,res)=>{
  const reply=(status,value,type='application/json; charset=utf-8',extraHeaders={})=>{
   const body=Buffer.isBuffer(value)?value:Buffer.from(type.startsWith('application/json')?JSON.stringify(value):value);
   res.writeHead(status,{...extraHeaders,'Content-Type':type,'Content-Length':body.length,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});res.end(body);
  };
  try{
   const localHost='127.0.0.1:'+server.address().port;
   if(![localHost,'localhost:'+server.address().port,publicHost].includes(req.headers.host))return reply(403,{error:'Host non autorizzato.'});
   const isLocal=[localHost,'localhost:'+server.address().port].includes(req.headers.host);
   const origin=isLocal?'http://'+req.headers.host:publicURL;
   if(req.headers.origin&&req.headers.origin!==origin)return reply(403,{error:'Origine non autorizzata.'});
   const url=new URL(req.url,'http://localhost'),route=url.pathname;
   if(route==='/pairing-check'&&req.method==='GET'){const nonce=url.searchParams.get('nonce');if(!nonce||!/^[a-zA-Z0-9_-]{20,128}$/.test(nonce))return reply(400,{error:'Richiesta non valida.'});return reply(200,{nonce,proof:require('../bridge/pairing.cjs').proof(accessKey,nonce)});}
   if(!route.startsWith('/api/')){
    if(req.method!=='GET')return reply(405,{error:'Metodo non consentito.'});
    const assets={'/':['index.html','text/html; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/locales.js':['locales.js','text/javascript; charset=utf-8'],'/i18n.js':['i18n.js','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8']};
    if(!assets[route])return reply(404,{error:'Non trovato.'});
    const [file,type]=assets[route];return reply(200,fs.readFileSync(path.join(__dirname,'static',file)),type);
   }
   const expected=Buffer.from('Bearer '+accessKey),actual=Buffer.from(req.headers.authorization||'');
   const bearer=expected.length===actual.length&&crypto.timingSafeEqual(expected,actual);
   const cookie=readCookie(req.headers.cookie);
   const cookieValid=!bearer&&sessions.valid(cookie,accessKey);
   if(route==='/api/session'&&req.method==='GET'&&!actual.length&&!cookieValid)
    return reply(401,{authenticated:false});
   if(!(bearer||(!actual.length&&cookieValid))){
    if(Date.now()-windowStart>60000){failed=0;windowStart=Date.now();}return reply(++failed>20?429:401,{error:'Accesso richiesto.'});
   }
   if(route==='/api/session'&&req.method==='GET')return reply(200,{authenticated:true});
   if(requireMacGeneration&&route!=='/api/session/logout'){let receipt;try{receipt=bridge.readLocal(path.join(runtime,'mac-joined.json'),null);}catch(_){}if(receipt?.generation!==requireMacGeneration)return reply(409,{error:'Ricarica prima il client Codex sul computer per completare il collegamento condiviso.'});}
   if(!['GET','POST'].includes(req.method))return reply(405,{error:'Metodo non consentito.'});
   let data={};
   if(req.method==='POST'){
    if(req.headers['content-type']?.split(';')[0]!=='application/json')return reply(415,{error:'Formato non supportato.'});
    if(Number(req.headers['content-length']||0)>13*1024*1024)return reply(413,{error:'Allegato troppo grande.'});
    let length=0,chunks=[];for await(const chunk of req){length+=chunk.length;if(length>13*1024*1024){reply(413,{error:'Allegato troppo grande.'});req.destroy();return;}chunks.push(chunk);}
    try{data=JSON.parse(Buffer.concat(chunks));if(!data||typeof data!=='object'||Array.isArray(data))throw Error();}catch(_){return reply(400,{error:'Richiesta non valida.'});}
   }
   const id=url.searchParams.get('thread')||data.thread;
   if(req.method==='GET'){
    if(route==='/api/chats')return reply(200,await bridge.list());
    if(route==='/api/messages')return reply(200,await bridge.messages(id));
    if(route==='/api/settings')return reply(200,await bridge.state(id));
    if(route==='/api/approvals')return reply(200,await bridge.approvalList(id));
    if(route==='/api/status'){await bridge.verifyIdentity();return reply(200,{shared:true,name:config.display_name});}
   }else{
    if(route==='/api/session'){
     await bridge.verifyIdentity();
     const token=sessions.issue(cookie,accessKey);
     return reply(200,{authenticated:true},undefined,{'Set-Cookie':sessionCookie(token,!isLocal)});
    }
    if(route==='/api/session/logout'){
     sessions.revoke(cookie,accessKey);
     if(Array.isArray(data.discard)){
      for(const upload of new Set(data.discard.slice(0,100))){
       try{await bridge.discard(upload);}catch(_){}
      }
     }
     return reply(200,{authenticated:false},undefined,{'Set-Cookie':sessionCookie('',!isLocal)});
    }
    if(route==='/api/chats/create')return reply(201,await bridge.create(data.name));
    if(route==='/api/chats/archive')return reply(200,await bridge.archive(data.thread));
    if(route==='/api/messages')return reply(202,await bridge.send(data));
    if(route==='/api/uploads')return reply(201,await bridge.upload(data.name,data.data));
    if(route==='/api/uploads/discard')return reply(200,await bridge.discard(data.id));
    if(route==='/api/settings')return reply(200,await bridge.update(data.thread,data));
    if(route==='/api/approvals/decide')return reply(200,await bridge.decide(data.thread,data.id,data.accept));
   }
   return reply(404,{error:'Non trovato.'});
  }catch(_){if(!res.headersSent)reply(409,{error:'Operazione non confermata. Controlla la sessione e la chat sul computer prima di riprovare.'});else res.destroy();}
 });
 server.maxConnections=32;server.maxRequestsPerSocket=1000;server.headersTimeout=15000;server.requestTimeout=30000;server.maxHeadersCount=40;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 return {port:server.address().port,bridge,setAccessKey(value){if(typeof value!=='string'||!/^[A-Za-z0-9_-]{40,}$/.test(value))throw Error('Invalid access key.');accessKey=value;},setPublicURL(value){const parsed=new URL(value);if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.search||parsed.hash||parsed.pathname!=='/')throw Error('Invalid public address.');publicURL=value;publicHost=parsed.host;},async close(){bridge.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
}
module.exports={createWebServer};
