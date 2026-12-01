const express = require('express');
const crypto = require('crypto');
const prisma = require('../lib/db');
const audit = require('../lib/audit');
const { notify } = require('../lib/notify');
const settings = require('../lib/settings');
const T = require('../lib/time');
const { requirePerm, ownerOnly, can } = require('../lib/auth');
const router = express.Router();
const { softDelete } = require('./trash');

const CATS = { vip: 'VIP', retail: 'قطاعي', wholesale: 'جملة', semi: 'نص جملة' };
const BRANDS = ['شاشة LED','شاشة LCD','شاشة OLED / QLED','تلفزيون سمارت','شاشة كمبيوتر (مونيتور)','شاشة عرض / ديجيتال ساينج','بروجيكتور','ريسيفر / ديكودر','أخرى'];
const STATUS = { received: 'تم الاستلام', inspected: 'تم الفحص', repaired: 'تم الإصلاح', delivered: 'تم التسليم', rejected: 'ملغي / مرفوض' };
const FLOW = ['received', 'inspected', 'repaired', 'delivered', 'rejected'];
const str = (x, n = 200) => (x === undefined || x === null || x === '' ? null : String(x).trim().slice(0, n));
const money = (x) => Math.max(0, Math.round((parseFloat(x) || 0) * 100) / 100);
const PH = /^[0-9+\s-]{7,20}$/;

router.get('/meta', (req, res) => res.json({ cats: CATS, brands: BRANDS, status: STATUS, flow: FLOW }));

// ---------------- customers ----------------
router.get('/customers', requirePerm('customers.view'), async (req, res) => {
  const q = String(req.query.q || '').trim(); const cat = req.query.cat;
  const where = { AND: [cat && CATS[cat] ? { category: cat } : {}, q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }, ...(parseInt(q, 10) ? [{ no: parseInt(q, 10) }] : [])] } : {}] };
  const rows = await prisma.customer.findMany({ where, orderBy: { createdAt: 'desc' }, take: 200 });
  res.json({ customers: rows });
});
router.get('/customers/:id', requirePerm('customers.view'), async (req, res) => {
  const c = await prisma.customer.findUnique({ where: { id: req.params.id } });
  if (!c) return res.status(404).json({ error: 'not_found' });
  const repairs = await prisma.repair.findMany({ where: { customerId: c.id }, orderBy: { createdAt: 'desc' } });
  res.json({ customer: c, repairs: await Promise.all(repairs.map(repView)) });
});
router.post('/customers', requirePerm('customers.create'), async (req, res) => {
  const b = req.body || {};
  if (!str(b.name)) return res.status(400).json({ error: 'name_required' });
  if (!PH.test(String(b.phone || ''))) return res.status(400).json({ error: 'bad_phone' });
  const c = await prisma.customer.create({ data: { name: str(b.name, 80), phone: String(b.phone).trim(), category: CATS[b.category] ? b.category : 'retail', address: str(b.address), notes: str(b.notes, 500) } });
  await audit(req, { action: 'customer_created', entity: 'customer', entityId: c.id });
  res.json({ customer: c });
});
router.patch('/customers/:id', requirePerm('customers.edit'), async (req, res) => {
  const b = req.body || {}; const d = {};
  if (b.name !== undefined) { if (!str(b.name)) return res.status(400).json({ error: 'name_required' }); d.name = str(b.name, 80); }
  if (b.phone !== undefined) { if (!PH.test(String(b.phone))) return res.status(400).json({ error: 'bad_phone' }); d.phone = String(b.phone).trim(); }
  if (b.category !== undefined && CATS[b.category]) d.category = b.category;
  if (b.address !== undefined) d.address = str(b.address);
  if (b.notes !== undefined) d.notes = str(b.notes, 500);
  const c = await prisma.customer.update({ where: { id: req.params.id }, data: d });
  await audit(req, { action: 'customer_updated', entity: 'customer', entityId: c.id });
  res.json({ customer: c });
});
router.delete('/customers/:id', requirePerm('customers.delete'), (req, res) => softDelete(req, res, 'customer', req.params.id));
router.delete('/repairs/:id', requirePerm('repairs.delete'), (req, res) => softDelete(req, res, 'repair', req.params.id));
router.delete('/parts/:id', requirePerm('parts.delete'), (req, res) => softDelete(req, res, 'part', req.params.id));

