import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
process.env.VELOQUID_COMMAND_KEY=randomBytes(32).toString('hex'); // fingerprinting runs before database access
import {loadTs} from './helpers/load-ts.mjs';
// Validation runs before any database access; a sentinel forOwner proves a payload passed it.
const reached=new Error('reached database');
const prefs=loadTs('lib/server/preferences.ts',{'lib/server/db.ts':{forOwner:async()=>{throw reached;}}});
const base={view:'auto',hidden:false,launchQuickView:true,notifications:false,billReminders:true,productEmails:false,researchEmails:false,reportGrouping:'Monthly',viewMonth:'2026-12',dashboardTagIds:[],includeCredits:false,institutions:[],feedback:''};
const save=(data)=>prefs.savePreferences(randomUUID(),randomUUID(),{version:0,data});
test('preferences without payday stay valid',async()=>{await assert.rejects(save(base),reached);});
test('valid payday settings pass validation',async()=>{
  for(const payday of [{mode:'auto',next:'',frequency:'monthly'},{mode:'manual',next:'2026-12-25',frequency:'lastworkingday'},{mode:'manual',next:'2000-01-01',frequency:'weekly'},{mode:'manual',next:'2026-12-25',frequency:'fourweekly'}])
    await assert.rejects(save({...base,payday}),reached);
});
test('invalid payday settings are rejected with 400',async()=>{
  const bad=[null,[],'x',{mode:'manual',next:'2026-12-25'},{mode:'manual',next:'2026-12-25',frequency:'daily'},{mode:'other',next:'',frequency:'weekly'},
    {mode:'auto',next:'2026-12-25',frequency:'weekly'},{mode:'manual',next:'',frequency:'weekly'},{mode:'manual',next:'2026-02-30',frequency:'weekly'},{mode:'manual',next:'2026-13-45',frequency:'weekly'},
    {mode:'manual',next:'1999-12-31',frequency:'weekly'},{mode:'manual',next:'2026-12-25',frequency:'weekly',extra:1},{mode:'manual',next:20261225,frequency:'weekly'}];
  for(const payday of bad) await assert.rejects(save({...base,payday}),{status:400},JSON.stringify(payday));
});
