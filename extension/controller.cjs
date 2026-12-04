'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createConfiguration, validateSettings} = require('../bridge/setup.cjs');
const {loadConfiguration} = require('../bridge/config.cjs');
const {CodexConnection} = require('../bridge/connection.cjs');
const {ensureSupervisor,request}=require('../bridge/supervisor.cjs');
const {setupShared,openPhone,restoreShared}=require('./setup.cjs');

function createController(vscode, context, connect = options => CodexConnection.connect(options)) {
 const runtime = path.join(context.globalStorageUri.fsPath, 'runtime');
 let client = null, busy = false, disposed = false;
 function guard() {
  if (disposed) throw new Error('Estensione non attiva.');
  const {UserError}=require('./errors.cjs');
  if(process.platform!=='darwin')throw new UserError('Questa prima versione richiede macOS e VS Code desktop.');
  if(vscode.env.remoteName)throw new UserError('Usa una finestra VS Code locale: le sessioni remote non sono supportate.');
  if(!vscode.workspace.isTrusted)throw new UserError('Conferma prima l’attendibilità di questo workspace in VS Code.');
 }
 async function configure() {
  guard();
  if (fs.existsSync(path.join(runtime, 'config.json'))) {
   void vscode.window.showInformationMessage('Configurazione già presente: conservata.'); return;
  }
  const name = await vscode.window.showInputBox({title: 'Codex to Phone · Nome', prompt: 'Come vuoi chiamare il collegamento?', ignoreFocusOut: true,
   validateInput: value => !value.trim() || value.trim().length > 60 || /[\x00-\x1f\x7f]/.test(value) ? 'Usa da 1 a 60 caratteri.' : undefined});
  if (name === undefined) return;
  const folders = await vscode.window.showOpenDialog({title: 'Scegli il workspace da collegare', canSelectFiles: false, canSelectFolders: true, canSelectMany: false});
  if (!folders?.length) return;
  if (folders[0].scheme !== 'file') throw new Error('Scegli una cartella locale.');
  const workspace = folders[0].fsPath;
  const url = await vscode.window.showInputBox({title: 'Codex to Phone · Indirizzo', prompt: 'Il tuo indirizzo HTTPS (facoltativo se vuoi un collegamento temporaneo)', placeHolder: 'https://bridge.example.invalid', ignoreFocusOut: true,
   validateInput: value => {if(!value.trim())return undefined;try {validateSettings({display_name: name, workspace, public_url: value});} catch (_) {return 'Usa un indirizzo HTTPS valido, senza credenziali o percorsi.';}}});
  if (url === undefined) return;
  guard(); createConfiguration(runtime, {display_name: name, workspace, public_url: url||'https://bridge.example.invalid'});
  void vscode.window.showInformationMessage('Configurazione salvata sul computer. Il servizio locale e il tunnel devono essere collegati separatamente.');
 }
 async function check() {
  guard(); const config = loadConfiguration(runtime);
  const installed = vscode.extensions.getExtension('openai.chatgpt');
  void vscode.window.showInformationMessage(installed ?
   'Configurazione valida. Estensione Codex presente; sessione e collegamento non ancora verificati.' :
   'Configurazione valida. Installa l’estensione Codex per proseguire.');
  return {configured: true, codexInstalled: !!installed, connected: !!client && !client.closed};
 }
 async function start() {
  guard(); const config = loadConfiguration(runtime);
  if (client && !client.closed) return;
  if (!vscode.extensions.getExtension('openai.chatgpt')) throw new Error('Estensione Codex non disponibile.');
  let next;
  try {
   // Only attach to the selected installation's service. Never scan other profiles or start a second engine.
   if(fs.existsSync(path.join(runtime,'service.json')))await ensureSupervisor(runtime,{restartTunnel:true});
   const profileFile=path.join(runtime,'service.json');
   const attachment=fs.existsSync(profileFile)?JSON.parse(fs.readFileSync(profileFile)).attachment:null;
   next = await connect(attachment?require('../bridge/attachment.cjs').verifyAttachment(attachment):config);
   const catalog = await next.call('model/list', {limit: 100, includeHidden: false});
   if (!Array.isArray(catalog.data) || !catalog.data.length) throw Error();
   guard(); client = next;
  } catch (_) {next?.close(); throw new Error('Servizio locale non collegato. Avvio condiviso e tunnel non ancora configurati in questa anteprima.');}
  void vscode.window.showInformationMessage('Servizio locale collegato. Usa Mostra accesso telefono per il QR.');
 }
 async function setup(){guard();if(!fs.existsSync(path.join(runtime,'config.json')))await configure();if(!fs.existsSync(path.join(runtime,'config.json')))return;await setupShared(vscode,context,runtime);}
 async function open(){
  guard();
  await ensureSupervisor(runtime);
  const status = await request(runtime,'status');
  if(status.remoteAvailable===false){
   try{await request(runtime,'restartTunnel');}
   catch(_){
    const {UserError}=require('./errors.cjs');
    throw new UserError('Codex è collegato su questo Mac. Il tunnel temporaneo non è pronto: riprova con Mostra accesso telefono.');
   }
  }
  return openPhone(vscode,context,runtime);
 }
 async function rotate(){guard();const answer=await vscode.window.showWarningMessage('Rigenerare l’accesso? I vecchi collegamenti del telefono smetteranno di funzionare. Le chat restano conservate.',{modal:true},'Rigenera accesso');if(answer!=='Rigenera accesso')return;await request(runtime,'rotate');return openPhone(vscode,context,runtime);}
 async function restore(){guard();return restoreShared(vscode,runtime);}
 async function shutdown(){guard();const answer=await vscode.window.showWarningMessage('Fermare il servizio condiviso interrompe anche il telefono. Termina prima tutti i turni in corso.',{modal:true},'Termina servizio');if(answer!=='Termina servizio')return;await request(runtime,'stop');stop();}
 function stop() {client?.close(); client = null;}
 async function run(action) {
  if (busy || disposed) return;
  busy = true;
  try {return await ({configure, check, start, stop,setup,open,restore,shutdown,rotate}[action])();}
  catch (error) {
   if(error.code==='BUSY'){void vscode.window.showErrorMessage('Ci sono turni Codex in corso. Terminali prima di fermare il servizio condiviso.');return;}
   if(error.message==='Existing CLI preference preserved.'){void vscode.window.showErrorMessage('È già configurato un collegamento Codex personalizzato. È stato conservato: la migrazione va decisa sul computer.');return;}
   if(error instanceof require('./errors.cjs').UserError){void vscode.window.showErrorMessage(error.message);return;}
   // Avoid copying paths, keys or server payloads into VS Code notifications/logs.
   void vscode.window.showErrorMessage('Operazione non completata. Controlla configurazione locale, workspace attendibile e disponibilità del servizio.');
  } finally {busy = false;}
 }
 return {run, dispose() {disposed = true; stop();}};
}
module.exports = {createController};
