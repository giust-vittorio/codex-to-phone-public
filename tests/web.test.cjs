const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {fixture}=require('./web-fixture.cjs');
test('two installations reject each other’s keys and foreign chats',async t=>{
 const a=await fixture(t),b=await fixture(t);const list=await a.request('/api/chats');assert.equal(list.status,200);assert.deepEqual(list.data.chats.map(c=>c.id),[a.id]);
 assert.equal((await b.request('/api/chats',undefined,{Authorization:'Bearer '+a.key})).status,401);
 assert.equal((await a.request('/api/messages?thread='+a.unselected)).status,409);
 assert.equal((await a.request('/api/settings?thread='+a.unselected)).status,409);
 assert.equal((await a.request('/api/chats/archive',{thread:a.unselected})).status,409);
 assert(!a.rpc.calls.some(c=>c.method==='thread/list'||c.p.threadId===a.unselected));
 assert.equal((await a.request('/api/messages?thread='+a.foreign)).status,409);assert.equal((await a.request('/api/messages?thread='+b.id)).status,409);
 assert.equal((await a.request('/api/chats',undefined,{Origin:'https://other.example.invalid'})).status,403);
 const status=await new Promise(resolve=>{require('node:http').get(a.base+'/api/chats',{headers:{Host:'other.example.invalid',Authorization:'Bearer '+a.key}},response=>{response.resume();resolve(response.statusCode);});});assert.equal(status,403);
});
test('create blank chat, change model/level/mode and archive',async t=>{
 const f=await fixture(t),created=await f.request('/api/chats/create',{name:''});assert.equal(created.status,201);const id=created.data.thread;assert.equal(created.data.chats.find(c=>c.id===id).name,'Nuova chat');
 for(const mode of ['auto','full','ask']){const result=await f.request('/api/settings',{thread:id,model:'model-two',effort:'high',mode});assert.equal(result.status,200);assert.equal(result.data.mode,mode);assert.equal(result.data.model,'model-two');assert.equal(result.data.effort,'high');}
 const archived=await f.request('/api/chats/archive',{thread:id});assert.equal(archived.status,200);assert(!archived.data.chats.some(c=>c.id===id));
});
test('real HTTP upload, association, idempotent send and history',async t=>{
 const f=await fixture(t);const uploaded=await f.request('/api/uploads',{name:'synthetic.txt',data:Buffer.from('Synthetic fixture').toString('base64')});assert.equal(uploaded.status,201);
 assert.equal(fs.readFileSync(f.server.bridge.uploadInfo(uploaded.data.id).path,'utf8'),'Synthetic fixture');
 const message={id:crypto.randomUUID(),thread:f.id,text:'Synthetic input',attachments:[uploaded.data.id]};assert.equal((await f.request('/api/messages',message)).status,202);assert.equal((await f.request('/api/messages',message)).status,202);
 assert.equal(f.rpc.calls.filter(c=>c.method==='turn/start').length,1);assert.equal((await f.request('/api/uploads/discard',{id:uploaded.data.id})).status,409);
 const history=await f.request('/api/messages?thread='+f.id);assert.equal(history.status,200);assert.equal(history.data.messages[0].text,'Synthetic input');assert.equal(history.data.messages[0].answer,'Synthetic response');assert.equal(history.data.messages[0].attachments[0].name,'synthetic.txt');
});
test('discard unsent upload and reject traversal or malformed input',async t=>{
 const f=await fixture(t);assert.equal((await f.request('/api/uploads',{name:'../private',data:'YQ=='})).status,409);assert.equal((await f.request('/api/uploads',{name:'file.txt',data:'!!'})).status,409);
 const uploaded=await f.request('/api/uploads',{name:'test.txt',data:'YQ=='});assert.equal((await f.request('/api/uploads/discard',{id:uploaded.data.id})).status,200);assert(!fs.existsSync(path.join(f.root,'uploads',uploaded.data.id)));
 assert.equal((await f.request('/api/messages',{id:crypto.randomUUID(),thread:f.foreign,text:'denied'})).status,409);assert(!f.rpc.calls.some(c=>c.method==='turn/start'));
});
test('installation change invalidates access without returning old data',async t=>{const f=await fixture(t);const file=path.join(f.root,'installation.json'),scope=JSON.parse(fs.readFileSync(file));scope.installationId=crypto.randomUUID();fs.writeFileSync(file,JSON.stringify(scope),{mode:0o600});assert.equal((await f.request('/api/chats')).status,409);});
test('approvals are scoped and never autoaccepted',async t=>{
 const f=await fixture(t);let decision;
 await f.server.bridge.handleApproval({method:'item/commandExecution/requestApproval',params:{threadId:f.id,command:'synthetic command'}},value=>{decision=value;});assert.equal(decision,undefined);
 const list=await f.request('/api/approvals?thread='+f.id);assert.equal(list.data.requests.length,1);
 assert.equal((await f.request('/api/approvals/decide',{thread:f.foreign,id:list.data.requests[0].id,accept:true})).status,409);assert.equal(decision,undefined);
 assert.equal((await f.request('/api/approvals/decide',{thread:f.id,id:list.data.requests[0].id,accept:false})).status,200);assert.equal(decision.decision,'decline');
});


