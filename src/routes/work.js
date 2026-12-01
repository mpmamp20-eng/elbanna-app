const express = require('express');
const prisma = require('../lib/db');
const audit = require('../lib/audit');
const { notify } = require('../lib/notify');
const settings = require('../lib/settings');
const T = require('../lib/time');
const { requirePerm, ownerOnly } = require('../lib/auth');
const router = express.Router();
const { softDelete } = require('./trash');
const uname = async (ids) => { const u = await prisma.user.findMany({ where: { id: { in: [...new Set(ids)] } } }); return Object.fromEntries(u.map((x) => [x.id, x.displayName])); };

// ---- tasks ----
router.get('/tasks', async (req, res) => {
  const where = req.user.role === 'owner' ? {} : { assignedTo: req.user.id };
  const rows = await prisma.task.findMany({ where, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }], take: 150 });
  const m = await uname(rows.map((r) => r.assignedTo)); res.json({ tasks: rows.map((r) => ({ ...r, userName: m[r.assignedTo] })) });
});
router.post('/tasks', ownerOnly, async (req, res) => {
  const b = req.body || {}; if (!String(b.title || '').trim() || !b.assignedTo) return res.status(400).json({ error: 'name_required' });
  const t = await prisma.task.create({ data: { title: String(b.title).trim().slice(0, 120), details: b.details ? String(b.details).slice(0, 600) : null, assignedTo: b.assignedTo, dueDay: /^\d{4}-\d{2}-\d{2}$/.test(b.dueDay || '') ? b.dueDay : null } });
  await notify({ toUserId: t.assignedTo, title: 'مهمة جديدة لك', body: t.title, kind: 'task', link: 'tasks' });
  await audit(req, { action: 'task_created', entity: 'task', entityId: t.id }); res.json({ task: t });
});
router.post('/tasks/:id/done', async (req, res) => {
  const t = await prisma.task.findUnique({ where: { id: req.params.id } });
  if (!t || (req.user.role !== 'owner' && t.assignedTo !== req.user.id)) return res.status(404).json({ error: 'not_found' });
  const u = await prisma.task.update({ where: { id: t.id }, data: { status: t.status === 'done' ? 'open' : 'done', doneAt: t.status === 'done' ? null : new Date() } });
  if (u.status === 'done') await notify({ title: `${req.user.displayName} أنهى مهمة`, body: t.title, kind: 'task', link: 'tasks' });
  res.json({ task: u });
});
router.delete('/tasks/:id', ownerOnly, (req, res) => softDelete(req, res, 'task', req.params.id));
router.patch('/tasks/:id', ownerOnly, async (req, res) => {
  const b = req.body || {}; const d = {};
  if (b.title !== undefined && String(b.title).trim()) d.title = String(b.title).trim().slice(0, 120);
  if (b.details !== undefined) d.details = b.details ? String(b.details).slice(0, 600) : null;
  if (b.assignedTo) d.assignedTo = b.assignedTo;
  if (b.dueDay !== undefined) d.dueDay = /^\d{4}-\d{2}-\d{2}$/.test(b.dueDay || '') ? b.dueDay : null;
  res.json({ task: await prisma.task.update({ where: { id: req.params.id }, data: d }) });
});

// ---- announcements ----
router.get('/announcements', async (req, res) => res.json({ announcements: await prisma.announcement.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }) }));
router.post('/announcements', ownerOnly, async (req, res) => {
  const b = req.body || {}; if (!String(b.title || '').trim()) return res.status(400).json({ error: 'name_required' });
  const a = await prisma.announcement.create({ data: { title: String(b.title).trim().slice(0, 120), body: b.body ? String(b.body).slice(0, 800) : null } });
  const emps = await prisma.user.findMany({ where: { role: 'employee', isActive: true } });
  await Promise.all(emps.map((e) => notify({ toUserId: e.id, title: 'إعلان: ' + a.title, body: a.body, kind: 'announce' })));
  res.json({ announcement: a });
});
router.delete('/announcements/:id', ownerOnly, (req, res) => softDelete(req, res, 'announcement', req.params.id));
router.patch('/announcements/:id', ownerOnly, async (req, res) => {
  const b = req.body || {}; const d = {};
  if (b.title !== undefined && String(b.title).trim()) d.title = String(b.title).trim().slice(0, 120);
  if (b.body !== undefined) d.body = b.body ? String(b.body).slice(0, 800) : null;
  res.json({ announcement: await prisma.announcement.update({ where: { id: req.params.id }, data: d }) });
});

