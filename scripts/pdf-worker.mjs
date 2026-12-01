// Isolated local PDF worker; no document contents or child diagnostics are logged.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, chmod, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
const MAX_BYTES=5*1024*1024, MAX_TEXT=2*1024*1024;
let active = 0;
function parseMultipart(body,type){
 const match=/^multipart\/form-data;\s*boundary=(?:"([A-Za-z0-9'()+_,./:=? -]{1,70})"|([A-Za-z0-9'()+_,./:=?-]{1,70}))$/i.exec(type);
 if(!match) throw new HttpError(400,'Invalid multipart boundary');
 const boundary=Buffer.from('--'+(match[1]||match[2])), fields={};
 let pos=0;
 while(true){
  if(!body.subarray(pos,pos+boundary.length).equals(boundary))throw new HttpError(400,'Invalid multipart body');
  pos+=boundary.length;
  if(body.subarray(pos,pos+2).toString()==='--'){
   pos+=2;if(body.subarray(pos).toString()!=='\r\n' && pos!==body.length)throw new HttpError(400,'Invalid multipart ending');break;
  }
  if(body.subarray(pos,pos+2).toString()!=='\r\n')throw new HttpError(400,'Invalid multipart body');pos+=2;
  const end=body.indexOf('\r\n\r\n',pos);
  if(end<0||end-pos>2048)throw new HttpError(400,'Invalid multipart headers');
  const headers=body.subarray(pos,end).toString('utf8').split('\r\n');
  const disposition=headers.find(h=>/^content-disposition:/i.test(h));
  const name=/^content-disposition:\s*form-data;\s*name="(file|password|forceOcr)"(?:;\s*filename="[^"\r\n]*")?$/i.exec(disposition||'')?.[1];
  if(!name||Object.hasOwn(fields,name))throw new HttpError(400,'Unknown or duplicate multipart field');
  if(headers.some(h=>h!==disposition&&!/^content-type:\s*[^\r\n]+$/i.test(h)))throw new HttpError(400,'Invalid multipart headers');
  pos=end+4;const next=body.indexOf(Buffer.concat([Buffer.from('\r\n'),boundary]),pos);
  if(next<0)throw new HttpError(400,'Invalid multipart body');
  fields[name]=body.subarray(pos,next);pos=next+2;
 }
 if(!fields.file)throw new HttpError(400,'PDF file field required');
 const password=fields.password||Buffer.alloc(0);
 if(password.length>256||/[\r\n\0]/.test(password.toString('utf8'))||!Buffer.from(password.toString('utf8')).equals(password))throw new HttpError(400,'Invalid PDF password');
 const force=fields.forceOcr?.toString('utf8');
 if(force!==undefined&&force!=='true'&&force!=='false')throw new HttpError(400,'Invalid forceOcr field');
 return {bytes:fields.file,password,forceOcr:force==='true'};
}
function run(binary,args,{input,deadline,accept=[0],passwordFailure=false}={}){
 return new Promise((resolve,reject)=>{
  const child=spawn('prlimit',['--as=402653184','--cpu=10','--fsize=16777216','--',binary,...args],{shell:false,env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8',HOME:'/tmp',OMP_THREAD_LIMIT:'1'},stdio:['pipe','pipe','pipe']});
  const chunks=[];let size=0,stderr=0,failure;
  const stop=e=>{failure??=e;child.kill('SIGKILL');};
  const timer=setTimeout(()=>stop(new HttpError(504,'PDF extraction timed out')),Math.max(1,Math.min(12000,(deadline||Date.now()+12000)-Date.now())));
  child.stdin.on('error',()=>{});child.stdin.end(input);
  child.stdout.on('data',chunk=>{size+=chunk.length;if(size>MAX_TEXT)stop(new HttpError(422,'PDF extraction output exceeds limit'));else chunks.push(chunk);});
  // Retain no diagnostics: tools may mention private document contents.
  child.stderr.on('data',chunk=>{stderr+=chunk.length;if(stderr>65536)stop(new HttpError(422,'PDF extraction failed'));});
  child.on('error',()=>{clearTimeout(timer);reject(new HttpError(422,'PDF extraction unavailable'));});
  child.on('close',code=>{clearTimeout(timer);if(failure)reject(failure);else if(!accept.includes(code))reject(new HttpError(422,passwordFailure?'PDF needs its password, or the supplied password is incorrect.':'PDF extraction failed; document may be malformed'));else resolve({text:Buffer.concat(chunks).toString('utf8'),code});});
 });
}
async function inspectPdfBytes(bytes,password=Buffer.alloc(0),forceOcr=false){
 if(bytes.length>MAX_BYTES)throw new HttpError(413,'PDF must be at most 5 MiB');
 if(!/^%PDF-(?:1\.[0-7]|2\.0)(?:\s|$)/.test(bytes.subarray(0,9).toString('ascii')))throw new HttpError(422,'A valid PDF is required');
 if(active>=1)throw new HttpError(429,'PDF extraction busy; try again shortly');active++;
 let directory;const deadline=Date.now()+60000;
 try{
  directory=await mkdtemp(join(tmpdir(),'workspace-pdf-'));await chmod(directory,0o700);
  const original=join(directory,'original.pdf'),file=join(directory,'unlocked.pdf');await writeFile(original,bytes,{mode:0o600});
  // --requires-password distinguishes malformed documents from password failures.
  const status=await run('qpdf',['--password-file=-','--requires-password',original],{input:Buffer.concat([password,Buffer.from('\n')]),deadline,accept:[0,2,3]});
  if(status.code===0)throw new HttpError(422,'PDF needs its password, or the supplied password is incorrect.');
  await run('qpdf',['--password-file=-','--decrypt',original,file],{input:Buffer.concat([password,Buffer.from('\n')]),deadline,accept:[0,3]});
  await chmod(file,0o600);
  if((await stat(file)).size>16*1024*1024)throw new HttpError(422,'Unlocked PDF exceeds limit');
  const info=(await run('pdfinfo',[file],{deadline})).text;
  const count=Number(info.match(/^Pages:\s+(\d+)/m)?.[1]);
  if(!Number.isInteger(count)||count<1||count>50)throw new HttpError(422,'PDF must contain at most 50 pages');
  const extracted=(await run('pdftotext',['-layout','-enc','UTF-8',file,'-'],{deadline})).text;
  const pages=extracted.split('\f');if(pages.length>count&&!pages.at(-1).trim())pages.pop();
  if(pages.length>count)throw new HttpError(422,'PDF page extraction failed');while(pages.length<count)pages.push('');
  const ocrPages=pages.flatMap((text,index)=>forceOcr||!text.trim()?[index+1]:[]);
  if(ocrPages.length>10)throw new HttpError(422,'OCR supports at most 10 pages per PDF');
  for(const page of ocrPages){
   if(Date.now()>=deadline)throw new HttpError(504,'PDF extraction timed out');
   const prefix=join(directory,'page'),png=prefix+'.png';
   try{
    await run('pdftoppm',['-f',String(page),'-l',String(page),'-singlefile','-scale-to','2200','-png',file,prefix],{deadline});
    if((await stat(png)).size>16*1024*1024)throw new HttpError(422,'Rendered PDF page exceeds limit');
    pages[page-1]=(await run('tesseract',[png,'stdout','-l','eng'],{deadline})).text;
    if(Buffer.byteLength(pages.join('\f'))>MAX_TEXT)throw new HttpError(422,'PDF extraction output exceeds limit');
   }finally{await rm(png,{force:true});}
  }
  const text=pages.join('\f');if(Buffer.byteLength(text)>MAX_TEXT)throw new HttpError(422,'PDF extraction output exceeds limit');
  if(!text.trim())throw new HttpError(422,'No readable text found; enter the statement manually');
  return {text,extraction:{method:ocrPages.length===0?'text':ocrPages.length===count?'ocr':'mixed',pages:count,ocrPages,warnings:ocrPages.length?['OCR can misread or omit text. Check every figure and transaction against the original PDF before saving.']:[]}};
 }finally{try{if(directory)await rm(directory,{recursive:true,force:true});}finally{active--;}}
}
const server=createServer(async(request,response)=>{
 try{
  if(request.method==='GET'&&request.url==='/health'){response.end('ok');return;}
  if(request.method!=='POST'||request.url!=='/extract'){response.writeHead(404);response.end();return;}
  if(active>=1)throw new HttpError(429,'PDF extraction busy; try again shortly');
  const type=request.headers['content-type']||'',multipart=/^multipart\/form-data[;]/i.test(type);
  if(type!=='application/pdf'&&!multipart)throw new HttpError(415,'PDF required');
  const chunks=[];let total=0;for await(const chunk of request){total+=chunk.length;if(total>MAX_BYTES+(multipart?16384:0))throw new HttpError(413,'PDF upload exceeds limit');chunks.push(chunk);}
  const body=Buffer.concat(chunks),payload=multipart?parseMultipart(body,type):{bytes:body};
  const result=await inspectPdfBytes(payload.bytes,payload.password,payload.forceOcr);
  response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});response.end(JSON.stringify(result));
 }catch(error){response.writeHead(error.status||422,{'Content-Type':'application/json','Cache-Control':'no-store'});response.end(JSON.stringify({error:error.status?error.message:'PDF extraction failed'}));}
});
server.requestTimeout=15000;server.headersTimeout=10000;server.listen(4040,'0.0.0.0');
