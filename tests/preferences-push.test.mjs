import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
process.env.VELOQUID_COMMAND_KEY=randomBytes(32).toString('hex');
import {loadTs} from './helpers/load-ts.mjs';
const reached=new Error('reached database');
const prefs=loadTs('lib/server/preferences.ts',{'lib/server/db.ts':{forOwner:async()=>{throw reached;}}});
const base={view:'auto',hidden:false,launchQuickView:true,notifications:false,billReminders:true,productEmails:false,researchEmails:false,reportGrouping:'Monthly',viewMonth:'2026-12',dashboardTagIds:[],includeCredits:false,institutions:[],feedback:''};
const save=(data)=>prefs.savePreferences(randomUUID(),randomUUID(),{version:0,data});
const types={transactions:true,bills:false,payday:true,budgets:true};
test('pushTypes and pushHideAmounts are optional and accepted when valid',async()=>{
 await assert.rejects(save(base),reached);
 await assert.rejects(save({...base,pushTypes:types}),reached);
 await assert.rejects(save({...base,pushHideAmounts:true,pushTypes:types}),reached);
 await assert.rejects(save({...base,pushHideAmounts:false}),reached);
});
test('pushTypes is strict: all four booleans, no extras, object only',async()=>{
 for(const pushTypes of ['x',null,[],{},{transactions:true},{...types,extra:true},{...types,bills:'yes'},{...types,budgets:1},{...types,payday:null}])await assert.rejects(save({...base,pushTypes}),{status:400},JSON.stringify(pushTypes));
});
test('pushHideAmounts is strictly boolean; unknown push fields rejected',async()=>{
 for(const pushHideAmounts of ['true',1,null,[],{}])await assert.rejects(save({...base,pushHideAmounts}),{status:400});
 await assert.rejects(save({...base,pushEnabled:true}),{status:400});
});

test('pushTypes accepts an optional boolean bankConsent and nothing else new',async()=>{
 await assert.rejects(save({...base,pushTypes:{...types,bankConsent:false}}),reached);
 await assert.rejects(save({...base,pushTypes:{...types,bankConsent:true}}),reached);
 for(const bankConsent of ['yes',1,null,{}])await assert.rejects(save({...base,pushTypes:{...types,bankConsent}}),{status:400});
 await assert.rejects(save({...base,pushTypes:{...types,other:true}}),{status:400});
});
