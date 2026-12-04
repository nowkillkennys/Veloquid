import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {peekHighlights}=loadTs('lib/ui/peek-highlights.ts');
const acc=(id,name,kind,signedMinor,extra={})=>({id,name,provider:'P',kind,signedMinor:String(signedMinor),...extra});
const today='2026-12-03';
const short=(d)=>new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
const base={
  accounts:[acc('m','Monzo','current',128640),acc('p1','Rent','savings',2000,{parentAccountId:'m'}),acc('p2','ISA','savings',6200,{parentAccountId:'m'}),
    acc('c1','Capital One','credit_card',-25000,{paymentMinor:'2500'})],
  transactions:[
    {id:'t1',name:'Shop',date:'2026-12-01',amountMinor:'-999',account:'m',tagId:'uncategorised'},
    {id:'t2',name:'Tesco',date:'2026-12-02',amountMinor:'-4250',account:'m',tagId:'tag-2'}],
  customTags:[],dashboardTagIds:['tag-2','uncategorised'],
  events:[
    {id:'e1',name:'Rent',amountMinor:'-2000',date:'2026-12-05',account:null,paid:false},
    {id:'e2',name:'DWP',amountMinor:'25040',date:'2026-12-09',account:null,paid:false}],
  fetchedAt:0};
test('exact lines',()=>{
  const h=peekHighlights(base,today);
  assert.deepEqual(h.accounts,[{label:'Monzo · +2 pots',value:'£1,286.40'},{label:'Capital One owed · min £25.00',value:'−£250.00'}]);
  assert.deepEqual(h.spending,[{label:'To sort',value:'1'},{label:'Spent this month',value:'£52.49'}]);
  assert.deepEqual(h.bills,[{label:'Next: Rent · '+short('2026-12-05'),value:'−£20.00'},{label:'Payday · DWP',value:'in 6 days'}]);
});
test('omissions, overdue and payday today',()=>{
  const h=peekHighlights({...base,accounts:[acc('m','Monzo','current',100)],transactions:[],
    events:[{id:'e1',name:'Rent',amountMinor:'-2000',date:'2026-12-01',account:null,paid:false},{id:'e2',name:'Pay',amountMinor:'100',date:today,account:null,paid:false}]},today);
  assert.deepEqual(h.accounts,[{label:'Monzo',value:'£1.00'}]);
  assert.deepEqual(h.spending,[{label:'Spent this month',value:'£0.00'}]);
  assert.equal(h.bills[0].tone,'danger');
  assert.deepEqual(h.bills[1],{label:'Payday · Pay',value:'today'});
});
test('empty data gives no lines',()=>{
  const h=peekHighlights({...base,accounts:[],events:[],transactions:[]},today);
  assert.deepEqual(h.accounts,[]);assert.deepEqual(h.bills,[]);
});
test('manual payday setting overrides the detected payday',()=>{
  const h=peekHighlights({...base,payday:{mode:'manual',next:'2026-12-04',frequency:'monthly'}},today);
  const pay=h.bills.find(b=>b.label.startsWith('Payday'));
  assert.ok(pay);assert.equal(pay.value,'in 1 day');
});
