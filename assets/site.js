'use strict';

const $ = selector => document.querySelector(selector);
const toggle = $('#menu-toggle');
const nav = $('#nav');
const mobile = matchMedia('(max-width: 1040px)');
function setMenu(open) {
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
  nav.classList.toggle('open', open);
}
toggle.addEventListener('click', e => {
  const opening = !nav.classList.contains('open');
  setMenu(opening);
  if (opening && e.detail === 0) nav.querySelector('a').focus();
});
document.addEventListener('click', e => {
  if (!toggle.contains(e.target)) setMenu(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && nav.classList.contains('open')) {
    setMenu(false);
    toggle.focus();
  }
});
document.addEventListener('focusin', e => {
  if (!e.target.closest('.bar')) setMenu(false);
});
mobile.addEventListener('change', () => setMenu(false));
const dock = $('.dock');
function syncDock() {
  const first = $('.hero') || $('.intro');
  const end = $('#bron');
  const callVisible = [...document.querySelectorAll('main a[data-contact]')].some(link => {
    const rect=link.getBoundingClientRect();
    return rect.top>0 && rect.bottom<innerHeight;
  });
  const focus=document.activeElement;
  const result=$('.result')?.getBoundingClientRect();
  const reading = result && result.top < innerHeight && result.bottom > 0;
  const occupied=focus?.closest('main') && focus.getBoundingClientRect().bottom>innerHeight-78;
  dock.classList.toggle('active', !reading && !occupied && !callVisible && first.getBoundingClientRect().bottom < 70 &&
    end.getBoundingClientRect().top > innerHeight - 70);
}
let queued = false;
function onScroll() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    syncDock();
    queued = false;
  });
}
addEventListener('scroll',onScroll,{passive:true});
addEventListener('resize',onScroll);
addEventListener('pageshow', onScroll);
addEventListener('focusin', onScroll);
syncDock();

const cards = $('.cards');
if (cards) {
  const items = [...cards.children];
  const [back, next] = document.querySelectorAll('[data-house-step]');
  // На телефоне можно перелистывать дома пальцем или кнопками.
  const selected = () => Math.round(cards.scrollLeft / (items[1].offsetLeft - items[0].offsetLeft));
  function updateHouse() {
    const index=Math.max(0,Math.min(items.length-1,selected()));
    back.disabled=index===0;
    next.disabled=index===items.length-1;
    $('#house-count').textContent=(index+1)+' из '+items.length;
  }
  for (const btn of [back,next]) {
    btn.addEventListener('click', () => {
      const target=items[selected()+Number(btn.dataset.houseStep)];
      if (target) cards.scrollTo({left:target.offsetLeft-items[0].offsetLeft});
    });
  }
  cards.addEventListener('scroll',updateHouse,{passive:true});
  addEventListener('resize',updateHouse);
  updateHouse();
}

const dialog = $('#viewer');
const full = dialog.querySelector('img');
let group = [], index = 0;
function displayPhoto(step) {
  index = (index+step+group.length)%group.length;
  full.alt = group[index].alt;
  full.src = group[index].src;
  dialog.querySelector('source').srcset = group[index].webp;
  dialog.querySelector('figcaption').textContent = `${index+1} / ${group.length}   ·   ${full.alt}`;
}
for (const trigger of document.querySelectorAll('[data-photo]')) {
  trigger.addEventListener('click', () => {
    group = JSON.parse(trigger.dataset.series);
    index = Number(trigger.dataset.photo);
    displayPhoto(0);
    dialog.showModal();
    document.body.classList.add('viewing');
  });
}
$('#next').addEventListener('click',()=>displayPhoto(1));
$('#prev').addEventListener('click',()=>displayPhoto(-1));
$('#close').addEventListener('click',()=>dialog.close());
dialog.addEventListener('close',()=>document.body.classList.remove('viewing'));
dialog.addEventListener('click',e=>{ if (e.target===dialog) dialog.close(); });
dialog.addEventListener('keydown',e=>{
  if (e.key==='ArrowLeft') displayPhoto(-1);
  if (e.key==='ArrowRight') displayPhoto(1);
});
let start;
full.addEventListener('touchstart',e=>{ start=e.touches[0].clientX; },{passive:true});
full.addEventListener('touchend',e=>{
  const delta=e.changedTouches[0].clientX-start;
  if (Math.abs(delta)>55) displayPhoto(delta>0?-1:1);
},{passive:true});

