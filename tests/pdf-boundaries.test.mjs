import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import http from 'node:http';
import {readFileSync} from 'node:fs';
import pg from 'pg';
import {hash,Algorithm} from '@node-rs/argon2';
const base=process.env.VERIFY_BASE_URL,origin=process.env.VERIFY_ORIGIN;
if(base!=='http://app:3000'||origin!=='http://127.0.0.1:13033'||!process.env.VERIFY_ADMIN_URL)throw new Error('Disposable verification environment required');
const admin=new pg.Pool({connectionString:process.env.VERIFY_ADMIN_URL,max:1});
let id,cookie;
before(async()=>{
 id=randomUUID();const username='pdf.'+id.replaceAll('-',''),password='Synthetic-PDF-Verification-2026!';
 const passwordHash=await hash(password,{algorithm:Algorithm.Argon2id,memoryCost:19456,timeCost:2,parallelism:1});
 await admin.query('INSERT INTO app_users(id,username,password_hash) VALUES($1,$2,$3)',[id,username,passwordHash]);
 const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({username,password})});
 assert.equal(login.status,200);cookie=login.headers.get('set-cookie').split(';')[0];
});
after(()=>admin.end());
function pdf(pages=1,graphics=false){
 const stream=graphics?'q 200 0 0 100 30 30 cm /Im1 Do Q':'BT /F1 12 Tf 50 750 Td (Synthetic boundary fixture statement) Tj 0 -20 Td (Closing balance GBP 90.00) Tj ET';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`];
 if(graphics)objects.push('<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length 7 >>\nstream\nFF0000>\nendstream');
 const kids=[];for(let n=0;n<pages;n++){kids.push(`${objects.length+1} 0 R`);objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> '+(graphics?'/XObject << /Im1 5 0 R >> ':'')+'>> /Contents 4 0 R >>');}
 objects[1]=`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`;
 let body='%PDF-1.4\n',offsets=[];objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(body));body+=`${i+1} 0 obj\n${o}\nendobj\n`;});const start=Buffer.byteLength(body);
 body+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;return Buffer.from(body);
}
function request(body,{worker=false,chunked=false,type='application/pdf'}={}){
 return new Promise((resolve,reject)=>{
 const url=new URL(worker?'http://extractor:4040/extract':base+'/api/statements/extract');
 const headers={'Content-Type':type,...(!worker?{Origin:origin,Cookie:cookie,'X-Veloquid-Owner':id}:{}),...(chunked?{'Transfer-Encoding':'chunked'}:{'Content-Length':body.length})};
 const req=http.request(url,{method:'POST',headers,timeout:20000},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{const text=Buffer.concat(chunks).toString();let data;try{data=JSON.parse(text);}catch{data=text;}resolve({status:res.statusCode,data});});});req.on('error',reject);req.on('timeout',()=>req.destroy(new Error('PDF fixture request timeout')));
 if(chunked){for(let offset=0;offset<body.length;offset+=65536)req.write(body.subarray(offset,offset+65536));req.end();}else req.end(body);
 });
}
async function financialState(){const state={};for(const table of ['accounts','ledger_sets','statement_sets','command_receipts'])state[table]=(await admin.query(`SELECT * FROM ${table} WHERE user_id=$1`,[id])).rows;return state;}
for(const worker of [false,true])test(`${worker?'worker':'authenticated application'} PDF boundaries reject safely and recover`,async()=>{
 const initial=await financialState();
 const fixtures=[
  ['image-only PDF',pdf(1,true),{},422,/readable text|scanned|image-only/i],
  ['encrypted PDF',readFileSync(new URL('./fixtures/encrypted-statement.pdf',import.meta.url)),{},422,/password|encrypted/i],
  ['51-page PDF',pdf(51),{},422,/50 pages/i],
  ['malformed PDF with valid header',Buffer.from('%PDF-1.4\nsynthetic malformed body'),{},422,/malformed|cannot be read/i],
  ['invalid PDF signature',Buffer.from('synthetic non-pdf'),{},422,/valid PDF/i],
  ['wrong media type',pdf(),{type:'text/plain'},415,/pdf/i],
  ['oversized with content-length',Buffer.alloc(5*1024*1024+1,32),{},413,/5 MiB|upload exceeds limit/i],
  ['oversized chunked without content-length',Buffer.alloc(5*1024*1024+1,32),{chunked:true},413,/5 MiB|upload exceeds limit/i],
 ];
 for(const [name,body,options,status,message] of fixtures){const response=await request(body,{worker,...options});assert.equal(response.status,status,`${name}: ${JSON.stringify(response.data)}`);assert.match(response.data.error,message,name);
  const recovery=await request(pdf(),{worker});assert.equal(recovery.status,200,`${name} recovery: ${JSON.stringify(recovery.data)}`);assert.match(recovery.data.text,/Synthetic boundary fixture statement/);
 }
 const boundary=await request(pdf(50),{worker});assert.equal(boundary.status,200,JSON.stringify(boundary.data));assert.equal((boundary.data.text.match(/Synthetic boundary fixture statement/g)||[]).length,50);
 assert.deepEqual(await financialState(),initial,'Extraction and rejection must not write accounts, ledger, statements or command receipts');
});

test('concurrent worker requests reject excess work and release the extraction slot',async()=>{
 const initial=await financialState();
 const responses=await Promise.all(Array.from({length:8},()=>request(pdf(50),{worker:true})));
 assert.ok(responses.some(r=>r.status===200),'One extraction completes');
 assert.ok(responses.some(r=>r.status===429),'Excess simultaneous extraction is rejected');
 for(const r of responses){assert.ok([200,429].includes(r.status),JSON.stringify(r.data));if(r.status===429)assert.match(r.data.error,/busy/i);}
 const recovery=await request(pdf(),{worker:true});assert.equal(recovery.status,200);
 assert.deepEqual(await financialState(),initial);
});
