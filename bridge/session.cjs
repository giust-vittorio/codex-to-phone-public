'use strict';
const {spawn}=require('node:child_process');
const readline=require('node:readline');
const {resolveBinary}=require('./service.cjs');
const {sessionDirectory}=require('./connection.cjs');
async function probeSession({extensionRoot,codexHome,workspace,timeoutMs=10000}){
 const binary=resolveBinary(extensionRoot),home=sessionDirectory(codexHome),env={...process.env,CODEX_HOME:home};
 for(const key of Object.keys(env))if(/^(OPENAI_|AZURE_OPENAI_)/.test(key))delete env[key];
 const child=spawn(binary,['app-server','--listen','stdio://'],{cwd:workspace,env,stdio:['pipe','pipe','ignore'],shell:false});
 const lines=readline.createInterface({input:child.stdout});let pending=new Map(),sequence=0;
 function request(method,params){return new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('Session check timed out.'));},timeoutMs);pending.set(id,{resolve,reject,timer});child.stdin.write(JSON.stringify({id,method,params})+'\n');});}
 lines.on('line',line=>{try{const value=JSON.parse(line),item=pending.get(value.id);if(item){pending.delete(value.id);clearTimeout(item.timer);value.error?item.reject(Error('Session check rejected.')):item.resolve(value.result);}}catch(_){}});
 child.on('error',()=>{for(const item of pending.values()){clearTimeout(item.timer);item.reject(Error('Session unavailable.'));}pending.clear();});
 child.stdin.on('error',()=>{});child.once('close',()=>{for(const item of pending.values()){clearTimeout(item.timer);item.reject(Error('Session check closed.'));}pending.clear();});
 try{
  await request('initialize',{clientInfo:{name:'codex_to_phone_setup',version:'0.0.1'},capabilities:{experimentalApi:true}});child.stdin.write(JSON.stringify({method:'initialized'})+'\n');
  return {binary};
 }finally{
  for(const item of pending.values()){clearTimeout(item.timer);item.reject(Error('Session check closed.'));}pending.clear();lines.close();child.stdin.end();
  if(child.exitCode===null&&child.signalCode===null)await Promise.race([new Promise(resolve=>child.once('close',resolve)),new Promise(resolve=>{const timer=setTimeout(()=>{child.kill('SIGKILL');resolve();},2000);timer.unref();})]);
 }
}
module.exports={probeSession};
