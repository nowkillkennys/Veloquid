"use strict";
(() => {
  const ws=()=>window.veloquidWorkspace;
  const cash=value=>{const n=BigInt(value),a=n<0n?-n:n;return `${n<0n?'-':''}£${(a/100n).toLocaleString('en-GB')}.${String(a%100n).padStart(2,'0')}`;};
  let owner='',epoch=0,status=null,selectedId='',discovery=null,preview=null,busy=false,error='',message='',returned=false,pending=null;
  const pendingStore=()=>`veloquid-monzo-command:${owner}`;
  const connection=()=>status?.connections.find(c=>c.id===selectedId)||status?.connections.find(c=>c.phase==='connected')||status?.connections.find(c=>c.phase==='awaiting_approval')||status?.connections.at(-1);
  const button=(action,label,extra='')=>`<button class="source-action" data-monzo-action="${action}" ${busy?'disabled':''} ${extra}>${esc(label)}</button>`;
  const options=choice=>(discovery?.accounts||[]).filter(a=>a.kind===(choice.kind==='current'?'current':'savings')&&!(discovery?.choices||[]).some(c=>c.accountId===a.id)).map(a=>`<option value="${esc(a.id)}">Match ${esc(a.name)} (existing account)</option>`).join('');
  function updateConnection(value){if(!value)return;status??={ready:true,configured:true,connections:[]};status.connections=status.connections.filter(c=>c.id!==value.id).concat(value);selectedId=value.id;if(discovery)discovery.connection=value;}
  async function accountsRefresh(){const expected=owner,generation=epoch,value=await ws().request('/api/accounts');if(owner===expected&&epoch===generation&&ws().owner===expected)window.veloquidAccountsHydrate(value.accounts);}
  async function refresh(){const expected=owner,generation=epoch,value=await ws().request('/api/monzo/status');if(owner===expected&&epoch===generation&&ws().owner===expected)status=value;}
  async function task(action){if(busy||!owner)return;const expected=owner,generation=epoch;busy=true;error='';message='';if(page==='monzodirect')render();try{await ws().checkSession();if(owner!==expected||epoch!==generation||ws().owner!==expected)return;await action(()=>owner===expected&&epoch===generation&&ws().owner===expected);}catch(e){if(owner===expected&&epoch===generation){error=e.message||'Monzo request failed. Reload and try again.';try{await refresh();}catch{}if(e.status===409){discovery=preview=null;}}}finally{if(owner===expected&&epoch===generation){busy=false;if(page==='monzodirect')render();}}}
  async function post(action,body){return ws().request('/api/monzo/'+action,{method:'POST',body:JSON.stringify(body)});}
  async function save(action,body){
    if(pending&&JSON.stringify(pending.body)!==JSON.stringify(body))throw Error('Retry the pending save before making another change.');
    pending??={key:crypto.randomUUID(),action,body};localStorage.setItem(pendingStore(),pending.key);
    let result;try{result=await ws().request('/api/monzo/'+pending.action,{method:'POST',headers:{'Idempotency-Key':pending.key},body:JSON.stringify(pending.body)});}catch(error){if([400,403,409,413,415,422].includes(error.status)){pending=null;localStorage.removeItem(pendingStore());}throw error;}
    pending=null;localStorage.removeItem(pendingStore());return result;
  }
  function screen(){
    const c=connection();let html=`<div class="detail-content"><h2>Connect Monzo directly</h2><p>Read-only access for your own Monzo account. Your password stays with Monzo. Nothing goes to AI automatically.</p><p role="status">${esc(error||message||(busy?'Working…':''))}</p>`;
    if(!status?.ready)html+=`<div class="detail-line"><span>Connection status</span><strong>Not configured</strong></div><p>Private server setup is required before authorisation. The callback must match your confidential Monzo developer client.</p>${button('status','Check setup')}`;
    else{
      if(status.connections.length>1)html+=`<label>Connection<select id="monzo-select">${status.connections.map(row=>`<option value="${esc(row.id)}" ${row.id===c?.id?'selected':''}>${esc(row.phase.replaceAll('_',' '))} · ${esc(row.updatedAt.slice(0,10))}</option>`).join('')}</select></label>`;
      html+=`<div class="detail-line"><span>Connection status</span><strong>${esc(c?.phase.replaceAll('_',' ')||'Ready to authorise')}</strong></div>`;
      if(returned)html+=`${button('complete','Finish Monzo return')}<p>This verifies the return against your original Veloquid sign-in. It does not import anything.</p>`;
      if(!c||['disconnected','reconnect','revocation_uncertain'].includes(c.phase))html+=button('start','Authorise with Monzo');
      if(c?.phase==='awaiting_approval')html+=`<p>Approve access in the Monzo app, then return here.</p>${button('approval','Check app approval')}`;
      if(c?.phase==='connected')html+=`${button('discover','Discover / refresh accounts')}<p>Reading accounts will not change saved balances or transactions.</p>`;
      if(c&&!['disconnected'].includes(c.phase))html+=button('disconnect',c.phase==='revocation_uncertain'?'Retry Monzo revocation':'Disconnect Monzo');
      if(c?.phase==='revocation_uncertain')html+='<p>Local reads and imports are stopped. Monzo revocation is unconfirmed; remove Veloquid’s access in Monzo if needed.</p>';
    }
    if(discovery&&c?.id===discovery.connection.id&&c.phase==='connected'){
      html+='<hr><h3>Accounts and pots</h3><p>Current available balance excludes pots. Each pot is shown separately. Unsupported or missing products require review.</p><form id="monzo-map-form">';
      for(const choice of discovery.choices){const parent=discovery.choices.find(r=>r.choiceId===choice.parentChoiceId);html+=`<fieldset style="margin-left:${parent?'16':'0'}px"><legend>${esc(choice.name)}${parent?' · Pot of '+esc(parent.name):''}</legend><p>${esc(choice.currency)} ${esc(cash(choice.availableMinor))} · Available · ${esc(choice.observedAt)}${choice.disabled?' · Unavailable / unsupported':''}</p>`;
        if(choice.accountId)html+=`<p>Linked to ${esc(discovery.accounts.find(a=>a.id===choice.accountId)?.name||'a missing local account — review required')}</p>${!choice.disabled?button('balance','Review available balance',`data-choice="${esc(choice.choiceId)}"`):''}`;
        else if(!choice.disabled)html+=`<label><input type="checkbox" name="map" value="${esc(choice.choiceId)}"> Add / match this account</label><label>Name<input name="name:${esc(choice.choiceId)}" value="${esc(choice.name)}" maxlength="80"></label><label>Save to<select name="target:${esc(choice.choiceId)}"><option value="">Create new account (starting balance £0.00)</option>${options(choice)}</select></label>`;
        html+='</fieldset>';
      }
      html+='<p>Existing saved records may be demo data. Importing real data here combines them in reports. A separate real-data workspace is recommended.</p><label><input type="checkbox" name="combined" required> I understand this workspace may combine demo and real data.</label><button class="source-action" '+(busy?'disabled':'')+'>Save selected account links</button></form>';
      const currents=discovery.choices.filter(choice=>choice.kind==='current'&&choice.accountId&&!choice.disabled);
      if(currents.length)html+=`<form id="monzo-review-form"><h3>Review recent history</h3><p>Dates use UTC. Pots are not separate transaction feeds. Review internal pot movements before including them in spending reports.</p>${currents.map(choice=>`<label><input type="checkbox" name="choice" value="${esc(choice.choiceId)}" checked> ${esc(choice.name)}</label>`).join('')}<label>Range<select name="days"><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="7">Last 7 days</option></select></label><button class="source-action" ${busy?'disabled':''}>Preview history</button></form>`;
    }
    if(preview&&c?.id===preview.connection.id&&c.phase==='connected'){
      html+=`<hr><h3>Review history before saving</h3><p>${esc(preview.range.from)} to ${esc(preview.range.to)}. Only selected booked entries save; balances stay unchanged. Pending, declined and unclear entries are review only.</p><form id="monzo-history-form">`;
      for(const row of preview.rows)html+=`<fieldset><legend>${esc(row.date)} · ${esc(row.description)}</legend><p>${esc(cash(row.amountMinor))} · ${esc(row.status)}</p>${row.status==='booked'?`<label><input type="checkbox" name="row" value="${esc(row.rowId)}" checked> Import entry</label><label><input type="checkbox" name="exclude:${esc(row.rowId)}" ${row.excludeFromReports?'checked':''}> Exclude from spending reports (for example an internal pot movement)</label>`:''}</fieldset>`;
      html+=`<label><input name="combined" type="checkbox" required> I reviewed the selected entries and understand existing demo data can affect reports.</label><button class="source-action" ${busy?'disabled':''}>Import selected booked history</button></form>`;
    }
    if(pending)html+=button('retry','Retry pending save');
    return html+`<hr><button class="source-action" data-monzo-manual>Add Monzo manually for now</button><a class="quiet" href="#addaccount">Back to institutions</a></div>`;
  }
  featurePages.monzodirect=screen;
  window.addEventListener('click',event=>{const target=event.target.closest?.('[data-monzo-action]');if(!target)return;event.preventDefault();event.stopImmediatePropagation();const action=target.dataset.monzoAction;void task(async valid=>{
    if(action==='status'){await refresh();return;}
    if(action==='start'){const result=await post('start',{});if(valid()){const url=new URL(result.authorizationUrl);if(url.origin!=='https://auth.monzo.com')throw Error('Unexpected Monzo destination');location.assign(url.href);}return;}
    if(action==='complete'){const result=await post('complete',{});if(valid()){returned=false;updateConnection(result);}return;}
    const c=connection();if(!c)throw Error('Choose a Monzo connection first');
    if(action==='retry'){if(!pending)throw Error('No pending draft. Reload to review saved state.');const result=await save(pending.action,pending.body);if(valid()){updateConnection(result.connection);preview=discovery=null;await accountsRefresh();message='Save confirmed. Discover accounts again to continue.';}return;}
    if(action==='approval'||action==='disconnect'){const result=await post(action,{id:c.id,version:c.version});if(valid()){updateConnection(result);discovery=preview=null;}return;}
    if(action==='discover'){const result=await post('discover',{id:c.id,version:c.version});if(valid()){discovery=result;preview=null;updateConnection(result.connection);}return;}
    if(action==='balance'){
      const choice=discovery?.choices.find(row=>row.choiceId===target.dataset.choice),account=discovery?.accounts.find(row=>row.id===choice?.accountId);if(!choice||!account)throw Error('Account changed. Discover again.');
      if(!confirm(`Replace ${account.name}’s saved balance with the available balance ${cash(choice.availableMinor)}, observed ${choice.observedAt}? Pending payments may already be included. This is separate from importing history.`))return;
      const result=await save('balance',{id:c.id,version:c.version,choiceId:choice.choiceId,accountVersion:account.version,observedAt:choice.observedAt,acknowledgeAvailable:true});if(valid()){updateConnection(result.connection);preview=discovery=null;await accountsRefresh();message='Available balance saved. Discover again to review more accounts.';}
    }
  });},true);
  window.addEventListener('submit',event=>{const form=event.target;if(!['monzo-map-form','monzo-review-form','monzo-history-form'].includes(form.id))return;event.preventDefault();event.stopImmediatePropagation();const values=new FormData(form),c=connection();if(!c)return;
    // Capture the complete reviewed draft before a busy render replaces the form.
    let action,body;
    if(form.id==='monzo-map-form'){if(!values.has('combined'))return;action='import';body={action:'map',id:c.id,version:c.version,acknowledgeCombined:true,choices:values.getAll('map').map(choiceId=>{const accountId=String(values.get('target:'+choiceId)||''),account=discovery.accounts.find(a=>a.id===accountId);return {choiceId,name:String(values.get('name:'+choiceId)||''),accountId:accountId||null,accountVersion:account?.version??null};})};}
    else if(form.id==='monzo-review-form'){action='review';body={id:c.id,version:c.version,days:Number(values.get('days')),choices:values.getAll('choice')};}
    else{if(!values.has('combined')||!preview)return;action='import';body={action:'history',id:c.id,version:c.version,previewId:preview.previewId,digest:preview.digest,acknowledgeCombined:true,rows:values.getAll('row').map(rowId=>({rowId,excludeFromReports:values.has('exclude:'+rowId)}))};}
    void task(async valid=>{const result=action==='review'?await post(action,body):await save(action,body);if(!valid())return;updateConnection(result.connection);if(action==='review')preview=result;else{discovery=preview=null;await accountsRefresh();message=body.action==='map'?'Account links saved with zero starting balances. Discover again to review balances or history.':'Selected booked history saved without changing balances.';}});
  },true);
  window.addEventListener('change',event=>{if(event.target.id==='monzo-select'){selectedId=event.target.value;discovery=preview=null;render();}});
  window.addEventListener('hashchange',()=>{if(page==='monzodirect'&&owner&&!busy)void task(()=>refresh());});
  window.addEventListener('pagehide',()=>{epoch++;owner='';status=discovery=preview=pending=null;});
  const mount=window.veloquidUiMount;window.veloquidUiMount=async bootstrap=>{epoch++;owner=bootstrap.user.id;status=discovery=preview=pending=null;busy=false;error=message='';selectedId='';returned=new URLSearchParams(location.search).has('monzo_return');if(returned){const url=new URL(location.href);url.searchParams.delete('monzo_return');history.replaceState(history.state,'',url.pathname+url.search+url.hash);}await mount(bootstrap);if(page==='monzodirect')await task(async valid=>{await refresh();if(!valid())return;if(returned&&status?.ready){const result=await post('complete',{});if(!valid())return;returned=false;updateConnection(result);}const key=localStorage.getItem(pendingStore());if(key){const result=await ws().request('/api/accounts?command='+encodeURIComponent(key));localStorage.removeItem(pendingStore());message=result.receipt?'The previous save was confirmed. Discover to review current state.':'No completed receipt found. Discover and review current state before saving again.';}});};
  const before=render;render=function(){before();if(page==='accounts'){
    const nodes=[...document.querySelectorAll('.source-account-list [data-account-details]')];
    for(const account of accounts){const node=nodes.find(n=>n.dataset.accountDetails===account.id);if(!node)continue;
      if(account.parentAccountId){const parent=accounts.find(a=>a.id===account.parentAccountId),parentNode=nodes.find(n=>n.dataset.accountDetails===account.parentAccountId);if(parentNode){parentNode.after(node);node.style.marginLeft='16px';node.style.width='calc(100% - 16px)';}const note=document.createElement('small');note.textContent=parent?'Pot of '+parent.name:'Associated parent account is unavailable';node.querySelector('div')?.append(note);}
      if(account.balanceType==='available'){const note=document.createElement('small');note.textContent='Available · '+account.balanceObservedAt;node.querySelector('div')?.append(note);}
    }
  }};
})();
