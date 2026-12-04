'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {ServiceManager, resolveBinary} = require('../bridge/service.cjs');
const {CodexConnection} = require('../bridge/connection.cjs');
const ROOT = path.resolve(__dirname, '..');
const fixtureSource = `
const fs=require('node:fs'),http=require('node:http');
const {WebSocketServer}=require(process.env.PHONE_BRIDGE_FIXTURE_WS);
const endpoint=process.argv[process.argv.indexOf('--listen')+1].slice(7);
const server=http.createServer(),ws=new WebSocketServer({server});
ws.on('connection',s=>s.on('message',raw=>{const v=JSON.parse(raw);if(v.id===undefined)return;
s.send(JSON.stringify({id:v.id,result:{synthetic:true,apiKeyAbsent:!process.env.OPENAI_API_KEY,homeMatches:process.env.CODEX_HOME===process.env.PHONE_BRIDGE_EXPECT_HOME}}));}));
server.listen(endpoint,()=>fs.chmodSync(endpoint,0o600));
process.on('SIGTERM',()=>process.exit(0));
`;
function fixture(t, source = fixtureSource) {
 fs.mkdirSync(path.join(ROOT, 'runtime'), {recursive:true,mode:0o700});
 const root=fs.mkdtempSync(path.join(ROOT,'runtime','svc-'));fs.chmodSync(root,0o700);
 const home=path.join(root,'home');fs.mkdirSync(home,{mode:0o700});
 const extension=path.join(root,'ext'),binary=path.join(extension,'bin',process.arch==='arm64'?'macos-aarch64':'macos-x86_64','codex');
 fs.mkdirSync(path.dirname(binary),{recursive:true});fs.writeFileSync(binary,'#!'+process.execPath+'\n'+source,{mode:0o700});
 const options={runtime:root,workspace:root,codexHome:home,extensionRoot:extension,timeoutMs:4000};
 process.env.PHONE_BRIDGE_FIXTURE_WS=require.resolve('ws');process.env.PHONE_BRIDGE_EXPECT_HOME=home;
 const manager=new ServiceManager(options);
 t.after(async()=>{await manager.stop();fs.rmSync(root,{recursive:true,force:true});delete process.env.PHONE_BRIDGE_FIXTURE_WS;delete process.env.PHONE_BRIDGE_EXPECT_HOME;});
 return {manager,root,options};
}
test('owned service starts once, strips API credentials and stops its own child',async t=>{
 const f=fixture(t);process.env.OPENAI_API_KEY='synthetic-credential';
 try {
  const first=f.manager.start({sessionVerified:true}),second=f.manager.start({sessionVerified:true});assert.equal(first,second);
  const client=await first;const result=await client.call('echo');assert.equal(result.apiKeyAbsent,true);assert.equal(result.homeMatches,true);
  await f.manager.stop();assert.equal(f.manager.child,null);assert(!fs.existsSync(path.join(f.root,'service.lock')));
 }finally{delete process.env.OPENAI_API_KEY;}
});
test('session verification is required before spawning',async t=>{
 const f=fixture(t);await assert.rejects(f.manager.start(),/not confirmed/);assert.equal(f.manager.child,null);
});
test('attach to existing service does not stop its owner',async t=>{
 const f=fixture(t);await f.manager.start({sessionVerified:true});const attached=new ServiceManager(f.options);
 await attached.start();await attached.stop();const client=await CodexConnection.connect({runtime:f.root,endpoint:f.manager.endpoint});
 assert.equal((await client.call('echo')).synthetic,true);client.close();
});
test('occupied lock and ordinary endpoint are preserved',async t=>{
 const f=fixture(t),lock=path.join(f.root,'service.lock');fs.writeFileSync(lock,'preserve',{mode:0o600});
 await assert.rejects(f.manager.start({sessionVerified:true}));assert.equal(fs.readFileSync(lock,'utf8'),'preserve');
 fs.unlinkSync(lock);fs.writeFileSync(f.manager.endpoint,'preserve',{mode:0o600});
 await assert.rejects(f.manager.start({sessionVerified:true}));assert.equal(fs.readFileSync(f.manager.endpoint,'utf8'),'preserve');
});
test('crash and cancellation during startup clean up owned lock',async t=>{
 const failed=fixture(t,'process.exit(2)');await assert.rejects(failed.manager.start({sessionVerified:true}));assert(!fs.existsSync(path.join(failed.root,'service.lock')));
 const delayed=fixture(t,'setInterval(()=>{},1000)');const start=delayed.manager.start({sessionVerified:true});
 const expected=assert.rejects(start);await delayed.manager.stop();await expected;assert.equal(delayed.manager.child,null);
});
test('binary outside selected extension is refused',async t=>{
 const f=fixture(t),binary=resolveBinary(f.options.extensionRoot);fs.unlinkSync(binary);fs.symlinkSync(process.execPath,binary);
 assert.throws(()=>resolveBinary(f.options.extensionRoot));
});
test('removed Codex version resolves the registered local replacement',async t=>{
 const f=fixture(t),parent=path.join(f.root,'extensions'),active=path.join(parent,'openai.chatgpt-new'),target=process.arch==='arm64'?'macos-aarch64':'macos-x86_64',file=path.join(active,'bin',target,'codex');
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'#!/bin/sh\nexit 0\n',{mode:0o700});fs.writeFileSync(path.join(parent,'extensions.json'),JSON.stringify([{identifier:{id:'openai.chatgpt'},location:{path:active}}]));
 assert.equal(resolveBinary(path.join(parent,'openai.chatgpt-removed')),file);
});
