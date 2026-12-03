/* Окно собственника «Бегемот» (демо): заявки, календарь, дома, вид для гостя.
   Без библиотек и серверной части. Все пользовательские строки вставляются через textContent. */
(function () {
  'use strict';

  var D = window.OknoData;
  var store = D.createStore();
  var TABS = [
    { id: 'today', label: 'Сегодня', icon: ['M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'] },
    { id: 'requests', label: 'Заявки', icon: ['M4 6h16v12H4z', 'M4 7l8 6 8-6'] },
    { id: 'calendar', label: 'Календарь', icon: ['M4 6h16v14H4z', 'M4 10h16M8 3v4M16 3v4'] },
    { id: 'houses', label: 'Дома', icon: ['M3 12 12 4l9 8', 'M6 11v9h12v-9M10 20v-5h4v5'] },
    { id: 'guest', label: 'Как видит гость', icon: ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z', 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'] }
  ];
  var app = {
    state: store.load(), tab: 'today', calHouse: 'dom-1', month: null, sel: null,
    reqMsg: {}, reqTop: null, sheetMsg: null, sheetName: '', refocus: '', toastTimer: 0, jsonOpen: false, askReset: false
  };
  var t0 = D.todayDay();
  app.month = { y: new Date(t0 * 86400000).getUTCFullYear(), m: new Date(t0 * 86400000).getUTCMonth() };

  /* ---------- помощники ---------- */
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function $(id) { return document.getElementById(id); }
  function clear(e) { e.textContent = ''; return e; }
  function today() { return D.todayDay(); }
  function guestsText(n) { return n + ' ' + D.plural(n, 'гость', 'гостя', 'гостей'); }
  function houseOf(id) { return D.houseById(app.state, id); }
  function msg(kind, text) { return h('p', { class: 'msg ' + kind, text: text }); }
  function toast(text) {
    var t = $('toast');
    t.textContent = text; t.classList.add('show');
    clearTimeout(app.toastTimer);
    app.toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3800);
  }
  function commit(next, skip) {
    app.state = next;
    store.save(next);
    renderAll(skip);
  }
  function newId(state, prefix) { var n = state.seq + 1; return { id: prefix + n, seq: n }; }
  function prepayText(house, from, to, guests) {
    var e = D.estimate(house, from, to, guests);
    var s = 'Ориентировочная предоплата 30 %: ' + D.money(e.prepay) + ' (всего около ' + D.money(e.total) + ' за ' + D.nightsText(e.nights) + ')';
    if (e.extra) s += '; учтено ' + e.extra + ' ' + D.plural(e.extra, 'гость', 'гостя', 'гостей') + ' сверх вместимости по ' + D.EXTRA_GUEST_FEE + ' ₽ в сутки';
    return s + '.';
  }
  function bookingLine(b) {
    var parts = [D.fmtRange(b.from, b.to)];
    if (b.kind === 'block') parts.push('закрыто: ' + (b.name || 'без причины'));
    else {
      parts.push(b.name);
      if (b.guests) parts.push(guestsText(b.guests));
      if (b.source) parts.push(b.source);
      parts.push(b.prepaid ? 'предоплата получена' : 'предоплата не получена');
    }
    return parts.join(' · ');
  }

  /* ---------- плашка демо и сброс ---------- */
  function renderDemoBar() {
    var box = clear($('reset-box'));
    if (!app.askReset) {
      box.appendChild(h('button', { type: 'button', class: 'btn ghost small', id: 'reset-open', text: 'Сбросить учебные данные', onclick: function () { app.askReset = true; renderDemoBar(); $('reset-yes').focus(); } }));
    } else {
      box.appendChild(h('span', { class: 'ask', text: 'Вернуть учебный набор? Ваши отметки пропадут.' }));
      box.appendChild(h('button', { type: 'button', class: 'btn small', id: 'reset-yes', text: 'Да, сбросить', onclick: doReset }));
      box.appendChild(h('button', { type: 'button', class: 'btn ghost small', id: 'reset-no', text: 'Отмена', onclick: function () { app.askReset = false; renderDemoBar(); $('reset-open').focus(); } }));
    }
    var note = $('store-note');
    note.hidden = store.isPersistent();
    note.textContent = store.isPersistent() ? '' : 'Хранилище браузера недоступно: отметки живут только до закрытия или обновления страницы.';
  }
  function doReset() {
    app.askReset = false; app.sel = null; app.reqMsg = {}; app.reqTop = null; app.sheetMsg = null; app.sheetName = '';
    app.month = { y: new Date(today() * 86400000).getUTCFullYear(), m: new Date(today() * 86400000).getUTCMonth() };
    commit(store.reset());
    renderDemoBar();
    $('reset-open').focus();
    toast('Учебные данные возвращены.');
  }

  /* ---------- вкладки ---------- */
  function buildTabs() {
    var inner = h('div', { class: 'tabbar-in' });
    TABS.forEach(function (t) {
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
      t.icon.forEach(function (d) { var p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); svg.appendChild(p); });
      var btn = h('button', { type: 'button', class: 'tab', 'data-tab': t.id, onclick: function () { setTab(t.id, true); } });
      btn.appendChild(svg);
      btn.appendChild(h('span', { class: 'tab-label', text: t.label }));
      inner.appendChild(btn);
    });
    $('tabbar').appendChild(inner);
  }
  function setTab(id, userAction) {
    app.tab = id;
    TABS.forEach(function (t) {
      $('view-' + t.id).hidden = t.id !== id;
      var b = document.querySelector('.tab[data-tab="' + t.id + '"]');
      if (t.id === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (id === 'guest') renderGuest();
    renderSheet();
    if (userAction) {
      window.scrollTo(0, 0);
      var head = $('view-' + id).querySelector('h2');
      if (head) { head.setAttribute('tabindex', '-1'); head.focus({ preventScroll: true }); }
    }
  }
  function updateBadge() {
    var n = app.state.requests.filter(function (r) { return r.status === 'new'; }).length;
    var lab = document.querySelector('.tab[data-tab="requests"] .tab-label');
    clear(lab).appendChild(document.createTextNode('Заявки'));
    if (n) { lab.appendChild(document.createTextNode(' ')); lab.appendChild(h('span', { class: 'badge', 'aria-label': 'новых: ' + n, text: String(n) })); }
  }

  /* ---------- Сегодня ---------- */
  function listCard(title, items, emptyText) {
    var card = h('div', { class: 'card' }, [h('h3', { text: title })]);
    if (!items.length) { card.appendChild(h('p', { class: 'empty', text: emptyText })); return card; }
    var ul = h('ul', { class: 'list' });
    items.forEach(function (b) {
      var line = houseOf(b.house).title + ' · ' + (b.kind === 'block' ? 'закрыто: ' + b.name : b.name + ' · ' + guestsText(b.guests) + ' · ' + (b.prepaid ? 'предоплата получена' : 'предоплата не получена'));
      ul.appendChild(h('li', { text: line }));
    });
    card.appendChild(ul);
    return card;
  }
  function renderToday() {
    var v = clear($('view-today')), s = app.state, t = today(), tIso = D.toIso(t);
    v.appendChild(h('h2', { id: 'h-today', text: 'Сегодня, ' + D.fmtDate(tIso) }));
    var newCount = s.requests.filter(function (r) { return r.status === 'new'; }).length;
    var free = s.houses.filter(function (x) { return !D.bookingOnNight(s, x.id, t); }).length;
    v.appendChild(h('div', { class: 'stats' }, [
      h('button', { type: 'button', class: 'stat', id: 'stat-new', onclick: function () { setTab('requests', true); } }, [h('b', { text: String(newCount) }), h('span', { text: 'новых заявок ждут ответа' })]),
      h('div', { class: 'stat', id: 'stat-free' }, [h('b', { text: free + ' из ' + s.houses.length }), h('span', { text: 'домов свободно сегодня' })])
    ]));
    var arr = s.bookings.filter(function (b) { return b.from === tIso && b.kind === 'booking'; });
    var dep = s.bookings.filter(function (b) { return b.to === tIso && b.kind === 'booking'; });
    v.appendChild(h('div', { class: 'two-col' }, [listCard('Заезды сегодня (с 15:00)', arr, 'Сегодня никто не заезжает.'), listCard('Выезды сегодня (до 12:00)', dep, 'Сегодня никто не выезжает.')]));

    var load = h('div', { class: 'card', style: 'margin-top:14px' }, [h('h3', { text: 'Загрузка на 7 дней вперёд' })]);
    var days = h('div', {});
    for (var i = 0; i < 7; i++) days.appendChild(h('span', { text: String(new Date((t + i) * 86400000).getUTCDate()) }));
    load.appendChild(h('div', { class: 'strip-days' }, [h('span'), days, h('span')]));
    s.houses.forEach(function (x) {
      var strip = h('div', { class: 'strip' }), busy = 0;
      for (var k = 0; k < 7; k++) {
        var b = D.bookingOnNight(s, x.id, t + k), cls = '';
        if (b) { busy++; cls = b.kind === 'block' ? 'k' : 'b'; }
        strip.appendChild(h('i', { class: cls, title: D.fmtDate(D.toIso(t + k)) + (b ? (b.kind === 'block' ? ': закрыто' : ': занято') : ': свободно') }));
      }
      strip.setAttribute('role', 'img'); strip.setAttribute('aria-label', x.title + ': занято ночей ' + busy + ' из 7');
      load.appendChild(h('div', { class: 'load-row' }, [h('span', { class: 'load-name', text: x.title }), strip, h('span', { class: 'load-n', text: busy + '/7' })]));
    });
    load.appendChild(h('div', { class: 'legend' }, [h('span', { class: 'lb', text: 'бронь' }), h('span', { class: 'lk', text: 'закрыто (ремонт, для себя)' }), h('span', { text: 'свободно' })]));
    v.appendChild(load);

    var hint = h('details', { class: 'hint-box' }, [h('summary', { text: 'Как поставить на экран телефона' })]);
    hint.appendChild(h('ul', {}, [
      h('li', { text: 'iPhone, Safari: нажмите «Поделиться», затем «На экран “Домой”».' }),
      h('li', { text: 'Android, Chrome: откройте меню (три точки), затем «Добавить на главный экран».' }),
      h('li', { text: 'Значок откроет окно на весь экран, как приложение. Отдельной установки нет, это ярлык на страницу.' })
    ]));
    v.appendChild(hint);
  }

  /* ---------- Заявки ---------- */
  function requestCard(r) {
    var s = app.state, x = houseOf(r.house);
    var card = h('article', { class: 'req', 'data-req': r.id });
    card.appendChild(h('div', { class: 'req-top' }, [h('strong', { text: r.name }), h('span', { class: 'tag ' + r.status, text: D.STATUS[r.status] })]));
    card.appendChild(h('p', { text: x.title + ' · ' + D.fmtRange(r.from, r.to) }));
    card.appendChild(h('p', { text: guestsText(r.guests) + ' · источник: ' + r.source }));
    if (r.comment) card.appendChild(h('p', { text: 'Примечание: ' + r.comment }));
    if (r.status !== 'rejected') {
      var cb = h('input', { type: 'checkbox', id: 'pp-' + r.id, onchange: function (e) { setRequestPrepaid(r.id, e.target.checked); } });
      cb.checked = !!r.prepaid;
      card.appendChild(h('label', { class: 'check', for: 'pp-' + r.id }, [cb, 'Предоплата получена']));
    }
    if (r.status === 'confirmed') {
      var linked = s.bookings.some(function (b) { return b.id === r.bookingId; });
      card.appendChild(h('p', { text: linked ? 'Бронь создана в календаре.' : 'Бронь из календаря удалена.' }));
      card.appendChild(h('p', { text: prepayText(x, r.from, r.to, r.guests) }));
    }
    if (r.status === 'new') {
      card.appendChild(h('div', { class: 'btn-row' }, [
        h('button', { type: 'button', class: 'btn', 'data-act': 'confirm', text: 'Подтвердить', onclick: function () { confirmRequest(r.id); } }),
        h('button', { type: 'button', class: 'btn danger', 'data-act': 'reject', text: 'Отклонить', onclick: function () { rejectRequest(r.id); } })
      ]));
    }
    var m = app.reqMsg[r.id];
    if (m) card.appendChild(msg(m.kind, m.text));
    return card;
  }
  function renderRequests() {
    var v = clear($('view-requests'));
    v.appendChild(h('h2', { id: 'h-requests', text: 'Заявки' }));
    v.appendChild(h('p', { class: 'lead', text: 'Здесь собраны обращения гостей. В рабочей версии заявки с сайта будут приходить сюда сами; в демо они учебные.' }));
    v.appendChild(h('div', { class: 'btn-row' }, [h('button', { type: 'button', class: 'btn', id: 'add-phone', text: 'Добавить бронь по телефону', onclick: function () { openBookingDialog({ mode: 'add', kind: 'booking' }); } })]));
    if (app.reqTop) v.appendChild(msg(app.reqTop.kind, app.reqTop.text));
    var order = { new: 0, confirmed: 1, rejected: 2 };
    var list = app.state.requests.slice().sort(function (a, b) { return order[a.status] - order[b.status]; });
    var grid = h('div', { class: 'req-grid', style: 'margin-top:12px' });
    list.forEach(function (r) { grid.appendChild(requestCard(r)); });
    v.appendChild(grid);
  }
  function patchRequest(s, id, patch) {
    return Object.assign({}, s, { requests: s.requests.map(function (r) { return r.id === id ? Object.assign({}, r, patch) : r; }) });
  }
  function confirmRequest(id) {
    var s = app.state, r = s.requests.filter(function (q) { return q.id === id; })[0];
    var err = D.validatePeriod(r.from, r.to, today());
    var conflicts = err ? [] : D.conflictsFor(s, r.house, r.from, r.to, '');
    if (err) app.reqMsg[id] = { kind: 'err', text: 'Нельзя подтвердить: ' + err };
    else if (conflicts.length) {
      app.reqMsg[id] = { kind: 'err', text: 'Нельзя подтвердить: даты пересекаются с чужой бронью. ' + conflicts.map(function (b) { return D.describeBooking(s, b); }).join('; ') + '.' };
    } else {
      var n = newId(s, 'b');
      var booking = { id: n.id, kind: 'booking', house: r.house, from: r.from, to: r.to, name: r.name, guests: r.guests, source: r.source, prepaid: r.prepaid, requestId: r.id };
      var next = Object.assign({}, s, { seq: n.seq, bookings: s.bookings.concat([booking]) });
      next = patchRequest(next, id, { status: 'confirmed', bookingId: n.id });
      app.reqMsg[id] = { kind: 'ok', text: 'Подтверждено, бронь добавлена в календарь. ' + prepayText(houseOf(r.house), r.from, r.to, r.guests) };
      commit(next);
      focusReq(id);
      return;
    }
    renderRequests(); focusReq(id);
  }
  function rejectRequest(id) {
    app.reqMsg[id] = { kind: 'info', text: 'Заявка отклонена. Гостю сообщение в демо не отправляется; в рабочей версии ответ вы отправите сами или он уйдёт по вашей кнопке.' };
    commit(patchRequest(app.state, id, { status: 'rejected', comment: 'Отклонено собственником' }));
    focusReq(id);
  }
  function setRequestPrepaid(id, value) {
    var s = patchRequest(app.state, id, { prepaid: value });
    var r = s.requests.filter(function (q) { return q.id === id; })[0];
    if (r.bookingId) s = Object.assign({}, s, { bookings: s.bookings.map(function (b) { return b.id === r.bookingId ? Object.assign({}, b, { prepaid: value }) : b; }) });
    commit(s);
    var cb = $('pp-' + id); if (cb) cb.focus();
  }
  function focusReq(id) {
    var c = document.querySelector('[data-req="' + id + '"]');
    if (c) { c.setAttribute('tabindex', '-1'); c.focus({ preventScroll: true }); }
  }

  /* ---------- диалог брони (по телефону / изменение) ---------- */
  function openBookingDialog(o) {
    var s = app.state, dlg = $('booking-dialog'), edit = o.mode === 'edit', b = o.booking || null;
    var isBlock = (b ? b.kind : o.kind) === 'block';
    var t = today();
    var init = b || { house: app.calHouse, from: D.toIso(t), to: D.toIso(t + 1), guests: 2, name: '', source: 'Телефон', prepaid: false };
    clear(dlg);
    var houseSel = h('select', { id: 'f-house' }, s.houses.map(function (x) { return h('option', { value: x.id, text: x.title + ' (' + D.money(x.price) + ')' }); }));
    houseSel.value = init.house;
    var from = h('input', { type: 'date', id: 'f-from', required: true, min: edit ? null : D.toIso(t) }); from.value = init.from;
    var to = h('input', { type: 'date', id: 'f-to', required: true }); to.value = init.to;
    var guests = h('input', { type: 'number', id: 'f-guests', min: '1', max: '30', inputmode: 'numeric' }); guests.value = init.guests || 2;
    var name = h('input', { type: 'text', id: 'f-name', maxlength: '60', autocomplete: 'off' }); name.value = init.name || '';
    var src = h('select', { id: 'f-source' }, D.SOURCES.map(function (x) { return h('option', { value: x, text: x }); })); src.value = init.source || 'Телефон';
    var pp = h('input', { type: 'checkbox', id: 'f-prepaid' }); pp.checked = !!init.prepaid;
    var est = h('p', { class: 'msg info', id: 'f-estimate' });
    var err = h('div', { id: 'f-error', role: 'alert' });
    function field(label, id, input) { return h('div', { class: 'field' }, [h('label', { for: id, text: label }), input]); }
    function refreshEstimate() {
      if (isBlock) { est.hidden = true; return; }
      var e = D.validatePeriod(from.value, to.value, 0);
      est.textContent = e ? '' : prepayText(D.houseById(s, houseSel.value), from.value, to.value, Number(guests.value) || 0);
      est.hidden = !!e;
    }
    [houseSel, from, to, guests].forEach(function (x) { x.addEventListener('input', refreshEstimate); });
    var form = h('form', { novalidate: true }, [
      h('h2', { id: 'dlg-title', text: isBlock ? 'Изменить закрытие дат' : edit ? 'Изменить бронь' : 'Добавить бронь по телефону' }),
      field('Дом', 'f-house', houseSel),
      field('Заезд (с 15:00)', 'f-from', from),
      field('Выезд (до 12:00)', 'f-to', to)
    ]);
    if (!isBlock) {
      form.appendChild(field('Сколько гостей (без детей до 10 лет)', 'f-guests', guests));
      form.appendChild(field('Имя гостя', 'f-name', name));
      form.appendChild(field('Откуда узнал о базе', 'f-source', src));
      form.appendChild(h('label', { class: 'check', for: 'f-prepaid' }, [pp, 'Предоплата получена']));
    } else form.appendChild(field('Причина', 'f-name', name));
    form.appendChild(est); form.appendChild(err);
    form.appendChild(h('div', { class: 'btn-row' }, [
      h('button', { type: 'submit', class: 'btn', id: 'f-save', text: edit ? 'Сохранить' : 'Добавить в календарь' }),
      h('button', { type: 'button', class: 'btn ghost', id: 'f-cancel', text: 'Отмена', onclick: function () { closeDialog(); } })
    ]));
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var nm = name.value.trim(), gn = Math.floor(Number(guests.value));
      var houseId = houseSel.value;
      var e = D.validatePeriod(from.value, to.value, edit ? Math.min(t, D.toDay(init.from)) : t);
      if (!e && !isBlock && !nm) e = 'Укажите имя гостя.';
      if (!e && !isBlock && !(gn >= 1 && gn <= 30)) e = 'Число гостей: от 1 до 30.';
      if (e) { clear(err).appendChild(msg('err', e)); return; }
      var conflicts = D.conflictsFor(s, houseId, from.value, to.value, b ? b.id : '');
      if (conflicts.length) {
        clear(err).appendChild(msg('err', 'Сохранить нельзя: даты пересекаются. ' + conflicts.map(function (c) { return D.describeBooking(s, c); }).join('; ') + '.'));
        return;
      }
      var rec = { house: houseId, from: from.value, to: to.value, name: nm || 'Закрыто', guests: isBlock ? 0 : gn, source: isBlock ? '' : src.value, prepaid: isBlock ? false : pp.checked };
      var next;
      if (edit) next = Object.assign({}, s, { bookings: s.bookings.map(function (x) { return x.id === b.id ? Object.assign({}, x, rec) : x; }) });
      else { var n = newId(s, 'b'); next = Object.assign({}, s, { seq: n.seq, bookings: s.bookings.concat([Object.assign({ id: n.id, kind: 'booking' }, rec)]) }); }
      closeDialog();
      if (!edit) app.reqTop = { kind: 'ok', text: 'Бронь добавлена: ' + D.houseById(next, houseId).title + ', ' + D.fmtRange(rec.from, rec.to) + ', ' + nm + '. ' + prepayText(D.houseById(next, houseId), rec.from, rec.to, gn) + ' Она уже в разделе «Календарь» и на сайте.' };
      app.calHouse = houseId;
      commit(next);
      toast(edit ? 'Изменения сохранены.' : 'Бронь добавлена.');
    });
    dlg.appendChild(form);
    refreshEstimate();
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    (isBlock ? name : edit ? from : name).focus();
  }
  function closeDialog() { var d = $('booking-dialog'); if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); }

  /* ---------- Календарь ---------- */
  function selPeriod() {
    if (!app.sel) return null;
    var a = D.toDay(app.sel.a), b = app.sel.b ? D.toDay(app.sel.b) : a + 1;
    return { from: D.toIso(Math.min(a, b)), to: D.toIso(app.sel.b ? Math.max(a, b) : a + 1) };
  }
  function monthShift(k) {
    var m = app.month.m + k, y = app.month.y;
    while (m < 0) { m += 12; y--; }
    while (m > 11) { m -= 12; y++; }
    app.month = { y: y, m: m };
    renderCalendar();
  }
  function renderCalendar() {
    var v = clear($('view-calendar')), s = app.state, t = today(), hs = houseOf(app.calHouse);
    v.appendChild(h('h2', { id: 'h-calendar', text: 'Календарь' }));
    var sel = h('select', { id: 'cal-house', onchange: function (e) { app.calHouse = e.target.value; app.sel = null; app.sheetMsg = null; renderCalendar(); renderSheet(); } },
      s.houses.map(function (x) { return h('option', { value: x.id, text: x.title }); }));
    sel.value = app.calHouse;
    var left = h('div', { class: 'card' }, [h('div', { class: 'field' }, [h('label', { for: 'cal-house', text: 'Дом' }), sel])]);
    var cur = new Date(t * 86400000), curIdx = cur.getUTCFullYear() * 12 + cur.getUTCMonth(), idx = app.month.y * 12 + app.month.m;
    left.appendChild(h('div', { class: 'cal-head' }, [
      h('button', { type: 'button', class: 'nav-btn', id: 'cal-prev', 'aria-label': 'Предыдущий месяц', text: '‹', disabled: idx <= curIdx, onclick: function () { monthShift(-1); } }),
      h('div', { class: 'cal-title', id: 'cal-title', 'aria-live': 'polite', text: D.MONTHS[app.month.m] + ' ' + app.month.y }),
      h('button', { type: 'button', class: 'nav-btn', id: 'cal-next', 'aria-label': 'Следующий месяц', text: '›', disabled: idx >= curIdx + 18, onclick: function () { monthShift(1); } })
    ]));
    var grid = h('div', { class: 'cal-grid', role: 'group', 'aria-label': hs.title + ', ' + D.MONTHS[app.month.m] + ' ' + app.month.y });
    ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].forEach(function (w) { grid.appendChild(h('div', { class: 'cal-wd', text: w })); });
    var first = Date.UTC(app.month.y, app.month.m, 1) / 86400000, wd = (new Date(first * 86400000).getUTCDay() + 6) % 7;
    var count = new Date(Date.UTC(app.month.y, app.month.m + 1, 0)).getUTCDate();
    for (var i = 0; i < wd; i++) grid.appendChild(h('div', { class: 'empty-cell' }));
    var p = selPeriod(), pf = p ? D.toDay(p.from) : 0, pt = p ? D.toDay(p.to) : 0;
    for (var n = 0; n < count; n++) {
      var d = first + n, iso = D.toIso(d), bk = D.bookingOnNight(s, app.calHouse, d), cls = ['cal-day'], label, small = '';
      if (d < t) cls.push('past');
      if (bk) { cls.push(bk.kind === 'block' ? 'block' : 'booking'); small = bk.kind === 'block' ? 'закрыто' : bk.name; }
      else if (s.bookings.some(function (x) { return x.house === app.calHouse && x.to === iso && x.kind === 'booking'; })) small = 'выезд';
      if (p && app.sel.house === app.calHouse) { if (d >= pf && d < pt) cls.push('in-sel'); if (d === pf || d === pt) cls.push('sel-edge'); }
      label = D.fmtDate(iso) + ': ' + (d < t ? 'прошедший день' : bk ? (bk.kind === 'block' ? 'закрыто, ' + bk.name : 'занято, бронь ' + bk.name) : 'свободно');
      var btn = h('button', { type: 'button', class: cls.join(' '), 'data-day': iso, 'aria-label': label, 'aria-pressed': (p && (d === pf || d === pt)) ? 'true' : 'false', disabled: d < t }, [h('span', { text: String(n + 1) }), h('small', { text: small })]);
      btn.addEventListener('click', onDayClick);
      grid.appendChild(btn);
    }
    left.appendChild(grid);
    left.appendChild(h('div', { class: 'legend' }, [h('span', { class: 'lb', text: 'бронь' }), h('span', { class: 'lk', text: 'закрыто' }), h('span', { text: 'свободно' })]));
    left.appendChild(h('p', { class: 'lead', style: 'margin-top:8px', text: 'Нажмите день заезда, затем день выезда. Один день – одна ночь.' }));

    var right = h('div', { class: 'card' }, [h('h3', { style: 'margin-top:0', text: 'Брони и закрытия: ' + hs.title })]);
    var items = s.bookings.filter(function (b) { return b.house === app.calHouse && D.toDay(b.to) > t; }).sort(function (a, b) { return D.toDay(a.from) - D.toDay(b.from); });
    if (!items.length) right.appendChild(h('p', { class: 'empty', text: 'Впереди ничего не отмечено.' }));
    var ul = h('ul', { class: 'list', id: 'booking-list' });
    items.forEach(function (b) {
      ul.appendChild(h('li', { 'data-booking': b.id }, [
        h('span', { text: bookingLine(b) }),
        h('div', { class: 'btn-row' }, [
          h('button', { type: 'button', class: 'btn ghost small', 'data-act': 'edit', 'aria-label': 'Изменить: ' + (b.name || 'закрытие'), text: 'Изменить', onclick: function () { openBookingDialog({ mode: 'edit', booking: b }); } }),
          h('button', { type: 'button', class: 'btn danger small', 'data-act': 'delete', 'aria-label': 'Удалить: ' + (b.name || 'закрытие'), text: 'Удалить', onclick: function () { deleteBooking(b.id); } })
        ])
      ]));
    });
    right.appendChild(ul);
    v.appendChild(h('div', { class: 'cal-layout' }, [left, right]));
    if (app.refocus) { var f = v.querySelector('.cal-day[data-day="' + app.refocus + '"]'); if (f && !f.disabled) f.focus({ preventScroll: true }); app.refocus = ''; }
  }
  function onDayClick(e) {
    var iso = e.currentTarget.getAttribute('data-day'), s = app.sel;
    if (!s || s.house !== app.calHouse || s.b) app.sel = { house: app.calHouse, a: iso, b: null };
    else if (iso === s.a) app.sel = null;
    else app.sel = { house: app.calHouse, a: D.toDay(iso) < D.toDay(s.a) ? iso : s.a, b: D.toDay(iso) < D.toDay(s.a) ? s.a : iso };
    app.sheetMsg = null; app.refocus = iso;
    renderCalendar(); renderSheet();
  }
  function deleteBooking(id) {
    var s = app.state, b = s.bookings.filter(function (x) { return x.id === id; })[0];
    var next = Object.assign({}, s, {
      bookings: s.bookings.filter(function (x) { return x.id !== id; }),
      requests: s.requests.map(function (r) { return r.bookingId === id ? Object.assign({}, r, { bookingId: '' }) : r; })
    });
    commit(next);
    toast('Удалено: ' + (b.kind === 'block' ? 'закрытие дат' : 'бронь «' + b.name + '»') + '. Даты снова свободны.');
  }

  /* нижняя панель: отметить занятым / заблокировать / освободить */
  function renderSheet() {
    var box = clear($('sheet')), p = selPeriod();
    var show = app.tab === 'calendar' && p && app.sel.house === app.calHouse;
    box.hidden = !show;
    document.body.classList.toggle('sheet-open', !!show);
    if (!show) return;
    var nights = D.toDay(p.to) - D.toDay(p.from);
    var title = app.sel.b ? 'Период: заезд ' + D.fmtDate(p.from) + ', выезд ' + D.fmtDate(p.to) + ' (' + D.nightsText(nights) + ')' : 'Выбрана одна ночь: с ' + D.fmtDate(p.from) + ' на ' + D.fmtDate(p.to);
    var name = h('input', { type: 'text', id: 'sheet-name', maxlength: '60', autocomplete: 'off', value: app.sheetName, oninput: function (e) { app.sheetName = e.target.value; } });
    var inner = h('div', { class: 'sheet-in' }, [
      h('h3', { id: 'sheet-title', text: houseOf(app.calHouse).title + '. ' + title }),
      h('div', { class: 'field' }, [h('label', { for: 'sheet-name', text: 'Имя гостя или причина (можно не заполнять)' }), name]),
      h('div', { class: 'btn-row' }, [
        h('button', { type: 'button', class: 'btn', id: 'sheet-book', text: 'Отметить занятым (бронь)', onclick: function () { markRange('booking'); } }),
        h('button', { type: 'button', class: 'btn ghost', id: 'sheet-block', text: 'Заблокировать (ремонт, для себя)', onclick: function () { markRange('block'); } }),
        h('button', { type: 'button', class: 'btn ghost', id: 'sheet-free', text: 'Освободить', onclick: freeSelected }),
        h('button', { type: 'button', class: 'btn ghost', id: 'sheet-close', text: 'Снять выбор', onclick: function () { app.sel = null; app.sheetMsg = null; renderCalendar(); renderSheet(); } })
      ])
    ]);
    if (app.sheetMsg) inner.appendChild(msg(app.sheetMsg.kind, app.sheetMsg.text));
    box.appendChild(inner);
  }
  function markRange(kind) {
    var s = app.state, p = selPeriod(), house = app.calHouse;
    var e = D.validatePeriod(p.from, p.to, today());
    if (e) { app.sheetMsg = { kind: 'err', text: e }; renderSheet(); return; }
    var conflicts = D.conflictsFor(s, house, p.from, p.to, '');
    if (conflicts.length) {
      app.sheetMsg = { kind: 'err', text: 'Нельзя отметить: пересекается с ' + conflicts.map(function (b) { return D.describeBooking(s, b); }).join('; ') + '. Сначала освободите эти даты.' };
      renderSheet(); return;
    }
    var n = newId(s, 'b'), nm = app.sheetName.trim();
    var rec = { id: n.id, kind: kind, house: house, from: p.from, to: p.to, name: nm || (kind === 'block' ? 'Закрыто' : 'Гость без имени'), guests: 0, source: kind === 'block' ? '' : 'Другое', prepaid: false };
    app.sel = null; app.sheetMsg = null; app.sheetName = '';
    commit(Object.assign({}, s, { seq: n.seq, bookings: s.bookings.concat([rec]) }));
    toast((kind === 'block' ? 'Закрыто: ' : 'Занято: ') + houseOf(house).title + ', ' + D.fmtRange(rec.from, rec.to) + '. На сайте даты обновились.');
  }
  function freeSelected() {
    var s = app.state, p = selPeriod();
    var hit = s.bookings.some(function (b) { return b.house === app.calHouse && D.overlaps(b, p); });
    if (!hit) { app.sheetMsg = { kind: 'info', text: 'В выбранные даты и так всё свободно.' }; renderSheet(); return; }
    app.sel = null; app.sheetMsg = null;
    commit(D.freeRange(s, app.calHouse, p.from, p.to));
    toast('Освобождено: ' + D.fmtRange(p.from, p.to) + '. На сайте даты обновились.');
  }

  /* ---------- Дома ---------- */
  function renderHouses() {
    var v = clear($('view-houses'));
    v.appendChild(h('h2', { id: 'h-houses', text: 'Дома' }));
    v.appendChild(h('p', { class: 'lead', text: 'Цена за сутки меняется прямо в карточке и сразу попадает в вид гостя. Заезд с 15:00, выезд до 12:00, предоплата 30 %, дети до 10 лет бесплатно, гость сверх вместимости – ' + D.EXTRA_GUEST_FEE + ' ₽ в сутки.' }));
    var grid = h('div', { class: 'house-grid' });
    app.state.houses.forEach(function (x) {
      var out = h('div', { class: 'msg-slot', 'aria-live': 'polite' });
      var input = h('input', { type: 'number', id: 'price-' + x.id, min: '500', max: '200000', step: '100', inputmode: 'numeric', value: String(x.price) });
      input.addEventListener('change', function () { savePrice(x.id, input, out); });
      grid.appendChild(h('article', { class: 'house', 'data-house': x.id }, [
        x.photo ? h('img', { src: x.photo, alt: 'Фасад: ' + x.title, width: '480', height: '120', loading: 'lazy' }) : h('div', { class: 'ph', text: x.title }),
        h('div', { class: 'house-body' }, [
          h('h3', { style: 'margin-top:0', text: x.title }),
          h('p', { class: 'lead', text: 'Вместимость: ' + x.capText }),
          h('div', { class: 'field' }, [h('label', { for: 'price-' + x.id, text: 'Цена за сутки, ₽' }), h('div', { class: 'price-row' }, [input, h('span', { text: '₽' })])]),
          out
        ])
      ]));
    });
    v.appendChild(grid);
  }
  function savePrice(id, input, out) {
    var val = Number(String(input.value).replace(/\s/g, '')), old = houseOf(id).price;
    clear(out);
    if (!Number.isFinite(val) || val < 500 || val > 200000 || Math.round(val) !== val) {
      input.value = String(old);
      out.appendChild(msg('err', 'Цена не изменена: укажите целое число от 500 до 200 000 ₽.'));
      return;
    }
    app.state = Object.assign({}, app.state, { houses: app.state.houses.map(function (x) { return x.id === id ? Object.assign({}, x, { price: val }) : x; }) });
    store.save(app.state);
    renderAll('houses');
    out.appendChild(msg('ok', 'Сохранено: ' + D.money(val) + ' за сутки. Гость на сайте видит новую цену сразу.'));
  }

  /* ---------- Как видит гость ---------- */
  function renderGuest() {
    var v = clear($('view-guest')), data = D.guestExport(app.state);
    v.appendChild(h('h2', { id: 'h-guest', text: 'Как видит гость' }));
    v.appendChild(h('p', { class: 'lead', id: 'guest-sync', text: 'Календарь на сайте обновляется сразу после ваших отметок.' }));
    v.appendChild(h('p', { class: 'lead', text: 'Ниже календарь так, как его увидит гость. В рабочей версии заявки с сайта будут приходить сюда сами, а календарь сайта будет читать эти даты из базы. В демо сайта нет: календарь собран из ваших отметок на этой странице.' }));
    var frame = h('div', { class: 'guest-frame', id: 'guest-frame' });
    v.appendChild(frame);
    if (window.BegemotCalendar) window.BegemotCalendar.mount(frame, { data: data, phoneHref: '#guest-demo' });
    else frame.appendChild(msg('err', 'Виджет календаря не загрузился.'));
    var pre = h('pre', { id: 'json-pre', tabindex: '0', 'aria-label': 'Данные для сайта', text: JSON.stringify(data, null, 2) });
    pre.hidden = !app.jsonOpen;
    var note = h('p', { class: 'msg ok', id: 'json-note', text: 'В этих данных нет имён, телефонов и сумм предоплат: только названия домов, цены, вместимость и занятые даты.' });
    note.hidden = !app.jsonOpen;
    var tg = h('button', { type: 'button', class: 'btn ghost', id: 'json-toggle', 'aria-expanded': String(app.jsonOpen), 'aria-controls': 'json-pre', text: 'Показать, что уходит на сайт', onclick: function () {
      app.jsonOpen = !app.jsonOpen; pre.hidden = !app.jsonOpen; note.hidden = !app.jsonOpen;
      tg.setAttribute('aria-expanded', String(app.jsonOpen));
      tg.textContent = app.jsonOpen ? 'Скрыть данные для сайта' : 'Показать, что уходит на сайт';
    } });
    if (app.jsonOpen) tg.textContent = 'Скрыть данные для сайта';
    v.appendChild(h('div', { class: 'json-box' }, [tg, note, pre]));
  }

  /* ---------- общий вывод ---------- */
  function renderAll(skip) {
    renderToday(); renderRequests(); renderCalendar();
    if (skip !== 'houses') renderHouses();
    if (app.tab === 'guest') renderGuest();
    renderSheet(); updateBadge(); renderDemoBar();
  }

  buildTabs();
  renderAll();
  setTab('today', false);
})();
