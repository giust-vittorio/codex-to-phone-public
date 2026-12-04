'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const http = require('node:http');
const {EventEmitter} = require('node:events');
const WebSocket = require('ws');

function within(file, root) {
 const relative = path.relative(root, file);
 return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}
function privateDirectory(directory) {
 if (typeof process.getuid !== 'function') throw new Error('Unix private sockets required.');
 const absolute = path.resolve(directory), info = fs.lstatSync(absolute);
 if (!info.isDirectory() || info.isSymbolicLink() || fs.realpathSync(absolute) !== absolute ||
     info.uid !== process.getuid() || (info.mode & 0o077)) throw new Error('Private installation directory required.');
 return absolute;
}
function sessionDirectory(directory){
 if(typeof process.getuid!=='function')throw Error('Local Unix session required.');
 const absolute=path.resolve(directory),info=fs.lstatSync(absolute);
 if(!info.isDirectory()||info.isSymbolicLink()||fs.realpathSync(absolute)!==absolute||info.uid!==process.getuid()||(info.mode&0o022))throw Error('User-owned session directory required.');
 return absolute;
}
function validateSocket(endpoint, runtime) {
 const root = privateDirectory(runtime);
 if (typeof endpoint !== 'string' || !path.isAbsolute(endpoint)) throw new Error('Explicit local socket required.');
 const requested = path.normalize(endpoint);
 if (!within(requested, root) || !within(fs.realpathSync(path.dirname(requested)), root))
  throw new Error('Socket outside selected installation.');
 const resolved = fs.realpathSync(requested);
 if (!within(resolved, root)) {
  // Codex on macOS uses a deterministic private native socket behind this alias.
  const native = path.join('/private/tmp', 'codex-daemon-' + process.getuid());
  const expected = path.join(native, crypto.createHash('sha256').update(requested).digest('hex'));
  if (process.platform !== 'darwin' || resolved !== expected) throw new Error('Unverified socket alias.');
  privateDirectory(native);
 }
 const info = fs.statSync(resolved);
 if (!info.isSocket() || info.uid !== process.getuid() || (info.mode & 0o077))
  throw new Error('Private socket owned by the current user required.');
 return resolved;
}

class CodexConnection extends EventEmitter {
 constructor(socket) {
  super();
  this.socket = socket; this.pending = new Map(); this.sequence = 0; this.closed = false;
  socket.on('message', (data, binary) => this.receive(data, binary));
  socket.on('error', () => this.shutdown('Local Codex connection failed.'));
  socket.on('close', () => this.shutdown('Local Codex connection closed.'));
 }
 static async connect({endpoint, runtime, timeoutMs = 10000}) {
  const checked = validateSocket(endpoint, runtime);
  // An explicit Agent also preserves Unix routing inside VS Code's HTTP proxy wrapper.
  const agent = new http.Agent();
  agent.createConnection = () => net.createConnection({path: checked});
  const socket = new WebSocket('ws://localhost/', {
   agent,
   perMessageDeflate: false, maxPayload: 16 * 1024 * 1024, handshakeTimeout: timeoutMs
  });
  socket.once('close', () => agent.destroy());
  const client = new CodexConnection(socket);
  try {
   await new Promise((resolve, reject) => {
    const open = () => {cleanup(); resolve();};
    const fail = () => {cleanup(); reject(new Error('Local Codex connection unavailable.'));};
    const cleanup = () => {socket.off('open', open); socket.off('error', fail); socket.off('close', fail);};
    socket.once('open', open); socket.once('error', fail); socket.once('close', fail);
   });
   await client.call('initialize', {clientInfo: {name: 'codex_to_phone', version: '0.0.1'},
    capabilities: {experimentalApi: true}}, {timeoutMs});
   client.send({method: 'initialized'});
   return client;
  } catch (_) {client.close(); throw new Error('Local Codex initialization not confirmed.');}
 }
 send(value) {
  if (this.closed || this.socket.readyState !== WebSocket.OPEN) throw new Error('Local Codex connection closed.');
  this.socket.send(JSON.stringify(value), error => {
   if (error) this.shutdown('Local Codex send not confirmed.');
  });
 }
 call(method, params = {}, {timeoutMs = 10000} = {}) {
  if (typeof method !== 'string' || !method || (method.startsWith('account/') && method !== 'account/read'))
   return Promise.reject(new Error('Authentication changes are not available through this transport.'));
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000)
   return Promise.reject(new Error('Invalid request deadline.'));
  if (this.closed || this.socket.readyState !== WebSocket.OPEN)
   return Promise.reject(new Error('Local Codex connection closed.'));
  const id = ++this.sequence;
  return new Promise((resolve, reject) => {
   const timer = setTimeout(() => this.shutdown('Request not confirmed; inspect state before retrying.'), timeoutMs);
   this.pending.set(id, {resolve, reject, timer});
   try {this.send({id, method, params});}
   catch (_) {this.shutdown('Local Codex send not confirmed.');}
  });
 }
 receive(data, binary) {
  let value;
  try {if (binary) throw new Error(); value = JSON.parse(data.toString());
   if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error();
  } catch (_) {this.shutdown('Invalid response from local transport.'); return;}
  if (typeof value.method === 'string') {
   if (Object.hasOwn(value, 'id')) {
    // Interactive approvals must be handled by the future verified UI, never silently accepted.
    let answered=false;
    const respond=(result,error)=>{if(answered||this.closed)return;answered=true;this.send(error?{id:value.id,error:{code:-32601,message:'Interactive request unavailable.'}}:{id:value.id,result});};
    if(this.onRequest)Promise.resolve().then(()=>this.onRequest(value,respond)).catch(()=>respond(null,true));
    else respond(null,true);
   } else {this.emit('notification', value);}
   return;
  }
  const pending = this.pending.get(value.id);
  if (!pending) return; // Never bind a late or unknown response to another request.
  this.pending.delete(value.id); clearTimeout(pending.timer);
  if (value.error) pending.reject(new Error('Local Codex request rejected.'));
  else if (Object.hasOwn(value, 'result')) pending.resolve(value.result);
  else pending.reject(new Error('Invalid response from local transport.'));
 }
 shutdown(message) {
  if (this.closed) return;
  this.closed = true;
  for (const {reject, timer} of this.pending.values()) {clearTimeout(timer); reject(new Error(message));}
  this.pending.clear(); this.socket.terminate(); this.emit('disconnected');
 }
 close() {this.shutdown('Local Codex connection closed.');}
}
module.exports = {CodexConnection, validateSocket, privateDirectory,sessionDirectory};