// ---------------- parts / inventory ----------------
router.get('/parts', requirePerm('parts.view'), async (req, res) => {
  const rows = await prisma.part.findMany({ orderBy: { name: 'asc' } });
  const showCost = can(req, '*');
  res.json({ parts: rows.map((p) => ({ ...p, cost: showCost ? p.cost : undefined, low: p.qty <= p.minQty })) });
});
router.post('/parts', requirePerm('parts.manage'), async (req, res) => {
  const b = req.body || {}; if (!str(b.name)) return res.status(400).json({ error: 'name_required' });
  const p = await prisma.part.create({ data: { name: str(b.name, 80), sku: str(b.sku, 40), qty: parseInt(b.qty, 10) || 0, minQty: parseInt(b.minQty, 10) || 0, cost: money(b.cost), price: money(b.price) } });
  await audit(req, { action: 'part_created', entity: 'part', entityId: p.id }); res.json({ part: p });
});
router.patch('/parts/:id', requirePerm('parts.manage'), async (req, res) => {
  const b = req.body || {}; const d = {};
  if (b.name !== undefined && str(b.name)) d.name = str(b.name, 80);
  if (b.sku !== undefined) d.sku = str(b.sku, 40);
  if (b.qty !== undefined) d.qty = parseInt(b.qty, 10) || 0;
  if (b.minQty !== undefined) d.minQty = parseInt(b.minQty, 10) || 0;
  if (b.cost !== undefined) d.cost = money(b.cost);
  if (b.price !== undefined) d.price = money(b.price);
  const p = await prisma.part.update({ where: { id: req.params.id }, data: d });
  await audit(req, { action: 'part_updated', entity: 'part', entityId: p.id, meta: d });
  res.json({ part: p });
});

// ---------------- repairs ----------------
async function repView(r) {
  const [parts, customer] = await Promise.all([prisma.repairPart.findMany({ where: { repairId: r.id } }), prisma.customer.findUnique({ where: { id: r.customerId, deletedAt: undefined } })]);
  const partsPrice = parts.reduce((s, p) => s + p.price * p.qty, 0), partsCost = parts.reduce((s, p) => s + p.cost * p.qty, 0);
  const total = Math.max(0, r.laborPrice + partsPrice - r.discount);
  const warrantyEnds = r.deliveredAt && r.warrantyDays ? new Date(r.deliveredAt.getTime() + r.warrantyDays * 86400000) : null;
  return { ...r, parts, customer, partsPrice, partsCost, total, remaining: Math.max(0, total - r.paid), profit: total - partsCost, warrantyEnds, brandLabel: r.brand === 'أخرى' && r.brandOther ? r.brandOther : r.brand };
}
const hideMoney = (req, v) => { if (!can(req, '*')) { delete v.partsCost; delete v.profit; v.parts = v.parts.map((p) => ({ ...p, cost: undefined })); } return v; };

