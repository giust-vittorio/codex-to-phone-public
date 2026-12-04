'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createScope,verifyScope}=require('../bridge/local-scope.cjs');
const {fixture}=require('./web-fixture.cjs');
test('local identity persists and is private; copied installation is rejected',async t=>{
 const f=await fixture(t),home=path.join(f.root,'home'),a=createScope(f.root,home,f.root);
 assert.equal(createScope(f.root,home,f.root).installationId,a.installationId);
 assert.equal(fs.statSync(path.join(f.root,'installation.json')).mode&0o777,0o600);
 const copy=path.join(f.root,'copy');fs.mkdirSync(copy,{mode:0o700});fs.copyFileSync(path.join(f.root,'installation.json'),path.join(copy,'installation.json'));fs.chmodSync(path.join(copy,'installation.json'),0o600);
 assert.throws(()=>verifyScope(copy,home,f.root,a),/directory changed/);
 fs.chmodSync(path.join(copy,'installation.json'),0o644);assert.throws(()=>verifyScope(copy,home,f.root,a),/Invalid/);
});
test('selected legacy local chat works without account metadata or account RPC',async t=>{
 const f=await fixture(t),file=f.rpc.threads.get(f.id).path;
 fs.writeFileSync(file,JSON.stringify({type:'session_meta',payload:{id:f.id,cwd:f.root,source:'vscode'}})+'\n');
 assert.equal((await f.request('/api/chats')).status,200);
 assert.equal((await f.request('/api/messages?thread='+f.id)).status,200);
 assert(!f.rpc.calls.some(c=>c.method.startsWith('account/')));
});
test('replaced home directory invalidates scope before a native call',async t=>{
 const f=await fixture(t),home=path.join(f.root,'home');fs.renameSync(home,home+'.saved');fs.mkdirSync(home,{mode:0o700});
 assert.equal((await f.request('/api/chats')).status,409);assert.equal(f.rpc.calls.length,0);
});
