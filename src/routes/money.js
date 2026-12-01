const express = require('express');
const prisma = require('../lib/db');
const audit = require('../lib/audit');
const { notify } = require('../lib/notify');
const settings = require('../lib/settings');
const T = require('../lib/time');
const { softDelete } = require('./trash');
const { requirePerm, ownerOnly, can } = require('../lib/auth');
const router = express.Router();
const money = (x) => Math.max(0, Math.round((parseFloat(x) || 0) * 100) / 100);
const sum = (rows, t) => rows.filter((r) => r.type === t).reduce((s, r) => s + r.amount, 0);

// ---- income / expenses ----
router.get('/txns', requirePerm('expenses.view'), async (req, res) => {
  const day = req.query.day ? String(req.query.day) : null; const month = String(req.query.month || '');
  const where = { ...(day ? { day } : month ? { day: { startsWith: month } } : { day: { startsWith: T.month() } }) };
  const rows = await prisma.txn.findMany({ where, orderBy: { createdAt: 'desc' }, take: 300 });
  res.json({ txns: rows, income: sum(rows, 'income'), expense: sum(rows, 'expense') });
});
router.post('/txns', async (req, res) => {
  const type = req.body.type === 'income' ? 'income' : 'expense';
  if (!can(req, type === 'income' ? 'income.create' : 'expenses.create')) return res.status(403).json({ error: 'forbidden' });
  const amount = money(req.body.amount); if (!amount || amount > 10000000) return res.status(400).json({ error: 'bad_amount' });
  const t = await prisma.txn.create({ data: { type, amount, category: req.body.category ? String(req.body.category).slice(0, 40) : null, note: req.body.note ? String(req.body.note).slice(0, 300) : null, day: T.today(), userId: req.user.id, userName: req.user.displayName } });
  await notify({ title: `${type === 'income' ? 'إيراد' : 'مصروف'} ${amount} ج`, body: `${t.category || ''} ${t.note || ''} | ${req.user.displayName}`, kind: 'money', link: 'cash' });
  await audit(req, { action: 'txn_' + type, entity: 'txn', entityId: t.id, meta: { amount } });
  res.json({ txn: t });
});
// closed days cannot be edited; deleting a txn is owner only and logged
router.delete('/txns/:id', requirePerm('expenses.delete'), (req, res) => softDelete(req, res, 'txn', req.params.id, async (t) => {
  if (req.user.role !== 'owner' && t.userId !== req.user.id) return 'forbidden';
  if (await prisma.dayClose.findUnique({ where: { day: t.day } })) return 'day_closed';
}));
router.patch('/txns/:id', ownerOnly, async (req, res) => {
  const t = await prisma.txn.findUnique({ where: { id: req.params.id } }); if (!t) return res.status(404).json({ error: 'not_found' });
  if (await prisma.dayClose.findUnique({ where: { day: t.day } })) return res.status(400).json({ error: 'day_closed' });
  const b = req.body || {}; const d = {};
  if (b.amount !== undefined) { const a = money(b.amount); if (!a || a > 10000000) return res.status(400).json({ error: 'bad_amount' }); d.amount = a; }
  if (b.category !== undefined) d.category = b.category ? String(b.category).slice(0, 40) : null;
  if (b.note !== undefined) d.note = b.note ? String(b.note).slice(0, 300) : null;
  const u = await prisma.txn.update({ where: { id: t.id }, data: d }); await audit(req, { action: 'txn_updated', entity: 'txn', entityId: t.id, meta: d });
  res.json({ txn: u });
});
// ---- day close (owner) ----
router.get('/dayclose', ownerOnly, async (req, res) => {
  const day = String(req.query.day || T.today());
  const [rows, closed] = await Promise.all([prisma.txn.findMany({ where: { day } }), prisma.dayClose.findUnique({ where: { day } })]);
  res.json({ day, income: sum(rows, 'income'), expense: sum(rows, 'expense'), expected: sum(rows, 'income') - sum(rows, 'expense'), closed });
});
router.post('/dayclose', ownerOnly, async (req, res) => {
  const day = T.today();
  if (await prisma.dayClose.findUnique({ where: { day } })) return res.status(400).json({ error: 'day_closed' });
  const rows = await prisma.txn.findMany({ where: { day } }); const expected = sum(rows, 'income') - sum(rows, 'expense');
  const counted = money(req.body.counted);
  const c = await prisma.dayClose.create({ data: { day, expected, counted, diff: counted - expected, note: req.body.note ? String(req.body.note).slice(0, 300) : null, closedBy: req.user.displayName } });
  await audit(req, { action: 'day_closed', entity: 'dayclose', entityId: day, meta: { expected, counted } });
  res.json({ closed: c });
});
// ---- custody (owner gives employee money/items; employee sees own) ----
router.get('/custody', async (req, res) => {
  const where = req.user.role === 'owner' ? {} : { userId: req.user.id };
  const rows = await prisma.custody.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 });
  const u = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId))] } } });
  res.json({ custody: rows.map((r) => ({ ...r, userName: (u.find((x) => x.id === r.userId) || {}).displayName })) });
});
router.post('/custody', ownerOnly, async (req, res) => {
  const amount = money(req.body.amount); if (!amount) return res.status(400).json({ error: 'bad_amount' });
  const c = await prisma.custody.create({ data: { userId: req.body.userId, amount, note: req.body.note ? String(req.body.note).slice(0, 300) : null } });
  await notify({ toUserId: c.userId, title: `عهدة جديدة ${amount} ج`, body: c.note, kind: 'custody' });
  await audit(req, { action: 'custody_created', entity: 'custody', entityId: c.id, meta: { amount } });
  res.json({ custody: c });
});
router.post('/custody/:id/settle', ownerOnly, async (req, res) => {
  const c = await prisma.custody.update({ where: { id: req.params.id }, data: { status: 'settled', settledAt: new Date() } });
  await audit(req, { action: 'custody_settled', entity: 'custody', entityId: c.id }); res.json({ custody: c });
});

// ---- overview for the customers/shop side ----
router.get('/shop-overview', requirePerm('repairs.view'), async (req, res) => {
  const day = T.today();
  const [byStatus, customers, todayTx, parts, recent] = await Promise.all([
    prisma.repair.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.customer.count(),
    prisma.txn.findMany({ where: { day } }),
    prisma.part.findMany(),
    prisma.repair.findMany({ orderBy: { createdAt: 'desc' }, take: 5 }),
  ]);
  const c = Object.fromEntries(byStatus.map((x) => [x.status, x._count._all]));
  const isOwner = can(req, '*');
  res.json({ customers, open: (c.received || 0) + (c.inspected || 0), ready: c.repaired || 0, delivered: c.delivered || 0, rejected: c.rejected || 0, byStatus: c,
    todayIncome: isOwner ? sum(todayTx, 'income') : undefined, todayExpense: isOwner ? sum(todayTx, 'expense') : undefined, lowStock: parts.filter((p) => p.qty <= p.minQty).length,
    recent: recent.map((r) => ({ id: r.id, no: r.no, status: r.status, brand: r.brand === 'أخرى' ? r.brandOther : r.brand, model: r.model })) });
});
module.exports = router;
