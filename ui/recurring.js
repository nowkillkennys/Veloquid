"use strict";
// Recurring payment detector for Planner → Suggested. Read-only: it scans saved
// transactions for the same merchant and direction repeating weekly or monthly
// at a similar amount. Nothing is saved until the user reviews and confirms
// the prediction dialog.
(() => {
  const normal=v=>v.normalize('NFKC').toLocaleLowerCase('en-GB').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
  const day=d=>Date.parse(d+'T12:00:00Z')/86400000;
  const median=a=>{const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
  function detect(){
    const merchantOf=window.veloquidMerchantOf||(v=>v),groups=new Map();
    for(const t of transactions){if(t.transferId||t.bankMovement||t.excludeFromReports||!t.amount)continue;const merchant=merchantOf(t.name);if(merchant.length<2)continue;const key=normal(merchant)+(t.amount<0?'|out':'|in');const g=groups.get(key)||{merchant,rows:[]};g.rows.push(t);groups.set(key,g);}
    const planned=new Set(events.map(e=>normal(e.name))),out=[];
    for(const g of groups.values()){
      const rows=g.rows.sort((a,b)=>a.date.localeCompare(b.date)),dates=[...new Set(rows.map(r=>r.date))];if(dates.length<2)continue;
      const gaps=dates.slice(1).map((d,i)=>day(d)-day(dates[i])),gap=median(gaps);
      let frequency=null;if(gap>=26&&gap<=35&&gaps.every(x=>x>=20&&x<=40))frequency='Monthly';else if(gap>=13&&gap<=15&&gaps.every(x=>x>=12&&x<=16))frequency='Fortnightly';else if(dates.length>=3&&gap>=6&&gap<=8&&gaps.every(x=>x>=5&&x<=9))frequency='Weekly';if(!frequency)continue;
      const amounts=rows.map(r=>Math.abs(r.amount)),typical=median(amounts);if(Math.max(...amounts)>typical*1.25||Math.min(...amounts)<typical*0.75)continue;
      if(planned.has(normal(g.merchant)))continue;
      const last=rows.at(-1),next=new Date((day(last.date)+gap)*86400000).toISOString().slice(0,10);
      out.push({name:g.merchant.slice(0,60),amount:last.amount<0?-typical:typical,category:last.category,frequency,next,account:last.account,count:dates.length});
    }
    return out.sort((a,b)=>a.next.localeCompare(b.next));
  }
  window.veloquidRecurring=detect;
  const potFor=t=>t.amount<0&&!t.bankMovement&&!t.transferId?transactions.find(p=>p.bankMovement&&p.amount===-t.amount&&p.date===t.date&&p.account===t.account)?.bankMovement.potName:null;
  const paidFrom=p=>p.bankMovement&&p.amount>0?transactions.find(t=>!t.bankMovement&&!t.transferId&&t.amount===-p.amount&&t.date===p.date&&t.account===p.account):null;
  window.veloquidPotFor=potFor;window.veloquidPaidFrom=paidFrom;
  suggested=function(){const found=detect();suggestionItems.splice(0,suggestionItems.length,...found);
    return featureNotice('Found in your saved transactions: payments from the same merchant repeating weekly or monthly at a similar amount. Review adds a prediction only after you confirm.')+(found.length?found.map((e,i)=>`<div class="native-event"><div>${esc(e.name)}<small>${esc(e.category)} · ${esc(e.frequency)} · seen ${e.count} times · next about ${esc(fmtDate(e.next))}</small></div><strong>${money(e.amount)}</strong><button data-add-suggestion="${i}">Review</button>${e.amount>0&&e.category!=='Income'?`<button data-income-rule="${i}">Tag as Income</button>`:''}</div>`).join(''):'<p class="empty">No repeating payments found yet. More history makes detection better.</p>');};
  featurePages.suggestions=suggested;
  // Regular incoming payments: one tap saves an Income rule (and tags matches).
  window.addEventListener('click',event=>{const t=event.target.closest?.('[data-income-rule]');if(!t)return;event.preventDefault();event.stopImmediatePropagation();const s=suggestionItems[Number(t.dataset.incomeRule)];if(!s||!window.veloquidSaveRule)return;t.disabled=true;void window.veloquidSaveRule(s.name,'tag-0').then(ok=>{if(ok){toast(`Saved: ${s.name} is tagged Income from now on.`);render();}else t.disabled=false;}).catch(e=>{t.disabled=false;toast(e.message||'Unable to save rule');});},true);
  // Dashboard tidy-up card: what needs attention, with direct links. Read-only.
  const previous=render;render=function(){previous();
    if(page==='transactiondetail'&&!document.querySelector('[data-paid-from]')){const t=transactions.find(x=>x.id===transactionId),pot=t&&potFor(t);if(pot)document.querySelector('#main .transaction-summary')?.insertAdjacentHTML('afterend',`<p class="offline-info" data-paid-from>Paid from your ${esc(pot)} pot (moved to the current account the same day).</p>`);}
    if(page!=='dashboard'||document.querySelector('[data-tidy-up]'))return;
    const uncategorised=window.veloquidQuickTagCount?.()||0,recurring=detect().length;if(!uncategorised&&!recurring)return;
    const parts=[];if(uncategorised)parts.push(`<a href="#quicktag">${uncategorised} uncategorised to sort</a>`);if(recurring)parts.push(`<a href="#suggestions">${recurring} repeating payment${recurring===1?'':'s'} to plan</a>`);
    document.querySelector('#main')?.insertAdjacentHTML('afterbegin',`<div class="offline-info" data-tidy-up><strong>Tidy up</strong> · ${parts.join(' · ')}</div>`);
  };
  window.addEventListener('click',event=>{const t=event.target.closest?.('[data-add-suggestion]');if(!t)return;const s=suggestionItems[Number(t.dataset.addSuggestion)];if(!s?.next)return;setTimeout(()=>{const f=document.querySelector('#feature-dialog form')||document;const set=(n,v)=>{const el=f.querySelector(`[name="${n}"]`);if(el&&v)el.value=v;};set('date',s.next<'2026-12-01'?'':s.next);set('frequency',s.frequency==='Fortnightly'?'Weekly':s.frequency);set('interval',s.frequency==='Fortnightly'?'2':'1');if(accounts.some(a=>a.id===s.account))set('account',s.account);},0);});
})();
