// Reads a public Android repo and reports the features it actually contains,
// with the evidence for each one (manifest entry, gradle dependency, or file name).
// Deliberately conservative: every feature needs evidence, nothing is guessed.
const { gh } = require('./_gh');

const MAX_GRADLE = 6;
const MAX_SOURCES = 60;

function parseRepo(input) {
  const text = String(input || '').trim();
  const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/tree\/([\w.\/-]+))?\/?$/.exec(text);
  if (!m) {
    const short = /^([\w.-]+)\/([\w.-]+)$/.exec(text);
    if (!short) throw Object.assign(new Error('اكتب لينك ريبو جيت هاب أو owner/repo'), { status: 400 });
    return { owner: short[1], repo: short[2], ref: null };
  }
  return { owner: m[1], repo: m[2], ref: m[3] || null };
}

async function readFile(owner, repo, path, ref) {
  try {
    const data = await gh('/repos/' + owner + '/' + repo + '/contents/' + path + '?ref=' + ref);
    if (!data || Array.isArray(data) || !data.content) return '';
    return Buffer.from(data.content, 'base64').toString('utf8');
  } catch (e) {
    return '';
  }
}

const LIB_RULES = [
  { re: /androidx\.camera|camera2|camerax|camera-core/i, id: 'camera', title: 'كاميرا', lib: true },
  { re: /zxing|barcode|mlkit.*barcode/i, id: 'qr', title: 'ماسح باركود/QR', lib: true },
  { re: /firebase-messaging|onesignal|push/i, id: 'push', title: 'إشعارات Push', lib: true },
  { re: /work-runtime|androidx\.work/i, id: 'background', title: 'مهام في الخلفية', lib: true },
  { re: /room-|sqlite|realm|objectbox/i, id: 'database', title: 'قاعدة بيانات محلية', lib: true },
  { re: /retrofit|okhttp|ktor-client|volley/i, id: 'network', title: 'اتصال بـ API', lib: true },
  { re: /billing|play-services-pay/i, id: 'billing', title: 'دفع داخل التطبيق', lib: true },
  { re: /play-services-maps|mapbox|osmdroid|maps-compose/i, id: 'maps', title: 'خرائط', lib: true },
  { re: /exoplayer|media3|videoview/i, id: 'video', title: 'مشغل فيديو', lib: true },
  { re: /admob|play-services-ads|applovin|unityads/i, id: 'ads', title: 'إعلانات', lib: true },
  { re: /datastore|preference/i, id: 'prefs', title: 'إعدادات محفوظة', lib: true },
  { re: /webkit|webview|chrome-tabs/i, id: 'webview', title: 'متصفح داخلي', lib: true },
  { re: /glide|coil|picasso|image-loader/i, id: 'images', title: 'تحميل وعرض صور', lib: true },
  { re: /biometric/i, id: 'biometric', title: 'بصمة', lib: true },
  { re: /location|play-services-location/i, id: 'location', title: 'الموقع', lib: true },
  { re: /security-crypto|sqlcipher/i, id: 'crypto', title: 'تشفير محلي', lib: true },
  { re: /compose/i, id: 'compose', title: 'واجهات Jetpack Compose', lib: true },
  { re: /wear|watchface/i, id: 'wear', title: 'ساعة ذكية', lib: true }
];

const PERMISSION_TITLES = {
  'android.permission.CAMERA': 'كاميرا',
  'android.permission.POST_NOTIFICATIONS': 'إشعارات',
  'android.permission.ACCESS_FINE_LOCATION': 'موقع دقيق',
  'android.permission.ACCESS_COARSE_LOCATION': 'موقع تقريبي',
  'android.permission.RECORD_AUDIO': 'تسجيل صوت',
  'android.permission.READ_EXTERNAL_STORAGE': 'قراءة الملفات',
  'android.permission.WRITE_EXTERNAL_STORAGE': 'كتابة الملفات',
  'android.permission.READ_MEDIA_IMAGES': 'قراءة الصور',
  'android.permission.INTERNET': 'إنترنت',
  'android.permission.VIBRATE': 'اهتزاز',
  'android.permission.FLASHLIGHT': 'فلاش',
  'android.permission.BLUETOOTH_CONNECT': 'بلوتوث',
  'android.permission.RECEIVE_BOOT_COMPLETED': 'تشغيل مع الجهاز',
  'android.permission.FOREGROUND_SERVICE': 'خدمة في المقدمة',
  'android.permission.SYSTEM_ALERT_WINDOW': 'طبقة فوق التطبيقات',
  'android.permission.QUERY_ALL_PACKAGES': 'قراءة التطبيقات المثبتة'
};

