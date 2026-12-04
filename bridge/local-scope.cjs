'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {privateDirectory,sessionDirectory}=require('./connection.cjs');
function location(file){const resolved=fs.realpathSync(file),s=fs.statSync(resolved);if(!s.isDirectory()||s.uid!==process.getuid())throw Error('Local directory not owned by this user.');return {path:resolved,dev:s.dev,ino:s.ino,birth:s.birthtimeMs};}
function createScope(runtime,home,workspace){
 const root=privateDirectory(runtime),file=path.join(root,'installation.json');
 if(fs.existsSync(file)){const value=readScope(root);verifyScope(root,home,workspace,value);return value;}
 const value={installationId:crypto.randomUUID(),runtime:location(root),home:location(sessionDirectory(home)),workspace:location(workspace)};
 fs.writeFileSync(file,JSON.stringify(value),{mode:0o600,flag:'wx'});return value;
}
function readScope(runtime){const file=path.join(privateDirectory(runtime),'installation.json');const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);try{const s=fs.fstatSync(fd);if(!s.isFile()||s.nlink!==1||s.uid!==process.getuid()||(s.mode&0o077)||s.size>16384)throw Error('Invalid local installation.');return JSON.parse(fs.readFileSync(fd,'utf8'));}finally{fs.closeSync(fd);}}
function verifyScope(runtime,home,workspace,expected){
 const stored=readScope(runtime);
 if(!/^[0-9a-f-]{36}$/.test(stored.installationId||'')||stored.installationId!==expected?.installationId)throw Error('Local installation changed; configure again on the computer.');
 for(const [key,file] of Object.entries({runtime,home,workspace})){if(JSON.stringify(stored[key])!==JSON.stringify(location(file)))throw Error('Local installation directory changed.');}
 return stored;
}
module.exports={createScope,verifyScope};
