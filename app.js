'use strict';
const tg = window.Telegram.WebApp;
const LOCAL = location.hostname === '127.0.0.1';
const API = LOCAL ? '/popolam/api/' : 'https://clufa.ru/popolam/api/';
const FRUIT = ['#F4606C', '#FFC02E', '#7CC75B', '#FF9A3D', '#B08CE8', '#6FA8F5'];
const CATS = { food: ['🍽', 'Еда'], grocery: ['🛒', 'Продукты'], transport: ['🚕', 'Транспорт'], home: ['🏠', 'Жильё'],
  flight: ['✈️', 'Перелёт'], fun: ['🎟', 'Развлечения'], shopping: ['🛍', 'Покупки'], other: ['🧾', 'Другое'] };
const app = document.getElementById('app'), sheet = document.getElementById('sheet'), toastBox = document.getElementById('toast');
let tripCode = new URLSearchParams(location.search).get('trip') || tg.initDataUnsafe.start_param || '';
let S = null, tab = 'expenses', loading = false;

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (minor, cur = S.trip.currency) => {
  const a = Math.abs(minor), whole = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+$)/g, '\u00a0'), f = a % 100;
  return (minor < 0 ? '−' : '') + whole + (f ? ',' + String(f).padStart(2, '0') : '') + '\u00a0' + ((S && S.symbols[cur]) || cur);
};
const toMinor = v => {
  const s = String(v).replace(/[\s\u00a0]/g, '').replace(',', '.');
  return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : 0;
};
const plain = minor => String(minor / 100).replace('.', ',');
const member = id => S.members.find(m => m.id === id);
/* P — кто платит сам за себя, ME — кто платит за меня (обычно я сам). */
const P = () => S.members.filter(m => !m.host);
const ME = () => member(S.me).host || S.me;
const color = id => FRUIT[S.members.findIndex(m => m.id === id) % FRUIT.length];
const nameOf = id => id === S.me ? 'Ты' : member(id).name;
const paidText = e => { const ids = Object.keys(e.paid).map(Number); return ids.length === 1 ? (ids[0] === S.me ? 'ты' : member(ids[0]).name) : ids.length === 2 ? ids.sort(a => a === S.me ? -1 : 1).map(id => id === S.me ? 'ты' : member(id).name).join(' и ') : ids.length + ' чел.'; };
const low = t => t[0].toLowerCase() + t.slice(1);
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c;

async function call(action, body = {}) {
  let r;
  try {
    r = await fetch(API + action, { method: 'POST', body: JSON.stringify({ trip: tripCode, ...body }),
      headers: { 'Content-Type': 'application/json', Authorization: 'tma ' + tg.initData }, signal: AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined });
  } catch { throw new Error('Нет связи. Проверь интернет и повтори.'); }
  const data = await r.json().catch(() => ({ error: 'Сервер недоступен. Повтори через минуту.' }));
  if (!r.ok) throw new Error(data.error || 'Сервер недоступен. Повтори через минуту.');
  S = data;
  tripCode = S.trip.code;
}

let toastTimer;
function toast(text) {
  toastBox.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastBox.textContent = ''; }, 2600);
}

/* Долька: 12 сегментов делятся между теми, кто платил. Половинки сходятся, когда все в расчёте. */
function wedges() {
  if (!S.total) return Array(12).fill('var(--empty)');
  const parts = S.members.map(m => ({ id: m.id, x: m.paid * 12 / S.total }));
  parts.forEach(p => { p.n = Math.floor(p.x); });
  let rest = 12 - parts.reduce((a, p) => a + p.n, 0);
  [...parts].sort((a, b) => (b.x - b.n) - (a.x - a.n)).forEach(p => { if (rest-- > 0) p.n++; });
  return parts.flatMap(p => Array(p.n).fill(color(p.id)));
}
function slice() {
  const pt = (r, deg) => { const a = (deg - 90) * Math.PI / 180; return (100 + r * Math.cos(a)).toFixed(1) + ' ' + (100 + r * Math.sin(a)).toFixed(1); };
  const w = wedges().map((c, i) => {
    const m = i * 30 + 15;
    return `<path d="M${pt(17, m)}L${pt(76, m - 10.5)}A76 76 0 0 1 ${pt(76, m + 10.5)}Z" fill="${c}" stroke="${c}" stroke-width="7" stroke-linejoin="round"/>`;
  });
  const half = (cls, sweep, part) => `<g class="half ${cls}"><path d="M100 0A100 100 0 0 ${sweep} 100 200Z" fill="var(--rind)"/><path d="M100 8A92 92 0 0 ${sweep} 100 192Z" fill="var(--pith)"/>${part.join('')}</g>`;
  return `<svg class="slice ${S.settle.length ? 'apart' : ''}" viewBox="0 0 200 200" aria-hidden="true">${half('l', 0, w.slice(6))}${half('r', 1, w.slice(0, 6))}</svg>`;
}

