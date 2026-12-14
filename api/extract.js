// POST /api/extract { repo, features: [featureId, ...] }
// Turns the selected detected features into real modules: generates the module
// code from the project's own source, commits it into the app template, and adds
// it to the catalog. Features left out of the list are simply not built.
const { gh, readCatalog, writeCatalog, OWNER, TEMPLATE } = require('./_gh');
const { extractFeature } = require('./_extract');

async function putFile(path, content, message) {
  let sha = null;
  try {
    const existing = await gh('/repos/' + OWNER + '/' + TEMPLATE + '/contents/' + path + '?ref=main');
    sha = existing.sha;
  } catch (e) {
    sha = null;
  }
  const body = {
    message: message,
    content: Buffer.from(content, 'utf8').toString('base64'),
    branch: 'main'
  };
  if (sha) body.sha = sha;
  return gh('/repos/' + OWNER + '/' + TEMPLATE + '/contents/' + path, {
    method: 'PUT',
    body: JSON.stringify(body)
  });
}

module.exports = async function (req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST only' });
    return;
  }
  const body = req.body || {};
  const repo = String(body.repo || '').trim();
  const ids = Array.isArray(body.features) ? body.features.slice(0, 8) : [];
  if (!repo) {
    res.status(400).json({ error: 'لينك الريبو مطلوب' });
    return;
  }
  if (!ids.length) {
    res.status(400).json({ error: 'اختار ميزة واحدة على الأقل' });
    return;
  }

  try {
    const results = [];
    const modules = [];
    for (const id of ids) {
      const out = await extractFeature(repo, id);
      if (!out.supported) {
        results.push({ feature: id, ok: false, reason: out.reason });
        continue;
      }
      const module = out.module;
      await putFile(
        'app/src/main/assets/modules/' + module.id + '.js',
        out.js,
        'Extract module ' + module.id + ' from ' + module.source.repo
      );
      await putFile(
        'app/src/main/assets/modules/' + module.id + '.json',
        JSON.stringify({
          id: module.id,
          title: module.title,
          icon: module.icon,
          permissions: module.permissions,
          needsInternet: module.needsInternet
        }, null, 2) + '\n',
        'Extract module meta ' + module.id
      );
      modules.push(module);
      results.push({
        feature: id,
        ok: true,
        capability: out.capability,
        module: module,
        evidence: out.evidence,
        params: out.params
      });
    }

    if (modules.length) {
      const catalog = await readCatalog();
      const byId = {};
      catalog.modules.forEach(function (m) { byId[m.id] = m; });
      modules.forEach(function (m) { byId[m.id] = m; });
      const merged = Object.keys(byId).map(function (k) { return byId[k]; });
      await writeCatalog(merged, catalog.sha, 'Add extracted modules from ' + repo);
    }

    res.status(200).json({ repo: repo, results: results, modules: modules });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
};
