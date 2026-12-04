'use strict';
const t=(text,parameters)=>I18n.t(text,parameters);
const uiNotice=text=>text?I18n.error(text):'';
const $ = id => document.getElementById(id);
const phonePreview = ['localhost','127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('preview') === 'iphone';
if(phonePreview)document.documentElement.classList.add('iphone-preview');
const themeButton = $('themeToggle');
const iconMotion = new Map();
function morphIcon(name, target, animate, paint) {
 const previous = iconMotion.get(name);
 if(previous) cancelAnimationFrame(previous.frame);
 const state = {value: previous ? previous.value : target, frame: 0};
 iconMotion.set(name,state);
 if(!animate){state.value=target;paint(target);return;}
 const from=state.value,start=performance.now(),duration=name==='eye'?420:480;
 function step(now){
  const p=Math.min(1,(now-start)/duration),e=p*p*(3-2*p);
  state.value=from+(target-from)*e;paint(state.value);
  if(p<1)state.frame=requestAnimationFrame(step);
 }
 state.frame=requestAnimationFrame(step);
}
function paintThemeIcon(v){
 $('themeDisc').setAttribute('r',String(5+3*v));
 $('themeCutout').setAttribute('cx',String(30-14*v));
 $('themeCutout').setAttribute('cy',String(-6+14*v));
 $('themeRays').setAttribute('opacity',String(1-v));
 $('themeRays').setAttribute('transform','rotate('+(v*65)+' 12 12)');
}
function paintEyeIcon(v){
 const upper=14-8*v,lower=14+4*v;
 const d='M3 12C7 '+upper+' 17 '+upper+' 21 12C17 '+lower+' 7 '+lower+' 3 12Z';
 $('eyeLid').setAttribute('d',d);$('eyeClipPath').setAttribute('d',d);
 $('eyePupil').setAttribute('opacity',String(Math.min(1,v*1.5)));
}

function syncBrowserTheme(){
 const surface=getComputedStyle(document.body).getPropertyValue('--page').trim();
 document.querySelector('meta[name="theme-color"]').content=surface;
}
function applyTheme(theme, animate = false) {
 morphIcon('theme',theme==='light'?1:0,animate,paintThemeIcon);
 document.documentElement.dataset.theme = theme;
 const label = theme === 'dark' ? t('Attiva tema chiaro') : t('Attiva tema scuro');
 themeButton.setAttribute('aria-label', label);
 themeButton.title = label;
 syncBrowserTheme();
}
let savedTheme;
try { savedTheme = localStorage.getItem('codexTheme'); } catch (_) {}
const previewTheme = ['localhost','127.0.0.1'].includes(location.hostname) ? new URLSearchParams(location.search).get('theme') : null;
applyTheme(previewTheme === 'light' || previewTheme === 'dark' ? previewTheme : savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
themeButton.addEventListener('click', () => {
 const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
 applyTheme(next, true);
 try { localStorage.setItem('codexTheme', next); } catch (_) {}
});

const defaultThread='';
let activeThread=defaultThread;
try{activeThread=localStorage.getItem('codexActiveChat')||defaultThread;}catch(_){}
const chatDrafts=new Map();
const chatPicker=$('chatPicker'),chatToggle=$('chatToggle'),chatChoices=$('chatChoices');
function renderChats(chats){
 const buttons=chatChoices.querySelectorAll('button');
 if(chats.length===buttons.length&&chats.every((chat,index)=>
  buttons[index].dataset.thread===chat.id&&buttons[index].textContent===chat.name&&buttons[index].hasAttribute('aria-current')===(chat.id===activeThread)))return;
 chatChoices.replaceChildren();
 for(const chat of chats){
  const item=document.createElement('li');
  const button=document.createElement('button');
  button.type='button';
  button.dataset.thread=chat.id;
  button.textContent=chat.name;button.title=chat.name;
  if(chat.id===activeThread){
   button.setAttribute('aria-current','true');

  }
  item.append(button);
  chatChoices.append(item);
 }
}
let token='';
try{token=sessionStorage.getItem('privateChatToken')||'';}catch(_){}
let authEpoch=0;
const apiControllers=new Set();
let polling = null, pendingHistory = null, lastData = '', draftId = null;
const fragment = new URLSearchParams(location.hash.slice(1));
if(fragment.has('key')) { token = fragment.get('key'); history.replaceState(null, '', location.pathname); }
async function api(path, options={}) {
 if(path==='/api/messages'&&!options.method)path+='?thread='+encodeURIComponent(activeThread);
 const {timeoutMs=options.method?90000:30000,cancelOnLogout=true,...requestOptions}=options;
 const epoch=authEpoch,controller=new AbortController();
 if(cancelOnLogout)apiControllers.add(controller);
 let timedOut=false;
 const timer=setTimeout(()=>{timedOut=true;controller.abort();},timeoutMs);
 try{
  const response=await fetch(path,{...requestOptions,signal:controller.signal,cache:'no-store',credentials:'same-origin',headers:{...(token?{'Authorization':'Bearer '+token}:{}),...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});
  let data;try{data=await response.json();}catch(error){if(controller.signal.aborted)throw error;throw new Error(t('Il Mac non è raggiungibile. Riprova tra poco.'));}
  if(epoch!==authEpoch)throw new DOMException(t('Sessione terminata'),'AbortError');
  if(!response.ok){const error=new Error(I18n.error(data.error||t('Collegamento non disponibile')));error.status=response.status;throw error;}
  return data;
 }catch(error){
  if(error instanceof TypeError&&!timedOut)throw new Error(t('Connessione non disponibile. Riprova tra poco.'));
  if(timedOut)throw new Error(options.method?t('Operazione non confermata. Controlla la chat prima di riprovare.'):t('Connessione lenta. Riprova tra poco.'));
  throw error;
 }finally{clearTimeout(timer);apiControllers.delete(controller);}
}

function appendEmphasis(container, text) {
 // Build text nodes: message HTML must never become executable markup.
 // Keep code examples literal instead of interpreting their asterisks.
 const source=String(text??'');
 const tokens=/```[\s\S]*?```|`[^`\n]+`|\\[*`\\]|\*\*(?=\S)([\s\S]*?\S)\*\*/g;
 let start=0;
 for(const match of source.matchAll(tokens)){
  container.append(document.createTextNode(source.slice(start,match.index)));
  if(match[1]!==undefined){const strong=document.createElement('strong');strong.textContent=match[1];container.append(strong);}
  else container.append(document.createTextNode(match[0].startsWith('\\')?match[0].slice(1):match[0]));
  start=match.index+match[0].length;
 }
 container.append(document.createTextNode(source.slice(start)));
}
function bubble(text, role) {
 const el=document.createElement('article');el.className='bubble '+role;
 const content=document.createElement('div');if(role==='assistant')appendEmphasis(content,text);else content.textContent=text;el.append(content);
 return el;
}
function render(data) {
 const serialized=JSON.stringify(data.messages);if(serialized===lastData)return;lastData=serialized;
 const area=$('messages');const previousScroll=area.scrollTop;const nearBottom=area.scrollHeight-area.clientHeight-area.scrollTop<180;area.replaceChildren();
 if(!data.messages.length){const e=document.createElement('p');e.className='empty';e.textContent=t('La tua chat è pronta. Scrivi una richiesta per iniziare.');area.append(e);}
 for(const m of data.messages){
  const userBubble=bubble(m.text,'user');
  if(m.attachments?.length){const files=document.createElement('div');files.className='sent-attachments';for(const f of m.attachments){const item=document.createElement('span');item.textContent=f.name;files.append(item);}userBubble.append(files);}
  area.append(userBubble);
  if(m.answer)area.append(bubble(m.answer,'assistant'));
  else {const p=document.createElement('div');p.className='pending';p.textContent=m.status==='error'?(m.detail?I18n.error(m.detail):t('Invio non riuscito')):m.status==='working'?t('Codex sta lavorando…'):t('In attesa che Codex elabori il messaggio…');area.append(p);}
 }
 if(nearBottom)area.scrollTop=area.scrollHeight;else area.scrollTop=previousScroll;
}
async function update(){
 if(!activeThread){if(chatPicker.open)refreshChatList();render({messages:[]});return;}
 void loadApprovals(activeThread);
 void refreshAISettings();
 if(chatPicker.open)refreshChatList();
 if(pendingHistory?.thread===activeThread)return;
 const request={thread:activeThread};
 pendingHistory=request;
 try{
  const data=await api('/api/messages');
  if(pendingHistory!==request||request.thread!==activeThread)return;
  render(data);
  $('connection').textContent='';$('connection').removeAttribute('data-error');
 }catch(error){
  if(pendingHistory===request&&request.thread===activeThread){$('connection').dataset.error='true';$('connection').textContent=error.message;}
 }finally{
  if(pendingHistory===request)pendingHistory=null;
 }
}
let signingIn = false, signingOut = false;
const nucleus = document.querySelector('.ai-mark');
const identity = $('workspaceIdentity');
const originalAvatar = identity.querySelector('.avatar');
async function revealChat(animate) {
 let fullMotion = false;
 try { fullMotion = localStorage.getItem('codexMotion') === 'full'; } catch (_) {}
 const reduced = !fullMotion && matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(animate) {
  $('loginSubmit').querySelector('.login-spinner').hidden = true;
  $('loginButtonText').textContent = t('Accesso riuscito');
  $('loginStatus').textContent = t('Accesso riuscito');
  await new Promise(resolve => setTimeout(resolve, reduced ? 120 : 420));
 }
 const start = nucleus.getBoundingClientRect();
 document.body.append(nucleus);
 nucleus.style.cssText = 'position:fixed;left:'+start.left+'px;top:'+start.top+'px;width:'+start.width+'px;height:'+start.height+'px;z-index:10;transform-origin:top left;pointer-events:none';
 originalAvatar.style.visibility = 'hidden';
 $('login').hidden = true; $('chat').hidden = false; $('logout').hidden = false;
 identity.hidden = false;
 document.body.classList.add('signed-in');
 const end = originalAvatar.getBoundingClientRect();
 try {
  if(animate && !reduced) {
   await Promise.all([
    nucleus.animate([
     {transform:'translate(0,0) scale(1)'},
     {transform:'translate('+(end.left-start.left)+'px,'+(end.top-start.top)+'px) scale('+(end.width/start.width)+')'}
    ],{duration:1050,easing:'cubic-bezier(.22,.75,.18,1)'}).finished,
    $('chat').animate([{opacity:0,transform:'translateY(16px)'},{opacity:1,transform:'translateY(0)'}],{duration:600,delay:400,fill:'backwards',easing:'ease-out'}).finished
   ]);
  }
 } catch (_) {
  // A cancelled visual transition must never prevent access to the chat.
 } finally {
  identity.prepend(nucleus); nucleus.style.cssText = '';
  originalAvatar.hidden = true; originalAvatar.style.visibility = '';
  // The keyboard opens only when requested, including in the phone preview.
 }
}
const keyField = $('key');
const keyToggle = $('keyToggle');
morphIcon('eye',0,false,paintEyeIcon);
function hideKey() {
 morphIcon('eye',0,true,paintEyeIcon);
 keyField.type = 'password';
 keyToggle.setAttribute('aria-pressed', 'false');
 keyToggle.setAttribute('aria-label', t('Mostra chiave'));
 keyToggle.title = t('Mostra chiave');
}
keyToggle.addEventListener('click', () => {
 const show = keyField.type === 'password';
 morphIcon('eye',show?1:0,true,paintEyeIcon);
 keyField.type = show ? 'text' : 'password';
 keyToggle.setAttribute('aria-pressed', String(show));
 keyToggle.setAttribute('aria-label', show ? t('Nascondi chiave') : t('Mostra chiave'));
 keyToggle.title = show ? t('Nascondi chiave') : t('Mostra chiave');
});
keyField.addEventListener('input', () => {
 keyField.removeAttribute('aria-invalid');
 $('loginError').textContent = '';
});
function rememberBrowserPassword(password){
 if(!password||!window.isSecureContext||!window.PasswordCredential||!navigator.credentials?.store)return;
 try{
  const credential=new PasswordCredential({id:'Codex',name:'Codex',password});
  Promise.resolve(navigator.credentials.store(credential)).catch(()=>{});
 }catch(_){}
}
async function enter(animate = true, savePassword = false) {
 if (signingIn) return;
 signingIn = true;
 const passwordToSave=savePassword?token:'';
 $('loginSubmit').disabled = true;
 keyField.readOnly = true;
 $('loginForm').setAttribute('aria-busy', 'true');
 $('loginButtonText').textContent = t('Accesso in corso…');
 $('loginStatus').textContent = t('Accesso in corso');
 $('loginSubmit').querySelector('.login-spinner').hidden = false;
 $('loginError').textContent = '';
 keyField.removeAttribute('aria-invalid');
 try {
  await api('/api/session',{method:'POST',body:'{}'});
  const chatList=await api('/api/chats');
  if(!Array.isArray(chatList.chats))throw new Error(t('Nessuna chat disponibile sul Mac. Riprova tra poco.'));
  if(!chatList.chats.some(chat=>chat.id===activeThread))activeThread=chatList.default||defaultThread;
  renderChats(chatList.chats);
  const data = activeThread?await api('/api/messages'):{messages:[]};
  try{sessionStorage.setItem('privateChatToken',token);}catch(_){}
  rememberBrowserPassword(passwordToSave);
  hideKey(); keyField.value = '';
  await revealChat(animate);
  render(data); await update();
  if(!polling)polling=setInterval(update,3000);
  $('loginStatus').textContent = '';
  // Keep the phone keyboard closed until the user taps the composer.
  if(!matchMedia('(pointer: coarse)').matches)$('text').focus({preventScroll:true});
 } catch(e) {
  if(e.name==='AbortError'&&!token)return;
  $('loginStatus').textContent = '';
  if(e.status === 401) {
   try{sessionStorage.removeItem('privateChatToken');}catch(_){}
   $('loginError').textContent = t('Chiave non valida. Controllala e riprova.');
   keyField.setAttribute('aria-invalid','true');
   keyField.focus({preventScroll:true});
  } else {
   $('loginError').textContent = e instanceof TypeError ? t('Connessione non disponibile. Riprova tra poco.') : e.message;
  }
 } finally {
  signingIn = false; keyField.readOnly = false;
  $('loginSubmit').disabled = false;
  $('loginForm').removeAttribute('aria-busy');
  $('loginButtonText').textContent = t('Accedi');
  $('loginSubmit').querySelector('.login-spinner').hidden = true;
 }
}
$('loginForm').addEventListener('submit',e=>{e.preventDefault();token=$('key').value.trim();enter(true,true);});
$('logout').addEventListener('click',async()=>{
 if(signingOut||composerLocked())return;
 signingOut=true;composerBusy();
 const unsent=new Set();for(const draft of chatDrafts.values())for(const file of draft.files)unsent.add(file.id);for(const file of attachments)unsent.add(file.id);
 try{await api('/api/session/logout',{method:'POST',body:JSON.stringify({discard:Array.from(unsent).slice(0,100)})});}
 catch(error){if(error.status!==401){signingOut=false;composerBusy();$('sendError').textContent=error.message;return;}}
 authEpoch++;for(const controller of apiControllers)controller.abort();
 try{sessionStorage.removeItem('privateChatToken');}catch(_){}
 token='';clearInterval(polling);polling=null;pendingHistory=null;lastData='';
 chatPicker.open=false;chatChoices.replaceChildren();$('messages').replaceChildren();
 $('chat').hidden=true;$('logout').hidden=true;$('workspaceIdentity').hidden=true;
 document.body.classList.remove('signed-in');$('login').prepend(nucleus);originalAvatar.hidden=false;
 $('login').hidden=false;$('key').value='';hideKey();signingOut=false;resetLogoutDrafts();
});
let attachments=[], uploading=false, sending=false, recording=false, attachmentBusy=false, chatChanging=false;
function composerLocked(){return uploading||sending||recording||attachmentBusy||chatChanging||signingOut;}
function closeComposerMenus(){document.querySelectorAll('.setting-control[open]').forEach(panel=>panel.open=false);syncSettingPanels();}
$('attachToggle').addEventListener('click',()=>{if(composerLocked())return;closeComposerMenus();$('fileInput').click();});
function drawAttachments(){
 const list=$('attachmentList');list.replaceChildren();list.hidden=!attachments.length;
 for(const file of attachments){
  const chip=document.createElement('div');chip.className='attachment-chip';
  const name=document.createElement('span');name.textContent=file.name;name.title=file.name;chip.append(name);
  const remove=document.createElement('button');remove.type='button';remove.setAttribute('aria-label',t('Rimuovi {name}',{name:file.name}));remove.disabled=composerLocked();
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','aria-hidden':'true'}))icon.setAttribute(key,value);
  const cross=document.createElementNS('http://www.w3.org/2000/svg','path');cross.setAttribute('d','m6 6 12 12M18 6 6 18');icon.append(cross);remove.append(icon);
  remove.addEventListener('click',async()=>{
   if(composerLocked())return;
   attachmentBusy=true;composerBusy();drawAttachments();
   try{await api('/api/uploads/discard',{method:'POST',body:JSON.stringify({id:file.id})});attachments=attachments.filter(x=>x.id!==file.id);draftId=null;}
   catch(error){$('sendError').textContent=error.message;}
   finally{attachmentBusy=false;composerBusy();drawAttachments();}
  });
  chip.append(remove);list.append(chip);
 }
}
function composerBusy(){
 const locked=composerLocked();
 for(const id of ['aiToggle','permissionToggle'])$(id).setAttribute('aria-disabled',String(locked));
 if(locked)closeComposerMenus();
 chatToggle.setAttribute('aria-disabled',String(locked));
 if(locked&&!chatChanging)chatPicker.open=false;
 $('send').disabled=!activeThread||locked||(!messageField.value.trim()&&!attachments.length);
 for(const button of $('attachmentList').querySelectorAll('button'))button.disabled=locked;
 for(const id of ['attachToggle','logout','archiveChat','openNewChat','newChatSubmit','cancelNewChat'])$(id).disabled=locked;
 $('archiveChat').disabled=locked||!activeThread;
 $('newChatName').readOnly=chatChanging;
 $('voiceToggle').disabled=uploading||sending||attachmentBusy||chatChanging;
 $('text').readOnly=sending||recording||chatChanging||signingOut;
 syncSettingsBusy();
}
function resizeMessageField(){
 messageField.style.height='auto';
 messageField.style.height=Math.min(160,messageField.scrollHeight)+'px';
}

async function addFiles(input){
 const files=Array.from(input.files||[]);input.value='';if(!files.length||composerLocked())return;
 $('sendError').textContent='';
 if(files.length+attachments.length>10){$('sendError').textContent=t('Puoi allegare fino a 10 file.');return;}
 if(files.some(x=>!x.size||x.size>15*1024*1024)){$('sendError').textContent=t('Ogni allegato deve essere al massimo 15 MB e non vuoto.');return;}
 uploading=true;composerBusy();$('attachToggle').classList.add('uploading');
 try{for(const file of files){const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error(t('Impossibile leggere il file.')));reader.readAsDataURL(file);});const uploaded=await api('/api/uploads',{method:'POST',body:JSON.stringify({name:file.name,data})});attachments.push(uploaded);draftId=null;drawAttachments();}}
 catch(error){$('sendError').textContent=error.message;}
 finally{uploading=false;$('attachToggle').classList.remove('uploading');composerBusy();}
}
for(const id of ['fileInput'])$(id).addEventListener('change',()=>addFiles($(id)));
$('text').addEventListener('input',()=>{draftId=null;resizeMessageField();composerBusy();});
/* The phone's native keyboard is the only keyboard. */
const messageField=$('text');
const internalKeyboard=false,keyboardPreference=false;
function showKeyboard(){}
function setKeyboardMode(){messageField.inputMode='text';messageField.readOnly=sending||recording;}
setKeyboardMode();
try{localStorage.removeItem('codexKeyboard');}catch(_){}
/* Speech recognition and audio metering are separate browser capabilities.
   The visual level comes only from microphone PCM samples, never random motion. */
