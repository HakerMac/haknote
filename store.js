// Хранение: база IndexedDB + зеркало в localStorage + ежедневные снимки + копия в GitHub.
(function () {
  const C = window.C, S = { items: new Map(), err: '', sync: 'idle', syncErr: '', onchange() {} };
  let db = null, rev = 0, timer = 0, running = false, again = false;
  const cfgKey = 'uz.cfg';
  S.cfg = {}; try { S.cfg = JSON.parse(localStorage.getItem(cfgKey) || '{}'); } catch { }
  S.setCfg = o => { Object.assign(S.cfg, o); try { localStorage.setItem(cfgKey, JSON.stringify(S.cfg)); } catch { } };
  const rq = r => new Promise((a, b) => { r.onsuccess = () => a(r.result); r.onerror = () => b(r.error); });
  const open = () => new Promise((ok, no) => {
    const r = indexedDB.open('uzelok', 2), t = setTimeout(() => no(new Error('timeout')), 4000);
    r.onupgradeneeded = () => { for (const [n, k] of [['items', 'id'], ['snaps', 'day'], ['photos', 'id']]) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: k }); };
    r.onsuccess = () => { clearTimeout(t); r.result.onversionchange = () => { r.result.close(); db = null; }; ok(r.result); }; r.onerror = () => { clearTimeout(t); no(r.error); };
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

  // ---- фото: лежат отдельно от записей, в записи только их номера ----
  const ph = async (mode, fn) => {
    for (let i = 0; ; i++) try {
      if (!db) db = await open();
      const t = db.transaction('photos', mode), q = fn(t.objectStore('photos'));
      const end = new Promise((ok, no) => { t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error || new Error('abort')); });
      const v = q ? await Promise.all([rq(q), end]) : [await end]; return v[0];
    } catch (e) { if (i || e?.name === 'QuotaExceededError') throw e; db = null; }
  };
  const shrink = (img, max, q) => new Promise((ok, no) => {
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob(b => { c.width = c.height = 0; b ? b.arrayBuffer().then(ok, no) : no(new Error('canvas')); }, 'image/jpeg', q);
  });
  const load = blob => new Promise((ok, no) => { const u = URL.createObjectURL(blob), i = new Image(); i.onload = () => { ok(i); setTimeout(() => URL.revokeObjectURL(u), 1e4); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error('image')); }; i.src = u; });
  S.photoAdd = async file => {
    const img = await load(file), buf = await shrink(img, 2200, .84), th = await shrink(img, 360, .8);
    const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, '');
    await ph('readwrite', s => s.put({ id, buf, th, up: '' })); return id;
  };
  S.photoPut = async (id, buf, up) => {
    const img = await load(new Blob([buf], { type: 'image/jpeg' })), th = await shrink(img, 360, .8);
    await ph('readwrite', s => s.put({ id, buf, th, up }));
  };
  S.photo = id => ph('readonly', s => s.get(id)).catch(() => null);
  const photoKeys = () => ph('readonly', s => s.getAllKeys());
  const refs = () => new Set([...S.items.values()].filter(x => !x.purged).flatMap(x => x.photos || []));
  S.photoCount = () => refs().size;
  S.photoClean = async () => { try { const r = refs(), k = (await photoKeys()).filter(x => !r.has(x)); if (k.length) await ph('readwrite', s => { k.forEach(x => s.delete(x)); }); } catch { } };
  const toB64 = buf => { const u = new Uint8Array(buf), p = []; for (let i = 0; i < u.length; i += 8190) p.push(btoa(String.fromCharCode(...u.subarray(i, i + 8190)))); return p.join(''); };
  const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
  // Полная копия вместе с фото. Собирается кусками, чтобы хватило памяти телефона.
  S.packAll = async () => {
    const base = C.pack(S.items.values()), out = [base.slice(0, base.lastIndexOf('}')).trimEnd(), ',\n "photos": {']; let n = 0, miss = 0;
    for (const id of refs()) { const p = await S.photo(id); if (!p) { miss++; continue; } out.push((n++ ? ',' : '') + '\n"' + id + '":"' + toB64(p.buf) + '"'); }
    out.push('\n}}'); return { blob: new Blob(out, { type: 'application/json' }), miss };
  };
  S.photoImport = async o => {
    let n = 0, bad = 0; const have = new Set(await photoKeys().catch(() => []));
    for (const [id, s] of Object.entries(o || {})) if (C.okPh(id) && !have.has(id)) try { await S.photoPut(id, fromB64(s), ''); n++; } catch { bad++; }
    return { n, bad };
  };
  // Сначала отправляем новые фото, потом докачиваем те, которых нет в телефоне
  async function photoSync(at) {
    const R = refs(), have = new Set(await photoKeys()), list = [...R].filter(x => have.has(x)), need = [];
    for (const id of list) { const p = await S.photo(id); if (p && p.up !== S.cfg.repo) need.push(id); }
    const lack = [...R].filter(x => !have.has(x)); let i = 0; const all = need.length + lack.length;
    const tick = () => { S.prog = `Фото ${++i} из ${all}`; S.onchange('sync'); };
    for (const id of need) {
      if (rev !== at) return false; tick();
      const p = await S.photo(id); let r;
      for (let k = 0; k < 3; k++) { r = await api('/contents/photos/' + id + '.jpg', { method: 'PUT', ms: 9e4, body: JSON.stringify({ message: 'Фото', content: toB64(p.buf) }) }); if (r.status !== 409) break; }
      if (r.status === 422) { const c = await api('/contents/photos/' + id + '.jpg', { method: 'HEAD' }); if (!c.ok) throw new Error('GitHub не принял фото. Попробую позже.'); } // уже лежит там
      else if (!r.ok) throw new Error(why(r.status));
      await ph('readwrite', s => s.put({ ...p, up: S.cfg.repo }));
    }
    let miss = 0;
    for (const id of lack) {
      if (rev !== at) return false; tick();
      const r = await api('/contents/photos/' + id + '.jpg', { ms: 9e4, headers: { Accept: 'application/vnd.github.raw+json' } });
      if (r.status === 404) { miss++; continue; } if (!r.ok) throw new Error(why(r.status));
      const b = await r.arrayBuffer(); try { await S.photoPut(id, b, S.cfg.repo); } catch (e) { if (e?.name === 'QuotaExceededError') throw new Error('В телефоне не хватает места для фото из копии.'); miss++; }
    }
    S.miss = miss; return true;
  }

  // ---- GitHub: сначала забрать и слить, потом отправить ----
  const b64 = s => { const u = new TextEncoder().encode(s); let r = ''; for (let i = 0; i < u.length; i += 8192) r += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(r); };
  const api = async (path, opt = {}) => {
    const { headers, ms = 25000, ...o } = opt, c = new AbortController(), t = setTimeout(() => c.abort(), ms);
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
      else for (const id of await photoKeys().catch(() => [])) { const p = await S.photo(id); if (p?.up) await ph('readwrite', s => s.put({ ...p, up: '' })); } // хранилище новое: фото отправить заново
      S.absorb(remote);
      const at = rev, all = [...S.items.values()];
      const same = C.pack(all) === C.pack(C.merge(remote).values());
      if (!same) {
        const r = await api('/contents/haknote.json', { method: 'PUT', body: JSON.stringify({ message: 'Копия ' + C.ymd(new Date()), content: b64(C.pack(all)), sha }) });
        if (r.status === 409 || r.status === 422) continue;
        if (!r.ok) throw new Error(why(r.status));
      }
      S.setCfg({ synced: Date.now() }); // текст уже в безопасности, дальше фото
      if (rev !== at || !await photoSync(at) || rev !== at) again = true; return;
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
    running = false; S.prog = ''; S.onchange(); if (again) { again = false; S.later(); }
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
