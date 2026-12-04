'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
class QuickTunnel{
 constructor({binary,runtime,port,onURL,onExit=()=>{}}){this.binary=fs.realpathSync(binary);if(!fs.statSync(this.binary).isFile())throw Error('Tunnel executable required.');fs.accessSync(this.binary,fs.constants.X_OK);this.runtime=runtime;this.port=port;this.onURL=onURL;this.onExit=onExit;this.child=null;}
 start(){if(this.starting)return this.starting;if(this.child&&this.url)return Promise.resolve(this.url);this.starting=this.launch().finally(()=>{this.starting=null;});return this.starting;}
 async launch(){
  if(this.child)throw Error('Tunnel already started.');
  // Isolated tunnel configuration; never inspect or reuse a global cloud account/profile.
  const config=path.join(this.runtime,'quick-tunnel.yml');if(!fs.existsSync(config))fs.writeFileSync(config,'# Empty per-installation quick tunnel configuration\n',{mode:0o600,flag:'wx'});
  const stat=fs.lstatSync(config);if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==process.getuid()||(stat.mode&0o077))throw Error('Private tunnel configuration required.');
  const env={...process.env};for(const key of Object.keys(env))if(/^(CF_|CLOUDFLARED_|TUNNEL_)/.test(key))delete env[key];
  const child=spawn(this.binary,['--no-autoupdate','tunnel','--config',config,'--url','http://127.0.0.1:'+this.port],{shell:false,env,stdio:['ignore','pipe','pipe']});this.child=child;
  this.exited=new Promise(resolve=>{child.once('close',resolve);child.once('error',resolve);});
  child.once('close',()=>{if(this.child===child)this.onExit();});
  try{return await new Promise((resolve,reject)=>{
   let buffer='',done=false;const timer=setTimeout(()=>finish(Error('Tunnel startup timed out.')),30000);
   function finish(error,url){if(done)return;done=true;clearTimeout(timer);error?reject(error):resolve(url);}
   const capture=data=>{if(done||this.child!==child)return;buffer=(buffer+data).slice(-16384);const match=buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/);if(match){try{this.onURL(match[0]);this.url=match[0];finish(null,match[0]);}catch(_){finish(Error('Tunnel address not accepted.'));}}};
   child.stdout.on('data',capture);child.stderr.on('data',capture);child.once('error',()=>finish(Error('Tunnel unavailable.')));child.once('close',()=>finish(Error('Tunnel closed before startup.')));
  });}catch(error){await this.stop();throw error;}
 }
 async stop(){this.url=null;if(!this.child)return;const child=this.child;this.child=null;child.kill('SIGTERM');const timer=setTimeout(()=>child.kill('SIGKILL'),2000);try{await this.exited;}finally{clearTimeout(timer);}}
}
module.exports={QuickTunnel};
