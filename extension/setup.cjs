'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {loadConfiguration}=require('../bridge/config.cjs');
const {sessionDirectory}=require('../bridge/connection.cjs');
const {saveSelection}=require('../bridge/local-selection.cjs');
const {probeSession}=require('../bridge/session.cjs');
const {ensureSupervisor,request}=require('../bridge/supervisor.cjs');
const {UserError}=require('./errors.cjs');
const {createLauncher,installRouting,restoreRouting}=require('../bridge/routing.cjs');
function safeHTML(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
async function openPhone(vscode,context,runtime){
 if(!JSON.parse(fs.readFileSync(path.join(runtime,'service.json'))).attachment&&vscode.workspace.getConfiguration('chatgpt').inspect('cliExecutable')?.globalValue!==path.join(runtime,'codex-shared'))throw new UserError('Il collegamento CLI del client Mac è stato cambiato. Non modifico le tue preferenze: verifica la configurazione prima di riaprire il telefono.');
 const config=loadConfiguration(runtime),status=await request(runtime,'status');if(status.localScope!==1||!status.webPort)throw Error('Scoped phone web server unavailable.');
 const profile=JSON.parse(fs.readFileSync(path.join(runtime,'service.json')));if(profile.macGeneration){let receipt;try{receipt=JSON.parse(fs.readFileSync(path.join(runtime,'mac-joined.json')));}catch(_){}if(receipt?.generation!==profile.macGeneration){void vscode.window.showInformationMessage('Ricarica prima questa finestra per collegare il client Mac alla stessa istanza. Poi apri nuovamente il QR.');return;}}
 try{await require('../bridge/pairing.cjs').verifyRemote(config);}catch(_){throw new UserError('L’indirizzo HTTPS non raggiunge ancora questa installazione. Controlla il tunnel e riprova; nessuna chiave è stata inviata al sito.');}
 const url=config.public_url+'/#key='+config.access_key;
 const QR=require('qrcode'),image=await QR.toDataURL(url,{width:300,margin:2,errorCorrectionLevel:'M'});
 const panel=vscode.window.createWebviewPanel('codexToPhone.pairing','Collega il telefono',vscode.ViewColumn.Beside,{enableScripts:false});
 panel.webview.html='<!doctype html><html lang="it"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\';"><style>body{font:16px system-ui;padding:24px;line-height:1.6}img{max-width:100%;background:white}a{color:var(--vscode-textLink-foreground)}</style><h1>'+safeHTML(config.display_name)+'</h1><p>Scansiona il QR dal tuo telefono. Contiene la chiave privata: conservalo per te.</p><img alt="QR di accesso privato" src="'+image+'"><p><a href="'+safeHTML(url)+'">Apri la chat</a></p><p>Il computer, il servizio e il tunnel devono restare disponibili. Un collegamento temporaneo cambia dopo il riavvio del tunnel.</p></html>';
 context.subscriptions.push(panel);return panel;
}
async function chooseLocalChats(vscode, runtime, home, workspace, identity) {
 const choices = await vscode.window.showQuickPick([
  {label:'Seleziona chat di questo Mac', value:'files'},
  {label:'Parti dalle chat nuove', value:'empty'},
 ], {title:'Quali conversazioni vuoi vedere sul telefono?'});
 if (!choices) return false;
 let files = [];
 if (choices.value === 'files') {
  const picked = await vscode.window.showOpenDialog({
   title:'Seleziona solo i file delle conversazioni locali che riconosci',
   defaultUri:vscode.Uri.file(path.join(home,'sessions')),
   canSelectFiles:true, canSelectFolders:false, canSelectMany:true,
   filters:{'Cronologia locale Codex':['jsonl']},
  });
  if (!picked?.length) return false;
  if (picked.some(file => file.scheme !== 'file')) throw new UserError('Scegli file presenti su questo Mac.');
  files = picked.map(file => file.fsPath);
 }
 try {saveSelection(runtime,home,workspace,identity,files);}
 catch (_) {throw new UserError('Almeno un file non corrisponde a una chat locale di questa sessione e di questo workspace. La selezione precedente è stata conservata.');}
 return true;
}
async function setupShared(vscode,context,runtime,services={}){
 const probe=services.probeSession||probeSession,ensure=services.ensureSupervisor||ensureSupervisor;
 const config=loadConfiguration(runtime),profileFile=path.join(runtime,'service.json');
 if(fs.existsSync(profileFile)){if(!JSON.parse(fs.readFileSync(profileFile)).identity?.installationId)throw new UserError('Questa configurazione appartiene alla versione precedente. Ripristina il collegamento originale, poi avvia nuovamente la configurazione locale. Le chat restano conservate.');await ensure(runtime);return {existing:true};}
 const extension=vscode.extensions.getExtension('openai.chatgpt');if(!extension?.extensionPath)throw new UserError('L’estensione ufficiale Codex non è disponibile in questo profilo di VS Code. Installala o abilitala nella stessa finestra, poi riprova.');
 const homeChoice=await vscode.window.showQuickPick([{label:'Usa Codex di questo computer',value:'standard'},{label:'Scegli una cartella Codex diversa',value:'custom',description:'Impostazione avanzata'}],{title:'Quale Codex vuoi collegare?'});
 if(!homeChoice)return {cancelled:true};let home;
 if(homeChoice.value==='standard'){
  try{home=sessionDirectory(path.join(os.homedir(),'.codex'));}catch(_){throw new UserError('La cartella Codex standard non è disponibile. Apri Codex su questo computer oppure scegli una cartella diversa.');}
 }else{
  const folders=await vscode.window.showOpenDialog({title:'Scegli la cartella locale Codex',defaultUri:vscode.Uri.file(path.join(os.homedir(),'.codex')),canSelectFiles:false,canSelectFolders:true,canSelectMany:false});
  if(!folders?.length)return {cancelled:true};if(folders[0].scheme!=='file')throw Error('Seleziona una cartella locale.');home=sessionDirectory(folders[0].fsPath);
 }
 let connection=await vscode.window.showQuickPick([{label:'Collega Codex aperto su questo Mac',value:'auto',description:'Ricerca locale automatica; nessun nuovo login.'},{label:'Prepara un servizio condiviso',value:'managed',description:'Se il Codex aperto non espone un collegamento locale: richiede una ricarica.'},{label:'Collegamento manuale avanzato',value:'attached',description:'Per chi conosce il percorso del socket locale.'}],{title:'Collegamento locale Codex'});
 if(!connection)return {cancelled:true};let attachment,result;
 if(connection.value==='auto'){
  const discover=services.discoverServices||require('../bridge/discovery.cjs').discoverServices;
  const find=()=>discover({extensionRoot:extension.extensionPath,home,workspace:config.workspace});
  const candidates=vscode.window.withProgress?await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title:'Cerco Codex in questa cartella di lavoro…'},find):await find();
  if(!candidates.length){
   connection=await vscode.window.showQuickPick([{label:'Prepara il collegamento condiviso',value:'managed',description:'Il Codex aperto non offre un servizio locale verificabile. Nessun login richiesto.'},{label:'Annulla e torna a Codex',value:'cancel'}],{title:'Serve preparare il collegamento locale'});
   if(!connection||connection.value==='cancel')return {cancelled:true};
  }else{
   let selected=candidates[0];
   if(candidates.length>1){selected=await vscode.window.showQuickPick(candidates.map((c,i)=>({label:'Servizio locale '+(i+1),description:'Processo '+c.pid,candidate:c})),{title:'Più servizi verificati: scegli quello da collegare'});if(!selected)return {cancelled:true};selected=selected.candidate;}
   attachment=selected.attachment;require('../bridge/attachment.cjs').verifyAttachment(attachment);
   result={binary:require('../bridge/service.cjs').resolveBinary(extension.extensionPath)};
  }
 }
 if(connection.value==='attached'){
  const picked=await vscode.window.showInputBox({title:'Percorso assoluto del socket Unix Codex già attivo',ignoreFocusOut:true});if(picked===undefined)return {cancelled:true};
  try{const endpoint=fs.realpathSync(picked);attachment=require('../bridge/attachment.cjs').captureAttachment(path.dirname(endpoint),endpoint);const client=await require('../bridge/connection.cjs').CodexConnection.connect(attachment);client.close();result={binary:require('../bridge/service.cjs').resolveBinary(extension.extensionPath)};}
  catch(_){throw new UserError('Socket locale non verificato. Scegli il servizio Codex del tuo computer; nessun login eseguito.');}
 }else if(!attachment){
  try{result=await probe({extensionRoot:extension.extensionPath,codexHome:home,workspace:config.workspace});}catch(_){throw new UserError('Il servizio locale non risponde. Apri Codex sul computer e riprova; nessun login eseguito.');}
 }
 const identity=require('../bridge/local-scope.cjs').createScope(runtime,home,config.workspace);
 const choose = services.chooseLocalChats || chooseLocalChats;
 if (!await choose(vscode,runtime,home,config.workspace,identity)) return {cancelled:true};
 const mode=await vscode.window.showQuickPick([{label:'Collegamento temporaneo gratuito',value:'quick',description:'Indirizzo Cloudflare generato; cambia quando riavvii il tunnel.'},{label:'Uso il mio tunnel HTTPS',value:'existing',description:'Instrado il mio indirizzo verso una porta locale fissa.'}],{title:'Come vuoi raggiungere il computer dal telefono?'});
 if(!mode)return {cancelled:true};let tunnel={mode:mode.value},port=0;
 let selectedURL=config.public_url;
 if(mode.value==='quick'){
  const dependency=await vscode.window.showQuickPick([{label:'Scarica gratuitamente per questa installazione',value:'download'},{label:'Seleziona cloudflared già installato',value:'select'}],{title:'Programma cloudflared'});if(!dependency)return {cancelled:true};
  if(dependency.value==='download'){tunnel.binary=await (services.installCloudflared||require('../bridge/dependencies.cjs').installCloudflared)(runtime);}
  else{const files=await vscode.window.showOpenDialog({title:'Seleziona il programma gratuito cloudflared',canSelectFiles:true,canSelectFolders:false,canSelectMany:false});
   if(!files?.length)return {cancelled:true};if(files[0].scheme!=='file')throw Error('Eseguibile locale richiesto.');
   tunnel.binary=fs.realpathSync(files[0].fsPath);fs.accessSync(tunnel.binary,fs.constants.X_OK);}
 }else{
  selectedURL=await vscode.window.showInputBox({title:'Il tuo indirizzo HTTPS già configurato',value:config.public_url.includes('.invalid')?'':config.public_url,validateInput:value=>{try{require('../bridge/setup.cjs').validateSettings({display_name:config.display_name,workspace:config.workspace,public_url:value});}catch(_){return 'Inserisci un indirizzo HTTPS valido.';}}});if(selectedURL===undefined)return {cancelled:true};
  require('../bridge/setup.cjs').validateSettings({display_name:config.display_name,workspace:config.workspace,public_url:selectedURL});
  const selected=await vscode.window.showInputBox({title:'Porta locale configurata nel tuo tunnel',value:'8766',validateInput:value=>/^\d+$/.test(value)&&Number(value)>=1024&&Number(value)<=65535?undefined:'Scegli una porta tra 1024 e 65535.'});
  if(selected===undefined)return {cancelled:true};port=Number(selected);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Porta non valida.');
 }
 if(!attachment){
  const ready=await vscode.window.showWarningMessage('Il collegamento condivide il servizio tra le finestre VS Code di questo profilo. Termina prima tutti i turni in corso. Le chat e i file restano sul computer.',{modal:true},'Ho terminato i turni: prepara il collegamento');
  if(ready!=='Ho terminato i turni: prepara il collegamento')return {cancelled:true};
 }
 const profile={...(!attachment?{macGeneration:require('node:crypto').randomUUID()}:{attachment}),sessionVerified:true,codexHome:home,extensionRoot:extension.extensionPath,identity,webEnabled:true,tunnel,port};
 let launcher,profileCreated=false,routed=false;
 const configuration=vscode.workspace.getConfiguration('chatgpt'),target=vscode.ConfigurationTarget.Global;
 try{
  fs.writeFileSync(profileFile,JSON.stringify(profile),{mode:0o600,flag:'wx'});profileCreated=true;
  if(mode.value==='existing'){const value={schema_version:config.schema_version,display_name:config.display_name,workspace:config.workspace,public_url:selectedURL.replace(/\/$/,''),access_key:config.access_key};const temp=path.join(runtime,'config-'+require('node:crypto').randomUUID()+'.tmp');fs.writeFileSync(temp,JSON.stringify(value),{mode:0o600,flag:'wx'});fs.renameSync(temp,path.join(runtime,'config.json'));}
  if(!attachment){launcher=createLauncher(runtime);await installRouting(configuration,runtime,launcher,result.binary,target);routed=true;}
  await ensure(runtime);
 }catch(error){
  try{await request(runtime,'stop');}catch(_){}
  if(routed||fs.existsSync(path.join(runtime,'routing-backup.json'))){try{await restoreRouting(configuration,runtime,launcher,target);}catch(_){throw Error('Ripristino manuale richiesto: la preferenza CLI è stata conservata.');}}
  if(profileCreated)fs.unlinkSync(profileFile);if(launcher&&fs.existsSync(launcher))fs.unlinkSync(launcher);throw error;
 }
 if(attachment){void vscode.window.showInformationMessage('Servizio locale collegato. Il collegamento VS Code è rimasto invariato. Puoi mostrare il QR.');return {configured:true,attached:true};}
 const reload=await vscode.window.showInformationMessage('Collegamento preparato. Ricarica questa finestra per usare la stessa istanza Codex dal computer e dal telefono.',{modal:true},'Ricarica questa finestra','Ricaricherò più tardi');
 if(reload==='Ricarica questa finestra')await vscode.commands.executeCommand('workbench.action.reloadWindow');
 return {configured:true};
}
async function restoreShared(vscode,runtime){
 const attachedProfile=JSON.parse(fs.readFileSync(path.join(runtime,'service.json')));
 if(attachedProfile.attachment){await request(runtime,'stop');fs.renameSync(path.join(runtime,'service.json'),path.join(runtime,'service-disabled-'+require('node:crypto').randomUUID()+'.json'));void vscode.window.showInformationMessage('Collegamento telefono scollegato; servizio Codex originale conservato.');return;}
 const status=await request(runtime,'status').catch(()=>null);
 const configuration=vscode.workspace.getConfiguration('chatgpt');
 if (configuration.inspect('cliExecutable')?.globalValue !== path.join(runtime,'codex-shared')) {
  throw new UserError('Il collegamento CLI è cambiato. Le impostazioni correnti restano conservate.');
 }
 const confirmed=await vscode.window.showWarningMessage('Ripristinare il collegamento originale di Codex e fermare il servizio di questa installazione?',{modal:true},'Ripristina');if(confirmed!=='Ripristina')return;
 if(status){
  await request(runtime,'stop');
  for(let i=0;i<80&&fs.existsSync(path.join(runtime,'host.lock'));i++)await new Promise(resolve=>setTimeout(resolve,100));
  if(fs.existsSync(path.join(runtime,'host.lock')))throw Error('Il servizio si sta ancora arrestando.');
 }
 await restoreRouting(vscode.workspace.getConfiguration('chatgpt'),runtime,path.join(runtime,'codex-shared'),vscode.ConfigurationTarget.Global);
 const profile=path.join(runtime,'service.json');if(fs.existsSync(profile))fs.renameSync(profile,path.join(runtime,'service-disabled-'+require('node:crypto').randomUUID()+'.json'));
 void vscode.window.showInformationMessage('Preferenza originale ripristinata. Ricarica la finestra quando sei pronto.');
}
module.exports={setupShared,openPhone,restoreShared};
