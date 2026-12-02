// Official institution icons (see ASSET-MANIFEST.json), served locally.
// Maps a saved provider name or catalogue key to its logo; unknown names keep
// the generic account icon. Loaded before session-bridge.js so the catalogue
// and saved accounts pick these up.
(()=>{
  const logos={barclays:'png',halifax:'png',lloyds:'png',nationwide:'png',starlingbank:'png',hsbc:'png',metrobank:'png',natwest:'png',tsb:'png',santander:'png','capital-one':'png',aqua:'png',very:'png','jd-williams':'png',octopus:'png',apple:'png',monzo:'logo.svg'};
  const aliases=[['monzo','monzo'],['barclay','barclays'],['halifax','halifax'],['lloyds','lloyds'],['nationwide','nationwide'],['starling','starlingbank'],['hsbc','hsbc'],['metro','metrobank'],['natwest','natwest'],['tsb','tsb'],['santander','santander'],['capitalone','capital-one'],['aqua','aqua'],['newday','aqua'],['very','very'],['jdwilliams','jd-williams'],['octopus','octopus'],['apple','apple']];
  const path=key=>'assets/institution-'+key+(logos[key]==='logo.svg'?'-logo.svg':'.png');
  window.veloquidInstitutionLogo=value=>{const v=String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');if(!v)return null;if(logos[value])return path(value);const hit=aliases.find(([a])=>v.startsWith(a));return hit?path(hit[1]):null;};
  const extra=[{name:'Octopus Energy',key:'octopus',kind:'other'},{name:'Apple',key:'apple',kind:'other'}];
  if(typeof flowCatalogue!=='undefined'){
    for(const row of extra)if(!flowCatalogue.some(b=>b.key===row.key))flowCatalogue.push({...row,logo:path(row.key)});
    for(const b of flowCatalogue){const logo=window.veloquidInstitutionLogo(b.key)||window.veloquidInstitutionLogo(b.name);if(logo)b.logo=logo;}
  }
  if(typeof baseCatalogue!=='undefined'){for(const row of extra)if(!baseCatalogue.some(b=>b.key===row.key))baseCatalogue.push({...row,logo:path(row.key)});for(const b of baseCatalogue){const logo=window.veloquidInstitutionLogo(b.key)||window.veloquidInstitutionLogo(b.name);if(logo)b.logo=logo;}}
  if(typeof banks!=='undefined')for(const b of banks){const logo=window.veloquidInstitutionLogo(b.key)||window.veloquidInstitutionLogo(b.name);if(logo)b.logo=logo;}
})();
