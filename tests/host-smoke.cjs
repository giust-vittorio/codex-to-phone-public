'use strict';
// Run only through VS Code --extensionTestsPath, in an isolated profile.
// The isolated test extensions directory must include a helper contribution registering
// codexToPhoneSynthetic.cliExecutable (string, default empty); never add it to production.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
async function run() {
 const extension = vscode.extensions.getExtension('codex-to-phone-dev.codex-to-phone');
 assert(extension, 'Development extension unavailable.');
 await extension.activate();
 assert(extension.isActive);
 assert(vscode.workspace.isTrusted, 'Isolated test workspace must be trusted.');
 const commands = await vscode.commands.getCommands(true);
 for (const action of ['configure', 'check', 'start', 'stop','setup','open','restore','shutdown','rotate']) assert(commands.includes('codexToPhone.' + action));
 await vscode.commands.executeCommand('codexToPhone.stop');
 // Exercise the real input UI, cancelling before any settings are collected or saved.
 const wizard = vscode.commands.executeCommand('codexToPhone.configure');
 await wait(800);
 await vscode.commands.executeCommand('workbench.action.closeQuickOpen');
 await Promise.race([wizard, wait(5000).then(() => {throw Error('Wizard cancellation timed out.');})]);
 const fixtureRoot=path.join(path.dirname(process.env.PHONE_BRIDGE_TEST_RESULT),'routing-fixture');fs.mkdirSync(fixtureRoot,{mode:0o700});
 const routing=require(path.join(extension.extensionPath,'bridge/routing.cjs'));
 const config=vscode.workspace.getConfiguration('codexToPhoneSynthetic'),before=config.inspect('cliExecutable')?.globalValue;
 const launcher=routing.createLauncher(fixtureRoot);await routing.installRouting(config,fixtureRoot,launcher,'synthetic-native',vscode.ConfigurationTarget.Global);
 assert.equal(config.inspect('cliExecutable').globalValue,launcher);
 await routing.restoreRouting(config,fixtureRoot,launcher,vscode.ConfigurationTarget.Global);assert.equal(config.inspect('cliExecutable')?.globalValue,before);
 const node=process.env.PHONE_BRIDGE_TEST_NODE;if(!node)throw Error('Explicit test Node binary required.');
 const home=path.join(fixtureRoot,'home');fs.mkdirSync(home,{mode:0o700});
 const nativeRoot=path.join(fixtureRoot,'native'),binary=path.join(nativeRoot,'bin',process.arch==='arm64'?'macos-aarch64':'macos-x86_64','codex');fs.mkdirSync(path.dirname(binary),{recursive:true});
 const serverFile=path.join(fixtureRoot,'synthetic-server.cjs');
 const serverSource=`const fs=require('node:fs'),http=require('node:http');const {WebSocketServer}=require(${JSON.stringify(path.join(extension.extensionPath,'node_modules/ws'))});const file=process.argv[process.argv.indexOf('--listen')+1].slice(7),server=http.createServer(),ws=new WebSocketServer({server});ws.on('connection',s=>s.on('message',raw=>{const value=JSON.parse(raw);if(value.id!==undefined)s.send(JSON.stringify({id:value.id,result:{synthetic:true}}));}));server.listen(file,()=>fs.chmodSync(file,0o600));process.stdin.resume();process.stdin.on('end',()=>process.exit(0));process.on('SIGTERM',()=>process.exit(0));`;
 fs.writeFileSync(serverFile,serverSource,{mode:0o600});const quote=value=>"'"+value.replace(/'/g,"'\"'\"'")+"'";
 fs.writeFileSync(binary,'#!/bin/sh\nexec '+quote(node)+' '+quote(serverFile)+' "$@"\n',{mode:0o700});
 fs.writeFileSync(path.join(fixtureRoot,'config.json'),JSON.stringify({schema_version:1,display_name:'Synthetic host check',workspace:fixtureRoot,public_url:'https://bridge.example.invalid',access_key:require('node:crypto').randomBytes(32).toString('base64url')}),{mode:0o600});
 fs.writeFileSync(path.join(fixtureRoot,'service.json'),JSON.stringify({sessionVerified:true,codexHome:home,extensionRoot:nativeRoot}),{mode:0o600});
 const supervisor=require(path.join(extension.extensionPath,'bridge/supervisor.cjs'));
 try{await supervisor.ensureSupervisor(fixtureRoot);const {CodexConnection}=require(path.join(extension.extensionPath,'bridge/connection.cjs'));const client=await CodexConnection.connect({runtime:fixtureRoot,endpoint:path.join(fixtureRoot,'codex.sock')});try{assert.equal((await client.call('echo')).synthetic,true);}finally{client.close();}}
 finally{await supervisor.request(fixtureRoot,'stop');for(let i=0;i<80&&fs.existsSync(path.join(fixtureRoot,'host.lock'));i++)await wait(100);assert(!fs.existsSync(path.join(fixtureRoot,'host.lock')));}
 fs.rmSync(fixtureRoot,{recursive:true,force:true});
 const result = {activated: true, registeredCommands: 9, disconnectCommand: true, wizardCancellation: true,configurationApiRoundTrip:true,supervisorInRealExtensionHost:true};
 const output = process.env.PHONE_BRIDGE_TEST_RESULT;
 if (output) fs.writeFileSync(path.resolve(output), JSON.stringify(result), {mode: 0o600});
}
module.exports = {run};