const SpeechInput=window.SpeechRecognition||window.webkitSpeechRecognition;
let recognition=null, voiceSession=null;
function voiceMessage(text){$('voiceStatus').textContent=text;$('voiceStatus').hidden=!text;}
function releaseVoiceAudio(session){
 cancelAnimationFrame(session.frame);
 session.stream?.getTracks().forEach(track=>track.stop());
 session.stream=null;
 if(session.audio){session.audio.close().catch(()=>{});session.audio=null;}
 $('voiceOrb').style.setProperty('--voice-level','0');
}
function endDictation(){
 const session=voiceSession;if(!session)return;
 clearTimeout(session.stopTimer);releaseVoiceAudio(session);
 voiceSession=null;recognition=null;recording=false;
 $('voiceScreen').hidden=true;document.querySelector('main').inert=false;
 document.body.classList.remove('dictating');
 $('voiceToggle').setAttribute('aria-pressed','false');
 setKeyboardMode(keyboardPreference,false);composerBusy();
 $('voiceToggle').focus({preventScroll:true});
}
async function meterVoice(session){
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!navigator.mediaDevices?.getUserMedia||!Audio)throw new Error('unsupported');
  // Create/resume in the microphone click's user activation, before awaiting permission.
  session.audio=new Audio();session.audio.resume().catch(()=>{});
  const stream=await navigator.mediaDevices.getUserMedia({audio:true});
  if(voiceSession!==session||session.stopping||session.failed){stream.getTracks().forEach(t=>t.stop());return;}
  session.stream=stream;
  const analyser=session.audio.createAnalyser();analyser.fftSize=512;
  session.audio.createMediaStreamSource(stream).connect(analyser);
  const samples=new Float32Array(analyser.fftSize);
  function measure(){
   if(voiceSession!==session||session.stopping||session.failed)return;
   if(session.audio.state!=='running'){
    $('voiceMeterStatus').textContent=t('Misurazione audio sospesa');
    $('voiceOrb').style.setProperty('--voice-level','0');
   }else{
    analyser.getFloatTimeDomainData(samples);
    const rms=Math.sqrt(samples.reduce((sum,v)=>sum+v*v,0)/samples.length);
    $('voiceOrb').style.setProperty('--voice-level',String(Math.min(1,rms*7)));
    $('voiceMeterStatus').textContent=t('Livello reale del microfono');
   }
   session.frame=requestAnimationFrame(measure);
  }
  measure();
 }catch(_){
  if(voiceSession!==session)return;
  releaseVoiceAudio(session);
  $('voiceMeterStatus').textContent=t('Livello audio non disponibile · indicatore fermo');
 }
}
function finishVoice(){
 const session=voiceSession;if(!session)return;
 if(!recognition){endDictation();return;}
 if(session.stopping)return;
 session.stopping=true;releaseVoiceAudio(session);
 $('voiceScreenStatus').textContent=t('Concludo la trascrizione…');
 $('voiceMeterStatus').textContent=t('Microfono arrestato');
 session.stopTimer=setTimeout(()=>{
  const active=recognition;endDictation();try{active?.abort();}catch(_){}
 },1800);
 try{recognition.stop();}catch(_){endDictation();}
}
$('voiceFinish').addEventListener('click',finishVoice);
document.addEventListener('keydown',e=>{
 if($('voiceScreen').hidden)return;
 if(e.key==='Escape'){e.preventDefault();finishVoice();}
 if(e.key==='Tab'){e.preventDefault();$('voiceFinish').focus();}
});
$('voiceToggle').addEventListener('click',()=>{
 if(recording){finishVoice();return;}
 if(composerLocked())return;
 showKeyboard(false);closeComposerMenus();voiceMessage('');messageField.blur();
 const session={frame:0,stopping:false};voiceSession=session;recording=true;
 composerBusy();document.querySelector('main').inert=true;
 document.body.classList.add('dictating');$('voiceScreen').hidden=false;
 $('voiceToggle').setAttribute('aria-pressed','true');
 $('voiceTranscript').textContent='';$('voiceScreenStatus').textContent=t('Attivo il microfono…');
 $('voiceMeterStatus').textContent=t('In attesa del microfono');
 $('voiceFinish').textContent=t('Termina dettatura');$('voiceFinish').focus({preventScroll:true});
 if(!SpeechInput){
  $('voiceScreenStatus').textContent=t('Dettatura non disponibile in questo browser. Usa il microfono della tastiera del telefono.');
  $('voiceMeterStatus').textContent=t('Microfono non attivato');$('voiceFinish').textContent=t('Torna alla chat');return;
 }
 const start=messageField.selectionStart,end=messageField.selectionEnd;
 const original=messageField.value,before=original.slice(0,start),after=original.slice(end);
 const prefix=before&&!/\s$/.test(before)?before+' ':before;
 const suffix=after&&!/^\s/.test(after)?' '+after:after;
 let heard=false;
 try{
  const speech=new SpeechInput();recognition=speech;
  speech.lang=I18n.locale;speech.continuous=true;speech.interimResults=true;
  speech.onstart=()=>{if(voiceSession===session&&!session.stopping)$('voiceScreenStatus').textContent=t('Ti ascolto…');};
  speech.onresult=event=>{
   if(voiceSession!==session)return;
   const words=Array.from(event.results,r=>r[0].transcript).join(' ').trim();
   $('voiceTranscript').textContent=words;
   if(!words)return;
   if(prefix.length+suffix.length>=messageField.maxLength){$('voiceScreenStatus').textContent=t('Bozza piena: libera spazio prima di dettare.');return;}
   const room=Math.max(0,messageField.maxLength-prefix.length-suffix.length);
   let text='',length=0;
   for(const char of words){if(length+char.length>room)break;text+=char;length+=char.length;}
   messageField.value=prefix+text+suffix;
   messageField.setSelectionRange(prefix.length+text.length,prefix.length+text.length);
   messageField.dispatchEvent(new Event('input',{bubbles:true}));heard=Boolean(text);
   if(text.length<words.length)$('voiceScreenStatus').textContent=t('Raggiunto il limite della bozza.');
  };
  speech.onerror=event=>{
   if(voiceSession!==session)return;
   const errors={'not-allowed':t('Microfono negato. Consenti il microfono nelle impostazioni del sito e del browser.'),
    'service-not-allowed':t('Dettatura non consentita. Controlla i permessi del browser.'),
    'audio-capture':t('Microfono non disponibile.'),'no-speech':t('Non ho sentito parole. Puoi riprovare.'),
    'network':t('Servizio di dettatura non raggiungibile. Controlla la connessione.'),'aborted':''};
   session.failed=true;clearTimeout(session.stopTimer);releaseVoiceAudio(session);recognition=null;
   try{speech.abort();}catch(_){}
   const message=errors[event.error]??t('Dettatura non disponibile. Riprova dal telefono.');
   $('voiceScreenStatus').textContent=message;voiceMessage(message);
   $('voiceMeterStatus').textContent=t('Microfono arrestato');$('voiceFinish').textContent=t('Torna alla chat');
  };
  speech.onend=()=>{
   if(voiceSession!==session||session.failed)return;
   voiceMessage(heard?'':t('Non ho sentito parole. Puoi riprovare.'));endDictation();
  };
  speech.start();meterVoice(session);
 }catch(_){
  releaseVoiceAudio(session);recognition=null;
  $('voiceScreenStatus').textContent=t('Impossibile avviare la dettatura in questo browser.');
  $('voiceMeterStatus').textContent=t('Microfono non attivo');$('voiceFinish').textContent=t('Torna alla chat');
 }
});
function abortDictation(){
 const active=recognition;endDictation();try{active?.abort();}catch(_){}
}
$('logout').addEventListener('click',abortDictation,true);
addEventListener('pagehide',abortDictation);
document.addEventListener('visibilitychange',()=>{if(document.hidden)abortDictation();});

