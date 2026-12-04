'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');const exec=promisify(execFile);
const {privateDirectory}=require('./connection.cjs');
// Official Cloudflare release assets and SHA-256 digests from its public release API.
const RELEASE='2026.11.2';
const DIGESTS={x64:'6153d9ec629174882a3adbff2f7dc5a24b4f3bdd7ccc38eaa84fba26eb890311',arm64:'f6d58eeec91ad1ec5fd1f7e4a587303772929b2625be5d24068033851c36ff55'};
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
async function download(url){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),60000);
 try{
  let response;
  for(let i=0;i<5;i++){
   const parsed=new URL(url);if(parsed.protocol!=='https:'||!['github.com','release-assets.githubusercontent.com'].includes(parsed.hostname)||parsed.username||parsed.password)throw Error('Unapproved download origin.');
   response=await fetch(url,{redirect:'manual',signal:controller.signal,headers:{'User-Agent':'Codex-to-Phone-Installer'}});
   if([301,302,303,307,308].includes(response.status)){url=new URL(response.headers.get('location'),url).href;await response.body?.cancel();continue;}break;
  }
  if(!response?.ok||Number(response.headers.get('content-length')||0)>32*1024*1024)throw Error('Download unavailable.');
  const chunks=[];let length=0;for await(const chunk of response.body){length+=chunk.length;if(length>32*1024*1024)throw Error('Download too large.');chunks.push(chunk);}return Buffer.concat(chunks);
 }finally{clearTimeout(timer);}
}
async function installCloudflared(runtime,{fetchArchive=download,platform=process.platform,arch=process.arch}={}){
 if(platform!=='darwin'||!DIGESTS[arch])throw Error('Unsupported Cloudflare platform.');
 const root=privateDirectory(runtime),directory=path.join(root,'tools');if(!fs.existsSync(directory))fs.mkdirSync(directory,{mode:0o700});privateDirectory(directory);
 const target=path.join(directory,'cloudflared-'+RELEASE),receipt=target+'.json';
 if(fs.existsSync(target)){
  const stat=fs.lstatSync(target),info=fs.lstatSync(receipt);if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==process.getuid()||(stat.mode&0o077)||!info.isFile()||info.isSymbolicLink()||(info.mode&0o077))throw Error('Existing dependency is not private.');
  const saved=JSON.parse(fs.readFileSync(receipt));if(saved.archive!==DIGESTS[arch]||saved.binary!==hash(fs.readFileSync(target)))throw Error('Dependency changed; not executed.');return target;
 }
 const temporary=fs.mkdtempSync(path.join(directory,'install-'));
 try{
  const architecture=arch==='arm64'?'arm64':'amd64',url='https://github.com/cloudflare/cloudflared/releases/download/'+RELEASE+'/cloudflared-darwin-'+architecture+'.tgz';
  const bytes=await fetchArchive(url);if(hash(bytes)!==DIGESTS[arch])throw Error('Cloudflare checksum mismatch.');
  const archive=path.join(temporary,'download.tgz');fs.writeFileSync(archive,bytes,{mode:0o600,flag:'wx'});
  const listing=await exec('/usr/bin/tar',['-tzf',archive],{maxBuffer:4096,timeout:10000});
  const names=listing.stdout.trim().split('\n');if(names.length!==1||names[0].replace(/^\.\//,'')!=='cloudflared')throw Error('Unexpected dependency archive.');
  await exec('/usr/bin/tar',['-xzf',archive,'-C',temporary,'--no-same-owner'],{timeout:10000});
  const binary=path.join(temporary,'cloudflared'),stat=fs.lstatSync(binary);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.uid!==process.getuid())throw Error('Invalid dependency file.');
  const digest=hash(fs.readFileSync(binary));fs.chmodSync(binary,0o700);fs.copyFileSync(binary,target,fs.constants.COPYFILE_EXCL);fs.chmodSync(target,0o700);
  fs.writeFileSync(receipt,JSON.stringify({archive:DIGESTS[arch],binary:digest}),{mode:0o600,flag:'wx'});return target;
 }finally{fs.rmSync(temporary,{recursive:true,force:true});}
}
module.exports={installCloudflared,RELEASE};
