'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {ensureSupervisor,request}=require('../bridge/supervisor.cjs');
const {CodexConnection}=require('../bridge/connection.cjs');
const {shouldProxy}=require('../bridge/cli.cjs');
const ROOT=path.resolve(__dirname,'..');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fixture(t,{web=false,tunnel=false}={}){
 fs.mkdirSync(path.join(ROOT,'runtime'),{recursive:true,mode:0o700});
 const root=fs.mkdtempSync(path.join(ROOT,'runtime','host-'));fs.chmodSync(root,0o700);
 const home=path.join(root,'home');fs.mkdirSync(home,{mode:0o700});
 const extension=path.join(root,'ext'),binary=path.join(extension,'bin',process.arch==='arm64'?'macos-aarch64':'macos-x86_64','codex');fs.mkdirSync(path.dirname(binary),{recursive:true});
 let code=`const fs=require('node:fs'),http=require('node:http');const {WebSocketServer}=require(${JSON.stringify(require.resolve('ws'))});
const file=process.argv[process.argv.indexOf('--listen')+1].slice(7);const server=http.createServer(),ws=new WebSocketServer({server});let counter=0;
ws.on('connection',s=>s.on('message',raw=>{const v=JSON.parse(raw);if(v.id===undefined)return;if(v.method==='increment')counter++;s.send(JSON.stringify({id:v.id,result:{counter,synthetic:true}}));}));server.listen(file,()=>fs.chmodSync(file,0o600));process.stdin.resume();process.stdin.on('end',()=>process.exit(0));process.on('SIGTERM',()=>process.exit(0));`;
 if(web){
  fs.mkdirSync(path.join(home,'sessions'));
  code=`const fs=require('node:fs'),http=require('node:http');const {WebSocketServer}=require(${JSON.stringify(require.resolve('ws'))});const {FakeRPC}=require(${JSON.stringify(path.join(ROOT,'tests/web-fixture.cjs'))});const rpc=new FakeRPC(process.cwd());const id=rpc.add();const select=require(${JSON.stringify(path.join(ROOT,'bridge/local-selection.cjs'))});select.saveSelection(process.cwd(),process.env.CODEX_HOME,process.cwd(),rpc.identity,[rpc.threads.get(id).path]);const file=process.argv[process.argv.indexOf('--listen')+1].slice(7);const server=http.createServer(),ws=new WebSocketServer({server});rpc.on('notification',value=>{for(const socket of ws.clients)socket.send(JSON.stringify(value));});ws.on('connection',socket=>socket.on('message',async raw=>{const value=JSON.parse(raw);if(value.id===undefined)return;try{const result=value.method==='initialize'?{}:value.method==='test/active'?(rpc.threads.values().next().value.status={type:'active'},{}):value.method==='test/idle'?(rpc.threads.values().next().value.status={type:'idle'},{}):await rpc.call(value.method,value.params);socket.send(JSON.stringify({id:value.id,result}));}catch(_){socket.send(JSON.stringify({id:value.id,error:{message:'Synthetic rejection'}}));}}));server.listen(file,()=>fs.chmodSync(file,0o600));process.stdin.resume();process.stdin.on('end',()=>process.exit(0));process.on('SIGTERM',()=>process.exit(0));`;
 }
 fs.writeFileSync(binary,'#!'+process.execPath+'\n'+code,{mode:0o700});
 fs.writeFileSync(path.join(root,'config.json'),JSON.stringify({schema_version:1,display_name:'Synthetic',workspace:root,public_url:'https://bridge.example.invalid',access_key:crypto.randomBytes(32).toString('base64url')}),{mode:0o600});
 let tunnelProfile;
 if(tunnel){const executable=path.join(root,'fake-cloudflared');fs.writeFileSync(executable,'#!'+process.execPath+'\nprocess.stderr.write("https://synthetic-supervisor.trycloudflare.com\\n");setTimeout(()=>process.exit(0),300);',{mode:0o700});tunnelProfile={mode:'quick',binary:executable};}
 fs.writeFileSync(path.join(root,'service.json'),JSON.stringify({sessionVerified:true,codexHome:home,extensionRoot:extension,...(web?{webEnabled:true,identity:require('../bridge/local-scope.cjs').createScope(root,home,root),macGeneration:crypto.randomUUID(),...(tunnelProfile?{tunnel:tunnelProfile}:{})}: {})}),{mode:0o600});
 t.after(async()=>{try{await request(root,'stop');}catch(_){}for(let i=0;i<50&&fs.existsSync(path.join(root,'host.lock'));i++)await wait(100);assert(!fs.existsSync(path.join(root,'host.lock')),'Supervisor did not clean up.');fs.rmSync(root,{recursive:true,force:true});});
 return {root,home};
}
test('persistent supervisor survives clients and shares one engine',async t=>{
 const f=await fixture(t);await Promise.all([ensureSupervisor(f.root),ensureSupervisor(f.root)]);
 const options={runtime:f.root,endpoint:path.join(f.root,'codex.sock')};
 const first=await CodexConnection.connect(options);assert.equal((await first.call('increment')).counter,1);first.close();
 const second=await CodexConnection.connect(options);assert.equal((await second.call('increment')).counter,2);second.close();
 assert.equal((await request(f.root,'status')).ok,true);
});
test('stdio adapter and another client reach the same engine',{timeout:15000},async t=>{
 const f=await fixture(t);await ensureSupervisor(f.root);
 const child=spawn(process.execPath,[path.join(ROOT,'bridge/cli.cjs'),f.root,'app-server','--stdio'],{stdio:['pipe','pipe','pipe'],env:{...process.env,CODEX_HOME:f.home}});
 t.after(()=>child.kill());let buffer='';const answer=new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',()=>reject(Error('Adapter exited before a response.')));child.stdout.on('data',data=>{buffer+=data;if(buffer.includes('\n'))resolve(JSON.parse(buffer.trim()));});});
 child.stdin.write(JSON.stringify({id:1,method:'increment',params:{}})+'\n');assert.equal((await answer).result.counter,1);
 child.stdin.end();await new Promise(resolve=>child.once('close',resolve));
 const client=await CodexConnection.connect({runtime:f.root,endpoint:path.join(f.root,'codex.sock')});assert.equal((await client.call('increment')).counter,2);client.close();
});
test('wrapper routes only normal app-server of selected profile',async t=>{
 const f=await fixture(t);assert(shouldProxy(['app-server','--stdio'],f.home,f.home));
 assert(!shouldProxy(['app-server','--help'],f.home,f.home));assert(!shouldProxy(['--version'],f.home,f.home));assert(!shouldProxy(['app-server','--print-startup-config'],f.home,f.home));assert(!shouldProxy(['app-server'],f.home,f.root));
});