function resetLogoutDrafts(){chatDrafts.clear();attachments=[];draftId=null;messageField.value='';messageField.style.height='';$('sendError').textContent='';voiceMessage('');$('approvalRequests').replaceChildren();approvalSignature='';resetAIControls();drawAttachments();composerBusy();}
$('composer').addEventListener('submit',async e=>{e.preventDefault();const text=$('text').value.trim();if(!activeThread)return;if((!text&&!attachments.length)||composerLocked())return;const id=draftId||(draftId=crypto.randomUUID());sending=true;composerBusy();drawAttachments();closeComposerMenus();$('sendError').textContent='';try{await api('/api/messages',{method:'POST',body:JSON.stringify({id,text,attachments:attachments.map(x=>x.id),thread:activeThread})});$('text').value='';$('text').style.height='';attachments=[];draftId=null;chatDrafts.delete(activeThread);drawAttachments();await update();}catch(error){$('sendError').textContent=error.message;}finally{sending=false;composerBusy();drawAttachments();}});
chatToggle.addEventListener('click',event=>{
 if(composerLocked()){event.preventDefault();return;}
 chatPicker.open=!chatPicker.open;
});
let chatListRequest=0,chatListBusy=false;
async function refreshChatList(){
 if(chatListBusy||chatChanging)return;
 const request=++chatListRequest;
 if(!chatPicker.open)return;
 chatListBusy=true;
 const status=$('chatListStatus');
 if(!status.dataset.operation){status.removeAttribute('data-error');status.textContent='';}
 try{
  const {chats}=await api('/api/chats');
  if(request!==chatListRequest||!chatPicker.open)return;
  const scroll=chatChoices.scrollTop,focused=document.activeElement?.dataset.thread;
  renderChats(chats);
  if(focused)Array.from(chatChoices.querySelectorAll('button')).find(b=>b.dataset.thread===focused)?.focus({preventScroll:true});
  chatChoices.scrollTop=scroll;
 }catch(error){
  if(request===chatListRequest&&chatPicker.open&&!status.dataset.operation){
   status.dataset.error='true';status.textContent=t('Elenco chat non aggiornato. Chiudi e riapri per riprovare.');
  }
 }finally{chatListBusy=false;}
}
chatPicker.addEventListener('toggle',()=>{
 chatToggle.setAttribute('aria-expanded',String(chatPicker.open));
 if(chatPicker.open){$('chatListStatus').removeAttribute('data-operation');refreshChatList();}else ++chatListRequest;
});
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&!$('chat').hidden&&chatPicker.open)refreshChatList();
});
chatPicker.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&chatPicker.open){
  chatPicker.open=false;
  chatToggle.focus({preventScroll:true});
 }
});
function activateChat(thread){
 thread=thread||defaultThread;
 chatDrafts.set(activeThread,{text:messageField.value,files:attachments,id:draftId});
 activeThread=thread;resetAIControls();
 try{localStorage.setItem('codexActiveChat',activeThread);}catch(_){}
 const draft=chatDrafts.get(activeThread)||{text:'',files:[],id:null};
 messageField.value=draft.text;attachments=draft.files;draftId=draft.id;
 resizeMessageField();drawAttachments();composerBusy();voiceMessage('');
 lastData='';pendingHistory=null;approvalSignature='';$('messages').replaceChildren();$('sendError').textContent='';
 $('connection').textContent='';$('connection').removeAttribute('data-error');
}
chatChoices.addEventListener('click',async event=>{
 const choice=event.target.closest('button[data-thread]');
 if(!choice||composerLocked())return;
 chatPicker.open=false;
 chatToggle.focus({preventScroll:true});
 if(choice.dataset.thread===activeThread)return;
 activateChat(choice.dataset.thread);
 renderChats(Array.from(chatChoices.querySelectorAll('button')).map(button=>({id:button.dataset.thread,name:button.textContent})));
 await update();
});
const loginPreview = ['localhost', '127.0.0.1'].includes(location.hostname) && (new URLSearchParams(location.search).get('preview') || '').startsWith('iniziale');
if(!loginPreview){
 if(token)enter(false);
 else{
  const epoch=authEpoch;
  fetch('/api/session',{credentials:'same-origin',cache:'no-store'})
   .then(async response=>response.ok&&(await response.json()).authenticated===true)
   .then(authenticated=>{if(authenticated&&epoch===authEpoch&&!signingIn&&!signingOut&&!keyField.value)enter(false);})
   .catch(()=>{});
 }
}
if(loginPreview) {
 const demo = document.createElement('button');
 demo.type = 'button'; demo.className = 'motion-preview';
 demo.textContent = t('Prova animazione');
 document.body.append(demo);
 demo.addEventListener('click', async () => {
  if(signingIn) return;
  signingIn = true; demo.disabled = true; $('loginSubmit').disabled = true;
  try { localStorage.setItem('codexMotion','full'); } catch (_) {}
  // A local visual preview only: no authentication, API requests or messages.
  $('composer').inert = true;
  $('connection').textContent = t('Anteprima della transizione');
  const empty = document.createElement('p'); empty.className = 'empty';
  empty.textContent = t('La tua chat è pronta.'); $('messages').replaceChildren(empty);
  try {
   await revealChat(true);
   await new Promise(resolve => setTimeout(resolve,2200));
  } finally {
   $('chat').hidden = true; $('logout').hidden = true;
   identity.hidden = true;
   document.body.classList.remove('signed-in'); $('login').prepend(nucleus);
   originalAvatar.hidden = false; $('login').hidden = false;
   $('messages').replaceChildren(); lastData = ''; $('composer').inert = false;
   $('loginStatus').textContent = ''; $('loginButtonText').textContent = t('Accedi');
   demo.disabled = false; $('loginSubmit').disabled = false; signingIn = false;
  }
 });
}

