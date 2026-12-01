const express = require('express');
const prisma = require('../lib/db');
const { today } = require('../lib/time');
const router = express.Router();

router.get('/home', async (req, res) => {
  const day = today();
  const unread = await prisma.notification.count({ where: { readAt: null, OR: req.user.role === 'owner' ? [{ toUserId: null }, { toUserId: req.user.id }] : [{ toUserId: req.user.id }] } });
  if (req.user.role === 'owner') {
    const [total, active, rows, pl, pa, reps, openTasks, leaves] = await Promise.all([
      prisma.user.count({ where: { role: 'employee' } }),
      prisma.user.count({ where: { role: 'employee', isActive: true } }),
      prisma.attendance.findMany({ where: { day, checkInAt: { not: null } } }),
      prisma.leave.count({ where: { status: 'pending' } }),
      prisma.advance.count({ where: { status: 'pending' } }),
      prisma.dailyReport.count({ where: { day } }),
      prisma.task.count({ where: { status: 'open' } }),
      prisma.leave.findMany({ where: { status: 'approved', fromDay: { lte: day } } }),
    ]);
    const dd = new Date(day + 'T12:00:00Z').getTime();
    const onLeave = leaves.filter((l) => new Date(l.fromDay + 'T12:00:00Z').getTime() + (l.days - 1) * 86400000 >= dd).length;
    const present = rows.length, late = rows.filter((r) => r.lateMinutes > 0).length;
    return res.json({ role: 'owner', day, total, active, present, late, onLeave, absent: Math.max(active - present - onLeave, 0), pendingLeaves: pl, pendingAdvances: pa, reports: reps, reportsMissing: Math.max(present - reps, 0), openTasks, unread });
  }
  const mine = await prisma.attendance.findUnique({ where: { userId_day: { userId: req.user.id, day } } });
  const [rep, tasks, pl, pa] = await Promise.all([
    prisma.dailyReport.findUnique({ where: { userId_day: { userId: req.user.id, day } } }),
    prisma.task.count({ where: { assignedTo: req.user.id, status: 'open' } }),
    prisma.leave.count({ where: { userId: req.user.id, status: 'pending' } }),
    prisma.advance.count({ where: { userId: req.user.id, status: 'pending' } }),
  ]);
  res.json({ role: 'employee', day, checkInAt: mine && mine.checkInAt, checkOutAt: mine && mine.checkOutAt, late: mine ? mine.lateMinutes : 0, reportDone: !!rep, openTasks: tasks, pending: pl + pa, unread, leaveBalance: req.user.leaveBalance, permCount: req.user.permissions.length });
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
