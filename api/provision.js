// POST /api/provision { code }
// The built app trades its pairing code for the connection settings once, then
// keeps them on the device. The secret lives in the private builder repo, never
// in the public app repo and never inside the APK.
const { gh, OWNER, CATALOG_REPO } = require('./_gh');

module.exports = async function (req, res) {
  // The built app calls this from a WebView (origin "null"), so it needs CORS.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  const code = String((req.method === 'POST' ? (req.body || {}).code : req.query.code) || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(code)) {
    res.status(400).json({ error: 'كود غير صحيح' });
    return;
  }
  try {
    const file = await gh('/repos/' + OWNER + '/' + CATALOG_REPO + '/contents/connections/' + code + '.json?ref=main');
    const payload = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
    res.status(200).json({ channel: payload.channel, data: payload.data || {}, appName: payload.appName || '' });
  } catch (e) {
    if (e.status === 404) {
      res.status(404).json({ error: 'الكود مش موجود' });
      return;
    }
    res.status(500).json({ error: e.message });
  }
};
