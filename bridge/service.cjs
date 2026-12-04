'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {CodexConnection, privateDirectory,sessionDirectory} = require('./connection.cjs');
const ownership=require('./ownership.cjs');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function exists(file) {try {return fs.lstatSync(file);} catch (error) {if (error.code === 'ENOENT') return null; throw error;}}
function sameFile(file, saved) {
 const current = exists(file);
 return saved && current && current.dev === saved.dev && current.ino === saved.ino;
}
function resolveBinary(extensionRoot) {
 if (process.platform !== 'darwin') throw new Error('macOS required for this development service.');
 const configured=path.resolve(extensionRoot),parent=path.dirname(configured);
 let root;
 try{root=fs.realpathSync(configured);}catch(error){
  if(error.code!=='ENOENT')throw error;
  const directory=fs.statSync(parent);if(directory.uid!==process.getuid()||(directory.mode&0o022))throw Error('Unverified extension directory.');
  const registry=JSON.parse(fs.readFileSync(path.join(parent,'extensions.json'),'utf8'));
  const active=registry.find(item=>item.identifier?.id==='openai.chatgpt');
  if(!active?.location?.path)throw Error('Codex extension unavailable.');
  root=fs.realpathSync(active.location.path);const relative=path.relative(fs.realpathSync(parent),root);
  if(relative.startsWith('..')||path.isAbsolute(relative)||!path.basename(root).startsWith('openai.chatgpt-'))throw Error('Unverified Codex extension.');
 }
 const target = process.arch === 'arm64' ? 'macos-aarch64' : 'macos-x86_64';
 const binary = fs.realpathSync(path.join(root, 'bin', target, 'codex'));
 const relative = path.relative(root, binary);
 if (relative.startsWith('..') || path.isAbsolute(relative) || !fs.statSync(binary).isFile()) throw new Error('Invalid Codex installation.');
 fs.accessSync(binary, fs.constants.X_OK); return binary;
}
class ServiceManager {
 constructor({runtime, workspace, codexHome, extensionRoot, attachment, timeoutMs = 10000}) {
  this.attachment=attachment;
  this.runtime = privateDirectory(runtime);
  this.workspace = fs.realpathSync(workspace);
  if (!fs.statSync(this.workspace).isDirectory()) throw new Error('Workspace required.');
  this.codexHome = sessionDirectory(codexHome);
  this.binary = resolveBinary(extensionRoot);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 50 || timeoutMs > 120000) throw new Error('Invalid startup deadline.');
  this.timeoutMs = timeoutMs; this.endpoint = path.join(this.runtime, 'codex.sock');
  this.lock = path.join(this.runtime, 'service.lock'); this.client = null; this.child = null;
  this.cancelled = false; this.starting = null; this.lockInfo = null; this.socketInfo = null;
 }
 start({sessionVerified = false} = {}) {
  if (this.starting) return this.starting;
  if (this.client && !this.client.closed) return Promise.resolve(this.client);
  this.cancelled = false;
  this.starting = this.launch(sessionVerified).finally(() => {this.starting = null;});
  return this.starting;
 }
 async launch(sessionVerified) {
  try {
   if(this.attachment){
    const selected=require('./attachment.cjs').verifyAttachment(this.attachment);
    this.client=await CodexConnection.connect({...selected,timeoutMs:this.timeoutMs});
    if(this.cancelled){this.client.close();throw Error('Connection cancelled.');}
    return this.client;
   }
   ownership.recover(this.runtime,'service');
   // Existing service is reused or rejected, never overwritten or killed.
   if (exists(this.endpoint)) {
    const client = await CodexConnection.connect({runtime: this.runtime, endpoint: this.endpoint, timeoutMs: this.timeoutMs});
    if (this.cancelled) {client.close(); throw Error();}
    this.client = client; return client;
   }
   // Caller must verify the selected local session before starting a native engine.
   if (sessionVerified !== true || this.cancelled) throw Error();
   const fd = fs.openSync(this.lock, 'wx', 0o600);
   try {this.lockInfo = fs.fstatSync(fd);this.lockRecord={kind:'codex-to-phone-service-v1',owner:ownership.owner(),child:null,endpoint:null};fs.writeFileSync(fd,JSON.stringify(this.lockRecord));} finally {fs.closeSync(fd);}
   const env = {...process.env, CODEX_HOME: this.codexHome,CODEX_INTERNAL_ORIGINATOR_OVERRIDE:'codex_vscode'};
   for (const key of Object.keys(env)) if (/^(OPENAI_|AZURE_OPENAI_)/.test(key)) delete env[key];
   this.child = spawn(this.binary, ['app-server', '--listen', 'unix://' + this.endpoint], {
    cwd: this.workspace, env, stdio: ['pipe', 'ignore', 'ignore'], shell: false
   });
   const child = this.child;
   this.lockRecord.child=child.pid?ownership.owner(child.pid):null;if(sameFile(this.lock,this.lockInfo))fs.writeFileSync(this.lock,JSON.stringify(this.lockRecord));
   this.exited = false;
   this.closed = new Promise(resolve => {
    child.once('error', () => {this.exited = true; resolve();});
    child.once('close', () => {this.exited = true; resolve();});
   });
   const deadline = Date.now() + this.timeoutMs;
   while (!exists(this.endpoint)) {
    if (this.cancelled || this.exited || Date.now() >= deadline) throw Error();
    await delay(20);
   }
   this.socketInfo = fs.lstatSync(this.endpoint);this.lockRecord.endpoint=ownership.fileIdentity(this.endpoint);if(sameFile(this.lock,this.lockInfo))fs.writeFileSync(this.lock,JSON.stringify(this.lockRecord));
   if (this.cancelled) throw Error();
   const client = await CodexConnection.connect({runtime: this.runtime, endpoint: this.endpoint, timeoutMs: Math.max(1, deadline - Date.now())});
   if (this.cancelled) {client.close(); throw Error();}
   this.client = client; return client;
  } catch (_) {
   await this.stopOwned();
   throw new Error('Local service startup not confirmed; no login performed.');
  }
 }
 async stopOwned() {
  this.client?.close(); this.client = null;
  const child = this.child;
  if (child) {
   if (!this.exited) {
    child.kill('SIGTERM');
    const deadline = Date.now() + 2000;
    while (!this.exited && Date.now() < deadline) await delay(20);
    if (!this.exited) child.kill('SIGKILL');
   }
   await this.closed;
   this.child = null;
  }
  // Never follow the native macOS socket alias or remove files replaced by another process.
  if (sameFile(this.endpoint, this.socketInfo)) fs.unlinkSync(this.endpoint);
  if (sameFile(this.lock, this.lockInfo)) fs.unlinkSync(this.lock);
  this.socketInfo = null; this.lockInfo = null;
 }
 async stop() {
  this.cancelled = true;
  if (this.starting) {try {await this.starting;} catch (_) {}}
  await this.stopOwned();
 }
}
module.exports = {ServiceManager, resolveBinary};
