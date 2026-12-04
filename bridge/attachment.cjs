'use strict';
const fs=require('node:fs');
const {validateSocket,privateDirectory}=require('./connection.cjs');
function captureAttachment(runtime,endpoint){
 privateDirectory(runtime);const resolved=validateSocket(endpoint,runtime),s=fs.statSync(resolved);
 return {runtime,endpoint,resolved,dev:s.dev,ino:s.ino,birth:s.birthtimeMs};
}
function verifyAttachment(value){
 if(!value||typeof value.runtime!=='string'||typeof value.endpoint!=='string')throw Error('Explicit local service required.');
 const current=captureAttachment(value.runtime,value.endpoint);
 if(JSON.stringify(current)!==JSON.stringify(value))throw Error('Selected local service changed; select it again on the computer.');
 return {runtime:value.runtime,endpoint:value.endpoint};
}
module.exports={captureAttachment,verifyAttachment};