function verdict() {
  if (!S.expenses.length) return 'Расходов пока нет';
  const mine = S.settle.filter(x => x.from === ME() || x.to === ME());
  if (!S.settle.length) return 'Все в расчёте';
  if (!mine.length) return 'Ты в расчёте';
  const net = member(ME()).net;
  const who = mine.map(x => esc(member(net > 0 ? x.from : x.to).name)).join(', ');
  return net > 0 ? `Тебе должны <span>${money(net)}</span><small>Возвращает ${who}</small>` : `С тебя <span>${money(-net)}</span><small>Получает ${who}</small>`;
}

function dayName(iso) {
  const diff = Math.round((new Date(S.today) - new Date(iso)) / 864e5);
  if (diff === 0) return 'Сегодня';
  if (diff === 1) return 'Вчера';
  return new Date(iso + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' });
}

const shortDay = iso => new Date(iso + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
const FINISH = '<button type="button" class="quiet wide finish" data-finish>Завершить поездку</button>';

function expensesView() {
  if (!S.trip.started) return `<div class="list empty" style="margin-top:14px"><b>Поездка ещё не началась</b>Напиши в чат «старт трип Таиланд баты» или начни её здесь.</div>`;
  if (!S.expenses.length) return `<div class="list empty" style="margin-top:14px"><b>Запиши первый расход</b>Скажи голосом в чате «ужин 2400, платил я» или добавь его здесь.</div>`;
  const days = new Map();
  S.expenses.forEach(e => days.set(e.day, [...(days.get(e.day) || []), e]));
  return [...days].map(([d, es]) => {
    const sum = es.reduce((a, e) => a + (e.kind === 'expense' ? e.base : 0), 0);
    return `<h2 class="day" style="font-family:inherit">${esc(dayName(d))}${sum ? `<span>${money(sum)}</span>` : ''}</h2><div class="list">` + es.map(e => {
      const ids = Object.keys(e.weights).map(Number), back = e.kind === 'transfer';
      const who = 'Оплата: ' + esc(paidText(e));
      const sub = back ? `${esc(nameOf(e.payer))} → ${esc(nameOf(ids[0]))}` : `${who}, ${ids.length === 1 ? 'за ' + (ids[0] === S.me ? 'тебя' : esc(member(ids[0]).name)) : 'на ' + ids.length}`;
      return `<button class="row" data-edit="${e.id}"><span class="pic" aria-hidden="true">${back ? '🤝' : CATS[e.category][0]}</span><span class="mid"><b>${esc(e.title)}</b><small>${sub}</small></span><span class="sum">${money(e.base)}${e.currency === S.trip.currency ? '' : `<small>${money(e.amount, e.currency)}</small>`}</span></button>`;
    }).join('') + '</div>';
  }).join('');
}

function balancesView() {
  const people = P().map(m => `<div class="row"><span class="pic face" style="--c:${color(m.id)}" aria-hidden="true">${esc([...m.name][0].toUpperCase())}</span><span class="mid"><b>${esc(m.name)}${m.id === S.me ? ' (ты)' : ''}</b><small>Оплачено ${money(m.paid)}</small></span><span class="sum ${m.net > 0 ? 'good' : m.net < 0 ? 'bad' : ''}">${m.net > 0 ? '+' : ''}${money(m.net)}</span></div>`).join('');
  const debts = S.settle.map((x, i) => `<div class="debt"><p><span>${esc(nameOf(x.from))} → ${esc(nameOf(x.to))}</span><b>${money(x.base)}</b></p><button class="quiet wide" data-settle="${i}">Отметить возврат</button></div>`).join('');
  return `<h2 class="day" style="font-family:inherit">Участники</h2><div class="list">${people}</div>${debts ? `<h2 class="day" style="font-family:inherit">Как рассчитаться</h2>${debts}` : ''}${S.trip.finished || !S.trip.started ? '' : FINISH}`;
}

function statsView() {
  const es = S.expenses.filter(e => e.kind === 'expense');
  if (!es.length) return '<div class="list empty" style="margin-top:14px"><b>Итогов пока нет</b>Они появятся после первого расхода.</div>';
  const sum = (key, val) => es.reduce((a, e) => { const k = key(e); a[k] = (a[k] || 0) + val(e); return a; }, {});
  const cats = Object.entries(sum(e => e.category, e => e.base)).sort((a, b) => b[1] - a[1]);
  const curs = Object.entries(sum(e => e.currency, e => e.amount));
  const days = new Set(es.map(e => e.day)).size;
  const bar = (base, c) => `<i class="bar"><i style="width:${Math.max(2, base * 100 / S.total).toFixed(1)}%;background:${c}"></i></i>`;
  const row = (pic, name, base, c) => `<div class="row"><span class="pic ${c ? 'face' : ''}" ${c ? `style="--c:${c}"` : ''} aria-hidden="true">${pic}</span><span class="mid"><b>${name}</b>${bar(base, c || 'var(--leaf)')}</span><span class="sum">${money(base)}<small>${Math.round(base * 100 / S.total)}%</small></span></div>`;
  return `<h2 class="day" style="font-family:inherit">Всего</h2><div class="list total"><b>${money(S.total)}</b><small>${es.length} ${plural(es.length, 'расход', 'расхода', 'расходов')}, в среднем ${money(Math.round(S.total / days / 100) * 100)} за день с расходами</small>${curs.length > 1 || curs[0][0] !== S.trip.currency ? `<small>Оплачено в валютах: ${curs.map(([k, v]) => money(v, k)).join(', ')}</small>` : ''}</div>
  <h2 class="day" style="font-family:inherit">На что ушло</h2><div class="list stats">${cats.map(([k, v]) => row(CATS[k][0], CATS[k][1], v)).join('')}</div>
  <h2 class="day" style="font-family:inherit">На кого потрачено</h2><div class="list stats">${P().map(m => row(esc([...m.name][0].toUpperCase()), esc(nameOf(m.id)), es.reduce((a, e) => a + (e.parts[m.id] || 0), 0), color(m.id))).join('')}</div>`;
}

function render() {
  app.innerHTML = `<header class="top"><h1><button class="trip" data-act="trips" aria-label="Поездка: ${esc(S.trip.title)}. Выбрать другую"><span>${esc(S.trip.title)}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg></button></h1><button class="icon-btn" data-act="settings" aria-label="Настройки поездки"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg></button></header>
  ${S.trip.finished ? `<div class="other"><p>Поездка завершена ${esc(shortDay(S.trip.finished))}</p><button class="quiet" data-act="activate">Возобновить</button></div>` : S.trip.active ? '' : '<div class="other"><p>Расходы из чата сейчас идут в другую поездку.</p><button class="quiet" data-act="activate">Писать сюда</button></div>'}
  <section class="hero">${slice()}<p class="verdict">${verdict()}</p>${S.total ? `<ul class="payers" aria-label="Кто сколько оплатил">${S.members.filter(m => m.paid).map(m => `<li><i class="dot" style="--c:${color(m.id)}"></i>${esc(nameOf(m.id))} ${money(m.paid)}</li>`).join('')}</ul>` : ''}</section>
  <div class="seg" role="tablist"><button role="tab" aria-selected="${tab === 'expenses'}" data-tab="expenses">Расходы</button><button role="tab" aria-selected="${tab === 'balances'}" data-tab="balances">Балансы</button><button role="tab" aria-selected="${tab === 'stats'}" data-tab="stats">Итоги</button></div>
  <main>${{ expenses: expensesView, balances: balancesView, stats: statsView }[tab]()}</main>
  <div class="dock">${S.trip.finished || !S.trip.started ? `<button class="main" data-act="trips">${S.trip.started ? 'Новая поездка' : 'Начать поездку'}</button>` : '<button class="main" data-act="new">Добавить расход</button>'}</div>`;
}

function openSheet() {
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  tg.BackButton.show();
}
function closeSheet() { if (sheet.open) sheet.close(); }
sheet.addEventListener('close', () => tg.BackButton.hide());
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
tg.BackButton.onClick(closeSheet);

const CLOSE = '<button type="button" class="icon-btn" data-close aria-label="Закрыть"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
const options = cur => Object.keys(S.symbols).map(c => `<option ${c === cur ? 'selected' : ''}>${c}</option>`).join('');

/* Один черновик на расход и на возврат долга. */
function expenseSheet(src) {
  const old = src.id ? src : null, back = src.kind === 'transfer';
  const d = { kind: src.kind || 'expense', payer: src.payer || ME(), category: src.category || 'other', mode: src.mode || 'shares',
    w: Object.fromEntries(P().map(m => [m.id, src.weights ? Number(src.weights[m.id] || 0) : +m.split])) };
  if (d.mode === 'exact') Object.keys(d.w).forEach(k => { d.w[k] = d.w[k] ? plain(d.w[k]) : ''; });
  const many = src.paid && Object.keys(src.paid).length > 1;
  d.paid = many ? Object.fromEntries(P().map(m => [m.id, src.paid[m.id] ? plain(src.paid[m.id]) : ''])) : null;
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
  const chips = (key, cur, list) => `<div class="chips" role="radiogroup">${list.map(m => `<button type="button" class="chip" role="radio" aria-checked="${m.id === cur}" data-${key}="${m.id}">${esc(nameOf(m.id))}</button>`).join('')}</div>`;
  const receiver = () => Number(Object.keys(d.w).find(k => Number(d.w[k]) > 0)) || 0;

  sheet.innerHTML = `<form class="form" novalidate><header><h2>${back ? 'Возврат долга' : old ? 'Расход' : 'Новый расход'}</h2>${CLOSE}</header>
    <div><label for="f-amount">Сумма</label><div class="pay"><input class="in" id="f-amount" inputmode="decimal" autocomplete="off" placeholder="0" value="${src.amount ? plain(src.amount) : ''}"><select class="in" id="f-cur" aria-label="Валюта">${options(src.currency || S.trip.currency)}</select></div><small class="left" id="f-conv" style="margin-bottom:0"></small></div>
    ${back ? '' : `<div><label for="f-title">На что</label><input class="in" id="f-title" maxlength="80" autocomplete="off" placeholder="Ужин у моря" value="${esc(src.title || '')}"></div>
    <div class="cats" role="radiogroup" aria-label="Категория">${Object.entries(CATS).map(([k, [e, n]]) => `<button type="button" role="radio" aria-checked="${k === d.category}" aria-label="${n}" data-cat="${k}">${e}</button>`).join('')}</div>`}
    <fieldset><legend>${back ? 'Кто вернул' : 'Кто платил'}</legend><div id="f-payer"></div></fieldset>
    <fieldset><legend>${back ? 'Кому' : 'За кого'}</legend><div id="f-split"></div></fieldset>
    <div><label for="f-day">Дата</label><input class="in" type="date" id="f-day" max="${S.today}" value="${src.day || S.today}"></div>
    <p class="err" role="alert"></p>
    <button class="main wide">${old ? 'Сохранить' : back ? 'Записать возврат' : 'Добавить расход'}</button>
    ${old ? '<button type="button" class="danger" data-del>Удалить запись</button>' : ''}</form>`;
  const form = sheet.firstElementChild, $ = q => form.querySelector(q), err = $('.err');

  const total = () => toMinor($('#f-amount').value);
  const rest = part => total() - P().reduce((a, m) => a + toMinor(part[m.id]), 0);
  const restText = (left, cur) => !total() ? 'Сначала введи сумму чека' : left > 0 ? `Осталось распределить ${money(left, cur)}` : left < 0 ? `Лишние ${money(-left, cur)}` : 'Всё сходится';
  function hint() {
    const from = $('#f-cur').value;
    $('#f-conv').textContent = from === S.trip.currency ? '' : `Запишется в ${S.trip.currency} по курсу на дату расхода`;
    if (back) return;
    const cur = $('#f-cur').value;
    if (d.paid) $('#f-owed').textContent = restText(rest(d.paid), cur);
    if (d.mode === 'exact') {
      const left = rest(d.w);
      $('#f-left').textContent = restText(left, cur);
      $('[data-even]').hidden = !(total() && left > 0);
      return;
    }
    const sum = P().reduce((a, m) => a + d.w[m.id], 0);
    P().forEach(m => { $(`[data-part="${m.id}"]`).textContent = d.w[m.id] ? `${d.w[m.id]} ${plural(d.w[m.id], 'доля', 'доли', 'долей')}${total() ? ', ' + money(Math.round(total() * d.w[m.id] / sum), cur) : ''}` : 'Не участвует'; });
  }
  const sums = (key, part) => P().map(m => `<div class="part"><i class="dot" style="--c:${color(m.id)}"></i><span class="mid"><b>${esc(nameOf(m.id))}</b></span><input class="in" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="${key === 'paid' ? 'Оплата' : 'Сумма'}: ${esc(nameOf(m.id))}" data-${key}="${m.id}" value="${esc(part[m.id])}"></div>`).join('');
  function draw() {
    $('#f-payer').innerHTML = chips('payer', d.paid ? 0 : d.payer, P());
    if (!back) {
      $('#f-payer').firstElementChild.insertAdjacentHTML('beforeend', `<button type="button" class="chip" role="radio" aria-checked="${!!d.paid}" data-many>Несколько</button>`);
      if (d.paid) $('#f-payer').insertAdjacentHTML('beforeend', `<div class="parts">${sums('paid', d.paid)}</div><small class="left" id="f-owed" role="status"></small>`);
    }
    if (back) { $('#f-split').innerHTML = chips('to', receiver(), P().filter(m => m.id !== d.payer)); return; }
    $('#f-split').innerHTML = `<div class="seg" role="radiogroup" aria-label="Способ деления"><button type="button" role="radio" aria-checked="${d.mode === 'shares'}" data-mode="shares">Долями</button><button type="button" role="radio" aria-checked="${d.mode === 'exact'}" data-mode="exact">Суммами</button></div><div class="parts">` +
      (d.mode === 'exact' ? sums('exact', d.w) : P().map(m => `<div class="part"><button type="button" class="tick" role="checkbox" aria-checked="${d.w[m.id] > 0}" aria-label="${esc(nameOf(m.id))}" data-tick="${m.id}" style="--c:${color(m.id)}"><i><svg viewBox="0 0 16 16" fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.3 3.3L13 5"/></svg></i></button><span class="mid"><b>${esc(nameOf(m.id))}</b><small data-part="${m.id}"></small></span><span class="step"><button type="button" data-step="-1" data-id="${m.id}" aria-label="Меньше">−</button><button type="button" data-step="1" data-id="${m.id}" aria-label="Больше">+</button></span></div>`).join('')) + '</div>' + (d.mode === 'exact' ? '<small class="left" id="f-left" role="status"></small><button type="button" class="quiet wide" data-even hidden>Остаток поровну</button>' : '');
    hint();
  }
  form.addEventListener('input', e => {
    if (e.target.dataset.exact) d.w[e.target.dataset.exact] = e.target.value;
    if (e.target.dataset.paid) d.paid[e.target.dataset.paid] = e.target.value;
    err.textContent = '';
    hint();
  });
  form.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const x = b.dataset;
    if ('close' in x) return closeSheet();
    if (x.cat) { d.category = x.cat; form.querySelectorAll('[data-cat]').forEach(q => q.setAttribute('aria-checked', q === b)); }
    if (x.payer) {
      d.payer = Number(x.payer);
      d.paid = null;
      if (back && receiver() === d.payer) { const other = P().find(m => m.id !== d.payer); P().forEach(m => { d.w[m.id] = m === other ? 1 : 0; }); }
      draw();
    }
    if ('many' in x && !d.paid) { d.paid = Object.fromEntries(P().map(m => [m.id, ''])); draw(); $('[data-paid]').focus(); }
    if ('even' in x) {
      const all = P().filter(m => m.split), left = rest(d.w), n = all.length;
      all.forEach((m, i) => { d.w[m.id] = plain(toMinor(d.w[m.id]) + Math.floor(left / n) + (i < left % n ? 1 : 0)); });
      draw();
    }
    if (x.to) { P().forEach(m => { d.w[m.id] = m.id === Number(x.to) ? 1 : 0; }); draw(); }
    if (x.tick) { d.w[x.tick] = d.w[x.tick] > 0 ? 0 : 1; draw(); }
    if (x.step) { d.w[x.id] = Math.min(99, Math.max(0, d.w[x.id] + Number(x.step))); draw(); form.querySelector(`[data-id="${x.id}"][data-step="${x.step}"]`).focus(); }
    if (x.mode && x.mode !== d.mode) { d.mode = x.mode; P().forEach(m => { d.w[m.id] = x.mode === 'exact' ? '' : +m.split; }); draw(); }
    if ('del' in x) tg.showConfirm(`Удалить «${src.title}»?`, ok => { if (ok) send('delete', { id: old.id }, 'Удалено', b); });
  });
  async function send(action, body, done, btn) {
    if (btn.disabled) return;
    btn.disabled = true;
    try { await call(action, body); render(); closeSheet(); toast(done); }
    catch (x) { err.textContent = x.message; err.scrollIntoView({ block: 'nearest' }); }
    btn.disabled = false;
  }
  form.addEventListener('submit', e => {
    e.preventDefault();
    const amount = total(), cur = $('#f-cur').value;
    const weights = Object.fromEntries(Object.entries(d.w).map(([k, v]) => [k, d.mode === 'exact' ? toMinor(v) / 100 : v]).filter(([, v]) => v > 0));
    if (!amount) { err.textContent = 'Введи сумму, например 2400 или 99,50.'; return $('#f-amount').focus(); }
    if (!Object.keys(weights).length) { err.textContent = back ? 'Выбери, кому вернули.' : 'Выбери, на кого делить расход.'; return; }
    if (d.paid && rest(d.paid)) { err.textContent = `Кто платил: ${low(restText(rest(d.paid), cur))}.`; return; }
    if (d.mode === 'exact' && rest(d.w)) { err.textContent = `За кого: ${low(restText(rest(d.w), cur))}.`; return; }
    const paid = d.paid ? Object.fromEntries(Object.entries(d.paid).map(([k, v]) => [k, toMinor(v) / 100]).filter(([, v]) => v > 0)) : undefined;
    send('expense', { id: old ? old.id : undefined, nonce, kind: d.kind, title: back ? 'Возврат долга' : $('#f-title').value, category: d.category,
      amount: amount / 100, currency: cur, payer: d.payer, paid, mode: d.mode, weights, day: $('#f-day').value }, old ? 'Сохранено' : back ? 'Возврат записан' : 'Расход добавлен', $('.main'));
  });
  draw();
  openSheet();
  if (!old && !src.amount) $('#f-amount').focus();
}

