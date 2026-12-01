const webpush = require('web-push');
const prisma = require('./db');
const ok = !!(process.env.VAPID_PUBLIC && process.env.VAPID_PRIVATE);
if (ok) webpush.setVapidDetails('mailto:admin@elbanna.app', process.env.VAPID_PUBLIC, process.env.VAPID_PRIVATE);
async function send({ toUserId, title, body, link }) {
  if (!ok) return;
  const where = toUserId ? { userId: toUserId } : { user: { role: 'owner' } };
  const subs = await prisma.pushSub.findMany({ where });
  const payload = JSON.stringify({ title, body: body || '', link: link || '/' });
  await Promise.all(subs.map(async (s) => {
    try { await webpush.sendNotification(s.data, payload); }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await prisma.pushSub.delete({ where: { id: s.id } }).catch(() => {}); }
  }));
}
module.exports = { send, enabled: ok, publicKey: process.env.VAPID_PUBLIC || null };
