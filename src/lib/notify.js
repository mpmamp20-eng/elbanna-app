const prisma = require('./db');
// toUserId null = all owners
async function notify({ toUserId = null, title, body = null, kind = 'info', link = null }) {
  try {
    await prisma.notification.create({ data: { toUserId, title, body, kind, link } });
    try { await require('./push').send({ toUserId, title, body, link }); } catch (e) { /* push optional */ }
  } catch (e) { console.error('notify', e.message); }
}
module.exports = { notify };
