"use strict";
// Simplified Add account (user-approved 2026-12-02): one screen that starts
// from what the user wants to do. Saving still goes through the existing
// account command (veloquidSaveFlow), statement review and Monzo flows, so
// validation, review gates and security are unchanged. The full institution
// catalogue remains reachable for other banks.
(() => {
  const types=['Current account','Savings account','Credit card','Catalogue / retail credit','Store card','Loan','Mortgage','Other credit account','Other account'];
  const debt=t=>['Credit card','Catalogue / retail credit','Store card','Loan','Mortgage','Other credit account'].includes(t);
  let error='';
  function monzoRow(){
    const status=window.veloquidMonzoStatus?.(),c=status?.connections?.find(r=>r.phase==='connected');
    if(c){const sync=c.sync?`synced ${esc(window.veloquidAgo?window.veloquidAgo(c.sync.lastSuccessAt):'')}${c.sync.enabled?' · auto-sync on':''}`:'import not finished';return `<a class="add-option" href="#monzodirect"><strong>Monzo</strong><span>Connected ✓ · ${sync}</span><b>Manage ›</b></a>`;}
    if(status&&!status.ready)return `<div class="add-option"><strong>Monzo</strong><span>Private Monzo setup is not configured on this server.</span></div>`;
    return `<a class="add-option" href="#monzodirect"><strong>Connect Monzo</strong><span>Read-only. You approve it in the Monzo app.</span><b>Connect ›</b></a>`;
  }
  featurePages.bankstart=()=>`<div class="detail-content add-account"><h2>Add an account</h2>
    ${monzoRow()}
    <a class="add-option" href="#statementplaceholder"><strong>Import a statement (PDF)</strong><span>Read locally, then you review everything before it is saved.</span><b>Choose file ›</b></a>
    <form id="quick-manual-form" class="add-option"><strong>Add manually</strong>
      <label>Account name<input name="name" maxlength="60" required placeholder="e.g. Aqua credit card"></label>
      <label>Type<select name="type">${types.map(t=>`<option>${t}</option>`).join('')}</select></label>
      <label>Balance (£) <small>for cards and loans, enter the amount owed</small><input name="balance" type="number" min="-1000000" max="1000000" step="0.01" required value="0"></label>
      <label>Bank or provider (optional)<input name="bank" maxlength="60" list="quick-bank-list" placeholder="Search, e.g. Barclays"></label>
      <datalist id="quick-bank-list">${flowCatalogue.filter(b=>b.key!=='monzo-direct').map(b=>`<option value="${esc(b.name)}">`).join('')}</datalist>
      <p role="alert">${esc(error)}</p><button class="source-action">Save account</button></form>
    <p class="offline-info">Live feeds for other banks are not available yet: an Open Banking provider still needs choosing and approving. <a href="#addaccount">Browse all institutions</a></p></div>`;
  window.addEventListener('submit',event=>{
    if(event.target.id!=='quick-manual-form')return;event.preventDefault();event.stopImmediatePropagation();
    const d=new FormData(event.target),name=String(d.get('name')||'').trim(),type=String(d.get('type')),balance=Number(d.get('balance')),bank=String(d.get('bank')||'').trim().slice(0,60);
    if(!name||!types.includes(type)||!Number.isFinite(balance)){error='Enter a name, type and balance.';render();return;}
    error='';selectedBank=flowCatalogue.find(b=>b.name.toLowerCase()===bank.toLowerCase())||{name:bank||'Manual',key:'manual',logo:'assets/account-balance.svg'};
    flowMethod='manual';flowType=type;flowCommitted=false;flowDraft={name,balance:debt(type)?Math.abs(balance):balance,included:true,limit:null,payment:null,due:''};
    void window.veloquidSaveFlow?.();
  },true);
  // Both Monzo catalogue tiles lead to the working direct connection.
  window.addEventListener('click',event=>{const t=event.target.closest?.('[data-catalogue-bank]');if(t?.dataset.catalogueBank==='monzo'){event.preventDefault();event.stopImmediatePropagation();flowGo('monzodirect');}},true);
  window.addEventListener('hashchange',()=>{if(page==='bankstart')void window.veloquidMonzoRefreshStatus?.().then(()=>{if(page==='bankstart')render();}).catch(()=>{});});
  // Honest labels on the remaining catalogue screens.
  let statusPending=false;
  const previous=render;render=function(){previous();
    if(page==='bankstart'&&!window.veloquidMonzoStatus?.()&&!statusPending&&window.veloquidWorkspace?.owner){statusPending=true;void window.veloquidMonzoRefreshStatus?.().then(()=>{if(page==='bankstart')render();}).catch(()=>{}).finally(()=>{statusPending=false;});}
    if(page==='connectionmethod')for(const span of document.querySelectorAll('#main .source-menu button span, #main .source-menu button small')){span.innerHTML=span.innerHTML.replace('File-selection/review placeholder','Read a PDF locally, then review before saving').replace('Populate an in-memory sample account','Saved to your workspace');}
    if(['addaccount','connectionmethod','bankpreview'].includes(page)){const f=document.querySelector('#main .flow-progress span:last-child');if(f)f.textContent=f.textContent.replace(/^3 · /,'2 · ');}
  };
})();
