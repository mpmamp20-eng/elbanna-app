const express = require('express');
const prisma = require('../lib/db');
const audit = require('../lib/audit');
const { notify } = require('../lib/notify');
const T = require('../lib/time');
const { requirePerm, ownerOnly, can } = require('../lib/auth');
const router = express.Router();
const names = async (rows) => { const u = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId))] } } }); const m = Object.fromEntries(u.map((x) => [x.id, x.displayName])); return rows.map((r) => ({ ...r, userName: m[r.userId] || '' })); };
const TYPES = { annual: 'سنوية', sick: 'مرضية', unpaid: 'بدون مرتب', other: 'أخرى' };

// ---- leaves ----
router.get('/leaves', async (req, res) => {
  const where = req.user.role === 'owner' ? {} : { userId: req.user.id };
  const rows = await prisma.leave.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 });
  res.json({ leaves: await names(rows), balance: req.user.leaveBalance });
});
router.post('/leaves', requirePerm('leave.request'), async (req, res) => {
  const b = req.body || {};
  const type = TYPES[b.type] ? b.type : 'other';
  const days = parseInt(b.days, 10);
  if (!days || days < 1 || days > 60) return res.status(400).json({ error: 'bad_days' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.fromDay || ''))) return res.status(400).json({ error: 'bad_date' });
  if (type === 'sick' && !String(b.reason || '').trim()) return res.status(400).json({ error: 'reason_required' });
  const l = await prisma.leave.create({ data: { userId: req.user.id, type, fromDay: b.fromDay, days, reason: b.reason ? String(b.reason).slice(0, 500) : null } });
  await notify({ title: `طلب إجازة ${TYPES[type]} من ${req.user.displayName}`, body: `${days} يوم من ${b.fromDay}${b.reason ? ' | ' + b.reason : ''}`, kind: 'leave', link: 'requests' });
  res.json({ leave: l });
});
router.patch('/leaves/:id', ownerOnly, async (req, res) => {
  const l = await prisma.leave.findUnique({ where: { id: req.params.id } });
  if (!l || l.status !== 'pending') return res.status(400).json({ error: 'not_pending' });
  const st = req.body.status === 'approved' ? 'approved' : 'rejected';
  const upd = await prisma.leave.update({ where: { id: l.id }, data: { status: st, note: req.body.note ? String(req.body.note).slice(0, 300) : null, decidedAt: new Date() } });
  if (st === 'approved' && l.type === 'annual') await prisma.user.update({ where: { id: l.userId }, data: { leaveBalance: { decrement: l.days } } });
  await notify({ toUserId: l.userId, title: st === 'approved' ? 'تمت الموافقة على إجازتك' : 'تم رفض طلب الإجازة', body: req.body.note || null, kind: 'leave' });
  await audit(req, { action: 'leave_' + st, entity: 'leave', entityId: l.id });
  res.json({ leave: upd });
});

// ---- advances ----
router.get('/advances', async (req, res) => {
  const where = req.user.role === 'owner' ? {} : { userId: req.user.id };
  res.json({ advances: await names(await prisma.advance.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 })) });
});
router.post('/advances', requirePerm('advance.request'), async (req, res) => {
  const amount = parseFloat(req.body.amount);
  if (!(amount > 0) || amount > 1000000) return res.status(400).json({ error: 'bad_amount' });
  const a = await prisma.advance.create({ data: { userId: req.user.id, amount, reason: req.body.reason ? String(req.body.reason).slice(0, 300) : null } });
  await notify({ title: `طلب سلفة من ${req.user.displayName}`, body: `${amount} جنيه${req.body.reason ? ' | ' + req.body.reason : ''}`, kind: 'advance', link: 'requests' });
  res.json({ advance: a });
});
router.patch('/advances/:id', ownerOnly, async (req, res) => {
  const a = await prisma.advance.findUnique({ where: { id: req.params.id } });
  if (!a || a.status !== 'pending') return res.status(400).json({ error: 'not_pending' });
  const st = req.body.status === 'approved' ? 'approved' : 'rejected';
  const upd = await prisma.advance.update({ where: { id: a.id }, data: { status: st, note: req.body.note ? String(req.body.note).slice(0, 300) : null, month: st === 'approved' ? (req.body.month || T.month()) : null, decidedAt: new Date() } });
  await notify({ toUserId: a.userId, title: st === 'approved' ? `تمت الموافقة على سلفتك (${a.amount} ج)` : 'تم رفض طلب السلفة', body: req.body.note || null, kind: 'advance' });
  await audit(req, { action: 'advance_' + st, entity: 'advance', entityId: a.id, meta: { amount: a.amount } });
  res.json({ advance: upd });
});

// ---- daily reports ----
router.get('/reports', async (req, res) => {
  const day = String(req.query.day || T.today());
  const where = req.user.role === 'owner' ? { day } : { userId: req.user.id };
  const rows = await prisma.dailyReport.findMany({ where, orderBy: { createdAt: 'desc' }, take: 60 });
  res.json({ reports: await names(rows) });
});
router.post('/reports', requirePerm('reports.daily'), async (req, res) => {
  const done = String((req.body && req.body.done) || '').trim();
  if (done.length < 3) return res.status(400).json({ error: 'report_empty' });
  const day = T.today();
  const r = await prisma.dailyReport.upsert({ where: { userId_day: { userId: req.user.id, day } }, update: { done: done.slice(0, 3000), issues: req.body.issues ? String(req.body.issues).slice(0, 1500) : null }, create: { userId: req.user.id, day, done: done.slice(0, 3000), issues: req.body.issues ? String(req.body.issues).slice(0, 1500) : null } });
  await notify({ title: `تقرير يومي من ${req.user.displayName}`, body: done.slice(0, 120), kind: 'report', link: 'reports' });
  res.json({ report: r });
});
module.exports = router;