function settingsSheet() {
  const meUsed = S.expenses.some(e => e.paid[S.me] || e.weights[S.me]);
  sheet.innerHTML = `<form class="form" novalidate><header><h2>Поездка</h2>${CLOSE}</header>
    <div><label for="s-title">Название</label><input class="in" id="s-title" maxlength="60" value="${esc(S.trip.title)}"></div>
    <div><label for="s-cur">Валюта поездки</label><select class="in" id="s-cur">${options(S.trip.currency)}</select><small style="color:var(--soft)">В ней считаются балансы и итоги. При смене прошлые расходы пересчитаются.</small></div>
    <button class="main">Сохранить</button>
    <fieldset><legend>На кого делим по умолчанию</legend><div class="parts" style="margin-top:0">${S.members.map(m => `<div class="part"><i class="dot" style="--c:${color(m.id)}"></i><span class="mid"><b>${esc(m.name)}${m.id === S.me ? ' (ты)' : ''}</b>${m.linked ? '' : '<small>Добавлен вручную</small>'}</span>${m.linked || meUsed ? '' : `<button type="button" class="quiet" data-claim="${m.id}">Это я</button>`}<select class="in share" aria-label="${esc(m.name)}: участие в расходах" data-share="${m.id}"><option value="on" ${m.split ? 'selected' : ''}>Делим</option><option value="off" ${!m.split && !m.host ? 'selected' : ''}>Не делим</option>${S.members.some(x => x.host === m.id) ? '' : P().filter(x => x !== m).map(x => `<option value="${x.id}" ${m.host === x.id ? 'selected' : ''}>Платит ${esc(x.name)}</option>`).join('')}</select></div>`).join('')}</div>
    <div class="add"><input class="in" id="s-name" maxlength="40" placeholder="Имя друга" aria-label="Имя нового участника"><button type="button" class="quiet" data-add>Добавить</button></div></fieldset>
    ${tg.isVersionAtLeast('8.0') ? '<button type="button" class="quiet" data-home>Добавить иконку на экран «Домой»</button>' : ''}
    ${S.trip.finished || !S.trip.started ? '' : FINISH}
    <p class="err" role="alert"></p></form>`;
  const form = sheet.firstElementChild, $ = q => form.querySelector(q);
  const go = async (action, body, done, stay) => {
    try { await call(action, body); render(); toast(done); if (stay) settingsSheet(); else closeSheet(); }
    catch (x) { $('.err').textContent = x.message; }
  };
  form.addEventListener('submit', e => { e.preventDefault(); go('trip', { title: $('#s-title').value, currency: $('#s-cur').value }, 'Сохранено'); });
  form.addEventListener('change', e => {
    const id = Number(e.target.dataset.share), v = e.target.value;
    if (id) go('share', { id, on: v === 'on', host: Number(v) || null }, 'Сохранено', true);
  });
  $('#s-name').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-add]').click(); } });
  form.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('close' in b.dataset) closeSheet();
    if ('add' in b.dataset) go('member', { name: $('#s-name').value }, 'Участник добавлен', true);
    if (b.dataset.claim) go('claim', { id: Number(b.dataset.claim) }, 'Готово', true);
    if ('home' in b.dataset) tg.addToHomeScreen();
  });
  openSheet();
}