/* Particle sphere on entry; a clear orbital mark at conversation size. */
(() => {
 const canvas=$('aiSphere'); if(!canvas)return;
 const ctx=canvas.getContext('2d');if(!ctx)return;
 let seed=91;const random=()=>{seed=seed*16807%2147483647;return(seed-1)/2147483646;};
 const tau=Math.PI*2,particles=[];
 // Discontinuous streams: each ribbon has its own axis, direction and outward excursion.
 const streams=Array.from({length:9},(_,i)=>({
  radius:.43+(i%3)*.19,tilt:.3+i*.43,axis:i*.79,
  speed:(i%2?-.12:.17)*(1+(i%3)*.25),phase:i*.87,
  eccentric:.76+random()*.19
 }));
 for(let g=0;g<streams.length;g++)for(let i=0;i<190;i++){
  const segment=i%7,offset=Math.floor(i/7)/28*.83+random()*.008;
  particles.push({g,a:segment*tau/7+offset,spread:(random()-.5)*.024,
   thickness:(random()-.5)*.018,size:1+random()*1.5,shine:random()});
 }
 for(let i=0;i<190;i++)particles.push({g:-1,a:random()*tau,r:Math.pow(random(),.7)*.4,
  z:(random()-.5)*.4,size:1+random()*1.5,shine:random()});
 const streamIndices=streams.map((_,g)=>particles.map((p,i)=>({p,i})).filter(q=>q.p.g===g).sort((a,b)=>a.p.a-b.p.a).map(q=>q.i));
 const pointBuckets=Array.from({length:12},()=>[]);
 let width=0,frame,start=null;
 const resize=()=>{width=canvas.getBoundingClientRect().width;const d=Math.min(devicePixelRatio||1,3);canvas.width=Math.round(width*d);canvas.height=Math.round(width*d);ctx.setTransform(d,0,0,d,0,0);};
 const observer=new ResizeObserver(resize);observer.observe(canvas);
 let paletteTheme=null,palette=null;
 function nucleusPalette(theme){
  if(theme!==paletteTheme){
   const style=getComputedStyle(document.documentElement);
   palette={particle:style.getPropertyValue('--nucleus-rgb').trim(),line:style.getPropertyValue('--nucleus-line-rgb').trim(),glow:style.getPropertyValue('--nucleus-glow-rgb').trim(),highlight:style.getPropertyValue('--nucleus-highlight-rgb').trim()};
   paletteTheme=theme;
  }
  return palette;
 }
 function draw(now){
  frame=requestAnimationFrame(draw);
  if(document.hidden||!width)return;
  if(start===null)start=now;const t=(now-start)/1000*.64;
  const light=document.documentElement.dataset.theme==='light',center=width/2,scale=width*.395;
  const colors=nucleusPalette(light?'light':'dark');
  ctx.clearRect(0,0,width,width);
  if(identity.contains(canvas) && width <= 64) {
   const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
   const angle=reduced ? -.6 : t*.28;
   ctx.strokeStyle='rgb('+colors.line+')';
   ctx.lineWidth=1.7;
   ctx.beginPath();ctx.arc(center,center,width*.34,0,tau);ctx.stroke();
   ctx.save();ctx.translate(center,center);ctx.rotate(-.65);
   ctx.beginPath();ctx.ellipse(0,0,width*.34,width*.17,0,0,tau);ctx.stroke();ctx.restore();
   ctx.fillStyle='rgb('+colors.particle+')';
   ctx.beginPath();ctx.arc(center,center,width*.065,0,tau);ctx.fill();
   const x=center+Math.cos(angle)*width*.34,y=center+Math.sin(angle)*width*.34;
   ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--page');
   ctx.beginPath();ctx.arc(x,y,4,0,tau);ctx.fill();
   ctx.fillStyle='rgb('+colors.particle+')';
   ctx.beginPath();ctx.arc(x,y,2.6,0,tau);ctx.fill();
   return;
  }
  const glow=ctx.createRadialGradient(center,center,0,center,center,width*.44);
  if(light){
   glow.addColorStop(0,'rgba('+colors.highlight+',.58)');
   glow.addColorStop(.28,'rgba('+colors.glow+',.24)');
   glow.addColorStop(.65,'rgba('+colors.glow+',.09)');
  }else{
   glow.addColorStop(0,'rgba('+colors.glow+',.24)');
   glow.addColorStop(.35,'rgba('+colors.glow+',.08)');
  }
  glow.addColorStop(1,'rgba('+colors.glow+',0)');
  ctx.fillStyle=glow;ctx.fillRect(0,0,width,width);
  const ribbon=light?ctx.createLinearGradient(center-scale,center-scale,center+scale,center+scale):null;
  if(ribbon){
   ribbon.addColorStop(0,'rgba('+colors.line+',.24)');
   ribbon.addColorStop(.38,'rgba('+colors.particle+',.6)');
   ribbon.addColorStop(.7,'rgba('+colors.highlight+',.85)');
   ribbon.addColorStop(1,'rgba('+colors.line+',.38)');
  }
  const spin=t*.045,cs=Math.cos(spin),ss=Math.sin(spin);
  const dots=particles.map(p=>{
   let x,y,z,activity=.3;
   if(p.g>=0){
    const s=streams[p.g],a=p.a+t*s.speed;
    const wave=Math.sin(t*.64+s.phase),excursion=Math.pow((wave+1)/2,2);
    // Only one section of a stream peels off; neighboring dots travel together.
    const delta=Math.atan2(Math.sin(p.a-s.phase),Math.cos(p.a-s.phase));
    const patch=Math.exp(-delta*delta/.27),release=patch*excursion;
    const r=s.radius+p.spread+.035*Math.sin(a*3+t*.4+s.phase)+release*.27;
    const lean=s.tilt+.11*Math.sin(t*.24+s.phase);
    let px=r*Math.cos(a),py=r*Math.sin(a)*s.eccentric;
    let pz=p.thickness+.035*Math.sin(a*5+t*.35)+release*.14;
    // Independent 3D ribbon rotations create the crossing currents in the sketch.
    const yy=py*Math.cos(lean)-pz*Math.sin(lean);
    z=py*Math.sin(lean)+pz*Math.cos(lean);
    x=px*Math.cos(s.axis)-yy*Math.sin(s.axis);
    y=px*Math.sin(s.axis)+yy*Math.cos(s.axis)-release*.12;
    activity=release;
   }else{
    const a=p.a+t*.4;
    x=Math.cos(a)*p.r*(1+.1*Math.sin(t+p.a));
    y=Math.sin(a)*p.r*.7;z=p.z+.07*Math.sin(t*.7+p.a);
   }
   const perspective=2.8/(2.8-z*.35);
   return{x:center+(x*cs-y*ss)*scale*perspective,
    y:center+(x*ss+y*cs)*scale*perspective,z,p,activity};
  });
  // One path per stream instead of one expensive blur/stroke for every segment.
  ctx.shadowBlur=0;ctx.lineCap='round';ctx.lineJoin='round';
  for(const indices of streamIndices){
   ctx.beginPath();
   for(let i=1;i<indices.length;i++){
    const a=dots[indices[i-1]],b=dots[indices[i]];
    if(b.p.a-a.p.a>.095||Math.hypot(a.x-b.x,a.y-b.y)>width*.06)continue;
    ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
   }
   ctx.lineWidth=width/420*4.2;
   ctx.strokeStyle='rgba('+colors.line+','+(light?.08:.1)+')';ctx.stroke();
   ctx.lineWidth=Math.max(1.1,width/420*(light?1.4:1.55));
   ctx.strokeStyle=light?ribbon:'rgba('+colors.line+',.43)';ctx.stroke();
  }
  // Batch similar particles together: twelve fills, not thousands of blurred fills.
  for(const bucket of pointBuckets)bucket.length=0;
  for(const q of dots){
   const brightness=Math.max(light?.56:.2,Math.min(.97,(light?.5:.3)+(q.z+1)*.23+.07*Math.sin(t*.8+q.p.shine*15)));
   pointBuckets[Math.min(11,Math.floor(brightness*12))].push(q);
  }
  for(let i=0;i<pointBuckets.length;i++){
   const mix=Math.pow(i/11,3)*.58;
   const rgb=light?colors.particle.split(',').map((channel,j)=>Math.round(Number(channel)+(Number(colors.highlight.split(',')[j])-Number(channel))*mix)).join(','):colors.particle;
   ctx.fillStyle='rgba('+rgb+','+(light?.55+.4*i/11:(i+.5)/12)+')';
   ctx.beginPath();
   for(const q of pointBuckets[i]){
    const r=Math.max(.3,q.p.size*(.75+(q.z+1)*.35)*width/420*(light?.82:1));
    ctx.moveTo(q.x+r,q.y);ctx.arc(q.x,q.y,r,0,tau);
   }
   ctx.fill();
  }
 }
 frame=requestAnimationFrame(draw);
 addEventListener('pagehide',()=>{cancelAnimationFrame(frame);observer.disconnect();},{once:true});
})();

