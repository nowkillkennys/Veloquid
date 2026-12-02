"use strict";
(() => {
  const ws=()=>window.veloquidWorkspace;
  const cash=value=>{const n=BigInt(value),a=n<0n?-n:n;return `${n<0n?'-':''}£${(a/100n).toLocaleString('en-GB')}.${String(a%100n).padStart(2,'0')}`;};
  let owner='',epoch=0,status=null,selectedId='',discovery=null,preview=null,bundle=null,busy=false,error='',message='',returned=false,pending=null;
  const pendingStore=()=>`veloquid-monzo-command:${owner}`;
  const connection=()=>status?.connections.find(c=>c.id===selectedId)||status?.connections.find(c=>c.phase==='connected')||status?.connections.find(c=>c.phase==='awaiting_approval')||status?.connections.at(-1);
  const button=(action,label,extra='')=>`<button class="source-action" data-monzo-action="${action}" ${busy?'disabled':''} ${extra}>${esc(label)}</button>`;
  const options=choice=>(discovery?.accounts||[]).filter(a=>a.kind===(choice.kind==='current'?'current':'savings')&&!(discovery?.choices||[]).some(c=>c.accountId===a.id)).map(a=>`<option value="${esc(a.id)}">Match ${esc(a.name)} (existing account)</option>`).join('');
  function updateConnection(value){if(!value)return;status??={ready:true,configured:true,connections:[]};status.connections=status.connections.filter(c=>c.id!==value.id).concat(value);selectedId=value.id;if(discovery)discovery.connection=value;}
  async function accountsRefresh(){const expected=owner,generation=epoch,value=await ws().request('/api/accounts');if(owner===expected&&epoch===generation&&ws().owner===expected)window.veloquidAccountsHydrate(value.accounts);}
  window.veloquidMonzoStatus=()=>status;window.veloquidMonzoRefreshStatus=()=>refresh();
  async function refresh(){const expected=owner,generation=epoch,value=await ws().request('/api/monzo/status');if(owner===expected&&epoch===generation&&ws().owner===expected)status=value;}
  async function task(action){if(busy||!owner)return;const expected=owner,generation=epoch;busy=true;error='';message='';if(page==='monzodirect')render();try{await ws().checkSession();if(owner!==expected||epoch!==generation||ws().owner!==expected)return;await action(()=>owner===expected&&epoch===generation&&ws().owner===expected);}catch(e){if(owner===expected&&epoch===generation){error=e.message||'Monzo request failed. Reload and try again.';try{await refresh();}catch{}if(e.status===409){discovery=preview=bundle=null;}}}finally{if(owner===expected&&epoch===generation){busy=false;if(['monzodirect','accounts','accountdetail'].includes(page))render();}}}
  async function post(action,body){return ws().request('/api/monzo/'+action,{method:'POST',body:JSON.stringify(body)});}
  async function save(action,body){
    if(pending&&JSON.stringify(pending.body)!==JSON.stringify(body))throw Error('Retry the pending save before making another change.');
    pending??={key:crypto.randomUUID(),action,body};localStorage.setItem(pendingStore(),pending.key);
    let result;try{result=await ws().request('/api/monzo/'+pending.action,{method:'POST',headers:{'Idempotency-Key':pending.key},body:JSON.stringify(pending.body)});}catch(error){if([400,403,409,413,415,422].includes(error.status)){pending=null;localStorage.removeItem(pendingStore());}throw error;}
    pending=null;localStorage.removeItem(pendingStore());return result;
  }
  const ago=iso=>{const t=Date.parse(iso);if(!iso||Number.isNaN(t))return 'not yet';const s=Math.round((Date.now()-t)/1000);if(s<60)return 'just now';if(s<3600)return Math.round(s/60)+' min ago';if(s<86400)return Math.round(s/3600)+' h ago';return new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});};
  window.veloquidAgo=ago;
  function screen(){
    const c=connection();let html=`<div class="detail-content"><h2>${c?.phase==='connected'?'Monzo':'Connect Monzo directly'}</h2><p>Read-only access for your own Monzo account. Your password stays with Monzo. Nothing goes to AI automatically.</p><p role="status">${esc(error||message||(busy?'Working…':''))}</p>`;
    if(!status?.ready)html+=`<div class="detail-line"><span>Connection status</span><strong>Not configured</strong></div><p>Private server setup is required before authorisation. The callback must match your confidential Monzo developer client.</p>${button('status','Check setup')}`;
    else{
      if(status.connections.length>1)html+=`<label>Connection<select id="monzo-select">${status.connections.map(row=>`<option value="${esc(row.id)}" ${row.id===c?.id?'selected':''}>${esc(row.phase.replaceAll('_',' '))} · ${esc(row.updatedAt.slice(0,10))}</option>`).join('')}</select></label>`;
      html+=`<div class="detail-line"><span>Connection status</span><strong>${esc(c?.phase.replaceAll('_',' ')||'Ready to authorise')}</strong></div>`;
      if(returned)html+=`${button('complete','Finish Monzo return')}<p>This verifies the return against your original Veloquid sign-in. It does not import anything.</p>`;
      if(!c||['disconnected','reconnect','revocation_uncertain'].includes(c.phase))html+=button('start','Authorise with Monzo');
      if(c?.phase==='awaiting_approval')html+=`<p>Approve access in the Monzo app, then return here.</p>${button('approval','Check app approval')}`;
      if(c?.phase==='connected'&&c.sync){html+=`<div class="detail-line"><span>Last sync</span><strong>${esc(ago(c.sync.lastSuccessAt))} · auto-sync ${c.sync.enabled?'on':'off'}</strong></div>${c.sync.error?`<p role="alert">Attention required: ${esc(c.sync.error==='permission'?'Monzo needs you to re-approve access (this happens roughly every 90 days). Use Authorise with Monzo, then approve in the Monzo app.':c.sync.error==='rate_limit'?'Monzo asked us to slow down; sync will retry later.':c.sync.error==='review_required'?'Some changes need your review. Open More options → Review accounts & import.':c.sync.error.replaceAll('_',' '))}</p>`:''}${c.sync.error==='permission'?button('start','Authorise with Monzo'):''}${button('sync','Sync now')}<details class="monzo-more"><summary>More options</summary>${button('discover','Review accounts & import')}${button('categorise','Categorise and name existing entries')}${button('toggle-auto',c.sync.enabled?'Turn auto-sync off':'Turn auto-sync on')}${button('disconnect','Disconnect Monzo')}<p>Auto-sync runs about every 15 minutes while Veloquid is open and signed in. Nothing is sent to AI.</p></details>`;}
      else if(c?.phase==='connected'){html+=`${button('discover','Finish account import')}<p>Review accounts, available balances and recent transactions together, then confirm once.</p>`;}
      if(c&&!['disconnected'].includes(c.phase)&&!(c.phase==='connected'&&c.sync))html+=button('disconnect',c.phase==='revocation_uncertain'?'Retry Monzo revocation':'Disconnect Monzo');
      if(c?.phase==='revocation_uncertain')html+='<p>Local reads and imports are stopped. Monzo revocation is unconfirmed; remove Veloquid’s access in Monzo if needed.</p>';
    }
    if(discovery&&c?.id===discovery.connection.id&&c.phase==='connected'&&!bundle){
      html+='<hr><h3>Choose accounts and pots</h3><form id="monzo-combined-select-form">';
      for(const choice of discovery.choices){const linked=discovery.accounts.find(a=>a.id===choice.accountId),parent=discovery.choices.find(r=>r.choiceId===choice.parentChoiceId),disabled=choice.disabled||Boolean(choice.accountId&&!linked);html+=`<fieldset style="margin-left:${parent?'16':'0'}px"><legend>${esc(choice.name)}${parent?' · Pot of '+esc(parent.name):''}</legend><p>${esc(cash(choice.availableMinor))} · Available ${disabled?'· Unavailable / requires review':''}</p>${disabled?'':`<label><input type="checkbox" name="choice" value="${esc(choice.choiceId)}" checked> Include this account</label><label>Name<input name="name:${esc(choice.choiceId)}" value="${esc(linked?.name||choice.name)}" maxlength="80" ${linked?'readonly':''}></label><label>Save to<select name="target:${esc(choice.choiceId)}">${linked?`<option value="${esc(linked.id)}">Linked: ${esc(linked.name)}</option>`:`<option value="">Create new account with retrieved balance</option>${options(choice)}`}</select></label>`}</fieldset>`;}
      html+=`<label>Recent transactions<select name="days"><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="7">Last 7 days</option></select></label><button class="source-action" ${busy?'disabled':''}>Review accounts, balances and transactions</button></form>`;
    }
    if(bundle&&c?.id===bundle.connection.id&&c.phase==='connected'){
      html+='<hr><h3>Confirm combined import</h3><p>One confirmation saves these account links, available balances and selected booked transactions. Main balances exclude pots. Pending transactions do not post twice.</p><form id="monzo-combined-confirm-form">';
      for(const account of bundle.accounts)html+=`<div class="detail-line"><span>${esc(account.name)}${account.parentChoiceId?' · Pot':''}${account.newAccount?' · New account':''}</span><strong>${esc(cash(account.availableMinor))}</strong></div><p>Available · ${esc(account.observedAt)}</p>`;
      html+=`<h3>Recent history · ${esc(String(bundle.days))} days</h3><p>Review internal movements and their spending-report exclusions. Existing classifications are preserved.</p>`;
      for(const row of bundle.rows)html+=`<fieldset><legend>${esc(row.date)} · ${esc(row.description)}</legend><p>${esc(cash(row.amountMinor))} · ${esc(row.status)}${row.needsClassification?' · Check movement classification':''}</p>${row.status==='booked'?`<label><input type="checkbox" name="row" value="${esc(row.rowId)}" checked> Include entry</label><label><input type="checkbox" name="exclude:${esc(row.rowId)}" ${row.excludeFromReports?'checked':''}> Exclude from spending reports (for example internal pot movement)</label>`:''}</fieldset>`;
      html+=`<label><input type="checkbox" name="automatic" ${c.sync?.enabled!==false?'checked':''}> Keep these linked accounts updated every 15 minutes while Veloquid is open and visible. Conflicts will ask for review.</label><label><input type="checkbox" name="categorise-existing" ${c.sync?"":"checked"}> Also use Monzo categories for saved entries that are still Uncategorised (manual and rule tags are kept)</label><label><input type="checkbox" name="combined" required> I reviewed these balances and transactions and understand existing demo data may share the reports.</label><button class="source-action" ${busy?'disabled':''}>Confirm and import everything</button></form>${button('cancel-review','Back to account selection')}`;
    }
    if(pending)html+=button('retry','Retry pending save');
    return html+(c?.phase==='connected'&&c.sync?`<hr><a class="quiet" href="#bankstart">Back to Add account</a></div>`:`<hr><button class="source-action" data-monzo-manual>Add Monzo manually for now</button><a class="quiet" href="#bankstart">Back to Add account</a></div>`);
  }
  featurePages.monzodirect=screen;
  window.addEventListener('click',event=>{const target=event.target.closest?.('[data-monzo-action]');if(!target)return;event.preventDefault();event.stopImmediatePropagation();const action=target.dataset.monzoAction;if(target.dataset.connectionId)selectedId=target.dataset.connectionId;void task(async valid=>{
    if(action==='manage'){flowGo('monzodirect');return;}
    if(action==='manage-manual'){flowGo('addaccount');return;}
    if(action==='cancel-review'){bundle=null;return;}
    if(action==='status'){await refresh();return;}
    if(action==='start'){const result=await post('start',{});if(valid()){const url=new URL(result.authorizationUrl);if(url.origin!=='https://auth.monzo.com')throw Error('Unexpected Monzo destination');location.assign(url.href);}return;}
    if(action==='complete'){const result=await post('complete',{});if(valid()){returned=false;updateConnection(result);}return;}
    const c=connection();if(!c)throw Error('Choose a Monzo connection first');
    if(action==='retry'){if(!pending)throw Error('No pending draft. Reload to review saved state.');const result=await save(pending.action,pending.body);if(valid()){updateConnection(result.connection);preview=discovery=null;await accountsRefresh();message='Save confirmed. Discover accounts again to continue.';}return;}
    if(action==='sync'||action==='account-sync'){const result=await post('refresh',{id:c.id,automatic:false});if(valid()){if(result.connection)updateConnection(result.connection);await refresh();await window.veloquidLedgerRefresh?.();message=result.needsReview?'Some updates need review. Choose accounts / review import to continue.':result.skipped?'Refresh is not due yet. Please wait before trying again.':'Accounts, balances and transactions refreshed.';discovery=preview=bundle=null;}return;}
    if(action==='categorise'){if(!confirm('Refresh from Monzo, use Monzo\u2019s categories for saved entries that are still Uncategorised, and show payee names for bank transfers that still show only a reference? Only entries in the linked history window change. Manual tags, merchant-rule tags, transfers and pot movements are kept. Take a backup first if you have not recently.'))return;const result=await post('refresh',{id:c.id,automatic:false,categoriseExisting:true});if(valid()){if(result.connection)updateConnection(result.connection);await refresh();await window.veloquidLedgerRefresh?.();await window.veloquidPreferencesRefresh?.();message=result.needsReview?'Some updates need review first. Choose accounts / review import, and tick the categorise option before confirming.':result.skipped?'Refresh is not due yet. Please wait before trying again.':`Categorised ${Number(result.categorised||0)} existing entries and named ${Number(result.named||0)} payees from Monzo.`;discovery=preview=bundle=null;}return;}
    if(action==='toggle-auto'){const result=await post('auto-refresh',{id:c.id,enabled:!c.sync.enabled});if(valid())updateConnection(result);return;}
    if(action==='approval'||action==='disconnect'){const result=await post(action,{id:c.id,version:c.version});if(valid()){updateConnection(result);discovery=preview=bundle=null;}return;}
    if(action==='discover'){const result=await post('discover',{id:c.id,version:c.version});if(valid()){discovery=result;preview=bundle=null;updateConnection(result.connection);}return;}
    if(action==='balance'){
      const choice=discovery?.choices.find(row=>row.choiceId===target.dataset.choice),account=discovery?.accounts.find(row=>row.id===choice?.accountId);if(!choice||!account)throw Error('Account changed. Discover again.');
      if(!confirm(`Replace ${account.name}’s saved balance with the available balance ${cash(choice.availableMinor)}, observed ${choice.observedAt}? Pending payments may already be included. This is separate from importing history.`))return;
      const result=await save('balance',{id:c.id,version:c.version,choiceId:choice.choiceId,accountVersion:account.version,observedAt:choice.observedAt,acknowledgeAvailable:true});if(valid()){updateConnection(result.connection);preview=discovery=null;await accountsRefresh();message='Available balance saved. Discover again to review more accounts.';}
    }
  });},true);
  window.addEventListener('submit',event=>{
    if(!['monzo-combined-select-form','monzo-combined-confirm-form'].includes(event.target.id))return;event.preventDefault();event.stopImmediatePropagation();const form=event.target,values=new FormData(form),c=connection();if(!c)return;let body,action;
    if(form.id==='monzo-combined-select-form'){action='combined';body={id:c.id,version:c.version,days:Number(values.get('days')),selections:values.getAll('choice').map(choiceId=>{const accountId=String(values.get('target:'+choiceId)||''),account=discovery.accounts.find(a=>a.id===accountId);return {choiceId,accountId:accountId||null,accountVersion:account?.version??null,name:String(values.get('name:'+choiceId)||'')};})};}
    else{if(!values.has('combined')||!bundle)return;action='confirm';body={id:c.id,version:bundle.connection.version,previewId:bundle.previewId,digest:bundle.digest,autoRefresh:values.has('automatic'),...(values.has('categorise-existing')?{applyCategoriesToExisting:true}:{}),acknowledgeCombined:true,rows:values.getAll('row').map(rowId=>({rowId,excludeFromReports:values.has('exclude:'+rowId)}))};}
    void task(async valid=>{const result=action==='combined'?await post(action,body):await save(action,body);if(!valid())return;updateConnection(result.connection);if(action==='combined')bundle=result;else{bundle=discovery=preview=bundle=null;await window.veloquidLedgerRefresh?.();await accountsRefresh();message='Accounts, available balances and booked transactions saved together.';}});
  },true);
  window.addEventListener('submit',event=>{const form=event.target;if(!['monzo-map-form','monzo-review-form','monzo-history-form'].includes(form.id))return;event.preventDefault();event.stopImmediatePropagation();const values=new FormData(form),c=connection();if(!c)return;
    // Capture the complete reviewed draft before a busy render replaces the form.
    let action,body;
    if(form.id==='monzo-map-form'){if(!values.has('combined'))return;action='import';body={action:'map',id:c.id,version:c.version,acknowledgeCombined:true,choices:values.getAll('map').map(choiceId=>{const accountId=String(values.get('target:'+choiceId)||''),account=discovery.accounts.find(a=>a.id===accountId);return {choiceId,name:String(values.get('name:'+choiceId)||''),accountId:accountId||null,accountVersion:account?.version??null};})};}
    else if(form.id==='monzo-review-form'){action='review';body={id:c.id,version:c.version,days:Number(values.get('days')),choices:values.getAll('choice')};}
    else{if(!values.has('combined')||!preview)return;action='import';body={action:'history',id:c.id,version:c.version,previewId:preview.previewId,digest:preview.digest,acknowledgeCombined:true,rows:values.getAll('row').map(rowId=>({rowId,excludeFromReports:values.has('exclude:'+rowId)}))};}
    void task(async valid=>{const result=action==='review'?await post(action,body):await save(action,body);if(!valid())return;updateConnection(result.connection);if(action==='review')preview=result;else{discovery=preview=bundle=null;await accountsRefresh();message=body.action==='map'?'Account links saved with zero starting balances. Discover again to review balances or history.':'Selected booked history saved without changing balances.';}});
  },true);
  window.addEventListener('change',event=>{if(event.target.id==='monzo-select'){selectedId=event.target.value;discovery=preview=bundle=null;render();}});
  window.addEventListener('hashchange',()=>{if(page!=='monzodirect'){discovery=preview=bundle=null;}if(page==='monzodirect'&&owner&&!busy)void task(()=>refresh());});
  window.addEventListener('pagehide',()=>{epoch++;owner='';status=discovery=preview=bundle=pending=null;});
  const mount=window.veloquidUiMount;window.veloquidUiMount=async bootstrap=>{epoch++;owner=bootstrap.user.id;status=discovery=preview=bundle=pending=null;busy=false;error=message='';selectedId='';returned=new URLSearchParams(location.search).has('monzo_return');if(returned){const url=new URL(location.href);url.searchParams.delete('monzo_return');history.replaceState(history.state,'',url.pathname+url.search+url.hash);}await mount(bootstrap);await task(async valid=>{await refresh();if(!valid())return;if(returned&&status?.ready){const result=await post('complete',{});if(!valid())return;returned=false;updateConnection(result);}const key=localStorage.getItem(pendingStore());if(key){const result=await ws().request('/api/accounts?command='+encodeURIComponent(key));localStorage.removeItem(pendingStore());message=result.receipt?'The previous save was confirmed. Discover to review current state.':'No completed receipt found. Discover and review current state before saving again.';}});};
  // Guided connect: while waiting for in-app approval, check automatically (up
  // to ~3 minutes); once approved with no import yet, load account choices and
  // preview them. Saving still needs the user's single confirmation.
  let guideTries=0;
  if(typeof window.setInterval==='function')window.setInterval(()=>{
    if(page!=='monzodirect'||busy||!owner||document.visibilityState!=='visible')return;const c=connection();if(!c)return;
    if(c.phase==='awaiting_approval'&&guideTries<36){guideTries++;document.querySelector('[data-monzo-action="approval"]')?.click();return;}
    if(c.phase==='connected'&&!c.sync&&!discovery&&!bundle&&guideTries<40){guideTries++;document.querySelector('[data-monzo-action="discover"]')?.click();return;}
    if(c.phase==='connected'&&!c.sync&&discovery&&!bundle&&!discovery.autoSubmitted){discovery.autoSubmitted=true;document.getElementById('monzo-combined-select-form')?.requestSubmit();}
  },5000);
  let autoRunning=false;
  async function automaticRefresh(){
    if(autoRunning||busy||document.querySelector('#feature-dialog[open]')||document.activeElement?.closest?.('form')||(page==='monzodirect'&&(bundle||discovery))||!owner||document.visibilityState!=='visible'||!status?.ready)return;
    const due=status.connections.find(c=>c.phase==='connected'&&c.sync?.enabled&&!['review_required','permission'].includes(c.sync.error)&&c.sync.nextAttemptAt&&Date.parse(c.sync.nextAttemptAt)<=Date.now());if(!due)return;
    const expected=owner,generation=epoch;autoRunning=true;
    try{const result=await ws().request('/api/monzo/refresh',{method:'POST',headers:{'X-Veloquid-Background':'true'},body:JSON.stringify({id:due.id,automatic:true})});if(owner!==expected||epoch!==generation||ws().owner!==expected)return;if(result.connection)updateConnection(result.connection);const value=await ws().request('/api/monzo/status',{headers:{'X-Veloquid-Background':'true'}});if(owner!==expected||epoch!==generation)return;status=value;if(result.updated)await window.veloquidLedgerRefresh?.({background:true});if(owner!==expected||epoch!==generation||ws().owner!==expected)return;if(['monzodirect','dashboard','accounts','accountdetail','transactions','budgets','quickview'].includes(page)&&!document.activeElement?.matches?.('input,select,textarea,[contenteditable]')&&!document.querySelector('#feature-dialog[open]'))render();}
    catch(e){if(owner===expected&&epoch===generation){try{const value=await ws().request('/api/monzo/status',{headers:{'X-Veloquid-Background':'true'}});if(owner===expected&&epoch===generation)status=value;}catch{}if(page==='monzodirect'){error=e.message;render();}}}
    finally{autoRunning=false;}
  }
  if(typeof window.setInterval==='function'){window.setInterval(()=>{void automaticRefresh();},60000);window.addEventListener('focus',()=>{void automaticRefresh();});window.addEventListener('visibilitychange',()=>{void automaticRefresh();});}
  const before=render;render=function(){before();
    const footer=document.querySelector('.reference-note > span');if(footer)footer.textContent=status?.connections.some(c=>c.phase==='connected')?'Veloquid · Saved workspace · Monzo connected':'Veloquid · Saved workspace';
    if(page==='accountdetail'){
      const linked=status?.connections.find(c=>c.accountIds?.includes(selectedAccountId)&&!['disconnected','revocation_uncertain'].includes(c.phase));
      const detailNotice=document.querySelector('#main .offline-info');if(detailNotice&&(error||message))detailNotice.textContent=error||message;
      const banner=document.querySelector('#main .account-detail-banner');if(banner)banner.textContent=linked?'Monzo linked · '+(linked.sync?.lastSuccessAt?'Last refreshed '+ago(linked.sync.lastSuccessAt):'Combined import not yet confirmed'):'Manual account · No active bank feed';
      const controls=[...document.querySelectorAll('#main .account-actions button')],refreshButton=controls.find(b=>b.textContent.startsWith('Refresh account')),credentials=controls.find(b=>b.textContent.startsWith('Update credentials'));
      if(refreshButton){refreshButton.textContent=linked?(linked.sync?'Sync now':'Finish Monzo import'):'Refresh requires a connected bank account';refreshButton.disabled=!linked||busy;if(linked){refreshButton.dataset.monzoAction=linked.sync?'account-sync':'manage';refreshButton.dataset.connectionId=linked.id;}}
      if(credentials){credentials.textContent=linked?'Manage / reconnect Monzo':'Connect a bank account';credentials.disabled=busy;credentials.dataset.monzoAction=linked?'manage':'manage-manual';if(linked)credentials.dataset.connectionId=linked.id;}
    }
    if(page==='accountdetail'&&!document.querySelector('[data-pot-activity]')){
      const pot=accounts.find(a=>a.id===selectedAccountId&&a.parentAccountId),content=document.querySelector('#main');
      if(pot&&content){const rows=transactions.filter(t=>t.bankMovement?.potAccountId===pot.id).sort((a,b)=>b.date.localeCompare(a.date)),parent=accounts.find(a=>a.id===pot.parentAccountId)?.name||'current account';
        // A movement out of the current account is money into the pot, so the sign is flipped.
        const month=new Date().toISOString().slice(0,7),inMonth=rows.filter(t=>t.date.startsWith(month)),added=inMonth.filter(t=>t.amount<0).reduce((s,t)=>s-t.amount,0),taken=inMonth.filter(t=>t.amount>0).reduce((s,t)=>s+t.amount,0);
        content.insertAdjacentHTML('beforeend',`<div class="detail-content" data-pot-activity><h3>Pot activity</h3><p>Built from ${esc(parent)} movements, so nothing is counted twice. This month: ${esc(money(added))} added, ${esc(money(taken))} taken out.</p>${rows.length?rows.slice(0,30).map(t=>`<div class="detail-line"><span>${esc(t.date)} · ${t.amount<0?'Added from '+esc(parent):window.veloquidPaidFrom?.(t)?'Paid '+esc(window.veloquidPaidFrom(t).name):'Moved to '+esc(parent)}</span><strong>${t.amount<0?'+':'−'}${esc(money(Math.abs(t.amount)))}</strong></div>`).join(''):'<p>No pot movements in the saved Monzo history yet.</p>'}${rows.length>30?`<p>Showing the latest 30 of ${rows.length}.</p>`:''}</div>`);}
    }
    if(page==='accounts'){
    const nodes=[...document.querySelectorAll('.source-account-list [data-account-details]')];
    for(const account of accounts){const node=nodes.find(n=>n.dataset.accountDetails===account.id);if(!node)continue;
      if(account.parentAccountId){const parent=accounts.find(a=>a.id===account.parentAccountId),parentNode=nodes.find(n=>n.dataset.accountDetails===account.parentAccountId);if(parentNode){let last=parentNode;while(last.nextElementSibling?.dataset?.potOf===account.parentAccountId)last=last.nextElementSibling;last.after(node);node.dataset.potOf=account.parentAccountId;node.style.marginLeft='16px';node.style.width='calc(100% - 16px)';}const note=document.createElement('small');note.textContent=parent?'Pot of '+parent.name:'Associated parent account is unavailable';node.querySelector('div')?.append(note);}
      if(!account.parentAccountId&&accounts.some(a=>a.parentAccountId===account.id)){const group=[account,...accounts.filter(a=>a.parentAccountId===account.id)],total=group.reduce((s,a)=>s+BigInt(a.signedMinor||'0'),0n),note=document.createElement('small');note.textContent=`With ${group.length-1} pot${group.length===2?'':'s'}: ${money(Number(total)/100)} in total`;node.querySelector('div')?.append(note);}
      if(account.balanceType==='available'){const note=document.createElement('small');note.textContent='Available · updated '+ago(account.balanceObservedAt);node.querySelector('div')?.append(note);}
    }
  }};
})();
