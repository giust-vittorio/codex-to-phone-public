'use strict';
const assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createWebServer}=require('../web/server.cjs');
const {saveSelection}=require('../bridge/local-selection.cjs');
const ROOT=path.resolve(__dirname,'..');
class FakeRPC extends EventEmitter{
 constructor(root){super();this.root=root;this.identity={userId:'synthetic-user',accountId:'synthetic-account'};this.threads=new Map();this.settings=new Map();this.calls=[];}
 add({other=false,workspace=this.root}={}){const id=crypto.randomUUID(),file=path.join(this.root,'home/sessions',id+'.jsonl');const meta={id,cwd:workspace,account_scoped:true,creator_user_id:other?'other-user':this.identity.userId,creator_account_id:this.identity.accountId};fs.writeFileSync(file,JSON.stringify({type:'session_meta',payload:meta})+'\n');const thread={id,path:file,cwd:workspace,name:'Synthetic chat',createdAt:Math.floor(Date.now()/1000),updatedAt:Date.now()/1000,turns:[]};this.threads.set(id,thread);this.settings.set(id,{model:'model-one',effort:'medium',approvalPolicy:'on-request',approvalsReviewer:'user',sandboxPolicy:{type:'workspaceWrite',networkAccess:false,excludeTmpdirEnvVar:false,excludeSlashTmp:false}});return id;}
 async call(method,p={}){this.calls.push({method,p});
  if(method.startsWith('account/'))throw Error('Account access forbidden in local bridge.');
  if(method==='thread/loaded/list')return {data:[...this.threads.values()].filter(t=>t.status?.type==='active').map(t=>t.id),nextCursor:null};
  if(method==='thread/read')return {thread:this.threads.get(p.threadId)};
  if(method==='thread/start'){const id=this.add({workspace:p.cwd});return {thread:this.threads.get(id)};}
  if(method==='thread/name/set'){this.threads.get(p.threadId).name=p.name;return {};}
  if(method==='thread/archive'){this.threads.get(p.threadId).archived=true;return {};}
  if(method==='thread/resume'){const s=this.settings.get(p.threadId);assert.equal(p.path,this.threads.get(p.threadId).path);return {thread:this.threads.get(p.threadId),model:s.model,reasoningEffort:s.effort,approvalPolicy:s.approvalPolicy,approvalsReviewer:s.approvalsReviewer,sandbox:s.sandboxPolicy};}
  if(method==='model/list')return {data:['model-one','model-two'].map(id=>({id,model:id,displayName:id,supportedReasoningEfforts:[{reasoningEffort:'medium'},{reasoningEffort:'high'}]}))};
  if(method==='thread/settings/update'){const s={...this.settings.get(p.threadId),...p};this.settings.set(p.threadId,s);this.emit('notification',{method:'thread/settings/updated',params:{threadId:p.threadId,threadSettings:s}});return {};}
  if(method==='turn/start'){const turn={id:crypto.randomUUID(),status:'completed',startedAt:Date.now()/1000,items:[{type:'userMessage',clientId:p.clientUserMessageId,content:p.input.filter(i=>i.type==='text')},{type:'agentMessage',phase:'final_answer',text:'Synthetic response'}]};this.threads.get(p.threadId).turns.push(turn);return {turn};}
  throw Error('Unsupported fixture method.');
 }
}
async function fixture(t){
 fs.mkdirSync(path.join(ROOT,'runtime'),{recursive:true,mode:0o700});const root=fs.mkdtempSync(path.join(ROOT,'runtime','web-'));fs.chmodSync(root,0o700);fs.mkdirSync(path.join(root,'home'),{mode:0o700});fs.mkdirSync(path.join(root,'home/sessions'));
 const key=crypto.randomBytes(32).toString('base64url');fs.writeFileSync(path.join(root,'config.json'),JSON.stringify({schema_version:1,display_name:'Synthetic bridge',public_url:'https://bridge.example.invalid',workspace:root,access_key:key}),{mode:0o600});
 const rpc=new FakeRPC(root),id=rpc.add(),foreign=rpc.add({other:true}),outside=rpc.add({workspace:path.dirname(root)});
 const unselected=rpc.add();
 saveSelection(root,path.join(root,'home'),root,rpc.identity,[rpc.threads.get(id).path]);
 const identity=require('../bridge/local-scope.cjs').createScope(root,path.join(root,'home'),root);
 const server=await createWebServer({runtime:root,rpc,codexHome:path.join(root,'home'),identity}),base='http://127.0.0.1:'+server.port;
 t.after(async()=>{await server.close();fs.rmSync(root,{recursive:true,force:true});});
 const request=async(route,data,extra={})=>{const response=await fetch(base+route,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+key,...(data!==undefined?{'Content-Type':'application/json'}:{}),...extra},body:data!==undefined?JSON.stringify(data):undefined});return {status:response.status,data:await response.json()};};
 return {root,key,rpc,id,foreign,outside,unselected,server,base,request};
}

module.exports={fixture,FakeRPC};
