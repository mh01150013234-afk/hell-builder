// Rebuild an app that already exists, on the current template.
//
// Creating a fresh repo from the template each time hits GitHub's throttle and
// leaves a trail of repos behind, so an app can also be re-generated in place:
// the shell files are synced from the template, the selected modules' bundles
// are copied in, the config is rewritten, and the same workflow runs.
const { gh, putFile, sleep, OWNER, TEMPLATE } = require('./_gh');
const { ensureKey } = require('./_signing');
const { checkContract } = require('./_contract');

const SHELL = [
  'tools/generate.py',
  'tools/templates/AndroidManifest.xml.tpl',
  'tools/templates/strings.xml.tpl',
  'build.gradle.kts',
  'settings.gradle.kts',
  'gradle.properties',
  'app/build.gradle.kts',
  'app/proguard-rules.pro',
  'app/src/main/res/xml/file_paths.xml',
  'app/src/main/java/com/hellbuilder/app/App.kt',
  'app/src/main/java/com/hellbuilder/app/MainActivity.kt',
  'app/src/main/java/com/hellbuilder/app/Telegram.kt',
  'app/src/main/java/com/hellbuilder/app/BotCommands.kt',
  'app/src/main/java/com/hellbuilder/app/Notif.kt',
  'app/src/main/java/com/hellbuilder/app/NativeCapture.kt',
  'app/src/main/java/com/hellbuilder/app/CameraStill.kt'
];

async function readTemplateFile(path) {
  const file = await gh('/repos/' + OWNER + '/' + TEMPLATE + '/contents/' + path + '?ref=main');
  return Buffer.from(file.content || '', 'base64').toString('utf8');
}

async function listDir(path) {
  try {
    const items = await gh('/repos/' + OWNER + '/' + TEMPLATE + '/contents/' + path + '?ref=main');
    return Array.isArray(items) ? items : [];
  } catch (e) {
    return [];
  }
}