$('archiveChat').addEventListener('click',async()=>{
 if(composerLocked()||!activeThread)return;
 $('chatListStatus').textContent='';$('chatListStatus').removeAttribute('data-error');$('chatListStatus').removeAttribute('data-operation');
 chatChanging=true;composerBusy();
 try{
  const result=await api('/api/chats/archive',{method:'POST',body:JSON.stringify({thread:activeThread})});
  activateChat(result.default);renderChats(result.chats);chatPicker.open=false;await update();
 }catch(error){$('chatListStatus').dataset.error='true';$('chatListStatus').dataset.operation='true';$('chatListStatus').textContent=error.message;}
 finally{chatChanging=false;composerBusy();}
});
$('newChatForm').addEventListener('submit',async event=>{
 event.preventDefault();if(composerLocked())return;
 const name=$('newChatName').value.trim();
 $('chatListStatus').textContent='';$('chatListStatus').removeAttribute('data-error');$('chatListStatus').removeAttribute('data-operation');
 chatChanging=true;composerBusy();
 try{
  const result=await api('/api/chats/create',{method:'POST',body:JSON.stringify({name:name||t('Nuova chat')})});
  activateChat(result.thread);renderChats(result.chats);chatPicker.open=false;await update();
 }catch(error){$('chatListStatus').dataset.error='true';$('chatListStatus').dataset.operation='true';$('chatListStatus').textContent=error.message;}
 finally{chatChanging=false;composerBusy();}
});

