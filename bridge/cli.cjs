'use strict';
const fs=require('node:fs');
const readline=require('node:readline');
const net=require('node:net');
const {spawn}=require('node:child_process');
const WebSocket=require('ws');
const {ensureSupervisor,readProfile}=require('./supervisor.cjs');
const {validateSocket}=require('./connection.cjs');
const {resolveBinary}=require('./service.cjs');
function shouldProxy(args,selectedHome,currentHome){
 if(currentHome&&require('node:path').resolve(currentHome)!==require('node:path').resolve(selectedHome))return false;
 const index=args.indexOf('app-server');
 return index>=0&&!args.slice(index+1).some(arg=>['--help','-h','--print-startup-config','generate-ts','generate-json-schema','proxy','daemon'].includes(arg));
}
async function main(runtime,args){
 const profile=readProfile(runtime),binary=resolveBinary(profile.extensionRoot);
 if(args.includes('app-server')&&process.env.CODEX_HOME&&require('node:path').resolve(process.env.CODEX_HOME)!==require('node:path').resolve(profile.codexHome))throw Error('Different profile selected.');
 if(args.includes('--startup-sign-out')||args.some(arg=>['login','logout'].includes(arg)))throw Error('Authentication changes unavailable.');
 if(!shouldProxy(args,profile.codexHome,process.env.CODEX_HOME)){
  const env={...process.env,CODEX_HOME:profile.codexHome};for(const key of Object.keys(env))if(/^(OPENAI_|AZURE_OPENAI_)/.test(key))delete env[key];
  const child=spawn(binary,args,{stdio:'inherit',shell:false,env});child.on('error',()=>{process.exitCode=1;});child.on('exit',code=>{process.exitCode=code??1;});return;
 }
 await ensureSupervisor(runtime);
 const endpoint=validateSocket(require('node:path').join(runtime,'codex.sock'),runtime);
 const ws=new WebSocket('ws://localhost/',{createConnection:()=>net.createConnection({path:endpoint}),perMessageDeflate:false,maxPayload:16*1024*1024,handshakeTimeout:10000});
 const input=readline.createInterface({input:process.stdin,crlfDelay:Infinity});let queued=[],closed=false,initializationId;
 function close(failed=false){if(closed)return;closed=true;ws.terminate();input.close();process.stdin.destroy();if(failed)process.exitCode=1;}
 input.on('line',line=>{
  try{
   const value=JSON.parse(line);if(value.method==='initialize')initializationId=value.id;
   if(value.method?.startsWith('account/')&&value.method!=='account/read'){
    process.stdout.write(JSON.stringify({id:value.id,error:{code:-32601,message:'Authentication change unavailable.'}})+'\n');return;
   }
  }catch(_){close(true);return;}
  if(ws.readyState===WebSocket.OPEN)ws.send(line);else if(ws.readyState===WebSocket.CONNECTING){queued.push(line);if(queued.length>128)close(true);}
 });
 ws.on('open',()=>{for(const line of queued)ws.send(line);queued=[];});
 ws.on('message',data=>{try{const value=JSON.parse(data.toString());if(profile.macGeneration&&value.id===initializationId&&Object.hasOwn(value,'result')){initializationId=undefined;const file=require('node:path').join(runtime,'mac-joined.json'),temp=file+'.'+require('node:crypto').randomUUID()+'.tmp';fs.writeFileSync(temp,JSON.stringify({generation:profile.macGeneration,joinedAt:Date.now()}),{mode:0o600,flag:'wx'});fs.renameSync(temp,file);}}catch(_){}if(!process.stdout.write(data.toString()+'\n'))ws.pause();});process.stdout.on('drain',()=>ws.resume());
 ws.on('error',()=>close(true));ws.on('close',()=>close());input.on('close',()=>close());process.stdout.on('error',()=>close());process.once('SIGTERM',()=>close());
}
module.exports={shouldProxy,main};
if(require.main===module)main(process.argv[2],process.argv.slice(3)).catch(()=>{process.stderr.write('Local shared service unavailable; no login performed.\n');process.exitCode=1;});
