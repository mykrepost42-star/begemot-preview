'use strict';

(() => {
  const msDay=86400000;
  const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Novokuznetsk'});
  const today=()=>clock.format(new Date());
  const iso=ms=>new Date(ms).toISOString().slice(0,10);
  const isDate=v=>typeof v==='string' && /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) && iso(Date.parse(v))===v;
  const pretty=v=>new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(v)).replace(/ г\.$/,'');
  const plural=new Intl.PluralRules('ru');
  const qty=(n,forms)=>n+' '+forms[{one:0,few:1,many:2}[plural.select(n)]];
  const nights=n=>qty(n,['ночь','ночи','ночей']);
  const hours=n=>qty(n,['час','часа','часов']);
  const money=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
  const initial={mode:'stay',house:'',arrival:'',departure:'',visit:'',adults:0,children:0,young:0,
    bath:false,tub:false,gift:false,bathOnlyDefault:false,bathHours:2,tubHours:2,pets:0,parking:0,extra:0,alternatives:false};
  const holidayMessage='Стоимость проживания в праздничные даты и минимальный срок заезда уточните у администратора.';
  const whole=n=>Number.isSafeInteger(n) && n>=0;
  const days=s=>isDate(s.arrival) && s.arrival>=today() && isDate(s.departure) && s.departure>s.arrival ?
    (Date.parse(s.departure)-Date.parse(s.arrival))/msDay : 0;

  function pricing({houses,holidayPolicy,fees,hourly}) {
    const find=slug=>houses.find(h=>h.slug===slug);
    function clean(raw) {
      const s={...initial};
      for(const key of Object.keys(initial)) {
        const v=raw?.[key];
        if(typeof initial[key]==='boolean')s[key]=v===true;
        if(typeof initial[key]==='number' && typeof v==='number')s[key]=whole(v)?v:-1;
        if(['arrival','departure','visit'].includes(key) && isDate(v))s[key]=v;
      }
      if(raw?.mode==='bath')s.mode='bath';
      if(find(raw?.house))s.house=raw.house;
      if(s.children<=0)s.young=0;
      if(!s.bath || s.bathHours!==4 || s.tub)s.gift=false;
      if(s.mode==='stay' && s.bathOnlyDefault){s.bath=false;s.bathOnlyDefault=false;s.gift=false;}
      return s;
    }

    // Начало входит в период, последний день выезда не оплачивается как ночь.
    function quote(s,slug=s.house) {
      const h=find(slug),n=days(s);
      if(!h || !n)return null;
      const intersects=p=>s.arrival<p.to && s.departure>p.from;
      const periods=holidayPolicy.periods.filter(intersects);
      if(periods.length) {
        const p=periods[0],rate=p.rates?.[slug];
        if(periods.length!==1 || s.arrival<p.from || s.departure>p.to || !Number.isInteger(p.minimum) ||
          p.minimum<1 || n<p.minimum || !Number.isSafeInteger(rate) || rate<=0)return null;
        return rate*n;
      }
      return intersects({from:holidayPolicy.holdFrom,to:holidayPolicy.holdTo}) ? null : h.rate*n;
    }

    function calculate(s) {
      const stay=s.mode==='stay',h=stay && find(s.house),people=s.adults+s.children;
      const n=stay?days(s):0,base=h && n?quote(s):null,rows=[],errors=[];
      const party=whole(s.adults) && whole(s.children) && (!stay || (whole(s.young) && s.young<=s.children));
      if(!party)errors.push('Проверьте число гостей и количество детей до 10 лет.');
      const over=party && h && people>h.capacity;
      const unpaid=party && stay ? s.young : 0;
      if(stay) {
        if(!h)errors.push('Выберите дом.');
        if(!s.arrival)errors.push('Укажите дату заезда.');
        else if(s.arrival<today())errors.push('Выберите сегодняшний день или более позднюю дату заезда.');
        else if(!s.departure)errors.push('Выберите день выезда.');
        else if(!n)errors.push('Выезд должен быть позже заезда.');
        if(over && (s.extra<people-h.capacity || !whole(s.extra)))
          errors.push('Гостей больше, чем мест в доме. Уточните размещение всех гостей, включая детей. Если доплата уже согласована, укажите число гостей с доплатой.');
        if(whole(s.extra) && s.extra>0 && s.extra>people-unpaid)
          errors.push('Гостей с доплатой нельзя указать больше, чем взрослых и детей от 10 лет вместе.');
        if(![s.pets,s.parking,s.extra].every(whole))errors.push('Укажите целое число от нуля для каждой доплаты.');
        if(h && n) {
          if(base===null)errors.push(holidayMessage);
          else rows.push([money(base/n)+' × '+nights(n),base]);
        }
      } else {
        if(s.visit && s.visit<today())errors.push('Выберите сегодняшнюю или более позднюю дату посещения.');
        if(!s.bath && !s.tub)errors.push('Выберите баню, чан или обе услуги.');
      }
      for(const [key,title] of [['bath','Баня'],['tub','Чан']]) {
        if(!s[key])continue;
        const duration=s[key+'Hours'];
        if(!whole(duration) || duration<2)errors.push(title+' заказывается минимум на 2 часа. Укажите целое число часов.');
        else rows.push([title+' · '+hours(duration),hourly*duration]);
      }
      if(s.gift)rows.push(['Чан при оплате бани сразу','В подарок']);
      if(stay && n) {
        for(const [count,rate,description] of [[s.pets,fees.pet,'Питомцы'],[s.parking,fees.parking,'Парковка'],[s.extra,fees.extra,'Гости с доплатой']]) {
          if(count>0)rows.push([description+' · '+count+' × '+nights(n),count*rate*n]);
        }
      }
      const sum=rows.reduce((acc,[,amount])=>acc+(typeof amount==='number'?amount:0),0);
      if(!Number.isSafeInteger(sum))errors.push('Проверьте количество услуг.');
      const total=errors.length?null:sum;
      const divisor=people-unpaid;
      const perPerson=total && divisor>1 ? 'На '+qty(divisor,['гостя','гостей','гостей'])+(unpaid?' от 10 лет':'')+
        ' — по '+(total%divisor?'≈ ':'')+money(total/divisor)+' с человека.' : '';
      return {stay,h,n,rows,errors,total,perPerson,over,party,people,holiday:!!(h && n && base===null)};
    }

    function message(s) {
      const {stay,h,n,total,party,holiday}=calculate(s);
      const lines=['Здравствуйте! Хотим отдохнуть на базе «Бегемот».'];
      if(stay) {
        if(h)lines.push(h.title+'.');
        if(n)lines.push(`Заезд ${pretty(s.arrival)}, выезд ${pretty(s.departure)}. ${nights(n)}.`);
        else if(s.arrival>=today() && !s.departure)lines.push('Заезд '+pretty(s.arrival)+'.');
      } else lines.push('Без проживания.'+(s.visit>=today()?' Дата посещения — '+pretty(s.visit)+'.':''));
      if(party && (s.adults || s.children)) {
        const guests=[];
        if(s.adults)guests.push(qty(s.adults,['взрослый','взрослых','взрослых']));
        if(s.children)guests.push(qty(s.children,['ребёнок','ребёнка','детей'])+(stay && s.young?' (до 10 лет — '+s.young+')':''));
        lines.push(guests.join(', ')+'.');
      }
      if(s.bath)lines.push('Хотим заказать баню'+(s.bathHours>=2?' на '+hours(s.bathHours):'')+
        (s.gift?' и воспользоваться акцией с чаном. Подскажите, на сколько времени предоставляется чан?':'.'));
      if(s.tub)lines.push('Хотим заказать чан'+(s.tubHours>=2?' на '+hours(s.tubHours):'')+'.');
      if(stay) {
        if(s.pets>0)lines.push('С нами '+qty(s.pets,['питомец','питомца','питомцев'])+'.');
        if(s.parking>0)lines.push('Нужна парковка на территории. Машин — '+s.parking+'.');
        if(s.extra>0)lines.push('Гостей с доплатой — '+s.extra+'.');
        if(s.alternatives)lines.push('Если дом занят, рассмотрим другие варианты. Подскажите, пожалуйста, какие дома подойдут?');
      }
      if(total!==null)lines.push('Предварительная стоимость по расчёту сайта — '+money(total)+'.');
      if(holiday)lines.push('Уточните, пожалуйста, праздничный тариф и минимальный срок заезда.');
      const question=stay?(h?'свободен ли дом':'какие дома свободны'):'какое время свободно';
      lines.push('Подскажите, пожалуйста, '+question+' и какой будет окончательная стоимость?');
      return lines.join('\n');
    }
    return {find,clean,quote,calculate,message};
  }

  if(typeof document==='undefined') {
    if(typeof module!=='undefined')module.exports=pricing;
    return;
  }

  const byId=id=>document.getElementById(id);
  const dialog=byId('message-dialog');
  const data=JSON.parse(dialog.dataset.rates);
  const model=pricing(data);
  const root=byId('calendar');
  const key='begemot.trip.v7';
  const local=location.protocol==='file:';
  const urlParams=new URLSearchParams(location.search);
  let state={...initial};
  function restore(useParams) {
    let saved=null;
    try {saved=JSON.parse(sessionStorage.getItem(key));} catch { /* Приватный режим. */ }
    if(local && history.state?.[key])return model.clean(history.state[key]);
    if(local && urlParams.has('trip')) {
      try {saved=JSON.parse(urlParams.get('trip'));} catch {saved=null;}
    }
    const s=model.clean(saved);
    if(root && useParams) {
      const slug=urlParams.get('house');
      if(model.find(slug))Object.assign(s,{house:slug,mode:'stay'});
      if(urlParams.get('mode')==='bath') {
        s.mode='bath';
        if(!s.bath && !s.tub) s.bath=s.bathOnlyDefault=true;
      }
    }
    return model.clean(s);
  }
  function save() {
    try { sessionStorage.setItem(key,JSON.stringify(state)); } catch { /* Выбор доступен на текущей странице. */ }
    if(local) {
      // При обновлении файла исходный адрес содержит параметры до правок гостя.
      try {history.replaceState({...history.state,[key]:state},'');} catch { /* Ограничения file:. */ }
    }
    if(root && !local) {
      const url=new URL(location.href);
      if(state.mode==='bath')url.searchParams.set('mode','bath');else url.searchParams.delete('mode');
      if(state.house && state.mode==='stay')url.searchParams.set('house',state.house);else url.searchParams.delete('house');
      if(url.href!==location.href)history.replaceState(history.state,'',url);
    }
  }
  // При локальном просмотре file: страницы могут иметь раздельное хранилище.
  // Переносим только параметры расчёта по внутренним ссылкам. Черновик остаётся в окне.
  if(local)document.addEventListener('click',e=>{
    const a=e.target.closest('a[href]');
    if(!a || a.protocol!=='file:' || a.getAttribute('href').startsWith('#'))return;
    const url=new URL(a.href);
    url.searchParams.set('trip',JSON.stringify(state));
    a.href=url.href;
  },true);

  function setTrip(patch,active=null) {
    const candidate={...state,...patch};
    if(patch.gift)candidate.tub=false;
    if(patch.tub)candidate.gift=false;
    if(['gift','bath','bathHours'].some(k=>Object.hasOwn(patch,k)))candidate.bathOnlyDefault=false;
    if(patch.mode==='bath' && !candidate.bath && !candidate.tub)candidate.bath=candidate.bathOnlyDefault=true;
    state=model.clean(candidate);
    save();
    if(root)render(state,active);
    window.dispatchEvent(new CustomEvent('begemot:change',{detail:{...state}}));
  }
  window.Begemot={getTrip:()=>({...state}),setTrip:patch=>setTrip(patch),quote:slug=>model.quote(state,slug)};

  const text=(id,value)=>{byId(id).textContent=value;};
  const show=(id,visible)=>{byId(id).hidden=!visible;};
  const make=(name,value)=>{const el=document.createElement(name);el.textContent=value;return el;};

  function related(s,{h,people}) {
    const wrap=byId('similar');
    const list=wrap.querySelector('div');
    list.replaceChildren();
    wrap.hidden=!(h && s.alternatives);
    if(wrap.hidden)return;
    const score=other=>Math.abs(h.capacity-other.capacity)*10+(h.shower!==other.shower?3:0)+Math.abs(h.rate-other.rate)/1000;
    const choices=data.houses.filter(other=>other.slug!==s.house && other.capacity>=people)
      .sort((a,b)=>score(a)-score(b)).slice(0,3);
    if(!choices.length) {
      list.append(make('p','Для вашей компании уточните у администратора, можно ли разместиться в нескольких домах.'));
      return;
    }
    for(const item of choices) {
      const row=make('div','');
      const button=make('button',money(item.rate)+' →');
      button.dataset.pick=item.slug;
      button.setAttribute('aria-label','Рассчитать '+item.title+', '+money(item.rate)+' в сутки');
      const title=make('a',item.title+' · до '+item.capacity+' чел.');
      title.href='../doma/index.html#'+item.slug;
      title.append(make('small',item.shower?'С душем':'Без душа'));
      button.onclick=()=>{setTrip({house:item.slug});byId('house').focus();};
      row.append(title,button);
      list.append(row);
    }
  }
  function render(s,active) {
    const result=model.calculate(s);
    const {stay,h,n,rows,errors,total,perPerson,people,over,holiday}=result;
    for(const field of Object.keys(initial)) {
      const el=byId(field);
      if(!el || el===active)continue;
      if(el.type==='checkbox')el.checked=s[field];
      else el.value=s[field]===0 || s[field]===-1?'':s[field];
    }
    byId('mode-stay').setAttribute('aria-pressed',String(stay));
    byId('mode-bath').setAttribute('aria-pressed',String(!stay));
    for(const id of ['stay-fields','stay-extras','alternatives-field'])show(id,stay);
    show('visit-field',!stay);
    show('young-field',stay && s.children>0);
    byId('young').max=String(s.children);
    show('bath-duration',s.bath);
    show('tub-duration',s.tub);
    show('gift-field',s.bath && s.bathHours===4);
    show('offer-hint',!s.bath || s.bathHours!==4);
    byId('arrival').min=byId('visit').min=today();
    byId('departure').min=s.arrival>=today() && s.arrival<'9999-12-31'?iso(Date.parse(s.arrival)+msDay):today();
    text('daily',h && !holiday?'В обычные дни '+money(h.rate)+' за дом в сутки.':'');
    const notes=[];
    if(over)notes.push('Вместимость дома — до '+h.capacity+' человек. Дополнительные места нужно согласовать.');
    if(stay && s.children>0)notes.push('Дети до 10 лет живут бесплатно и учитываются во вместимости дома.');
    if((s.bath || s.tub) && people>8)notes.push('Баня и чан рассчитаны на 6–8 человек. Обсудите с администратором, как разделить компанию на группы.');
    text('guest-note',notes.join(' '));
    text('trip-title',stay?h?.title||'С проживанием':'Без проживания');
    text('period',stay?n?pretty(s.arrival)+' – '+pretty(s.departure)+' · '+nights(n):'':
      s.visit>=today()?pretty(s.visit):'Баня и чан');
    const breakdown=byId('breakdown');
    breakdown.replaceChildren();
    for(const [name,amount] of rows)breakdown.append(make('dt',name),make('dd',typeof amount==='number'?money(amount):amount));
    show('trip-total',total!==null);
    text('estimate',total===null?'':money(total));
    text('per-person',perPerson);
    show('trip-error',!!errors.length);
    text('trip-error',errors.join(' '));
    text('confirmation','Доступность и окончательную цену подтвердит администратор.'+(stay?' Предоплата входит в стоимость проживания.':''));
    related(s,result);
  }

  if(root) {
    for(const id of Object.keys(initial)) {
      const el=byId(id);
      if(!el)continue;
      const update=()=>{
        const value=el.type==='checkbox'?el.checked:el.type==='number'?el.validity.badInput?-1:Number(el.value):el.value;
        if(state[id]!==value)setTrip({[id]:value},el);
      };
      el.addEventListener('input',update);
      el.addEventListener('change',update);
    }
    byId('reset-trip').onclick=()=>{setTrip({...initial});byId('house').focus();};
    byId('mode-stay').onclick=()=>setTrip({mode:'stay'});
    byId('mode-bath').onclick=()=>setTrip({mode:'bath'});
  }

  const whatsapp=byId('whatsapp');
  const direct=whatsapp.href;
  const draft=byId('draft');
  let original='';
  function updateDraft() {
    const value=draft.value.trim();
    whatsapp.href=value?direct+'?text='+encodeURIComponent(value):direct;
    byId('copy-message').disabled=!value;
    text('copy-status','');
  }
  function expandMax(open) {
    show('max-help',open);
    byId('choose-max').setAttribute('aria-expanded',String(open));
  }
  document.addEventListener('click',e=>{
    const button=e.target.closest('[data-write]');
    if(!button)return;
    e.preventDefault();
    const slug=button.dataset.house;
    if(model.find(slug))setTrip({mode:'stay',house:slug});
    const msg=model.message(state);
    if(msg!==original)draft.value=msg;
    original=msg;
    updateDraft();
    expandMax(false);
    dialog.showModal();
    draft.style.height='auto';
    draft.style.height=(draft.scrollHeight+3)+'px';
    dialog.scrollTop=0;
    document.body.classList.add('viewing');
  });
  draft.addEventListener('input',updateDraft);
  byId('choose-max').onclick=()=>expandMax(byId('max-help').hidden);
  byId('message-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>document.body.classList.remove('viewing'));
  async function copy(el,label) {
    const value=el.value || el.textContent;
    byId(el===draft?'copy-message':'copy-number').after(byId('copy-status'));
    try {
      await navigator.clipboard.writeText(value);
      text('copy-status',label+' скопирован'+(label==='Сообщение'?'о':'')+'.');
    } catch {
      if(el.select) {el.focus();el.select();}
      else {
        const range=document.createRange();
        range.selectNodeContents(el);
        const selection=getSelection();
        selection.removeAllRanges();selection.addRange(range);
      }
      text('copy-status','Нажмите «Копировать» на устройстве, чтобы сохранить выделенный текст.');
    }
  }
  byId('copy-number').onclick=()=>copy(dialog.querySelector('.number'),'Номер');
  byId('copy-message').onclick=()=>copy(draft,'Сообщение');
  state=restore(true);
  save();
  if(root)render(state);
  addEventListener('pageshow',e=>{
    if(e.persisted && !local) {
      state=restore(false);
      save();
      if(root)render(state);
      window.dispatchEvent(new CustomEvent('begemot:change',{detail:{...state}}));
    }
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && root)render(state);});
})();
