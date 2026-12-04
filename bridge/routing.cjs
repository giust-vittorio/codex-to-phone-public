'use strict';
const fs=require('node:fs'),path=require('node:path');
const {privateDirectory}=require('./connection.cjs');
const {readFileSync}=fs;
const quote=value=>"'"+value.replace(/'/g,"'\"'\"'")+"'";
function createLauncher(runtime,interpreter=process.execPath){
 const root=privateDirectory(runtime);fs.accessSync(interpreter,fs.constants.X_OK);
 const file=path.join(root,'codex-shared');
 const body='#!/bin/sh\nexec env ELECTRON_RUN_AS_NODE=1 '+quote(interpreter)+' '+quote(path.join(__dirname,'cli.cjs'))+' '+quote(root)+' "$@"\n';
 try{const info=fs.lstatSync(file);if(info.isFile()&&!info.isSymbolicLink()&&info.uid===process.getuid()&&(info.mode&0o077)===0&&fs.readFileSync(file,'utf8')===body)return file;throw Error('Existing launcher preserved.');}catch(error){if(error.code!=='ENOENT')throw error;}
 fs.writeFileSync(file,body,{mode:0o700,flag:'wx'});return file;
}
async function installRouting(configuration,runtime,launcher,expectedBinary,globalTarget){
 const root=privateDirectory(runtime),backup=path.join(root,'routing-backup.json');
 if(path.dirname(launcher)!==root||fs.lstatSync(launcher).isSymbolicLink()||!fs.statSync(launcher).isFile())throw Error('Private launcher required.');
 const inspected=configuration.inspect('cliExecutable');const before=inspected?.globalValue;
 if(before!==undefined&&before!==expectedBinary)throw Error('Existing CLI preference preserved.');
 fs.writeFileSync(backup,JSON.stringify({hadValue:before!==undefined,...(before!==undefined?{value:before}:{})}),{mode:0o600,flag:'wx'});
 try{await configuration.update('cliExecutable',launcher,globalTarget);}catch(error){if(configuration.inspect('cliExecutable')?.globalValue===before)fs.unlinkSync(backup);throw error;}
}
async function restoreRouting(configuration,runtime,launcher,globalTarget){
 const root=privateDirectory(runtime),file=path.join(root,'routing-backup.json'),info=fs.lstatSync(file);
 if(!info.isFile()||info.isSymbolicLink()||info.uid!==process.getuid()||(info.mode&0o077))throw Error('Private backup required.');
 const backup=JSON.parse(readFileSync(file,'utf8'));
 if(typeof backup.hadValue!=='boolean'||(backup.hadValue&&typeof backup.value!=='string'))throw Error('Invalid backup.');
 if(configuration.inspect('cliExecutable')?.globalValue!==launcher)throw Error('User CLI changes preserved.');
 await configuration.update('cliExecutable',backup.hadValue?backup.value:undefined,globalTarget);fs.unlinkSync(file);
}
module.exports={createLauncher,installRouting,restoreRouting};
