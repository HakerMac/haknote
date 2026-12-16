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
    health: '<path d="M12 20S4 15.5 4 9.700C4 5 10 4 12 8c2-4 8-3 8 1.700C20 15.5 12 20 12 20Z"/>', dir: '<path d="M3.5 18V6.5h6l2 2.5h9V18a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18Z"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>', money: '<rect x="3.5" y="6.5" width="17" height="12" rx="3"/><path d="M3.5 10.5h17M7.5 15h3"/>', habit: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4v5h-5"/>', plus: '<path d="M12 6v12M6 12h12"/>', find: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
    safe: '<path d="M12 3.5 5 6v5.5c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6zM9 12l2.200 2.200L15.200 10"/>', ok: '<path d="m4 12.5 5 5L20 6.5"/>'
  };
  const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
  const TABS = [['today', 'Сегодня'], ['task', 'Дела'], ['cal', 'Календарь'], ['note', 'Заметки'], ['health', 'Здоровье'], ['money', 'Деньги']];
  const NAME = { task: 'Дело', event: 'Событие', note: 'Заметка', health: 'Здоровье', habit: 'Привычка', bill: 'Расход' };
  let mseg = 'month', fmonth = C.ymd(new Date()).slice(0, 7), BF = null, billId = null, wfor = 'cal', seg = 'todo', dir = '', tab = 'today', month = today().slice(0, 7), day = today(), folder = '', openId = null, E = null, sheetFn = null, unfold = {};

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
      bills: dueSoon(), pins: live('note').filter(x => x.pinned), done: S.all().filter(x => (x.type === 'task' || x.type === 'health') && (x.done === t || x.log.includes(t)))
    };
  }

  // ---------- строки ----------
  const knot = (x, on) => `<button class="knot" role="checkbox" aria-checked="${!!on}" aria-label="Сделано: ${esc(x.title)}" data-act="done" data-id="${esc(x.id)}">${svg('ok')}</button>`;
  function row(x, o = {}) {
    const t = today(), k = o.over ? 'urgent' : cls(x), sub = [];
    if (x.type === 'health') { if (x.date && !x.done) sub.push(`<em>${x.date < t ? 'пора, срок был ' : ''}${C.span(x.date, t)}</em>${Math.abs(C.diff(x.date, t)) > 1 ? ' (' + C.dateText(x.date, t) + ')' : ''}`); if (x.when && rec(x)) sub.push(`<em>${longDate(x.when)}</em>`); if (x.why) sub.push(esc(x.why)); if (rec(x) && dirOf(x) && dirOf(x).hk !== x.hk) sub.push('из папки ' + esc(dirOf(x).title)); if (x.photos?.length && openId !== x.id) sub.push(`${x.photos.length} фото`); }
    else {
      if (x.list === 'later' && x.type === 'task' && !x.done) sub.push(x.wake ? 'вернётся ' + (x.wake <= t ? 'сегодня' : C.span(x.wake, t)) : 'без срока');
      else if (x.date && !o.noDate && !x.done) sub.push((o.over ? '<em>' : '') + C.dateText(x.date, t) + (o.over ? '</em>' : ''));
      if (x.repeat && !x.done) sub.push(C.REP[x.repeat]);
      if (x.body && !x.done) sub.push(esc(x.body.split('\n')[0].slice(0, 70)));
    }
    const late = o.noDate && x.type === 'task' && x.time && x.time < hm() && x.date === t;
    const checked = x.done || o.done, sw = checked || o.proj || o.done || rec(x) || x.type === 'event' ? '' : x.type === 'task' && x.list === 'later' ? 'r' : 'rl', mark = x.type === 'event' || o.proj || rec(x) ? '<i class="dot"></i>' : o.done && !x.done ? `<i class="dot"></i>` : knot(x, checked);
    return `<div class="row ${k} ${checked ? 'done' : ''} ${o.main ? 'main' : ''}" data-sw="${sw}">${mark}<button class="txt" data-act="${x.type === 'health' ? 'open' : 'edit'}" data-id="${esc(x.id)}" ${x.type === 'health' ? `aria-expanded="${openId === x.id}"` : ''}><b>${esc(x.title || 'Без названия')}</b>${sub.length ? `<small class="${x.type === 'health' ? '' : 'one'}">${sub.join(x.type === 'health' ? '<br>' : ', ')}</small>` : ''}</button>${x.time && !checked ? `<span class="time ${late ? 'urgent' : ''}">${x.time}</span>` : ''}</div>` + (x.type === 'health' && openId === x.id ? more(x) : '');
  }
  const more = x => `<div class="more"><p>${x.body ? esc(x.body) : `<span class="muted">Подробностей пока нет. Нажми «Изменить» и ${rec(x) ? 'запиши, что было и когда' : 'запиши, что сказал врач'}.</span>`}</p>${strip(x)}${x.log.length ? `<p class="muted">Уже делал: ${x.log.slice(-6).reverse().map(d => esc(C.dateText(d, today()))).join('; ')}</p>` : ''}<div class="acts"><button class="btn" data-act="edit" data-id="${esc(x.id)}">Изменить</button>${rec(x) ? `<button class="btn" data-act="append" data-id="${esc(x.id)}">Дописать</button><button class="btn" data-act="arch" data-id="${esc(x.id)}">${x.hk === 'past' ? 'Вернуть из архива' : 'В архив'}</button>` : ''}${x.date && !x.done ? `<button class="btn" data-act="tocal" data-id="${esc(x.id)}">${calState(x) === 'ok' ? 'Уже в Календаре' : 'В Календарь'}</button>` : ''}</div></div>`;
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
      const t = today(), d = C.toD(t), P = plan(), n = P.over.length + P.timed.filter(x => x.type !== 'event').length + P.day.length + P.bills.length + P.health.filter(x => x.date <= t).length, now = hm();
      const next = P.timed.find(x => x.time >= now);
      let h = head(`${C.DOW[d.getDay()]}, ${d.getDate()} ${C.MON[d.getMonth()]}`, n ? `${n} ${C.plural(n, 'дело', 'дела', 'дел')} на сегодня${next ? `, ближайшее в ${next.time}` : ''}` : next ? `Ближайшее в ${next.time}` : 'На сегодня дел нет');
      if (S.err) h += `<div class="tip warn"><b>Запись не сохраняется</b><p>${esc(S.err)}</p><div class="acts"><button class="btn pri" data-act="safe">Сохранить копию</button></div></div>`;
      else if (isIOS && !installed) h += `<div class="tip warn"><b>Сначала добавь на экран «Домой»</b><p>Нажми «Поделиться», затем «На экран Домой», и открой HakNote с иконки. Записи, сделанные здесь в Safari, в приложение не перейдут.</p></div>`;
      else if (S.stale()) h += `<div class="slim"><span>Записи есть только в этом телефоне</span><button data-act="safe"><b>Сохранить</b></button><button data-act="snooze">Позже</button></div>`;
      if (new Date().getHours() >= 19 && S.cfg.reviewed !== t && (P.over.length + P.day.length + P.timed.length)) h += `<div class="slim"><span>Вечерний разбор, займёт минуту</span><button data-act="review"><b>Разобрать</b></button></div>`;
      const grp = (c, n, cnt, rows, k = '') => rows ? `<div class="grp ${c}">${sec(n, cnt, k)}${rows}</div>` : '';
      let tl = '', put = false; // дела со временем и отметка «сейчас»
      for (const x of P.timed) { if (!put && x.time > now) { tl += `<div class="now">сейчас ${now}</div>`; put = true; } tl += row(x, { noDate: 1, main: 1 }); }
      if (!put && P.timed.length) tl += `<div class="now">сейчас ${now}</div>`;
      const b = grp('', 'Просрочено', P.over.length, P.over.map(x => row(x, { over: 1, main: 1 })).join(''), 'urgent') + grp('timed', 'По времени', '', tl) + grp('any', 'В любое время', '', [...P.allday, ...P.day].map(x => row(x, { noDate: 1, main: 1 })).join('') + P.bills.map(o => billRow(o.x, o.d, { main: 1 })).join(''));
      const box = (k, n, c, rows, ic = k) => rows ? `<section class="box ${k}"><h2>${svg(ic)}${n}<span>${c}</span></h2>${rows}</section>` : '';
      const side = box('important', 'Не срочно', P.maybe.length > 3 ? `3 из ${P.maybe.length}` : '', P.maybe.slice(0, 3).map(x => row(x)).join(''), 'clock')
        + box('later', 'Вернулось из отложенного', '', P.woke.map(x => row(x) + `<div class="acts" style="margin:0 0 10px"><button class="btn" data-act="take" data-id="${esc(x.id)}">Взять в дела</button><button class="btn" data-act="sleep" data-id="${esc(x.id)}">Ещё на месяц</button></div>`).join(''), 'clock')
        + box('health', 'Здоровье', '', P.health.map(x => row(x)).join('')) + box('habit', 'Привычки', P.habits.length ? `${P.habits.filter(x => x.log.includes(t)).length} из ${P.habits.length}` : '', P.habits.map(habitRow).join(''));
      const fin = P.done.length ? `<div class="thread plain-t">${fold('td', 'Сделано сегодня', P.done.length, P.done.map(x => row(x, { done: 1 })).join(''))}</div>` : '';
      h += b ? `<div class="thread flow">${b}</div>` : side || fin ? `<p class="empty">Дел на сегодня нет.</p>` : S.all().length ? `<div class="empty"><b>Свободно</b>Ничего срочного. Можно отдохнуть или заглянуть в «Дела».</div>` : `<div class="empty"><b>Запиши первое дело</b>Нажми плюс и напиши как другу: «завтра в 15:00 стоматолог». Дата и время поставятся сами.</div><button class="link" data-act="safe">Переносишь записи со старого телефона? Открыть копии</button>`;
      h += side + fin;
      if (P.pins.length) h += sec('Под рукой', '', 'note') + '<div style="height:8px"></div>' + P.pins.map(noteRow).join('');
      if (S.all().length) h += `<button class="link" data-act="review">Разобрать дела на завтра</button>`;
      return h;
    },
    task() {
      const a = active().sort(byDate), t = today(), L = live('task').filter(x => !x.done && x.list === 'later').sort((x, y) => (x.wake || '9') < (y.wake || '9') ? -1 : 1), D = live('task').filter(x => x.done).sort((x, y) => x.done < y.done ? 1 : -1);
      const g = (k, n, e) => { const q = a.filter(x => x.list === k); return sec(n, q.length || '', k) + (q.map(x => row(x, { over: x.date && x.date < t, main: 1 })).join('') || `<p class="empty">${e}</p>`); };
      return head('Дела') + `<div class="thread">${g('urgent', 'Срочно и важно', 'Срочного нет.')}${g('important', 'Важно, не срочно', 'Здесь будут дела, которые важны, но подождут.')}${fold('later', 'Отложено', L.length, `<p class="muted" style="padding:4px 0 6px">Не мешает на виду и само вернётся в «Сегодня», когда подойдёт срок.</p>` + L.map(x => row(x)).join(''), 'later')}${D.length ? fold('done', 'Сделано', D.length, D.slice(0, 60).map(x => row(x)).join('')) : ''}</div>`;
    },
    cal() {
      const [y, m] = month.split('-').map(Number), f = month + '-01', off = (C.toD(f).getDay() + 6) % 7, t = today();
      const src = S.all().filter(x => x.date && !x.done && x.type !== 'note' && x.type !== 'habit' && !(x.type === 'task' && x.list === 'later'));
      const on = d => src.filter(x => C.occursOn(x, d) && !(x.type === 'bill' && x.stop && d > x.stop)).sort(byTime);
      let g = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(x => `<span>${x}</span>`).join('');
      const cells = Math.ceil((off + new Date(y, m, 0).getDate()) / 7) * 7;
      for (let i = 0; i < cells; i++) { const d = C.addDays(f, i - off), q = on(d), k = [...new Set(q.map(cls))].slice(0, 4); g += `<button data-act="day" data-d="${d}" class="${d.slice(0, 7) !== month ? 'out' : ''} ${d === t ? 'today' : ''} ${d === day ? 'sel' : ''}" aria-label="${+d.slice(8)} ${C.MON[+d.slice(5, 7) - 1]}, записей: ${q.length}"><u>${+d.slice(8)}</u><div>${k.map(c => `<i class="${c}"></i>`).join('')}</div></button>`; }
      const q = on(day), dd = C.toD(day);
      return head('Календарь') + `<div class="mhead"><button data-act="pickmon" aria-label="Выбрать месяц и год: ${C.MONN[m - 1]} ${y}"><b>${C.MONN[m - 1]}</b> ${y}</button>${day !== t || month !== t.slice(0, 7) ? '<button class="now-btn" data-act="mon" data-n="0">Сегодня</button>' : '<span class="now-btn off">Сегодня</span>'}</div><div class="cal">${g}</div>${sec(`${C.DOW[dd.getDay()]}, ${dd.getDate()} ${C.MON[dd.getMonth()]}`)}` + (q.length ? `<div class="thread">${q.map(x => x.type === 'bill' ? billRow(x, day, { main: 1 }) : row(x, { main: 1, noDate: 1, proj: x.date !== day, over: x.type === 'task' && x.date < t && x.date === day })).join('')}</div>` : `<p class="empty">Пусто. Плюс добавит запись на этот день.</p>`);
    },
    note() {
      const all = live('note').sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt), F = folders();
      if (folder && !F.includes(folder)) folder = '';
      const q = all.filter(x => !folder || x.folder === folder);
      return head('Заметки') + (F.length ? `<div class="chips scroll note"><button class="chip ${folder ? '' : 'on'}" data-act="folder" data-f="">Все</button>${F.map(f => `<button class="chip ${f === folder ? 'on' : ''}" data-act="folder" data-f="${esc(f)}">${esc(f)}</button>`).join('')}</div>` : '') + (q.map(noteRow).join('') || `<div class="empty"><b>Место для мыслей</b>Размышления, большие записи, списки. Сохраняется, пока пишешь.</div>`);
    },
    money() {
      const t = today(), all = bills(), act = all.filter(x => !x.stop || x.stop > t), cur = fmonth === t.slice(0, 7);
      const top = `<div class="seg" role="group" aria-label="Показ">${[['month', 'Этот месяц'], ['all', 'Все']].map(([k, l]) => `<button data-act="mseg" data-k="${k}" aria-pressed="${mseg === k}">${l}</button>`).join('')}</div>`;
      if (!all.length) return head('Деньги', 'Постоянные расходы') + `<div class="empty"><b>Подписки, аренда, связь</b>Нажми плюс и добавь то, за что платишь регулярно. HakNote посчитает, сколько уходит в месяц и в год, и напомнит о списании.</div>`;
      if (mseg === 'all') {
        const eq = x => x.repeat === 'm1' ? x.amount : x.repeat === 'm12' ? x.amount / 12 : 0, rep = act.filter(x => x.repeat), mon = rep.reduce((s, x) => s + eq(x), 0);
        const ms = [5, 4, 3, 2, 1, 0].map(i => { const ym = C.addMonths(t.slice(0, 8) + '01', -i).slice(0, 7); return { ym, v: monthOcc(ym).reduce((s, o) => s + o.amt, 0) }; }), mx = Math.max(1, ...ms.map(o => o.v));
        let h = head('Все расходы', `${act.length} ${C.plural(act.length, 'постоянный', 'постоянных', 'постоянных')}`) + top + `<div class="tot"><div><b>${rub(mon)}</b><small>в месяц</small></div><div class="dimmed"><b>${rub(mon * 12)}</b><small>в год</small></div></div>`;
        h += `<div class="bars" role="img" aria-label="Траты за полгода">${ms.map(o => `<div class="${o.ym === t.slice(0, 7) ? 'cur' : ''}"><span style="height:${Math.round(o.v / mx * 72)}px"></span>${C.MONS[+o.ym.slice(5) - 1]}</div>`).join('')}</div>`;
        const cats = [...new Set(act.map(x => x.cat || 'Без категории'))].sort((a, b) => act.filter(x => (x.cat || 'Без категории') === b).reduce((s, x) => s + eq(x), 0) - act.filter(x => (x.cat || 'Без категории') === a).reduce((s, x) => s + eq(x), 0));
        for (const c of cats) { const q = act.filter(x => (x.cat || 'Без категории') === c).sort((a, b) => b.amount - a.amount); h += `<h2 class="ghead" style="--c:${catColor(c)}"><i></i>${esc(c)}<span>${rub(q.reduce((s, x) => s + eq(x), 0))} в мес</span></h2>` + q.map(billLine).join(''); }
        const old = all.filter(x => !act.includes(x));
        if (old.length) h += fold('mold', 'Больше не плачу', old.length, old.map(billLine).join(''), 'later');
        return h;
      }
      const [y, m] = fmonth.split('-').map(Number), occ = monthOcc(fmonth), paid = occ.filter(o => o.p), open = occ.filter(o => !o.p);
      const sum = occ.reduce((s, o) => s + o.amt, 0), ps = paid.reduce((s, o) => s + o.amt, 0), pct = sum ? Math.round(ps / sum * 100) : 0;
      let h = head('Деньги', 'Постоянные расходы') + top + `<div class="mhead"><button data-act="pickfm" aria-label="Выбрать месяц: ${C.MONN[m - 1]} ${y}"><b>${C.MONN[m - 1]}</b> ${y}</button>${cur ? '<span class="now-btn off">Сегодня</span>' : '<button class="now-btn" data-act="fnow">Сегодня</button>'}</div>`;
      h += `<div class="hero"><b>${rub(ps)}</b><span>из ${rub(sum)}</span></div><div class="pbar" role="img" aria-label="Оплачено ${pct} процентов"><i style="flex:${pct};background:#A8DCA0"></i><i style="flex:${100 - pct};background:var(--up2)"></i></div><div class="pmeta"><span><b>Оплачено</b> ${paid.length} из ${occ.length}</span><span>Осталось ${rub(sum - ps)}</span></div>`;
      let b = '';
      if (cur) { const pm = C.addMonths(fmonth + '-01', -1).slice(0, 7), ov = bills().map(x => ({ x, d: dueIn(x, pm) })).filter(o => o.d && !payOf(o.x, o.d)); if (ov.length) b += sec('Просрочено', ov.length, 'urgent') + ov.map(o => billRow(o.x, o.d, { main: 1 })).join(''); }
      const soonL = fmonth < t.slice(0, 7) ? open : cur ? open.filter(o => o.d <= C.addDays(t, 7)) : [], later = open.filter(o => !soonL.includes(o));
      if (soonL.length) b += sec(cur ? 'Скоро' : 'Не отмечено', '', cur ? 'important' : 'urgent') + soonL.map(o => billRow(o.x, o.d, { main: 1 })).join('');
      if (later.length) b += cur ? fold('mlater', 'Позже в месяце', `${later.length}, ${rub(later.reduce((s, o) => s + o.amt, 0))}`, later.map(o => billRow(o.x, o.d, { main: 1 })).join('')) : sec('Предстоит') + later.map(o => billRow(o.x, o.d, { main: 1 })).join('');
      if (paid.length) b += fold('mpaid', `Оплачено в ${C.MON[m - 1].replace(/я$/, 'е').replace(/а$/, 'е').replace(/ь$/, 'е')}`.replace('Оплачено в мае', 'Оплачено в мае'), `${paid.length}, ${rub(ps)}`, paid.map(o => billRow(o.x, o.d, {})).join(''));
      if (!occ.length) b += `<p class="empty">В этом месяце списаний нет.</p>`;
      h += `<div class="thread plain-t">${b}</div>`;
      const cs = {}; act.filter(x => x.repeat).forEach(x => { const c = x.cat || 'Без категории'; cs[c] = (cs[c] || 0) + (x.repeat === 'm12' ? x.amount / 12 : x.amount); });
      const cl = Object.entries(cs).sort((a, b) => b[1] - a[1]), ct = cl.reduce((s, c) => s + c[1], 0);
      if (ct) h += `<section class="mcard"><h2><span>Куда уходит</span><span>в месяц</span></h2><div class="pbar thick" role="img" aria-label="Доли категорий">${cl.map(([c, v]) => `<i style="flex:${v};background:${catColor(c)}"></i>`).join('')}</div><div class="leg">${cl.map(([c, v]) => `<span style="--c:${catColor(c)}"><i></i>${esc(c)} ${rub(v)}</span>`).join('')}</div></section>`;
      return h;
    },
    health() {
      const a = live('health'), t = today(), L = a.filter(x => !rec(x) && !x.done).sort(byDate), now = L.filter(x => x.date && C.addDays(x.date, -x.lead) <= t), next = L.filter(x => !now.includes(x)), D = a.filter(x => !rec(x) && x.done).sort((x, y) => x.done < y.done ? 1 : -1);
      const top = `<div class="seg" role="group" aria-label="Раздел здоровья">${[['todo', 'Сделать'], ['note', 'Записи'], ['past', 'Архив']].map(([k, l]) => `<button data-act="seg" data-k="${k}" aria-pressed="${seg === k}">${l}${k === 'todo' && now.length ? `<i>${now.length}</i>` : ''}</button>`).join('')}</div>`;
      if (seg === 'todo') return head('Здоровье') + top + (L.length + D.length ? `<div class="thread">${now.length ? sec('Пора', now.length, 'urgent') + now.map(x => row(x)).join('') : ''}${next.length ? sec('Впереди', '', 'health') + next.map(x => row(x)).join('') : ''}${D.length ? fold('hd', 'Сделано', D.length, D.map(x => row(x)).join('')) : ''}</div>` : `<div class="empty"><b>Анализы, врачи, обследования</b>Нажми плюс и напиши, что сделать и через сколько: «через 3 месяца сдать кровь».</div>`);
      const d = curDir();
      if (d) { const q = inDir(d); return head('Здоровье') + top + `<div class="dirhead"><button class="chip" data-act="dir" data-id="">Назад</button><h2>${esc(d.title)}</h2><button class="chip" data-act="diredit" data-id="${esc(d.id)}">Изменить</button></div>` + (q.length ? `<div class="thread">${q.map(x => row(x)).join('')}</div>` : `<div class="empty"><b>В папке пусто</b>Нажми плюс, и запись появится здесь.</div>`); }
      const dirs = dirsOf(seg), q = loose(seg);
      return head('Здоровье') + top + (dirs.length ? `<div class="dirs">${dirs.map(d => { const n = inDir(d).length; return `<button class="dirrow ${seg}" data-act="dir" data-id="${esc(d.id)}">${svg('dir')}<b>${esc(d.title)}</b><span>${n || 'пусто'}</span></button>`; }).join('')}</div>` : '') + `<button class="link newdir" data-act="newdir">${svg('plus')}Новая папка</button>` + (q.length ? (dirs.length ? sec('Без папки') : '') + `<div class="thread">${q.map(x => row(x)).join('')}</div>` : dirs.length ? '' : `<div class="empty">${seg === 'note' ? '<b>История по темам</b>Создай папку, например «Сердце», и складывай в неё приёмы, результаты и фото. Запись можно сделать и без папки.' : '<b>Что уже прошло</b>Старые травмы и болезни, которые больше не нужны под рукой.'}</div>`);
    }
  };
  // Папки здоровья: сама папка тоже запись (dir), вложенные ссылаются на неё через in
  const dirsOf = k => live('health').filter(x => x.dir && x.hk === k).sort((a, b) => a.title.localeCompare(b.title, 'ru'));
  const dirOf = x => { const d = x.in && S.items.get(x.in); return d && d.dir && !d.deletedAt && !d.purged ? d : null; };
  const curDir = () => { const d = dir && S.items.get(dir); return d && d.dir && !d.deletedAt && !d.purged && d.hk === seg ? d : null; };
  const recent = (a, b) => { const k = x => x.when || C.ymd(new Date(x.createdAt || 0)); return k(a) < k(b) ? 1 : k(a) > k(b) ? -1 : (b.createdAt || 0) - (a.createdAt || 0); };
  const inDir = d => live('health').filter(x => !x.dir && x.in === d.id && x.hk === d.hk).sort(recent);
  const loose = k => live('health').filter(x => !x.dir && x.hk === k && dirOf(x)?.hk !== k).sort(recent);
  const longDate = s => `${+s.slice(8)} ${C.MON[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}`;
  const strip = (x, del) => x.photos?.length ? `<div class="photos">${x.photos.map(p => `<div><button data-act="view" data-p="${p}" data-o="${esc(x.id)}" aria-label="Открыть фото"><img data-ph="${p}" alt=""></button>${del ? `<button class="rm" data-act="rmph" data-p="${p}" aria-label="Убрать фото">×</button>` : ''}</div>`).join('')}</div>` : '';
  const urls = new Map();
  async function hydrate() {
    for (const i of document.querySelectorAll('img[data-ph]:not([src])')) {
      const id = i.dataset.ph;
      if (!urls.has(id)) { const p = await S.photo(id); if (p) urls.set(id, URL.createObjectURL(new Blob([p.th], { type: 'image/jpeg' }))); }
      if (urls.has(id)) i.src = urls.get(id); else i.parentNode.classList.add('miss');
    }
  }
  let vw = null;
  async function viewer(list, i) {
    const p = await S.photo(list[i]); if (!p) return toast('Этого фото в телефоне ещё нет. Оно загрузится из автокопии');
    if (vw) URL.revokeObjectURL(vw.u); vw = { list, i, u: URL.createObjectURL(new Blob([p.buf], { type: 'image/jpeg' })), buf: p.buf };
    const e = $('#viewer'); e.hidden = false; document.body.classList.add('lock');
    e.innerHTML = `<div class="vbar"><button class="btn" data-act="vshare">Поделиться</button>${list.length > 1 ? `<span>${i + 1} из ${list.length}</span>` : ''}<button class="btn pri" data-act="vclose">Закрыть</button></div><div class="vimg"><img src="${vw.u}" data-act="vzoom" alt="Фото ${i + 1}"></div>${list.length > 1 ? `<div class="vbar"><button class="btn" data-act="vgo" data-n="-1" ${i ? '' : 'disabled'}>Назад</button><button class="btn" data-act="vgo" data-n="1" ${i < list.length - 1 ? '' : 'disabled'}>Дальше</button></div>` : ''}`;
  }
  // Колёса выбора месяца и года
  let pm = 0, py = 0; const Y0 = new Date().getFullYear() - 15, YN = 41;
  const wheel = (id, list, name) => `<div class="wheel" id="${id}" tabindex="0" role="listbox" aria-label="${name}">${list.map((v, i) => `<button data-act="whl" data-w="${id}" data-i="${i}" tabindex="-1">${v}</button>`).join('')}</div>`;
  const monSheet = () => `<div class="bar"><button class="plain" data-act="nomon">Отмена</button><button class="btn pri" data-act="setmon">Готово</button></div><div class="body"><div class="wheels">${wheel('w-m', C.MONN, 'Месяц')}${wheel('w-y', [...Array(YN)].map((_, i) => Y0 + i), 'Год')}</div></div>`;
  const spin = () => { for (const [id, v] of [['#w-m', pm], ['#w-y', py]]) { const w = $(id); w.scrollTop = v * 44; w.children[v]?.classList.add('on'); w.onscroll = () => { const i = Math.max(0, Math.min(w.children.length - 1, Math.round(w.scrollTop / 44))); if (id === '#w-m') pm = i; else py = i; w.querySelector('.on')?.classList.remove('on'); w.children[i].classList.add('on'); }; } };
  let dname = '', did = null;
  const dirSheet = () => { const d = did && S.items.get(did); return `<div class="bar"><h2>${d ? 'Папка' : 'Новая папка'}</h2><button class="btn pri" data-act="dirsave">Готово</button></div><div class="body"><input id="d-name" class="line" value="${esc(dname)}" placeholder="Например, Сердце" aria-label="Название папки" enterkeyhint="done">${d ? `<button class="btn wide" data-act="dirarch">${d.hk === 'past' ? 'Вернуть папку из архива' : 'Убрать папку в архив'}</button><button class="btn bad wide" data-act="dirdel">Удалить папку</button><p class="muted">Записи из папки не удалятся, они останутся без папки.</p>` : ''}</div>`; };
  // ---------- деньги ----------
  const bills = () => live('bill');
  const rub = n => (Math.round(n * 100) / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + '\u00a0₽';
  const CC = { 'Жильё': '#EBC27E', 'Подписки': '#BFAEEC', 'Связь': '#8FBBEF', 'Здоровье': '#86D2AE', 'Транспорт': '#E8A5C4' }, EX = ['#F39A84', '#A8DCA0', '#7FC8C2', '#D9B48F'];
  const catColor = c => CC[c] || (c && c !== 'Без категории' ? EX[[...c].reduce((s, ch) => s + ch.charCodeAt(0), 0) % EX.length] : '#7C9497');
  const CATS = ['Жильё', 'Подписки', 'Связь', 'Здоровье', 'Транспорт'];
  const payOf = (x, d) => x.pays.find(p => p.k === d);
  function dueIn(x, ym) { // дата списания в месяце ym или null
    const s = x.date; if (!s || ym < s.slice(0, 7)) return null;
    let d; if (!x.repeat) d = s.slice(0, 7) === ym ? s : null;
    else { const [y, m] = s.split('-').map(Number), [Y, M] = ym.split('-').map(Number), k = (Y - y) * 12 + M - m; d = k % (x.repeat === 'm12' ? 12 : 1) ? null : C.addMonths(s, k, x.rday || +s.slice(8)); }
    if (d && x.createdAt && d < C.ymd(new Date(x.createdAt)).slice(0, 8) + '01' && !payOf(x, d)) return null; // до добавления не должен
    return d && x.stop && d > x.stop ? null : d;
  }
  const amtAt = (x, d) => { const h = x.hist.find(h => h.at > d); return h ? h.from : x.amount; };
  const monthOcc = ym => bills().map(x => { const d = dueIn(x, ym); if (!d) return null; const p = payOf(x, d); return { x, d, p, amt: p ? (p.skip ? 0 : p.a) : amtAt(x, d) }; }).filter(Boolean).sort((a, b) => a.d < b.d ? -1 : 1);
  function nextDue(x) { const t = today(); for (let i = -2; i < 14; i++) { const d = dueIn(x, C.addMonths(t.slice(0, 8) + '01', i).slice(0, 7)); if (d && !payOf(x, d)) return d; } return null; }
  function dueSoon() { // что показать в «Сегодня»
    const t = today(), out = [];
    for (const x of bills()) for (const i of [-1, 0, 1]) { const d = dueIn(x, C.addMonths(t.slice(0, 8) + '01', i).slice(0, 7)); if (d && !payOf(x, d) && C.addDays(d, -(x.lead ?? 1)) <= t) out.push({ x, d }); }
    return out.sort((a, b) => a.d < b.d ? -1 : 1);
  }
  function billRow(x, d, o = {}) {
    const t = today(), p = payOf(x, d), late = !p && d < t, per = x.repeat === 'm12' ? 'раз в год' : '';
    const sub = p ? (p.skip ? 'пропущено' : 'оплачено ' + C.dateText(p.on, t)) : late ? `<em>просрочено, ${C.dateText(d, t)}</em>` : C.dateText(d, t) + (per ? ', ' + per : '');
    return `<div class="row bill ${p ? 'done' : ''} ${o.main && !p ? 'main' : ''}" style="--k:${late ? 'var(--urgent)' : catColor(x.cat)}" data-sw="${p ? '' : 'r'}"><button class="knot" role="checkbox" aria-checked="${!!p}" aria-label="Оплачено: ${esc(x.title)}" data-act="pay" data-id="${esc(x.id)}" data-d="${d}">${svg('ok')}</button><button class="txt" data-act="bill" data-id="${esc(x.id)}" data-d="${d}"><b>${esc(x.title)}</b><small class="one">${sub}</small></button><span class="time amt">${rub(p ? (p.skip ? 0 : p.a) : amtAt(x, d))}</span></div>`;
  }
  function billLine(x) {
    const s = +((x.date || '').slice(8)) || 1, sub = x.stop ? 'не плачу с ' + C.dateText(x.stop, today()) : x.repeat === 'm1' ? `каждое ${x.rday || s} число` : x.repeat === 'm12' ? `${+x.date.slice(8)} ${C.MON[+x.date.slice(5, 7) - 1]}, раз в год` : 'один раз, ' + C.dateText(x.date, today());
    return `<button class="bl" data-act="bill" data-id="${esc(x.id)}"><div><b>${esc(x.title)}</b><small>${sub}</small></div><div class="r"><b>${rub(x.amount)}</b><small>${x.repeat === 'm1' ? 'в месяц' : x.repeat === 'm12' ? rub(x.amount / 12) + ' в месяц' : 'один раз'}</small></div></button>`;
  }
  function billForm() {
    const x = BF.x, cats = [...new Set([...CATS, ...bills().map(b => b.cat).filter(Boolean)])];
    return `<div class="bar"><button class="plain" data-act="${BF.isNew ? 'bfcancel' : 'bfdel'}">${BF.isNew ? 'Отмена' : 'Удалить'}</button><button class="btn pri" data-act="bfsave">Готово</button></div><div class="body">
    <input id="b-title" class="title" data-bf="title" value="${esc(x.title)}" placeholder="Например, Яндекс Плюс" aria-label="Название" enterkeyhint="next" autocomplete="off">
    <div class="amtin"><input id="b-amt" data-bf="amount" inputmode="decimal" value="${esc(x.amount)}" placeholder="0" aria-label="Сумма в рублях" autocomplete="off" style="width:${Math.max(1, String(x.amount).length) + .6}ch"><span>₽</span></div>
    <div class="opts">${[['m1', 'Каждый месяц'], ['m12', 'Раз в год'], ['', 'Один раз']].map(([k, l]) => `<button class="${(x.repeat || '') === k ? 'on' : ''}" data-act="bfset" data-k="repeat" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="two"><label>${x.repeat ? 'Первое списание' : 'Дата'}<input type="date" data-bf="date" value="${x.date || ''}"></label><label>Показать в «Сегодня»<select data-bf="lead">${[[0, 'В день списания'], [1, 'За день'], [3, 'За 3 дня'], [7, 'За неделю']].map(([k, l]) => `<option value="${k}" ${x.lead === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <span class="lab">Категория</span><div class="chips">${cats.map(c => `<button class="chip ${x.cat === c ? 'on' : ''}" style="--k:${catColor(c)}" data-act="bfset" data-k="cat" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <input class="line" style="margin-top:10px" data-bf="cat" value="${cats.includes(x.cat) ? '' : esc(x.cat)}" placeholder="Или своя категория" aria-label="Своя категория">
    <label class="lab" for="b-body">Заметка</label><textarea id="b-body" class="area" style="min-height:90px" data-bf="body" placeholder="Например, с какой карты списывается">${esc(x.body)}</textarea></div>`;
  }
  function billSheet() {
    const x = S.items.get(billId); if (!x) return bar('', 'Закрыть');
    const t = today(), nd = x.stop ? null : nextDue(x), yr = t.slice(0, 4), ys = x.pays.filter(p => p.k.slice(0, 4) === yr && !p.skip).reduce((s, p) => s + p.a, 0);
    const H = [...x.pays.map(p => ({ d: p.k, h: `<div class="hrow"><span>${longDate(p.k)}</span><span>${p.skip ? '<span class="muted">пропущено</span>' : rub(p.a)}</span></div>` })),
      ...x.hist.map((h, i) => { const to = x.hist[i + 1]?.from ?? x.amount; return { d: h.at + 'z', h: `<div class="hrow chg"><span>С ${longDate(h.at)} ${to > h.from ? 'подорожала' : 'подешевела'}: было ${rub(h.from)}</span></div>` }; })].sort((a, b) => a.d < b.d ? 1 : -1);
    return `<div class="bar"><button class="plain" data-act="close">Закрыть</button><button class="plain" data-act="bfedit" data-id="${esc(x.id)}">Изменить</button></div><div class="body">
    <small style="color:${catColor(x.cat)};font-size:14px">${esc(x.cat || 'Без категории')}</small><h2 class="big">${esc(x.title)}</h2>
    <div class="hero"><b>${rub(x.amount)}</b><span>${x.repeat === 'm1' ? 'в месяц' : x.repeat === 'm12' ? 'в год' : 'один раз'}</span></div>
    <div class="stat"><div><small>${x.stop ? 'Больше не плачу' : 'Следующее списание'}</small><b>${x.stop ? 'с ' + C.dateText(x.stop, t) : nd ? C.dateText(nd, t) : 'нет'}</b></div><div><small>За ${yr} год</small><b>${rub(ys)}</b></div></div>
    ${nd ? `<button class="btn wide paybtn" data-act="pay" data-id="${esc(x.id)}" data-d="${nd}">Отметить оплату${nd > t ? ', ' + C.dateText(nd, t) : ''}</button>` : ''}
    ${x.body ? `<p class="muted" style="margin-top:12px;white-space:pre-wrap">${esc(x.body)}</p>` : ''}
    ${sec('История', x.hist.length ? `цена менялась ${x.hist.length} ${C.plural(x.hist.length, 'раз', 'раза', 'раз')}` : '')}${H.map(o => o.h).join('') || '<p class="muted">Оплат пока нет.</p>'}
    <div class="acts" style="margin-top:14px">${nd && x.repeat ? `<button class="btn" data-act="skip" data-id="${esc(x.id)}" data-d="${nd}">Пропустить ${x.repeat === 'm1' ? 'месяц' : 'год'}</button>` : ''}${nd ? `<button class="btn" data-act="tocal" data-id="${esc(x.id)}">В Календарь айфона</button>` : ''}${x.repeat ? `<button class="btn ${x.stop ? '' : 'bad'}" data-act="stop" data-id="${esc(x.id)}">${x.stop ? 'Снова плачу' : 'Больше не плачу'}</button>` : ''}</div></div>`;
  }
  const folders = () => [...new Set(live('note').map(x => x.folder).filter(Boolean))].sort();
  function noteRow(x) {
    const L = x.body.split('\n').filter(s => s.trim()), T = x.title || L.shift() || (x.photos?.length ? 'Фото' : 'Без названия');
    return `<button class="nrow ${x.pinned ? 'pin' : ''}" data-act="edit" data-id="${esc(x.id)}"><b>${esc(T.slice(0, 90))}</b>${L.length ? `<p>${esc(L.join(' ').slice(0, 180))}</p>` : ''}${x.folder || x.photos?.length ? `<small>${[esc(x.folder), x.photos?.length ? x.photos.length + ' фото' : ''].filter(Boolean).join(', ')}</small>` : ''}</button>`;
  }
  function render() {
    $('#view').innerHTML = V[tab]();
    $('#tabs').innerHTML = TABS.map(([k, n]) => `<button data-act="tab" data-t="${k}" ${k === tab ? 'aria-current="page"' : ''}>${svg(k)}${n}</button>`).join('');
    badge(); hydrate();
  }
  function badge() {
    if (!S.cfg.badge || !navigator.setAppBadge) return;
    const P = plan(), n = P.over.length + P.timed.filter(x => x.type !== 'event').length + P.day.length + P.bills.length + P.health.filter(x => x.date <= today()).length;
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
  function sheet(fn, after, low) {
    sheetFn = still => {
      const el = $('#sheet'), b = el.querySelector('.body'), y = still && b ? b.scrollTop : 0;
      const L = typeof low === 'function' ? low() : low; el.className = (still ? 'still ' : '') + (L || ''); el.innerHTML = `<section class="pane" role="dialog" aria-modal="true">${fn()}</section>`; el.hidden = false;
      document.body.classList.add('lock'); el.querySelector('.body').scrollTop = y; hydrate(); after?.();
    }; sheetFn(false); fit();
  }
  function close() { sheetFn = null; $('#sheet').hidden = true; $('#sheet').innerHTML = ''; document.body.classList.remove('lock'); render(); }
  function fit() { const v = window.visualViewport, e = $('#sheet'); if (!v || e.hidden) return; e.style.height = v.height + 'px'; e.style.top = v.offsetTop + 'px'; }
  window.visualViewport?.addEventListener('resize', fit); window.visualViewport?.addEventListener('scroll', fit);
  const bar = (h, b = 'Готово', act = 'close') => `<div class="bar"><h2>${h}</h2><button class="btn pri" data-act="${act}">${b}</button></div>`;

  // ---------- редактор ----------
  function blank(type) { return { id: uid(), type, title: '', body: '', why: '', folder: type === 'note' ? folder : '', list: 'urgent', date: null, time: null, repeat: null, wake: null, lead: 7, hk: type === 'health' && tab === 'health' ? seg : 'todo', in: type === 'health' && tab === 'health' && curDir() ? dir : '', when: type === 'health' && tab === 'health' && curDir() ? today() : null, photos: [], log: [], done: null, pinned: false, createdAt: Date.now() }; }
  function edit(x, isNew) { E = { x: { ...x }, isNew, parse: isNew, touch: {}, dirty: false }; sheet(editor, null, () => E && quick() ? 'quick' : ''); if (isNew) $('#f-title')?.focus(); }
  const chip = (label, on, attrs) => `<button class="chip ${on ? 'on' : ''}" ${attrs}>${label}</button>`;
  const set = (k, v) => `data-act="set" data-k="${k}" data-v="${v ?? ''}"`;
  const quick = () => E.isNew && !E.full && ['task', 'event', 'habit'].includes(E.x.type);
  const LISTS = [['urgent', 'Срочно и важно'], ['important', 'Важно, не срочно'], ['later', 'Отложить']];
  const kinds = x => `<div class="kinds" role="group" aria-label="Что записать">${Object.keys(NAME).filter(k => k !== 'bill').map(k => `<button aria-pressed="${x.type === k}" ${set('type', k)}>${NAME[k]}</button>`).join('')}</div>`;
  function quickForm() { // одна строка и пара тихих кнопок, остальное под «Ещё»
    const x = E.x, t = today(), tm = C.addDays(t, 1), i = LISTS.findIndex(l => l[0] === x.list), day = x.date && x.date !== t && x.date !== tm;
    const b = (l, on, a) => `<button class="${on ? 'on' : ''}" ${a}>${l}</button>`;
    return `<div class="bar"><button class="plain" data-act="cancel">Отмена</button><button class="btn pri" data-act="save">Готово</button></div><div class="body ${cls(x)}"><textarea id="f-title" class="title" rows="1" data-f="title" placeholder="${{ task: 'Что сделать?', event: 'Что будет?', habit: 'Что делать каждый день?' }[x.type]}" aria-label="Название" enterkeyhint="done">${esc(x.title)}</textarea>${x.type === 'habit' ? '' : `<div class="guess" id="guess">${guess()}</div><div class="opts">${x.type === 'task' ? `<button class="prio ${x.list}" ${set('list', LISTS[(i + 1) % 3][0])} aria-label="Важность: ${LISTS[i][1]}. Нажми, чтобы сменить">${LISTS[i][1]}</button>` : ''}${x.list === 'later' && x.type === 'task' ? '' : b('Сегодня', x.date === t, set('date', x.date === t ? '' : t)) + b('Завтра', x.date === tm, set('date', x.date === tm ? '' : tm)) + (day ? b(C.dateText(x.date, t), true, set('date', '')) : '')}${b('Ещё', false, 'data-act="full"')}</div>`}${kinds(x)}</div>`;
  }
  function editor() {
    if (quick()) return quickForm();
    const x = E.x, t = today(), c = cls(x), n = x.type === 'note';
    let h = `<div class="bar">${E.isNew ? '<button class="plain" data-act="cancel">Отмена</button>' : `<button class="plain" data-act="del">Удалить</button>`}<button class="btn pri" data-act="save">Готово</button></div><div class="body ${c}">`;
    if (E.isNew && !(tab === 'health' && x.type === 'health')) h += kinds(x);
    const ph = { task: 'Что сделать?', event: 'Что будет?', note: 'Заголовок', health: x.hk === 'todo' ? 'Например, сдать кровь через 3 месяца' : x.hk === 'note' ? 'Например, овальное окно в сердце' : 'Например, вывих ноги', habit: 'Что делать каждый день?' }[x.type];
    h += `<textarea id="f-title" class="title" rows="1" data-f="title" placeholder="${ph}" aria-label="Название" enterkeyhint="done">${esc(x.title)}</textarea>`;
    if (x.type === 'health') h += `<div class="chips" style="margin:4px 0 8px">${[['todo', 'Сделать', 'health'], ['note', 'Запись', 'note'], ['past', 'Архив', 'later']].map(([k, l, c]) => `<button class="chip ${c} ${x.hk === k ? 'on' : ''}" ${set('hk', k)}>${l}</button>`).join('')}</div>`;
    if (E.isNew && !n && x.type !== 'habit' && !rec(x)) h += `<div class="guess" id="guess">${guess()}</div>`;
    if (n) {
      const F = folders();
      h += `<textarea class="area big" id="f-body" data-f="body" placeholder="Пиши здесь" aria-label="Текст заметки">${esc(x.body)}</textarea>${strip(x, true)}<div class="chips" style="margin-top:12px"><button class="chip" data-act="addph">Добавить фото</button><button class="chip" data-act="check">Добавить пункт ☐</button>${chip('Закрепить в «Сегодня»', x.pinned, set('pinned', x.pinned ? '' : 1))}</div><label class="lab" for="f-folder">Папка</label><input id="f-folder" class="line" data-f="folder" value="${esc(x.folder)}" placeholder="Без папки" list="fl"><datalist id="fl">${F.map(f => `<option value="${esc(f)}">`).join('')}</datalist>`;
    } else if (x.type !== 'habit') {
      if (x.type === 'task') h += `<span class="lab">Куда</span><div class="chips">${LISTS.map(([k, l]) => `<button class="chip ${k} ${x.list === k ? 'on' : ''}" ${set('list', k)}>${l}</button>`).join('')}</div>`;
      if (x.type === 'task' && x.list === 'later') h += `<span class="lab">Когда напомнить об этом деле</span><div class="chips">${[['Через неделю', C.addDays(t, 7)], ['Через месяц', C.addMonths(t, 1)], ['Через 3 месяца', C.addMonths(t, 3)], ['Через полгода', C.addMonths(t, 6)], ['Без срока', null]].map(([l, d]) => chip(l, x.wake === d, set('wake', d))).join('')}</div>`;
      else {
        if (x.type === 'health') h += `<label class="lab" for="f-why">${rec(x) ? 'Коротко' : 'Зачем и для кого'}</label><input id="f-why" class="line" data-f="why" value="${esc(x.why)}" placeholder="${rec(x) ? (x.hk === 'note' ? 'Наблюдаем, сейчас ничего не нужно' : 'Лето 2019, зажило') : 'Проверить железо, терапевт'}">`;
        if (rec(x)) { const D = dirsOf(x.hk); h += `<div class="two"><label>Когда это было<input type="date" data-f="when" value="${x.when || ''}"></label></div>`; if (D.length) h += `<span class="lab">Папка</span><div class="chips">${chip('Без папки', dirOf(x)?.hk !== x.hk, set('in', ''))}${D.map(d => chip(esc(d.title), x.in === d.id, set('in', esc(d.id)))).join('')}</div>`; }
        else {
        const Q = x.type === 'health' ? [['Через месяц', C.addMonths(t, 1)], ['3 месяца', C.addMonths(t, 3)], ['Полгода', C.addMonths(t, 6)], ['Год', C.addMonths(t, 12)]] : [['Сегодня', t], ['Завтра', C.addDays(t, 1)], ['Через неделю', C.addDays(t, 7)]];
        h += `<span class="lab">Когда</span><div class="chips">${Q.map(([l, d]) => chip(l, x.date === d, set('date', d))).join('')}${x.date ? chip('Убрать дату', false, set('date', '')) : ''}</div><div class="two"><label>Дата<input type="date" data-f="date" value="${x.date || ''}"></label><label>Время<input type="time" data-f="time" value="${x.time || ''}"></label></div><div class="two"><label>Повтор<select data-f="repeat"><option value="">Не повторять</option>${Object.entries(C.REP).map(([k, l]) => `<option value="${k}" ${x.repeat === k ? 'selected' : ''}>${l[0].toUpperCase() + l.slice(1)}</option>`).join('')}</select></label>${x.type === 'health' ? `<label>Показать заранее<select data-f="lead">${[[0, 'В тот же день'], [3, 'За 3 дня'], [7, 'За неделю'], [14, 'За 2 недели'], [30, 'За месяц']].map(([k, l]) => `<option value="${k}" ${x.lead === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}</div>`;
        if (x.type === 'health' && x.repeat) h += `<p class="muted" style="margin-top:8px">Следующий срок посчитается от дня, когда отметишь сделанным.</p>`;
        }
      }
      h += `<label class="lab" for="f-body">${rec(x) ? 'Подробно: что делали и когда' : x.type === 'health' ? 'Подробно: что сказал врач, как готовиться' : 'Подробности'}</label><textarea class="area" id="f-body" data-f="body" style="${x.type === 'health' ? 'min-height:220px' : ''}">${esc(x.body)}</textarea>${strip(x, true)}<button class="btn wide" data-act="addph">Добавить фото</button>`;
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
    const o = S.items.get(x.id); if (o && (o.date !== x.date || o.repeat !== x.repeat)) x.base = null; if (x.repeat && x.date && (!o || o.date !== x.date || o.repeat !== x.repeat)) x.rday = +x.date.slice(8);
    return x;
  }
  const hasText = x => (x.title + x.body + x.why).trim() || x.photos?.length;
  function draft() { try { E ? localStorage.setItem('uz.draft', JSON.stringify(E)) : localStorage.removeItem('uz.draft'); } catch { } }
  function commit() { // сохранить и закрыть
    if (!E) return null; let x = null;
    if (E.isNew ? hasText(E.x) : E.dirty) { x = finalize(E); if (!x.title && x.type !== 'note') x.title = x.body.trim().split('\n')[0].slice(0, 60) || (x.photos?.length ? 'Фото' : 'Без названия'); S.put(x); } else if (!E.isNew) x = S.items.get(E.x.id);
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
    return r.map(x => `<button class="nrow ${cls(x)}" style="border-color:var(--k)" data-act="edit" data-id="${esc(x.id)}"><b>${esc(x.title || x.body.slice(0, 60))}</b><p>${x.dir ? 'Папка' : x.type === 'bill' ? 'Расход, ' + rub(x.amount) : NAME[x.type]}${x.done ? ', сделано' : x.date ? ', ' + C.dateText(x.date, today()) : ''}</p></button>`).join('') || '<p class="muted">Ничего не нашлось.</p>';
  };
  const find = () => bar('Поиск', 'Закрыть') + `<div class="body"><input id="q" class="line" style="margin-bottom:18px" type="search" placeholder="Слово или часть слова" aria-label="Поиск" value="${esc(q)}"><div id="res">${results()}</div></div>`;

  // ---------- копии и настройки ----------
  let ready = null, snaps = [], sure = '', ghErr = '', setup = false;
  const ago = t => t ? `${C.dateText(C.ymd(new Date(t)), today())} в ${C.p2(new Date(t).getHours())}:${C.p2(new Date(t).getMinutes())}` : '';
  const trashed = () => [...S.items.values()].filter(x => x.deletedAt && !x.purged).sort((a, b) => b.deletedAt - a.deletedAt);
  const safe = () => {
    const c = S.cfg, on = c.token && c.repo, T = trashed();
    return bar('Сохранность записей') + `<div class="body">
    <div class="card"><b>Автокопия в GitHub</b>${on ? `<p class="${S.sync === 'err' ? 'bad' : c.synced ? 'good' : ''}">${S.sync === 'run' ? (S.prog || 'Сохраняю…') : S.sync === 'err' ? esc(S.syncErr) : c.synced ? 'Сохранено ' + ago(c.synced) + (S.miss ? '. Фото пока нет в копии: ' + S.miss : '') : 'Ещё не сохранялось'}</p><p>Отправляется сама после каждого изменения, пока приложение открыто. GitHub хранит и все прошлые версии.</p><div class="acts"><button class="btn" data-act="sync">Сохранить сейчас</button><button class="btn bad" data-act="ghoff">${sure === 'ghoff' ? 'Точно отключить?' : 'Отключить'}</button></div>`
      : `<p>Записи сами копируются в твоё приватное хранилище. Потеряешь телефон или удалишь приложение, всё вернётся.</p>${setup ? `<ol><li>Создай на GitHub <a href="https://github.com/new" target="_blank" rel="noopener">новое хранилище</a>: имя <b>haknote-data</b>, обязательно <b>Private</b>.</li><li>Открой <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">создание ключа</a>. Expiration: самый долгий срок. Repository access: Only select repositories, выбери haknote-data. Permissions: добавь Contents и поставь Read and write.</li><li>Нажми Generate token, скопируй ключ и вставь сюда.</li></ol><input id="g-repo" class="line" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="имя-на-github/haknote-data" aria-label="Хранилище" value="${esc(c.draftRepo || '')}"><input id="g-tok" class="line" type="password" autocomplete="off" placeholder="Ключ github_pat_…" aria-label="Ключ"><p>Ключ хранится только в этом телефоне и в копии не попадает.</p>${ghErr ? `<p class="bad">${esc(ghErr)}</p>` : ''}<button class="btn pri wide" data-act="ghon" ${S.sync === 'run' ? 'disabled' : ''}>${S.sync === 'run' ? 'Проверяю…' : 'Подключить'}</button>` : `<button class="btn pri wide" data-act="setup">Подключить автокопию</button>`}`}</div>
    <div class="card"><b>Копия в «Файлы»</b><p>${c.filed ? 'Последняя: ' + ago(c.filed) : 'Ещё не делал'}. Выбери «Сохранить в Файлы», лучше в iCloud Drive.</p><button class="btn wide ${ready ? 'pri' : ''}" data-act="file" ${ready === 0 ? 'disabled' : ''}>${ready === 0 ? 'Собираю копию с фото…' : ready ? 'Копия готова, сохранить' : 'Сохранить копию'}</button><button class="btn wide" data-act="text">Сохранить обычным текстом</button><button class="btn wide" data-act="pick">Восстановить из копии</button></div>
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

  function toMonth(m) { month = m; day = m === today().slice(0, 7) ? today() : m + '-01'; }
  function slide(sel, n) { const e = $(sel); if (e) { e.classList.remove('in-r', 'in-l'); void e.offsetWidth; e.classList.add(n > 0 ? 'in-r' : 'in-l'); } }

  // ---------- жесты ----------
  // По делу: вправо сделано, влево на завтра. По сетке календаря: месяцы. В остальных местах: вкладки.
  let drag = null, block = 0;
  const rest = d => { if (d?.row) { d.row.classList.remove('drag'); d.row.style.removeProperty('--dx'); setTimeout(() => d.hint?.remove(), 180); } };
  document.addEventListener('touchstart', e => {
    if (drag) rest(drag); drag = null; const t = e.touches[0], a = e.target;
    if (e.touches.length > 1 || sheetFn || vw || t.clientX < 22 || t.clientX > innerWidth - 22 || a.closest('.scroll,#toast,#add,input,textarea,.rescue')) return;
    const row = a.closest('.row[data-sw]:not([data-sw=""])');
    drag = { x: t.clientX, y: t.clientY, dx: 0, kind: a.closest('.cal') ? 'cal' : row ? 'row' : 'tab', row };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    const d = drag; if (!d) return; if (e.touches.length > 1) { rest(d); drag = null; return; }
    const t = e.touches[0], dx = t.clientX - d.x, dy = t.clientY - d.y;
    if (!d.h) { if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return; if (Math.abs(dx) < Math.abs(dy) * 1.4) { drag = null; return; } d.h = true; if (d.row) { d.hint = document.createElement('div'); d.hint.className = 'hint'; d.row.append(d.hint); d.row.classList.add('drag'); } }
    if (e.cancelable) e.preventDefault();
    d.dx = d.row && dx < 0 && d.row.dataset.sw === 'r' ? 0 : dx;
    if (d.row) { const go = Math.abs(d.dx) > 92; d.row.style.setProperty('--dx', d.dx + 'px'); d.hint.textContent = d.dx > 0 ? 'Сделано' : 'Завтра'; d.hint.className = 'hint ' + (d.dx > 0 ? 'ok' : 'next') + (go ? ' go' : ''); d.hint.style.width = Math.abs(d.dx) + 'px'; }
  }, { passive: false });
  document.addEventListener('touchcancel', () => { rest(drag); drag = null; });
  document.addEventListener('touchend', () => {
    const d = drag; drag = null; if (!d?.h) return; block = Date.now(); const n = d.dx < 0 ? 1 : -1;
    if (d.row) {
      if (Math.abs(d.dx) <= 92) return rest(d);
      const b = d.row.querySelector('.txt'), id = b.dataset.id; d.row.classList.remove('drag'); d.row.style.setProperty('--dx', -n * innerWidth + 'px'); d.hint.style.width = '100%';
      return setTimeout(() => { const x = S.items.get(id); if (x) n < 0 ? A.done(b, x) : A.tomorrow(b, x); }, 170);
    }
    if (Math.abs(d.dx) < 56) return;
    if (d.kind === 'cal') { toMonth(C.addMonths(month + '-01', n).slice(0, 7)); render(); return slide('.cal', n); }
    const i = TABS.findIndex(x => x[0] === tab) + n; if (TABS[i]) { A.tab({ dataset: { t: TABS[i][0] } }); slide('#view', n); }
  });
  document.addEventListener('click', e => { if (e.isTrusted && Date.now() - block < 300) { e.stopPropagation(); e.preventDefault(); } }, true);

  const keep = x => x.repeat && x.date && x.type === 'task' ? { base: x.base || x.date } : {};

  // ---------- действия ----------
  const A = {
    tab(b) { if (tab === b.dataset.t) scrollTo({ top: 0, behavior: 'smooth' }); tab = b.dataset.t; openId = null; dir = ''; render(); scrollTo(0, 0); },
    add() { if (tab === 'money') { BF = { x: { ...blank('bill'), amount: '', repeat: 'm1', date: today(), lead: 1, cat: 'Подписки', pays: [], hist: [] }, isNew: true }; sheet(billForm); return $('#b-title').focus(); } const x = blank(tab === 'note' || tab === 'health' ? tab : 'task'); if (tab === 'cal') x.date = day; edit(x, true); if (tab === 'cal') E.touch.date = 0; },
    edit(b, x) { if (x?.type === 'bill') return A.bill(b, x); if (x?.dir) { tab = 'health'; seg = x.hk; dir = x.id; return close(); } if (x) edit(x, false); }, open(b, x) { openId = openId === x.id ? null : x.id; render(); },
    done(b, x) {
      const t = today();
      if (x.type === 'bill') return A.pay(b, x);
      if (x.type === 'habit') return change(x, { log: x.log.includes(t) ? x.log.filter(d => d !== t) : [...x.log, t] });
      if (x.done) return change(x, { done: null, log: x.log.filter(d => d !== x.done) }, 'Вернул в дела');
      b.closest('.row')?.classList.add('done');
      const p = { log: [...x.log.filter(d => d !== t), t] };
      if (x.repeat && x.date) { p.date = C.nextDate(x, t); p.base = null; } else p.done = t;
      setTimeout(() => change(S.items.get(x.id), p, p.date ? 'Сделано. Дальше ' + C.dateText(p.date, t) : 'Сделано'), b.classList.contains('knot') ? 260 : 0);
    },
    take(b, x) { change(x, { list: 'important', wake: null, looked: Date.now() }, 'Теперь в делах'); },
    sleep(b, x) { change(x, { list: 'later', date: null, time: null, repeat: null, wake: C.addMonths(today(), 1), looked: Date.now() }, 'Вернётся через месяц'); },
    tomorrow(b, x) { change(x, { date: C.addDays(today(), 1), ...keep(x) }, 'Перенёс на завтра'); }, week(b, x) { change(x, { date: C.addDays(today(), 7), ...keep(x) }, 'Перенёс на неделю'); },
    trash(b, x) { change(x, { deletedAt: Date.now() }, 'В корзине'); }, undel(b) { const x = S.items.get(b.dataset.id); S.put({ ...x, deletedAt: null }); refresh(); },
    day(b) { day = b.dataset.d; if (day.slice(0, 7) !== month) month = day.slice(0, 7); render(); },
    mon() { const was = month; day = today(); month = day.slice(0, 7); render(); if (was !== month) slide('.cal', was < month ? 1 : -1); },
    pickmon() { wfor = 'cal'; pm = +month.slice(5) - 1; py = Math.max(0, Math.min(YN - 1, +month.slice(0, 4) - Y0)); sheet(monSheet, spin, 'low'); },
    whl(b) { $('#' + b.dataset.w).scrollTo({ top: b.dataset.i * 44, behavior: 'smooth' }); }, nomon() { close(); },
    setmon() { const m = `${Y0 + py}-${C.p2(pm + 1)}`; if (wfor === 'money') fmonth = m; else toMonth(m); close(); },
    folder(b) { folder = b.dataset.f; render(); },
    set(b) {
      const { k, v } = b.dataset; E.x[k] = k === 'pinned' ? !!v : k === 'in' ? v : v || null; E.touch[k] = 1;
      if (k === 'date' && !v) { E.x.time = E.x.repeat = null; E.touch.time = E.touch.repeat = 1; }
      if (k === 'list' && v === 'later' && !E.touch.wake) E.x.wake = C.addMonths(today(), 1);
      autosave(); sheetFn(true); if (quick() || k === 'type') { const a = $('#f-title'); a.focus(); a.setSelectionRange(a.value.length, a.value.length); }
    },
    full() { E.full = true; draft(); sheetFn(true); },
    noparse() { E.parse = false; draft(); $('#guess').innerHTML = ''; },
    check() {
      const a = $('#f-body'), p = a.selectionStart, s = a.value, st = s.lastIndexOf('\n', p - 1) + 1, l = s.slice(st, p);
      const ins = l.trim() ? '\n☐ ' : '☐ '; a.setRangeText(ins, p, p, 'end'); E.x.body = a.value; autosave(); a.focus();
    },
    mseg(b) { mseg = b.dataset.k; render(); }, fnow() { fmonth = today().slice(0, 7); render(); },
    pickfm() { wfor = 'money'; pm = +fmonth.slice(5) - 1; py = Math.max(0, Math.min(YN - 1, +fmonth.slice(0, 4) - Y0)); sheet(monSheet, spin, 'low'); },
    bill(b, x) { billId = x.id; sheet(billSheet); },
    pay(b, x) {
      const d = b.dataset.d || nextDue(x); if (!d) return; const p = payOf(x, d);
      if (p) return change(x, { pays: x.pays.filter(q => q.k !== d) }, 'Отметку снял');
      const a = amtAt(x, d); b.closest('.row')?.classList.add('done');
      setTimeout(() => change(S.items.get(x.id), { pays: [...x.pays, { k: d, a, on: today() }] }, 'Оплачено: ' + rub(a)), b.classList.contains('knot') ? 260 : 0);
    },
    skip(b, x) { change(x, { pays: [...x.pays, { k: b.dataset.d, a: 0, on: today(), skip: true }] }, 'Пропустил'); },
    stop(b, x) { change(x, { stop: x.stop ? null : today() }, x.stop ? 'Снова в расходах' : 'Перенёс в «Больше не плачу»'); },
    bfedit(b, x) { BF = { x: { ...x, amount: String(x.amount) }, isNew: false }; sheet(billForm); },
    bfset(b) { const { k, v } = b.dataset; BF.x[k] = k === 'repeat' ? v || null : v; sheetFn(true); },
    bfcancel() { BF = null; close(); },
    bfdel() { const x = S.items.get(BF.x.id); BF = null; billId = null; close(); change(x, { deletedAt: Date.now() }, 'В корзине'); },
    bfsave() {
      const x = { ...BF.x }, a = parseFloat(String(x.amount).replace(/\s/g, '').replace(',', '.'));
      x.title = x.title.trim(); x.cat = x.cat.trim();
      if (!x.title) return $('#b-title').focus();
      if (!(a >= 0)) { toast('Укажи сумму'); return $('#b-amt').focus(); }
      x.amount = a; if (!x.date) x.date = today(); const o = S.items.get(x.id);
      if (!o || o.date !== x.date || o.repeat !== x.repeat) x.rday = +x.date.slice(8);
      if (o && o.amount !== a && o.pays.some(p => !p.skip)) x.hist = [...o.hist, { at: today(), from: o.amount }];
      S.put(x); BF = null; close(); if (o) { billId = x.id; sheet(billSheet); } else toast('Добавил: ' + x.title);
    },
    seg(b) { seg = b.dataset.k; dir = ''; openId = null; render(); }, dir(b) { dir = b.dataset.id; openId = null; render(); scrollTo(0, 0); },
    newdir() { did = null; dname = ''; sheet(dirSheet); $('#d-name').focus(); }, diredit(b, x) { did = x.id; dname = x.title; sheet(dirSheet); },
    dirsave() { const n = dname.trim(); if (!n) return did ? close() : close(); if (did) S.put({ ...S.items.get(did), title: n }); else { const d = { ...blank('health'), title: n, hk: seg, in: '', when: null, dir: true }; S.put(d); dir = d.id; } close(); },
    dirarch() { const d = S.items.get(did), to = d.hk === 'past' ? 'note' : 'past', old = [d, ...inDir(d)].map(x => ({ ...x })); S.put(...old.map(x => ({ ...x, hk: to }))); dir = ''; close(); toast(to === 'past' ? 'Папка в архиве' : 'Папка в записях', 'Отменить', () => { S.put(...old); render(); }); },
    dirdel() { const d = S.items.get(did); dir = ''; close(); change(d, { deletedAt: Date.now() }, 'Папка удалена, записи остались'); },
    addph() { $('#photo').click(); },
    rmph(b) { const id = b.dataset.p, old = E.x.photos; E.x.photos = old.filter(p => p !== id); autosave(); sheetFn(true); toast('Фото убрал', 'Вернуть', () => { if (E) { E.x.photos = [...E.x.photos, id]; autosave(); sheetFn(true); } }); },
    view(b) { const l = E ? E.x.photos : S.items.get(b.dataset.o)?.photos || []; viewer(l, Math.max(0, l.indexOf(b.dataset.p))); },
    vclose() { URL.revokeObjectURL(vw.u); vw = null; $('#viewer').hidden = true; $('#viewer').innerHTML = ''; if (!sheetFn) document.body.classList.remove('lock'); },
    vgo(b) { viewer(vw.list, vw.i + +b.dataset.n); }, vzoom(b) { b.classList.toggle('big'); }, vshare() { give(vw.buf, 'haknote-foto.jpg', 'image/jpeg'); },
    stamp() {
      const a = $('#f-body'), d = new Date(); a.value = (a.value.trimEnd() ? a.value.trimEnd() + '\n\n' : '') + `${d.getDate()} ${C.MON[d.getMonth()]} ${d.getFullYear()}: `;
      E.x.body = a.value; autosave(); a.focus(); a.setSelectionRange(a.value.length, a.value.length); a.scrollIntoView({ block: 'center' });
    },
    append(b, x) { edit(x, false); A.stamp(); },
    arch(b, x) { openId = null; change(x, { hk: x.hk === 'past' ? 'note' : 'past' }, x.hk === 'past' ? 'Вернул в записи' : 'В архиве'); },
    save() { commit(); }, close() { E ? commit() : close(); },
    cancel() { clearTimeout(at); const e = E, was = S.items.has(e.x.id); E = null; draft(); if (was) S.put({ ...S.items.get(e.x.id), deletedAt: Date.now() }); close(); if (hasText(e.x)) toast('Не сохранил', 'Вернуть', () => { if (was) S.put({ ...S.items.get(e.x.id), deletedAt: null }); E = e; sheet(editor, null, () => E && quick() ? 'quick' : ''); draft(); }); },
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
    async file() { // с фото копия собирается не сразу, а iOS открывает «Поделиться» только сразу после нажатия: поэтому второе нажатие
      if (S.photoCount() && (!ready || ready.ch !== S.cfg.changed)) { if (ready === 0) return; ready = 0; refresh(); const at = Date.now(), ch = S.cfg.changed; try { ready = { ...await S.packAll(), at, ch }; } catch { ready = null; toast('Не получилось собрать копию. Попробуй ещё раз'); } return refresh(); }
      const r = ready, at = r ? r.at : Date.now();
      if (await give(r ? r.blob : C.pack(S.items.values()), 'haknote-' + today() + '.json', 'application/json')) { ready = null; S.setCfg({ filed: at }); refresh(); if (r?.miss) toast('В копию не попали фото: ' + r.miss + '. Их ещё нет в телефоне'); }
    },
    text() { give(C.asText(S.items.values()), 'haknote-' + today() + '.txt', 'text/plain'); },
    pick() { $('#pick').click(); }, snooze() { S.setCfg({ snooze: Date.now() + 864e5 }); render(); },
    async snap(b) { const d = b.dataset.d; if (sure !== d) { sure = d; return sheetFn(true); } sure = ''; const s = snaps.find(x => x.day === d); await S.snap(today() + ' до возврата ' + hm()); const n = S.restore(s.items); snaps = await S.snaps(); refresh(); toast(n ? 'Вернул записей: ' + n : 'Всё и так на месте'); },
    purge() { if (sure !== 'purge') { sure = 'purge'; return sheetFn(true); } sure = ''; S.put(...trashed().map(x => ({ id: x.id, purged: true }))); S.photoClean(); refresh(); },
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
    const a = e.target; if (a.dataset.bf && BF) { const f = a.dataset.bf; if (f === 'amount') a.style.width = Math.max(1, a.value.length) + .6 + 'ch'; BF.x[f] = f === 'lead' ? +a.value : f === 'date' ? a.value || null : a.value; return; } if (a.id === 'd-name') { dname = a.value; return; } if (a.id === 'q') { q = a.value; $('#res').innerHTML = results(); return; }
    const f = a.dataset.f; if (!f || !E || a.tagName === 'BUTTON') return;
    if (f === 'title' && a.value.includes('\n')) a.value = a.value.replace(/\n/g, ' ');
    E.x[f] = f === 'lead' ? +a.value : ['date', 'time', 'repeat', 'when'].includes(f) ? a.value || null : a.value;
    if (f !== 'title') E.touch[f] = 1; autosave(); if (f === 'title' && $('#guess')) $('#guess').innerHTML = guess();
  });
  document.addEventListener('change', async e => {
    if (e.target.id === 'photo') {
      const fs = [...e.target.files], me = E; e.target.value = ''; if (!fs.length || !me) return; let bad = '';
      toast(fs.length > 1 ? 'Добавляю фото…' : 'Добавляю…');
      for (const f of fs) try { const id = await S.photoAdd(f); if (E === me) { me.x.photos = [...(me.x.photos || []), id]; autosave(); sheetFn(true); } else { const x = S.items.get(me.x.id); if (x) S.put({ ...x, photos: [...(x.photos || []), id] }); } } catch (er) { bad = er?.name === 'QuotaExceededError' ? 'В телефоне не хватает места для фото' : 'Фото не открылось. Попробуй другое или сделай скриншот'; }
      if (!E) refresh(); return toast(bad || 'Фото добавлено');
    }
    if (e.target.id !== 'pick' || !e.target.files[0]) return;
    try { const L = C.readBackup(await e.target.files[0].text()), n = S.importFile(L), P = await S.photoImport(L.photos); refresh(); toast(P.bad ? 'Записи вернул, но не открылись фото: ' + P.bad : P.n ? `Восстановлено записей: ${n}, фото: ${P.n}` : n ? 'Восстановлено записей: ' + n : 'Всё из копии уже есть'); } catch (er) { toast(er instanceof SyntaxError ? 'Файл не читается. Выбери копию HakNote' : er.message); }
    e.target.value = '';
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && vw) return A.vclose();
    if (e.key === 'Escape' && sheetFn) return A.close();
    if (e.key !== 'Enter') return; const a = e.target;
    if (a.id === 'd-name') return A.dirsave();
    if (a.id === 'b-title') { e.preventDefault(); return $('#b-amt').focus(); }
    if (a.id === 'b-amt') { e.preventDefault(); return A.bfsave(); }
    if (a.id === 'f-title') { e.preventDefault(); E.x.type === 'note' ? $('#f-body').focus() : commit(); }
    else if (a.id === 'f-body' && E?.x.type === 'note' && !e.isComposing) { const p = a.selectionStart, s = a.value, st = s.lastIndexOf('\n', p - 1) + 1, l = s.slice(st, p); if (/^[☐☑] /.test(l)) { e.preventDefault(); l.trim().length > 1 ? a.setRangeText('\n☐ ', p, p, 'end') : a.setRangeText('', st, p, 'end'); E.x.body = a.value; autosave(); } }
  });
  document.addEventListener('toggle', e => { const k = e.target.dataset?.fold; if (k) unfold[k] = e.target.open; }, true);
  // Обновления из фона не должны сбивать набор текста
  S.onchange = k => { if (drag?.h || E || sheetFn && document.activeElement?.matches('input,textarea')) return; k === 'sync' && !sheetFn ? 0 : refresh(); };
  let last = today();
  function wake() {
    if (document.hidden) { if (E && E.dirty && !E.isNew && hasText(E.x)) S.put(finalize(E)); return badge(); }
    if (last !== today()) { last = today(); day = last; month = last.slice(0, 7); S.snap(); }
    if (!E) refresh(); S.syncNow();
  }
  document.addEventListener('visibilitychange', wake); window.addEventListener('online', () => S.syncNow());
  setInterval(() => { if (!document.hidden && !drag && !sheetFn && tab === 'today') render(); }, 60000);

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