function tripsSheet() {
  const running = S.trip.active && S.trip.started && !S.trip.finished ? S.trip : null;
  sheet.innerHTML = `<form class="form" novalidate><header><h2>Поездки</h2>${CLOSE}</header>
    <div class="list trips">${S.trips.map(t => `<button type="button" class="row" data-open="${esc(t.code)}" ${t.code === S.trip.code ? 'aria-current="true"' : ''}><span class="mid"><b>${esc(t.title)}</b><small>${!t.started ? 'Ещё не началась' : t.finished ? 'Завершена ' + esc(shortDay(t.finished)) : t.active ? 'Сюда пишет чат' : 'Не текущая'}</small></span><span class="sum">${money(t.total, t.currency)}</span></button>`).join('')}</div>
    <fieldset><legend>Новая поездка</legend><div class="pay"><input class="in name" id="t-title" maxlength="60" autocomplete="off" placeholder="Таиланд" aria-label="Название новой поездки"><select class="in" id="t-cur" aria-label="Валюта новой поездки">${options(S.trip.currency)}</select></div>
    <div class="chips" style="margin-top:10px">${S.members.map(m => `<button type="button" class="chip" role="checkbox" aria-checked="true" ${m.id === S.me ? 'disabled' : ''} data-who="${m.id}">${esc(nameOf(m.id))}</button>`).join('')}</div></fieldset>
    ${running ? `<small class="left" style="margin:0">«${esc(running.title)}» при этом завершится.</small>` : ''}
    <p class="err" role="alert"></p><button class="main wide">Начать поездку</button></form>`;
  const form = sheet.firstElementChild, err = form.querySelector('.err');
  let busy = false;
  const go = async (action, body, done) => {
    if (busy) return;
    busy = true;
    try { await call(action, body); tab = 'expenses'; render(); closeSheet(); scrollTo(0, 0); if (done) toast(done); }
    catch (x) { err.textContent = x.message; }
    busy = false;
  };
  form.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('close' in b.dataset) closeSheet();
    if (b.dataset.open) go('state', { trip: b.dataset.open });
    if (b.dataset.who) b.setAttribute('aria-checked', b.getAttribute('aria-checked') !== 'true');
  });
  form.addEventListener('input', e => {
    err.textContent = '';
    const home = e.target.id === 't-title' && e.target.value.toLowerCase().split(/\s+/).map(w => S.countries[w]).find(Boolean);
    if (home) form.querySelector('#t-cur').value = home;
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const title = form.querySelector('#t-title').value.trim();
    if (!title) { err.textContent = 'Напиши название поездки.'; return form.querySelector('#t-title').focus(); }
    go('newtrip', { title, currency: form.querySelector('#t-cur').value, members: [...form.querySelectorAll('[data-who][aria-checked=true]')].map(b => Number(b.dataset.who)) }, 'Поездка началась');
  });
  openSheet();
}

