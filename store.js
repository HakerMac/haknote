// Хранение: база IndexedDB + зеркало в localStorage + ежедневные снимки + копия в GitHub.
(function () {
  const C = window.C, S = { items: new Map(), err: '', sync: 'idle', syncErr: '', onchange() {} };
  let db = null, rev = 0, timer = 0, running = false, again = false;
  const cfgKey = 'uz.cfg';
  S.cfg = {}; try { S.cfg = JSON.parse(localStorage.getItem(cfgKey) || '{}'); } catch { }
  S.setCfg = o => { Object.assign(S.cfg, o); try { localStorage.setItem(cfgKey, JSON.stringify(S.cfg)); } catch { } };
  const rq = r => new Promise((a, b) => { r.onsuccess = () => a(r.result); r.onerror = () => b(r.error); });
  const open = () => new Promise((ok, no) => {
    const r = indexedDB.open('uzelok', 1), t = setTimeout(() => no(new Error('timeout')), 4000);
    r.onupgradeneeded = () => { r.result.createObjectStore('items', { keyPath: 'id' }); r.result.createObjectStore('snaps', { keyPath: 'day' }); };
    r.onsuccess = () => { clearTimeout(t); ok(r.result); }; r.onerror = () => { clearTimeout(t); no(r.error); };
  });
  async function write(list) {
    let a = false, b = false;
    try { localStorage.setItem('uz.mirror', JSON.stringify([...S.items.values()])); a = true; } catch { }
    for (let i = 0; i < 2 && !b; i++) try {
      if (!db) db = await open();
      const t = db.transaction('items', 'readwrite'), s = t.objectStore('items');
      list.forEach(x => s.put(x));
      await new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); }); b = true;
    } catch { db = null; } // iOS иногда рвёт соединение после сна: открываем заново
    const e = a || b ? '' : 'Телефон не даёт сохранить запись. Сделай копию в файл прямо сейчас.';
    if (e !== S.err) { S.err = e; S.onchange(); }
  }
  S.load = async () => {
    let a = [], b = [];
    try { db = await open(); a = await rq(db.transaction('items').objectStore('items').getAll()); } catch { db = null; }
    try { b = JSON.parse(localStorage.getItem('uz.mirror') || '[]'); } catch { }
    S.items = C.merge(a, b);
    if (S.items.size) await write([...S.items.values()]);
    navigator.storage?.persist?.().catch(() => { });
    S.snap();
  };
  S.all = () => [...S.items.values()].filter(x => !x.purged && !x.deletedAt);
  S.put = (...list) => {
    list = list.map(x => { const o = S.items.get(x.id); return { ...x, updatedAt: Math.max(Date.now(), (o ? o.updatedAt : 0) + 1) }; });
    list.forEach(x => S.items.set(x.id, x));
    rev++; S.setCfg({ changed: Date.now() });
    const w = write(list); S.later(); return w;
  };
  S.absorb = list => { // добавить записи из копии, ничего не удаляя
    const before = S.items, m = C.merge([...before.values()], list);
    const ch = [...m.values()].filter(x => before.get(x.id)?.updatedAt !== x.updatedAt);
    S.items = m; if (ch.length) write(ch);
    return ch.length;
  };
  // Вернуть записи такими, какими они были в копии. Новые записи остаются.
  S.restore = list => {
    const strip = x => { const { updatedAt, ...r } = x; return JSON.stringify(Object.entries(r).sort()); };
    const ch = list.map(C.normalize).filter(x => x && !x.purged && !x.deletedAt).filter(x => { const o = S.items.get(x.id); return !o || strip(o) !== strip(x); });
    if (ch.length) S.put(...ch); return ch.length;
  };
  // Файл: недостающее и удалённое вернуть, из двух версий оставить свежую.
  S.importFile = list => {
    const back = list.map(C.normalize).filter(x => { const o = x && S.items.get(x.id); return o && !x.purged && !x.deletedAt && (o.purged || o.deletedAt); });
    const n = S.absorb(list); if (back.length) S.put(...back);
    S.setCfg({ changed: Date.now() }); S.later(); return n + back.length;
  };
  S.snap = async label => {
    const day = label || C.ymd(new Date()); if (!db || !S.all().length) return;
    try {
      const s = db.transaction('snaps', 'readwrite').objectStore('snaps');
      if (await rq(s.getKey(day))) return; // снимок на начало дня
      s.put({ day, items: [...S.items.values()] });
      const k = await rq(s.getAllKeys()); k.slice(0, -21).forEach(x => s.delete(x));
    } catch { }
  };
  S.snaps = async () => { try { return (await rq(db.transaction('snaps').objectStore('snaps').getAll())).reverse(); } catch { return []; } };

  // ---- GitHub: сначала забрать и слить, потом отправить ----
  const b64 = s => { const u = new TextEncoder().encode(s); let r = ''; for (let i = 0; i < u.length; i += 8192) r += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(r); };
  const api = async (path, opt = {}) => {
    const { headers, ...o } = opt, c = new AbortController(), t = setTimeout(() => c.abort(), 25000);
    try { return await fetch('https://api.github.com/repos/' + S.cfg.repo + path, { cache: 'no-store', signal: c.signal, ...o, headers: { Authorization: 'Bearer ' + S.cfg.token, Accept: 'application/vnd.github+json', ...headers } }); }
    finally { clearTimeout(t); }
  };
  const why = s => s === 401 ? 'Ключ GitHub больше не действует. Создай новый и подключи заново.' : s === 403 || s === 404 ? 'Нет доступа к хранилищу. Проверь имя и права ключа: Contents, Read and write.' : 'GitHub ответил ошибкой ' + s + '. Попробую позже.';
  async function once() {
    const repo = await api(''); if (!repo.ok) throw new Error(why(repo.status));
    if (!(await repo.json()).private) throw new Error('Это хранилище открыто для всех. Для записей нужно приватное (Private).');
    for (let i = 0; i < 4; i++) {
      const g = await api('/contents/haknote.json'); let sha, remote = [];
      if (g.ok) {
        sha = (await g.json()).sha;
        const raw = await api('/git/blobs/' + sha, { headers: { Accept: 'application/vnd.github.raw+json' } });
        if (!raw.ok) throw new Error(why(raw.status));
        try { remote = C.readBackup(await raw.text()); } catch { throw new Error('Файл haknote.json в GitHub повреждён. Я его не трогаю: верни прошлую версию через History.'); }
      } else if (g.status !== 404) throw new Error(why(g.status));
      S.absorb(remote);
      const at = rev, all = [...S.items.values()];
      const same = C.pack(all) === C.pack(C.merge(remote).values());
      if (!same) {
        const r = await api('/contents/haknote.json', { method: 'PUT', body: JSON.stringify({ message: 'Копия ' + C.ymd(new Date()), content: b64(C.pack(all)), sha }) });
        if (r.status === 409 || r.status === 422) continue;
        if (!r.ok) throw new Error(why(r.status));
      }
      S.setCfg({ synced: Date.now() }); if (rev !== at) again = true; return;
    }
    throw new Error('Не получилось отправить копию. Попробую позже.');
  }
  S.syncNow = async () => {
    if (!S.cfg.token || !S.cfg.repo) return;
    if (running) { again = true; return; }
    if (!navigator.onLine) { S.sync = 'offline'; S.onchange(); return; }
    running = true; S.sync = 'run'; S.syncErr = ''; S.onchange('sync');
    try { await once(); S.sync = 'ok'; }
    catch (e) { S.sync = 'err'; S.syncErr = e.name === 'AbortError' || e instanceof TypeError ? 'Нет связи с GitHub. Отправлю, когда появится.' : e.message; }
    running = false; S.onchange(); if (again) { again = false; S.later(); }
  };
  S.later = () => { clearTimeout(timer); timer = setTimeout(S.syncNow, 4000); };
  // Нужна ли копия: есть изменения, которые никуда не сохранены
  S.stale = () => {
    if (S.all().length < 3) return false;
    const c = S.cfg, last = Math.max(c.synced || 0, c.filed || 0);
    return (c.changed || 0) > last && Date.now() - last > (c.token ? 3 : 7) * 864e5 && Date.now() > (c.snooze || 0);
  };
  window.S = S;
})();
