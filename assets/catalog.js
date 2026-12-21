'use strict';

(() => {
  const q=sel=>document.querySelector(sel);
  if(!q('.filters') || !window.Begemot)return;
  const {getTrip,setTrip,quote}=window.Begemot;
  const homes=[...document.querySelectorAll('[data-stay]')].map(el=>({
    el,slug:el.dataset.stay,button:el.querySelector('[data-compare]'),...JSON.parse(el.dataset.spec)
  }));
  const filters=[...document.querySelectorAll('[data-filter]')], people=q('.person-filter');
  const adults=q('#find-adults'), children=q('#find-children'), young=q('#find-young');
  let scope='all';
  const reset=q('#reset-filters');
  const read=el=>el.value==='' && !el.validity.badInput?0:el.validity.valid?el.valueAsNumber:-1;
  function filter(sync=true) {
    const a=read(adults), c=read(children);
    young.parentElement.hidden=c<=0;
    young.max=String(Math.max(0,c));
    if(c<=0)young.value='';
    const y=read(young), valid=Math.min(a,c,y)>=0 && y<=c;
    if(sync && valid)setTrip({adults:a,children:c,young:y});
    let n=0;
    for(const b of filters)b.setAttribute('aria-pressed',String(b.dataset.filter===scope));
    for(const h of homes){
      h.el.hidden=!valid || a+c>h.capacity || (scope==='small' && h.capacity!==4) ||
        (scope==='large' && h.capacity<=4) || (scope==='shower' && !h.shower);
      const jump=q('.jump a[href="#'+h.slug+'"]');
      if(jump)jump.hidden=h.el.hidden;
      if(!h.el.hidden)n++;
    }
    reset.hidden=valid && !a && !c && scope==='all';
    q('#matches').textContent=!valid?'Проверьте число гостей и возраст детей.':!n?
      (a+c>14?'В одном доме до 14 гостей. Обсудите с администратором размещение в нескольких домах.':'Попробуйте другой фильтр или измените число гостей.'):
      reset.hidden?'':'Подходит '+n+' из '+homes.length+(a+c?' · Гостей '+(a+c):'');
    q('.cards')?.dispatchEvent(new Event('filtered'));
  }
  function clear(){
    scope='all';
    adults.value=children.value=young.value='';
    filter();
  }
  for(const b of filters)b.onclick=()=>{scope=b.dataset.filter;filter(false);};
  for(const el of [adults,children,young])el.oninput=()=>filter();
  reset.onclick=()=>{clear();filters[0].focus();};
  addEventListener('hashchange',()=>{
    const target=document.getElementById(location.hash.slice(1))?.closest('[data-stay]');
    if(target?.hidden){clear();target.scrollIntoView();}
  });
  const state=getTrip();
  if(!location.hash || location.hash==='#houses'){
    for(const el of [adults,children,young])el.value=Math.max(0,state[el.id.slice(5)])||'';
    if(adults.value || children.value)people.open=true;
  }
  filter(false);

  const bar=q('.selection'), open=q('#show-compare'), dialog=q('#compare-dialog');
  const from=q('#compare-from'), to=q('#compare-to'), table=dialog.querySelector('table');
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Novokuznetsk'}).format(new Date());
  let selected=[];
  try{
    const slugs=JSON.parse(sessionStorage.getItem('begemot-compare')||'[]');
    if(Array.isArray(slugs))selected=homes.filter(h=>slugs.includes(h.slug)).slice(0,3);
  }catch{}
  function refresh(){
    for(const h of homes){
      const yes=selected.includes(h);
      h.button.setAttribute('aria-pressed',String(yes));
      h.button.textContent=yes?'В сравнении':'Сравнить';
      h.button.setAttribute('aria-label',(yes?'Убрать из сравнения · ':'Сравнить · ')+h.title);
      h.button.disabled=!yes && selected.length===3;
    }
    bar.hidden=!selected.length;
    bar.querySelector('span').textContent=selected.length===1?'Выберите ещё один дом':selected.length===3?'Выбрано 3 из 3':'Выбрано 2 из 3';
    open.disabled=selected.length<2;
    open.textContent='Сравнить ('+selected.length+')';
    try{sessionStorage.setItem('begemot-compare',JSON.stringify(selected.map(h=>h.slug)));}catch{}
  }
  for(const h of homes)h.button.onclick=()=>{
    selected=selected.includes(h)?selected.filter(i=>i!==h):[...selected,h].slice(0,3);
    refresh();
    if(selected.length>=2 && selected.includes(h) && h.button.matches(':focus-visible'))open.focus();
  };
  q('#clear-compare').onclick=()=>{selected=[];refresh();filters[0].focus();};
  function paint(){
    const {arrival,departure,adults,children}=getTrip();
    from.min=today;
    to.min=arrival>=today && arrival<'9999-12-31'?new Date(Date.parse(arrival)+86400000).toISOString().slice(0,10):today;
    const valid=arrival>=today && departure>arrival;
    const note=!arrival && !departure?'Выберите даты, чтобы сравнить стоимость проживания.':
      !valid?'Проверьте даты. Выезд должен быть позже заезда.':
      quote(selected[0].slug)===null?'Праздничные цены и минимальный срок заезда уточните у администратора.':'За весь дом без дополнительных услуг.';
    q('#compare-note').textContent=note;
    table.replaceChildren();
    const head=table.createTHead().insertRow(),body=table.createTBody();
    const label=(row,value,scope)=>{
      const th=document.createElement('th');th.scope=scope;th.textContent=value;row.append(th);return th;
    };
    label(head,'Дом','col');
    for(const h of selected)label(head,h.title,'col');
    function row(title,render){
      const tr=body.insertRow();label(tr,title,'row');
      for(const h of selected){
        const td=tr.insertCell(),value=render(h);
        if(value instanceof Node)td.append(value);else td.textContent=value;
      }
    }
    row('Фото',h=>{
      const picture=h.el.querySelector('picture').cloneNode(true);
      for(const img of picture.querySelectorAll('source'))img.sizes='220px';
      return picture;
    });
    row('За сутки в обычные дни',h=>h.price.replaceAll(' ','\u00a0')+' ₽');
    row('За выбранные даты',h=>{
      if(adults+children>h.capacity)return 'Мало мест';
      const price=quote(h.slug);
      return price===null?(valid?'Уточнить':'—'):price.toLocaleString('ru-RU')+' ₽';
    });
    row('К расчёту',h=>{
      const a=document.createElement('a');
      a.href=h.el.querySelector('a[href*="house="]').href;
      a.className='btn small';a.textContent='Рассчитать';a.setAttribute('aria-label','Рассчитать · '+h.title);
      return a;
    });
    row('Вместимость',h=>'До '+h.capacity+' гостей');
    row('Санузел',h=>h.shower?'С душем':'Без душа');
    row('Кухня',h=>h.kitchen);
    row('Планировка',h=>h.layout);
    row('Спальные места',h=>h.beds);
    row('Особенности',h=>h.kind+(h.slug==='dom-2'?'. Фото планировки общие с домом 3.':''));
  }
  open.onclick=()=>{
    const s=getTrip();from.value=s.arrival;to.value=s.departure;
    paint();dialog.showModal();dialog.scrollTop=0;
  };
  q('#compare-close').onclick=()=>dialog.close();
  for(const input of [from,to])input.oninput=()=>{
    setTrip({mode:'stay',arrival:from.value,departure:to.value});paint();
  };
  refresh();
})();
