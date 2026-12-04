'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
function stamp(pid){
 if(!Number.isSafeInteger(pid)||pid<=1)throw Error('Invalid process identity.');
 try{return execFileSync('/bin/ps',['-p',String(pid),'-o','uid=,lstart='],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}
 catch(error){if(error.status===1)return null;throw Error('Process identity unavailable.');}
}
function owner(pid=process.pid){return {pid,stamp:stamp(pid)};}
function exists(file){try{return fs.lstatSync(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}}
function fileIdentity(file){const info=fs.lstatSync(file);return {dev:info.dev,ino:info.ino,birthtimeMs:info.birthtimeMs};}
function same(file,identity){const info=exists(file);return !!info&&!!identity&&info.dev===identity.dev&&info.ino===identity.ino&&info.birthtimeMs===identity.birthtimeMs;}
function readLock(file,kind){
 const info=exists(file);if(!info)return null;
 if(!info.isFile()||info.isSymbolicLink()||info.uid!==process.getuid()||(info.mode&0o077)||info.size>8192)throw Error('Unverified service lock.');
 const value=JSON.parse(fs.readFileSync(file,'utf8'));if(value.kind!==kind||!Number.isSafeInteger(value.owner?.pid)||value.owner.pid<=1||typeof value.owner.stamp!=='string'||Number(value.owner.stamp.split(/\s+/)[0])!==process.getuid())throw Error('Unverified lock provenance.');return {value,identity:fileIdentity(file)};
}
function alive(value){if(!value?.stamp)return false;return stamp(value.pid)===value.stamp;}
function recover(runtime,kind){
 const host=kind==='host',lock=path.join(runtime,host?'host.lock':'service.lock'),found=readLock(lock,'codex-to-phone-'+kind+'-v1');if(!found||alive(found.value.owner))return;
 if(!host&&alive(found.value.child))return; // An orphan engine may still be safely reused; never kill it by PID.
 if(host&&found.value.controlNative){
  const native=found.value.controlNative;
  const expected=path.join('/private/tmp','codex-daemon-'+process.getuid(),require('node:crypto').createHash('sha256').update(path.join(runtime,'host.sock')).digest('hex'));
  if(native.path!==expected)throw Error('Invalid control socket provenance.');
  const info=exists(native.path);
  if(info&&(!info.isSocket()||info.uid!==process.getuid()||!same(native.path,native.identity)))throw Error('Changed control socket preserved.');
  if(info)fs.unlinkSync(native.path);
 }
 const files=host?[['host.sock',found.value.control],['host-state.json',found.value.state]]:[['codex.sock',found.value.endpoint]];
 for(const [name,identity] of files){const file=path.join(runtime,name),info=exists(file);if(info&&!same(file,identity))throw Error('Changed service files preserved.');if(info&&(info.uid!==process.getuid()||!(info.isSocket()||info.isSymbolicLink()||name==='host-state.json'&&info.isFile())))throw Error('Unknown service file preserved.');}
 for(const [name,identity] of files){const file=path.join(runtime,name);if(same(file,identity))fs.unlinkSync(file);}
 if(same(lock,found.identity))fs.unlinkSync(lock);
}
module.exports={stamp,owner,fileIdentity,recover};
