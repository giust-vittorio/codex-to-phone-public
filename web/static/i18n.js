'use strict';
(() => {
 const catalog=window.CHAT_TRANSLATIONS;
 const languages=[
  {id:'en',name:'English',locale:'en-US'},
  {id:'it',name:'Italiano',locale:'it-IT'},
  {id:'es',name:'Español',locale:'es-ES'},
  {id:'fr',name:'Français',locale:'fr-FR'},
  {id:'de',name:'Deutsch',locale:'de-DE'},
  {id:'pt',name:'Português',locale:'pt-PT'},
  {id:'ru',name:'Русский',locale:'ru-RU'},
  {id:'zh-CN',name:'简体中文',locale:'zh-CN'},
  {id:'ja',name:'日本語',locale:'ja-JP'},
  {id:'ko',name:'한국어',locale:'ko-KR'}
 ];
 const storageKey='codexLanguage';
 const valid=id=>languages.some(language=>language.id===id);
 let language='en';
 try{const saved=localStorage.getItem(storageKey);if(valid(saved))language=saved;}catch(_){}
 const reverse=new Map();
 for(const translations of Object.values(catalog))for(const [key,value] of Object.entries(translations))reverse.set(value,key);
 function translate(text,parameters={}){
  if(typeof text!=='string'||!text)return text||'';
  const key=Object.prototype.hasOwnProperty.call(catalog.en,text)?text:reverse.get(text);
  const result=key?catalog[language][key]:text;
  return result.replace(/\{(\w+)\}/g,(match,key)=>Object.prototype.hasOwnProperty.call(parameters,key)?String(parameters[key]):match);
 }
 function error(text){
  if(typeof text!=='string'||!text)return translate('Operazione non completata. Riprova.');
  if(Object.prototype.hasOwnProperty.call(catalog.en,text)||reverse.has(text))return translate(text);
  return language==='it'?text:translate('Operazione non completata. Riprova.');
 }
 function applyStatic(){
  document.documentElement.lang=language;
  for(const element of document.querySelectorAll('[data-i18n]'))element.textContent=translate(element.dataset.i18n);
  for(const element of document.querySelectorAll('[data-i18n-attrs]')){
   for(const [attribute,key] of Object.entries(JSON.parse(element.dataset.i18nAttrs)))element.setAttribute(attribute,translate(key));
  }
  for(const button of document.querySelectorAll('#languageMenu button'))button.setAttribute('aria-pressed',String(button.dataset.language===language));
 }
 const toggle=document.getElementById('languageToggle'),menu=document.getElementById('languageMenu');
 function close(focus=false){menu.hidden=true;toggle.setAttribute('aria-expanded','false');if(focus)toggle.focus({preventScroll:true});}
 function select(id,persist=true){
  if(!valid(id))return;
  language=id;
  if(persist)try{localStorage.setItem(storageKey,id);}catch(_){}
  applyStatic();
  document.dispatchEvent(new CustomEvent('languagechange',{detail:{language:id}}));
 }
 for(const entry of languages){
  const button=document.createElement('button');button.type='button';button.dataset.language=entry.id;button.lang=entry.id;button.textContent=entry.name;
  button.addEventListener('click',()=>{select(entry.id);close(true);});menu.append(button);
 }
 toggle.addEventListener('click',()=>{
  const open=menu.hidden;menu.hidden=!open;toggle.setAttribute('aria-expanded',String(open));
  if(open)menu.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
 });
 document.addEventListener('click',event=>{if(!event.target.closest('#languageControl'))close();});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!menu.hidden){event.preventDefault();close(true);}});
 window.addEventListener('storage',event=>{if(event.key===storageKey||event.key===null)select(valid(event.newValue)?event.newValue:'en',false);});
 window.I18n={t:translate,error,applyStatic,languages,get language(){return language;},get locale(){return languages.find(entry=>entry.id===language).locale;}};
 applyStatic();
})();
