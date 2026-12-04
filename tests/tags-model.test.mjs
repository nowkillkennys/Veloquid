import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const m=loadTs('lib/tags/model.ts');
const d=loadTs('lib/tags/rule-draft.ts');
const {tagMap}=loadTs('lib/home/spending.ts');
const tag=(id,name,o={})=>({id,name,color:'#123456',icon:'money.svg',parent:'',...o});
const set=(tags=[],o={})=>({version:3,tags,detailed:false,rules:[],...o});
const tx=(id,name,tagId,amountMinor)=>({id,name,date:'2026-12-01',account:null,tagId,amountMinor:String(amountMinor)});

test('upsert adds a tag and keeps the others untouched',()=>{
  const s=set([tag('a','Alpha',{color:'#abcdef',parent:'Home'})]);
  const b=m.buildTagUpsert(s,tag('b','  Beta '));
  assert.equal(b.version,3);assert.equal(b.detailed,false);assert.deepEqual(b.tags[0],s.tags[0]);assert.equal(b.tags[1].name,'Beta');
});
test('renaming a parent carries its children with it',()=>{
  const s=set([tag('a','Alpha'),tag('c','Child',{parent:'Alpha'})]);
  const b=m.buildTagUpsert(s,tag('a','Alpha 2'));
  assert.equal(b.tags.find(t=>t.id==='c').parent,'Alpha 2');assert.equal(m.checkTags(b.tags),null);
});
test('delete clears the parent of its children and leaves other tags',()=>{
  const s=set([tag('a','Alpha'),tag('c','Child',{parent:'Alpha'}),tag('z','Zed')],{detailed:true});
  const b=m.buildTagDelete(s,'a');
  assert.deepEqual(b.tags.map(t=>t.id),['c','z']);assert.equal(b.tags[0].parent,'');assert.equal(b.detailed,true);assert.equal(b.version,3);
});
test('validation mirrors the server',()=>{
  const s=set([tag('a','Alpha')]);
  assert.equal(m.validateTag(s,tag('b','')),'Tag names must contain 1–40 characters');
  assert.equal(m.validateTag(s,tag('b','x'.repeat(41))),'Tag names must contain 1–40 characters');
  assert.equal(m.validateTag(s,tag('b','alpha')),'Choose a unique tag name');
  assert.equal(m.validateTag(s,tag('b','income')),'Choose a unique tag name');
  assert.equal(m.validateTag(s,tag('b','Uncategorised')),'Choose a unique tag name');
  assert.equal(m.validateTag(s,tag('b','B',{color:'red'})),'Choose a valid tag colour');
  assert.equal(m.validateTag(s,tag('b','B',{icon:'x.svg'})),'Choose an available tag icon');
  assert.equal(m.validateTag(s,tag('b','B',{parent:'Nope'})),'Choose an available parent tag');
  assert.equal(m.validateTag(s,tag('b','B',{parent:'B'})),'Choose a different parent tag.');
  assert.equal(m.validateTag(s,tag('b','B',{parent:'Alpha'})),null);
  assert.equal(m.validateTag(s,tag('b','B',{parent:'Home'})),null);
  assert.equal(m.validateTag(s,tag('a','Alpha')),null,'saving a tag under its own name is not a duplicate');
  const full=set(Array.from({length:25},(_,i)=>tag('t'+i,'T'+i)));
  assert.equal(m.validateTag(full,tag('new','New')),'Use up to 25 custom tags');
});
test('parent options exclude the tag itself and its descendants, never a cycle',()=>{
  const s=set([tag('a','Alpha'),tag('b','Beta',{parent:'Alpha'}),tag('c','Gamma',{parent:'Beta'}),tag('z','Zed')]);
  const opts=m.parentOptions(s,'a');
  assert.ok(opts.includes('Zed')&&opts.includes('Home'));assert.ok(!opts.includes('Alpha')&&!opts.includes('Beta')&&!opts.includes('Gamma'));
  assert.equal(m.validateTag(s,tag('a','Alpha',{parent:'Gamma'})),'Parent tags cannot form a cycle');
  assert.ok(m.parentOptions(s,null).includes('Alpha'));
});
test('usage counts entries, rules, budgets and children; delete warning names the rules',()=>{
  const s=set([tag('a','Alpha'),tag('c','Child',{parent:'Alpha'})],{rules:[{id:'r1',merchant:'Foo',tagId:'a',enabled:true},{id:'r2',merchant:'Bar',tagId:'a',enabled:true},{id:'r3',merchant:'Baz',tagId:'tag-2',enabled:true}]});
  const u=m.tagUsage(s,'a',[tx('1','x','a',-100),tx('2','y','tag-2',-5),tx('3','z','a',-3)],[['a','tag-1'],['tag-2']]);
  assert.deepEqual(u,{entries:2,rules:2,budgets:1,children:1});
  assert.equal(m.usageText(u),'2 entries · 2 rules · 1 budget');
  assert.match(m.deleteWarning(u),/move to Uncategorised/);assert.match(m.deleteWarning(u),/2 automatic tagging rules that target it will also be removed/);
  assert.doesNotMatch(m.deleteWarning({entries:1,rules:0,budgets:0,children:0}),/rules?\b.*removed/);
  assert.equal(m.usageText(m.tagUsage(s,'tag-1',[],[])),'0 entries');
});
test('detailed toggle sends the saved tags unchanged',()=>{
  const s=set([tag('a','Alpha',{parent:'Home'})]);
  const b=m.buildDetailed(s,true);assert.equal(b.detailed,true);assert.deepEqual(b.tags,s.tags);assert.notEqual(b.tags[0],s.tags[0]);assert.deepEqual(Object.keys(b).sort(),['detailed','tags','version']);
});

