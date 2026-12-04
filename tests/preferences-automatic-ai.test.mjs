import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
process.env.VELOQUID_COMMAND_KEY=randomBytes(32).toString('hex');
import {loadTs} from './helpers/load-ts.mjs';
const reached=new Error('reached database');
const prefs=loadTs('lib/server/preferences.ts',{'lib/server/db.ts':{forOwner:async()=>{throw reached;}}});
const base={view:'auto',hidden:false,launchQuickView:true,notifications:false,billReminders:true,productEmails:false,researchEmails:false,reportGrouping:'Monthly',viewMonth:'2026-12',dashboardTagIds:[],includeCredits:false,institutions:[],feedback:''};
const save=(data)=>prefs.savePreferences(randomUUID(),randomUUID(),{version:0,data});
test('automaticAi is optional and strictly boolean when present',async()=>{
  await assert.rejects(save(base),reached);
  await assert.rejects(save({...base,automaticAi:true}),reached);
  await assert.rejects(save({...base,automaticAi:false}),reached);
  for(const automaticAi of ['false',0,1,null,[],{}])await assert.rejects(save({...base,automaticAi}),{status:400},JSON.stringify(automaticAi));
});
test('automaticAi coexists with payday',async()=>{
  await assert.rejects(save({...base,automaticAi:false,payday:{mode:'auto',next:'',frequency:'monthly'}}),reached);
});
