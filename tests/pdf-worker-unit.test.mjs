import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../scripts/pdf-worker.mjs',import.meta.url),'utf8');
const context=vm.createContext({Buffer});
vm.runInContext(source.slice(source.indexOf('class HttpError'),source.indexOf('async function inspectPdfBytes')).replace(/let active = 0;/,''),context);
test('multipart rejects unknown fields',()=>assert.throws(()=>vm.runInContext(`parseMultipart(Buffer.from('--abc\\r\\nContent-Disposition: form-data; name="other"\\r\\n\\r\\nx\\r\\n--abc--\\r\\n'), 'multipart/form-data; boundary=abc')`,context),/field/));
function parse(parts){const body=Buffer.from(parts.map(([name,value])=>`--abc\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`).join('')+'--abc--\r\n');context.body=body;return vm.runInContext("parseMultipart(body,'multipart/form-data; boundary=abc')",context);}
test('multipart accepts preserved password spaces and force OCR',()=>{const result=parse([['file','%PDF-1.7\n'],['password',' secret '],['forceOcr','true']]);assert.equal(result.password.toString(),' secret ');assert.equal(result.forceOcr,true);});
test('multipart rejects duplicate file',()=>assert.throws(()=>parse([['file','x'],['file','y']]),/duplicate/));
test('multipart rejects password line injection',()=>assert.throws(()=>parse([['file','x'],['password','a\nb']]),/password/));
test('multipart rejects excessive UTF8 password bytes',()=>assert.throws(()=>parse([['file','x'],['password','£'.repeat(129)]]),/password/));
test('multipart rejects invalid OCR choice',()=>assert.throws(()=>parse([['file','x'],['forceOcr','1']]),/forceOcr/));
test('multipart rejects missing file',()=>assert.throws(()=>parse([['password','a']]),/file field/));
