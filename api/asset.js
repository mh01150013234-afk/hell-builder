const { gh, OWNER, TEMPLATE } = require('./_gh');

// Serves the template's web assets to the live preview. Two reasons this exists:
// raw.githubusercontent.com sends text/plain + nosniff (browsers refuse to run it
// as a script) and its CDN lags a push by minutes. Reading through the contents
// API keeps the template as the single source of truth and stays fresh.
module.exports = async function (req, res) {
  const path = String(req.query.path || '');
  if (!/^(hell\.js|style\.css|modules\/[a-z0-9-]{1,40}\.js)$/.test(path)) {
    res.status(400).json({ error: 'bad path' });
    return;
  }
  try {
    const file = await gh(
      '/repos/' + OWNER + '/' + TEMPLATE + '/contents/app/src/main/assets/' + path + '?ref=main'
    );
    const body = Buffer.from(file.content || '', 'base64').toString('utf8');
    res.setHeader('Content-Type', path.endsWith('.css') ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(body);
  } catch (e) {
    res.status(e.status === 404 ? 404 : 500).json({ error: e.message });
  }
};
