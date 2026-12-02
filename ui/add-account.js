"use strict";
// Simplified Add account (user-approved 2026-12-02): one screen that starts
// from what the user wants to do. Saving still goes through the existing
// account command (veloquidSaveFlow), statement review and Monzo flows, so
// validation, review gates and security are unchanged. The full institution
// catalogue remains reachable for other banks.
(() => {
  const types=['Current account','Savings account','Credit card','Catalogue / retail credit','Store card','Loan','Mortgage','Other credit account','Other account'];
  const debt=t=>['Credit card','Catalogue / retail credit','Store card','Loan','Mortgage','Other credit account'].includes(t);
  let error='',bankQuery='',chosenBank='';
  // How each bank can be added right now. Monzo is live via its direct API;
  // others become live only once an approved Open Banking provider lists them
  // (server-provided in future), so today they are statement or manual.
  function capability(bank){
    if(bank.key==='monzo'){const c=window.veloquidMonzoStatus?.()?.connections?.find(r=>r.phase==='connected');return c?{label:'Live · connected ✓',live:true}:{label:'Live',live:true};}
    return {label:'Statement or manual',live:false};
  }
  function bankList(){
    const q=bankQuery.trim().toLowerCase(),rows=flowCatalogue.filter(b=>b.key!=='monzo-direct'&&(!q||b.name.toLowerCase().includes(q)||(q.length>=3&&String(b.kind||'').includes(q))));
    const sorted=[...rows].sort((a,b)=>Number(capability(b).live)-Number(capability(a).live)),shown=q?sorted:sorted.slice(0,6);
    return `<div class="bank-search"><label>Find your bank<input id="bank-search" type="search" value="${esc(bankQuery)}" placeholder="e.g. Monzo, Barclays, Aqua" autocomplete="off"></label><div class="bank-results">${shown.map(b=>{const cap=capability(b);return `<button type="button" data-pick-bank="${esc(b.key)}" class="${cap.live?'live':''}"><span>${esc(b.name)}</span><small>${esc(cap.label)}</small></button>`;}).join('')||`<p>No match. You can still add it manually below with any name.</p>`}</div>${q?'':'<p class="hint">Showing a few. Type to search all.</p>'}</div>`;
  }
  function monzoRow(){
    const status=window.veloquidMonzoStatus?.(),c=status?.connections?.find(r=>r.phase==='connected');
    if(c){const sync=c.sync?`synced ${esc(window.veloquidAgo?window.veloquidAgo(c.sync.lastSuccessAt):'')}${c.sync.enabled?' · auto-sync on':''}`:'import not finished';return `<a class="add-option" href="#monzodirect"><strong>Monzo</strong><span>Connected ✓ · ${sync}</span><b>Manage ›</b></a>`;}
    if(status&&!status.ready)return `<div class="add-option"><strong>Monzo</strong><span>Private Monzo setup is not configured on this server.</span></div>`;
    return `<a class="add-option" href="#monzodirect"><strong>Connect Monzo</strong><span>Read-only. You approve it in the Monzo app.</span><b>Connect ›</b></a>`;
  }
  featurePages.bankstart=()=>`<div class="detail-content add-account"><h2>Add an account</h2>
    ${bankList()}
    ${monzoRow()}
    <a class="add-option" href="#statementplaceholder"><strong>Import a statement (PDF)</strong><span>Read locally, then you review everything before it is saved.</span><b>Choose file ›</b></a>
    <form id="quick-manual-form" class="add-option"><strong>Add manually</strong>
      <label>Account name<input name="name" maxlength="60" required placeholder="e.g. Aqua credit card"></label>
      <label>Type<select name="type">${types.map(t=>`<option>${t}</option>`).join('')}</select></label>
      <label>Balance (£) <small>for cards and loans, enter the amount owed (negative if in credit)</small><input name="balance" type="number" min="-1000000" max="1000000" step="0.01" required value="0"></label>
      <label>Bank or provider (optional)<input name="bank" maxlength="60" list="quick-bank-list" placeholder="Search, e.g. Barclays" value="${esc(chosenBank)}"></label>
      <datalist id="quick-bank-list">${flowCatalogue.filter(b=>b.key!=='monzo-direct').map(b=>`<option value="${esc(b.name)}">`).join('')}</datalist>
      <p role="alert">${esc(error)}</p><button class="source-action">Save account</button></form>
    <p class="offline-info">Live feeds for other banks are not available yet: an Open Banking provider still needs choosing and approving. <a href="#addaccount">Browse all institutions</a></p></div>`;
  window.addEventListener('submit',event=>{
    if(event.target.id!=='quick-manual-form')return;event.preventDefault();event.stopImmediatePropagation();
    const d=new FormData(event.target),name=String(d.get('name')||'').trim(),type=String(d.get('type')),balance=Number(d.get('balance')),bank=String(d.get('bank')||'').trim().slice(0,60);
    if(!name||!types.includes(type)||!Number.isFinite(balance)){error='Enter a name, type and balance.';render();return;}
    error='';selectedBank=flowCatalogue.find(b=>b.name.toLowerCase()===bank.toLowerCase())||{name:bank||'Manual',key:'manual',logo:'assets/account-balance.svg'};
    flowMethod='manual';flowType=type;flowCommitted=false;flowDraft={name,balance:debt(type)?-balance:balance,included:true,limit:null,payment:null,due:''};
    void window.veloquidSaveFlow?.();
  },true);
  window.addEventListener('input',event=>{if(event.target.id!=='bank-search')return;const pos=event.target.selectionStart;bankQuery=event.target.value;render();const f=document.getElementById('bank-search');if(f){f.focus();f.setSelectionRange(pos,pos);}});
  window.addEventListener('click',event=>{const t=event.target.closest?.('[data-pick-bank]');if(!t)return;event.preventDefault();event.stopImmediatePropagation();const bank=flowCatalogue.find(b=>b.key===t.dataset.pickBank);if(!bank)return;
    if(capability(bank).live){flowGo('monzodirect');return;}
    chosenBank=bank.name;bankQuery='';render();const form=document.getElementById('quick-manual-form');if(form){const type=form.querySelector('[name=type]');if(type&&bank.kind==='card')type.value='Credit card';if(type&&bank.kind==='catalogue')type.value='Catalogue / retail credit';if(type&&bank.kind==='other')type.value='Other account';const name=form.querySelector('[name=name]');if(name&&!name.value)name.value=bank.name+(bank.kind==='card'?' credit card':bank.kind==='catalogue'||bank.kind==='other'?' account':' current account');form.scrollIntoView({block:'center'});name?.focus();}
  },true);
  // Both Monzo catalogue tiles lead to the working direct connection.
  window.addEventListener('click',event=>{const t=event.target.closest?.('[data-catalogue-bank]');if(t?.dataset.catalogueBank==='monzo'){event.preventDefault();event.stopImmediatePropagation();flowGo('monzodirect');}},true);
  window.addEventListener('hashchange',()=>{if(page!=='bankstart'){chosenBank='';bankQuery='';error='';}if(page==='bankstart')void window.veloquidMonzoRefreshStatus?.().then(()=>{if(page==='bankstart')render();}).catch(()=>{});});
  // Honest labels on the remaining catalogue screens.
  let statusPending=false;
  const previous=render;render=function(){previous();
    if(page==='bankstart'&&!window.veloquidMonzoStatus?.()&&!statusPending&&window.veloquidWorkspace?.owner){statusPending=true;void window.veloquidMonzoRefreshStatus?.().then(()=>{if(page==='bankstart')render();}).catch(()=>{}).finally(()=>{statusPending=false;});}
    if(page==='connectionmethod')for(const span of document.querySelectorAll('#main .source-menu button span, #main .source-menu button small')){span.innerHTML=span.innerHTML.replace('File-selection/review placeholder','Read a PDF locally, then review before saving').replace('Populate an in-memory sample account','Saved to your workspace');}
    if(['addaccount','connectionmethod','bankpreview'].includes(page)){const f=document.querySelector('#main .flow-progress span:last-child');if(f)f.textContent=f.textContent.replace(/^3 · /,'2 · ');}
  };
})();