const effortLabels={low:'Basso',medium:'Medio',high:'Alto',xhigh:'Molto alto',max:'Massimo',ultra:'Ultra'};
let aiData=null,aiLoading=false,settingsRequest=0,settingsRefreshing=false;
function resetAIControls(){delete $('permissionToggle').dataset.mode;$('permissionToggle').title=t('Accesso al Mac');settingsRequest++;closeComposerMenus();$('modelChoices').replaceChildren();$('effortValue').textContent='';$('effortMarks').replaceChildren();$('effortMarks').hidden=true;$('effortRange').disabled=true;$('aiLabel').textContent=t('Modello');$('modelCurrentLabel').textContent=t('Modello');$('modelCurrent').setAttribute('aria-expanded','false');$('modelChoices').hidden=true;$('effortPanel').hidden=false;$('aiStatus').textContent='';$('permissionStatus').textContent='';aiData=null;aiLoading=false;$('approvalRequests').hidden=true;}
function syncSettingsBusy(){
 const blocked=aiLoading||composerLocked()||!aiData?.editable;
 const model=aiData?.models.find(item=>item.id===aiData.model);
 $('effortRange').disabled=blocked||(model?.efforts.length||0)<2;
 for(const button of document.querySelectorAll('#modelChoices button,#permissionChoices button'))button.disabled=blocked;
 $('modelCurrent').disabled=aiLoading||!aiData;
 for(const id of ['modelPanel','permissionPanel'])$(id).setAttribute('aria-busy',String(aiLoading));
}
function paintSettings(){
 const model=aiData.models.find(m=>m.id===aiData.model);
 $('modelCurrentLabel').textContent=model?.name||aiData.model;
 $('aiLabel').textContent=(model?.name||aiData.model)+' · '+t(effortLabels[aiData.effort]||aiData.effort||'');
 const levels=model?.efforts||[];let index=levels.indexOf(aiData.effort);if(index<0)index=0;
 $('effortRange').max=Math.max(0,levels.length-1);$('effortRange').value=index;$('effortRange').disabled=!aiData.editable||levels.length<2;
 $('effortValue').textContent=t(effortLabels[levels[index]]||levels[index]||'');
 $('effortRange').setAttribute('aria-valuetext',$('effortValue').textContent);
 $('effortMarks').replaceChildren(...levels.map((_,i)=>{const mark=document.createElement('span');mark.style.left=(levels.length>1?i/(levels.length-1)*100:50)+'%';return mark;}));$('effortMarks').hidden=levels.length<2;
 $('effortRange').style.setProperty('--effort-progress',(levels.length>1?index/(levels.length-1)*100:0)+'%');
 $('modelChoices').replaceChildren();for(const item of aiData.models){const button=document.createElement('button');button.type='button';button.textContent=item.name;button.disabled=!aiData.editable;button.setAttribute('aria-pressed',String(item.id===aiData.model));button.addEventListener('click',()=>{const effort=item.efforts.includes(aiData.effort)?aiData.effort:item.defaultEffort||item.efforts[0];saveSettings({model:item.id,effort},false);});$('modelChoices').append(button);}
 for(const button of $('permissionChoices').querySelectorAll('button')){button.disabled=!aiData.editable;button.setAttribute('aria-pressed',String(button.dataset.mode===aiData.mode));}
 $('permissionToggle').dataset.mode=aiData.mode||'';
 $('permissionToggle').title=t(aiData.modes[aiData.mode]||'Accesso al Mac');
 syncSettingsBusy();
}
async function loadAISettings(){
 if(!activeThread)return;
 const tid=activeThread,request=++settingsRequest;aiLoading=true;syncSettingsBusy();
 $('aiStatus').textContent='';$('permissionStatus').textContent='';
 try{
  const data=await api('/api/settings?thread='+encodeURIComponent(tid));
  if(tid!==activeThread||request!==settingsRequest)return;
  aiData=data;paintSettings();$('aiStatus').textContent=uiNotice(data.notice);$('permissionStatus').textContent=uiNotice(data.notice);
 }catch(error){if(tid===activeThread&&request===settingsRequest){$('aiStatus').textContent=error.message;$('permissionStatus').textContent=error.message;if(aiData){aiData.editable=false;paintSettings();}}}
 finally{if(request===settingsRequest){aiLoading=false;syncSettingsBusy();}}
}
async function refreshAISettings(){
 if(document.hidden||!activeThread||$('chat').hidden||aiLoading||settingsRefreshing)return;
 if(!aiData){void loadAISettings();return;}
 if($('effortRange').matches(':active'))return;
 const tid=activeThread,version=settingsRequest;
 settingsRefreshing=true;
 try{
  const data=await api('/api/settings?thread='+encodeURIComponent(tid));
  if(tid!==activeThread||version!==settingsRequest||aiLoading||$('effortRange').matches(':active'))return;
  if(JSON.stringify(data)!==JSON.stringify(aiData)){
   aiData=data;paintSettings();$('aiStatus').textContent=uiNotice(data.notice);$('permissionStatus').textContent=uiNotice(data.notice);
  }
 }catch(_){/* Keep connection failures in the existing connection status. */}
 finally{settingsRefreshing=false;}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshAISettings();});