test('rule shortcut prefill keeps the entry tag, or a new tag when uncategorised',()=>{
  const a=m.draftFromShortcut({merchant:'Tesco Express',tagId:'tag-2'});
  assert.equal(a.tag,'tag-2');assert.equal(a.tagName,'');assert.equal(a.applyExisting,true);
  const b=m.draftFromShortcut({merchant:'Tesco Express',tagId:'uncategorised'});assert.equal(b.tag,m.NEW_TAG);
  const c=m.draftFromShortcut({merchant:'NATIONAL-LOTTERY 123'});assert.equal(c.tagName,'Gambling');assert.equal(c.tag,m.NEW_TAG);
  assert.equal(m.draftFromShortcut({merchant:'x'.repeat(120)}).merchant.length,80);
});
test('preset draft is held in memory until cleared',()=>{
  d.clearRuleDraft();assert.equal(d.peekRuleDraft(),null);
  d.presetRuleDraft({merchant:'Costa',tagId:'tag-5'});assert.equal(d.peekRuleDraft().merchant,'Costa');assert.equal(d.peekRuleDraft().merchant,'Costa');
  d.clearRuleDraft();assert.equal(d.peekRuleDraft(),null);
  assert.equal(m.blankDraft().applyExisting,false,'a blank draft never backfills unless the user ticks it');
});
test('rule validation needs a matching preview',()=>{
  const dr={...m.blankDraft(),merchant:' Costa ',tag:'tag-5'};
  assert.equal(m.validateRuleDraft(dr,'Costa'),null);
  assert.equal(m.validateRuleDraft(dr,'Cost'),'Preview matches for this merchant before saving.');
  assert.equal(m.validateRuleDraft({...dr,merchant:'C'},'C'),'Enter a merchant description');
  assert.equal(m.validateRuleDraft({...dr,tag:m.NEW_TAG,tagName:' '},'Costa'),'Enter a tag name or choose a tag');
  assert.equal(m.validateRuleDraft({...dr,merchant:'x'.repeat(81)},'x'.repeat(81)),'Merchant description is too long');
});
test('rule save bodies match what the server accepts',()=>{
  const snap={version:4,ledgerVersion:9};
  const fresh=m.buildRuleSave(snap,{merchant:' Costa ',tag:m.NEW_TAG,tagName:' Coffee ',displayName:' ',excludeFromReports:false,applyExisting:true},null);
  assert.deepEqual(fresh,{action:'save',id:null,version:4,ledgerVersion:9,merchant:'Costa',tagName:'Coffee',enabled:true,displayName:'',excludeFromReports:false,applyExisting:true});
  const rule={id:'11111111-1111-4111-8111-111111111111',merchant:'Costa',tagId:'tag-5',enabled:false,displayName:'Cafe'};
  const edit=m.buildRuleSave(snap,{...m.draftFromRule(rule),displayName:'Cafe 2'},rule);
  assert.equal(edit.id,rule.id);assert.equal(edit.tagId,'tag-5');assert.equal('tagName' in edit,false);assert.equal(edit.enabled,false,'edit keeps the stored enabled flag');assert.equal(edit.applyExisting,false);assert.equal(edit.displayName,'Cafe 2');
  assert.deepEqual(m.buildRuleRemove(snap,rule.id),{action:'remove',id:rule.id,version:4,ledgerVersion:9,applyExisting:false});
  assert.deepEqual(m.buildStarter(snap,false),{action:'starter',id:null,version:4,ledgerVersion:9,applyExisting:false});
  assert.equal(m.buildStarter(snap,true).applyExisting,true);
});
test('rule targets and starter labels',()=>{
  const tags=tagMap([{id:'c1',name:'Gambling'}]);
  assert.equal(m.ruleTarget({id:'r',merchant:'x',tagId:'c1',enabled:true},tags),'Gambling');
  assert.equal(m.ruleTarget({id:'r',merchant:'x',tagId:'uncategorised',enabled:true},tags),'(rename only)');
  assert.equal(m.ruleTarget({id:'r',merchant:'x',tagId:'gone',enabled:true},tags),'Unavailable tag');
  assert.equal(m.starterTarget('tag-2',tags),'Groceries');assert.equal(m.starterTarget('Entertainment',tags),'Entertainment');
});
test('merchant groups: grouped by name, searched, alphabetical, signed totals',()=>{
  const rows=[tx('1','Tesco','tag-2',-500),tx('2','Aldi','tag-2',-300),tx('3','Tesco','tag-2',-250),tx('4','Refund Tesco Metro','tag-2',100)];
  const all=m.merchantGroups(rows,'');
  assert.deepEqual(all.map(g=>g.name),['Aldi','Refund Tesco Metro','Tesco']);
  assert.equal(all[2].count,2);assert.equal(all[2].totalMinor,-750n);
  assert.deepEqual(m.merchantGroups(rows,' tesco ').map(g=>g.name),['Refund Tesco Metro','Tesco']);
  assert.deepEqual(m.merchantGroups(rows,'zzz'),[]);
});
