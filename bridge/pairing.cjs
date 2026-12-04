'use strict';
const crypto=require('node:crypto');
function proof(key,nonce){return crypto.createHmac('sha256',key).update('codex-to-phone-pairing:'+nonce).digest('hex');}
async function verifyRemote(config,{fetcher=fetch}={}){
 const nonce=crypto.randomBytes(24).toString('base64url'),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
 try{
  const response=await fetcher(config.public_url+'/pairing-check?nonce='+nonce,{redirect:'error',signal:controller.signal,cache:'no-store'});
  if(!response.ok)throw Error();const result=await response.json(),expected=Buffer.from(proof(config.access_key,nonce));
  if(result.nonce!==nonce||typeof result.proof!=='string'||result.proof.length!==64||!crypto.timingSafeEqual(expected,Buffer.from(result.proof)))throw Error();
  return true;
 }catch(_){throw Error('Public address does not yet prove this installation.');}finally{clearTimeout(timer);}
}
module.exports={proof,verifyRemote};
