'use strict';
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const {fixture}=require('./web-fixture.cjs');
(async()=>{
 const engine=process.env.PHONE_BRIDGE_ENGINE==='webkit'?webkit:chromium;
 const browser=await engine.launch(engine===webkit?{headless:true}:{headless:true,executablePath:process.env.PHONE_BRIDGE_BROWSER||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  for(const theme of ['light','dark'])for(const width of [320,390]){
   const cleanup=[],f=await fixture({after:fn=>cleanup.push(fn)}),context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true});
   try{
    const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(theme=>{localStorage.setItem('codexTheme',theme);localStorage.setItem('codexLanguage','it');window.SpeechRecognition=class{constructor(){window.syntheticSpeech=this;}start(){this.onstart?.();}stop(){this.onend?.();}abort(){}};navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Synthetic permission denial','NotAllowedError');};},theme);
    await page.goto(f.base+'/#key='+f.key);await page.locator('#chat').waitFor({state:'visible'});
    await page.waitForFunction(()=>!pendingHistory);
    await page.locator('#text').fill('Bozza di prova');
    await page.locator('#fileInput').setInputFiles({name:'synthetic.txt',mimeType:'text/plain',buffer:Buffer.from('Synthetic test material')});
    await page.waitForFunction(()=>!uploading&&attachments.length===1);assert.equal(await page.locator('.attachment-chip').count(),1);
    await page.locator('.attachment-chip button').click();await page.waitForFunction(()=>!attachmentBusy&&attachments.length===0);
    assert.equal(await page.locator('#text').inputValue(),'Bozza di prova');
    await page.locator('#send').click();await page.getByText('Synthetic response',{exact:true}).waitFor();
    assert.equal(f.rpc.calls.filter(c=>c.method==='turn/start').length,1);
    await page.locator('#aiToggle').click();await page.waitForFunction(()=>aiData&&!aiLoading);
    await page.locator('#modelCurrent').click();await page.locator('#modelChoices button').filter({hasText:'model-two'}).click();await page.waitForFunction(()=>!aiLoading&&aiData.model==='model-two');
    await page.locator('#permissionToggle').click();await page.locator('#permissionChoices button[data-mode="full"]').click();await page.waitForFunction(()=>!aiLoading&&aiData.mode==='full');
    await page.locator('#permissionToggle').click();
    await page.locator('#chatToggle').click();await page.locator('#openNewChat').click();await page.locator('#newChatSubmit').click();await page.waitForFunction(id=>activeThread!==id&&!chatChanging,f.id);
    assert.equal(await page.locator('#chatChoices button[aria-current]').textContent(),'Nuova chat');
    await page.locator('#chatToggle').click();await page.locator('#archiveChat').click();await page.waitForFunction(id=>activeThread===id&&!chatChanging,f.id);
    await page.locator('#chatToggle').click();await page.locator('#archiveChat').click();await page.waitForFunction(()=>activeThread===''&&!chatChanging);
    assert(await page.locator('#chat').isVisible());await page.locator('#chatToggle').click();await page.locator('#openNewChat').click();await page.locator('#newChatSubmit').click();await page.waitForFunction(()=>activeThread!==''&&!chatChanging);
    await page.locator('#voiceToggle').click();await page.locator('#voiceScreen').waitFor({state:'visible'});
    await page.evaluate(()=>window.syntheticSpeech.onresult({resultIndex:0,results:[Object.assign([{transcript:'Trascrizione sintetica'}],{isFinal:true})]}));
    await page.locator('#voiceFinish').click();await page.locator('#voiceScreen').waitFor({state:'hidden'});assert((await page.locator('#text').inputValue()).includes('Trascrizione sintetica'));assert.equal(f.rpc.calls.filter(c=>c.method==='turn/start').length,1);
    const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,chat:document.querySelector('#chat').getBoundingClientRect().width}));assert(!layout.overflow);
    if(theme==='light'&&width===390){
     const second=await context.newPage();
     await second.goto(f.base);
     await second.locator('#chat').waitFor({state:'visible'});
     assert.equal(await second.evaluate(()=>sessionStorage.getItem('privateChatToken')||''),'');
     await second.locator('#logout').click();
     await second.locator('#login').waitFor({state:'visible'});
     await second.reload();
     assert(await second.locator('#login').isVisible());
     await second.close();
    }
    assert.deepEqual(errors,[]);console.log(engine.name()+' '+theme+' '+width+': browser → HTTP reale → servizio Codex simulato; bozza, upload/rimozione, invio singolo, modello, permessi, creazione e archivio fino a elenco vuoto e voce simulata senza invio automatico OK.');
   }finally{await context.close();for(const fn of cleanup.reverse())await fn();}
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
