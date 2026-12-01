"use strict";
// Full management flow, inert until the authenticated status endpoint enables it.
(() => {
  let rows=[], attempts=[], detail=null, busy=false, message="";
  const enabled=()=>window.veloquidBankingStatus?.providers.some(p=>p.enabled)===true;
  const cmd=body=>window.veloquidWorkspace.request("/api/banking/commands",{method:"POST",body:JSON.stringify(body),signal:AbortSignal.timeout(60000)});
  const statusText=s=>({awaiting_mapping:"Choose and match accounts",connected:"Connected",reconnect_required:"Reconnect required",disconnect_pending:"Disconnect pending",disconnected:"Disconnected"})[s]||"Needs review";
  async function refresh(id) {
    if(!enabled()) return;
    const owner=window.veloquidWorkspace.owner;
    const result=await window.veloquidWorkspace.request("/api/banking/connections",{signal:AbortSignal.timeout(8000)});
    if(window.veloquidWorkspace.owner!==owner) return;
    rows=result.connections;
    attempts=result.attempts||[];
    if(id) {
      const result=await window.veloquidWorkspace.request("/api/banking/connections?id="+encodeURIComponent(id),{signal:AbortSignal.timeout(8000)});
      if(window.veloquidWorkspace.owner!==owner) return;detail=result;
    }
  }
  async function working(work) {
    if(busy) return;busy=true;message="";render();
    try {await window.veloquidWorkspace.checkSession();await work();}
    catch(error){message=error.message||"Bank connection needs review.";}
    finally {busy=false;render();}
  }
  window.veloquidBankProviderChoices=()=>`<div class="detail-content"><h2>Connect a bank account</h2><p>Your bank or provider handles authorisation. Veloquid never asks for your bank password.</p>${(window.veloquidBankingStatus?.providers||[]).map(p=>`<button class="source-action" data-bank-start="${esc(p.id)}" ${!p.enabled||busy?"disabled":""}>${esc(p.name)}${p.enabled?"":" — awaiting setup"}</button>`).join("")}<a class="quiet" href="#bankconnections">Manage bank connections</a><button class="quiet" data-flow-method="manual">Add manually</button><button class="quiet" data-flow-method="statement">Import a statement</button>${message?`<p role="alert">${esc(message)}</p>`:""}</div>`;
  names.bankconnections=featureTitles.bankconnections=extraTitles.bankconnections="Bank connections";
  featurePages.bankconnections=()=>{
    if(!enabled())return `<div class="detail-content"><h2>Bank connections await setup</h2><p>Plaid and Enable Banking remain disabled while access, coverage and verification are pending.</p><a class="source-action" href="#bankstart">Add an account manually or import a statement</a></div>`;
    let html=`<div class="detail-content"><h2>Your bank connections</h2><button class="quiet" data-bank-refresh>Refresh connection status</button><p>Disconnecting stops imports and requests revocation. Saved history is retained.</p>${busy?'<p role="status">Working…</p>':""}${message?`<p role="alert">${esc(message)}</p>`:""}${rows.map(r=>`<button class="detail-line" data-bank-detail="${esc(r.id)}"><span>${esc(r.institutionLabel)}<small>${esc(statusText(r.state))}</small></span><b>›</b></button>`).join("")||"<p>No bank connections yet.</p>"}<a href="#bankhandoff" class="source-action">Add a connection</a></div>`;
    if(attempts.length)html+=`<section class="detail-content"><h3>Authorisation history</h3>${attempts.map(a=>`<div class="review-account"><strong>${esc(a.provider)} · ${esc(a.environment)}</strong><span>${esc(a.createdAt)}</span><p>${a.phase==="finished"?"Authorisation was saved. Review the connection below.":a.phase==="uncertain"||a.phase==="exchanging"?"Authorisation was interrupted or its outcome is uncertain. Review saved connections and the provider’s access/consent settings before starting again. Veloquid will not reuse the code automatically.":a.expired?"This attempt expired without confirmed completion. Check provider-side access if you approved consent.":"Authorisation has not completed. Finish the original bank page or let this attempt expire before starting another."}</p>${a.connectionId?`<button class="quiet" data-bank-detail="${esc(a.connectionId)}">Review saved connection</button>`:""}</div>`).join("")}<button class="quiet" data-bank-refresh>Refresh connection status</button></section>`;
    if(!detail)return html;
    const d=detail,c=d.connection;
    html+=`<div class="detail-content"><h3>${esc(c.institutionLabel)}</h3><p>${esc(statusText(c.state))} · ${esc(c.environment)}</p><p>Last successful sync: ${esc(c.lastSuccessfulSyncAt||"Never")}</p><p>Consent expires: ${esc(c.consentExpiresAt||"Not supplied — do not assume indefinite access")}</p>${d.job?`<p role="status">${esc(d.job.kind)}: ${esc(d.job.state)} ${esc(d.job.error||"")}</p>`:""}`;
    if(c.state==="awaiting_mapping")html+=`<button class="source-action" data-bank-discover="${esc(c.id)}" ${busy?"disabled":""}>Retrieve account choices</button><p>Match each selected bank account to an existing Veloquid account. To create a new one, use <a href="#bankstart">Add manual account</a>, then return here. Unselected accounts won't be imported.</p><form id="bank-mapping-form">${d.accounts.map(a=>`<label>${esc(a.name)} ${esc(a.maskedIdentification||"")} (${esc(a.currency)})</label><select name="${esc(a.choiceId)}"><option value="">Do not import</option>${accounts.map(b=>`<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("")}</select>`).join("")}<button class="source-action" ${busy||!d.accounts.length?"disabled":""}>Confirm matches</button></form>`;
    if(c.state==="connected")html+=`<button class="source-action" data-bank-sync="${esc(c.id)}" ${busy?"disabled":""}>Sync transactions</button><button class="quiet" data-bank-discover="${esc(c.id)}" ${busy?"disabled":""}>Refresh retrieved balances</button><p>Transactions import as history. Applying a retrieved current balance is a separate reviewed action. Provider data may be cached.</p>${d.accounts.filter(a=>a.accountId&&a.balance?.type==="current"&&a.kind!=="unknown").map(a=>`<div class="review-account"><strong>${esc(a.name)}</strong><span>${money(Number(a.balance.signedMinor)/100)}</span><small>Retrieved ${esc(a.balance.observedAt)}</small><button class="quiet" data-bank-balance="${esc(a.choiceId)}" ${busy?"disabled":""}>Review and apply this balance</button></div>`).join("")}`;
    if(c.state!=="disconnected")html+=`<button class="quiet" data-bank-disconnect="${esc(c.id)}" ${busy?"disabled":""}>Disconnect and retain history</button>`;
    if(d.job)html+=`<button class="quiet" data-bank-work="${esc(c.id)}" ${busy?"disabled":""}>Process queued work / retry</button>`;
    return html+"</div>";
  };
  window.addEventListener("click",event=>{
    const t=event.target instanceof Element?event.target.closest("button"):null;if(!t)return;
    const key=["bankStart","bankDetail","bankDiscover","bankSync","bankDisconnect","bankWork","bankBalance","bankRefresh"].find(k=>t.dataset[k]!==undefined);if(!key)return;
    event.preventDefault();event.stopImmediatePropagation();
    if(!enabled()){toast("Bank connection is not enabled.");return;}
    void working(async()=>{
      const id=t.dataset[key];
      if(key==="bankStart") {
        const environment=window.veloquidBankingStatus.environment;
        if(!["sandbox","production"].includes(environment))throw new Error("Provider environment is not configured.");
        const result=await cmd({action:"start",provider:id,environment});
        const url=new URL(result.provider==="plaid"?result.hostedLinkUrl:result.authorizationUrl);
        if(url.protocol!=="https:")throw new Error("Invalid authorisation destination.");
        location.assign(url.href);return;
      }
      if(key==="bankRefresh"){await refresh(detail?.connection.id);return;}
      if(key==="bankDetail"){await refresh(id);return;}
      if(key==="bankDiscover"){await cmd({action:"discover",id});await refresh(id);return;}
      if(key==="bankBalance") {
        const a=detail?.accounts.find(a=>a.choiceId===id),local=accounts.find(b=>b.id===a?.accountId);
        if(!a||!local)throw new Error("Reload the matched account.");
        if(!confirm(`Apply the retrieved balance ${money(Number(a.balance.signedMinor)/100)} to ${local.name}? Provider data may be cached. This replaces your recorded balance and anchors existing posted entries; imported history is not counted twice.`))return;
        await cmd({action:"balance",id:detail.connection.id,choiceId:id,accountVersion:local.version,runtimeVersion:detail.runtimeVersion});
        await window.veloquidLedgerRefresh();await refresh(detail.connection.id);return;
      }
      if(key==="bankDisconnect"&&!confirm("Disconnect this feed and request provider revocation? Saved history will be kept."))return;
      if(key!=="bankWork")await cmd({action:key==="bankDisconnect"?"disconnect":"sync",id});
      await cmd({action:"work",id});await window.veloquidLedgerRefresh();await refresh(id);
    });
  },true);
  window.addEventListener("submit",event=>{
    if(event.target.id!=="bank-mapping-form")return;event.preventDefault();event.stopImmediatePropagation();
    if(!detail||!enabled())return;
    void working(async()=>{
      const choices=[...new FormData(event.target)].filter(([,id])=>id).map(([choiceId,accountId])=>{
        const account=accounts.find(a=>a.id===accountId);if(!account)throw new Error("Reload your accounts before matching.");
        return {choiceId,accountId,accountVersion:account.version};
      });
      const id=detail.connection.id;
      await cmd({action:"map",id,runtimeVersion:detail.runtimeVersion,choices});await refresh(id);
    });
  },true);
  const beforeRender=render;
  render=function(){beforeRender();if(page==="bankstart"){
    const link=document.createElement("a");link.className="quiet";link.href="#bankconnections";link.textContent="Manage bank connections";$("#main").appendChild(link);
  }};
  window.veloquidBankConnectionsMount=async()=>{rows=[];attempts=[];detail=null;if(enabled())await refresh();};
})();
