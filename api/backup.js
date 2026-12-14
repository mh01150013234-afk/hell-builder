// One-tap backup: catalog + every module file, zipped and sent to the phone.
// No third-party service is involved beyond his own GitHub account, and the zip
// is built here with no dependencies.
const { gh, readCatalog, OWNER, TEMPLATE } = require('./_gh');

const CRC_TABLE = (function () {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0 ^ -1;
  for (let i = 0; i < buf.length; i += 1) c = (c >>> 8) ^ CRC_TABLE[(c ^ buf[i]) & 0xff];
  return (c ^ -1) >>> 0;
}

function zipStore(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  files.forEach(function (f) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(String(f.data), 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, nameBuf, data);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0x21, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([cd, nameBuf]));

    offset += local.length + nameBuf.length + data.length;
  });
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat(parts.concat([centralBuf, end]));
}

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
