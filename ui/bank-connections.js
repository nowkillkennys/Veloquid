"use strict";
// Bank connection management (status, authorisation history, account matching, sync, balance review, disconnect)
// is now the React Bank connections screen: components/monzo/bank-connections-screen.tsx.
// Only the inert legacy provider-start buttons used by the gated legacy flow pages remain here; they stay disabled
// unless the authenticated status endpoint enables a provider.
(() => {
  let busy=false, message="";
  const enabled=()=>window.veloquidBankingStatus?.providers.some(p=>p.enabled)===true;
  const cmd=body=>window.veloquidWorkspace.request("/api/banking/commands",{method:"POST",body:JSON.stringify(body),signal:AbortSignal.timeout(60000)});
  async function working(work) {
    if(busy) return;busy=true;message="";render();
    try {await window.veloquidWorkspace.checkSession();await work();}
    catch(error){message=error.message||"Bank connection needs review.";}
    finally {busy=false;render();}
  }
  window.veloquidBankProviderChoices=()=>`<div class="detail-content"><h2>Connect a bank account</h2><p>Your bank or provider handles authorisation. Veloquid never asks for your bank password.</p>${(window.veloquidBankingStatus?.providers||[]).map(p=>`<button class="source-action" data-bank-start="${esc(p.id)}" ${!p.enabled||busy?"disabled":""}>${esc(p.name)}${p.enabled?"":" — awaiting setup"}</button>`).join("")}<a class="quiet" href="#bankconnections">Manage bank connections</a><button class="quiet" data-flow-method="manual">Add manually</button><button class="quiet" data-flow-method="statement">Import a statement</button>${message?`<p role="alert">${esc(message)}</p>`:""}</div>`;
  names.bankconnections=featureTitles.bankconnections=extraTitles.bankconnections="Bank connections";
  featurePages.bankconnections=()=>'<div class="detail-content"><p>Bank connections open in the new Bank connections screen.</p></div>';
  window.addEventListener("click",event=>{
    const t=event.target instanceof Element?event.target.closest("button"):null;if(!t||t.dataset.bankStart===undefined)return;
    event.preventDefault();event.stopImmediatePropagation();
    if(!enabled()){toast("Bank connection is not enabled.");return;}
    void working(async()=>{
      const environment=window.veloquidBankingStatus.environment;
      if(!["sandbox","production"].includes(environment))throw new Error("Provider environment is not configured.");
      const result=await cmd({action:"start",provider:t.dataset.bankStart,environment});
      const url=new URL(result.provider==="plaid"?result.hostedLinkUrl:result.authorizationUrl);
      if(url.protocol!=="https:")throw new Error("Invalid authorisation destination.");
      location.assign(url.href);
    });
  },true);
  window.veloquidBankConnectionsMount=async()=>{};
})();
