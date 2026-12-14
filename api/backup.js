// One-tap backup: catalog + every module file, zipped and sent to the phone.
// No third-party service is involved beyond his own GitHub account, and the zip
// is built here with no dependencies.
const { gh, readCatalog, OWNER, TEMPLATE } = require('./_gh');
const { zipStore } = require('./_zip');

module.exports = async function (req, res) {
  try {
    const catalog = await readCatalog();
    const files = [];
    files.push({
      name: 'README.txt',
      data: [
        'نسخة احتياطية من كتالوج Hell Builder وموديولاته',
        'التاريخ: ' + new Date().toISOString(),
        '',
        'catalog.json      = كتالوج الموديولات (الأسماء، الأوصاف، الأذونات، مصدر كل موديول)',
        'modules/<id>.js   = كود الشاشة لكل موديول',
        'modules/<id>.json = بيانات الموديول (الاسم، الأيقونة، الأذونات)',
        '',
        'كل ده نسخة من ريبو hell-builder الخاص وريبو hell-app-template على حسابك.',
        'لو السيرفر أو جيت هاب وقع، الملفات دي معاك على التليفون.'
      ].join('\n')
    });
    files.push({ name: 'catalog.json', data: JSON.stringify({ modules: catalog.modules }, null, 2) });

    let listing = [];
    try {
      listing = await gh('/repos/' + OWNER + '/' + TEMPLATE + '/contents/app/src/main/assets/modules?ref=main');
    } catch (e) {
      listing = [];
    }
    for (const entry of listing) {
      if (!entry || !entry.name) continue;
      if (!/\.(js|json)$/.test(entry.name)) continue;
      try {
        const file = await gh('/repos/' + OWNER + '/' + TEMPLATE + '/contents/app/src/main/assets/modules/' + entry.name + '?ref=main');
        files.push({ name: 'modules/' + entry.name, data: Buffer.from(file.content, 'base64') });
      } catch (e) {
        files.push({ name: 'modules/' + entry.name, data: '// تعذر تنزيل الملف ده وقت النسخ: ' + e.message });
      }
    }

    const zip = zipStore(files);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="hell-builder-backup-' + stamp + '.zip"');
    res.setHeader('Content-Length', String(zip.length));
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(zip);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
