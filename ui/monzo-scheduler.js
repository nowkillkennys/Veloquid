"use strict";
// The Monzo screens (setup, approval, combined review, sync, disconnect) are React now:
// components/monzo/monzo-screen.tsx. This small legacy file keeps only what is not UI and must run on every route:
// the Monzo status holder read by the other legacy bridges and the automatic background refresh scheduler.
// The React screen reports its state through window.veloquidMonzoUi ({busy, review}) so a refresh never runs
// while a review or command is open, and calls veloquidMonzoRefreshStatus() after its own changes.
(() => {
  const ws=()=>window.veloquidWorkspace;
  let owner='',epoch=0,status=null;
  // Every status update is announced so an open React Monzo screen never keeps a stale connection version.
  const publish=()=>{try{window.dispatchEvent?.(new CustomEvent('veloquid:monzo-status',{detail:status}));}catch{}};
  const uiBusy=()=>Boolean(window.veloquidMonzoUi?.busy||window.veloquidMonzoUi?.review);
  function updateConnection(value){if(!value)return;status??={ready:true,configured:true,connections:[]};status.connections=status.connections.filter(c=>c.id!==value.id).concat(value);}
  window.veloquidMonzoStatus=()=>status;window.veloquidMonzoRefreshStatus=()=>refresh();
  async function refresh(){const expected=owner,generation=epoch,value=await ws().request('/api/monzo/status');if(owner===expected&&epoch===generation&&ws().owner===expected){status=value;publish();}}
  const ago=iso=>{const t=Date.parse(iso);if(!iso||Number.isNaN(t))return 'not yet';const s=Math.round((Date.now()-t)/1000);if(s<60)return 'just now';if(s<3600)return Math.round(s/60)+' min ago';if(s<86400)return Math.round(s/3600)+' h ago';return new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});};
  window.veloquidAgo=ago;
  // The legacy routes stay resolvable; the React screens own the real content and every handler.
  names.monzodirect=featureTitles.monzodirect=extraTitles.monzodirect='Monzo';
  names.bankconnections=featureTitles.bankconnections=extraTitles.bankconnections='Bank connections';
  featurePages.monzodirect=()=>'<div class="detail-content"><p>Monzo opens in the new Monzo screen.</p></div>';
  featurePages.bankconnections=()=>'<div class="detail-content"><p>Bank connections open in the new Bank connections screen.</p></div>';
  window.addEventListener('pagehide',()=>{epoch++;owner='';status=null;});
  const mount=window.veloquidUiMount;window.veloquidUiMount=async bootstrap=>{epoch++;owner=bootstrap.user.id;status=null;await mount(bootstrap);try{await refresh();}catch{}};
  let autoRunning=false;
  async function automaticRefresh(){
    if(autoRunning||uiBusy()||document.querySelector('#feature-dialog[open]')||document.activeElement?.closest?.('form')||!owner||document.visibilityState!=='visible'||!status?.ready)return;
    const due=status.connections.find(c=>c.phase==='connected'&&c.sync?.enabled&&!['review_required','permission'].includes(c.sync.error)&&c.sync.nextAttemptAt&&Date.parse(c.sync.nextAttemptAt)<=Date.now());if(!due)return;
    const expected=owner,generation=epoch;autoRunning=true;
    try{const result=await ws().request('/api/monzo/refresh',{method:'POST',headers:{'X-Veloquid-Background':'true'},body:JSON.stringify({id:due.id,automatic:true})});if(owner!==expected||epoch!==generation||ws().owner!==expected)return;if(result.connection)updateConnection(result.connection);const value=await ws().request('/api/monzo/status',{headers:{'X-Veloquid-Background':'true'}});if(owner!==expected||epoch!==generation)return;status=value;publish();if(result.updated)await window.veloquidLedgerRefresh?.({background:true});if(owner!==expected||epoch!==generation||ws().owner!==expected)return;
      // React screens re-read their own data when told saved data changed (background read, no idle-session touch).
      if(result.updated){try{window.dispatchEvent?.(new Event('veloquid:data-changed'));}catch{}}
      if(['dashboard','accounts','accountdetail','transactions','budgets','quickview'].includes(page)&&!document.activeElement?.matches?.('input,select,textarea,[contenteditable]')&&!document.querySelector('#feature-dialog[open]'))render();}
    catch(e){if(owner===expected&&epoch===generation){try{const value=await ws().request('/api/monzo/status',{headers:{'X-Veloquid-Background':'true'}});if(owner===expected&&epoch===generation){status=value;publish();}}catch{}try{window.dispatchEvent?.(new CustomEvent('veloquid:monzo-background-error',{detail:String(e?.message||'')}));}catch{}}}
    finally{autoRunning=false;}
  }
  if(typeof window.setInterval==='function'){window.setInterval(()=>{void automaticRefresh();},60000);window.addEventListener('focus',()=>{void automaticRefresh();});window.addEventListener('visibilitychange',()=>{void automaticRefresh();});}
  const before=render;render=function(){before();
    const footer=document.querySelector('.reference-note > span');if(footer)footer.textContent=status?.connections.some(c=>c.phase==='connected')?'Veloquid · Saved workspace · Monzo connected':'Veloquid · Saved workspace';
  };
})();
