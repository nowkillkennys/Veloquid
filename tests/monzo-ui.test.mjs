import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../ui/monzo-connection.js',import.meta.url),'utf8');
test('Monzo screen rendering never starts provider or AI actions and keeps secrets out of storage',()=>{
 const events={},calls=[],context={window:{addEventListener:(k,f)=>{(events[k]??=[]).push(f);},veloquidWorkspace:{owner:'synthetic-owner',request:async path=>{calls.push(path);return {ready:false,configured:false,connections:[]};}},veloquidUiMount:async()=>{}},names:{},featureTitles:{},extraTitles:{},featurePages:{},render(){},esc:String,page:'monzodirect',location:{hash:'#monzodirect',search:'',pathname:'/'},document:{querySelector:()=>null,querySelectorAll:()=>[]},URLSearchParams,console};
 vm.createContext(context);vm.runInContext(source,context);const html=context.featurePages.monzodirect();assert.match(html,/Not configured/);assert.match(html,/data-monzo-manual/);assert.equal(calls.length,0);assert.equal(/localStorage\.setItem\([^\n]*(token|secret|balance|rows)/i.test(source),false);
});
