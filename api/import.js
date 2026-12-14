const { analyze } = require('./_analyze');

module.exports = async function (req, res) {
  const input = req.method === 'POST' ? (req.body || {}).repo : req.query.repo;
  try {
    const result = await analyze(input, req.query.ref);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(result);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
};
