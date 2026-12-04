import {existsSync} from 'node:fs';
import {mkdir,lstat,open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
import {emitKeypressEvents} from 'node:readline';
export function validateMonzoConfig(value){
 const opaque=v=>typeof v==='string'&&/^[\x21-\x7e]{1,4096}$/.test(v);
 if(!value||Object.keys(value).sort().join(',')!=='clientId,clientSecret,confidential,ownerId,redirectUri'||!opaque(value.clientId)||!opaque(value.clientSecret)||value.confidential!==true||!/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value.ownerId))throw Error('Invalid private Monzo configuration');
 let url;try{url=new URL(value.redirectUri);}catch{throw Error('Invalid Monzo callback');}
 if(url.username||url.password||url.search||url.hash||url.pathname!=='/api/monzo/callback'||(url.protocol!=='https:'&&!(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname))))throw Error('Invalid Monzo callback');
 return {clientId:value.clientId,clientSecret:value.clientSecret,ownerId:value.ownerId,redirectUri:value.redirectUri,confidential:true};
}
export async function writePrivateMonzo(root,input){
 const config=validateMonzoConfig(input),folder=join(root,'.local');await mkdir(folder,{mode:0o700,recursive:true});const stat=await lstat(folder);
 if(!stat.isDirectory()||stat.isSymbolicLink()||stat.uid!==process.getuid()||(stat.mode&0o077))throw Error('Private .local folder must be owned by you with mode 0700');
 const file=await open(join(folder,'monzo-client.json'),constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
 try{await file.writeFile(JSON.stringify(config)+'\n');await file.sync();}finally{await file.close();}
}
// Optional private per-host overrides (e.g. the hosted demo's origin) live in .local/compose.host.yml.
export const monzoComposeFiles=({ai,monzo,push,endute=false})=>['compose.yml',...(ai?['compose.ai.yml']:[]),...(monzo?['compose.monzo.yml']:[]),...(push?['compose.push.yml']:[]),...(endute?['compose.endute.yml']:[]),...(existsSync('.local/compose.host.yml')?['.local/compose.host.yml']:[])];
export async function hiddenInput(prompt,{input=process.stdin,output=process.stdout}={}){
 if(!input.isTTY||!output.isTTY)throw Error('Run private setup in a local terminal');
 emitKeypressEvents(input);input.setRawMode(true);input.resume();
 return new Promise((resolve,reject)=>{let value='',finished=false;const finish=error=>{if(finished)return;finished=true;input.off('keypress',key);input.setRawMode(false);input.pause();output.write('\n');if(error){value='';reject(error);}else{resolve(value);value='';}};
 const key=(text,key)=>{if(key?.ctrl&&key.name==='c')return finish(Error('Private setup cancelled'));if(key?.name==='return'||key?.name==='enter')return finish();if(key?.name==='backspace'){value=value.slice(0,-1);return;}if(text&&!key?.ctrl&&!key?.meta){value+=text;if(value.length>4096||/[\r\n\0]/.test(value))finish(Error('Invalid private input'));}};
 input.on('keypress',key);output.write(prompt+' (hidden): ');
 });
}
