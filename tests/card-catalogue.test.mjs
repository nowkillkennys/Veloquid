import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync,existsSync} from 'node:fs';
const line=readFileSync(new URL('../public/ui/app.js',import.meta.url),'utf8').split('\n').find(line=>line.startsWith('const banks='));
const banks=vm.runInNewContext(line+';banks');
test('Capital One and Aqua/NewDay are visible searchable card institutions with available icons',()=>{
 for(const search of ['capital one','aqua','newday']){const found=banks.find(bank=>bank.name.toLowerCase().includes(search));assert.ok(found,search);assert.equal(found.kind,'card');assert.equal(existsSync(new URL('../public/'+found.logo,import.meta.url)),true);}
});
test('Monzo direct developer route is a separate entry from normal Monzo',()=>{assert.ok(banks.find(b=>b.key==='monzo'));assert.ok(banks.find(b=>b.key==='monzo-direct'&&b.directApi===true));});