router.get('/repairs', requirePerm('repairs.view'), async (req, res) => {
  const q = String(req.query.q || '').trim(); const st = req.query.status;
  const cust = q ? await prisma.customer.findMany({ where: { OR: [{ name: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }] }, select: { id: true } }) : [];
  const where = { AND: [st && STATUS[st] ? { status: st } : {}, q ? { OR: [{ customerId: { in: cust.map((c) => c.id) } }, { model: { contains: q, mode: 'insensitive' } }, { imei: { contains: q } }, ...(parseInt(q, 10) ? [{ no: parseInt(q, 10) }] : [])] } : {}] };
  const rows = await prisma.repair.findMany({ where, orderBy: { createdAt: 'desc' }, take: 150 });
  res.json({ repairs: (await Promise.all(rows.map(repView))).map((v) => hideMoney(req, v)) });
});
router.get('/repairs/:id', requirePerm('repairs.view'), async (req, res) => {
  const r = await prisma.repair.findUnique({ where: { id: req.params.id } });
  if (!r) return res.status(404).json({ error: 'not_found' });
  const [v, events, s] = await Promise.all([repView(r), prisma.repairEvent.findMany({ where: { repairId: r.id }, orderBy: { createdAt: 'asc' } }), settings.getAll()]);
  res.json({ repair: hideMoney(req, v), events, shop: { name: s.shopName, phone: s.shopPhone, currency: s.currency } });
});
router.post('/repairs', requirePerm('repairs.create'), async (req, res) => {
  const b = req.body || {};
  let customerId = b.customerId;
  if (!customerId) {
    if (!can(req, 'customers.create')) return res.status(403).json({ error: 'forbidden' });
    if (!str(b.customerName)) return res.status(400).json({ error: 'name_required' });
    if (!PH.test(String(b.customerPhone || ''))) return res.status(400).json({ error: 'bad_phone' });
    const ex = await prisma.customer.findFirst({ where: { phone: String(b.customerPhone).trim() } });
    customerId = ex ? ex.id : (await prisma.customer.create({ data: { name: str(b.customerName, 80), phone: String(b.customerPhone).trim(), category: CATS[b.customerCategory] ? b.customerCategory : 'retail' } })).id;
  } else if (!(await prisma.customer.findUnique({ where: { id: customerId } }))) return res.status(400).json({ error: 'customer_not_found' });
  if (!BRANDS.includes(b.brand)) return res.status(400).json({ error: 'bad_brand' });
  if (b.brand === 'أخرى' && !str(b.brandOther)) return res.status(400).json({ error: 'brand_other_required' });
  if (!str(b.issue)) return res.status(400).json({ error: 'issue_required' });
  const s = await settings.getAll();
  const r = await prisma.repair.create({ data: { customerId, brand: b.brand, brandOther: b.brand === 'أخرى' ? str(b.brandOther, 60) : null, model: str(b.model, 80), imei: str(b.imei, 40), issue: str(b.issue, 600), accessories: str(b.accessories, 200), password: str(b.password, 60), estimate: money(b.estimate), laborPrice: money(b.laborPrice !== undefined ? b.laborPrice : b.estimate), warrantyDays: parseInt(b.warrantyDays, 10) >= 0 ? parseInt(b.warrantyDays, 10) : (s.defaultWarrantyDays || 0), receivedBy: req.user.displayName, token: crypto.randomBytes(9).toString('hex') } });
  await prisma.repairEvent.create({ data: { repairId: r.id, status: 'received', note: 'استلام الجهاز', userName: req.user.displayName } });
  await notify({ title: `جهاز جديد #${r.no}`, body: `${b.brand === 'أخرى' ? b.brandOther : b.brand} ${b.model || ''} | ${req.user.displayName}`, kind: 'repair', link: 'repairs' });
  await audit(req, { action: 'repair_created', entity: 'repair', entityId: r.id, meta: { no: r.no } });
  res.json({ repair: await repView(r) });
});
router.patch('/repairs/:id', requirePerm('repairs.status'), async (req, res) => {
  const b = req.body || {}; const d = {};
  for (const k of ['model', 'imei', 'issue', 'accessories']) if (b[k] !== undefined) d[k] = str(b[k], 600);
  if (req.user.role === 'owner' && b.brand !== undefined && BRANDS.includes(b.brand)) { d.brand = b.brand; d.brandOther = b.brand === 'أخرى' ? str(b.brandOther, 60) : null; }
  if (b.estimate !== undefined) d.estimate = money(b.estimate);
  if (b.laborPrice !== undefined) d.laborPrice = money(b.laborPrice);
  if (b.discount !== undefined) d.discount = money(b.discount);
  if (b.warrantyDays !== undefined) d.warrantyDays = Math.max(0, parseInt(b.warrantyDays, 10) || 0);
  if (b.techId !== undefined) d.techId = b.techId || null;
  const r = await prisma.repair.update({ where: { id: req.params.id }, data: d });
  await audit(req, { action: 'repair_updated', entity: 'repair', entityId: r.id, meta: Object.keys(d) });
  res.json({ repair: await repView(r) });
});
router.post('/repairs/:id/status', requirePerm('repairs.status'), async (req, res) => {
  const st = req.body.status; const r0 = await prisma.repair.findUnique({ where: { id: req.params.id } });
  if (!r0) return res.status(404).json({ error: 'not_found' });
  if (!STATUS[st]) return res.status(400).json({ error: 'bad_status' });
  if (r0.status === 'delivered' && !can(req, '*')) return res.status(403).json({ error: 'locked_delivered' });
  const r = await prisma.repair.update({ where: { id: r0.id }, data: { status: st, deliveredAt: st === 'delivered' ? new Date() : (r0.status === 'delivered' ? null : r0.deliveredAt) } });
  await prisma.repairEvent.create({ data: { repairId: r.id, status: st, note: str(req.body.note, 300), userName: req.user.displayName } });
  await notify({ title: `جهاز #${r.no}: ${STATUS[st]}`, body: `بواسطة ${req.user.displayName}${req.body.note ? ' | ' + req.body.note : ''}`, kind: 'repair', link: 'repairs' });
  await audit(req, { action: 'repair_status', entity: 'repair', entityId: r.id, meta: { from: r0.status, to: st } });
  res.json({ repair: await repView(r) });
});
router.post('/repairs/:id/parts', requirePerm('repairs.status'), async (req, res) => {
  const b = req.body || {}; const qty = Math.max(1, parseInt(b.qty, 10) || 1);
  const r = await prisma.repair.findUnique({ where: { id: req.params.id } }); if (!r) return res.status(404).json({ error: 'not_found' });
  let name = str(b.name, 80), cost = money(b.cost), price = money(b.price), partId = null;
  if (b.partId) {
    const p = await prisma.part.findUnique({ where: { id: b.partId } });
    if (!p) return res.status(400).json({ error: 'part_not_found' });
    if (p.qty < qty) return res.status(400).json({ error: 'not_enough_stock', have: p.qty });
    name = p.name; cost = p.cost; price = b.price !== undefined && b.price !== '' ? money(b.price) : p.price; partId = p.id;
    const u = await prisma.part.update({ where: { id: p.id }, data: { qty: { decrement: qty } } });
    if (u.qty <= u.minQty) await notify({ title: `مخزون منخفض: ${u.name}`, body: `المتبقي ${u.qty}`, kind: 'stock', link: 'parts' });
  }
  if (!name) return res.status(400).json({ error: 'name_required' });
  await prisma.repairPart.create({ data: { repairId: r.id, partId, name, qty, cost, price } });
  await audit(req, { action: 'repair_part_added', entity: 'repair', entityId: r.id, meta: { name, qty } });
  res.json({ repair: await repView(r) });
});
router.delete('/repairs/:id/parts/:pid', requirePerm('repairs.status'), async (req, res) => {
  const p = await prisma.repairPart.findUnique({ where: { id: req.params.pid } });
  if (p && p.repairId === req.params.id) { if (p.partId) await prisma.part.update({ where: { id: p.partId }, data: { qty: { increment: p.qty } } }).catch(() => {}); await prisma.repairPart.delete({ where: { id: p.id } }); }
  const r = await prisma.repair.findUnique({ where: { id: req.params.id } }); res.json({ repair: await repView(r) });
});
router.post('/repairs/:id/pay', requirePerm('repairs.status'), async (req, res) => {
  const amount = money(req.body.amount); if (!amount) return res.status(400).json({ error: 'bad_amount' });
  const r = await prisma.repair.findUnique({ where: { id: req.params.id } }); if (!r) return res.status(404).json({ error: 'not_found' });
  const u = await prisma.repair.update({ where: { id: r.id }, data: { paid: { increment: amount } } });
  await prisma.txn.create({ data: { type: 'income', amount, category: 'صيانة', note: `جهاز #${r.no}`, day: T.today(), userId: req.user.id, userName: req.user.displayName } });
  await notify({ title: `دفعة ${amount} ج على جهاز #${r.no}`, body: `استلمها ${req.user.displayName}`, kind: 'money', link: 'repairs' });
  await audit(req, { action: 'repair_payment', entity: 'repair', entityId: r.id, meta: { amount } });
  res.json({ repair: await repView(u) });
});

