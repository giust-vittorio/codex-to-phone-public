'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {setupShared,openPhone}=require('../extension/setup.cjs');
const {QuickTunnel}=require('../bridge/tunnel.cjs');
const {installCloudflared}=require('../bridge/dependencies.cjs');
const ROOT=path.resolve(__dirname,'..');
function fixture(t,{confirm=true,fail=false}={}){
 fs.mkdirSync(path.join(ROOT,'runtime'),{recursive:true,mode:0o700});const root=fs.mkdtempSync(path.join(ROOT,'runtime','setup-'));fs.chmodSync(root,0o700);const home=path.join(root,'home');fs.mkdirSync(home,{mode:0o700});
 fs.writeFileSync(path.join(root,'config.json'),JSON.stringify({schema_version:1,display_name:'Synthetic',workspace:root,public_url:'https://bridge.example.invalid',access_key:crypto.randomBytes(32).toString('base64url')}),{mode:0o600});
 let value,ensured=0,probed=0;const configuration={inspect:()=>({globalValue:value}),update:async(key,next,target)=>{assert.equal(target,2);value=next;}};
 const input=['https://bridge.example.invalid','18766'];const api={Uri:{file:value=>({scheme:'file',fsPath:value})},ConfigurationTarget:{Global:2},extensions:{getExtension:()=>({extensionPath:path.join(root,'ext')})},workspace:{getConfiguration:()=>configuration},commands:{executeCommand:async()=>{throw Error('Unexpected reload in test.');}},window:{showOpenDialog:async()=>[{scheme:'file',fsPath:home}],showQuickPick:async(items)=>({value:items.some(item=>item.value==='custom')?'custom':items.some(item=>item.value==='managed')?'managed':'existing'}),showInputBox:async()=>input.shift(),showInformationMessage:async(text,...args)=>text.startsWith('Sessione rilevata:')?(confirm?'Usa questa sessione':undefined):'Ricaricherò più tardi',showWarningMessage:async()=> 'Ho terminato i turni: prepara il collegamento'}};
 const services={chooseLocalChats:async()=>true,probeSession:async()=>{probed++;return {identity:{userId:'fixture-user',accountId:'fixture-account'},description:'Synthetic account',binary:'synthetic-native'};},ensureSupervisor:async()=>{ensured++;if(fail)throw Error('Synthetic startup failure.');}};
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return {root,api,services,get value(){return value;},get ensured(){return ensured;},get probed(){return probed;}};
}
test('guided setup verifies selected session, records identity and routes only global CLI',async t=>{const f=fixture(t);const result=await setupShared(f.api,{subscriptions:[]},f.root,f.services);assert.equal(result.configured,true);assert.equal(f.probed,1);assert.equal(f.ensured,1);assert.equal(f.value,path.join(f.root,'codex-shared'));const profile=JSON.parse(fs.readFileSync(path.join(f.root,'service.json')));assert(profile.identity.installationId);assert.equal(profile.identity.userId,undefined);assert.equal(profile.webEnabled,true);assert.equal(profile.port,18766);assert.equal(profile.tunnel.mode,'existing');assert(profile.macGeneration);});
test('setup never asks to confirm an account',async t=>{const f=fixture(t);const original=f.api.window.showInformationMessage;f.api.window.showInformationMessage=async(text,...args)=>{assert(!/Sessione rilevata|account|ChatGPT/.test(text));return original(text,...args);};assert.equal((await setupShared(f.api,{subscriptions:[]},f.root,f.services)).configured,true);});
test('startup failure restores CLI and removes only newly created profile',async t=>{const f=fixture(t,{fail:true});await assert.rejects(setupShared(f.api,{subscriptions:[]},f.root,f.services));assert.equal(f.value,undefined);assert(!fs.existsSync(path.join(f.root,'service.json')));assert(!fs.existsSync(path.join(f.root,'routing-backup.json')));assert(fs.existsSync(path.join(f.root,'config.json')));});
test('unverified dependency checksum never installs or executes payload',async t=>{const f=fixture(t);await assert.rejects(installCloudflared(f.root,{fetchArchive:async()=>Buffer.from('Synthetic wrong checksum')}),/checksum/);const tools=path.join(f.root,'tools');assert.deepEqual(fs.readdirSync(tools),[]);});
test('quick tunnel parses one public address and terminates only its child',async t=>{const f=fixture(t),binary=path.join(f.root,'fake-cloudflared');fs.writeFileSync(binary,'#!'+process.execPath+'\nprocess.stderr.write("https://synthetic-tunnel.trycloudflare.com\\n");setInterval(()=>{},1000);process.on("SIGTERM",()=>process.exit(0));',{mode:0o700});let calls=0;const tunnel=new QuickTunnel({runtime:f.root,binary,port:18766,onURL:()=>calls++});try{assert.equal(await tunnel.start(),'https://synthetic-tunnel.trycloudflare.com');assert.equal(calls,1);}finally{await tunnel.stop();}assert.equal(tunnel.child,null);});
test('session probe checks protocol via actual stdio without reading any account and never sends login or turns',async t=>{
 const f=fixture(t),extension=path.join(f.root,'native'),target=process.arch==='arm64'?'macos-aarch64':'macos-x86_64',binary=path.join(extension,'bin',target,'codex'),record=path.join(f.root,'methods.jsonl');fs.mkdirSync(path.dirname(binary),{recursive:true});
 const script=`const fs=require('node:fs'),rl=require('node:readline').createInterface({input:process.stdin});rl.on('line',line=>{const value=JSON.parse(line);fs.appendFileSync(${JSON.stringify(record)},JSON.stringify(value.method)+'\\n');if(value.id===undefined)return;const result=value.method==='account/read'?{account:{type:'chatgpt',email:'Synthetic account'},userId:'fixture-user',workspaceRouting:{chatgptAccountId:'fixture-account'}}:{};process.stdout.write(JSON.stringify({id:value.id,result})+'\\n');});`;
 fs.writeFileSync(binary,'#!'+process.execPath+'\n'+script,{mode:0o700});
 const {probeSession}=require('../bridge/session.cjs');const home=path.join(f.root,'home');fs.chmodSync(home,0o755);
 const result=await probeSession({extensionRoot:extension,codexHome:home,workspace:f.root});assert.equal(result.identity,undefined);assert.equal(result.binary,binary);assert.equal(fs.statSync(home).mode&0o777,0o755);
 assert.deepEqual(fs.readFileSync(record,'utf8').trim().split('\n').map(JSON.parse),['initialize','initialized']);
});
test('automatic connection keeps CLI and skips account, probe, reload and idle prompts',async t=>{
 const f=fixture(t),net=require('node:net'),{captureAttachment}=require('../bridge/attachment.cjs');
 const endpoint=path.join(f.root,'s'),server=net.createServer();await new Promise(resolve=>server.listen(endpoint,resolve));fs.chmodSync(endpoint,0o600);t.after(()=>new Promise(resolve=>server.close(resolve)));
 const ext=path.join(f.root,'ext'),binary=path.join(ext,'bin',process.arch==='arm64'?'macos-aarch64':'macos-x86_64','codex');fs.mkdirSync(path.dirname(binary),{recursive:true});fs.writeFileSync(binary,'#!/bin/sh\nexit 99\n',{mode:0o700});
 f.services.discoverServices=async()=>[{pid:123,attachment:captureAttachment(f.root,endpoint)}];f.services.probeSession=async()=>{throw Error('Unexpected probe');};
 f.api.window.showWarningMessage=async()=>{throw Error('Unexpected idle prompt');};
 f.api.window.showQuickPick=async items=>({value:items.some(i=>i.value==='custom')?'custom':items.some(i=>i.value==='auto')?'auto':'existing'});
 const result=await setupShared(f.api,{subscriptions:[]},f.root,f.services);assert.equal(result.attached,true);assert.equal(f.value,undefined);assert.equal(f.ensured,1);const profile=JSON.parse(fs.readFileSync(path.join(f.root,'service.json')));assert(profile.attachment);assert.equal(profile.macGeneration,undefined);
});
test('no automatic candidate can be cancelled without changing CLI or creating service',async t=>{
 const f=fixture(t);f.services.discoverServices=async()=>[];f.api.window.showQuickPick=async items=>({value:items.some(i=>i.value==='custom')?'custom':items.some(i=>i.value==='auto')?'auto':'cancel'});
 assert.equal((await setupShared(f.api,{subscriptions:[]},f.root,f.services)).cancelled,true);assert.equal(f.value,undefined);assert.equal(f.ensured,0);assert(!fs.existsSync(path.join(f.root,'service.json')));
});
