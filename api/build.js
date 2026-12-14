const { gh, sleep, putFile, OWNER, TEMPLATE, CATALOG_REPO } = require('./_gh');
const { ensureKey } = require('./_signing');

function slugify(name) {
  const map = {
    'أ': 'a', 'إ': 'e', 'آ': 'a', 'ا': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j',
    'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh',
    'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q',
    'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a',
    'ة': 'h', 'ء': '', 'ئ': 'e', 'ؤ': 'o'
  };
  let out = '';
  for (const ch of String(name || '')) out += map[ch] !== undefined ? map[ch] : ch;
  out = out.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return out.slice(0, 24) || 'app';
}

module.exports = async function (req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST only' });
    return;
  }
  const body = req.body || {};
  const appName = String(body.appName || '').trim().slice(0, 40);
  const accent = /^#[0-9a-fA-F]{6}$/.test(body.accent || '') ? body.accent : '#7C4DFF';
  const incoming = Array.isArray(body.modules) ? body.modules : [];
  const modules = incoming
    .filter(function (m) { return m && m.id; })
    .slice(0, 40)
    .map(function (m) {
      const out = { id: String(m.id).slice(0, 40), title: String(m.title || m.id).slice(0, 40), icon: String(m.icon || '🧩').slice(0, 4) };
      if (m.custom) out.custom = m.custom;
      if (Array.isArray(m.permissions)) out.permissions = m.permissions.slice(0, 10);
      return out;
    });

  if (!appName) {
    res.status(400).json({ error: 'اكتب اسم التطبيق' });
    return;
  }
  if (!modules.length) {
    res.status(400).json({ error: 'اختار موديول واحد على الأقل' });
    return;
  }

  // Module contract: checked here, before anything is built, so a conflict shows
  // up as a sentence instead of a Gradle failure five minutes later.
  let catalog = { modules: [] };
  let resolved = { problems: [], notes: [], deps: [], depsByModule: {}, components: [], permissions: [], capabilities: [] };
  try {
    const { readCatalog } = require('./_gh');
    const { checkContract } = require('./_contract');
    catalog = await readCatalog();
    // A bundled module carries its own metadata next to its code, in the
    // template repo, so the catalog does not have to repeat it.
    const withMeta = [];
    for (const m of catalog.modules) {
      const copy = Object.assign({}, m);
      if (m.bundle) {
        try {
          const file = await gh('/repos/' + OWNER + '/' + TEMPLATE + '/contents/modules/' + m.id + '/meta.json?ref=main');
          const meta = JSON.parse(Buffer.from(file.content || '', 'base64').toString('utf8'));
          if (meta.permissions) copy.permissions = meta.permissions;
          if (meta.dependencies) copy.dependencies = meta.dependencies;
          if (meta.manifest) copy.manifest = meta.manifest;
          if (meta.minSdk) copy.minSdk = meta.minSdk;
          if (meta.capabilities) copy.capabilities = meta.capabilities;
        } catch (e) {
        }
      }
      withMeta.push(copy);
    }
    catalog = { modules: withMeta };
    catalog.acknowledgeSensitiveInstall = body.acknowledgeSensitiveInstall === true;
    resolved = checkContract(modules, catalog);
    if (resolved.problems.length) {
      res.status(400).json({ error: resolved.problems.join(' / '), contract: true });
      return;
    }
  } catch (e) {
    res.status(500).json({ error: 'مش قادر أتحقق من عقد الموديولات: ' + e.message });
    return;
  }

  let logo = null;
  if (typeof body.logo === 'string' && body.logo.indexOf('data:image') === 0 && body.logo.length < 900000) {
    logo = body.logo;
  }

  // Connection step: the secret is stored in the private builder repo and the app
  // fetches it once with a pairing code. It never goes into the public app repo.
  let pairingCode = null;
  const conn = body.connection;
  // Telegram is configured inside the app now (token -> getMe -> chat id), so a
  // telegram connection never needs a pairing code or a stored record.
  const needsTelegram = modules.some(function (m) {
    const meta = (catalog.modules || []).filter(function (c) { return c.id === m.id; })[0] || {};
    return meta.connection === 'telegram';
  });
  if (conn && conn.channel) {
    if (conn.channel === 'telegram') {
      // Configured inside the app now: nothing to store and nothing to hand out.
      res.status(400).json({
        error: 'بوت تليجرام بقى بيتظبط جوه التطبيق نفسه. اختار "من غير اتصال" وابني، وبعد التثبيت حط التوكن في تبويب ربط التطبيق.'
      });
      return;
    }
    const data = conn.data || {};
    const cleaned = {};
    if (conn.channel === 'telegram') {
      cleaned.token = String(data.token || '').trim().slice(0, 200);
      cleaned.chatId = String(data.chatId || '').trim().slice(0, 60);
      cleaned.botUsername = String(data.botUsername || '').trim().slice(0, 60);
      if (!cleaned.token) {
        res.status(400).json({ error: 'توكن البوت مطلوب للاتصال بتليجرام' });
        return;
      }
    } else if (conn.channel === 'vps') {
      cleaned.host = String(data.host || '').trim().slice(0, 120);
      cleaned.port = String(data.port || '22').trim().slice(0, 6);
      cleaned.user = String(data.user || 'root').trim().slice(0, 60);
      cleaned.os = String(data.os || '').trim().slice(0, 40);
      cleaned.authType = data.authType === 'key' ? 'key' : 'password';
      if (cleaned.authType === 'key') cleaned.sshKey = String(data.sshKey || '').slice(0, 8000);
      else cleaned.password = String(data.password || '').slice(0, 300);
      if (!cleaned.host) {
        res.status(400).json({ error: 'عنوان السيرفر مطلوب' });
        return;
      }
    } else {
      res.status(400).json({ error: 'قناة الاتصال غير معروفة' });
      return;
    }
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 8; i += 1) code += alphabet[Math.floor(Math.random() * alphabet.length)];
    pairingCode = code;
    await putFile(
      OWNER + '/' + CATALOG_REPO,
      'connections/' + code + '.json',
      JSON.stringify({ channel: conn.channel, data: cleaned, appName: appName, createdAt: new Date().toISOString() }, null, 2) + '\n',
      'Connection for ' + appName
    );
  }

  const rand = Math.random().toString(36).slice(2, 6);
  const repo = ('hell-app-' + slugify(appName) + '-' + rand).slice(0, 60);

  try {
    await gh('/repos/' + OWNER + '/' + TEMPLATE + '/generate', {
      method: 'POST',
      body: JSON.stringify({
        owner: OWNER,
        name: repo,
        description: appName,
        private: false,
        include_all_branches: false
      })
    });

    // The template copy lands asynchronously: wait for the initial commit before
    // writing the config, otherwise it overwrites ours.
    let seeded = false;
    for (let i = 0; i < 30; i += 1) {
      try {
        const commits = await gh('/repos/' + OWNER + '/' + repo + '/commits?per_page=1');
        if (Array.isArray(commits) && commits.length) {
          seeded = true;
          break;
        }
      } catch (e) {}
      await sleep(1000);
    }
    if (!seeded) throw new Error('الريبو الجديد مش جاهز، جرّب تاني');
    await sleep(1200);

    let finalModules = modules;
    const settings = Object.assign({}, body.settings || {});
    // A module that talks to Telegram brings the in-app bot setup screen with it.
    if (needsTelegram || pairingCode) {
      const hasSetup = modules.some(function (m) { return m.id === 'setup'; });
      if (!hasSetup) {
        finalModules = [{ id: 'setup', title: 'ربط التطبيق', icon: '🔌' }].concat(modules);
      }
    }
    const byId = {};
    (catalog.modules || []).forEach(function (m) { byId[m.id] = m; });
    finalModules = finalModules.map(function (m) {
      const meta = byId[m.id] || {};
      const out = Object.assign({}, m);
      if (meta.capabilities && meta.capabilities.length) out.capabilities = meta.capabilities;
      // Component merging happens once, in the contract, so two modules that
      // extend the same service produce one declaration with both types.
      delete out.manifest;
      if (meta.permissions && meta.permissions.length) out.permissions = meta.permissions;
      const own = resolved.depsByModule[m.id];
      if (own && own.length) out.deps = own;
      return out;
    });

    const mergedManifest = { services: [], receivers: [], activities: [], providers: [] };
    resolved.components.forEach(function (c) {
      if (mergedManifest[c.kind]) mergedManifest[c.kind].push(c.def);
    });
    const config = {
      appName: appName,
      accent: accent,
      logo: logo,
      modules: finalModules,
      settings: settings,
      manifest: mergedManifest
    };
    const configBody = Buffer.from(JSON.stringify(config, null, 2)).toString('base64');

    let configOk = false;
    for (let attempt = 0; attempt < 3 && !configOk; attempt += 1) {
      let sha = null;
      try {
        const existing = await gh('/repos/' + OWNER + '/' + repo + '/contents/hell.config.json?ref=main');
        sha = existing.sha;
      } catch (e) {
        sha = null;
      }
      const payload = { message: 'Configure app', content: configBody, branch: 'main' };
      if (sha) payload.sha = sha;
      await gh('/repos/' + OWNER + '/' + repo + '/contents/hell.config.json', {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      await sleep(1000);
      const check = await gh('/repos/' + OWNER + '/' + repo + '/contents/hell.config.json?ref=main');
      const written = JSON.parse(Buffer.from(check.content, 'base64').toString('utf8'));
      configOk = written.appName === appName;
    }
    if (!configOk) throw new Error('مش قادر أثبت إعدادات التطبيق في الريبو');

    // One signing key per app, created once, pushed in as repo secrets.
    let signing = null;
    try {
      signing = await ensureKey(repo, appName);
    } catch (e) {
      throw new Error('مش قادر أجهّز مفتاح التوقيع: ' + e.message);
    }

    let dispatched = false;
    for (let i = 0; i < 8; i += 1) {
      try {
        await gh('/repos/' + OWNER + '/' + repo + '/actions/workflows/build.yml/dispatches', {
          method: 'POST',
          body: JSON.stringify({ ref: 'main' })
        });
        dispatched = true;
        break;
      } catch (e) {
        await sleep(1500);
      }
    }
    if (!dispatched) throw new Error('مش قادر أشغّل البناء على جيت هاب');

    // What to do after installing, in order, straight from the modules chosen.
    const ids = finalModules.map(function (m) { return m.id; });
    const steps = ['ثبّت الملف وافتح التطبيق من زرار Open قبل أي حاجة.'];
    if (needsTelegram) {
      steps.push('افتح تبويب "ربط التطبيق" وحط توكن البوت من @BotFather، وابعت للبوت رسالة /start، وبعدها دوس "تحقق".');
    }
    if (pairingCode) steps.push('افتح تبويب "ربط التطبيق" واكتب كود الربط: ' + pairingCode);
    if (ids.indexOf('track-location') >= 0) {
      steps.push('من تبويب "تتبع وبث": افتح صلاحية الموقع، وبعدها "صلاحية الموقع دايمًا" (السماح دايماً)، وبعدها الإشعارات.');
      steps.push('دوس "شغّل الخدمة" وبعدها "ابعت رسالة تجربة على البوت" وتأكد إنها وصلت على تليجرام.');
    }
    if (ids.indexOf('remote-mic') >= 0) steps.push('افتح صلاحية المايك من تبويب المايك وجرب "سجل ١٠ ثواني".');
    if (ids.indexOf('remote-camera') >= 0) steps.push('افتح صلاحية الكاميرا من تبويب الكاميرا وجرب "صور وابعت".');
    if (ids.indexOf('hide-icon') >= 0) {
      steps.push('لما كل حاجة فوق شغالة، افتح تبويب "إخفاء الأيقونة" ودوس "اخفي الأيقونة".');
      steps.push('ترجّع الأيقونة في أي وقت من لوحة الاتصال: *#*#2020#*#*');
    }
    steps.push('لو الأيقونة اختفت قبل ما تظبط أي حاجة: الإعدادات ثم التطبيقات ثم اسم التطبيق ثم إلغاء التثبيت.');

    res.status(200).json({
      nextSteps: steps,
      repo: OWNER + '/' + repo,
      repoUrl: 'https://github.com/' + OWNER + '/' + repo,
      appName: appName,
      pairingCode: pairingCode,
      signingFingerprint: signing ? signing.fingerprint : null,
      dependencies: resolved.deps,
      contractNotes: resolved.notes,
      channel: conn ? conn.channel : null,
      modules: finalModules.map(function (m) { return m.id; })
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
