// Чистая логика: даты, разбор фраз, слияние, экспорт. Не трогает экран и хранилище.
(function (G) {
  const p2 = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  const toD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (s, n) => { const d = toD(s); d.setDate(d.getDate() + n); return ymd(d); };
  const addMonths = (s, n, day) => {
    const [y, m, d] = s.split('-').map(Number);
    const last = new Date(y, m - 1 + n + 1, 0, 12);
    return ymd(new Date(last.getFullYear(), last.getMonth(), Math.min(day || d, last.getDate()), 12));
  };
  const diff = (a, b) => Math.round((toD(a) - toD(b)) / 864e5);
  const plural = (n, a, b, c) => { const x = Math.abs(n) % 100, y = x % 10; return x > 10 && x < 20 ? c : y === 1 ? a : y > 1 && y < 5 ? b : c; };
  const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const MONS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const MONN = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const DOW = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
  const DOWS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const REP = { d1: 'каждый день', wd: 'по будням', d7: 'каждую неделю', d14: 'раз в 2 недели', m1: 'каждый месяц', m3: 'раз в 3 месяца', m6: 'раз в полгода', m12: 'каждый год' };
  const TYPES = ['task', 'event', 'note', 'health', 'habit', 'bill', 'proj'];

  function dateText(s, today) {
    const n = diff(s, today);
    if (n === 0) return 'сегодня'; if (n === 1) return 'завтра'; if (n === -1) return 'вчера';
    const d = toD(s);
    return (Math.abs(n) < 7 ? DOWS[d.getDay()] + ', ' : '') + d.getDate() + ' ' + MONS[d.getMonth()] + (s.slice(0, 4) !== today.slice(0, 4) && Math.abs(n) > 150 ? ' ' + d.getFullYear() : '');
  }
  function span(s, today) {
    const n = diff(s, today), a = Math.abs(n);
    if (a < 2) return dateText(s, today);
    const m = Math.round(a / 30.4);
    const t = a < 14 ? a + ' ' + plural(a, 'день', 'дня', 'дней')
      : a < 45 ? Math.round(a / 7) + ' ' + plural(Math.round(a / 7), 'неделю', 'недели', 'недель')
      : m + ' ' + plural(m, 'месяц', 'месяца', 'месяцев');
    return n > 0 ? 'через ' + t : t + ' назад';
  }

  function step(date, rep, day) {
    if (rep === 'wd') { do date = addDays(date, 1); while ([0, 6].includes(toD(date).getDay())); return date; }
    const n = +rep.slice(1);
    return rep[0] === 'd' ? addDays(date, n) : addMonths(date, n, day);
  }
  // Следующая дата после выполнения. Здоровье считается от дня, когда сделал.
  function nextDate(it, today) {
    if (it.type === 'health') return step(today, it.repeat);
    let d = it.base || it.date;
    do d = step(d, it.repeat, it.rday); while (d <= today);
    return d;
  }
  function occursOn(it, day) {
    if (!it.date || day < it.date) return false;
    if (day === it.date) return true;
    if (!it.repeat || it.type === 'health') return false;
    const r = it.repeat, from = it.base || it.date;
    if (r === 'wd') return ![0, 6].includes(toD(day).getDay());
    const n = +r.slice(1);
    if (r[0] === 'd') return diff(day, from) % n === 0;
    const [y, m] = from.split('-').map(Number), [Y, M] = day.split('-').map(Number);
    const k = (Y - y) * 12 + M - m;
    return k % n === 0 && addMonths(from, k, it.rday) === day;
  }

  // «завтра в 15:00 стоматолог» -> {title, date, time, repeat, urgent}
  function parseQuick(src, now) {
    const today = ymd(now), r = { date: null, time: null, repeat: null, urgent: false };
    let s = ' ' + src.replace(/\s+/g, ' ').trim() + ' ';
    const E = '(?=[\\s,.!;]|$)';
    const take = (re, fn) => {
      const m = s.match(new RegExp('\\s' + re + E, 'i'));
      if (!m) return false;
      if (fn(m) === false) return false;
      s = s.slice(0, m.index) + ' \u0001 ' + s.slice(m.index + m[0].length); return true;
    };
    const NUM = { 'два': 2, 'две': 2, 'три': 3, 'четыре': 4, 'пять': 5, 'шесть': 6 };
    const num = x => x ? (NUM[x.toLowerCase()] || +x) : 1;
    const N = '(?:(\\d{1,3}|два|две|три|четыре|пять|шесть)\\s)?';
    const WD = [['воскресень[еяю]'], ['понедельник'], ['вторник'], ['сред[ау]'], ['четверг'], ['пятниц[ау]'], ['суббот[ау]']];
    const toDow = w => { const n = (w - now.getDay() + 7) % 7; return addDays(today, n || 7); };

    take('каждый день|\\sежедневно', () => { r.repeat = 'd1'; r.date = today; }) ||
    take('(?:по будням|каждый будний день)', () => { r.repeat = 'wd'; r.date = [0, 6].includes(now.getDay()) ? step(today, 'wd') : today; }) ||
    take('(?:каждую неделю|еженедельно)', () => { r.repeat = 'd7'; }) ||
    take('(?:каждый месяц|ежемесячно)', () => { r.repeat = 'm1'; }) ||
    take('(?:каждые|раз в) (?:3|три) месяца', () => { r.repeat = 'm3'; }) ||
    take('(?:каждые|раз в) (?:полгода|6 месяцев|шесть месяцев)', () => { r.repeat = 'm6'; }) ||
    take('(?:каждый год|раз в год|ежегодно)', () => { r.repeat = 'm12'; }) ||
    WD.some((w, i) => take('кажд(?:ый|ую|ое) ' + w[0], () => { r.repeat = 'd7'; r.date = now.getDay() === i ? today : toDow(i); }));

    let shift = null; // «через 2 часа»
    r.date ||
    take('послезавтра', () => { r.date = addDays(today, 2); }) ||
    take('завтра', () => { r.date = addDays(today, 1); }) ||
    take('сегодня', () => { r.date = today; }) ||
    take('через полгода', () => { r.date = addMonths(today, 6); }) ||
    take('через полчаса', () => { shift = 30; }) ||
    take('через ' + N + '(минут[уы]?|час(?:а|ов)?|день|дня|дней|недел[юиь]|месяц(?:а|ев)?|год(?:а)?|лет)', m => {
      const n = num(m[1]), u = m[2].toLowerCase();
      if (u[0] === 'м' && u[1] === 'и') shift = n; else if (u[0] === 'ч') shift = n * 60;
      else if (u[0] === 'д') r.date = addDays(today, n);
      else if (u[0] === 'н') r.date = addDays(today, n * 7);
      else if (u[0] === 'м') r.date = addMonths(today, n);
      else r.date = addMonths(today, n * 12);
    }) ||
    take('(\\d{1,2}) (' + MON.join('|') + ')(?: (\\d{4}))?(?: года)?', m => setDM(+m[1], MON.indexOf(m[2].toLowerCase()) + 1, m[3])) ||
    take('(\\d{1,2})\\.(\\d{2})(?:\\.(\\d{4}|\\d{2}))?', m => setDM(+m[1], +m[2], m[3])) ||
    WD.some((w, i) => take('во? ' + w[0], () => { r.date = toDow(i); }));
    function setDM(d, mo, y) {
      let Y = y ? (+y < 100 ? 2000 + +y : +y) : now.getFullYear();
      const ok = () => { const t = new Date(Y, mo - 1, d, 12); return t.getMonth() === mo - 1 && t.getDate() === d; };
      if (mo < 1 || mo > 12 || d < 1) return false;
      if (!y && (!ok() || Y + '-' + p2(mo) + '-' + p2(d) < today)) Y++;
      if (!ok()) return false;
      r.date = Y + '-' + p2(mo) + '-' + p2(d);
    }
    const setT = (h, mi, part) => {
      h = +h; mi = +(mi || 0); if (h > 23 || mi > 59) return false;
      part = (part || '').toLowerCase();
      if (/^(вечера|дня)$/.test(part) && h < 12) h += 12;
      if (part === 'ночи' && h === 12) h = 0;
      r.time = p2(h) + ':' + p2(mi);
    };
    if (shift !== null) {
      const t = new Date(now.getTime() + shift * 6e4); r.date = ymd(t); r.time = p2(t.getHours()) + ':' + p2(t.getMinutes());
    } else {
      take('(?:в |к )?(\\d{1,2}):(\\d{2})(?: (утра|дня|вечера|ночи))?', m => setT(m[1], m[2], m[3])) ||
      take('(?:в|к) (\\d{1,2})(?: час(?:а|ов)?)? (утра|дня|вечера|ночи)', m => setT(m[1], 0, m[2])) ||
      take('(?:в|к) (\\d{1,2}) час(?:а|ов)', m => setT(+m[1] < 7 ? +m[1] + 12 : m[1])) ||
      // просто «в 15» берём, только если это конец фразы или рядом с датой: иначе «в 3 магазина» станет временем
      (() => {
        const m = s.match(/(\u0001\s+|\s)(?:в|к) (\d{1,2})(?=\s*(,|$|\u0001)|\s)/i);
        if (!m || !(m[3] !== undefined || m[1].includes('\u0001'))) return;
        if (setT(+m[2] > 0 && +m[2] < 7 ? +m[2] + 12 : m[2]) === false) return;
        s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
      })();
    }
    take('срочно', () => { r.urgent = true; });
    if (r.repeat && !r.date) r.date = today;
    if (r.time && !r.date) r.date = r.time > p2(now.getHours()) + ':' + p2(now.getMinutes()) ? today : addDays(today, 1);
    let t = s.replace(/\u0001/g, ' ').replace(/\s+/g, ' ').replace(/\s+([,.!;])/g, '$1').replace(/^[\s,.;:]+|[\s,;:]+$/g, '').trim();
    r.found = !!(r.date || r.time || r.repeat || r.urgent);
    r.title = t ? t[0].toUpperCase() + t.slice(1) : src.trim();
    return r;
  }

  const okDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(toD(s)) === s ? s : null;
  const okPh = s => typeof s === 'string' && /^[a-z0-9]{6,40}$/.test(s);
  function normalize(x) {
    if (!x || typeof x.id !== 'string' || !x.id || !Number.isFinite(x.updatedAt)) return null;
    if (x.purged) return { id: x.id, purged: true, updatedAt: x.updatedAt };
    if (!TYPES.includes(x.type)) return null;
    const o = { ...x };
    for (const k of ['title', 'body', 'why', 'folder']) o[k] = x[k] == null ? '' : String(x[k]);
    o.date = okDate(x.date); o.wake = okDate(x.wake); o.base = okDate(x.base);
    o.time = /^([01]\d|2[0-3]):[0-5]\d$/.test(x.time || '') ? x.time : null;
    o.repeat = REP[x.repeat] ? x.repeat : null;
    o.log = Array.isArray(x.log) ? x.log.filter(okDate) : [];
    o.list = ['urgent', 'important', 'later'].includes(x.list) ? x.list : 'important';
    o.hk = ['note', 'past'].includes(x.hk) ? x.hk : 'todo';
    o.photos = Array.isArray(x.photos) ? [...new Set(x.photos.filter(okPh))] : [];
    o.when = okDate(x.when); o.in = typeof x.in === 'string' ? x.in : ''; o.dir = !!x.dir;
    o.lead = Number.isFinite(x.lead) ? x.lead : 7;
    o.pin = !!x.pin; o.ord = Number.isFinite(x.ord) ? x.ord : null; o.proj = typeof x.proj === 'string' ? x.proj : '';
    if (o.type === 'proj') {
      const s = v => v == null ? '' : String(v), n = v => v !== '' && v != null && Number.isFinite(+v) ? +v : null, key = v => typeof v === 'string' && v ? v : Math.random().toString(36).slice(2, 10);
      o.st = ['active', 'pause', 'idea', 'arch'].includes(x.st) ? x.st : 'active'; o.c = /^#[0-9A-Fa-f]{6}$/.test(x.c || '') ? x.c : '#BFAEEC';
      o.links = Array.isArray(x.links) ? x.links.filter(l => l && typeof l === 'object').map(l => ({ k: key(l.k), name: s(l.name), url: /^https?:\/\//i.test(s(l.url)) ? s(l.url) : '', count: n(l.count), at: okDate(l.at) })) : [];
      o.money = Array.isArray(x.money) ? x.money.filter(m => m && n(m.a) !== null).map(m => ({ k: key(m.k), a: +m.a, t: s(m.t), d: okDate(m.d) || '2000-01-01' })) : [];
      o.thoughts = Array.isArray(x.thoughts) ? x.thoughts.filter(t => t && s(t.text).trim()).map(t => ({ k: key(t.k), text: s(t.text), d: okDate(t.d) || '2000-01-01' })) : [];
    }
    if (o.type === 'bill') {
      const num = v => Number.isFinite(+v) && +v >= 0 && v !== '' && v !== null;
      o.amount = num(x.amount) ? +x.amount : 0; o.cat = String(x.cat || ''); o.stop = okDate(x.stop);
      o.pays = Array.isArray(x.pays) ? x.pays.filter(p => p && okDate(p.k) && num(p.a)).map(p => ({ k: p.k, a: +p.a, on: okDate(p.on) || p.k, skip: !!p.skip })) : [];
      o.hist = Array.isArray(x.hist) ? x.hist.filter(h => h && okDate(h.at) && num(h.from)).map(h => ({ at: h.at, from: +h.from })).sort((a, b) => a.at < b.at ? -1 : 1) : [];
      if (o.repeat && o.repeat !== 'm1' && o.repeat !== 'm12') o.repeat = 'm1';
      o.rday = Number.isInteger(x.rday) ? x.rday : null; o.lead = Number.isFinite(x.lead) ? x.lead : 1;
    }
    return o;
  }
  // Слияние никогда не выбрасывает записи: для каждой побеждает более свежая версия.
  function merge(...lists) {
    const m = new Map();
    for (const l of lists) for (const raw of l || []) {
      const x = normalize(raw); if (!x) continue;
      const o = m.get(x.id);
      if (!o || x.updatedAt > o.updatedAt) m.set(x.id, x);
    }
    return m;
  }
  function readBackup(text) {
    const j = JSON.parse(text);
    if (!['haknote', 'uzelok'].includes(j.app) || !Array.isArray(j.items)) throw new Error('Это не копия HakNote');
    if (j.items.some(x => !normalize(x))) throw new Error('В копии есть повреждённые записи');
    return Object.assign(j.items, { photos: j.photos && typeof j.photos === 'object' ? j.photos : {} });
  }
  const pack = items => JSON.stringify({ app: 'haknote', version: 1, items: [...items].sort((a, b) => a.id < b.id ? -1 : 1) }, null, 1);

  function asText(items) {
    const all = [...items].filter(x => !x.purged && !x.deletedAt), L = all.filter(x => !x.dir), dirs = new Map(all.filter(x => x.dir).map(x => [x.id, x.title])), out = ['HakNote: все записи', ''];
    const sec = (name, f) => {
      const a = L.filter(f); if (!a.length) return;
      out.push('=== ' + name + ' ===', '');
      for (const x of a.sort((a, b) => (a.date || '9') < (b.date || '9') ? -1 : 1)) {
        out.push((x.done ? '[сделано] ' : '') + (x.title || 'Без названия'));
        const w = [x.date, x.time, x.repeat && REP[x.repeat]].filter(Boolean).join(', ');
        if (w) out.push('Когда: ' + w);
        if (x.wake) out.push('Вернуться: ' + x.wake);
        if (x.type === 'proj') {
          out.push('Состояние: ' + { active: 'в работе', pause: 'на паузе', idea: 'идея', arch: 'в архиве' }[x.st]);
          x.links.forEach(l => out.push('Ссылка: ' + [l.name, l.url, l.count != null ? l.count : ''].filter(v => v !== '').join(', ')));
          x.money.forEach(m => out.push('Деньги: ' + m.d + ', ' + (m.a > 0 ? '+' : '') + m.a + ' ₽' + (m.t ? ', ' + m.t : '')));
          x.thoughts.forEach(t => out.push('Мысль от ' + t.d + ': ' + t.text));
        }
        if (x.type === 'bill') out.push('Сумма: ' + x.amount + ' ₽' + (x.cat ? ', ' + x.cat : '') + (x.stop ? ', больше не плачу с ' + x.stop : '') + (x.pays.length ? '. Оплаты: ' + x.pays.map(p => p.k + (p.skip ? ' пропуск' : ' ' + p.a)).join('; ') : ''));
        if (x.why) out.push((x.hk === 'note' || x.hk === 'past' ? 'Коротко: ' : 'Зачем и для кого: ') + x.why);
        if (x.folder) out.push('Папка: ' + x.folder);
        if (dirs.has(x.in)) out.push('Папка: ' + dirs.get(x.in));
        if (x.when) out.push('Когда было: ' + x.when);
        if (x.body) out.push(x.body);
        if (x.photos?.length) out.push('Фото: ' + x.photos.length);
        if (x.type === 'health' && x.log.length) out.push('Уже делал: ' + x.log.join(', '));
        out.push('');
      }
    };
    sec('Срочно и важно', x => x.type === 'task' && x.list === 'urgent');
    sec('Важно, не срочно', x => x.type === 'task' && x.list === 'important');
    sec('Отложено', x => x.type === 'task' && x.list === 'later');
    sec('События', x => x.type === 'event'); sec('Здоровье: дела', x => x.type === 'health' && (x.hk || 'todo') === 'todo'); sec('Здоровье: записи', x => x.type === 'health' && x.hk === 'note'); sec('Здоровье: архив', x => x.type === 'health' && x.hk === 'past');
    sec('Постоянные расходы', x => x.type === 'bill'); sec('Проекты', x => x.type === 'proj'); sec('Заметки', x => x.type === 'note'); sec('Привычки', x => x.type === 'habit');
    return out.join('\n');
  }

  function ics(it) {
    const e = s => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
    const [h, mi] = (it.time || '10:00').split(':').map(Number), st = toD(it.date); st.setHours(h, mi, 0);
    const f = d => ymd(d).replace(/-/g, '') + 'T' + p2(d.getHours()) + p2(d.getMinutes()) + '00';
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HakNote//RU', 'BEGIN:VEVENT', 'UID:' + it.id + '-' + it.date + '@uzelok',
      'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''), 'DTSTART:' + f(st), 'DTEND:' + f(new Date(+st + 18e5)),
      'SUMMARY:' + e(it.title), 'DESCRIPTION:' + e([it.why, it.body].filter(Boolean).join('\n'))];
    if (it.repeat && it.type !== 'health') {
      const r = it.repeat, n = +r.slice(1), D = it.rday || +it.date.slice(8);
      L.push('RRULE:' + (r === 'wd' ? 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' : r[0] === 'd' ? 'FREQ=DAILY;INTERVAL=' + n
        : 'FREQ=MONTHLY;INTERVAL=' + n + (D > 28 ? ';BYMONTHDAY=' + Array.from({ length: D - 27 }, (_, i) => 28 + i).join(',') + ';BYSETPOS=-1' : '')));
    }
    const alarm = t => L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + e(it.title), 'TRIGGER:' + t, 'END:VALARM');
    alarm('PT0M'); if (it.time) alarm('-PT30M');
    L.push('END:VEVENT', 'END:VCALENDAR');
    const enc = new TextEncoder(); // строки не длиннее 75 байт
    return L.map(l => { let o = '', n = 0; for (const c of l) { const b = enc.encode(c).length; if (n + b > 74) { o += '\r\n '; n = 1; } o += c; n += b; } return o; }).join('\r\n') + '\r\n';
  }
  G.C = { okPh, ymd, toD, addDays, addMonths, diff, plural, MON, MONS, MONN, DOW, DOWS, REP, dateText, span, step, nextDate, occursOn, parseQuick, normalize, merge, readBackup, pack, asText, ics, p2 };
  if (typeof module !== 'undefined') module.exports = G.C;
})(typeof window !== 'undefined' ? window : globalThis);
