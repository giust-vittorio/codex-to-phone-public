'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const {once} = require('node:events');
const {WebSocketServer} = require('ws');
const {CodexConnection, validateSocket} = require('../bridge/connection.cjs');
const {loadConfiguration} = require('../bridge/config.cjs');
const ROOT = path.resolve(__dirname, '..');

async function fixture(t, label = 'A') {
 fs.mkdirSync(path.join(ROOT, 'runtime'), {recursive: true, mode: 0o700});
 const root = fs.mkdtempSync(path.join(ROOT, 'runtime', 's ' + label + ' '));
 fs.chmodSync(root, 0o700);
 const endpoint = path.join(root, 'codex.sock');
 const server = http.createServer(), websocket = new WebSocketServer({server}), received = [];
 websocket.on('connection', socket => socket.on('message', data => {
  const request = JSON.parse(data); received.push(request);
  if (!request.method || request.id === undefined || request.method === 'hang') return;
  if (request.method === 'close') {socket.close(); return;}
  if (request.method === 'malformed') {socket.send('null'); return;}
  if (request.method === 'reject') {socket.send(JSON.stringify({id: request.id, error: {message: 'synthetic-private-detail'}})); return;}
  if (request.method === 'requestApproval') {
   socket.send(JSON.stringify({id: 'fixture-approval', method: 'item/commandExecution/requestApproval', params: {}}));
  }
  const reply = () => {if (socket.readyState === 1) socket.send(JSON.stringify({id: request.id,
   result: request.method === 'initialize' ? {serverInfo: 'Synthetic test service'} : {installation: label, ...request.params}}));};
  setTimeout(reply, request.params?.delay || 0);
 }));
 server.listen(endpoint); await once(server, 'listening'); fs.chmodSync(endpoint, 0o600);
 t.after(async () => {
  for (const socket of websocket.clients) socket.terminate();
  await new Promise(resolve => websocket.close(resolve));
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(root, {recursive: true, force: true});
 });
 return {root, endpoint, server, websocket, received, connect: () => CodexConnection.connect({runtime: root, endpoint, timeoutMs: 1000})};
}

test('two installations connect only to their selected private sockets', async t => {
 const a = await fixture(t, 'A'), b = await fixture(t, 'B');
 const first = await a.connect(), second = await b.connect(); t.after(() => {first.close(); second.close();});
 assert.equal((await first.call('echo')).installation, 'A');
 assert.equal((await second.call('echo')).installation, 'B');
 assert.throws(() => validateSocket(b.endpoint, a.root), /outside/);
 assert.throws(() => validateSocket(a.endpoint, b.root), /outside/);
});

test('concurrent out-of-order replies correlate to their caller', async t => {
 const f = await fixture(t), client = await f.connect(); t.after(() => client.close());
 const answers = await Promise.all(Array.from({length: 20}, (_, index) => client.call('echo', {index, delay: 20 - index})));
 assert.deepEqual(answers.map(value => value.index), Array.from({length: 20}, (_, index) => index));
 assert.equal(client.pending.size, 0);
});

test('timeout rejects pending calls, closes client and never replays', async t => {
 const f = await fixture(t), client = await f.connect();
 await assert.rejects(client.call('hang', {}, {timeoutMs: 25}), /not confirmed/);
 assert.equal(client.closed, true); assert.equal(client.pending.size, 0);
 await assert.rejects(client.call('echo'), /closed/);
 assert.equal(f.received.filter(value => value.method === 'hang').length, 1);
});

test('disconnect and malformed response fail explicitly', async t => {
 const f = await fixture(t), client = await f.connect();
 await assert.rejects(client.call('close'), /closed/);
 const again = await f.connect();
 await assert.rejects(again.call('malformed'), /Invalid response/);
});

test('authentication mutations are denied; server error details are not leaked', async t => {
 const f = await fixture(t), client = await f.connect(); t.after(() => client.close());
 await assert.rejects(client.call('account/login/start'), /Authentication/);
 await assert.rejects(client.call('account/logout'), /Authentication/);
 assert.equal(f.received.some(value => value.method?.startsWith('account/')), false);
 await assert.rejects(client.call('reject'), error => !error.message.includes('synthetic-private-detail'));
 assert.equal((await client.call('echo')).installation, 'A');
});

test('interactive request is never silently approved', async t => {
 const f = await fixture(t), client = await f.connect(); t.after(() => client.close());
 await client.call('requestApproval');
 await new Promise(resolve => setTimeout(resolve, 15));
 const response = f.received.find(value => value.id === 'fixture-approval');
 assert.equal(response.error.code, -32601); assert.equal(response.result, undefined);
});

test('closing the client leaves the shared service available', async t => {
 const f = await fixture(t), client = await f.connect(); client.close(); client.close();
 const again = await f.connect(); t.after(() => again.close());
 assert.equal((await again.call('echo')).installation, 'A');
});

test('public socket, ordinary file and external symlink are rejected', async t => {
 const f = await fixture(t), other = await fixture(t, 'B');
 fs.chmodSync(f.endpoint, 0o666); assert.throws(() => validateSocket(f.endpoint, f.root), /Private socket/);
 fs.chmodSync(f.endpoint, 0o600);
 const file = path.join(f.root, 'ordinary'); fs.writeFileSync(file, 'synthetic'); fs.chmodSync(file, 0o600);
 assert.throws(() => validateSocket(file, f.root), /Private socket/);
 const alias = path.join(f.root, 'alias'); fs.symlinkSync(other.endpoint, alias);
 assert.throws(() => validateSocket(alias, f.root), /Unverified/);
 fs.chmodSync(f.root, 0o755); assert.throws(() => validateSocket(f.endpoint, f.root), /Private installation/); fs.chmodSync(f.root, 0o700);
});

test('configurations load independently and cannot override socket selection', async t => {
 const a = await fixture(t, 'A'), b = await fixture(t, 'B');
 function write(f) {
  const data = {schema_version: 1, display_name: 'Synthetic bridge', workspace: f.root,
   public_url: 'https://bridge.example.invalid', access_key: crypto.randomBytes(32).toString('base64url')};
  fs.writeFileSync(path.join(f.root, 'config.json'), JSON.stringify(data), {mode: 0o600});
  return data;
 }
 const input = write(a); write(b);
 const first = loadConfiguration(a.root), second = loadConfiguration(b.root);
 assert.notEqual(first.access_key, second.access_key); assert.equal(first.endpoint, a.endpoint);
 for (const value of ['https://.', 'https://<invalid>', 'http://bridge.example.invalid']) {
  fs.writeFileSync(path.join(a.root, 'config.json'), JSON.stringify({...input, public_url: value}));
  assert.throws(() => loadConfiguration(a.root), /invalid/);
 }
 fs.writeFileSync(path.join(a.root, 'config.json'), JSON.stringify({...input, endpoint: b.endpoint}));
 assert.throws(() => loadConfiguration(a.root), /invalid/);
});
