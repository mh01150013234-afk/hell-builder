(function () {
  var LS = 'hellbuilder_v1';
  var state = {
    catalog: [],
    meta: {},
    selected: [],
    order: [],
    appName: '',
    accent: '#7C4DFF',
    logo: null,
    build: null,
    channel: 'none',
    connSecrets: {},
    tab: 'catalog'
  };
  var pollTimer = null;
  var importSelection = [];
  var importData = null;

  function $(id) { return document.getElementById(id); }

  function load() {
    try {
      var raw = localStorage.getItem(LS);
      if (!raw) return;
      var saved = JSON.parse(raw);
      ['selected', 'order', 'appName', 'accent', 'logo', 'build', 'channel', 'connSecrets'].forEach(function (k) {
        if (saved[k] !== undefined && saved[k] !== null) state[k] = saved[k];
      });
    } catch (e) {}
  }

  function persist() {
    try {
      localStorage.setItem(LS, JSON.stringify({
        selected: state.selected,
        order: state.order,
        appName: state.appName,
        accent: state.accent,
        logo: state.logo,
        build: state.build,
        channel: state.channel,
        connSecrets: { chatId: (state.connSecrets || {}).chatId || '', botUsername: (state.connSecrets || {}).botUsername || '', host: (state.connSecrets || {}).host || '', port: (state.connSecrets || {}).port || '', user: (state.connSecrets || {}).user || '', os: (state.connSecrets || {}).os || '', authType: (state.connSecrets || {}).authType || 'password' }
      }));
    } catch (e) {}
  }

  function api(path, opts) {
    return fetch(path, opts).then(function (r) {
      return r.text().then(function (t) {
        var data = null;
        try { data = t ? JSON.parse(t) : null; } catch (e) { data = { error: t }; }
        if (!r.ok) {
          var err = new Error((data && data.error) || ('HTTP ' + r.status));
          err.payload = data;
          throw err;
        }
        return data;
      });
    });
  }

  function orderedSelected() {
    var byId = {};
    state.catalog.forEach(function (m) { byId[m.id] = m; });
    var out = [];
    state.order.forEach(function (id) {
      if (state.selected.indexOf(id) !== -1 && byId[id]) out.push(byId[id]);
    });
    state.selected.forEach(function (id) {
      if (state.order.indexOf(id) === -1 && byId[id]) out.push(byId[id]);
    });
    return out;
  }

  function toggle(id) {
    var i = state.selected.indexOf(id);
    var justSelected = i === -1;
    if (justSelected) {
      state.selected.push(id);
      if (state.order.indexOf(id) === -1) state.order.push(id);
    } else {
      state.selected.splice(i, 1);
    }
    persist();
    renderCatalog();
    renderOrder();
    renderSummary();
    setBadge();
    if (justSelected) {
      var mod = null;
      state.catalog.forEach(function (m) { if (m.id === id) mod = m; });
      if (needsConnection(mod) && state.channel === 'none') promptConnection(mod);
    }
  }

  function setBadge() {
    $('stepBadge').textContent = state.selected.length + ' موديول مختار';
  }

  function renderCatalog() {
    var grid = $('catalogGrid');
    grid.innerHTML = '';
    if (!state.catalog.length) {
      grid.innerHTML = '<div class="card">مفيش موديولات. جرّب تحدّث الصفحة.</div>';
      return;
    }
    state.catalog.forEach(function (m) {
      var on = state.selected.indexOf(m.id) !== -1;
      var card = document.createElement('div');
      card.className = 'mod' + (on ? ' on' : '');
      var needs = [];
      if (m.needsInternet) needs.push('إنترنت');
      (m.permissions || []).forEach(function (p) { needs.push(p.replace('android.permission.', '')); });
      if (m.connection) needs.push('اتصال: ' + (m.connection === 'telegram' ? 'تليجرام' : m.connection === 'vps' ? 'VPS' : m.connection));
      if (m.native === false) needs.push('مضافة يدويًا');
      card.innerHTML =
        '<div class="ico">' + (m.icon || '🧩') + '</div>' +
        '<div class="body">' +
          '<div class="title">' + m.title + '</div>' +
          '<div class="desc">' + (m.desc || '') + '</div>' +
          '<div class="meta">' +
            '<span class="chip">' + (m.category || 'عام') + '</span>' +
            needs.map(function (n) { return '<span class="chip' + (on ? ' on' : '') + '">' + n + '</span>'; }).join('') +
          '</div>' +
        '</div>' +
        '<div class="check">✓</div>';
      card.onclick = function () { toggle(m.id); };
      grid.appendChild(card);
    });
  }

  function renderOrder() {
    var list = $('orderList');
    list.innerHTML = '';
    var items = orderedSelected();
    if (!items.length) {
      list.innerHTML = '<li><span class="name muted">اختار موديولات الأول</span></li>';
      return;
    }
    items.forEach(function (m, idx) {
      var li = document.createElement('li');
      li.innerHTML = '<span>' + (m.icon || '') + '</span><span class="name">' + m.title + '</span>';
      var up = document.createElement('button');
      up.textContent = '▲';
      up.disabled = idx === 0;
      up.onclick = function () { move(m.id, -1); };
      var down = document.createElement('button');
      down.textContent = '▼';
      down.disabled = idx === items.length - 1;
      down.onclick = function () { move(m.id, 1); };
      li.appendChild(up);
      li.appendChild(down);
      list.appendChild(li);
    });
  }

  function move(id, dir) {
    var order = orderedSelected().map(function (m) { return m.id; });
    var i = order.indexOf(id);
    var j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return;
    var tmp = order[i];
    order[i] = order[j];
    order[j] = tmp;
    state.order = order;
    persist();
    renderOrder();
    renderSummary();
  }

  function renderSummary() {
    var items = orderedSelected();
    var box = $('buildSummary');
    box.innerHTML =
      '<div class="title">' + (state.appName || 'من غير اسم') + '</div>' +
      '<div class="muted">' + items.length + ' موديول: ' + items.map(function (m) { return m.title; }).join('، ') + '</div>' +
      '<div class="muted">اللون: <span style="color:' + state.accent + '">' + state.accent + '</span></div>' +
      (function () {
        var needing = items.filter(function (m) { return m.connection || m.needsInternet; });
        if (!needing.length) return '<div class="muted">الاتصال: مفيش موديول محتاج اتصال.</div>';
        var ch = state.channel === 'telegram' ? 'بوت تليجرام' : state.channel === 'vps' ? 'سيرفر VPS' : 'مش متظبط';
        return '<div class="muted" style="margin-top:6px">الاتصال: <strong>' + ch + '</strong><br>' +
          needing.map(function (m) {
            return '• ' + m.title + ' — ' + (state.channel === 'none' ? 'هيسأل جوه التطبيق' : ch);
          }).join('<br>') + '</div>';
      })();
  }

  function setTab(tab) {
    state.tab = tab;
    ['catalog', 'customize', 'conn', 'build', 'add', 'import'].forEach(function (t) {
      $('tab-' + t).classList.toggle('hidden', t !== tab);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#tabbar .tab'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
    if (tab === 'conn') { renderConn(); }
    if (tab === 'build') { renderSummary(); renderBuild(); }
    if (tab === 'customize') { renderOrder(); renderCustomize(); }
    if (tab === 'import') { renderProposals(); }
    window.scrollTo(0, 0);
  }

  function renderCustomize() {
    $('appName').value = state.appName || '';
    $('accentInput').value = state.accent;
    $('accentText').value = state.accent;
    var prev = $('logoPreview');
    if (state.logo) { prev.src = state.logo; prev.style.borderStyle = 'solid'; }
    else { prev.removeAttribute('src'); prev.style.borderStyle = 'dashed'; }
    Array.prototype.forEach.call(document.querySelectorAll('.sw'), function (s) {
      s.classList.toggle('on', s.getAttribute('data-color') === state.accent);
    });
  }

  function buildSwatches() {
    var colors = ['#7C4DFF', '#E91E63', '#00BFA5', '#FF9100', '#2979FF', '#43A047', '#F50057', '#111111'];
    var wrap = $('swatches');
    wrap.innerHTML = '';
    colors.forEach(function (c) {
      var b = document.createElement('button');
      b.className = 'sw' + (c === state.accent ? ' on' : '');
      b.style.background = c;
      b.setAttribute('data-color', c);
      b.onclick = function () {
        state.accent = c;
        persist();
        renderCustomize();
        renderSummary();
      };
      wrap.appendChild(b);
    });
  }

  function shrinkImage(file, cb) {
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var size = 256;
        var canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        var ctx = canvas.getContext('2d');
        var scale = Math.max(size / img.width, size / img.height);
        var w = img.width * scale;
        var h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        cb(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }



  function needsConnection(m) { return !!(m && (m.connection || m.needsInternet)); }

  function promptConnection(m) {
    var box = $('connPrompt');
    if (!box) return;
    $('connPromptModule').textContent = (m.icon || '') + ' ' + m.title + (m.connection ? ' — محتاج: ' + (m.connection === 'telegram' ? 'بوت تليجرام' : m.connection === 'vps' ? 'سيرفر VPS' : m.connection) : '');
    box.classList.remove('hidden');
    $('connPickTelegram').onclick = function () { chooseChannel('telegram'); };
    $('connPickVps').onclick = function () { chooseChannel('vps'); };
    $('connPickLater').onclick = function () { box.classList.add('hidden'); };
  }

  function chooseChannel(channel) {
    state.channel = channel;
    persist();
    $('connPrompt').classList.add('hidden');
    setTab('conn');
    renderConn();
    showToast('كمّل بيانات ' + (channel === 'telegram' ? 'البوت' : 'السيرفر'));
  }

  function showToast(msg) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2600);
  }

  function connNeeding() {
    return orderedSelected().filter(function (m) { return m.needsInternet || m.connection; });
  }

  function renderConn() {
    var box = $('connChannels');
    box.innerHTML = '';
    var options = [
      { id: 'none', label: 'من غير اتصال' },
      { id: 'telegram', label: 'بوت تليجرام' },
      { id: 'vps', label: 'سيرفر VPS' }
    ];
    options.forEach(function (o) {
      var b = document.createElement('button');
      b.className = 'btn small' + (state.channel === o.id ? '' : ' ghost');
      b.textContent = o.label;
      b.onclick = function () { state.channel = o.id; persist(); renderConn(); };
      box.appendChild(b);
    });
    // Telegram is configured inside the app now: no token to enter here.
    $('connTelegram').classList.toggle('hidden', true);
    var tgNote = $('connTelegramNote');
    if (tgNote) tgNote.classList.toggle('hidden', state.channel !== 'telegram');
    $('connVps').classList.toggle('hidden', state.channel !== 'vps');
    var needs = connNeeding();
    var note = $('connNote');
    if (state.channel === 'none') {
      note.textContent = needs.length
        ? 'في ' + needs.length + ' موديول مختار بيحتاج اتصال وهيفضل يطلب بياناته جوه التطبيق بنفسه.'
        : 'مفيش موديول مختار محتاج اتصال.';
    } else {
      note.textContent = needs.length
        ? needs.length + ' موديول هيستخدم ' + (state.channel === 'telegram' ? 'بوت تليجرام' : 'السيرفر') + ': ' + needs.map(function (m) { return m.title; }).join('، ')
        : 'الموديولات المختارة مش محتاجة اتصال، بس القناة هتتحفظ للتطبيق.';
    }
    var needBox = $('connNeeds');
    needBox.innerHTML = needs.length
      ? needs.map(function (m) {
          return '<div style="margin:4px 0">' + (m.icon || '') + ' ' + m.title + ' — ' +
            (state.channel === 'none' ? 'مش متظبط (هيسأل جوه التطبيق)' : (state.channel === 'telegram' ? 'بوت تليجرام' : 'VPS')) + '</div>';
        }).join('')
      : '<div>مفيش</div>';

    var sec = state.connSecrets || {};
    $('tgChat').value = sec.chatId || '';
    $('tgName').value = sec.botUsername || '';
    $('vpsHost').value = sec.host || '';
    $('vpsPort').value = sec.port || '22';
    $('vpsUser').value = sec.user || 'root';
    if (sec.os) $('vpsOs').value = sec.os;
    $('vpsAuth').value = sec.authType || 'password';
    $('vpsPassWrap').classList.toggle('hidden', $('vpsAuth').value !== 'password');
    $('vpsKeyWrap').classList.toggle('hidden', $('vpsAuth').value !== 'key');
  }

  // Check the token with Telegram and read his chat id from the bot's own
  // updates, so he never has to find a numeric id and a dead token is caught
  // here instead of inside the built app.
  function verifyBot(btn) {
    var token = ($('tgToken').value || '').trim();
    if (!token) { alert('اكتب توكن البوت الأول'); return; }
    btn.disabled = true;
    btn.textContent = 'بيتحقق...';
    api('/api/telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token, chatId: ($('tgChat').value || '').trim() })
    }).then(function (data) {
      btn.disabled = false;
      btn.textContent = 'تحقق من البوت';
      if (!data.ok) {
        alert(data.error || 'التوكن مش مظبوط');
        return;
      }
      $('tgChat').value = data.chatId;
      $('tgName').value = data.bot.username || '';
      state.connSecrets = Object.assign({}, state.connSecrets || {}, {
        chatId: data.chatId, botUsername: data.bot.username || ''
      });
      persist();
      alert('البوت تمام: @' + data.bot.username + '\nهيتبعت عليه الرسايل على الشات ' + data.chatId);
    }).catch(function (e) {
      btn.disabled = false;
      btn.textContent = 'تحقق من البوت';
      alert('مش قادر أتحقق: ' + e.message);
    });
  }

  window.verifyBot = verifyBot;

  function collectConnection() {
    if (state.channel === 'none') return null;
    if (state.channel === 'telegram') {
      var token = ($('tgToken').value || '').trim();
      if (!token) { alert('اكتب توكن البوت'); return undefined; }
      return { channel: 'telegram', data: { token: token, chatId: ($('tgChat').value || '').trim(), botUsername: ($('tgName').value || '').trim() } };
    }
    var host = ($('vpsHost').value || '').trim();
    if (!host) { alert('اكتب عنوان السيرفر'); return undefined; }
    var authType = $('vpsAuth').value;
    return {
      channel: 'vps',
      data: {
        host: host,
        port: ($('vpsPort').value || '22').trim(),
        user: ($('vpsUser').value || 'root').trim(),
        os: $('vpsOs').value,
        authType: authType,
        password: authType === 'password' ? ($('vpsPass').value || '') : '',
        sshKey: authType === 'key' ? ($('vpsKey').value || '') : ''
      }
    };
  }


  function selfTestModules(ids) {
    return new Promise(function (resolve) {
      var frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;left:-9999px;width:380px;height:640px';
      document.body.appendChild(frame);
      var asset = function (p) { return '/api/asset?path=' + p + '&v=3'; };
      var mods = ids.map(function (id) { return { id: id, title: id, icon: '.' }; });
      var config = 'window.HELL_CONFIG = ' + JSON.stringify({ appName: 'اختبار', accent: '#43A047', modules: mods, settings: {} }) + ';';
      var scripts = ids.map(function (id) { return '<script src="' + asset('modules/' + id + '.js') + '"></script>'; }).join('');
      frame.srcdoc = '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
        '<link rel="stylesheet" href="' + asset('style.css') + '">' +
        '<script>' + config + '</script><script src="' + asset('hell.js') + '"></script></head><body>' +
        '<div id="app"><header id="topbar"><div id="brand"><span id="brandDot"></span><span id="appTitle"></span></div>' +
        '<button id="aboutBtn" class="icon-btn">?</button></header><main id="screen"></main><nav id="tabbar"></nav></div>' +
        scripts + '<script>Hell.start();</script></body></html>';
      frame.onload = function () {
        setTimeout(function () {
          var out = [];
          try {
            var doc = frame.contentDocument;
            var tabs = doc.querySelectorAll('#tabbar .tab');
            ids.forEach(function (id, i) {
              if (tabs[i]) tabs[i].click();
              var screen = doc.getElementById('screen');
              var text = screen ? screen.textContent : '';
              out.push({ id: id, ok: text.indexOf('الميزة دي مش شغالة دلوقتي') === -1 });
            });
          } catch (e) {
            ids.forEach(function (id) { out.push({ id: id, ok: false }); });
          }
          if (frame.parentNode) frame.parentNode.removeChild(frame);
          resolve(out);
        }, 900);
      };
    });
  }

  function renderBuild() {
    var res = $('buildResult');
    var prog = $('buildProgress');
    res.classList.add('hidden');
    prog.classList.add('hidden');
    res.innerHTML = '';
    prog.innerHTML = '';
    if (!state.build) return;
    res.classList.remove('hidden');
    res.innerHTML = '<div class="card"><div class="title">آخر بناء</div><div class="muted">' + (state.build.appName || '') + '</div>' +
      (state.build.pairingCode ? '<div class="muted" style="margin-top:8px">كود الربط: <strong style="font-size:18px;letter-spacing:2px">' + state.build.pairingCode + '</strong><br>اكتبه في شاشة "ربط التطبيق" جوه التطبيق بعد ما تنزله. الكود مش متخزن في الريبو.</div>' : '') +
      '</div>';
    var link = document.createElement('a');
    if (state.build.apkUrl) {
      link.className = 'linkbox';
      link.href = state.build.apkUrl;
      link.textContent = 'نزّل الـ APK';
      res.appendChild(link);
    }
    if (state.build.nextSteps && state.build.nextSteps.length) {
      var stepsCard = document.createElement('div');
      stepsCard.className = 'card';
      var h = document.createElement('h2');
      h.className = 'h2';
      h.textContent = 'بعد التثبيت، بالترتيب';
      stepsCard.appendChild(h);
      state.build.nextSteps.forEach(function (text, i) {
        var p = document.createElement('p');
        p.className = 'muted';
        p.textContent = (i + 1) + '. ' + text;
        stepsCard.appendChild(p);
      });
      res.appendChild(stepsCard);
    }
    if (state.build.repo) {
      var keyLink = document.createElement('a');
      keyLink.className = 'btn ghost';
      keyLink.style.display = 'block';
      keyLink.style.textAlign = 'center';
      keyLink.style.textDecoration = 'none';
      keyLink.href = '/api/keys-backup?app=' + encodeURIComponent(state.build.repo.split('/')[1] || '');
      keyLink.textContent = 'نزّل نسخة مفتاح التوقيع (محمية بكلمة سر)';
      res.appendChild(keyLink);
    }
    var repo = document.createElement('a');
    repo.className = 'btn ghost';
    repo.style.display = 'block';
    repo.style.textAlign = 'center';
    repo.style.textDecoration = 'none';
    repo.href = state.build.repoUrl || '#';
    repo.target = '_blank';
    repo.textContent = 'الكود على جيت هاب';
    res.appendChild(repo);
    if (state.build.repo && state.build.state !== 'success') startPolling(state.build.repo);
  }

  function renderProgress(build) {
    var prog = $('buildProgress');
    prog.classList.remove('hidden');
    var steps = [
      { key: 'repo', label: 'عمل ريبو جديد على جيت هاب' },
      { key: 'config', label: 'رفع إعدادات التطبيق' },
      { key: 'run', label: 'بناء APK على GitHub Actions' }
    ];
    var pct = build.progress || 10;
    prog.innerHTML =
      '<div class="muted">جاري البناء...</div>' +
      (build.pairingCode ? '<div class="muted">كود الربط: <strong style="font-size:18px;letter-spacing:2px">' + build.pairingCode + '</strong> — اكتبه في شاشة "ربط التطبيق" جوه التطبيق بعد ما تنزله.</div>' : '') +
      '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
      '<ul class="steps">' + steps.map(function (s) {
        var cls = '';
        if (build.state === 'success' || build.state === 'failed') cls = 'done';
        else if (build.step === s.key) cls = 'now';
        return '<li class="' + cls + '">' + (cls === 'done' ? '✓' : '•') + ' ' + s.label + '</li>';
      }).join('') + '</ul>' +
      (build.state === 'failed' ? '<p class="err">البناء فشل. ' + (build.message || '') + '</p>' : '') +
      (build.logUrl ? '<a class="muted" href="' + build.logUrl + '" target="_blank">شوف اللوج على جيت هاب</a>' : '');
  }

  function startBuild() {
    if (!state.selected.length) { alert('اختار موديول واحد على الأقل'); setTab('catalog'); return; }
    if (!state.appName.trim()) { alert('اكتب اسم التطبيق'); setTab('customize'); return; }
    var btn = $('buildBtn');
    btn.disabled = true;
    btn.textContent = 'جاري التحضير...';
    var needing = orderedSelected().filter(function (m) { return m.connection || m.needsInternet; });
    if (needing.length && state.channel === 'none') {
      var names = needing.map(function (m) { return m.title; }).join('، ');
      var go = confirm('الموديولات دي محتاجة اتصال: ' + names + '\nمفيش قناة متظبطة، فهتسأل المستخدم جوه التطبيق.\nتحب تظبط الاتصال الأول؟');
      if (go) { setTab('conn'); renderConn(); return; }
    }
    var connection = collectConnection();
    if (connection === undefined) { btn.disabled = false; btn.textContent = 'ابني APK'; return; }
    var payload = {
      connection: connection,
      appName: state.appName.trim(),
      accent: state.accent,
      logo: state.logo,
      modules: orderedSelected().map(function (m) { return { id: m.id, title: m.title, icon: m.icon }; })
    };
    api('/api/build', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (data) {
      state.build = {
        repo: data.repo,
        repoUrl: data.repoUrl,
        appName: payload.appName,
        pairingCode: data.pairingCode || null,
        channel: data.channel || null,
        state: 'running',
        step: 'run',
        progress: 25
      };
      persist();
      renderProgress(state.build);
      startPolling(data.repo);
    }).catch(function (e) {
      state.build = { state: 'failed', message: e.message };
      renderProgress(state.build);
    }).then(function () {
      btn.disabled = false;
      btn.textContent = 'ابني APK';
    });
  }

  function startPolling(repo) {
    if (pollTimer) clearInterval(pollTimer);
    var tick = function () {
      api('/api/status?repo=' + encodeURIComponent(repo)).then(function (data) {
        if (!state.build) return;
        state.build.state = data.state;
        state.build.step = 'run';
        state.build.logUrl = data.logUrl;
        state.build.message = data.message;
        if (data.state === 'success') {
          state.build.apkUrl = data.apkUrl;
          state.build.progress = 100;
          clearInterval(pollTimer);
          pollTimer = null;
          persist();
          $('buildProgress').classList.add('hidden');
          renderBuild();
          return;
        }
        if (data.state === 'failed') {
          clearInterval(pollTimer);
          pollTimer = null;
          persist();
        }
        state.build.progress = data.state === 'queued' ? 35 : Math.min(92, (state.build.progress || 40) + 3);
        renderProgress(state.build);
      }).catch(function () {});
    };
    tick();
    pollTimer = setInterval(tick, 8000);
  }

  function openPreview() {
    if (!state.meta.owner) return;
    var asset = function (path) { return '/api/asset?path=' + path + '&v=2'; };
    var mods = orderedSelected().map(function (m) {
      return { id: m.id, title: m.title, icon: m.icon, native: m.native !== false };
    });
    var configJs = 'window.HELL_CONFIG = ' + JSON.stringify({
      appName: state.appName || 'تطبيقي',
      accent: state.accent,
      modules: mods.map(function (m) { return { id: m.id, title: m.title, icon: m.icon }; }),
      settings: {}
    }) + ';';
    var scripts = mods.map(function (m) {
      if (m.native) return '<script src="' + asset('modules/' + m.id + '.js') + '"></script>';
      var title = JSON.stringify(m.title || m.id);
      return '<script>Hell.registerModule({id:' + JSON.stringify(m.id) + ',render:function(root){' +
        'var c=Hell.el("div","card");c.appendChild(Hell.el("h2","h2",' + title + '));' +
        'c.appendChild(Hell.el("p","muted","موديول مضاف يدويًا — شاشته الحقيقية بتتولد وقت البناء."));' +
        'root.appendChild(c);}});</script>';
    }).join('');
    var html = '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
      '<link rel="stylesheet" href="' + asset('style.css') + '">' +
      '<script>' + configJs + '</script>' +
      '<script src="' + asset('hell.js') + '"></script></head><body>' +
      '<div id="app"><header id="topbar"><div id="brand"><span id="brandDot"></span>' +
      '<span id="appTitle"></span></div><button id="aboutBtn" class="icon-btn">؟</button></header>' +
      '<main id="screen"></main><nav id="tabbar"></nav></div>' +
      scripts + '<script>Hell.start();</script></body></html>';
    $('previewFrame').srcdoc = html;
    $('previewOverlay').classList.remove('hidden');
  }

  function addModule() {
    var name = $('mName').value.trim();
    var link = $('mLink').value.trim();
    var desc = $('mDesc').value.trim();
    var cat = $('mCat').value;
    if (!name) { $('addMsg').textContent = 'اكتب اسم الموديول'; return; }
    $('addBtn').disabled = true;
    api('/api/modules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name, link: link, desc: desc, category: cat })
    }).then(function (data) {
      $('addMsg').textContent = 'اتضاف: ' + data.module.title;
      $('mName').value = '';
      $('mLink').value = '';
      $('mDesc').value = '';
      return loadCatalog();
    }).catch(function (e) {
      $('addMsg').textContent = 'مش قادر أضيف: ' + e.message;
    }).then(function () {
      $('addBtn').disabled = false;
    });
  }

  function showBanner(text) {
    var bar = document.getElementById('offlineBanner');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'offlineBanner';
      bar.style.cssText = 'position:fixed;top:0;left:0;right:0;background:#3a2a00;color:#ffd479;padding:8px 12px;font-size:12px;z-index:60;text-align:center';
      document.body.appendChild(bar);
    }
    bar.textContent = text;
    bar.style.display = text ? 'block' : 'none';
  }

  function loadCatalog() {
    return api('/api/catalog').then(function (data) {
      state.catalog = data.modules || [];
      state.meta = data.meta || {};
      try {
        localStorage.setItem('hellbuilder_catalog_cache', JSON.stringify({ modules: state.catalog, meta: state.meta, at: Date.now() }));
      } catch (e) {}
      showBanner('');
      state.selected = state.selected.filter(function (id) {
        return state.catalog.some(function (m) { return m.id === id; });
      });
      renderCatalog();
      renderOrder();
      renderSummary();
      setBadge();
    }).catch(function (e) {
      var cached = null;
      try { cached = JSON.parse(localStorage.getItem('hellbuilder_catalog_cache') || 'null'); } catch (err) { cached = null; }
      if (cached && cached.modules && cached.modules.length) {
        state.catalog = cached.modules;
        state.meta = cached.meta || {};
        state.selected = state.selected.filter(function (id) {
          return state.catalog.some(function (m) { return m.id === id; });
        });
        renderCatalog();
        renderOrder();
        renderSummary();
        setBadge();
        var when = new Date(cached.at || Date.now());
        showBanner('جيت هاب مش متاح دلوقتي — بتشوف آخر نسخة محفوظة من الكتالوج (' + when.toLocaleString('ar-EG') + '). البناء هيستنى لحد ما يرجع.');
      } else {
        showBanner('مفيش اتصال بجيت هاب ومفيش نسخة محفوظة من الكتالوج.');
        $('catalogGrid').innerHTML = '<div class="card err">مش قادر أجيب الكتالوج: ' + e.message + '</div>';
      }
    });
  }


  function renderImportResult(data) {
    importData = data;
    importSelection = [];
    var box = $('importResult');
    box.innerHTML = '';

    var head = document.createElement('div');
    head.className = 'card';
    head.innerHTML =
      '<div class="title">' + data.repo + '</div>' +
      '<div class="muted">' + (data.description || '') + '</div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">' +
        '<span class="chip">' + data.stars + ' نجمة</span>' +
        '<span class="chip">' + (data.license || 'رخصة غير معروفة') + '</span>' +
        '<span class="chip">' + data.stats.activities + ' شاشة</span>' +
        '<span class="chip">' + data.stats.services + ' خدمة</span>' +
        '<span class="chip">' + data.stats.dependencies + ' مكتبة</span>' +
      '</div>' +
      (data.permissions.length ? '<div class="muted" style="margin-top:8px">الأذونات: ' +
        data.permissions.map(function (p) { return p.title; }).join('، ') + '</div>' : '');
    box.appendChild(head);

    var action = document.createElement('div');
    action.className = 'card';
    action.innerHTML = '<div class="title">اختار اللي تحبه في النسخة الجديدة</div>' +
      '<div class="muted">اللي مش هتختاره مش هيدخل التطبيق خالص: لا شاشة ولا إذن ولا كود. وكل ميزة مختارة بتتولّد من كود المشروع نفسه.</div>';
    var extractBtn = document.createElement('button');
    extractBtn.className = 'btn big';
    extractBtn.textContent = 'استخرج المختار وابنِ نسخة';
    extractBtn.onclick = function () { runExtractBuild(extractBtn); };
    action.appendChild(extractBtn);
    box.appendChild(action);

    var listTitle = document.createElement('p');
    listTitle.className = 'muted';
    listTitle.textContent = 'المميزات اللي اتلقت (' + data.features.length + '):';
    box.appendChild(listTitle);

    data.features.forEach(function (f) {
      var card = document.createElement('div');
      card.className = 'card';
      var row = document.createElement('div');
      row.style.display = 'flex';
      row.style.gap = '10px';
      row.style.alignItems = 'flex-start';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.style.width = '22px';
      cb.style.height = '22px';
      cb.style.flex = '0 0 22px';
      cb.onchange = function () {
        var i = importSelection.indexOf(f.id);
        if (cb.checked && i === -1) importSelection.push(f.id);
        if (!cb.checked && i !== -1) importSelection.splice(i, 1);
      };
      var info = document.createElement('div');
      info.innerHTML = '<div class="title">' + f.title + '</div>' +
        '<div class="desc muted">الدليل: ' + f.why + '</div>' +
        (f.library ? '<div class="muted">المكتبة: ' + f.library + '</div>' : '') +
        (f.permissions && f.permissions.length ? '<div class="muted">محتاج: ' + f.permissions.join(', ') + '</div>' : '');
      var proposeBtn = document.createElement('button');
      proposeBtn.className = 'btn ghost small';
      proposeBtn.textContent = 'اقترح موديول';
      proposeBtn.onclick = function () { proposeFeature(f.id, proposeBtn); };
      row.appendChild(cb);
      row.appendChild(info);
      row.appendChild(proposeBtn);
      card.appendChild(row);
      card.appendChild(info);
      box.appendChild(card);
    });
  }

  function proposeFeature(featureId, btn) {
    if (!importData) return;
    btn.disabled = true;
    btn.textContent = 'بيجهّز المقترح...';
    api('/api/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ propose: true, repo: importData.repo, featureId: featureId })
    }).then(function () {
      btn.textContent = 'اتعمل مقترح';
      return renderProposals();
    }).catch(function (e) {
      btn.disabled = false;
      btn.textContent = 'اقترح موديول';
      alert('مش قادر أجهّز المقترح: ' + e.message);
    });
  }

  function renderProposals() {
    var box = $('proposalsBox');
    if (!box) return Promise.resolve();
    return api('/api/modules?proposals=1').then(function (data) {
      box.innerHTML = '';
      var list = (data.proposals || []).filter(function (p) { return p.status === 'draft'; });
      if (!list.length) {
        box.innerHTML = '<div class="muted">مفيش مقترحات مستنية قرار.</div>';
        return;
      }
      list.forEach(function (p) {
        var card = document.createElement('div');
        card.className = 'card';
        var h = document.createElement('div');
        h.className = 'h2';
        h.textContent = p.title + ' — ' + p.repo;
        card.appendChild(h);
        (p.canTake || []).forEach(function (t) {
          var d = document.createElement('div');
          d.className = 'muted';
          d.textContent = '✅ ' + t;
          card.appendChild(d);
        });
        (p.cannotTake || []).forEach(function (t) {
          var d = document.createElement('div');
          d.className = 'muted';
          d.textContent = '✖ ' + t;
          card.appendChild(d);
        });
        var ok = document.createElement('button');
        ok.className = 'btn';
        ok.textContent = 'اعتمد';
        ok.onclick = function () {
          ok.disabled = true;
          api('/api/modules', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: p.id, action: 'approve' })
          }).then(function () {
            return loadCatalog();
          }).then(function () {
            return renderProposals();
          }).catch(function (e) { ok.disabled = false; alert('مش قادر أعتمد: ' + e.message); });
        };
        var no = document.createElement('button');
        no.className = 'btn ghost';
        no.textContent = 'ارفض';
        no.onclick = function () {
          no.disabled = true;
          api('/api/modules', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: p.id, action: 'reject' })
          }).then(function () { return renderProposals(); })
            .catch(function (e) { no.disabled = false; alert(e.message); });
        };
        card.appendChild(ok);
        card.appendChild(no);
        box.appendChild(card);
      });
    }).catch(function () {
      box.innerHTML = '<div class="muted">مش قادر أجيب المقترحات دلوقتي.</div>';
    });
  }

  function runExtractBuild(btn) {
    if (!importSelection.length) { alert('اختار ميزة واحدة على الأقل'); return; }
    btn.disabled = true;
    btn.textContent = 'بيستخرج من الكود...';
    api('/api/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repo: importData.repo, features: importSelection })
    }).then(function (data) {
      var ok = (data.results || []).filter(function (r) { return r.ok; });
      var bad = (data.results || []).filter(function (r) { return !r.ok; });
      if (!ok.length) {
        btn.disabled = false;
        btn.textContent = 'استخرج المختار وابنِ نسخة';
        alert('مفيش ميزة اتحولت: ' + bad.map(function (b) { return b.reason; }).join(' / '));
        return;
      }
      $('importMsg').textContent = 'اتولّد ' + ok.length + ' موديول — بيتجربوا لوحدهم قبل ما يتحفظوا.';
      return selfTestModules(ok.map(function (r) { return r.module.id; })).then(function (tests) {
        var failedIds = tests.filter(function (t) { return !t.ok; }).map(function (t) { return t.id; });
        if (failedIds.length) {
          return Promise.all(failedIds.map(function (id) {
            return api('/api/modules?id=' + encodeURIComponent(id), { method: 'DELETE' }).catch(function () {});
          })).then(function () {
            alert('موديولات وقعت في الاختبار وشيلتها من الكتالوج: ' + failedIds.join('، '));
            return loadCatalog().then(function () { return { modules: ok.filter(function (r) { return failedIds.indexOf(r.module.id) === -1; }) }; });
          });
        }
        return { modules: ok };
      }).then(function (passed) {
        var good = passed.modules || [];
        if (!good.length) {
          throw new Error('مفيش موديول عدّى الاختبار');
        }
        return api('/api/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appName: (importData.repo.split('/')[1] || 'app').slice(0, 30),
          accent: '#7C4DFF',
            modules: good.map(function (r) { return { id: r.module.id, title: r.module.title, icon: r.module.icon }; })
          })
        });
      }).then(function (build) {
        state.build = {
          repo: build.repo,
          repoUrl: build.repoUrl,
          appName: build.appName,
          state: 'running',
          step: 'run',
          progress: 25
        };
        persist();
        setTab('build');
        renderProgress(state.build);
        startPolling(build.repo);
        return loadCatalog();
      });
    }).catch(function (e) {
      alert('مش قادر أستخرج: ' + e.message);
    }).then(function () {
      btn.disabled = false;
      btn.textContent = 'استخرج المختار وابنِ نسخة';
    });
  }

  function runImport() {
    var url = $('importUrl').value.trim();
    if (!url) { $('importMsg').textContent = 'اكتب لينك الريبو'; return; }
    var btn = $('importBtn');
    btn.disabled = true;
    btn.textContent = 'بيفحص...';
    $('importMsg').textContent = 'بيقرا الريبو، ممكن ياخد شوية ثواني.';
    api('/api/import?repo=' + encodeURIComponent(url)).then(function (data) {
      $('importMsg').textContent = 'خلص الفحص.';
      renderImportResult(data);
    }).catch(function (e) {
      $('importMsg').textContent = 'مش قادر أفحص المشروع: ' + e.message;
      $('importResult').innerHTML = '';
    }).then(function () {
      btn.disabled = false;
      btn.textContent = 'افحص المشروع';
    });
  }

  function init() {
    load();
    buildSwatches();
    setBadge();

    Array.prototype.forEach.call(document.querySelectorAll('#tabbar .tab'), function (b) {
      b.onclick = function () { setTab(b.getAttribute('data-tab')); };
    });

    $('appName').oninput = function (e) {
      state.appName = e.target.value;
      persist();
      renderSummary();
    };
    $('accentInput').oninput = function (e) {
      state.accent = e.target.value;
      $('accentText').value = state.accent;
      persist();
      renderSummary();
      renderCustomize();
    };
    $('accentText').onchange = function (e) {
      var v = e.target.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(v)) {
        state.accent = v;
        persist();
        renderCustomize();
        renderSummary();
      }
    };
    $('logoInput').onchange = function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      shrinkImage(f, function (dataUrl) {
        state.logo = dataUrl;
        persist();
        renderCustomize();
      });
    };
    $('previewBtn').onclick = openPreview;
    $('closePreview').onclick = function () { $('previewOverlay').classList.add('hidden'); };
    $('buildBtn').onclick = startBuild;
    $('addBtn').onclick = addModule;
    $('importBtn').onclick = runImport;
    ['tgChat', 'tgName', 'vpsHost', 'vpsPort', 'vpsUser'].forEach(function (id) {
      var elx = $(id);
      if (elx) elx.oninput = function () {
        state.connSecrets = state.connSecrets || {};
        var key = { tgChat: 'chatId', tgName: 'botUsername', vpsHost: 'host', vpsPort: 'port', vpsUser: 'user' }[id];
        state.connSecrets[key] = elx.value;
        persist();
      };
    });
    if ($('vpsOs')) $('vpsOs').onchange = function () { state.connSecrets = state.connSecrets || {}; state.connSecrets.os = $('vpsOs').value; persist(); };
    if ($('vpsAuth')) $('vpsAuth').onchange = function () { state.connSecrets = state.connSecrets || {}; state.connSecrets.authType = $('vpsAuth').value; persist(); renderConn(); };

    setTab(state.tab || 'catalog');
    loadCatalog();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(function () {});
    }
  }

  window.__hb = { reloadCatalog: loadCatalog, state: state };

  window.addEventListener('offline', function () { showBanner('النت قطع — الأداة شغالة، والبناء هيستنى.'); });
  window.addEventListener('online', function () { showBanner(''); loadCatalog(); });

  init();
})();
