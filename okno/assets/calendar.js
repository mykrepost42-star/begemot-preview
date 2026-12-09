/* Календарь занятости базы отдыха «Бегемот». Чистый JS, без библиотек и сервера.
   Читает availability.json (только даты, без данных гостей) и показывает свободные ночи.
   Не бронь: даты подтверждаются по телефону.
   Два режима: 'guest' (выбор периода на сайте) и 'owner' (страница собственника). */
(function (global) {
  'use strict';

  var DAY = 86400000;
  var STALE_DAYS = 7;        // старше – предупреждение
  var UNUSABLE_DAYS = 30;    // старше – календарь не показываем, только «уточняйте по телефону»
  var MAX_MONTHS_AHEAD = 18;
  var TWO_MONTHS_WIDTH = 640; // от этой ширины блока показываем два месяца

  var MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  var MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  var WEEKDAYS_LONG = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];

  var DEFAULT_OBJECTS = [
    { id: 'dom-1', title: 'Дом 1', price: 5000, guests: '4 взрослых' },
    { id: 'dom-2', title: 'Дом 2', price: 6500, guests: '4 взрослых' },
    { id: 'dom-3', title: 'Дом 3', price: 6500, guests: '4 взрослых' },
    { id: 'dom-4', title: 'Дом 4', price: 6500, guests: '4 взрослых' },
    { id: 'dom-5', title: 'Дом 5', price: 6500, guests: '4 взрослых' },
    { id: 'bolshoy-dom', title: 'Большой дом', price: 15000, guests: 'до 14 человек' }
  ];
  var DEFAULT_META = { checkIn: '15:00', checkOut: '12:00', kidsFree: 'Дети до 10 лет – бесплатно' };

  /* ---------- даты: день = целое число суток от 1970-01-01 (UTC), без проблем с часовыми поясами ---------- */
  function parseDay(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '');
    if (!m) return NaN;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    var d = new Date(t);
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return NaN;
    return t / DAY;
  }
  function iso(n) { return new Date(n * DAY).toISOString().slice(0, 10); }
  function parts(n) { var d = new Date(n * DAY); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay() }; }
  function dayOf(y, m, d) { return Date.UTC(y, m, d) / DAY; }
  function localToday() { var d = new Date(); return dayOf(d.getFullYear(), d.getMonth(), d.getDate()); }
  function monthIndex(n) { var p = parts(n); return p.y * 12 + p.m; }
  function humanDate(n) { var p = parts(n); return p.d + ' ' + MONTHS_GEN[p.m]; }
  function humanLong(n) { var p = parts(n); return WEEKDAYS_LONG[p.wd] + ', ' + p.d + ' ' + MONTHS_GEN[p.m] + ' ' + p.y; }
  function plural(n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    return b === 1 ? one : many;
  }
  function money(n) { return n.toLocaleString('ru-RU') + ' ₽'; }

  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') el.textContent = attrs[k];
      else if (k === 'class') el.className = attrs[k];
      else el.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }

  /* ---------- чтение и проверка файла ---------- */
  function readData(json) {
    var res = { ok: false, problems: [], demo: false, updated: NaN, objects: [], meta: {} };
    if (!json || typeof json !== 'object' || !Array.isArray(json.objects)) {
      res.problems.push('Неверный формат файла: нет списка объектов.');
      return res;
    }
    res.demo = json.demo === true;
    res.updated = parseDay(json.updated);
    if (isNaN(res.updated)) res.problems.push('Не указана или неверна дата обновления.');
    res.meta = {
      checkIn: String(json.checkIn || DEFAULT_META.checkIn),
      checkOut: String(json.checkOut || DEFAULT_META.checkOut),
      kidsFree: String(json.kidsFree || DEFAULT_META.kidsFree)
    };
    json.objects.forEach(function (o, i) {
      o = o || {};
      var obj = { id: String(o.id || 'obj-' + i), title: String(o.title || 'Объект ' + (i + 1)), price: Number(o.price) > 0 ? Number(o.price) : 0, guests: o.guests ? String(o.guests) : '', busy: new Set() };
      var periods = [];
      (Array.isArray(o.booked) ? o.booked : []).forEach(function (p) {
        var a = parseDay(p && p.from), b = parseDay(p && p.to);
        if (isNaN(a) || isNaN(b) || b <= a) {
          res.problems.push(obj.title + ': неверный период ' + JSON.stringify(p) + ' (нужны даты ГГГГ-ММ-ДД, выезд позже заезда).');
          return;
        }
        periods.push([a, b]);
      });
      periods.sort(function (x, y) { return x[0] - y[0]; });
      var maxEnd = -Infinity;
      periods.forEach(function (p) {
        if (p[0] < maxEnd) res.problems.push(obj.title + ': периоды пересекаются около ' + humanDate(p[0]) + '.');
        maxEnd = Math.max(maxEnd, p[1]);
        for (var d = p[0]; d < p[1]; d++) obj.busy.add(d);
      });
      res.objects.push(obj);
    });
    res.ok = res.objects.length > 0;
    if (!res.ok) res.problems.push('В файле нет ни одного объекта.');
    return res;
  }

  function periodsFromBusy(set) {
    var days = Array.from(set).sort(function (a, b) { return a - b; });
    var out = [];
    days.forEach(function (d) {
      var last = out[out.length - 1];
      if (last && last.end === d) last.end = d + 1; else out.push({ start: d, end: d + 1 });
    });
    return out.map(function (p) { return { from: iso(p.start), to: iso(p.end) }; });
  }

  /* ---------- виджет ---------- */
  function mount(root, opts) {
    opts = opts || {};
    var mode = opts.mode === 'owner' ? 'owner' : 'guest';
    var today = opts.today ? parseDay(opts.today) : localToday();
    var phoneHref = opts.phoneHref || '#bron';
    var uid = 'bc' + Math.random().toString(36).slice(2, 7);
    var curMi = monthIndex(today);
    var data = null;
    var st = { obj: 0, mi: curMi, start: null, end: null, focus: today, refocus: false, cols: 1 };
    var inst = { getData: function () { return data; } };
    var el = {};

    root.classList.add('bc');
    root.setAttribute('data-mode', mode);
    root.textContent = '';

    function callButton() {
      return h('a', { class: 'bc-btn bc-call', href: phoneHref, text: 'Позвонить' });
    }

    function showFallback(reason) {
      root.textContent = '';
      root.appendChild(h('div', { class: 'bc-fallback', role: 'status' }, [
        h('h3', { text: 'Уточняйте свободные даты по телефону' }),
        h('p', { text: reason }),
        callButton()
      ]));
    }

    function currentObj() { return data.objects[st.obj]; }

    /* --- каркас --- */
    function buildShell() {
      root.textContent = '';
      el.banners = h('div', { class: 'bc-banners' });
      el.select = h('select', { id: uid + '-obj', class: 'bc-select' });
      data.objects.forEach(function (o, i) {
        el.select.appendChild(h('option', { value: String(i), text: o.title + (o.price ? ' – ' + money(o.price) + ' за сутки' : '') }));
      });
      el.select.addEventListener('change', function () {
        st.obj = +el.select.value; st.start = st.end = null;
        setStatus(''); renderAll();
      });
      el.prev = h('button', { type: 'button', class: 'bc-nav', 'aria-label': 'Предыдущий месяц', text: '‹' });
      el.next = h('button', { type: 'button', class: 'bc-nav', 'aria-label': 'Следующий месяц', text: '›' });
      el.prev.addEventListener('click', function () { shiftMonths(-1); });
      el.next.addEventListener('click', function () { shiftMonths(1); });
      el.months = h('div', { class: 'bc-months' });
      el.months.addEventListener('click', onClick);
      el.months.addEventListener('keydown', onKey);
      el.months.addEventListener('focusin', function (e) {
        var b = e.target.closest ? e.target.closest('[data-day]') : null;
        if (b) st.focus = +b.getAttribute('data-day');
      });
      el.status = h('p', { class: 'bc-status', role: 'status', 'aria-live': 'polite' });
      el.summary = h('div', { class: 'bc-summary' });
      el.legend = h('ul', { class: 'bc-legend', 'aria-label': 'Обозначения' }, [
        legendItem('is-free', 'свободно'), legendItem('is-busy', 'занято'),
        legendItem('is-start', mode === 'owner' ? 'нажмите, чтобы изменить' : 'выбранный период'), legendItem('is-free is-turnover', 'уголок: в этот день выезжают гости'), legendItem('is-past', 'прошло')
      ]);
      root.appendChild(el.banners);
      root.appendChild(h('div', { class: 'bc-toolbar' }, [
        h('label', { class: 'bc-field', for: uid + '-obj' }, [h('span', { text: 'Объект' }), el.select]),
        h('div', { class: 'bc-navwrap' }, [el.prev, el.next])
      ]));
      root.appendChild(el.months);
      root.appendChild(el.legend);
      root.appendChild(el.status);
      root.appendChild(el.summary);
      if (mode === 'guest') {
        root.appendChild(h('div', { class: 'bc-foot' }, [
          h('p', { class: 'bc-note', text: 'Это не бронь: подтвердите даты по телефону.' }),
          callButton()
        ]));
      }
    }
    function legendItem(cls, text) {
      return h('li', {}, [h('span', { class: 'bc-key bc-day ' + cls, 'aria-hidden': 'true' }), text]);
    }

    function renderBanners() {
      el.banners.textContent = '';
      if (data.demo) el.banners.appendChild(h('p', { class: 'bc-banner bc-demo', text: 'Тестовые данные: занятость придумана для проверки календаря.' }));
      if (mode === 'owner') return;
      var age = today - data.updated;
      var warn = [];
      if (age > STALE_DAYS) warn.push('Данные обновлялись ' + age + ' ' + plural(age, 'день', 'дня', 'дней') + ' назад, часть дат могла измениться.');
      if (data.problems.length) warn.push('В файле занятости есть ошибки.');
      if (warn.length) {
        el.banners.appendChild(h('p', { class: 'bc-banner bc-warn', role: 'alert', text: warn.join(' ') + ' Это не бронь: подтвердите даты по телефону.' }));
      }
      el.banners.appendChild(h('p', { class: 'bc-updated', text: 'Занятость обновлена: ' + humanDate(data.updated) + ' ' + parts(data.updated).y }));
    }

    /* --- логика выбора --- */
    function firstBusyAfter(from) {
      var busy = currentObj().busy;
      for (var d = from + 1; d < from + 800; d++) if (busy.has(d)) return d;
      return Infinity;
    }
    function isFreeNight(d) { return d >= today && !currentObj().busy.has(d); }
    function setStatus(t) { el.status.textContent = t; }

    function canPick(d) {
      if (mode === 'owner') return d >= today;
      if (d < today) return false;
      if (!currentObj().busy.has(d)) return true;
      return st.start != null && st.end == null && d > st.start && d === firstBusyAfter(st.start);
    }

    function onClick(e) {
      var b = e.target.closest('.bc-day[data-day]');
      if (!b) return;
      var d = +b.getAttribute('data-day');
      st.focus = d;
      if (mode === 'owner') return toggleOwner(d);
      if (!canPick(d)) {
        setStatus(d < today ? 'Эта дата уже прошла.' : 'Эта ночь занята. Выберите свободную дату.');
        return;
      }
      var busy = currentObj().busy;
      if (st.start == null || st.end != null) {
        st.start = d; st.end = null;
        setStatus('Заезд ' + humanDate(d) + '. Теперь выберите дату выезда.');
      } else if (d === st.start) {
        st.start = null; setStatus('Выбор сброшен.');
      } else if (d > st.start && d <= firstBusyAfter(st.start)) {
        st.end = d; setStatus('Период выбран: ' + (d - st.start) + ' ' + plural(d - st.start, 'ночь', 'ночи', 'ночей') + '.');
      } else if (!busy.has(d)) {
        // дата раньше заезда или за занятой ночью: начинаем выбор заново
        st.start = d; st.end = null;
        setStatus('Заезд ' + humanDate(d) + '. Теперь выберите дату выезда.');
      }
      st.refocus = true; renderAll();
    }

    function toggleOwner(d) {
      var busy = currentObj().busy;
      if (d < today) return;
      if (busy.has(d)) busy.delete(d); else busy.add(d);
      setStatus(humanDate(d) + (busy.has(d) ? ': отмечено как занятая ночь.' : ': ночь свободна.'));
      st.refocus = true; renderAll();
      if (opts.onChange) opts.onChange(inst);
    }

    function onKey(e) {
      var delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      var target;
      if (delta) target = st.focus + delta;
      else if (e.key === 'PageDown' || e.key === 'PageUp') {
        var p = parts(st.focus), mi = monthIndex(st.focus) + (e.key === 'PageDown' ? 1 : -1);
        var y = Math.floor(mi / 12), m = ((mi % 12) + 12) % 12;
        target = Math.min(dayOf(y, m, p.d), dayOf(y, m + 1, 1) - 1);
      } else return;
      e.preventDefault();
      moveFocus(target);
    }
    function moveFocus(target) {
      var lo = dayOf(parts(today).y, parts(today).m, 1);
      var hi = dayOf(Math.floor((curMi + MAX_MONTHS_AHEAD) / 12), (curMi + MAX_MONTHS_AHEAD) % 12 + 1, 1) - 1;
      target = Math.max(lo, Math.min(hi, target));
      var tm = monthIndex(target), n = st.cols;
      if (tm < st.mi) st.mi = tm; else if (tm > st.mi + n - 1) st.mi = tm - n + 1;
      st.focus = target; st.refocus = true; renderMonths();
    }
    function shiftMonths(k) {
      st.mi = Math.max(curMi, Math.min(curMi + MAX_MONTHS_AHEAD - st.cols + 1, st.mi + k));
      renderMonths();
    }

    /* --- отрисовка месяцев --- */
    function dayClasses(d) {
      var busy = currentObj().busy;
      var cls = ['bc-day'];
      if (d < today) { cls.push('is-past'); return cls; }
      cls.push(busy.has(d) ? 'is-busy' : 'is-free');
      if (mode === 'guest') {
        if (st.start === d) cls.push('is-start');
        if (st.end === d) cls.push('is-end');
        if (st.start != null && st.end != null && d > st.start && d < st.end) cls.push('is-range');
        if (!busy.has(d) && busy.has(d - 1) && d !== st.start) cls.push('is-turnover');
        if (st.start != null && st.end == null && busy.has(d) && canPick(d)) cls.push('is-checkout-ok');
      }
      return cls;
    }
    function dayLabel(d, cls) {
      var s = humanLong(d) + ': ';
      if (cls.indexOf('is-past') >= 0) return s + 'прошедшая дата';
      if (mode === 'owner') return s + (cls.indexOf('is-busy') >= 0 ? 'ночь занята, нажмите, чтобы освободить' : 'ночь свободна, нажмите, чтобы отметить занятой');
      if (cls.indexOf('is-start') >= 0) return s + 'заезд';
      if (cls.indexOf('is-end') >= 0) return s + 'выезд';
      if (cls.indexOf('is-checkout-ok') >= 0) return s + 'ночь занята, но можно выбрать днём выезда';
      if (cls.indexOf('is-busy') >= 0) return s + 'занято';
      if (cls.indexOf('is-range') >= 0) return s + 'входит в выбранный период';
      return s + 'свободно' + (cls.indexOf('is-turnover') >= 0 ? ', в этот день выезжают предыдущие гости' : '');
    }
    function buildMonth(mi) {
      var y = Math.floor(mi / 12), m = mi % 12;
      var first = dayOf(y, m, 1), count = dayOf(y, m + 1, 1) - first;
      var offset = (parts(first).wd + 6) % 7;
      var titleId = uid + '-m' + mi;
      var grid = h('div', { class: 'bc-grid', role: 'grid', 'aria-labelledby': titleId });
      var head = h('div', { class: 'bc-row', role: 'row' });
      WEEKDAYS.forEach(function (w) { head.appendChild(h('div', { class: 'bc-wd', role: 'columnheader', text: w })); });
      grid.appendChild(head);
      var row = h('div', { class: 'bc-row', role: 'row' });
      for (var i = 0; i < offset; i++) row.appendChild(h('div', { class: 'bc-empty', role: 'gridcell', 'aria-hidden': 'true' }));
      for (var n = 0; n < count; n++) {
        var d = first + n, cls = dayClasses(d), pickable = canPick(d);
        var b = h('button', {
          type: 'button', role: 'gridcell', class: cls.join(' '), 'data-day': String(d), text: String(n + 1),
          'aria-label': dayLabel(d, cls), tabindex: d === st.focus ? '0' : '-1'
        });
        if (!pickable) b.setAttribute('aria-disabled', 'true');
        if (mode === 'guest' && (cls.indexOf('is-start') >= 0 || cls.indexOf('is-end') >= 0)) b.setAttribute('aria-selected', 'true');
        row.appendChild(b);
        if ((offset + n + 1) % 7 === 0 || n === count - 1) { grid.appendChild(row); row = h('div', { class: 'bc-row', role: 'row' }); }
      }
      return h('section', { class: 'bc-month' }, [h('h3', { id: titleId, class: 'bc-month-title', text: MONTHS[m] + ' ' + y }), grid]);
    }
    function renderMonths() {
      st.cols = root.clientWidth >= TWO_MONTHS_WIDTH ? 2 : 1;
      st.mi = Math.max(curMi, Math.min(curMi + MAX_MONTHS_AHEAD - st.cols + 1, st.mi));
      var fm = monthIndex(st.focus);
      if (fm < st.mi || fm > st.mi + st.cols - 1) st.focus = Math.max(today, dayOf(Math.floor(st.mi / 12), st.mi % 12, 1));
      el.months.textContent = '';
      el.months.style.setProperty('--bc-cols', String(st.cols));
      for (var i = 0; i < st.cols; i++) el.months.appendChild(buildMonth(st.mi + i));
      el.prev.disabled = st.mi <= curMi;
      el.next.disabled = st.mi + st.cols - 1 >= curMi + MAX_MONTHS_AHEAD;
      if (st.refocus) {
        var b = el.months.querySelector('[data-day="' + st.focus + '"]');
        if (b) b.focus();
        st.refocus = false;
      }
    }

    function renderSummary() {
      var o = currentObj(), box = el.summary;
      box.textContent = '';
      if (mode === 'owner') {
        var ps = periodsFromBusy(o.busy);
        box.appendChild(h('p', {}, [h('strong', { text: o.title + ': ' }), ps.length ? ps.length + ' ' + plural(ps.length, 'период', 'периода', 'периодов') + ' занятости, ' + o.busy.size + ' ' + plural(o.busy.size, 'ночь', 'ночи', 'ночей') + '.' : 'занятых ночей нет.']));
        return;
      }
      if (st.start == null) { box.appendChild(h('p', { class: 'bc-hint', text: 'Выберите дату заезда: нажмите на свободный день.' })); return; }
      var lines = [h('p', {}, [h('strong', { text: 'Заезд: ' }), humanDate(st.start) + ' с ' + data.meta.checkIn])];
      if (st.end == null) {
        lines.push(h('p', { class: 'bc-hint', text: 'Теперь выберите дату выезда.' }));
      } else {
        var nights = st.end - st.start;
        lines.push(h('p', {}, [h('strong', { text: 'Выезд: ' }), humanDate(st.end) + ' до ' + data.meta.checkOut]));
        lines.push(h('p', {}, [h('strong', { text: nights + ' ' + plural(nights, 'ночь', 'ночи', 'ночей') })]));
        if (o.price) {
          lines.push(h('p', { class: 'bc-price' }, [
            h('strong', { text: 'Ориентировочно: ' + money(nights * o.price) }),
            ' (' + money(o.price) + ' × ' + nights + '). Итоговую стоимость подтвердим по телефону.'
          ]));
        } else lines.push(h('p', { text: 'Стоимость уточняйте по телефону.' }));
        lines.push(h('p', { class: 'bc-kids', text: data.meta.kidsFree + '.' }));
      }
      lines.push(h('button', { type: 'button', class: 'bc-btn bc-reset', text: 'Сбросить даты' }));
      lines.forEach(function (l) { box.appendChild(l); });
      box.querySelector('.bc-reset').addEventListener('click', function () { st.start = st.end = null; setStatus('Выбор сброшен.'); renderAll(); });
    }

    function renderAll() { renderMonths(); renderSummary(); }

    /* --- запуск --- */
    function start(json, fromTemplate) {
      var parsed = readData(json);
      if (!parsed.ok) { showFallback('Файл занятости не удалось прочитать.'); return; }
      if (mode === 'guest') {
        var age = today - parsed.updated;
        if (isNaN(parsed.updated) || age > UNUSABLE_DAYS) { showFallback('Данные о занятости устарели.'); return; }
      }
      data = parsed; data.fromTemplate = !!fromTemplate;
      st.obj = 0; st.start = st.end = null;
      buildShell(); renderBanners(); setStatus(''); renderAll();
      if (opts.onLoad) opts.onLoad(inst);
    }
    global.addEventListener('resize', function () {
      if (!data) return;
      var cols = root.clientWidth >= TWO_MONTHS_WIDTH ? 2 : 1;
      if (cols !== st.cols) renderMonths();
    });

    inst.load = function (json) { start(json, false); };
    inst.setDemo = function (v) { if (data) { data.demo = !!v; renderBanners(); } };
    inst.exportData = function () {
      return {
        demo: !!data.demo, version: 1, updated: iso(today),
        note: 'Только даты занятости, без персональных данных гостей. to = день выезда, ночь выезда не занята.',
        checkIn: data.meta.checkIn, checkOut: data.meta.checkOut, kidsFree: data.meta.kidsFree,
        objects: data.objects.map(function (o) {
          return { id: o.id, title: o.title, price: o.price, guests: o.guests, booked: periodsFromBusy(o.busy) };
        })
      };
    };

    var ready;
    if (opts.data) ready = Promise.resolve(opts.data);
    else ready = fetch(opts.src || 'availability.sample.json', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
    ready.then(function (json) { start(json, false); }).catch(function () {
      if (mode === 'owner') {
        // файл не открылся (например, страница открыта без сервера): начинаем с пустого списка
        start({ demo: false, version: 1, updated: iso(today), objects: DEFAULT_OBJECTS.map(function (o) { return Object.assign({ booked: [] }, o); }) }, true);
      } else showFallback('Календарь сейчас недоступен.');
    });
    return inst;
  }

  global.BegemotCalendar = { mount: mount, readData: readData, periodsFromBusy: periodsFromBusy };
})(window);
