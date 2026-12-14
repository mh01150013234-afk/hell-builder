// Check a Telegram bot token and find the chat id for the connection step.
const { checkTelegram } = require('./_tg');

module.exports = async function (req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST only' });
    return;
  }
  try {
    const result = await checkTelegram(req.body || {});
    res.status(result.ok ? 200 : 400).json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