function planner() {
  const house = $('#house'), arrival = $('#arrival'), departure = $('#departure');
  const estimate = $('#estimate'), period = $('#period');
  const slug = new URLSearchParams(location.search).get('house');
  if ([...house.options].some(o=>o.value===slug)) house.value=slug;
  const daily = $('#daily');
  const heading = $('.result .eyebrow'), confirmation=$('#confirmation');
  const normalTitle = heading.textContent, normalNote = confirmation.textContent;
  const dayMs=86400000;
  const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Novokuznetsk'}).format(new Date());
  const currency=new Intl.NumberFormat('ru-RU');
  const showDate=date=>date.split('-').reverse().join('.');
  const plural = new Intl.PluralRules('ru');
  const nights = n => ({one:'ночь', few:'ночи', many:'ночей'})[plural.select(n)];
  function calculate() {
    arrival.min=today();
    const start=arrival.valueAsNumber, end=departure.valueAsNumber;
    departure.min=Number.isFinite(start) && start < 8640000000000000-dayMs
      ? new Date(start+dayMs).toISOString().slice(0,10) : arrival.min;
    estimate.value='';
    heading.textContent=normalTitle;
    confirmation.textContent=normalNote;
    const choice=house.selectedOptions[0];
    const name=choice.text;
    daily.textContent=choice.dataset.capacity+'. В обычные дни '+currency.format(Number(choice.dataset.rate))+' ₽ за дом в сутки.';
    if (!arrival.value || !departure.value) {
      period.textContent=`${name}. Выберите даты заезда и выезда.`;
    } else if (arrival.value < arrival.min || !arrival.validity.valid) {
      period.textContent='Выберите сегодняшний день или более позднюю дату заезда.';
    } else if (end<=start || !departure.validity.valid) {
      period.textContent='Выезд должен быть позже заезда.';
    } else {
      const count=(end-start)/dayMs;
      // Не приписываем праздничные цены соседним датам без решения собственника.
      const newYear = Date.UTC(new Date(start).getUTCFullYear(),11,31);
      if (start<=newYear && end>newYear) {
        heading.textContent='Новогодняя ночь';
        daily.textContent=choice.dataset.capacity+'. Праздничный тариф уточните по телефону.';
        confirmation.textContent='Администратор проверит свободные даты и назовёт стоимость и минимальный срок проживания.';
        period.textContent=`${name}, ${showDate(arrival.value)} — ${showDate(departure.value)}. ${count} ${nights(count)}. На новогоднюю ночь обычный тариф не рассчитывается.`;
        return;
      }
      const rate=Number(house.selectedOptions[0].dataset.rate);
      period.textContent=`${name} · ${showDate(arrival.value)} — ${showDate(departure.value)}. ${count} ${nights(count)} по ${currency.format(rate)} ₽.`;
      estimate.value=currency.format(rate*count)+' ₽';
    }
  }
  for(const control of [house,arrival,departure]) {
    control.addEventListener('input',calculate);
    control.addEventListener('change',calculate);
  }
  house.addEventListener('change', ()=> {
    if (location.protocol === 'file:') return;
    const url=new URL(location.href);
    url.searchParams.set('house',house.value);
    history.replaceState(null,'',url);
  });
  addEventListener('pageshow',calculate);
  calculate();
}
if ($('#calendar')) planner();
document.documentElement.classList.add('js');
