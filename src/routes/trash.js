const router = require('express').Router();
const prisma = require('../lib/db');
const { ownerOnly, can } = require('../lib/auth');
const { notify } = require('../lib/notify');
const audit = require('../lib/audit');

const KINDS = {
  customer: { model: 'customer', ar: 'عميل', label: (x) => `${x.name} (عميل رقم ${x.no})` },
  repair: { model: 'repair', ar: 'أمر صيانة', label: (x) => `أمر صيانة #${x.no} - ${x.brand === 'أخرى' && x.brandOther ? x.brandOther : x.brand} ${x.model || ''}`.trim() },
  part: { model: 'part', ar: 'قطعة غيار', label: (x) => x.name },
  txn: { model: 'txn', ar: 'حركة مالية', label: (x) => `${x.type === 'income' ? 'إيراد' : 'مصروف'} ${x.amount} ${x.category || ''}`.trim() },
  task: { model: 'task', ar: 'مهمة', label: (x) => x.title },
  announcement: { model: 'announcement', ar: 'إعلان', label: (x) => x.title },
};

// Soft delete. An employee delete notifies the owner; the owner can see who deleted what and restore it.
async function softDelete(req, res, kind, id, check) {
  const K = KINDS[kind];
  const row = await prisma[K.model].findUnique({ where: { id } });
  if (!row) return res.status(404).json({ error: 'not_found' });
  if (check) { const err = await check(row); if (err) return res.status(400).json({ error: err }); }
  const isOwner = req.user.role === 'owner';
  if (!isOwner) await notify({ title: `${req.user.displayName} حذف ${K.ar}`, body: K.label(row) + ' (تقدر تسترجعه من المحذوفات)', kind: 'delete', link: 'trash' });
  await prisma[K.model].update({ where: { id }, data: { deletedAt: new Date(), deletedById: req.user.id, deletedBy: req.user.displayName } });
  await audit(req, { action: kind + '_deleted', entity: kind, entityId: id, meta: { label: K.label(row) } });
  res.json({ ok: true });
}

router.get('/trash', ownerOnly, async (req, res) => {
  const out = [];
  for (const [kind, K] of Object.entries(KINDS)) {
    const rows = await prisma[K.model].findMany({ where: { deletedAt: { not: null } }, orderBy: { deletedAt: 'desc' }, take: 100 });
    rows.forEach((r) => out.push({ kind, kindAr: K.ar, id: r.id, label: K.label(r), deletedBy: r.deletedBy, deletedAt: r.deletedAt, deletedByOwner: false }));
  }
  const owners = await prisma.user.findMany({ where: { role: 'owner' }, select: { id: true } }); const oid = new Set(owners.map((o) => o.id));
  out.sort((a, b) => new Date(b.deletedAt) - new Date(a.deletedAt));
  res.json({ items: out.slice(0, 200) });
});
router.post('/trash/:kind/:id/restore', ownerOnly, async (req, res) => {
  const K = KINDS[req.params.kind]; if (!K) return res.status(404).json({ error: 'not_found' });
  const r = await prisma[K.model].findUnique({ where: { id: req.params.id, deletedAt: { not: null } } });
  if (!r) return res.status(404).json({ error: 'not_found' });
  await prisma[K.model].update({ where: { id: r.id }, data: { deletedAt: null, deletedById: null, deletedBy: null } });
  await audit(req, { action: req.params.kind + '_restored', entity: req.params.kind, entityId: r.id, meta: { label: K.label(r) } });
  res.json({ ok: true });
});
module.exports = { router, softDelete, KINDS };
