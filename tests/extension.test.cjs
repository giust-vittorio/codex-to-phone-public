'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createController} = require('../extension/controller.cjs');
const {loadConfiguration} = require('../bridge/config.cjs');
const {createConfiguration} = require('../bridge/setup.cjs');
const ROOT = path.resolve(__dirname, '..');
function fixture(t, options = {}) {
 fs.mkdirSync(path.join(ROOT, 'runtime'), {recursive: true, mode: 0o700});
 const root = fs.mkdtempSync(path.join(ROOT, 'runtime', 'wizard-'));
 const workspace = path.join(root, 'workspace'); fs.mkdirSync(workspace);
 const storage = path.join(root, 'storage'), messages = [], inputs = [...(options.inputs || ['Synthetic bridge', 'https://bridge.example.invalid'])];
 const api = {env: {remoteName: options.remote ? 'ssh-remote' : undefined}, workspace: {isTrusted: options.trusted !== false},
  extensions: {getExtension: () => options.installed === false ? undefined : {id: 'openai.chatgpt'}},
  window: {
   showInputBox: async input => {const value = inputs.shift(); if (value !== undefined) assert.equal(input.validateInput(value), undefined); return value;},
   showOpenDialog: async () => options.cancelFolder ? undefined : [{scheme: 'file', fsPath: workspace}],
   showInformationMessage: async text => messages.push(text), showErrorMessage: async text => messages.push(text)
  }};
 const context = {globalStorageUri: {fsPath: storage}}, runtime = path.join(storage, 'runtime');
 t.after(() => fs.rmSync(root, {recursive: true, force: true}));
 return {root, workspace, context, runtime, api, messages};
}

test('wizard writes only private application storage, never the workspace', async t => {
 const f = fixture(t), controller = createController(f.api, f.context); t.after(() => controller.dispose());
 await controller.run('configure');
 const data = loadConfiguration(f.runtime);
 assert.equal(data.workspace, f.workspace); assert.equal(data.display_name, 'Synthetic bridge');
 assert.deepEqual(fs.readdirSync(f.workspace), []);
 assert.equal(fs.statSync(path.join(f.runtime, 'config.json')).mode & 0o777, 0o600);
 assert(!f.messages.some(message => message.includes(data.access_key)));
 const status = await controller.run('check'); assert.deepEqual(status, {configured: true, codexInstalled: true, connected: false});
});

test('cancellation at any wizard step leaves no configuration', async t => {
 for (const options of [{inputs: []}, {cancelFolder: true}, {inputs: ['Synthetic bridge']}]) {
  const f = fixture(t, options), controller = createController(f.api, f.context); await controller.run('configure');
  assert(!fs.existsSync(path.join(f.runtime, 'config.json'))); controller.dispose();
 }
});

test('repeating configure preserves the same key', async t => {
 const f = fixture(t), controller = createController(f.api, f.context); t.after(() => controller.dispose());
 await controller.run('configure'); const before = fs.readFileSync(path.join(f.runtime, 'config.json'));
 await controller.run('configure'); assert.deepEqual(fs.readFileSync(path.join(f.runtime, 'config.json')), before);
});

test('untrusted workspace and remote sessions cannot configure or connect', async t => {
 for (const options of [{trusted: false}, {remote: true}]) {
  const f = fixture(t, options); let calls = 0;
  const controller = createController(f.api, f.context, async () => {calls++;});
  await controller.run('configure'); await controller.run('start');
  assert.equal(calls, 0); assert(!fs.existsSync(f.runtime)); controller.dispose();
 }
});

test('service attach uses only selected endpoint and disconnects owned client', async t => {
 const f = fixture(t); let closed = 0, selected;
 const connection = {closed: false, call: async method => {assert.equal(method, 'model/list'); return {data: [{id: 'synthetic'}]};}, close: () => {closed++; connection.closed = true;}};
 const controller = createController(f.api, f.context, async config => {selected = config; return connection;});
 await controller.run('configure'); await controller.run('start');
 assert.equal(selected.endpoint, path.join(f.runtime, 'codex.sock'));
 assert.equal((await controller.run('check')).connected, true);
 await controller.run('start'); assert.equal(closed, 0);
 await controller.run('stop'); assert.equal(closed, 1);
 controller.dispose(); assert.equal(closed, 1);
});

