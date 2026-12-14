const { gh, sleep, OWNER, TEMPLATE } = require('./_gh');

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
  let logo = null;
  if (typeof body.logo === 'string' && body.logo.indexOf('data:image') === 0 && body.logo.length < 900000) {
    logo = body.logo;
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

    let ready = false;
    for (let i = 0; i < 24; i += 1) {
      try {
        await gh('/repos/' + OWNER + '/' + repo);
        ready = true;
        break;
      } catch (e) {
        await sleep(1200);
      }
    }
    if (!ready) throw new Error('الريبو الجديد مش جاهز، جرّب تاني');

    const config = { appName: appName, accent: accent, logo: logo, modules: modules, settings: body.settings || {} };
    await gh('/repos/' + OWNER + '/' + repo + '/contents/hell.config.json', {
      method: 'PUT',
      body: JSON.stringify({
        message: 'Configure app',
        content: Buffer.from(JSON.stringify(config, null, 2)).toString('base64'),
        branch: 'main'
      })
    });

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

    res.status(200).json({
      repo: OWNER + '/' + repo,
      repoUrl: 'https://github.com/' + OWNER + '/' + repo,
      appName: appName
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
