"use strict";
// Sort uncategorised: groups eligible uncategorised entries by merchant so each
// group can be tagged in one step, optionally saving a merchant rule so future
// imports are tagged automatically. Manual Uncategorised choices, transfers,
// pot movements and report-excluded rows are left alone.
(() => {
  let busy=false,message='',error='';
  const ws=()=>window.veloquidWorkspace;
  names.quicktag=featureTitles.quicktag=extraTitles.quicktag='Sort uncategorised';
  const normal=v=>v.normalize('NFKC').toLocaleLowerCase('en-GB').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
  // Drop trailing location/country/reference tokens so "TESCO STORES 3245 LEEDS GBR" groups as "TESCO STORES".
  function merchantOf(name){const words=name.trim().split(/\s+/);while(words.length>1&&/^(gbr|gb|uk|[\d#*\/-]+)$/i.test(words.at(-1)))words.pop();return words.join(' ').slice(0,80);}
  window.veloquidMerchantOf=merchantOf;
  const isRef=v=>/^[0-9A-Za-z]{8,}$/.test(v)&&/\d{5,}/.test(v);
  const eligible=t=>t.tagId==='uncategorised'&&!t.manualTag&&!t.transferId&&!t.bankMovement&&!t.excludeFromReports;
  function groups(){const map=new Map();for(const t of transactions){if(!eligible(t))continue;const merchant=merchantOf(t.name),key=normal(merchant);if(!key)continue;const g=map.get(key)||{key,merchant,rows:[],total:0};g.rows.push(t);g.total+=Math.abs(t.amount);map.set(key,g);}return [...map.values()].sort((a,b)=>b.rows.length-a.rows.length||b.total-a.total);}
  const options=()=>tagItems.filter(t=>t.id!=='uncategorised').map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
  featurePages.quicktag=()=>{const list=groups().slice(0,40);return `<div class="detail-content"><h2>Sort uncategorised</h2><p>Pick a tag for each merchant. With “Always”, a merchant rule is saved so future imports are tagged automatically. Manual choices, transfers and pot movements are not changed.</p><p role="status">${esc(error||message||(busy?'Working…':''))}</p>${list.length?list.map(g=>`<form class="quick-tag-group" data-quick-key="${esc(g.key)}"><fieldset><legend>${esc(g.merchant)} · ${g.rows.length} ${g.rows.length===1?'entry':'entries'} · ${esc(money(g.total))}</legend><label>Merchant text to match<input name="merchant" value="${esc(g.merchant)}" maxlength="80" required minlength="2"></label><label>Tag<select name="tagId" required><option value="">Choose a tag</option>${options()}</select></label>${isRef(g.merchant)?`<p>Looks like a bank transfer reference (${g.rows.map(r=>esc(r.date)+' '+esc(money(r.amount))).join(', ')}).</p><label>Who is this? (optional, e.g. Landlord) — saves a rule that renames and tags this reference from now on<input name="displayName" maxlength="80"></label>`:'<label><input type="checkbox" name="always" checked> Always tag this merchant</label>'}<button class="source-action" ${busy?'disabled':''}>Tag ${g.rows.length}</button></fieldset></form>`).join(''):'<div class="empty"><h2>All sorted</h2><p>No eligible uncategorised entries.</p></div>'}<a class="quiet" href="#tagrules">Automatic tagging rules</a></div>`;};
  window.addEventListener('submit',event=>{const form=event.target;if(!form.classList?.contains('quick-tag-group'))return;event.preventDefault();event.stopImmediatePropagation();if(busy)return;
    const data=new FormData(form),tagId=String(data.get('tagId')||''),merchant=String(data.get('merchant')||'').trim(),displayName=String(data.get('displayName')||'').trim(),always=data.has('always')||Boolean(displayName),group=groups().find(g=>g.key===form.dataset.quickKey);
    if(!group||!tagId||merchant.length<2){error='Choose a tag and merchant text.';render();return;}
    suggestion={dismissed:normal(merchantOf(group.rows[0].name))};busy=true;error=message='';render();
    void (async()=>{try{
      let ok;
      if(always){ok=await saveRule(merchant,tagId,displayName);
        // Rule matching is phrase-based; tag any grouped rows it did not cover.
        const left=group.rows.filter(r=>transactions.find(t=>t.id===r.id)?.tagId==='uncategorised').map(r=>r.id);if(ok&&left.length)ok=await window.veloquidLedgerCommand({action:'transaction.tags',ids:left,tagId});}
      else ok=await window.veloquidLedgerCommand({action:'transaction.tags',ids:group.rows.map(r=>r.id),tagId});
      if(ok)message=`Tagged ${group.merchant}${always?' and saved a rule':''}.`;
    }catch(e){error=e.message||'Unable to tag these entries';}finally{busy=false;if(page==='quicktag')render();}})();
  },true);
  // Rule suggestions: when an entry changes from Uncategorised to a tag by a
  // manual choice, offer to always tag that merchant (and its other matches).
  let seen=null,suggestion=null;
  async function saveRule(merchant,tagId,displayName=''){const snap=await ws().request('/api/tag-rules?merchant='+encodeURIComponent(merchant));const existing=snap.rules.find(r=>normal(r.merchant)===normal(merchant));const ok=await window.veloquidConnectedCommand('tagrules','/api/tag-rules',{action:'save',id:existing?.id??null,version:snap.version,ledgerVersion:snap.ledgerVersion,merchant,tagId,enabled:true,displayName,applyExisting:true},()=>window.veloquidLedgerRefresh?.());if(ok){await window.veloquidLedgerRefresh?.();await window.veloquidPreferencesRefresh?.();}return ok;}
  window.veloquidSaveRule=saveRule;window.veloquidQuickTagCount=()=>transactions.filter(eligible).length;
  function track(){const now=new Map(transactions.map(t=>[t.id,t]));if(seen){for(const t of now.values()){const before=seen.get(t.id);if(before&&before.tagId==='uncategorised'&&t.tagId!=='uncategorised'&&t.manualTag&&!t.transferId&&!t.bankMovement){const merchant=merchantOf(t.name);if(merchant.length>=2&&!isRef(merchant)&&!(suggestion&&suggestion.dismissed===normal(merchant)))suggestion={merchant,tagId:t.tagId,others:transactions.filter(o=>o.id!==t.id&&eligible(o)&&normal(merchantOf(o.name))===normal(merchant)).length};}}}seen=new Map([...now].map(([id,t])=>[id,{tagId:t.tagId}]));}
  window.addEventListener('click',event=>{const target=event.target.closest?.('[data-rule-suggest]');if(!target||!suggestion)return;event.preventDefault();event.stopImmediatePropagation();const s=suggestion;suggestion=null;
    if(target.dataset.ruleSuggest==='no'){suggestion={dismissed:normal(s.merchant)};render();return;}
    void saveRule(s.merchant,s.tagId).then(ok=>{if(ok)toast(`Saved: always tag ${s.merchant}.`);}).catch(e=>toast(e.message||'Unable to save rule'));},true);
  const previous=render;render=function(){previous();track();
    if(suggestion&&!suggestion.dismissed&&['transactions','transactiondetail','dashboard','quicktag'].includes(page)&&!document.querySelector('[data-rule-suggestion]')){const tag=tagItems.find(t=>t.id===suggestion.tagId);if(tag)document.querySelector('#main')?.insertAdjacentHTML('afterbegin',`<div class="offline-info" data-rule-suggestion><p>Always tag “${esc(suggestion.merchant)}” as ${esc(tag.name)}${suggestion.others?` (and ${suggestion.others} more uncategorised now)`:''}?</p><button class="source-action" data-rule-suggest="yes">Always tag</button> <button class="quiet" data-rule-suggest="no">No thanks</button></div>`);}
    if(['transactions','tags'].includes(page)&&!document.querySelector('[data-quick-tag-link]')){const count=transactions.filter(eligible).length;if(count)document.querySelector('#main')?.insertAdjacentHTML('afterbegin',`<a class="source-action" data-quick-tag-link href="#quicktag">Sort ${count} uncategorised</a>`);}
  };
})();
