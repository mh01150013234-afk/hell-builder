const { readCatalog, writeCatalog } = require('./_gh');
const proposals = require('./_proposals');

function slug(text) {
  const map = {
    'أ': 'a', 'إ': 'e', 'آ': 'a', 'ا': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j',
    'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh',
    'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q',
    'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a',
    'ة': 'h', 'ء': '', 'ئ': 'e', 'ؤ': 'o'
  };
  let out = '';
  for (const ch of String(text || '')) out += map[ch] !== undefined ? map[ch] : ch;
  out = out.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return out.slice(0, 20);
}

module.exports = async function (req, res) {
  // The review gate lives here: a proposal only becomes a module when it is
  // approved. Kept in this function because the plan allows a fixed number.
  if (req.method === 'GET' && req.query.proposals) {
    return proposals(req, res);
  }
  if (req.method === 'POST' && (req.body || {}).action && (req.body || {}).id) {
    return proposals(req, res);
  }
  if (req.method === 'DELETE') {
    const id = String(req.query.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'id مطلوب' });
      return;
    }
    try {
      const catalog = await readCatalog();
      const kept = catalog.modules.filter(function (m) { return m.id !== id; });
      if (kept.length === catalog.modules.length) {
        res.status(404).json({ error: 'الموديول مش موجود' });
        return;
      }
      await writeCatalog(kept, catalog.sha, 'Remove module: ' + id);
      res.status(200).json({ removed: id, count: kept.length });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST only' });
    return;
  }
  const body = req.body || {};
  const name = String(body.name || '').trim().slice(0, 40);
  const link = String(body.link || '').trim().slice(0, 300);
  const desc = String(body.desc || '').trim().slice(0, 160);
  const category = String(body.category || 'مضافة يدويًا').trim().slice(0, 30);
  if (!name) {
    res.status(400).json({ error: 'اكتب اسم الموديول' });
    return;
  }
  if (link && !/^https?:\/\//i.test(link)) {
    res.status(400).json({ error: 'اللينك لازم يبدأ بـ http' });
    return;
  }
  try {
    const catalog = await readCatalog();
    const base = 'custom-' + (slug(name) || 'module');
    let id = base;
    let n = 2;
    while (catalog.modules.some(function (m) { return m.id === id; })) {
      id = base + '-' + n;
      n += 1;
    }
    const module = {
      id: id,
      title: name,
      icon: '🧩',
      desc: desc || 'موديول مضاف يدويًا',
      category: category,
      permissions: [],
      needsInternet: !!link,
      native: false,
      link: link || null,
      addedAt: new Date().toISOString()
    };
    const modules = catalog.modules.concat([module]);
    await writeCatalog(modules, catalog.sha, 'Add module: ' + name);
    res.status(200).json({ module: module, count: modules.length });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
