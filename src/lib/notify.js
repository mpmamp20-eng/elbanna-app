const prisma = require('./db');
// toUserId null = all owners
async function notify({ toUserId = null, title, body = null, kind = 'info', link = null }) {
  try { await prisma.notification.create({ data: { toUserId, title, body, kind, link } }); } catch (e) { console.error('notify', e.message); }
}
module.exports = { notify };
