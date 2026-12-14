// The module contract, checked before anything is built.
//
// Modules may bring libraries, but only from the allow-list and only at the
// version the builder pins. Two modules that declare the same manifest
// component with different settings, or two libraries that cannot live in the
// same build, are genuine conflicts and stop the build with a sentence.
const { ALLOWED } = require('./_deps');

const BASE_MIN_SDK = 24;

function splitTypes(value) {
  return String(value || '')
    .split('|')
    .map(function (s) { return s.trim(); })
    .filter(Boolean);
}

function checkContract(selected, catalog) {
  const byId = {};
  (catalog.modules || []).forEach(function (m) { byId[m.id] = m; });

  const problems = [];
  const notes = [];
  const deps = new Map();
  const depsByModule = {};
  const components = new Map();
  const perms = new Map();
  const capabilities = new Set();
  const seen = new Set();

  selected.forEach(function (sel) {
    const meta = byId[sel.id];
    if (!meta) {
      problems.push('موديول "' + sel.id + '" مش موجود في الكتالوج');
      return;
    }
    if (seen.has(meta.id)) return;
    seen.add(meta.id);
    const title = meta.title || meta.id;

    // Google Play Protect blocks installs from internet-sideloading sources when
    // the APK declares RECEIVE_SMS, READ_SMS, a notification listener or an
    // accessibility service, with no "install anyway". A build carrying one of
    // those modules will be refused by the phone, so it cannot ship silently.
    // See https://developers.google.com/android/play-protect/warning-dev-guidance
    if (meta.requiresVerifiedInstall && !(catalog.acknowledgeSensitiveInstall === true)) {
      problems.push('موديول "' + title + '" بيعلن صلاحية حساسة (' + (meta.blockedPermissions || []).join(', ') +
        '). جوجل بتمنع تثبيت أي APK من مصدر تحميل مباشر فيه الصلاحيات دي، من غير خيار "تثبيت على أي حال". ' +
        'لو عايز تعمل البناء برضه، لازم تأكيد صريح acknowledgeSensitiveInstall');
    }

    if (meta.minSdk && Number(meta.minSdk) > BASE_MIN_SDK) {
      problems.push('موديول "' + title + '" بيحتاج أندرويد ' + meta.minSdk + ' وأعلى، والقاعدة بتاعتنا ' + BASE_MIN_SDK);
    }

    (meta.dependencies || []).forEach(function (d) {
      const key = String(d.group || '') + ':' + String(d.artifact || '');
      const allowed = ALLOWED[key];
      if (!allowed) {
        problems.push('موديول "' + title + '" بيطلب مكتبة ' + key + ' مش في القائمة المسموحة');
        return;
      }
      const want = String(d.version || '');
      if (want && want !== allowed.version) {
        notes.push('"' + title + '" طلب ' + key + ' ' + want + ' والمثبت في الأداة ' + allowed.version + '، والبناء بيستخدم المثبت');
      }
      const prev = deps.get(key);
      if (prev && want && prev.requested && want !== prev.requested) {
        notes.push('موديولين طلبوا ' + key + ' بنسختين (' + prev.requested + ' و ' + want + ') والأداة ثبّتهم على ' + allowed.version);
      }
      const record = {
        coordinate: key,
        version: allowed.version,
        requested: want || allowed.version,
        license: allowed.license,
        source: allowed.source,
        module: title
      };
      deps.set(key, record);
      depsByModule[meta.id] = (depsByModule[meta.id] || []).concat([
        { coordinate: key, version: allowed.version }
      ]);
    });

    (meta.capabilities || []).forEach(function (c) { capabilities.add(String(c)); });

    (meta.permissions || []).forEach(function (p) {
      const key = String(p);
      perms.set(key, (perms.get(key) || []).concat([title]));
    });

    const man = meta.manifest || {};
    ['services', 'receivers', 'activities', 'providers'].forEach(function (kind) {
      (man[kind] || []).forEach(function (comp) {
        const name = String(comp.name || '');
        if (!name) return;
        const key = kind + ':' + name;
        const prev = components.get(key);
        if (!prev) {
          components.set(key, { kind: kind, name: name, def: Object.assign({}, comp), modules: [title] });
          return;
        }
        const stripTypes = function (o) {
          const c = Object.assign({}, o);
          delete c.foregroundServiceType;
          return JSON.stringify(c, Object.keys(c).sort());
        };
        if (stripTypes(prev.def) !== stripTypes(comp)) {
          problems.push('موديول "' + prev.modules[0] + '" وموديول "' + title + '" بيضيفوا نفس الـ ' + kind + ' (' + name + ') بإعدادات مختلفة');
          return;
        }
        const merged = Array.from(new Set(splitTypes(prev.def.foregroundServiceType).concat(splitTypes(comp.foregroundServiceType))));
        if (merged.length) prev.def.foregroundServiceType = merged.join('|');
        prev.modules.push(title);
      });
    });
  });

  Array.from(deps.keys()).forEach(function (key) {
    const allowed = ALLOWED[key] || {};
    (allowed.conflictsWith || []).forEach(function (other) {
      if (deps.has(other)) {
        problems.push('تعارض مكتبات: ' + key + ' مش متوافق مع ' + other + '، ومش ممكن يشتغلوا في نفس البناء');
      }
    });
  });

  return {
    problems: problems,
    notes: notes,
    deps: Array.from(deps.values()),
    depsByModule: depsByModule,
    components: Array.from(components.values()),
    permissions: Array.from(perms.keys()),
    capabilities: Array.from(capabilities)
  };
}

module.exports = { checkContract: checkContract, BASE_MIN_SDK: BASE_MIN_SDK };
