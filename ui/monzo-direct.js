"use strict";
// A separate direct developer route; never starts an aggregator or fake consent.
(() => {
  let manualTypePending=false;
  names.monzodirect=featureTitles.monzodirect=extraTitles.monzodirect='Monzo direct API';
  featurePages.monzodirect=()=>`<div class="detail-content"><h2>Connect Monzo directly</h2><p>Use Monzo’s personal developer API for your own Monzo account. This is separate from the Open Banking provider route.</p><div class="detail-line"><span>Connection status</span><strong>Not configured</strong></div><p>No authorisation has started. A Monzo developer application, client credentials and an exact callback URL must be configured privately before OAuth can be enabled.</p><ol><li>Create your personal application in Monzo’s developer portal.</li><li>Configure its credentials privately on the Veloquid server.</li><li>Authorise through Monzo and select accounts to import when the direct connector is ready.</li></ol><p>Veloquid will not collect your Monzo password. This setup screen makes no API request and does not connect an account.</p><a class="quiet" href="https://developers.monzo.com/" target="_blank" rel="noopener noreferrer">Monzo developer portal</a><a class="quiet" href="https://docs.monzo.com/" target="_blank" rel="noopener noreferrer">Direct API documentation</a><button class="source-action" data-monzo-manual>Add Monzo manually for now</button><a class="quiet" href="#addaccount">Back to institutions</a></div>`;
  window.addEventListener('click',event=>{
    const target=event.target.closest?.('button,a');
    if(target?.hasAttribute('data-flow-manual-start')||target?.dataset.catalogueBank)manualTypePending=false;
    if(target?.dataset.flowGo==='accounttype'&&page==='bankpreview'){
      event.preventDefault();event.stopImmediatePropagation();manualTypePending=false;
      flowType=selectedBank.kind==='card'?'Credit card':selectedBank.kind==='catalogue'?'Catalogue / retail credit':'Current account';flowGo('connectionmethod');
    }else if(target?.dataset.flowMethod==='manual'&&selectedBank.key!=='manual'){
      event.preventDefault();event.stopImmediatePropagation();flowMethod='manual';
      if(selectedBank.kind==='card'){flowType='Credit card';flowGo('bankmanual');}
      else{manualTypePending=true;flowGo('accounttype');}
    }else if(target?.dataset.catalogueBank==='monzo-direct'){
      event.preventDefault();event.stopImmediatePropagation();flowGo('monzodirect');
    }else if(target?.hasAttribute('data-monzo-manual')){
      event.preventDefault();event.stopImmediatePropagation();selectedBank=flowCatalogue.find(b=>b.key==='monzo')||{name:'Monzo',key:'monzo',logo:'assets/account-balance.svg'};flowMethod='manual';flowType='Current account';flowDraft={name:'',balance:0,included:true};manualTypePending=true;flowGo('accounttype');
    }else if(target?.id==='back'&&page==='accounttype'&&manualTypePending){
      event.preventDefault();event.stopImmediatePropagation();manualTypePending=false;flowGo('connectionmethod');
    }else if(target?.id==='back'&&page==='monzodirect'){
      event.preventDefault();event.stopImmediatePropagation();flowGo('addaccount');
    }
  },true);
  window.addEventListener('submit',event=>{
    if(event.target.id!=='flow-type-form'||!manualTypePending)return;
    event.preventDefault();event.stopImmediatePropagation();
    const type=new FormData(event.target).get('type');
    if(!['Current account','Savings account','Credit card','Loan','Mortgage','Other account','Catalogue / retail credit','Store card','Other credit account'].includes(type))return;
    flowType=type;manualTypePending=false;flowGo('bankmanual');
  },true);
  const before=render;render=function(){before();if(page==='accounttype'&&selectedBank.key==='monzo'){
    const form=document.querySelector('#flow-type-form');if(form&&!form.querySelector('[data-monzo-type-help]'))form.insertAdjacentHTML('afterbegin','<p data-monzo-type-help>For manual entry, Monzo defaults to a current account. Add a pot or savings product separately as a savings account with its own name and balance. Do not include pots again in the current-account balance. Connected accounts will use the types actually returned by the API.</p>');
  }};
})();
