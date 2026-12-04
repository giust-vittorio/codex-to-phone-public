'use strict';
const fs=require('node:fs'),path=require('node:path');
const runFile=require('node:util').promisify(require('node:child_process').execFile);
const {resolveBinary}=require('./service.cjs');
const {captureAttachment}=require('./attachment.cjs');
const {CodexConnection,sessionDirectory}=require('./connection.cjs');
async function discoverServices({extensionRoot,home,workspace},{run=runFile,connect=options=>CodexConnection.connect(options)}={}){
 const binary=resolveBinary(extensionRoot),binaries=new Set([binary]),selectedHome=sessionDirectory(home),cwd=fs.realpathSync(workspace);
 // An extension update may leave its earlier verified binary serving the same local store.
 const installed=fs.realpathSync(extensionRoot),parent=path.dirname(installed);
 if(path.basename(installed).startsWith('openai.chatgpt-')){
  for(const name of fs.readdirSync(parent).filter(n=>n.startsWith('openai.chatgpt-')).slice(0,16)){
   try{const dir=path.join(parent,name),stat=fs.lstatSync(dir);if(!stat.isDirectory()||stat.uid!==process.getuid()||(stat.mode&0o022))continue;
    const manifest=path.join(dir,'package.json'),m=fs.lstatSync(manifest);if(!m.isFile()||m.isSymbolicLink()||m.uid!==process.getuid()||(m.mode&0o022))continue;
    const pkg=JSON.parse(fs.readFileSync(manifest,'utf8'));if(pkg.publisher==='openai'&&pkg.name==='chatgpt')binaries.add(resolveBinary(dir));
   }catch(_){}
  }
 }
 const stores=fs.readdirSync(selectedHome).filter(n=>/^state_\d+\.sqlite$/.test(n)).map(n=>path.join(selectedHome,n));
 if(!stores.length)return [];
 const exec=async(command,args)=>{try{return (await run(command,args,{encoding:'utf8',timeout:3000,maxBuffer:1024*1024})).stdout;}catch(_){return '';}};
 const listing=await exec('/bin/ps',['-U',String(process.getuid()),'-o','pid=,command=']);
 const matches=listing.split('\n').map(line=>line.trim().match(/^(\d+)\s+(.+)$/)).filter(m=>m&&[...binaries].some(b=>m[2].startsWith(b+' '))&&/(?:^|\s)app-server(?:\s|$)/.test(m[2]));
 const found=[],seen=new Set();
 for(const match of matches.slice(0,8)){
  const pid=match[1],processCwd=await exec('/usr/sbin/lsof',['-a','-p',pid,'-d','cwd','-Fn']);
  if(!processCwd.split('\n').includes('n'+cwd))continue;
  const opened=await exec('/usr/sbin/lsof',['-a','-p',pid,'-Fn','--',...stores]);
  if(!opened.split('\n').some(line=>stores.some(store=>line==='n'+store)))continue;
  const listen=match[2].match(/(?:^|\s)--listen(?:=|\s+)unix:\/\/(.*?)(?=\s+-[a-zA-Z-]|$)/);
  let paths=[];
  if(listen?.[1]?.startsWith('/'))paths=[listen[1]];
  else if(listen&&listen[1]==='')paths=(await exec('/usr/sbin/lsof',['-a','-p',pid,'-U','-Fn'])).split('\n').filter(line=>line.startsWith('n/')&&!line.includes('->')).map(line=>line.slice(1));
  for(const file of paths.slice(0,8)){
   let client;
   try{
    let candidate=file;
    if(!fs.existsSync(candidate))candidate=path.join('/private/tmp','codex-daemon-'+process.getuid(),require('node:crypto').createHash('sha256').update(file).digest('hex'));
    const endpoint=fs.realpathSync(candidate);if(seen.has(endpoint))continue;
    const attachment=captureAttachment(path.dirname(endpoint),endpoint);
    client=await connect({...attachment,timeoutMs:1500});
    seen.add(endpoint);found.push({attachment,pid:Number(pid)});
   }catch(_){}finally{client?.close();}
  }
 }
 return found;
}
module.exports={discoverServices};
