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
  const visible = [...document.querySelectorAll('main .channels, main [data-write]')].some(link => {
    const rect=link.getBoundingClientRect();
    return rect.top>0 && rect.bottom<innerHeight;
  });
  const focus=document.activeElement;
  const result=$('.result')?.getBoundingClientRect();
  const reading = result && result.top < innerHeight && result.bottom > 0;
  const choosing = [...document.querySelectorAll('#houses,.detail,.calculator,.selection:not([hidden])')].some(el=>{
    const r=el.getBoundingClientRect();
    return r.top<innerHeight && r.bottom>0;
  });
  const occupied=focus?.closest('main') && focus.getBoundingClientRect().bottom>innerHeight-78;
  dock.classList.toggle('active', !reading && !choosing && !occupied && !visible &&
    $('.top').getBoundingClientRect().bottom <= 0 && $('footer').getBoundingClientRect().top > innerHeight - 70);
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
addEventListener('focusout', onScroll);
syncDock();

const cards = $('.cards');
if (cards) {
  let items = [...cards.children];
  const [back, next] = document.querySelectorAll('[data-house-step]');
  // На телефоне можно перелистывать дома пальцем или кнопками.
  const selected = () => items.length<2?0:Math.round(cards.scrollLeft / (items[1].offsetLeft - items[0].offsetLeft || 1));
  function updateHouse() {
    if(!items.length) return;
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
  cards.addEventListener('filtered',()=>{
    items=[...cards.children].filter(item=>!item.hidden);
    cards.scrollTo({left:0,behavior:'instant'});
    $('.browse').hidden=items.length<=1;
    updateHouse();
  });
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

document.documentElement.classList.add('js');
