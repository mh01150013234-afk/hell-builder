// Turn an imported project into a DRAFT module proposal.
//
// Nothing here enters the catalog. A proposal is written to the private repo
// under proposals/<id>.json, shows up in the tool for review, and only an
// explicit approval turns it into a catalog module with a bundle in the
// template. The proposal also states, in plain words, what it could and could
// not take from that project.
const { gh, putFile, OWNER, CATALOG_REPO } = require('./_gh');
const { ALLOWED } = require('./_deps');
const { analyze } = require('./_analyze');

const SAFE_PERMISSIONS = {
  'android.permission.CAMERA': 'الكاميرا',
  'android.permission.RECORD_AUDIO': 'المايك',
  'android.permission.ACCESS_FINE_LOCATION': 'الموقع',
  'android.permission.ACCESS_COARSE_LOCATION': 'الموقع التقريبي',
  'android.permission.ACCESS_BACKGROUND_LOCATION': 'الموقع في الخلفية',
  'android.permission.POST_NOTIFICATIONS': 'الإشعارات',
  'android.permission.VIBRATE': 'الهزاز'
};

function slug(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'module';
}

function screenFor(id, title, repoUrl, feature) {
  return "Hell.registerModule({\n" +
    "  id: '" + id + "',\n" +
    "  render: function (root, ctx) {\n" +
    "    var card = Hell.el('div', 'card');\n" +
    "    card.appendChild(Hell.el('h2', 'h2', " + JSON.stringify(title) + "));\n" +
    "    card.appendChild(Hell.el('p', 'muted', 'موديول متولّد من مشروع مفتوح المصدر: " + (feature.why || '') + "'));\n" +
    "    var b = Hell.el('button', 'btn', 'افتح صفحة المشروع');\n" +
    "    b.onclick = function () { ctx.native.openUrl(" + JSON.stringify(repoUrl) + "); };\n" +
    "    card.appendChild(b);\n" +
    "    card.appendChild(Hell.el('p', 'muted', 'الشاشة دي مبدئية: بتحتاج كود الميزة نفسه يتضاف للموديول قبل ما تبقى كاملة.'));\n" +
    "    root.appendChild(card);\n" +
    "  }\n" +
    "});\n";
}

module.exports = async function (req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST only' });
    return;
  }
  const body = req.body || {};
  try {
    const info = await analyze(body.repo, body.ref);
    const wanted = String(body.featureId || '').trim();
    const feature = (info.features || []).filter(function (f) { return !wanted || f.id === wanted; })[0] || null;
    if (!feature) {
      res.status(400).json({ error: 'مفيش ميزة اتعرّفت في المشروع ده تقدر تتحول لموديول' });
      return;
    }

    const id = 'prop-' + slug(feature.id);
    const canTake = [];
    const cannotTake = [];

    const perms = (info.permissions || []).filter(function (p) { return SAFE_PERMISSIONS[p.id]; }).map(function (p) { return p.id; });
    if (perms.length) canTake.push('الأذونات اللي التطبيق بيطلبها: ' + perms.map(function (p) { return SAFE_PERMISSIONS[p]; }).join('، '));

    const deps = [];
    (info.dependencies || []).forEach(function (d) {
      const coord = (d.group || '') + ':' + (d.name || '');
      if (ALLOWED[coord]) deps.push({ group: d.group, artifact: d.name });
    });
    if (deps.length) canTake.push('مكتبات من القائمة المسموحة: ' + deps.map(function (d) { return d.group + ':' + d.artifact; }).join('، '));
    canTake.push('شاشة مبدئية بالميزة ووصفها، وتظهر في التطبيق زي أي موديول تاني');

    const unsupported = (info.permissions || []).filter(function (p) { return !SAFE_PERMISSIONS[p.id]; });
    if (unsupported.length) cannotTake.push('أذونات مش مدعومة في الهيل بيلدر: ' + unsupported.map(function (p) { return p.title; }).join('، '));
    if ((info.dependencies || []).length > deps.length) cannotTake.push('مكتبات برّه القائمة المسموحة (' + ((info.dependencies || []).length - deps.length) + ' مكتبة)');
    if ((info.stats || {}).services) cannotTake.push('الخدمات الشغالة في الخلفية في المشروع الأصلي مش بتتنقل تلقائي');
    cannotTake.push('كود الميزة نفسه (الكوتلن/الجافا) مش بيتحول تلقائي، الشاشة بتتولد مبدئية والكود بيتكتب بإيد');

    const proposal = {
      id: id,
      status: 'draft',
      createdAt: new Date().toISOString(),
      source: { repo: info.repo, url: info.url, license: info.license, stars: info.stars, branch: info.branch },
      feature: { id: feature.id, title: feature.title, why: feature.why },
      module: {
        id: id,
        title: feature.title,
        icon: '🧩',
        desc: 'متولّد من ' + info.repo + ' — ' + (feature.why || ''),
        category: 'مقترح',
        minSdk: 24,
        permissions: perms,
        needsInternet: true,
        native: true,
        dependencies: deps,
        manifest: {}
      },
      screen: screenFor(id, feature.title, info.url, feature),
      canTake: canTake,
      cannotTake: cannotTake
    };

    await putFile(
      OWNER + '/' + CATALOG_REPO,
      'proposals/' + id + '.json',
      JSON.stringify(proposal, null, 2) + '\n',
      'Proposal: ' + feature.title
    );
    res.status(200).json({ proposal: proposal });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
};