async function saveSettings(changes,permission){
 if(aiLoading||composerLocked()||!aiData?.editable)return;
 const tid=activeThread,request=++settingsRequest;aiLoading=true;syncSettingsBusy();
 const status=$(permission?'permissionStatus':'aiStatus');status.textContent='';
 try{
  const data=await api('/api/settings',{method:'POST',body:JSON.stringify({thread:tid,...changes})});
  if(tid!==activeThread||request!==settingsRequest)return;
  aiData=data;paintSettings();$('modelChoices').hidden=true;$('effortPanel').hidden=false;$('modelCurrent').setAttribute('aria-expanded','false');status.textContent='';
 }catch(error){if(tid===activeThread&&request===settingsRequest){status.textContent=error.message;paintSettings();}}
 finally{if(request===settingsRequest){aiLoading=false;syncSettingsBusy();}}
}
$('modelCurrent').addEventListener('click',()=>{const open=$('modelChoices').hidden;$('modelChoices').hidden=!open;$('effortPanel').hidden=open;$('modelCurrent').setAttribute('aria-expanded',String(open));});
$('effortRange').addEventListener('input',()=>{const model=aiData?.models.find(m=>m.id===aiData.model);$('effortRange').style.setProperty('--effort-progress',($('effortRange').max>0?Number($('effortRange').value)/Number($('effortRange').max)*100:0)+'%');const level=model?.efforts[Number($('effortRange').value)];$('effortValue').textContent=t(effortLabels[level]||level||'');$('effortRange').setAttribute('aria-valuetext',$('effortValue').textContent);});
$('effortRange').addEventListener('change',()=>{const model=aiData?.models.find(m=>m.id===aiData.model);if(model)saveSettings({effort:model.efforts[Number($('effortRange').value)]},false);});
$('permissionChoices').addEventListener('click',event=>{const button=event.target.closest('button[data-mode]');if(button)saveSettings({mode:button.dataset.mode},true);});
const settingPanels={aiControls:'modelPanel',permissionControls:'permissionPanel'};
function syncSettingPanels(){
 const messages=$('messages');
 const bottom=messages.scrollHeight-messages.clientHeight-messages.scrollTop<30;
 for(const [id,panel] of Object.entries(settingPanels)){
  $(panel).hidden=!$(id).open;
  $(id).querySelector('summary').setAttribute('aria-expanded',String($(id).open));
 }
 $('inlineSettings').hidden=!Object.values(settingPanels).some(panel=>!$(panel).hidden);
 if(bottom)messages.scrollTop=messages.scrollHeight;
}
for(const id of ['aiToggle','permissionToggle'])$(id).addEventListener('click',event=>{if(composerLocked())event.preventDefault();});
for(const id of ['aiControls','permissionControls','chatPicker'])$(id).addEventListener('toggle',()=>{
 if($(id).open){for(const other of ['aiControls','permissionControls','chatPicker'])if(other!==id)$(other).open=false;if(id!=='chatPicker')loadAISettings();}
 syncSettingPanels();
});
document.addEventListener('click',event=>{
 if(event.target.closest('[data-close-panel]')){event.target.closest('details').open=false;return;}
 for(const id of ['aiControls','permissionControls','chatPicker']){
  const panel=settingPanels[id]&&$(settingPanels[id]);
  if($(id).open&&!$(id).contains(event.target)&&!panel?.contains(event.target)&&!(id==='chatPicker'&&chatToggle.contains(event.target)))$(id).open=false;
 }
 syncSettingPanels();
});
document.addEventListener('keydown',event=>{if(event.key==='Escape')for(const id of ['aiControls','permissionControls','chatPicker'])$(id).open=false;});
const approvalBusy=new Set();
let approvalSignature='',approvalRequestSequence=0;
async function loadApprovals(tid){
 const sequence=++approvalRequestSequence;
 try{
  const data=await api('/api/approvals?thread='+encodeURIComponent(tid));if(tid!==activeThread||sequence!==approvalRequestSequence)return;
  const signature=JSON.stringify([tid,data.requests,Array.from(approvalBusy)]);if(signature===approvalSignature)return;approvalSignature=signature;
  const area=$('approvalRequests');area.replaceChildren();area.hidden=!data.requests.length;
  for(const request of data.requests){
   const card=document.createElement('article');card.className='approval-card';
   const body=document.createElement('div');body.className='approval-body';
   const text=document.createElement('p');text.className='approval-summary';text.textContent=request.reason||t(request.summary);body.append(text);
   if(request.details){
    const details=document.createElement('details');details.className='approval-details';
    const label=document.createElement('summary');label.textContent=t('Mostra dettagli');
    const arrow=document.createElementNS('http://www.w3.org/2000/svg','svg');
    for(const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))arrow.setAttribute(key,value);
    const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','m8 10 4 4 4-4');arrow.append(path);label.append(arrow);
    const code=document.createElement('pre');code.textContent=request.details;details.append(label,code);body.append(details);
   }
   card.append(body);
   const actions=document.createElement('div');actions.className='approval-actions';
   for(const accept of [false,true]){
    const button=document.createElement('button');button.type='button';button.textContent=accept?t('Approva'):t('Rifiuta');button.disabled=approvalBusy.has(request.id);
    button.addEventListener('click',async()=>{
     if(approvalBusy.has(request.id))return;
     approvalBusy.add(request.id);for(const action of card.querySelectorAll('button'))action.disabled=true;
     try{await api('/api/approvals/decide',{method:'POST',body:JSON.stringify({thread:tid,id:request.id,accept})});}
     catch(error){if(tid===activeThread)$('sendError').textContent=error.message;}
     finally{approvalBusy.delete(request.id);if(tid===activeThread)await loadApprovals(tid);}
    });actions.append(button);
   }
   card.append(actions);area.append(card);
  }
 }catch(_){}
}


