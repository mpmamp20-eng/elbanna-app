const express = require('express');
const prisma = require('../lib/db');
const { today } = require('../lib/time');
const router = express.Router();

router.get('/home', async (req, res) => {
  const day = today();
  if (req.user.role === 'owner') {
    const [total, active, present, unread] = await Promise.all([
      prisma.user.count({ where: { role: 'employee' } }),
      prisma.user.count({ where: { role: 'employee', isActive: true } }),
      prisma.attendance.count({ where: { day, checkInAt: { not: null } } }),
      prisma.notification.count({ where: { readAt: null, OR: [{ toUserId: null }, { toUserId: req.user.id }] } }),
    ]);
    return res.json({ role: 'owner', day, total, active, present, absent: Math.max(active - present, 0), unread });
  }
  const mine = await prisma.attendance.findUnique({ where: { userId_day: { userId: req.user.id, day } } });
  const unread = await prisma.notification.count({ where: { readAt: null, toUserId: req.user.id } });
  res.json({ role: 'employee', day, checkInAt: mine && mine.checkInAt, checkOutAt: mine && mine.checkOutAt, unread, permCount: req.user.permissions.length });
});

router.get('/notifications', async (req, res) => {
  const list = await prisma.notification.findMany({ where: { OR: req.user.role === 'owner' ? [{ toUserId: null }, { toUserId: req.user.id }] : [{ toUserId: req.user.id }] }, orderBy: { createdAt: 'desc' }, take: 50 });
  res.json({ notifications: list });
});
router.post('/notifications/read-all', async (req, res) => {
  await prisma.notification.updateMany({ where: { readAt: null, OR: req.user.role === 'owner' ? [{ toUserId: null }, { toUserId: req.user.id }] : [{ toUserId: req.user.id }] }, data: { readAt: new Date() } });
  res.json({ ok: true });
});
module.exports = router;