test('missing Codex and failed attach do not expose server details', async t => {
 for (const installed of [false, true]) {
  const f = fixture(t, {installed}); let attempted = false;
  const controller = createController(f.api, f.context, async () => {attempted = true; throw new Error('synthetic-sensitive-value');});
  await controller.run('configure'); await controller.run('start');
  assert.equal(attempted, installed); assert(!f.messages.some(message => message.includes('synthetic-sensitive-value'))); controller.dispose();
 }
});

test('storage symlink and invalid settings are refused', async t => {
 const f = fixture(t), alias = path.join(f.root, 'alias'); fs.symlinkSync(f.workspace, alias);
 assert.throws(() => createConfiguration(alias, {display_name: 'Test', workspace: f.workspace, public_url: 'https://bridge.example.invalid'}));
 assert.throws(() => createConfiguration(f.runtime, {display_name: 'Test', workspace: f.workspace, public_url: 'https://.'}));
 assert.deepEqual(fs.readdirSync(f.workspace), []);
});

test('dispose during attach releases the late connection', async t => {
 const f = fixture(t); let release, closed = 0;
 const pending = new Promise(resolve => {release = resolve;});
 const controller = createController(f.api, f.context, () => pending);
 await controller.run('configure'); const started = controller.run('start'); controller.dispose();
 release({call: async () => ({data: [{id: 'synthetic'}]}), close: () => closed++});
 await started; assert.equal(closed, 1);
});

test('extension activation registers commands without configuring or connecting', () => {
 const vm = require('node:vm'), registered = [], subscriptions = [];
 const fakeController = {run: action => action, dispose() {}};
 const api = {window:{registerTreeDataProvider:()=>({dispose(){}})},commands: {registerCommand: (id, handler) => {registered.push({id, handler}); return {dispose() {}};}}};
 const module = {exports: {}};
 vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'extension/extension.cjs'), 'utf8'), {
  module, require: name => name === 'vscode' ? api : {createController: () => fakeController}
 });
 module.exports.activate({subscriptions});
 assert.deepEqual(registered.map(value => value.id), ['codexToPhone.configure', 'codexToPhone.check', 'codexToPhone.start', 'codexToPhone.stop','codexToPhone.setup','codexToPhone.open','codexToPhone.restore','codexToPhone.shutdown','codexToPhone.rotate']);
 assert.equal(subscriptions.length, 11); assert.equal(registered[0].handler(), 'configure');
});

test('passive notifications never block setup continuation or subsequent commands', {timeout: 2000}, async t => {
 const f=fixture(t);f.api.window.showQuickPick=async()=>({value:'custom'});let folders=0;f.api.Uri={file:fsPath=>({scheme:'file',fsPath})};
 f.api.extensions.getExtension=()=>({id:'openai.chatgpt',extensionPath:f.root});
 f.api.window.showInformationMessage=text=>{f.messages.push(text);return new Promise(()=>{});};
 f.api.window.showErrorMessage=text=>{f.messages.push(text);return new Promise(()=>{});};
 f.api.window.showOpenDialog=async()=>++folders===1?[{scheme:'file',fsPath:f.workspace}]:undefined;
 const controller=createController(f.api,f.context);t.after(()=>controller.dispose());
 await controller.run('setup');assert.equal(folders,2);assert(fs.existsSync(path.join(f.runtime,'config.json')));
 assert.equal((await controller.run('check')).configured,true);
 f.api.workspace.isTrusted=false;await controller.run('check');
 f.api.workspace.isTrusted=true;assert.equal((await controller.run('check')).configured,true);
});
