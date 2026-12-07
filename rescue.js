// Аварийный выход. Не зависит от остального кода: если приложение не запустилось, отдаёт записи.
(function () {
  var shown = false;
  function idb() {
    return new Promise(function (ok) {
      try {
        var r = indexedDB.open('uzelok'), t = setTimeout(function () { ok([]); }, 3000);
        r.onupgradeneeded = function () { r.transaction.abort(); };
        r.onerror = function () { clearTimeout(t); ok([]); };
        r.onsuccess = function () { try { var g = r.result.transaction('items').objectStore('items').getAll(); g.onsuccess = function () { clearTimeout(t); ok(g.result); }; g.onerror = function () { ok([]); }; } catch (e) { ok([]); } };
      } catch (e) { ok([]); }
    });
  }
  function pics() {
    return new Promise(function (ok) {
      try {
        var r = indexedDB.open('uzelok'); r.onupgradeneeded = function () { r.transaction.abort(); }; r.onerror = function () { ok({}); };
        r.onsuccess = function () { try { var o = {}, q = r.result.transaction('photos').objectStore('photos').openCursor(); q.onerror = function () { ok(o); }; q.onsuccess = function () { var c = q.result; if (!c) return ok(o); var u = new Uint8Array(c.value.buf), s = ''; for (var i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); o[c.key] = btoa(s); c.continue(); }; } catch (e) { ok({}); } };
      } catch (e) { ok({}); }
    });
  }
  window.rescue = function () {
    if (shown) return; shown = true;
    idb().then(function (a) {
      var b = []; try { b = JSON.parse(localStorage.getItem('uz.mirror') || '[]'); } catch (e) {}
      var m = {}; a.concat(b).forEach(function (x) { if (x && x.id && (!m[x.id] || x.updatedAt > m[x.id].updatedAt)) m[x.id] = x; });
      var txt = JSON.stringify({ app: 'haknote', version: 1, items: Object.keys(m).map(function (k) { return m[k]; }) }, null, 1);
      var d = document.createElement('div'); d.className = 'rescue';
      d.innerHTML = '<h1>Приложение не запустилось</h1><p></p><button>Сохранить копию</button><button>Скопировать всё</button><button>Попробовать снова</button><textarea readonly></textarea>';
      d.querySelector('p').textContent = 'Нашёл записей в телефоне: ' + Object.keys(m).length + '. Сохрани копию в «Файлы», прежде чем что-то менять.';
      d.querySelector('textarea').value = txt;
      var B = d.querySelectorAll('button');
      var full = txt; B[0].disabled = true; B[0].textContent = 'Собираю копию с фото…';
      pics().then(function (p) { full = JSON.stringify({ app: 'haknote', version: 1, items: Object.keys(m).map(function (k) { return m[k]; }), photos: p }); }).catch(function () {}).then(function () { B[0].disabled = false; B[0].textContent = 'Сохранить копию'; });
      B[0].onclick = function () {
        var f = new File([full], 'haknote-rescue.json', { type: 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f] }).catch(function () {});
        else { var l = document.createElement('a'); l.href = URL.createObjectURL(f); l.download = f.name; l.click(); }
      };
      B[1].onclick = function () { navigator.clipboard.writeText(txt).then(function () { B[1].textContent = 'Скопировано'; }); };
      B[2].onclick = function () { location.reload(); };
      document.body.appendChild(d);
    });
  };
  setTimeout(function () { if (!window.UZ_OK) window.rescue(); }, 9000);
  window.addEventListener('error', function () { setTimeout(function () { if (!window.UZ_OK) window.rescue(); }, 500); });
})();