// ---- ratings ----
router.get('/ratings', async (req, res) => {
  const month = String(req.query.month || T.month());
  const rows = await prisma.rating.findMany({ where: req.user.role === 'owner' ? { month } : { userId: req.user.id }, orderBy: { month: 'desc' }, take: 60 });
  res.json({ month, ratings: rows });
});
router.post('/ratings', ownerOnly, async (req, res) => {
  const score = Math.min(5, Math.max(1, parseInt(req.body.score, 10) || 0)); const month = req.body.month || T.month();
  const r = await prisma.rating.upsert({ where: { userId_month: { userId: req.body.userId, month } }, update: { score, note: req.body.note || null }, create: { userId: req.body.userId, month, score, note: req.body.note || null } });
  await notify({ toUserId: r.userId, title: `تقييمك لشهر ${month}: ${score}/5`, body: r.note, kind: 'rating' });
  res.json({ rating: r });
});

// ---- payroll (owner) ----
async function payroll(month) {
  const s = await settings.getAll(); const n = T.daysInMonth(month); const today = T.today();
  const [users, att, leaves, advs] = await Promise.all([
    prisma.user.findMany({ where: { role: 'employee' }, orderBy: { displayName: 'asc' } }),
    prisma.attendance.findMany({ where: { day: { startsWith: month } } }),
    prisma.leave.findMany({ where: { status: 'approved' } }),
    prisma.advance.findMany({ where: { status: 'approved', month } }),
  ]);
  const wd = []; for (let d = 1; d <= n; d++) { const day = `${month}-${String(d).padStart(2, '0')}`; if (day <= today && !(s.weekend || [5]).includes(T.dow(day))) wd.push(day); }
  return users.map((u) => {
    const mine = att.filter((a) => a.userId === u.id && a.checkInAt);
    const days = new Set(mine.map((a) => a.day));
    const leaveDays = new Set(); leaves.filter((l) => l.userId === u.id).forEach((l) => { for (let i = 0; i < l.days; i++) { leaveDays.add(new Date(new Date(l.fromDay + 'T12:00:00Z').getTime() + i * 86400000).toISOString().slice(0, 10)); } });
    const unpaid = leaves.filter((l) => l.userId === u.id && l.type === 'unpaid').reduce((c, l) => c + l.days, 0);
    const absent = wd.filter((d) => !days.has(d) && !leaveDays.has(d)).length;
    const late = mine.reduce((x, a) => x + a.lateMinutes, 0), ot = mine.reduce((x, a) => x + a.overtimeMinutes, 0);
    const daily = u.baseSalary / 30; const shiftH = Math.max(1, (T.hhmmToMin(u.shiftEnd) - T.hhmmToMin(u.shiftStart)) / 60); const hourly = daily / shiftH;
    const lateDed = Math.round((late / 60) * hourly * 100) / 100, absDed = Math.round((absent + unpaid) * daily * 100) / 100, otPay = Math.round((ot / 60) * hourly * (s.overtimeRate || 1.5) * 100) / 100;
    const adv = advs.filter((a) => a.userId === u.id).reduce((x, a) => x + a.amount, 0);
    return { userId: u.id, name: u.displayName, base: u.baseSalary, presentDays: days.size, absentDays: absent, lateMinutes: late, overtimeMinutes: ot, lateDeduction: lateDed, absentDeduction: absDed, overtimePay: otPay, advances: adv, net: Math.round((u.baseSalary - lateDed - absDed + otPay - adv) * 100) / 100 };
  });
}
router.get('/payroll', ownerOnly, async (req, res) => { const month = String(req.query.month || T.month()); res.json({ month, rows: await payroll(month) }); });
router.payroll = payroll;
module.exports = router;