test('uncertain submission is not replayed and confirmed history reconciles it',async t=>{
 const f=await fixture(t),original=f.rpc.call.bind(f.rpc);let starts=0;
 f.rpc.call=async(method,params)=>{const result=await original(method,params);if(method==='turn/start'){starts++;throw Error('Synthetic lost response.');}return result;};
 const message={id:crypto.randomUUID(),thread:f.id,text:'Synthetic uncertain submission',attachments:[]};
 assert.equal((await f.request('/api/messages',message)).status,409);assert.equal((await f.request('/api/messages',message)).status,409);assert.equal(starts,1);
 const history=await f.request('/api/messages?thread='+f.id);assert.equal(history.status,200);assert.equal(history.data.messages.length,1);assert.equal(history.data.messages[0].answer,'Synthetic response');
 assert.equal((await f.request('/api/messages',message)).status,202);assert.equal(starts,1);
});
test('empty chats created by this installation remain visible before native history exists',async t=>{
 const f=await fixture(t),original=f.rpc.call.bind(f.rpc);let own;
 f.rpc.call=async(method,params)=>{const result=await original(method,params);if(method==='thread/start'){own=result.thread.id;fs.unlinkSync(result.thread.path);}return result;};
 const created=await f.request('/api/chats/create',{name:'Empty owned chat'});assert.equal(created.status,201);assert(created.data.chats.some(c=>c.id===own));
 assert.equal((await f.request('/api/messages?thread='+own)).status,200);
 const archived=await f.request('/api/chats/archive',{thread:own});assert.equal(archived.status,200);assert(!archived.data.chats.some(c=>c.id===own));
});
test('public pairing challenge proves the selected server without sending the key',async t=>{
 const f=await fixture(t),{verifyRemote}=require('../bridge/pairing.cjs');
 const config={public_url:f.base,access_key:f.key};let sent;
 assert.equal(await verifyRemote(config,{fetcher:async(url,options)=>{sent=options;return fetch(url,options);}}),true);assert.equal(sent.headers,undefined);
 await assert.rejects(verifyRemote({public_url:f.base,access_key:crypto.randomBytes(32).toString('base64url')}));
});
test('HEIC photos are converted locally to a private PNG for native image input',async t=>{
 const f=await fixture(t),{execFileSync}=require('node:child_process');
 const png=path.join(f.root,'synthetic.png'),heic=path.join(f.root,'synthetic.heic');fs.writeFileSync(png,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64'));
 execFileSync('/usr/bin/sips',['-s','format','heic','-z','32','32',png,'--out',heic],{stdio:'ignore'});
 const result=await f.request('/api/uploads',{name:'synthetic.heic',data:fs.readFileSync(heic).toString('base64')});assert.equal(result.status,201);
 const file=f.server.bridge.uploadInfo(result.data.id);assert(file.visionPath.endsWith('preview.png'));assert.equal(fs.statSync(file.visionPath).mode&0o777,0o600);assert.deepEqual(fs.readFileSync(file.visionPath).subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]));
 const sent=await f.request('/api/messages',{id:crypto.randomUUID(),thread:f.id,text:'Synthetic photo test',attachments:[file.id]});assert.equal(sent.status,202);assert(f.rpc.calls.find(c=>c.method==='turn/start').p.input.some(i=>i.type==='localImage'&&i.path===file.visionPath));
});
test('paginated native histories include every page in chronological order',async t=>{
 const f=await fixture(t),thread=f.rpc.threads.get(f.id);thread.historyMode='paginated';const original=f.rpc.call.bind(f.rpc);
 f.rpc.call=async(method,params)=>{if(method==='thread/turns/list'){assert.equal(params.itemsView,'full');return {data:[{id:params.cursor?'turn-two':'turn-one',status:'completed',startedAt:params.cursor?2:1,items:[{type:'userMessage',content:[{type:'text',text:params.cursor?'Second':'First'}]},{type:'agentMessage',phase:'final_answer',text:'Synthetic'}]}],nextCursor:params.cursor?null:'page-two'};}return original(method,params);};
 const result=await f.request('/api/messages?thread='+f.id);assert.equal(result.status,200);assert.deepEqual(result.data.messages.map(message=>message.text),['First','Second']);
});

