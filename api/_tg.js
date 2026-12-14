// Telegram connection checks.
//
// A build must never ship with a bot token Telegram rejects or with no chat id:
// that produced an app that looked fine and could not deliver anything.
async function getMe(token) {
  const res = await fetch('https://api.telegram.org/bot' + token + '/getMe');
  const body = await res.json().catch(function () { return null; });
  if (!res.ok || !body || !body.ok) {
    return { ok: false, error: (body && body.description) || ('HTTP ' + res.status) };
  }
  return { ok: true, bot: body.result };
}

async function findChatId(token) {
  const res = await fetch('https://api.telegram.org/bot' + token + '/getUpdates?limit=20');
  const body = await res.json().catch(function () { return null; });
  if (!res.ok || !body || !body.ok) return null;
  const updates = body.result || [];
  for (let i = updates.length - 1; i >= 0; i -= 1) {
    const msg = updates[i].message || updates[i].edited_message || (updates[i].my_chat_member || {}).chat;
    const chat = msg && (msg.chat || msg);
    if (chat && chat.id) return String(chat.id);
  }
  return null;
}

async function checkTelegram(data) {
  const token = String((data || {}).token || '').trim();
  if (!token) return { ok: false, error: 'توكن البوت مطلوب' };
  const me = await getMe(token);
  if (!me.ok) {
    return { ok: false, error: 'تليجرام رفض التوكن (' + me.error + '). خد التوكن من BotFather تاني.' };
  }
  let chatId = String((data || {}).chatId || '').trim();
  if (!chatId) {
    chatId = await findChatId(token);
    if (!chatId) {
      return {
        ok: false,
        bot: me.bot,
        error: 'البوت شغال بس مفيش رسالة وصلته. افتح تليجرام، ابعت للبوت @' + me.bot.username + ' أي رسالة (مثلاً /start)، وبعدها جرّب تاني.'
      };
    }
  }
  return { ok: true, bot: me.bot, chatId: chatId };
}

module.exports = { checkTelegram: checkTelegram, getMe: getMe, findChatId: findChatId };