let viewportFrame=0;
function keepNewChatNameVisible(){
 const field=$('newChatName');if(document.activeElement!==field||!chatPicker.open)return;
 const input=field.getBoundingClientRect(),panel=chatPicker.getBoundingClientRect();
 if(input.top<panel.top+4)chatPicker.scrollTop-=panel.top+4-input.top;
 else if(input.bottom>panel.bottom-4)chatPicker.scrollTop+=input.bottom-panel.bottom+4;
}
function updateVisibleHeight(){
 cancelAnimationFrame(viewportFrame);
 viewportFrame=requestAnimationFrame(()=>{
  const viewport=window.visualViewport;
  document.documentElement.classList.toggle('chat-open',document.body.classList.contains('signed-in'));
  if(viewport&&viewport.scale>1.05)return; // Preserve user pinch zoom.
  document.documentElement.style.setProperty('--visible-height',(viewport?.height||innerHeight)+'px');
  const editing=document.activeElement?.matches('textarea,input:not([type=range]):not([type=file])');
  const top=editing?Math.max(0,viewport?.offsetTop||0):0;
  document.documentElement.style.setProperty('--viewport-top',top+'px');
  keepNewChatNameVisible();
 });
}
window.visualViewport?.addEventListener('resize',updateVisibleHeight);
window.visualViewport?.addEventListener('scroll',updateVisibleHeight);
window.addEventListener('resize',updateVisibleHeight);
window.addEventListener('orientationchange',updateVisibleHeight);
document.addEventListener('focusout',updateVisibleHeight);
new MutationObserver(()=>{updateVisibleHeight();syncBrowserTheme();}).observe(document.body,{attributes:true,attributeFilter:['class']});
updateVisibleHeight();
$('text').addEventListener('focus',()=>{closeComposerMenus();chatPicker.open=false;updateVisibleHeight();});
$('newChatName').addEventListener('focus',()=>{chatPicker.classList.add('new-chat-editing');updateVisibleHeight();});
chatPicker.addEventListener('toggle',()=>{if(!chatPicker.open)chatPicker.classList.remove('new-chat-editing');});

function closeNewChatForm(){
 $('newChatForm').hidden=true;$('openNewChat').hidden=false;chatPicker.classList.remove('new-chat-editing');$('newChatName').value='';
}
$('openNewChat').addEventListener('click',()=>{
 if(composerLocked())return;
 $('newChatForm').hidden=false;$('openNewChat').hidden=true;$('chatListStatus').removeAttribute('data-operation');$('chatListStatus').removeAttribute('data-error');$('chatListStatus').textContent='';
 $('newChatName').focus({preventScroll:true});
});
$('cancelNewChat').addEventListener('click',()=>{closeNewChatForm();$('openNewChat').focus({preventScroll:true});});
chatPicker.addEventListener('toggle',()=>{if(!chatPicker.open)closeNewChatForm();});

composerBusy();

// Only interface elements are translated. Messages, drafts, names and files are data.
document.addEventListener('languagechange',()=>{
 applyTheme(document.documentElement.dataset.theme);
 const keyLabel=keyField.type==='password'?t('Mostra chiave'):t('Nascondi chiave');
 keyToggle.setAttribute('aria-label',keyLabel);keyToggle.title=keyLabel;
 for(const id of ['loginError','loginStatus','loginButtonText','voiceStatus','voiceScreenStatus','voiceMeterStatus','voiceFinish','chatListStatus','sendError','aiStatus','permissionStatus']){
  const element=$(id);element.textContent=t(element.textContent);
 }
 if(aiData)paintSettings();else{$('aiLabel').textContent=t('Modello');$('modelCurrentLabel').textContent=t('Modello');}
 if(lastData){const messages=JSON.parse(lastData);lastData='';render({messages});}
});