test('replacing a selected history blocks native reads and phone writes',async t=>{
 const f=await fixture(t);
 const file=f.rpc.threads.get(f.id).path;
 fs.renameSync(file,file+'.saved');
 fs.copyFileSync(file+'.saved',file);
 const start=f.rpc.calls.length;
 assert.deepEqual((await f.request('/api/chats')).data.chats,[]);
 assert.equal((await f.request('/api/messages?thread='+f.id)).status,409);
 assert.equal((await f.request('/api/messages',{id:crypto.randomUUID(),thread:f.id,text:'No write'})).status,409);
 assert.equal(f.rpc.calls.slice(start).length,0);
});

test('browser access remembers the device, revokes it on logout and rejects a wrong explicit key',async t=>{
 const f=await fixture(t);
 const post=(route,headers,body={})=>fetch(f.base+route,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 const login=await post('/api/session',{Authorization:'Bearer '+f.key});
 assert.equal(login.status,200);
 const setCookie=login.headers.get('set-cookie');
 assert.match(setCookie,/HttpOnly; SameSite=Strict; Max-Age=31536000/);
 const cookie=setCookie.split(';')[0];
 const remembered=await fetch(f.base+'/api/chats',{headers:{Cookie:cookie}});
 assert.equal(remembered.status,200);
 const store=path.join(f.root,'browser-sessions.json');
 assert.equal(fs.statSync(store).mode&0o777,0o600);
 assert(!fs.readFileSync(store,'utf8').includes(cookie.split('=')[1]));
 assert.equal((await post('/api/session',{Authorization:'Bearer wrong',Cookie:cookie})).status,401);
 assert.equal((await post('/api/session/logout',{Cookie:cookie,Origin:'https://bridge.example.invalid'})).status,403);
 const out=await post('/api/session/logout',{Cookie:cookie});
 assert.equal(out.status,200);assert.match(out.headers.get('set-cookie'),/Max-Age=0/);
 assert.equal((await fetch(f.base+'/api/chats',{headers:{Cookie:cookie}})).status,401);
 assert.equal((await f.request('/api/chats')).status,200);
});

test('rotating access key revokes remembered devices without changing the local chat scope',async t=>{
 const f=await fixture(t);
 const makeCookie=async key=>{
  const login=await fetch(f.base+'/api/session',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:'{}'});
  assert.equal(login.status,200);return login.headers.get('set-cookie').split(';')[0];
 };
 const old=await makeCookie(f.key),next=crypto.randomBytes(32).toString('base64url');
 f.server.setAccessKey(next);
 assert.equal((await fetch(f.base+'/api/chats',{headers:{Cookie:old}})).status,401);
 const remembered=await fetch(f.base+'/api/chats',{headers:{Cookie:await makeCookie(next)}});
 assert.equal(remembered.status,200);assert.deepEqual((await remembered.json()).chats.map(c=>c.id),[f.id]);
});

test('the Mac can resolve an approval before the phone decides',async t=>{
 const f=await fixture(t);let responses=0;
 await f.server.bridge.handleApproval({id:12,method:'item/commandExecution/requestApproval',params:{threadId:f.id,reason:'Motivo',command:'password=synthetic'}},()=>responses++);
 const first=(await f.request('/api/approvals?thread='+f.id)).data.requests[0];
 assert.equal(first.reason,'Motivo');assert.equal(first.details,'password=[omesso]');
 f.rpc.emit('notification',{method:'serverRequest/resolved',params:{threadId:f.id,requestId:12}});
 assert.deepEqual((await f.request('/api/approvals?thread='+f.id)).data.requests,[]);
 assert.equal((await f.request('/api/approvals/decide',{thread:f.id,id:first.id,accept:true})).data.resolved,true);
 assert.equal(responses,0);
});

test('native settings override stale notifications and a model change preserves sandbox settings',async t=>{
 const f=await fixture(t),native=f.rpc.settings.get(f.id);
 f.rpc.emit('notification',{method:'thread/settings/updated',params:{threadId:f.id,threadSettings:{model:'model-two',effort:'high'}}});
 native.sandboxPolicy={type:'workspaceWrite',networkAccess:true,excludeTmpdirEnvVar:true,excludeSlashTmp:true};
 assert.equal((await f.request('/api/settings?thread='+f.id)).data.model,'model-one');
 const updated=await f.request('/api/settings',{thread:f.id,model:'model-two',effort:'high'});
 assert.equal(updated.status,200);assert.equal(updated.data.mode,null);
 const payload=f.rpc.calls.find(c=>c.method==='thread/settings/update').p;
 assert.equal(payload.sandboxPolicy,undefined);
 assert.equal(f.rpc.settings.get(f.id).sandboxPolicy.networkAccess,true);
});