// public tracking page data (customer scans the QR on the receipt). No private info.
const pub = express.Router();
// Public tracking: no login, so keep it tiny. Unguessable token (72 bits), format check, per-IP rate limit, no caching, no indexing.
const hits = new Map();
pub.get('/track/:token', async (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' });
  const now = Date.now(), ip = req.ip, h = (hits.get(ip) || []).filter((t) => now - t < 600000); h.push(now); hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  if (h.length > 60) return res.status(429).json({ error: 'too_many' });
  if (!/^[a-f0-9]{18}$/.test(String(req.params.token))) return res.status(404).json({ error: 'not_found' });
  const r = await prisma.repair.findUnique({ where: { token: String(req.params.token) } });
  if (!r) return res.status(404).json({ error: 'not_found' });
  const [events, s] = await Promise.all([prisma.repairEvent.findMany({ where: { repairId: r.id }, orderBy: { createdAt: 'asc' } }), settings.getAll()]);
  res.json({ no: r.no, status: r.status, statusLabel: STATUS[r.status], device: (r.brand === 'أخرى' ? r.brandOther : r.brand) + (r.model ? ' ' + r.model : ''), type: r.brand === 'أخرى' ? (r.brandOther || 'أخرى') : r.brand, model: r.model || '', receivedAt: r.createdAt, updatedAt: events.length ? events[events.length - 1].createdAt : r.createdAt, shop: s.shopName, shopPhone: s.shopPhone, events: events.map((e) => ({ status: e.status, label: STATUS[e.status], at: e.createdAt })), warrantyDays: r.warrantyDays, deliveredAt: r.deliveredAt });
});
module.exports = { router, pub };