/* Завершение в два касания: итог сразу уходит в общий чат. */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-finish]');
  if (!b || b.disabled) return;
  if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Точно завершить? Итог придёт в чат'; return; }
  b.disabled = true;
  try { await call('finish'); tab = 'stats'; render(); closeSheet(); scrollTo(0, 0); toast('Поездка завершена'); }
  catch (x) { b.disabled = false; toast(x.message); }
});

app.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; render(); app.querySelector(`[data-tab="${tab}"]`).focus({ preventScroll: true }); }
  if (b.dataset.act === 'retry') load();
  if (b.dataset.act === 'settings') settingsSheet();
  if (b.dataset.act === 'trips') tripsSheet();
  if (b.dataset.act === 'activate') { b.disabled = true; call('activate').then(() => { render(); toast('Чат пишет сюда'); }, x => { b.disabled = false; toast(x.message); }); }
  if (b.dataset.act === 'new') { if (S.members.length < 2) { settingsSheet(); sheet.querySelector('.err').textContent = 'Чтобы делить расходы, добавь друга.'; } else expenseSheet({}); }
  if (b.dataset.edit) expenseSheet(S.expenses.find(x => x.id === Number(b.dataset.edit)));
  if (b.dataset.settle) { const x = S.settle[b.dataset.settle]; expenseSheet({ kind: 'transfer', payer: x.from, weights: { [x.to]: 1 }, amount: x.base, currency: S.trip.currency }); }
});

const stop = (title, text, btn = '') => { app.innerHTML = `<div class="stop"><img src="icon.svg" alt=""><h1>${title}</h1><p>${esc(text)}</p>${btn}</div>`; };
async function load(quiet) {
  if (loading) return;
  loading = true;
  try { await call('state'); if (!sheet.open) render(); }
  catch (x) { if (!quiet) stop('Не получилось открыть', x.message, '<button class="main" data-act="retry">Повторить</button>'); }
  loading = false;
}

function theme() {
  document.documentElement.dataset.theme = tg.colorScheme;
  const bg = tg.colorScheme === 'dark' ? '#13211A' : '#EDF4EA';
  document.querySelector('meta[name=theme-color]').content = bg;
  if (tg.isVersionAtLeast('6.9')) { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); }
}
tg.onEvent('themeChanged', theme);
theme();
tg.ready();
tg.expand();
if (tg.isVersionAtLeast('7.7')) tg.disableVerticalSwipes();
if (tg.initData) {
  load();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheet.open) load(true); });
} else stop('Пополам', 'Общие расходы в поездке. Открой экран кнопкой бота в Telegram.');
