/* Учебный набор данных и расчёт дат для демо «окна собственника».
   Все даты считаются от сегодняшнего дня (смещения), поэтому демо всегда выглядит актуально.
   Имена гостей вымышленные. */
(function (g) {
  'use strict';

  var DAY = 86400000;
  var STORAGE_KEY = 'begemot-okno-demo-v1';
  var MAX_AGE_DAYS = 14; // учебные данные старше – пересобираем от сегодняшнего дня
  var PREPAY_SHARE = 0.3;
  var EXTRA_GUEST_FEE = 500;
  var MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

  var SOURCES = ['Телефон', 'Сайт', 'ВКонтакте', 'Telegram', 'Знакомые', 'Другое'];
  var STATUS = { new: 'Новая', confirmed: 'Подтверждена', rejected: 'Отклонена' };

  /* Дома: цены и вместимость из сайта. Дома 2 и 3 на сайте показаны одной карточкой, здесь это два дома. */
  var HOUSES = [
    { id: 'dom-1', title: 'Дом 1', price: 5000, cap: 4, capText: '4 взрослых', photo: 'assets/photos/dom1-fasad-s.jpg' },
    { id: 'dom-2', title: 'Дом 2', price: 6500, cap: 4, capText: '4 взрослых', photo: 'assets/photos/dom23-fasad-s.jpg' },
    { id: 'dom-3', title: 'Дом 3', price: 6500, cap: 4, capText: '4 взрослых', photo: 'assets/photos/dom23-fasad-s.jpg' },
    { id: 'dom-4', title: 'Дом 4', price: 6500, cap: 4, capText: '4 взрослых', photo: 'assets/photos/dom4-fasad-s.jpg' },
    { id: 'dom-5', title: 'Дом 5', price: 6500, cap: 4, capText: '4 взрослых', photo: 'assets/photos/dom5-fasad-s.jpg' },
    { id: 'bolshoy-dom', title: 'Большой дом', price: 15000, cap: 14, capText: 'до 14 человек', photo: '' }
  ];

  /* ---------- даты: день = целое число суток от 1970-01-01 (UTC) ---------- */
  function toDay(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return NaN;
    return Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY;
  }
  function toIso(n) { return new Date(n * DAY).toISOString().slice(0, 10); }
  function todayDay() { var d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY; }
  function addDays(iso, k) { return toIso(toDay(iso) + k); }
  function fmtDate(iso) { var d = new Date(toDay(iso) * DAY); return d.getUTCDate() + ' ' + MONTHS_GEN[d.getUTCMonth()]; }
  function plural(n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    return b === 1 ? one : many;
  }
  function nightsText(n) { return n + ' ' + plural(n, 'ночь', 'ночи', 'ночей'); }
  function money(n) { return Math.round(n).toLocaleString('ru-RU') + ' ₽'; }
  function fmtRange(from, to) { return fmtDate(from) + ' – ' + fmtDate(to) + ' (' + nightsText(toDay(to) - toDay(from)) + ')'; }

  /* ---------- учебный набор ---------- */
  function makeSeed(t) {
    function d(off) { return toIso(t + off); }
    function bk(id, house, a, b, name, guests, source, prepaid, extra) {
      return Object.assign({ id: id, kind: 'booking', house: house, from: d(a), to: d(b), name: name, guests: guests, source: source, prepaid: prepaid }, extra || {});
    }
    return {
      seededOn: toIso(t),
      seq: 100,
      houses: HOUSES.map(function (h) { return Object.assign({}, h); }),
      bookings: [
        bk('b1', 'dom-1', -1, 2, 'Мария', 2, 'Телефон', true),
        bk('b2', 'dom-2', 0, 2, 'Павел', 4, 'Сайт', true),
        bk('b3', 'dom-4', -2, 0, 'Олег', 3, 'ВКонтакте', true),
        { id: 'b4', kind: 'block', house: 'dom-3', from: d(2), to: d(4), name: 'Ремонт крыльца', guests: 0, source: '', prepaid: false },
        bk('b5', 'dom-5', 3, 5, 'Елена', 2, 'Telegram', false),
        bk('b6', 'bolshoy-dom', 6, 8, 'Алексей', 12, 'Знакомые', true),
        bk('b7', 'dom-1', 9, 11, 'Наталья', 3, 'Сайт', false),
        bk('b8', 'dom-4', 4, 6, 'Анна', 2, 'ВКонтакте', false, { requestId: 'r4' }),
        bk('b9', 'dom-2', 10, 13, 'Игорь', 4, 'Телефон', true),
        bk('b10', 'bolshoy-dom', 14, 16, 'Светлана', 10, 'ВКонтакте', false)
      ],
      requests: [
        { id: 'r1', status: 'new', house: 'dom-5', from: d(8), to: d(10), guests: 3, name: 'Ирина', source: 'Сайт', prepaid: false, bookingId: '', comment: '' },
        { id: 'r2', status: 'new', house: 'dom-2', from: d(1), to: d(3), guests: 4, name: 'Сергей', source: 'Telegram', prepaid: false, bookingId: '', comment: '' },
        { id: 'r3', status: 'new', house: 'bolshoy-dom', from: d(20), to: d(22), guests: 12, name: 'Дмитрий', source: 'Телефон', prepaid: false, bookingId: '', comment: '' },
        { id: 'r4', status: 'confirmed', house: 'dom-4', from: d(4), to: d(6), guests: 2, name: 'Анна', source: 'ВКонтакте', prepaid: false, bookingId: 'b8', comment: '' },
        { id: 'r5', status: 'rejected', house: 'dom-3', from: d(2), to: d(3), guests: 2, name: 'Георгий', source: 'Сайт', prepaid: false, bookingId: '', comment: 'Дом закрыт на ремонт' }
      ]
    };
  }

  /* ---------- хранилище: localStorage, а если недоступно – память ---------- */
  function createStore() {
    var memory = null;
    var persistent = true;
    var ls = null;
    try { ls = g.localStorage; ls.getItem(STORAGE_KEY); } catch (e) { ls = null; persistent = false; }
    function fresh() { return makeSeed(todayDay()); }
    function save(state) {
      memory = state;
      if (!ls) return;
      try { ls.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { persistent = false; }
    }
    function load() {
      var raw = null;
      if (ls) { try { raw = ls.getItem(STORAGE_KEY); } catch (e) { raw = null; } }
      var st = null;
      try { st = raw ? JSON.parse(raw) : memory; } catch (e) { st = null; }
      var ok = st && Array.isArray(st.houses) && Array.isArray(st.bookings) && Array.isArray(st.requests) && !isNaN(toDay(st.seededOn));
      if (!ok || todayDay() - toDay(st.seededOn) > MAX_AGE_DAYS) st = fresh();
      save(st);
      return st;
    }
    function reset() { var st = fresh(); save(st); return st; }
    return { load: load, save: save, reset: reset, isPersistent: function () { return persistent; } };
  }

  /* ---------- логика броней ---------- */
  function overlaps(a, b) { return toDay(a.from) < toDay(b.to) && toDay(b.from) < toDay(a.to); }
  function houseById(state, id) {
    return state.houses.filter(function (h) { return h.id === id; })[0] || state.houses[0];
  }
  function conflictsFor(state, house, from, to, ignoreId) {
    var probe = { from: from, to: to };
    return state.bookings.filter(function (b) { return b.house === house && b.id !== ignoreId && overlaps(b, probe); });
  }
  function describeBooking(state, b) {
    var who = b.kind === 'block' ? 'закрыто (' + (b.name || 'без причины') + ')' : 'бронь «' + b.name + '»';
    return who + ', ' + houseById(state, b.house).title + ', ' + fmtDate(b.from) + ' – ' + fmtDate(b.to);
  }
  function bookingOnNight(state, house, day) {
    return state.bookings.filter(function (b) { return b.house === house && toDay(b.from) <= day && day < toDay(b.to); })[0] || null;
  }
  function validatePeriod(from, to, today) {
    var a = toDay(from), b = toDay(to);
    if (isNaN(a) || isNaN(b)) return 'Укажите даты заезда и выезда.';
    if (b <= a) return 'Выезд должен быть позже заезда хотя бы на одну ночь.';
    if (a < today) return 'Заезд в прошлом: выберите сегодняшний день или позже.';
    if (b - a > 120) return 'Слишком длинный период (больше 120 ночей).';
    return '';
  }
  /* Ориентировочная сумма и предоплата 30 %: сутки × цена + 500 ₽ за каждого гостя сверх вместимости.
     Дети до 10 лет в число гостей не входят. */
  function estimate(house, from, to, guests) {
    var nights = toDay(to) - toDay(from);
    var extra = Math.max(0, (Number(guests) || 0) - house.cap);
    var total = nights * house.price + extra * EXTRA_GUEST_FEE * nights;
    return { nights: nights, extra: extra, total: total, prepay: Math.round(total * PREPAY_SHARE) };
  }
  /* Освободить период: бронь, попавшую в него частично, укорачиваем или делим на две. */
  function freeRange(state, house, from, to) {
    var a = toDay(from), b = toDay(to), out = [], seq = state.seq;
    state.bookings.forEach(function (bk) {
      if (bk.house !== house || !(toDay(bk.from) < b && a < toDay(bk.to))) { out.push(bk); return; }
      if (toDay(bk.from) < a) out.push(Object.assign({}, bk, { to: toIso(a) }));
      if (b < toDay(bk.to)) { seq += 1; out.push(Object.assign({}, bk, { id: 'b' + seq, from: toIso(b), requestId: '' })); }
    });
    return Object.assign({}, state, { bookings: out, seq: seq });
  }

  /* ---------- что уходит на сайт: только даты и цены ---------- */
  function guestExport(state) {
    var today = todayDay();
    return {
      demo: true,
      version: 1,
      updated: toIso(today),
      note: 'Только даты занятости, без персональных данных гостей. to = день выезда, ночь выезда не занята.',
      checkIn: '15:00',
      checkOut: '12:00',
      kidsFree: 'Дети до 10 лет – бесплатно',
      objects: state.houses.map(function (h) {
        var periods = state.bookings
          .filter(function (b) { return b.house === h.id && toDay(b.to) > today; })
          .sort(function (x, y) { return toDay(x.from) - toDay(y.from); })
          .map(function (b) { return { from: b.from, to: b.to }; });
        return { id: h.id, title: h.title, price: h.price, guests: h.capText, booked: periods };
      })
    };
  }

  g.OknoData = {
    STORAGE_KEY: STORAGE_KEY, SOURCES: SOURCES, STATUS: STATUS, MONTHS: MONTHS, EXTRA_GUEST_FEE: EXTRA_GUEST_FEE,
    toDay: toDay, toIso: toIso, todayDay: todayDay, addDays: addDays,
    fmtDate: fmtDate, fmtRange: fmtRange, nightsText: nightsText, money: money, plural: plural,
    makeSeed: makeSeed, createStore: createStore,
    overlaps: overlaps, conflictsFor: conflictsFor, describeBooking: describeBooking, houseById: houseById,
    bookingOnNight: bookingOnNight, validatePeriod: validatePeriod, estimate: estimate, freeRange: freeRange, guestExport: guestExport
  };
})(window);
