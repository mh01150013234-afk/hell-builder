const { readCatalog, OWNER, TEMPLATE } = require('./_gh');

module.exports = async function (req, res) {
  try {
    const catalog = await readCatalog();
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      modules: catalog.modules,
      meta: { owner: OWNER, template: TEMPLATE }
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
