(function () {
  var params = new URLSearchParams(location.search);
  var ids = (params.get('modules') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  var results = document.getElementById('results');
  var frame = document.getElementById('sandbox');

  function asset(p) { return '/api/asset?path=' + p + '&v=3'; }

  function renderResults(rows) {
    results.innerHTML = rows.map(function (r) {
      return '<div class="card"><div class="title">' + (r.ok ? 'شغال' : 'وقع') + ' — ' + r.id + '</div>' +
        '<div class="muted">' + (r.detail || '') + '</div></div>';
    }).join('');
  }

  function buildShell() {
    var mods = ids.map(function (id) { return { id: id, title: id, icon: '•' }; });
    var config = 'window.HELL_CONFIG = ' + JSON.stringify({ appName: 'اختبار', accent: '#43A047', modules: mods, settings: {} }) + ';';
    var scripts = ids.map(function (id) { return '<script src="' + asset('modules/' + id + '.js') + '"></script>'; }).join('');
    return '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<link rel="stylesheet" href="' + asset('style.css') + '">' +
      '<script>' + config + '</script>' +
      '<script src="' + asset('hell.js') + '"></script></head><body>' +
      '<div id="app"><header id="topbar"><div id="brand"><span id="brandDot"></span><span id="appTitle"></span></div>' +
      '<button id="aboutBtn" class="icon-btn">؟</button></header><main id="screen"></main><nav id="tabbar"></nav></div>' +
      scripts + '<script>Hell.start();</script></body></html>';
  }

  function run() {
    if (!ids.length) {
      results.innerHTML = '<div class="card">مرر الموديولات في العنوان: /selftest.html?modules=login,broken-demo</div>';
      return;
    }
    frame.srcdoc = buildShell();
    frame.onload = function () {
      setTimeout(function () {
        var doc = frame.contentDocument;
        var rows = [];
        var tabs = doc.querySelectorAll('#tabbar .tab');
        ids.forEach(function (id, i) {
          if (tabs[i]) tabs[i].click();
          var screen = doc.getElementById('screen');
          var text = screen ? screen.textContent : '';
          var failed = text.indexOf('الميزة دي مش شغالة دلوقتي') !== -1;
          rows.push({
            id: id,
            ok: !failed,
            detail: failed ? 'ظهرت شاشة الخطأ جوه الموديول، والتطبيق باقي شغال: ' + text.replace(/\s+/g, ' ').slice(0, 90) : 'رسم شاشته عادي: ' + text.replace(/\s+/g, ' ').slice(0, 90)
          });
        });
        var tabsAfter = doc.querySelectorAll('#tabbar .tab').length;
        rows.push({ id: 'شريط التبويبات', ok: tabsAfter === ids.length, detail: 'عدد التبويبات: ' + tabsAfter + ' من ' + ids.length });
        renderResults(rows);
        window.__selftest = rows;
      }, 900);
    };
  }

  run();
})();
