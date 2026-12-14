// Encrypted signing-key backup: the app's private key as a password-protected
// PKCS12 keystore, plus the certificate and the password, in one zip.
const { zipStore } = require('./_zip');
const { loadKey } = require('./_signing');

module.exports = async function (req, res) {
  const app = String(req.query.app || '').trim();
  if (!/^hell-app-[a-z0-9-]+$/.test(app)) {
    res.status(400).json({ error: 'اسم التطبيق مش صح' });
    return;
  }
  try {
    const key = await loadKey(app);
    if (!key || !key.backupP12B64) {
      res.status(404).json({ error: 'مفيش مفتاح محفوظ للتطبيق ده' });
      return;
    }
    const files = [
      {
        name: 'README.txt',
        data: [
          'نسخة مفتاح توقيع التطبيق: ' + app,
          'البصمة (SHA-256): ' + key.fingerprint,
          'تاريخ الإنشاء: ' + key.createdAt,
          '',
          'signing-key.p12 = المفتاح الخاص + الشهادة، محمي بكلمة سر (PKCS12).',
          'كلمة السر: ' + key.backupPassword,
          '',
          'certificate.pem = الشهادة العامة.',
          '',
          'احتفظ بالملف ده بعيد. لو ضاع المفتاح، أي نسخة جديدة من التطبيق مش هتقدر تتثبت فوق القديمة.',
          'الهيل بيلدر عنده نسخة تانية في الريبو الخاص بتاعك.'
        ].join('\n')
      },
      { name: 'signing-key.p12', data: Buffer.from(key.backupP12B64, 'base64') },
      { name: 'certificate.pem', data: key.certPem || '' }
    ];
    const zip = zipStore(files);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="signing-key-' + app + '.zip"');
    res.setHeader('Content-Length', String(zip.length));
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(zip);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