module.exports = async function (req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST only' });
    return;
  }
  const body = req.body || {};
  const repoName = String(body.repo || '').replace(OWNER + '/', '').trim();
  if (!/^hell-app-[a-z0-9-]+$/.test(repoName)) {
    res.status(400).json({ error: 'اسم الريبو مش صح' });
    return;
  }
  const appName = String(body.appName || '').trim().slice(0, 40);
  const incoming = Array.isArray(body.modules) ? body.modules : [];
  const modules = incoming.filter(function (m) { return m && m.id; }).slice(0, 40).map(function (m) {
    return { id: String(m.id).slice(0, 40), title: String(m.title || m.id).slice(0, 40), icon: String(m.icon || '🧩').slice(0, 4) };
  });
  if (!appName || !modules.length) {
    res.status(400).json({ error: 'اسم التطبيق والموديولات مطلوبين' });
    return;
  }

  let catalog = { modules: [] };
  let resolved;
  try {
    const { readCatalog } = require('./_gh');
    catalog = await readCatalog();
    const withMeta = [];
    for (const m of catalog.modules) {
      const copy = Object.assign({}, m);
      if (m.bundle) {
        try {
          const meta = JSON.parse(await readTemplateFile('modules/' + m.id + '/meta.json'));
          if (meta.permissions) copy.permissions = meta.permissions;
          if (meta.dependencies) copy.dependencies = meta.dependencies;
          if (meta.manifest) copy.manifest = meta.manifest;
          if (meta.minSdk) copy.minSdk = meta.minSdk;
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
    res.status(500).json({ error: 'مش قادر أتحقق من العقد: ' + e.message });
    return;
  }

  try {
    const repo = OWNER + '/' + repoName;
    // 1) shell files from the template
    for (const path of SHELL) {
      try {
        const content = await readTemplateFile(path);
        await putFile(repo, path, content, 'Sync shell: ' + path);
      } catch (e) {
      }
    }
    // 1b) drop shell files the template no longer has, so a rebuild matches a
    // fresh app instead of carrying dead classes forward.
    try {
      const shellDir = 'app/src/main/java/com/hellbuilder/app';
      const existing = await gh('/repos/' + repo + '/contents/' + shellDir + '?ref=main');
      const REMOVED = ['HellTrackService.kt', 'BootReceiver.kt'];
      const keep = {};
      SHELL.forEach(function (path) { keep[path.split('/').pop()] = true; });
      if (Array.isArray(existing)) {
        for (const f of existing) {
          if (f.type !== 'file' || !f.name.endsWith('.kt')) continue;
          if (keep[f.name] && REMOVED.indexOf(f.name) < 0) continue;
          await gh('/repos/' + repo + '/contents/' + shellDir + '/' + f.name, {
            method: 'DELETE',
            body: JSON.stringify({ message: 'Remove stale shell file: ' + f.name, sha: f.sha, branch: 'main' })
          });
        }
      }
    } catch (e) {
    }

    // 2) module bundles for the selected modules
    for (const m of modules) {
      const files = await listDir('modules/' + m.id);
      for (const f of files) {
        if (f.type === 'file') {
          const content = await readTemplateFile('modules/' + m.id + '/' + f.name);
          await putFile(repo, 'modules/' + m.id + '/' + f.name, content, 'Bundle: ' + m.id + '/' + f.name);
        } else if (f.type === 'dir' && f.name === 'native') {
          for (const nf of await listDir('modules/' + m.id + '/native')) {
            if (nf.type === 'file') {
              const content = await readTemplateFile('modules/' + m.id + '/native/' + nf.name);
              await putFile(repo, 'modules/' + m.id + '/native/' + nf.name, content, 'Bundle: ' + m.id + '/native/' + nf.name);
            }
          }
        }
      }
    }

    // 3) config
    const byId = {};
    catalog.modules.forEach(function (m) { byId[m.id] = m; });
    let finalModules = modules.map(function (m) {
      const meta = byId[m.id] || {};
      const out = Object.assign({}, m);
      if (meta.permissions && meta.permissions.length) out.permissions = meta.permissions;
      const own = resolved.depsByModule[m.id];
      if (own && own.length) out.deps = own;
      return out;
    });
    const settings = Object.assign({}, body.settings || {});
    const needsTelegram = modules.some(function (m) {
      const meta = (catalog.modules || []).filter(function (c) { return c.id === m.id; })[0] || {};
      return meta.connection === 'telegram';
    });
    const conn = body.connection;
    let pairingCode = null;
    if (conn && conn.channel) {
      if (conn.channel === 'telegram') {
        res.status(400).json({
          error: 'بوت تليجرام بقى بيتظبط جوه التطبيق نفسه. اختار "من غير اتصال" وابني، وبعد التثبيت حط التوكن في تبويب ربط التطبيق.'
        });
        return;
      }
      const { CATALOG_REPO } = require('./_gh');
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let code = '';
      for (let i = 0; i < 8; i += 1) code += alphabet[Math.floor(Math.random() * alphabet.length)];
      pairingCode = code;
      const cleaned = { token: String((conn.data || {}).token || '').trim(), chatId: String((conn.data || {}).chatId || '').trim(), botUsername: String((conn.data || {}).botUsername || '').trim() };
      await putFile(OWNER + '/' + CATALOG_REPO, 'connections/' + code + '.json', JSON.stringify({ channel: conn.channel, data: cleaned, appName: appName, createdAt: new Date().toISOString() }, null, 2) + '\n', 'Connection for ' + appName);
      const host = req.headers['x-forwarded-host'] || req.headers.host || 'hell-builder.vercel.app';
      const proto = req.headers['x-forwarded-proto'] || 'https';
      settings.provisioning = { url: proto + '://' + host + '/api/provision', channel: conn.channel };
      if (!hasSetup) finalModules = [{ id: 'setup', title: 'ربط التطبيق', icon: '🔌' }].concat(finalModules);
    }
    if (needsTelegram && !finalModules.some(function (m) { return m.id === 'setup'; })) {
      finalModules = [{ id: 'setup', title: 'ربط التطبيق', icon: '🔌' }].concat(finalModules);
    }
    const mergedManifest = { services: [], receivers: [], activities: [], providers: [] };
    resolved.components.forEach(function (c) {
      if (mergedManifest[c.kind]) mergedManifest[c.kind].push(c.def);
    });
    const config = { appName: appName, accent: body.accent || '#7C4DFF', modules: finalModules, settings: settings, manifest: mergedManifest };
    await putFile(repo, 'hell.config.json', JSON.stringify(config, null, 2), 'Rebuild config');

    const signing = await ensureKey(repoName, appName);
    await sleep(800);
    await gh('/repos/' + repo + '/actions/workflows/build.yml/dispatches', {
      method: 'POST',
      body: JSON.stringify({ ref: 'main' })
    });

    const ids = finalModules.map(function (m) { return m.id; });
    const steps = ['ثبّت الملف وافتح التطبيق من زرار Open قبل أي حاجة.'];
    if (pairingCode) steps.push('افتح تبويب "ربط التطبيق" واكتب كود الربط: ' + pairingCode);
    if (ids.indexOf('track-location') >= 0) {
      steps.push('من تبويب "تتبع وبث": افتح صلاحية الموقع، وبعدها "صلاحية الموقع دايمًا"، وبعدها الإشعارات.');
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
      repo: repo,
      repoUrl: 'https://github.com/' + repo,
      appName: appName,
      pairingCode: pairingCode,
      signingFingerprint: signing ? signing.fingerprint : null,
      dependencies: resolved.deps,
      contractNotes: resolved.notes,
      nextSteps: steps,
      modules: finalModules.map(function (m) { return m.id; })
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