test('full shared pipeline waits for Mac receipt then serves phone and stdio client', {timeout:20000},async t=>{
 const f=await fixture(t,{web:true});const status=await ensureSupervisor(f.root);assert(status.webPort);const key=JSON.parse(fs.readFileSync(path.join(f.root,'config.json'))).access_key,base='http://127.0.0.1:'+status.webPort;
 const headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
 assert.equal((await fetch(base+'/api/chats',{headers})).status,409);
 const child=spawn(process.execPath,[path.join(ROOT,'bridge/cli.cjs'),f.root,'app-server','--stdio'],{env:{...process.env,CODEX_HOME:f.home},stdio:['pipe','pipe','pipe']});t.after(()=>child.kill());
 const replies=new Map();let buffer='';child.stdout.on('data',chunk=>{buffer+=chunk;while(buffer.includes('\n')){const index=buffer.indexOf('\n'),line=buffer.slice(0,index);buffer=buffer.slice(index+1);const value=JSON.parse(line);const next=replies.get(value.id);if(next){replies.delete(value.id);next(value);}}});
 const call=(id,method,params={})=>new Promise(resolve=>{replies.set(id,resolve);child.stdin.write(JSON.stringify({id,method,params})+'\n');});
 await call(1,'initialize',{clientInfo:{name:'Synthetic Mac'},capabilities:{experimentalApi:true}});
 const listed=await fetch(base+'/api/chats',{headers});assert.equal(listed.status,200);const data=await listed.json();assert.equal(data.chats.length,1);
 const message={id:crypto.randomUUID(),thread:data.default,text:'Synthetic phone message',attachments:[]};
 assert.equal((await fetch(base+'/api/messages',{method:'POST',headers,body:JSON.stringify(message)})).status,202);
 const native=await call(2,'thread/read',{threadId:data.default,includeTurns:true});assert.equal(native.result.thread.turns.length,1);assert.equal(native.result.thread.turns[0].items[0].content[0].text,'Synthetic phone message');
 child.stdin.end();await new Promise(resolve=>child.once('close',resolve));
 assert.equal((await fetch(base+'/api/messages?thread='+data.default,{headers})).status,200);
 await request(f.root,'rotate');const newKey=JSON.parse(fs.readFileSync(path.join(f.root,'config.json'))).access_key;assert.notEqual(newKey,key);assert.equal((await fetch(base+'/api/chats',{headers})).status,401);assert.equal((await fetch(base+'/api/chats',{headers:{Authorization:'Bearer '+newKey}})).status,200);
});

