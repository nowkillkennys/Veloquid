import test from 'node:test';import assert from 'node:assert/strict';import {loadTs} from './helpers/load-ts.mjs';
const {default:Home}=loadTs('app/page.tsx',{'next/navigation':{redirect:url=>{throw Error(url);}}});
test('legacy root links land on the Monzo screen with the bounded return marker',async()=>{await assert.rejects(async()=>Home({searchParams:Promise.resolve({monzo_return:'1'})}),e=>e.message==='/accounts?monzo_return=1#monzodirect');});
test('ordinary and ambiguous root queries use the normal accounts route',async()=>{for(const params of [{},{monzo_return:['1','1']},{monzo_return:'https://example.invalid'}])await assert.rejects(async()=>Home({searchParams:Promise.resolve(params)}),e=>e.message==='/accounts');});