async function analyze(input, refOverride) {
  const { owner, repo, ref } = parseRepo(input);
  const info = await gh('/repos/' + owner + '/' + repo);
  const branch = refOverride || ref || info.default_branch;
  const tree = await gh('/repos/' + owner + '/' + repo + '/git/trees/' + branch + '?recursive=1');
  const blobs = (tree.tree || []).filter(function (t) { return t.type === 'blob'; }).map(function (t) { return t.path; });

  const manifests = blobs.filter(function (p) { return /(^|\/)src\/main\/AndroidManifest\.xml$/.test(p); });
  const manifestPath = manifests.sort(function (a, b) { return a.length - b.length; })[0] || null;
  const manifest = manifestPath ? await readFile(owner, repo, manifestPath, branch) : '';

  const gradlePaths = blobs
    .filter(function (p) {
      return /(^|\/)(build\.gradle(\.kts)?|settings\.gradle(\.kts)?|libs\.versions\.toml)$/.test(p);
    })
    .slice(0, MAX_GRADLE);
  let gradleText = '';
  for (const p of gradlePaths) gradleText += '\n' + (await readFile(owner, repo, p, branch));

  const sources = blobs.filter(function (p) { return /\.(kt|java)$/.test(p); });
  const nameText = sources.join('\n');

  const permissions = [];
  const permRe = /uses-permission[^>]*android:name="([^"]+)"/g;
  let pm;
  while ((pm = permRe.exec(manifest))) permissions.push(pm[1]);
  const uniquePermissions = Array.from(new Set(permissions));

  const features = [];
  const seen = {};

  function add(id, title, why, extra) {
    if (seen[id]) {
      if (why && seen[id].why.indexOf(why) === -1) seen[id].why += '، ' + why;
      return;
    }
    const entry = Object.assign({ id: id, title: title, why: why, permissions: [] }, extra || {});
    seen[id] = entry;
    features.push(entry);
  }

  // Torch / flashlight: manifest feature, class names, or camera2 torch calls
  const torchHits = [];
  if (/android\.hardware\.camera\.flash/.test(manifest)) torchHits.push('uses-feature camera.flash');
  const torchFiles = sources.filter(function (p) { return /flash|torch|light/i.test(p); });
  if (torchFiles.length) torchHits.push(torchFiles.slice(0, 2).join(', '));
  if (torchHits.length) add('torch', 'كشاف / فلاش', torchHits.join('، '), { hardware: true });

  // Quick settings tile
  if (/TileService/.test(manifest)) add('tile', 'اختصار في الإعدادات السريعة', 'TileService في المانيفست');

  // Widgets
  if (/android\.appwidget\.provider/.test(manifest)) add('widget', 'ويدجت على الشاشة الرئيسية', 'appwidget provider في المانيفست');

  // Screens
  const activities = (manifest.match(/<activity[\s>]/g) || []).length;
  const services = (manifest.match(/<service[\s>]/g) || []).length;
  const receivers = (manifest.match(/<receiver[\s>]/g) || []).length;

  // Feature names visible in the source tree (file names only, no code copied)
  const FILE_RULES = [
    { id: 'strobe', title: 'وميض / SOS', re: /strobe|sos|blink|morse/i },
    { id: 'brightness', title: 'تحكم في سطوع الشاشة', re: /bright|dim/i },
    { id: 'tile', title: 'اختصار في الإعدادات السريعة', re: /tile/i },
    { id: 'widget', title: 'ويدجت على الشاشة الرئيسية', re: /widget/i },
    { id: 'settings', title: 'شاشة إعدادات', re: /setting|preference/i },
    { id: 'notifications', title: 'إشعارات', re: /notif/i },
    { id: 'qr', title: 'ماسح باركود/QR', re: /qr|barcode|scan/i },
    { id: 'login', title: 'تسجيل دخول', re: /login|signin|auth/i },
    { id: 'chat', title: 'محادثة', re: /chat|message/i },
    { id: 'player', title: 'مشغل وسائط', re: /player|exo|video|music/i },
    { id: 'timer', title: 'مؤقت / عداد', re: /timer|stopwatch|countdown|alarm/i },
    { id: 'sync', title: 'مزامنة أو نسخ احتياطي', re: /sync|backup|export|import/i },
    { id: 'profile', title: 'ملف مستخدم', re: /profile(activity|fragment|screen|page)|userprofile/i }
  ];
  const basenames = sources.map(function (p) { return p.split('/').pop().replace(/\.(kt|java)$/, ''); });
  FILE_RULES.forEach(function (rule) {
    const hits = basenames.filter(function (b) { return rule.re.test(b); });
    if (hits.length) {
      add(rule.id, rule.title, 'ملفات: ' + hits.slice(0, 2).join(', '));
    }
  });

  // Libraries
  const deps = [];
  const depRe = /(?:implementation|api|kapt|ksp|compileOnly)\s*\(?\s*["']([\w.-]+):([\w.-]+)(?::([\w.$-]+))?["']/g;
  let dm;
  while ((dm = depRe.exec(gradleText))) deps.push(dm[1] + ':' + dm[2] + (dm[3] ? ':' + dm[3] : ''));
  const catalogRe = /module\s*=\s*["']([\w.-]+):([\w.-]+)["']/g;
  let cm2;
  while ((cm2 = catalogRe.exec(gradleText))) deps.push(cm2[1] + ':' + cm2[2]);
  const uniqueDeps = Array.from(new Set(deps));

  uniqueDeps.forEach(function (dep) {
    for (const rule of LIB_RULES) {
      if (rule.re.test(dep)) {
        add(rule.id, rule.title, 'مكتبة ' + dep.split(':').slice(0, 2).join(':'), { library: dep.split(':').slice(0, 2).join(':') });
        break;
      }
    }
  });

  // Permission-derived features
  uniquePermissions.forEach(function (perm) {
    if (perm === 'android.permission.CAMERA') add('camera_perm', 'كاميرا (إذن)', 'إذن CAMERA في المانيفست');
    if (perm === 'android.permission.POST_NOTIFICATIONS') add('notifications', 'إشعارات', 'إذن POST_NOTIFICATIONS');
    if (perm === 'android.permission.RECORD_AUDIO') add('audio', 'تسجيل صوت', 'إذن RECORD_AUDIO');
  });

  // Sensors
  if (/SensorManager|TYPE_ROTATION_VECTOR|TYPE_ACCELEROMETER/.test(nameText)) {
    add('sensors', 'حساسات الجهاز', 'استخدام SensorManager في الكود');
  }
  // Torch via CameraManager in code
  if (!seen.torch && /setTorchMode|FLASH_MODE_TORCH/.test(nameText)) {
    add('torch', 'كشاف / فلاش', 'setTorchMode في الكود', { hardware: true });
  }

  features.forEach(function (f) {
    f.permissions = uniquePermissions.filter(function (p) {
      if (f.id === 'torch' || f.id === 'camera' || f.id === 'camera_perm') return p === 'android.permission.CAMERA';
      if (f.id === 'notifications' || f.id === 'push') return p === 'android.permission.POST_NOTIFICATIONS';
      if (f.id === 'audio') return p === 'android.permission.RECORD_AUDIO';
      if (f.id === 'location') return p.indexOf('LOCATION') !== -1;
      return false;
    });
  });

  return {
    repo: info.full_name,
    url: info.html_url,
    description: info.description || '',
    stars: info.stargazers_count,
    license: info.license ? info.license.spdx_id : null,
    branch: branch,
    manifest: manifestPath,
    stats: {
      activities: activities,
      services: services,
      receivers: receivers,
      sourceFiles: sources.length,
      dependencies: uniqueDeps.length
    },
    permissions: uniquePermissions.map(function (p) { return { id: p, title: PERMISSION_TITLES[p] || p.replace('android.permission.', '') }; }),
    dependencies: uniqueDeps.slice(0, 40),
    features: features
  };
}

module.exports = { analyze: analyze };