test('tunnel loss and restart leave the shared Codex process running', {timeout:20000},async t=>{
 const f=await fixture(t,{web:true,tunnel:true}),first=await ensureSupervisor(f.root,{restartTunnel:true}),profile=JSON.parse(fs.readFileSync(path.join(f.root,'service.json')));fs.writeFileSync(path.join(f.root,'mac-joined.json'),JSON.stringify({generation:profile.macGeneration}),{mode:0o600});
 const key=JSON.parse(fs.readFileSync(path.join(f.root,'config.json'))).access_key,base='http://127.0.0.1:'+first.webPort,headers={Authorization:'Bearer '+key};
 const before=await (await fetch(base+'/api/chats',{headers})).json();for(let i=0;i<30&&(await request(f.root,'status')).remoteAvailable!==false;i++)await wait(100);assert.equal((await request(f.root,'status')).remoteAvailable,false);
 const after=await (await fetch(base+'/api/chats',{headers})).json();assert.equal(after.chats[0].id,before.chats[0].id);
 await ensureSupervisor(f.root,{restartTunnel:true});const again=await (await fetch(base+'/api/chats',{headers})).json();assert.equal(again.chats[0].id,before.chats[0].id);
});

test('local control refuses to shut down during an active turn', {timeout:20000},async t=>{
 const f=await fixture(t,{web:true});await ensureSupervisor(f.root);const client=await CodexConnection.connect({runtime:f.root,endpoint:path.join(f.root,'codex.sock')});
 try{await client.call('test/active');await assert.rejects(request(f.root,'stop'),error=>error.code==='BUSY');assert.equal((await request(f.root,'status')).ok,true);}finally{await client.call('test/idle');client.close();}
});

test('a dead supervisor is recovered without killing processes from PID files', {timeout:20000},async t=>{
 const f=await fixture(t,{web:true});const child=spawn(process.execPath,[path.join(ROOT,'bridge/supervisor.cjs'),f.root],{stdio:'ignore'});t.after(()=>child.kill());
 let ready=false;for(let i=0;i<80;i++){await wait(100);try{await request(f.root,'status');ready=true;break;}catch(_){}}assert(ready);
 child.kill('SIGKILL');await new Promise(resolve=>child.once('close',resolve));await wait(300);
 const recovered=await ensureSupervisor(f.root);assert(recovered.webPort);assert.equal((await request(f.root,'status')).ok,true);
});
