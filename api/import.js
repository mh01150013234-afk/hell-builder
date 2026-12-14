const { analyze } = require('./_analyze');
const propose = require('./_propose');

module.exports = async function (req, res) {
  // POST with propose:true turns the project into a draft module proposal.
  if (req.method === 'POST' && (req.body || {}).propose) {
    return propose(req, res);
  }
  const input = req.method === 'POST' ? (req.body || {}).repo : req.query.repo;
  try {
    const result = await analyze(input, req.query.ref);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(result);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
};
