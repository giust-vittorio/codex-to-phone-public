'use strict';
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const {fork} = require('node:child_process');
const {privateDirectory, validateSocket} = require('./connection.cjs');
const {loadConfiguration} = require('./config.cjs');
const ownership=require('./ownership.cjs');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function readPrivate(file) {
 const info=fs.lstatSync(file);
 if (!info.isFile() || info.isSymbolicLink() || info.uid!==process.getuid() || (info.mode&0o077) || info.size>16384) throw Error('Private file required.');
 return JSON.parse(fs.readFileSync(file,'utf8'));
}
function readProfile(runtime) {
 const root=privateDirectory(runtime), config=loadConfiguration(root), profile=readPrivate(path.join(root,'service.json'));
 if (profile.sessionVerified!==true || typeof profile.codexHome!=='string' || typeof profile.extensionRoot!=='string') throw Error('Verified local session required.');
 return {runtime:root,workspace:config.workspace,codexHome:profile.codexHome,extensionRoot:profile.extensionRoot,macGeneration:profile.macGeneration,attachment:profile.attachment};
}
function request(runtime,action) {
 return new Promise((resolve,reject)=>{
  let root,state,socket;
  try {root=privateDirectory(runtime);state=readPrivate(path.join(root,'host-state.json'));socket=net.createConnection({path:validateSocket(path.join(root,'host.sock'),root)});} catch(_){reject(Error('Supervisor unavailable.'));return;}
  let buffer='';const timer=setTimeout(()=>{socket.destroy();reject(Error('Supervisor timeout.'));},action==='restartTunnel'?35000:action==='stop'?16000:1000);
  socket.on('error',()=>{clearTimeout(timer);reject(Error('Supervisor unavailable.'));});
  socket.on('connect',()=>socket.write(JSON.stringify({action,nonce:state.nonce})+'\n'));
  socket.on('data',data=>{buffer+=data;if(buffer.length>4096){socket.destroy();clearTimeout(timer);reject(Error('Invalid supervisor response.'));return;}
   if(buffer.includes('\n')){clearTimeout(timer);socket.end();try{const result=JSON.parse(buffer.trim());if(result.ok!==true){const error=Error('Supervisor rejected request.');if(result.code==='busy')error.code='BUSY';throw error;}resolve(result);}catch(error){reject(error);}}});
 });
}
async function ensureSupervisor(runtime,{restartTunnel=false}={}) {
 const root=privateDirectory(runtime);readProfile(root);
 let status;try{status=await request(root,'status');}catch(_){}
 if(status){if(status.localScope!==1)throw Error('An older supervisor must be stopped before using the local selection.');if(restartTunnel&&status.remoteAvailable===false)return request(root,'restartTunnel');return status;}
 const child=fork(__filename,[root],{detached:true,execArgv:[],stdio:['ignore','ignore','ignore','ipc'],env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}});
 child.on('error',()=>{});child.unref();
 if(child.connected)child.disconnect();
 for(let i=0;i<300;i++){await delay(100);let ready;try{ready=await request(root,'status');}catch(_){}if(ready){if(ready.localScope!==1)throw Error('An older supervisor must be stopped before using the local selection.');if(restartTunnel&&ready.remoteAvailable===false)return request(root,'restartTunnel');return ready;}}
 if(child.exitCode===null){child.kill('SIGTERM');for(let i=0;i<30&&child.exitCode===null&&child.signalCode===null;i++)await delay(100);}
 throw Error('Supervisor startup not confirmed.');
}
async function runHost(runtime) {
 const options=readProfile(runtime),root=options.runtime,lock=path.join(root,'host.lock');
 ownership.recover(root,'host');
 const fd=fs.openSync(lock,'wx',0o600),ownedLock=fs.fstatSync(fd),lockRecord={kind:'codex-to-phone-host-v1',owner:ownership.owner(),state:null,control:null};fs.writeFileSync(fd,JSON.stringify(lockRecord));fs.closeSync(fd);
 const {ServiceManager}=require('./service.cjs');let manager,server,web,tunnel,stateInfo,socketInfo,stopping=false,remoteAvailable=null;
 const stateFile=path.join(root,'host-state.json'),endpoint=path.join(root,'host.sock');
 async function finish(){
  if(stopping)return;stopping=true;
  if(server)await new Promise(resolve=>server.close(resolve));
  await tunnel?.stop();await web?.close();await manager?.stop();
  for(const [file,info] of [[endpoint,socketInfo],[stateFile,stateInfo],[lock,ownedLock]]){
   try{const now=fs.lstatSync(file);if(info&&now.dev===info.dev&&now.ino===info.ino)fs.unlinkSync(file);}catch(_){}
  }
 }
 process.once('SIGTERM',()=>void finish());process.once('SIGINT',()=>void finish());
 try {
  if(fs.existsSync(endpoint)||fs.existsSync(stateFile))throw Error();
  const configured=readPrivate(path.join(root,'service.json'));
  if(configured.webEnabled===true)require('./local-scope.cjs').verifyScope(root,options.codexHome,loadConfiguration(root).workspace,configured.identity);
  manager=new ServiceManager(options);const client=await manager.start({sessionVerified:true});
  client.once('disconnected',()=>void finish());if(stopping)throw Error('Supervisor stopping.');
  const profile=readPrivate(path.join(root,'service.json'));
  if(profile.webEnabled===true){
   if(!profile.identity?.installationId)throw Error('Configure the local installation again; account-based profiles are not reused.');
   web=await require('../web/server.cjs').createWebServer({runtime:root,rpc:client,codexHome:options.codexHome,identity:profile.identity,port:profile.port||0,requireMacGeneration:profile.macGeneration||null});
   await web.bridge.verifyIdentity();
   if(profile.tunnel?.mode==='quick'){
    tunnel=new (require('./tunnel.cjs').QuickTunnel)({binary:profile.tunnel.binary,runtime:root,port:web.port,onExit:()=>{remoteAvailable=false;},onURL:url=>{
     const config=loadConfiguration(root);const data={schema_version:config.schema_version,display_name:config.display_name,workspace:config.workspace,public_url:url,access_key:config.access_key};
     const temp=path.join(root,'config-'+crypto.randomUUID()+'.tmp');if(stopping)throw Error('Supervisor stopping.');fs.writeFileSync(temp,JSON.stringify(data),{mode:0o600,flag:'wx'});fs.renameSync(temp,path.join(root,'config.json'));web.setPublicURL(url);
    }});remoteAvailable=false;
   }
  }
  const nonce=crypto.randomBytes(32).toString('base64url');
  fs.writeFileSync(stateFile,JSON.stringify({nonce}),{mode:0o600,flag:'wx'});stateInfo=fs.lstatSync(stateFile);lockRecord.state=ownership.fileIdentity(stateFile);fs.writeFileSync(lock,JSON.stringify(lockRecord));
  server=net.createServer(socket=>{
   socket.setTimeout(1000,()=>socket.destroy());let buffer='';
   socket.on('error',()=>{});socket.on('data',data=>{
    buffer+=data;if(buffer.length>4096){socket.destroy();return;}if(!buffer.includes('\n'))return;
    try{const value=JSON.parse(buffer.trim());if(value.nonce!==nonce||!['status','stop','rotate','restartTunnel'].includes(value.action))throw Error();
     if(value.action==='stop'&&web){
      socket.setTimeout(15000);void(async()=>{try{
       await web.bridge.verifyIdentity();
       if (await web.bridge.busy()) {socket.end('{"ok":false,"code":"busy"}\n');return;}
       socket.once('close',()=>void finish());socket.end('{"ok":true}\n');
      }catch(_){socket.end('{"ok":false}\n');}})();return;
     }
     if(value.action==='rotate'){
      if(!web)throw Error();const config=loadConfiguration(root),key=crypto.randomBytes(32).toString('base64url');const data={schema_version:config.schema_version,display_name:config.display_name,workspace:config.workspace,public_url:config.public_url,access_key:key};const temp=path.join(root,'config-'+crypto.randomUUID()+'.tmp');if(stopping)throw Error('Supervisor stopping.');fs.writeFileSync(temp,JSON.stringify(data),{mode:0o600,flag:'wx'});fs.renameSync(temp,path.join(root,'config.json'));web.setAccessKey(key);
     }
     if(value.action==='restartTunnel'){
      if(!tunnel)throw Error();socket.setTimeout(35000);void(async()=>{try{if(!tunnel.starting){await tunnel.stop();}await tunnel.start();remoteAvailable=true;socket.end(JSON.stringify({ok:true,localScope:1,webPort:web.port,remoteAvailable})+'\n');}catch(_){remoteAvailable=false;socket.end('{"ok":false}\n');}})();return;
     }
     socket.end(JSON.stringify({ok:true,localScope:1,webPort:web?.port||null,remoteAvailable})+'\n');if(value.action==='stop')socket.once('close',()=>void finish());
    }catch(_){socket.end('{"ok":false}\n');}
   });
  });
  let listenPath=endpoint;
  if(Buffer.byteLength(endpoint)>100){
   const native=path.join('/private/tmp','codex-daemon-'+process.getuid());
   if(!fs.existsSync(native))fs.mkdirSync(native,{mode:0o700});privateDirectory(native);
   listenPath=path.join(native,crypto.createHash('sha256').update(endpoint).digest('hex'));
   if(fs.existsSync(listenPath))throw Error('Existing control socket preserved.');
  }
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(listenPath,resolve);});
  fs.chmodSync(listenPath,0o600);
  if(listenPath!==endpoint){fs.symlinkSync(listenPath,endpoint);lockRecord.controlNative={path:listenPath,identity:ownership.fileIdentity(listenPath)};}
  fs.chmodSync(endpoint,0o600);socketInfo=fs.lstatSync(endpoint);lockRecord.control=ownership.fileIdentity(endpoint);fs.writeFileSync(lock,JSON.stringify(lockRecord));
  server.on('error',()=>void finish());
  if(tunnel)void tunnel.start().then(()=>{remoteAvailable=true;}).catch(()=>{remoteAvailable=false;});
 }catch(_){await finish();throw Error('Supervisor failed.');}
}
module.exports={ensureSupervisor,request,readProfile};
if(require.main===module)runHost(process.argv[2]).catch(()=>{process.exitCode=1;});
