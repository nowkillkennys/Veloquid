import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
let stored;
const gate=loadTs('lib/server/ai/gate.ts',{'../db':{forOwner:async(owner,work)=>work({})},'../preference-storage':{loadPreferences:async()=>stored}});
const owner='11111111-1111-4111-8111-111111111111';
test('pure rule: connection AND preference not false',()=>{
  assert.equal(gate.decideAi(false,undefined),'unconfigured');
  assert.equal(gate.decideAi(false,true),'unconfigured');
  assert.equal(gate.decideAi(false,false),'unconfigured');
  assert.equal(gate.decideAi(true,undefined),'ok');
  assert.equal(gate.decideAi(true,true),'ok');
  assert.equal(gate.decideAi(true,false),'off');
});
test('requireAi: preference absent/true/false x connection enabled/disabled',async()=>{
  const cases=[[undefined,'true'],[true,'true'],[false,'true'],[undefined,'false'],[true,'false'],[false,'false']];
  for(const [pref,enabled] of cases){
    process.env.VELOQUID_AI_ENABLED=enabled;stored=pref===undefined?{version:1,data:{}}:{version:1,data:{automaticAi:pref}};
    if(enabled!=='true')await assert.rejects(gate.requireAi(owner),{status:503,message:'AI is not configured'});
    else if(pref===false)await assert.rejects(gate.requireAi(owner),{status:403,message:'Automatic AI is off'});
    else await gate.requireAi(owner);
    assert.equal(await gate.aiAllowed(owner),enabled==='true'&&pref!==false);
  }
});
test('no saved preferences row means on; the switch is read fresh each call',async()=>{
  process.env.VELOQUID_AI_ENABLED='true';stored=null;await gate.requireAi(owner);
  stored={version:2,data:{automaticAi:false}};await assert.rejects(gate.requireAi(owner),{status:403});
  stored={version:3,data:{automaticAi:true}};await gate.requireAi(owner);
});
