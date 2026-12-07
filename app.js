(function () {
  const C = window.C, S = window.S, $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => C.ymd(new Date());
  const hm = () => { const d = new Date(); return C.p2(d.getHours()) + ':' + C.p2(d.getMinutes()); };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const I = {
    today: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>', task: '<path d="m4 7 2 2 3.5-4M4 16l2 2 3.5-4M13 7h7M13 16h7"/>',
    cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>', note: '<path d="M6 4h12v11l-5 5H6zM13 20v-5h5M9 8.5h6M9 12h4"/>',
    health: '<path d="M12 20S4 15.5 4 9.700C4 5 10 4 12 8c2-4 8-3 8 1.700C20 15.5 12 20 12 20Z"/>', find: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
    safe: '<path d="M12 3.5 5 6v5.5c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6zM9 12l2.200 2.200L15.200 10"/>', ok: '<path d="m4 12.5 5 5L20 6.5"/>'
  };
  const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
  const TABS = [['today', 'Сегодня'], ['task', 'Дела'], ['cal', 'Календарь'], ['note', 'Заметки'], ['health', 'Здоровье']];
  const NAME = { task: 'Дело', event: 'Событие', note: 'Заметка', health: 'Здоровье', habit: 'Привычка' };
  let tab = 'today', month = today().slice(0, 7), day = today(), folder = '', openId = null, E = null, sheetFn = null, unfold = {};

  // ---------- выборки ----------
  const live = t => S.all().filter(x => x.type === t);
  const byTime = (a, b) => (a.time || '99') < (b.time || '99') ? -1 : 1;
  const byDate = (a, b) => ((a.date || '9999') + (a.time || '99')) < ((b.date || '9999') + (b.time || '99')) ? -1 : 1;
  const active = () => live('task').filter(x => !x.done && x.list !== 'later');
  const cls = x => x.type === 'task' ? x.list : x.type === 'health' && x.hk === 'past' ? 'later' : x.type;
  const rec = x => x.type === 'health' && x.hk !== 'todo'; // запись о здоровье без дела
  function plan() {
    const t = today(), a = active(), h = live('health').filter(x => !x.done && x.date);
    return {
      over: a.filter(x => x.date && x.date < t).sort(byDate),
      timed: [...a.filter(x => x.date === t && x.time), ...live('event').filter(x => C.occursOn(x, t) && x.time), ...h.filter(x => x.date === t && x.time)].sort(byTime),
      allday: live('event').filter(x => C.occursOn(x, t) && !x.time),
      day: [...a.filter(x => x.date === t && !x.time), ...a.filter(x => !x.date && x.list === 'urgent')].sort((x, y) => (x.list === 'urgent' ? 0 : 1) - (y.list === 'urgent' ? 0 : 1)),
      health: h.filter(x => C.addDays(x.date, -x.lead) <= t && !(x.date === t && x.time)).sort(byDate),
      woke: live('task').filter(x => !x.done && x.list === 'later' && x.wake && x.wake <= t),
      habits: live('habit'), maybe: a.filter(x => !x.date && x.list === 'important'),
      pins: live('note').filter(x => x.pinned), done: S.all().filter(x => (x.type === 'task' || x.type === 'health') && (x.done === t || x.log.includes(t)))
    };
  }

  // ---------- строки ----------
  const knot = (x, on) => `<button class="knot" role="checkbox" aria-checked="${!!on}" aria-label="Сделано: ${esc(x.title)}" data-act="done" data-id="${esc(x.id)}">${svg('ok')}</button>`;
  function row(x, o = {}) {
    const t = today(), k = o.over ? 'urgent' : cls(x), sub = [];
    if (x.type === 'health') { if (x.date && !x.done) sub.push(`<em>${x.date < t ? 'пора, срок был ' : ''}${C.span(x.date, t)}</em>${Math.abs(C.diff(x.date, t)) > 1 ? ' (' + C.dateText(x.date, t) + ')' : ''}`); if (x.why) sub.push(esc(x.why)); }
    else {
      if (x.list === 'later' && x.type === 'task' && !x.done) sub.push(x.wake ? 'вернётся ' + (x.wake <= t ? 'сегодня' : C.span(x.wake, t)) : 'без срока');
      else if (x.date && !o.noDate && !x.done) sub.push((o.over ? '<em>' : '') + C.dateText(x.date, t) + (o.over ? '</em>' : ''));
      if (x.repeat && !x.done) sub.push(C.REP[x.repeat]);
      if (x.body && !x.done) sub.push(esc(x.body.split('\n')[0].slice(0, 70)));
    }
    const late = o.noDate && x.type === 'task' && x.time && x.time < hm() && x.date === t;
    const checked = x.done || o.done, mark = x.type === 'event' || o.proj || rec(x) ? '<i class="dot"></i>' : o.done && !x.done ? `<i class="dot"></i>` : knot(x, checked);
    return `<div class="row ${k} ${checked ? 'done' : ''}">${mark}<button class="txt" data-act="${x.type === 'health' ? 'open' : 'edit'}" data-id="${esc(x.id)}" ${x.type === 'health' ? `aria-expanded="${openId === x.id}"` : ''}><b>${esc(x.title || 'Без названия')}</b>${sub.length ? `<small>${sub.join('<br>')}</small>` : ''}</button>${x.time && !checked ? `<span class="time ${late ? 'urgent' : ''}">${x.time}</span>` : ''}</div>` + (x.type === 'health' && openId === x.id ? more(x) : '');
  }
  const more = x => `<div class="more"><p>${x.body ? esc(x.body) : `<span class="muted">Подробностей пока нет. Нажми «Изменить» и ${rec(x) ? 'запиши, что было и когда' : 'запиши, что сказал врач'}.</span>`}</p>${x.log.length ? `<p class="muted">Уже делал: ${x.log.slice(-6).reverse().map(d => esc(C.dateText(d, today()))).join('; ')}</p>` : ''}<div class="acts"><button class="btn" data-act="edit" data-id="${esc(x.id)}">Изменить</button>${rec(x) ? `<button class="btn" data-act="append" data-id="${esc(x.id)}">Дописать</button><button class="btn" data-act="arch" data-id="${esc(x.id)}">${x.hk === 'past' ? 'Вернуть из архива' : 'В архив'}</button>` : ''}${x.date && !x.done ? `<button class="btn" data-act="tocal" data-id="${esc(x.id)}">${calState(x) === 'ok' ? 'Уже в Календаре' : 'В Календарь'}</button>` : ''}</div></div>`;
  const calKey = x => [x.date, x.time || '', x.repeat || ''].join(' ');
  const calState = x => !x.inCal ? '' : x.inCal === calKey(x) || (x.repeat && x.type !== 'health' && x.inCal.slice(10) === calKey(x).slice(10)) ? 'ok' : 'old';
  function habitRow(x) {
    const t = today(), on = x.log.includes(t);
    return `<div class="row habit">${knot(x, on)}<button class="txt" data-act="edit" data-id="${esc(x.id)}"><b>${esc(x.title)}</b></button><div class="days" role="img" aria-label="За неделю: ${[...Array(7)].filter((_, i) => x.log.includes(C.addDays(t, -i))).length} из 7">${[...Array(7)].map((_, i) => `<i class="${x.log.includes(C.addDays(t, i - 6)) ? 'on' : ''}"></i>`).join('')}</div></div>`;
  }
  const sec = (name, n = '', k = '', first) => `<h2 class="sec ${k} ${first ? 'first' : ''}">${name}${n !== '' ? `<span>${n}</span>` : ''}</h2>`;
  const fold = (key, name, n, html, k = '') => `<details data-fold="${key}" ${unfold[key] ? 'open' : ''}><summary class="sec ${k}">${name}<span>${n}</span></summary>${html}</details>`;
  function head(h, p) {
    const w = S.err || S.sync === 'err' || S.stale(), good = S.cfg.synced && S.sync === 'ok';
    return `<header class="top"><div><h1>${h}</h1>${p ? `<p>${p}</p>` : ''}</div><button class="ico" data-act="find" aria-label="Поиск">${svg('find')}</button><button class="ico" data-act="safe" aria-label="Копии и настройки${w ? ', нужно внимание' : ''}">${svg('safe')}${w ? '<i class="warn"></i>' : good ? '<i></i>' : ''}</button></header>`;
  }

  // ---------- экраны ----------
  const V = {
    today() {
      const t = today(), d = C.toD(t), P = plan(), n = P.over.length + P.timed.filter(x => x.type !== 'event').length + P.day.length + P.health.filter(x => x.date <= t).length, now = hm();
      const next = P.timed.find(x => x.time >= now);
      let h = head(`${C.DOW[d.getDay()]}, ${d.getDate()} ${C.MON[d.getMonth()]}`, n ? `${n} ${C.plural(n, 'дело', 'дела', 'дел')} на сегодня${next ? `, ближайшее в ${next.time}` : ''}` : next ? `Ближайшее в ${next.time}` : 'На сегодня дел нет');
      if (S.err) h += `<div class="tip warn"><b>Запись не сохраняется</b><p>${esc(S.err)}</p><div class="acts"><button class="btn pri" data-act="file">Сохранить копию</button></div></div>`;
      else if (isIOS && !installed) h += `<div class="tip warn"><b>Сначала добавь на экран «Домой»</b><p>Нажми «Поделиться», затем «На экран Домой», и открой HakNote с иконки. Записи, сделанные здесь в Safari, в приложение не перейдут.</p></div>`;
      else if (S.stale()) h += `<div class="tip"><b>Пора сохранить копию</b><p>Последние записи есть только в этом телефоне.</p><div class="acts"><button class="btn pri" data-act="safe">Сохранить</button><button class="btn" data-act="snooze">Завтра</button></div></div>`;
      if (new Date().getHours() >= 19 && S.cfg.reviewed !== t && (P.over.length + P.day.length + P.timed.length)) h += `<div class="tip"><b>Вечерний разбор</b><p>Минута, чтобы решить, что делать с оставшимся.</p><div class="acts"><button class="btn pri" data-act="review">Разобрать</button></div></div>`;
      let b = '';
      if (P.over.length) b += sec('Просрочено', P.over.length, 'urgent') + P.over.map(x => row(x, { over: 1 })).join('');
      if (P.timed.length || P.allday.length) {
        b += sec('По времени') + P.allday.map(x => row(x, { noDate: 1 })).join('');
        let put = false; for (const x of P.timed) { if (!put && x.time > now) { b += `<div class="now">сейчас ${now}</div>`; put = true; } b += row(x, { noDate: 1 }); }
        if (!put && P.timed.length) b += `<div class="now">сейчас ${now}</div>`;
      }
      if (P.day.length) b += sec('В течение дня') + P.day.map(x => row(x, { noDate: 1 })).join('');
      if (P.health.length) b += sec('Здоровье', '', 'health') + P.health.map(x => row(x)).join('');
      if (P.woke.length) b += sec('Вернулось из отложенного') + P.woke.map(x => row(x) + `<div class="acts" style="margin:0 0 10px"><button class="btn" data-act="take" data-id="${esc(x.id)}">Взять в дела</button><button class="btn" data-act="sleep" data-id="${esc(x.id)}">Ещё на месяц</button></div>`).join('');
      if (P.habits.length) b += sec('Привычки', '', 'habit') + P.habits.map(habitRow).join('');
      if (P.maybe.length) b += sec('Если останется время', P.maybe.length > 3 ? `3 из ${P.maybe.length}` : '') + P.maybe.slice(0, 3).map(x => row(x)).join('');
      if (P.done.length) b += fold('td', 'Сделано сегодня', P.done.length, P.done.map(x => row(x, { done: 1 })).join(''));
      h += b ? `<div class="thread">${b}</div>` : S.all().length ? `<div class="empty"><b>Свободно</b>Ничего срочного. Можно отдохнуть или заглянуть в «Дела».</div>` : `<div class="empty"><b>Запиши первое дело</b>Нажми плюс и напиши как другу: «завтра в 15:00 стоматолог». Дата и время поставятся сами.</div><button class="link" data-act="safe">Переносишь записи со старого телефона? Открыть копии</button>`;
      if (P.pins.length) h += sec('Под рукой', '', 'note') + '<div style="height:8px"></div>' + P.pins.map(noteRow).join('');
      if (S.all().length) h += `<button class="link" data-act="review">Разобрать дела на завтра</button>`;
      return h;
    },
    task() {
      const a = active().sort(byDate), t = today(), L = live('task').filter(x => !x.done && x.list === 'later').sort((x, y) => (x.wake || '9') < (y.wake || '9') ? -1 : 1), D = live('task').filter(x => x.done).sort((x, y) => x.done < y.done ? 1 : -1);
      const g = (k, n, e) => { const q = a.filter(x => x.list === k); return sec(n, q.length || '', k) + (q.map(x => row(x, { over: x.date && x.date < t })).join('') || `<p class="empty">${e}</p>`); };
      return head('Дела') + `<div class="thread">${g('urgent', 'Срочно и важно', 'Срочного нет.')}${g('important', 'Важно, не срочно', 'Здесь будут дела, которые важны, но подождут.')}${fold('later', 'Отложено', L.length, `<p class="muted" style="padding:4px 0 6px">Не мешает на виду и само вернётся в «Сегодня», когда подойдёт срок.</p>` + L.map(x => row(x)).join(''), 'later')}${D.length ? fold('done', 'Сделано', D.length, D.slice(0, 60).map(x => row(x)).join('')) : ''}</div>`;
    },
    cal() {
      const [y, m] = month.split('-').map(Number), f = month + '-01', off = (C.toD(f).getDay() + 6) % 7, t = today();
      const src = S.all().filter(x => x.date && !x.done && x.type !== 'note' && x.type !== 'habit' && !(x.type === 'task' && x.list === 'later'));
      const on = d => src.filter(x => C.occursOn(x, d)).sort(byTime);
      let g = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(x => `<span>${x}</span>`).join('');
      const cells = Math.ceil((off + new Date(y, m, 0).getDate()) / 7) * 7;
      for (let i = 0; i < cells; i++) { const d = C.addDays(f, i - off), q = on(d), k = [...new Set(q.map(cls))].slice(0, 4); g += `<button data-act="day" data-d="${d}" class="${d.slice(0, 7) !== month ? 'out' : ''} ${d === t ? 'today' : ''} ${d === day ? 'sel' : ''}" aria-label="${+d.slice(8)} ${C.MON[+d.slice(5, 7) - 1]}, записей: ${q.length}"><u>${+d.slice(8)}</u><div>${k.map(c => `<i class="${c}"></i>`).join('')}</div></button>`; }
      const q = on(day), dd = C.toD(day);
      return head(`${C.MONN[m - 1]} ${y !== new Date().getFullYear() ? y : ''}`) + `<div class="chips" style="margin:-6px 0 16px"><button class="chip" data-act="mon" data-n="-1" aria-label="Прошлый месяц">Назад</button><button class="chip" data-act="mon" data-n="0">Сегодня</button><button class="chip" data-act="mon" data-n="1" aria-label="Следующий месяц">Вперёд</button></div><div class="cal">${g}</div>${sec(`${C.DOW[dd.getDay()]}, ${dd.getDate()} ${C.MON[dd.getMonth()]}`)}` + (q.length ? `<div class="thread">${q.map(x => row(x, { noDate: 1, proj: x.date !== day, over: x.type === 'task' && x.date < t && x.date === day })).join('')}</div>` : `<p class="empty">Пусто. Плюс добавит запись на этот день.</p>`);
    },
    note() {
      const all = live('note').sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt), F = folders();
      if (folder && !F.includes(folder)) folder = '';
      const q = all.filter(x => !folder || x.folder === folder);
      return head('Заметки') + (F.length ? `<div class="chips scroll note"><button class="chip ${folder ? '' : 'on'}" data-act="folder" data-f="">Все</button>${F.map(f => `<button class="chip ${f === folder ? 'on' : ''}" data-act="folder" data-f="${esc(f)}">${esc(f)}</button>`).join('')}</div>` : '') + (q.map(noteRow).join('') || `<div class="empty"><b>Место для мыслей</b>Размышления, большие записи, списки. Сохраняется, пока пишешь.</div>`);
    },
    health() {
      const a = live('health'), t = today(), R = a.filter(x => x.hk === 'note').sort((x, y) => x.title.localeCompare(y.title, 'ru')), O = a.filter(x => x.hk === 'past').sort((x, y) => y.updatedAt - x.updatedAt), L = a.filter(x => !rec(x) && !x.done).sort(byDate), now = L.filter(x => x.date && C.addDays(x.date, -x.lead) <= t), next = L.filter(x => !now.includes(x)), D = a.filter(x => !rec(x) && x.done).sort((x, y) => x.done < y.done ? 1 : -1);
      return head('Здоровье') + (a.length ? `<div class="thread">${now.length ? sec('Пора', now.length, 'urgent') + now.map(x => row(x)).join('') : ''}${next.length ? sec('Впереди', '', 'health') + next.map(x => row(x)).join('') : ''}${R.length ? sec('Записи', R.length, 'note') + R.map(x => row(x)).join('') : ''}${D.length ? fold('hd', 'Сделано', D.length, D.map(x => row(x)).join('')) : ''}${O.length ? fold('ho', 'Архив', O.length, O.map(x => row(x)).join(''), 'later') : ''}</div>` : `<div class="empty"><b>Анализы, врачи, обследования</b>Запиши, что сделать и через сколько. Например: «через 3 месяца сдать кровь». Зачем это нужно, будет видно сразу, а все слова врача откроются по нажатию. Сюда же можно класть просто записи о здоровье и старую историю в архив.</div>`);
    }
  };
  const folders = () => [...new Set(live('note').map(x => x.folder).filter(Boolean))].sort();
  function noteRow(x) {
    const L = x.body.split('\n').filter(s => s.trim()), T = x.title || L.shift() || 'Без названия';
    return `<button class="nrow ${x.pinned ? 'pin' : ''}" data-act="edit" data-id="${esc(x.id)}"><b>${esc(T.slice(0, 90))}</b>${L.length ? `<p>${esc(L.join(' ').slice(0, 180))}</p>` : ''}${x.folder ? `<small>${esc(x.folder)}</small>` : ''}</button>`;
  }
  function render() {
    $('#view').innerHTML = V[tab]();
    $('#tabs').innerHTML = TABS.map(([k, n]) => `<button data-act="tab" data-t="${k}" ${k === tab ? 'aria-current="page"' : ''}>${svg(k)}${n}</button>`).join('');
    badge();
  }
  function badge() {
    if (!S.cfg.badge || !navigator.setAppBadge) return;
    const P = plan(), n = P.over.length + P.timed.filter(x => x.type !== 'event').length + P.day.length + P.health.filter(x => x.date <= today()).length;
    (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => { });
  }
  let tt; function toast(msg, act, fn) {
    clearTimeout(tt); const e = $('#toast'); e.innerHTML = `<div>${esc(msg)}${act ? `<button>${esc(act)}</button>` : ''}</div>`;
    if (act) e.querySelector('button').onclick = () => { e.innerHTML = ''; fn(); };
    tt = setTimeout(() => e.innerHTML = '', act ? 6000 : 3000);
  }
  // Любое изменение можно отменить
  function change(x, patch, msg) {
    const old = { ...x }; S.put({ ...x, ...patch }); refresh();
    if (msg) toast(msg, 'Отменить', () => { S.put(old); refresh(); });
  }
  function refresh() { render(); if (sheetFn) sheetFn(true); }

  // ---------- шторка ----------
  function sheet(fn) {
    sheetFn = still => {
      const el = $('#sheet'), b = el.querySelector('.body'), y = still && b ? b.scrollTop : 0;
      el.className = still ? 'still' : ''; el.innerHTML = `<section class="pane" role="dialog" aria-modal="true">${fn()}</section>`; el.hidden = false;
      document.body.classList.add('lock'); el.querySelector('.body').scrollTop = y;
    }; sheetFn(false); fit();
  }
  function close() { sheetFn = null; $('#sheet').hidden = true; $('#sheet').innerHTML = ''; document.body.classList.remove('lock'); render(); }
  function fit() { const v = window.visualViewport, e = $('#sheet'); if (!v || e.hidden) return; e.style.height = v.height + 'px'; e.style.top = v.offsetTop + 'px'; }
  window.visualViewport?.addEventListener('resize', fit); window.visualViewport?.addEventListener('scroll', fit);
  const bar = (h, b = 'Готово', act = 'close') => `<div class="bar"><h2>${h}</h2><button class="btn pri" data-act="${act}">${b}</button></div>`;

  // ---------- редактор ----------
  function blank(type) { return { id: uid(), type, title: '', body: '', why: '', folder: type === 'note' ? folder : '', list: 'important', date: null, time: null, repeat: null, wake: null, lead: 7, hk: 'todo', log: [], done: null, pinned: false, createdAt: Date.now() }; }
  function edit(x, isNew) { E = { x: { ...x }, isNew, parse: isNew, touch: {}, dirty: false }; sheet(editor); if (isNew) $('#f-title')?.focus(); }
  const chip = (label, on, attrs) => `<button class="chip ${on ? 'on' : ''}" ${attrs}>${label}</button>`;
  const set = (k, v) => `data-act="set" data-k="${k}" data-v="${v ?? ''}"`;
  function editor() {
    const x = E.x, t = today(), c = cls(x), n = x.type === 'note';
    let h = `<div class="bar">${E.isNew ? '<button class="plain" data-act="cancel">Отмена</button>' : `<button class="plain" data-act="del">Удалить</button>`}<button class="btn pri" data-act="save">Готово</button></div><div class="body ${c}">`;
    if (E.isNew) h += `<div class="chips" style="margin-bottom:6px">${Object.keys(NAME).map(k => `<button class="chip ${k === 'task' ? 'important' : k} ${x.type === k ? 'on' : ''}" ${set('type', k)}>${NAME[k]}</button>`).join('')}</div>`;
    const ph = { task: 'Что сделать?', event: 'Что будет?', note: 'Заголовок', health: x.hk === 'todo' ? 'Например, сдать кровь через 3 месяца' : x.hk === 'note' ? 'Например, овальное окно в сердце' : 'Например, вывих ноги', habit: 'Что делать каждый день?' }[x.type];
    h += `<textarea id="f-title" class="title" rows="1" data-f="title" placeholder="${ph}" aria-label="Название" enterkeyhint="done">${esc(x.title)}</textarea>`;
    if (x.type === 'health') h += `<div class="chips" style="margin:4px 0 8px">${[['todo', 'Нужно сделать', 'health'], ['note', 'Просто запись', 'note'], ['past', 'Архив', 'later']].map(([k, l, c]) => `<button class="chip ${c} ${x.hk === k ? 'on' : ''}" ${set('hk', k)}>${l}</button>`).join('')}</div>`;
    if (E.isNew && !n && x.type !== 'habit') h += `<div class="guess" id="guess">${guess()}</div>`;
    if (n) {
      const F = folders();
      h += `<textarea class="area big" id="f-body" data-f="body" placeholder="Пиши здесь" aria-label="Текст заметки">${esc(x.body)}</textarea><div class="chips" style="margin-top:12px"><button class="chip" data-act="check">Добавить пункт ☐</button>${chip('Закрепить в «Сегодня»', x.pinned, set('pinned', x.pinned ? '' : 1))}</div><label class="lab" for="f-folder">Папка</label><input id="f-folder" class="line" data-f="folder" value="${esc(x.folder)}" placeholder="Без папки" list="fl"><datalist id="fl">${F.map(f => `<option value="${esc(f)}">`).join('')}</datalist>`;
    } else if (x.type !== 'habit') {
      if (x.type === 'task') h += `<span class="lab">Куда</span><div class="chips">${[['urgent', 'Срочно и важно'], ['important', 'Важно, не срочно'], ['later', 'Отложить']].map(([k, l]) => `<button class="chip ${k} ${x.list === k ? 'on' : ''}" ${set('list', k)}>${l}</button>`).join('')}</div>`;
      if (x.type === 'task' && x.list === 'later') h += `<span class="lab">Когда напомнить об этом деле</span><div class="chips">${[['Через неделю', C.addDays(t, 7)], ['Через месяц', C.addMonths(t, 1)], ['Через 3 месяца', C.addMonths(t, 3)], ['Через полгода', C.addMonths(t, 6)], ['Без срока', null]].map(([l, d]) => chip(l, x.wake === d, set('wake', d))).join('')}</div>`;
      else {
        if (x.type === 'health') h += `<label class="lab" for="f-why">${rec(x) ? 'Коротко' : 'Зачем и для кого'}</label><input id="f-why" class="line" data-f="why" value="${esc(x.why)}" placeholder="${rec(x) ? (x.hk === 'note' ? 'Наблюдаем, сейчас ничего не нужно' : 'Лето 2019, зажило') : 'Проверить железо, терапевт'}">`;
        if (!rec(x)) {
        const Q = x.type === 'health' ? [['Через месяц', C.addMonths(t, 1)], ['3 месяца', C.addMonths(t, 3)], ['Полгода', C.addMonths(t, 6)], ['Год', C.addMonths(t, 12)]] : [['Сегодня', t], ['Завтра', C.addDays(t, 1)], ['Через неделю', C.addDays(t, 7)]];
        h += `<span class="lab">Когда</span><div class="chips">${Q.map(([l, d]) => chip(l, x.date === d, set('date', d))).join('')}${x.date ? chip('Убрать дату', false, set('date', '')) : ''}</div><div class="two"><label>Дата<input type="date" data-f="date" value="${x.date || ''}"></label><label>Время<input type="time" data-f="time" value="${x.time || ''}"></label></div><div class="two"><label>Повтор<select data-f="repeat"><option value="">Не повторять</option>${Object.entries(C.REP).map(([k, l]) => `<option value="${k}" ${x.repeat === k ? 'selected' : ''}>${l[0].toUpperCase() + l.slice(1)}</option>`).join('')}</select></label>${x.type === 'health' ? `<label>Показать заранее<select data-f="lead">${[[0, 'В тот же день'], [3, 'За 3 дня'], [7, 'За неделю'], [14, 'За 2 недели'], [30, 'За месяц']].map(([k, l]) => `<option value="${k}" ${x.lead === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}</div>`;
        if (x.type === 'health' && x.repeat) h += `<p class="muted" style="margin-top:8px">Следующий срок посчитается от дня, когда отметишь сделанным.</p>`;
        }
      }
      h += `<label class="lab" for="f-body">${rec(x) ? 'Подробно: что делали и когда' : x.type === 'health' ? 'Подробно: что сказал врач, как готовиться' : 'Подробности'}</label><textarea class="area" id="f-body" data-f="body" style="${x.type === 'health' ? 'min-height:220px' : ''}">${esc(x.body)}</textarea>`;
      if (rec(x)) h += `<button class="btn wide" data-act="stamp">Дописать с сегодняшней датой</button>`;
      else if (!(x.type === 'task' && x.list === 'later') && !x.done) { const s = calState(x); h += `<button class="btn wide" data-act="savecal">${s === 'ok' ? 'Уже в Календаре айфона' : 'Готово и добавить в Календарь айфона'}</button>`; if (s === 'old') h += `<p class="muted" style="margin-top:8px;color:var(--urgent)">Дата изменилась. Добавь заново и удали старое событие в Календаре.</p>`; }
    } else h += `<p class="muted" style="margin-top:10px">Появится в «Сегодня». Отмечай каждый день, точки покажут последнюю неделю.</p>`;
    return h + '</div>';
  }
  const parsed = () => E.isNew && E.parse && !['note', 'habit'].includes(E.x.type) && !rec(E.x) && E.x.title.trim() ? C.parseQuick(E.x.title, new Date()) : null;
  function guess() {
    const p = parsed(); if (!p || !p.found) return '';
    const t = [p.date && C.dateText(p.date, today()), p.time && 'в ' + p.time, p.repeat && C.REP[p.repeat], p.urgent && E.x.type === 'task' && 'срочное'].filter(Boolean).join(', ');
    return t ? `<span>Понял: ${t}</span><button data-act="noparse">не нужно</button>` : '';
  }
  function finalize(e) {
    const x = { ...e.x }, p = parsed.call(null);
    if (p) { x.title = p.title; for (const k of ['date', 'time', 'repeat']) if (!e.touch[k] && p[k]) x[k] = p[k]; if (p.urgent && !e.touch.list) x.list = 'urgent'; }
    x.title = x.title.trim(); x.folder = x.folder.trim();
    if (rec(x)) { x.date = x.time = x.repeat = x.done = null; x.title = x.title && x.title[0].toUpperCase() + x.title.slice(1); }
    if (x.type === 'event' && !x.date) x.date = today();
    if (x.type === 'task' && x.list === 'later') { x.date = x.time = x.repeat = null; }
    if ((x.repeat || x.time) && !x.date && x.type !== 'note') x.date = today();
    const o = S.items.get(x.id); if (x.repeat && x.date && (!o || o.date !== x.date || o.repeat !== x.repeat)) x.rday = +x.date.slice(8);
    return x;
  }
  const hasText = x => (x.title + x.body + x.why).trim();
  function draft() { try { E ? localStorage.setItem('uz.draft', JSON.stringify(E)) : localStorage.removeItem('uz.draft'); } catch { } }
  function commit() { // сохранить и закрыть
    if (!E) return null; let x = null;
    if (E.isNew ? hasText(E.x) : E.dirty) { x = finalize(E); if (!x.title && x.type !== 'note') x.title = x.body.trim().split('\n')[0].slice(0, 60) || 'Без названия'; S.put(x); } else if (!E.isNew) x = S.items.get(E.x.id);
    E = null; draft(); close(); return x;
  }
  // Заметка и правки уже существующих записей сохраняются по ходу набора
  let at; function autosave() {
    E.dirty = true; draft(); clearTimeout(at);
    if (E.x.type === 'note' || !E.isNew) at = setTimeout(() => { if (E && hasText(E.x)) S.put(finalize(E)); }, 900);
  }

  // ---------- календарь айфона ----------
  let calId = null, how = false;
  const calSheet = () => {
    const x = S.items.get(calId), s = { title: x.title, date: x.date + ' ' + (x.time || '10:00'), note: [x.why, x.body].filter(Boolean).join('\n').slice(0, 1500) };
    const cmd = 'shortcuts://run-shortcut?name=' + encodeURIComponent('HakNote') + '&input=text&text=' + encodeURIComponent(JSON.stringify(s));
    const viaCmd = `<a class="btn wide ${S.cfg.cmd ? 'pri' : ''}" style="text-decoration:none;color:${S.cfg.cmd ? 'var(--deep)' : 'var(--ink)'}" href="${esc(cmd)}" data-act="cmd">Добавить через «Команды»</a>`;
    return bar('В Календарь айфона', 'Закрыть') + `<div class="body"><div class="card"><b>${esc(x.title)}</b><p>${C.dateText(x.date, today())}, ${x.time || '10:00'}${x.repeat && x.type !== 'health' ? ', ' + C.REP[x.repeat] : ''}</p>${S.cfg.cmd ? viaCmd + (x.repeat && x.type !== 'health' ? '<p>Добавится только ближайший раз. Повтор поставь в самом Календаре.</p>' : '') : ''}<button class="btn wide ${S.cfg.cmd ? '' : 'pri'}" data-act="ics">Открыть файл события</button><button class="btn wide" data-act="incal">Добавилось, отметить</button></div>
    ${S.cfg.cmd && !how ? '<button class="link" data-act="how">Как настроить «Команды»</button>' : `<div class="card"><b>Если окно Календаря не открылось</b><p>iOS не всегда принимает файл из приложения с экрана «Домой». Один раз настрой «Команды», этот способ работает и без интернета.</p><ol><li>Открой приложение «Команды», нажми плюс и назови команду <b>HakNote</b>.</li><li>Добавь действие «Получить значение словаря». Ключ: <b>title</b>, словарь: «Входные данные команды».</li><li>Добавь такое же второе действие с ключом <b>date</b>, словарь тоже «Входные данные команды».</li><li>Добавь «Добавить новое событие». Название: первое значение. Начало и конец: второе значение. Напоминание: «В момент события».</li></ol>${S.cfg.cmd ? '' : viaCmd}</div>`}</div>`;
  };
  function openIcs(x) {
    const t = C.ics(x), a = document.createElement('a');
    if (isIOS) { a.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(t); a.target = '_self'; }
    else { a.href = URL.createObjectURL(new Blob([t], { type: 'text/calendar' })); a.download = 'haknote.ics'; }
    document.body.append(a); a.click(); a.remove();
  }

  // ---------- вечерний разбор ----------
  const review = () => {
    const P = plan(), L = [...P.over, ...P.timed.filter(x => x.type === 'task'), ...P.day], tm = C.addDays(today(), 1);
    const T = S.all().filter(x => !x.done && ['task', 'event', 'health'].includes(x.type) && !(x.type === 'task' && x.list === 'later') && C.occursOn(x, tm)).sort(byTime);
    const old = live('task').filter(x => !x.done && x.list === 'later' && Date.now() - (x.looked || x.createdAt || 0) > 30 * 864e5).sort((a, b) => (a.looked || a.createdAt || 0) - (b.looked || b.createdAt || 0))[0];
    const b = (a, l, x) => `<button class="btn" data-act="${a}" data-id="${esc(x.id)}">${l}</button>`;
    return bar('Разбор дня', 'Готово', 'reviewed') + `<div class="body">${L.length ? L.map(x => `<div class="card"><b>${esc(x.title)}</b>${x.date && x.date < today() ? `<p class="bad">с ${C.dateText(x.date, today())}</p>` : ''}<div class="acts">${b('done', 'Сделано', x)}${b('tomorrow', 'Завтра', x)}${b('week', 'Через неделю', x)}${b('sleep', 'Отложить', x)}</div></div>`).join('') : '<p class="empty"><b>Всё разобрано</b>На сегодня ничего не осталось.</p>'}
    ${old ? `${sec('Ещё актуально?')}<div class="card"><b>${esc(old.title)}</b><p>Давно лежит в отложенном.</p><div class="acts">${b('take', 'Взять в дела', old)}${b('sleep', 'Пусть лежит', old)}${b('trash', 'Удалить', old)}</div></div>` : ''}
    ${sec('Завтра')}<div>${T.map(x => `<p style="padding:6px 0">${x.time ? `<b>${x.time}</b> ` : ''}${esc(x.title)}</p>`).join('') || '<p class="muted">Пока ничего.</p>'}</div></div>`;
  };

  // ---------- поиск ----------
  let q = ''; const results = () => {
    const s = q.trim().toLowerCase(); if (!s) return '<p class="muted">Ищет по всем делам, событиям, заметкам и здоровью.</p>';
    const r = S.all().filter(x => [x.title, x.body, x.why, x.folder].join(' ').toLowerCase().includes(s)).slice(0, 60);
    return r.map(x => `<button class="nrow ${cls(x)}" style="border-color:var(--k)" data-act="edit" data-id="${esc(x.id)}"><b>${esc(x.title || x.body.slice(0, 60))}</b><p>${NAME[x.type]}${x.done ? ', сделано' : x.date ? ', ' + C.dateText(x.date, today()) : ''}</p></button>`).join('') || '<p class="muted">Ничего не нашлось.</p>';
  };
  const find = () => bar('Поиск', 'Закрыть') + `<div class="body"><input id="q" class="line" style="margin-bottom:18px" type="search" placeholder="Слово или часть слова" aria-label="Поиск" value="${esc(q)}"><div id="res">${results()}</div></div>`;

  // ---------- копии и настройки ----------
  let snaps = [], sure = '', ghErr = '', setup = false;
  const ago = t => t ? `${C.dateText(C.ymd(new Date(t)), today())} в ${C.p2(new Date(t).getHours())}:${C.p2(new Date(t).getMinutes())}` : '';
  const trashed = () => [...S.items.values()].filter(x => x.deletedAt && !x.purged).sort((a, b) => b.deletedAt - a.deletedAt);
  const safe = () => {
    const c = S.cfg, on = c.token && c.repo, T = trashed();
    return bar('Сохранность записей') + `<div class="body">
    <div class="card"><b>Автокопия в GitHub</b>${on ? `<p class="${S.sync === 'err' ? 'bad' : c.synced ? 'good' : ''}">${S.sync === 'run' ? 'Сохраняю…' : S.sync === 'err' ? esc(S.syncErr) : c.synced ? 'Сохранено ' + ago(c.synced) : 'Ещё не сохранялось'}</p><p>Отправляется сама после каждого изменения, пока приложение открыто. GitHub хранит и все прошлые версии.</p><div class="acts"><button class="btn" data-act="sync">Сохранить сейчас</button><button class="btn bad" data-act="ghoff">${sure === 'ghoff' ? 'Точно отключить?' : 'Отключить'}</button></div>`
      : `<p>Записи сами копируются в твоё приватное хранилище. Потеряешь телефон или удалишь приложение, всё вернётся.</p>${setup ? `<ol><li>Создай на GitHub <a href="https://github.com/new" target="_blank" rel="noopener">новое хранилище</a>: имя <b>haknote-data</b>, обязательно <b>Private</b>.</li><li>Открой <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">создание ключа</a>. Expiration: самый долгий срок. Repository access: Only select repositories, выбери haknote-data. Permissions: добавь Contents и поставь Read and write.</li><li>Нажми Generate token, скопируй ключ и вставь сюда.</li></ol><input id="g-repo" class="line" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="имя-на-github/haknote-data" aria-label="Хранилище" value="${esc(c.draftRepo || '')}"><input id="g-tok" class="line" type="password" autocomplete="off" placeholder="Ключ github_pat_…" aria-label="Ключ"><p>Ключ хранится только в этом телефоне и в копии не попадает.</p>${ghErr ? `<p class="bad">${esc(ghErr)}</p>` : ''}<button class="btn pri wide" data-act="ghon" ${S.sync === 'run' ? 'disabled' : ''}>${S.sync === 'run' ? 'Проверяю…' : 'Подключить'}</button>` : `<button class="btn pri wide" data-act="setup">Подключить автокопию</button>`}`}</div>
    <div class="card"><b>Копия в «Файлы»</b><p>${c.filed ? 'Последняя: ' + ago(c.filed) : 'Ещё не делал'}. Выбери «Сохранить в Файлы», лучше в iCloud Drive.</p><button class="btn wide" data-act="file">Сохранить копию</button><button class="btn wide" data-act="text">Сохранить обычным текстом</button><button class="btn wide" data-act="pick">Восстановить из копии</button></div>
    <div class="card"><b>Вернуть как было</b><p>Снимки в этом телефоне, по одному на день. Новые записи при возврате не пропадут.</p><div class="acts">${snaps.slice(0, 22).map(s => `<button class="btn" data-act="snap" data-d="${esc(s.day)}">${sure === s.day ? 'Точно вернуть?' : esc(/^\d{4}-\d\d-\d\d$/.test(s.day) ? C.dateText(s.day, today()) : s.day.slice(11))}</button>`).join('') || '<span class="muted">Первый снимок появится завтра.</span>'}</div></div>
    <div class="card"><b>Корзина</b>${T.length ? T.slice(0, 50).map(x => `<div style="display:flex;align-items:center;gap:10px;margin-top:10px"><span style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(x.title || x.body.slice(0, 50))}</span><button class="btn" data-act="undel" data-id="${esc(x.id)}">Вернуть</button></div>`).join('') + `<button class="btn bad wide" data-act="purge">${sure === 'purge' ? 'Удалить навсегда?' : 'Очистить корзину'}</button>` : '<p>Пусто. Удалённое хранится здесь, пока сам не очистишь.</p>'}</div>
    ${'setAppBadge' in navigator ? `<div class="card"><b>Счётчик на иконке</b><p>${c.badge ? 'Включён. Число обновляется, когда открываешь приложение.' : 'iOS спросит разрешение на уведомления, без него число не показать.'}</p><button class="btn wide" data-act="badge">${c.badge ? 'Выключить' : 'Включить'}</button></div>` : ''}</div>`;
  };
  async function give(text, name, type) {
    const f = new File([text], name, { type });
    if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); return true;
  }
  async function connect() {
    const repo = $('#g-repo').value.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/?$/, ''), token = $('#g-tok').value.trim(); ghErr = '';
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) ghErr = 'Хранилище нужно в виде имя/haknote-data.'; else if (!token) ghErr = 'Вставь ключ.';
    S.setCfg({ draftRepo: repo }); if (ghErr) return refresh();
    S.setCfg({ repo, token }); await S.syncNow();
    if (S.sync !== 'ok') { ghErr = S.syncErr || 'Нет интернета. Попробуй, когда появится.'; S.setCfg({ token: '', repo: '' }); S.sync = 'idle'; } else { setup = false; toast('Автокопия работает'); }
    refresh();
  }

  // ---------- действия ----------
  const A = {
    tab(b) { if (tab === b.dataset.t) scrollTo({ top: 0, behavior: 'smooth' }); tab = b.dataset.t; openId = null; render(); scrollTo(0, 0); },
    add() { const x = blank(tab === 'note' || tab === 'health' ? tab : 'task'); if (tab === 'cal') x.date = day; edit(x, true); if (tab === 'cal') E.touch.date = 0; },
    edit(b, x) { if (x) edit(x, false); }, open(b, x) { openId = openId === x.id ? null : x.id; render(); },
    done(b, x) {
      const t = today();
      if (x.type === 'habit') return change(x, { log: x.log.includes(t) ? x.log.filter(d => d !== t) : [...x.log, t] });
      if (x.done) return change(x, { done: null, log: x.log.filter(d => d !== x.done) }, 'Вернул в дела');
      b.closest('.row')?.classList.add('done');
      const p = { log: [...x.log.filter(d => d !== t), t] };
      if (x.repeat && x.date) p.date = C.nextDate(x, t); else p.done = t;
      setTimeout(() => change(S.items.get(x.id), p, p.date ? 'Сделано. Дальше ' + C.dateText(p.date, t) : 'Сделано'), b.classList.contains('knot') ? 260 : 0);
    },
    take(b, x) { change(x, { list: 'important', wake: null, looked: Date.now() }, 'Теперь в делах'); },
    sleep(b, x) { change(x, { list: 'later', date: null, time: null, repeat: null, wake: C.addMonths(today(), 1), looked: Date.now() }, 'Вернётся через месяц'); },
    tomorrow(b, x) { change(x, { date: C.addDays(today(), 1) }, 'Перенёс на завтра'); }, week(b, x) { change(x, { date: C.addDays(today(), 7) }, 'Перенёс на неделю'); },
    trash(b, x) { change(x, { deletedAt: Date.now() }, 'В корзине'); }, undel(b) { const x = S.items.get(b.dataset.id); S.put({ ...x, deletedAt: null }); refresh(); },
    day(b) { day = b.dataset.d; if (day.slice(0, 7) !== month) month = day.slice(0, 7); render(); },
    mon(b) { if (b.dataset.n === '0') { day = today(); month = day.slice(0, 7); } else { month = C.addMonths(month + '-01', +b.dataset.n).slice(0, 7); day = month === today().slice(0, 7) ? today() : month + '-01'; } render(); },
    folder(b) { folder = b.dataset.f; render(); },
    set(b) {
      const { k, v } = b.dataset; E.x[k] = k === 'pinned' ? !!v : v || null; E.touch[k] = 1;
      if (k === 'date' && !v) { E.x.time = E.x.repeat = null; E.touch.time = E.touch.repeat = 1; }
      if (k === 'list' && v === 'later' && !E.touch.wake) E.x.wake = C.addMonths(today(), 1);
      autosave(); sheetFn(true);
    },
    noparse() { E.parse = false; draft(); $('#guess').innerHTML = ''; },
    check() {
      const a = $('#f-body'), p = a.selectionStart, s = a.value, st = s.lastIndexOf('\n', p - 1) + 1, l = s.slice(st, p);
      const ins = l.trim() ? '\n☐ ' : '☐ '; a.setRangeText(ins, p, p, 'end'); E.x.body = a.value; autosave(); a.focus();
    },
    stamp() {
      const a = $('#f-body'), d = new Date(); a.value = (a.value.trimEnd() ? a.value.trimEnd() + '\n\n' : '') + `${d.getDate()} ${C.MON[d.getMonth()]} ${d.getFullYear()}: `;
      E.x.body = a.value; autosave(); a.focus(); a.setSelectionRange(a.value.length, a.value.length); a.scrollIntoView({ block: 'center' });
    },
    append(b, x) { edit(x, false); A.stamp(); },
    arch(b, x) { openId = null; change(x, { hk: x.hk === 'past' ? 'note' : 'past' }, x.hk === 'past' ? 'Вернул в записи' : 'В архиве'); },
    save() { commit(); }, close() { E ? commit() : close(); },
    cancel() { clearTimeout(at); const e = E, was = S.items.has(e.x.id); E = null; draft(); if (was) S.put({ ...S.items.get(e.x.id), deletedAt: Date.now() }); close(); if (hasText(e.x)) toast('Не сохранил', 'Вернуть', () => { if (was) S.put({ ...S.items.get(e.x.id), deletedAt: null }); E = e; sheet(editor); draft(); }); },
    del() { clearTimeout(at); const x = S.items.get(E.x.id), y = E.dirty ? finalize(E) : x; E = null; draft(); close(); change(y, { deletedAt: Date.now() }, 'В корзине'); },
    savecal() { if (!E.x.title.trim()) return $('#f-title').focus(); E.dirty = true; let x = commit(); if (!x.date) return toast('Сначала поставь дату', 'Открыть', () => edit(S.items.get(x.id), false)); calId = x.id; how = false; sheet(calSheet); },
    tocal(b, x) { calId = x.id; how = false; sheet(calSheet); }, how() { how = true; sheetFn(true); },
    ics() { openIcs(S.items.get(calId)); }, cmd() { S.setCfg({ cmd: 1 }); return true; },
    incal() { const x = S.items.get(calId); S.put({ ...x, inCal: calKey(x) }); close(); toast('Отметил: есть в Календаре'); },
    review() { sheet(review); }, reviewed() { S.setCfg({ reviewed: today() }); close(); },
    find() { q = ''; sheet(find); $('#q').focus(); },
    safe() { sure = ''; ghErr = ''; sheet(safe); S.snaps().then(r => { snaps = r; if (!$('#g-tok')?.value) refresh(); }); },
    setup() { setup = true; sheetFn(true); }, ghon: connect, sync() { S.syncNow(); },
    ghoff() { if (sure !== 'ghoff') { sure = 'ghoff'; return sheetFn(true); } sure = ''; S.setCfg({ token: '', repo: '', synced: 0 }); S.sync = 'idle'; refresh(); },
    async file() { const at = Date.now(); if (await give(C.pack(S.items.values()), 'haknote-' + today() + '.json', 'application/json')) { S.setCfg({ filed: at }); refresh(); } },
    text() { give(C.asText(S.items.values()), 'haknote-' + today() + '.txt', 'text/plain'); },
    pick() { $('#pick').click(); }, snooze() { S.setCfg({ snooze: Date.now() + 864e5 }); render(); },
    async snap(b) { const d = b.dataset.d; if (sure !== d) { sure = d; return sheetFn(true); } sure = ''; const s = snaps.find(x => x.day === d); await S.snap(today() + ' до возврата ' + hm()); const n = S.restore(s.items); snaps = await S.snaps(); refresh(); toast(n ? 'Вернул записей: ' + n : 'Всё и так на месте'); },
    purge() { if (sure !== 'purge') { sure = 'purge'; return sheetFn(true); } sure = ''; S.put(...trashed().map(x => ({ id: x.id, purged: true }))); refresh(); },
    async badge() { if (S.cfg.badge) { navigator.clearAppBadge().catch(() => { }); S.setCfg({ badge: 0 }); } else if ('Notification' in window && await Notification.requestPermission() === 'granted') S.setCfg({ badge: 1 }); else toast('Нет разрешения. Его можно дать в Настройках айфона'); refresh(); }
  };
  document.addEventListener('click', e => {
    if (e.target.id === 'sheet') return A.close();
    const a = e.target; if (a.id === 'f-body' && E?.x.type === 'note') { // нажатие на ☐ отмечает пункт
      const p = a.selectionStart, s = a.value, st = s.lastIndexOf('\n', p - 1) + 1;
      if (p === a.selectionEnd && p - st <= 1 && /[☐☑]/.test(s[st] || '')) { a.setRangeText(s[st] === '☐' ? '☑' : '☐', st, st + 1, 'preserve'); E.x.body = a.value; autosave(); }
    }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const x = b.dataset.id ? S.items.get(b.dataset.id) : null; if (b.dataset.id && !x) return;
    A[b.dataset.act](b, x);
  });
  document.addEventListener('input', e => {
    const a = e.target; if (a.id === 'q') { q = a.value; $('#res').innerHTML = results(); return; }
    const f = a.dataset.f; if (!f || !E || a.tagName === 'BUTTON') return;
    if (f === 'title' && a.value.includes('\n')) a.value = a.value.replace(/\n/g, ' ');
    E.x[f] = f === 'lead' ? +a.value : ['date', 'time', 'repeat'].includes(f) ? a.value || null : a.value;
    if (f !== 'title') E.touch[f] = 1; autosave(); if (f === 'title' && $('#guess')) $('#guess').innerHTML = guess();
  });
  document.addEventListener('change', async e => {
    if (e.target.id !== 'pick' || !e.target.files[0]) return;
    try { const n = S.importFile(C.readBackup(await e.target.files[0].text())); refresh(); toast(n ? 'Восстановлено записей: ' + n : 'Всё из копии уже есть'); } catch (er) { toast(er instanceof SyntaxError ? 'Файл не читается. Выбери копию HakNote' : er.message); }
    e.target.value = '';
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && sheetFn) return A.close();
    if (e.key !== 'Enter') return; const a = e.target;
    if (a.id === 'f-title') { e.preventDefault(); E.x.type === 'note' ? $('#f-body').focus() : commit(); }
    else if (a.id === 'f-body' && E?.x.type === 'note' && !e.isComposing) { const p = a.selectionStart, s = a.value, st = s.lastIndexOf('\n', p - 1) + 1, l = s.slice(st, p); if (/^[☐☑] /.test(l)) { e.preventDefault(); l.trim().length > 1 ? a.setRangeText('\n☐ ', p, p, 'end') : a.setRangeText('', st, p, 'end'); E.x.body = a.value; autosave(); } }
  });
  document.addEventListener('toggle', e => { const k = e.target.dataset?.fold; if (k) unfold[k] = e.target.open; }, true);
  // Обновления из фона не должны сбивать набор текста
  S.onchange = k => { if (E || sheetFn && document.activeElement?.matches('input,textarea')) return; k === 'sync' && !sheetFn ? 0 : refresh(); };
  let last = today();
  function wake() {
    if (document.hidden) { if (E && E.dirty && !E.isNew && hasText(E.x)) S.put(finalize(E)); return badge(); }
    if (last !== today()) { last = today(); day = last; month = last.slice(0, 7); S.snap(); }
    if (!E) refresh(); S.syncNow();
  }
  document.addEventListener('visibilitychange', wake); window.addEventListener('online', () => S.syncNow());
  setInterval(() => { if (!document.hidden && !sheetFn && tab === 'today') render(); }, 60000);

  (async () => {
    await S.load();
    let back = false; try { const d = JSON.parse(localStorage.getItem('uz.draft') || 'null'); if (d?.x?.id && (d.isNew || d.dirty) && hasText(d.x)) { E = d; const x = C.normalize({ ...finalize(d), updatedAt: 1 }); if (x) { S.put(x); back = true; } } } catch { } E = null; draft();
    render(); window.UZ_OK = true; if (back) toast('Недописанное сохранено'); S.syncNow();
    if ('serviceWorker' in navigator) {
      const had = navigator.serviceWorker.controller, r = await navigator.serviceWorker.register('sw.js').catch(() => null); if (!r) return;
      const offer = w => toast('Есть обновление', 'Обновить', () => w.postMessage('update'));
      if (r.waiting && had) offer(r.waiting);
      r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); }); });
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); });
    }
  })().catch(e => { console.error(e); window.rescue(); });
})();
