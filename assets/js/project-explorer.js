/* Focused completed-project explorer. Works with the existing project modal
   because every card keeps its original data-proj index. */
(function(){
  const $=s=>document.querySelector(s);
  const labels={bg:{all:'Всички',sport:'Спорт',play:'Детски площадки',park:'Паркови зони',urban:'Градски дизайн',other:'Други обекти',more:'Покажи всички',less:'Покажи по-малко',directions:'Маршрут до офиса',map:'Покажи карта'},en:{all:'All',sport:'Sport',play:'Playgrounds',park:'Park areas',urban:'Urban design',other:'Other projects',more:'View all projects',less:'Show fewer',directions:'Get directions',map:'Show map'}};
  let selected='all', expanded=false;
  const tr=k=>(labels[(window.IC&&IC.state.lang)||'bg']||labels.bg)[k]||labels.bg[k]||k;
  const tags=i=>(window.IC_PROJECT_TAGS&&IC_PROJECT_TAGS[i])||['other'];
  function renderProjects(){
    const rail=$('#projRail'); if(!rail||!window.IC_DATA)return;
    const rows=(IC_DATA.facilities||[]).map((f,i)=>({f,i,tags:tags(i)}));
    const groups=['all','sport','play','park','urban','other'];
    const count=k=>k==='all'?rows.length:rows.filter(x=>x.tags.includes(k)).length;
    const shown=(selected==='all'?rows:rows.filter(x=>x.tags.includes(selected)));
    const limit=expanded?shown.length:Math.min(8,shown.length);
    let filters=rail.parentElement.querySelector('.project-filters');
    if(!filters){filters=document.createElement('div');filters.className='project-filters';rail.before(filters);}
    filters.innerHTML=groups.filter(k=>count(k)).map(k=>`<button type="button" class="${selected===k?'is-active':''}" data-project-filter="${k}">${tr(k)} <small>${count(k)}</small></button>`).join('');
    rail.classList.add('project-explorer');
    rail.innerHTML=shown.slice(0,limit).map(({f,i,tags})=>`<button class="proj-card" data-proj="${i}" aria-label="${f.t}"><img src="${f.img}" alt="${f.t}" loading="lazy" decoding="async"><div class="pb"><div class="pn">${f.t}</div><div class="pl">${f.loc}</div><span class="project-tags">${tags.map(t=>`<i>${tr(t)}</i>`).join('')}</span><span class="ctapill">${window.ICT?ICT('quick'):'Преглед'}</span></div></button>`).join('');
    let more=rail.parentElement.querySelector('.project-more');
    if(!more){more=document.createElement('button');more.type='button';more.className='btn ghost project-more';rail.after(more);}
    more.hidden=shown.length<=8; more.textContent=expanded?tr('less'):tr('more');
    more.onclick=()=>{expanded=!expanded;renderProjects();};
    filters.querySelectorAll('[data-project-filter]').forEach(b=>b.onclick=()=>{selected=b.dataset.projectFilter;expanded=false;renderProjects();});
  }
  function enhanceContacts(){
    const host=$('#contactsGrid');if(!host||host.querySelector('.office-map-card'))return;
    const card=document.createElement('article');card.className='contact-card office-map-card';
    const address='Бургас 8000, ж-к Зорница, Комплекс Перла, бл. 7, партер, офис 1';
    const query=encodeURIComponent('Инфра Концепт ЕООД, '+address);
    card.innerHTML=`<div class="lbl">Централен офис</div><p>${address}</p><a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${query}">${tr('directions')} ↗</a><button type="button" class="office-map-toggle">${tr('map')}</button><div class="office-map" hidden></div>`;
    card.querySelector('.office-map-toggle').onclick=e=>{const map=card.querySelector('.office-map');if(!map.innerHTML)map.innerHTML=`<iframe title="Инфра Концепт — Бургас" loading="lazy" src="https://www.google.com/maps?q=${query}&output=embed"></iframe>`;map.hidden=!map.hidden;e.currentTarget.textContent=map.hidden?tr('map'):'Скрий картата';};
    host.prepend(card);
  }
  let storeBound=false;
  function run(){
    renderProjects();enhanceContacts();
    /* subscribe AFTER app.js's own IC.on (registered in boot on DOMContentLoaded)
       so language switches re-enhance after the base renderers rewrite the DOM */
    if(!storeBound&&window.IC&&IC.on){storeBound=true;IC.on(w=>{if(w==='lang')run();});}
  }
  document.addEventListener('DOMContentLoaded',run);window.addEventListener('ic:lang',run);
  window.ICProjectExplorer={render:run};
})();
