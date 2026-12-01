const express = require('express');
const prisma = require('../lib/db');
const audit = require('../lib/audit');
const settings = require('../lib/settings');
const T = require('../lib/time');
const work = require('./work');
const { ownerOnly } = require('../lib/auth');
const router = express.Router();

router.get('/settings', ownerOnly, async (req, res) => res.json({ settings: await settings.getAll() }));
router.put('/settings', ownerOnly, async (req, res) => {
  const b = req.body || {};
  if (b.shopName !== undefined) await settings.set('shopName', String(b.shopName).slice(0, 80));
  if (b.shopPhone !== undefined) await settings.set('shopPhone', String(b.shopPhone).slice(0, 30));
  if (b.defaultWarrantyDays !== undefined) await settings.set('defaultWarrantyDays', Math.max(0, parseInt(b.defaultWarrantyDays, 10) || 0));
  if (b.overtimeRate !== undefined) await settings.set('overtimeRate', Math.min(5, Math.max(1, parseFloat(b.overtimeRate) || 1.5)));
  if (b.graceMinutes !== undefined) await settings.set('graceMinutes', Math.min(120, Math.max(0, parseInt(b.graceMinutes, 10) || 0)));
  if (Array.isArray(b.weekend)) await settings.set('weekend', b.weekend.map(Number).filter((x) => x >= 0 && x <= 6));
  await audit(req, { action: 'settings_updated', entity: 'settings' });
  res.json({ settings: await settings.getAll() });
});
router.get('/audit', ownerOnly, async (req, res) => res.json({ logs: await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }) }));

// ---- backup: full JSON snapshot (owner downloads it and keeps it off-system) ----
const MODELS = ['user', 'attendance', 'leave', 'advance', 'dailyReport', 'customer', 'part', 'repair', 'repairEvent', 'repairPart', 'txn', 'dayClose', 'custody', 'task', 'announcement', 'rating', 'setting', 'auditLog', 'notification'];
router.get('/backup', ownerOnly, async (req, res) => {
  const out = { app: 'elbanna', version: 1, at: new Date().toISOString(), data: {} };
  for (const m of MODELS) out.data[m] = await prisma[m].findMany();
  out.data.user = out.data.user.map((u) => ({ ...u })); // includes password hashes: keep the file private
  await audit(req, { action: 'backup_downloaded', entity: 'backup' });
  res.setHeader('Content-Disposition', `attachment; filename="elbanna-backup-${T.today()}.json"`);
  res.json(out);
});

// ---- CSV exports (open directly in Excel) ----
const csv = (rows) => '\ufeff' + rows.map((r) => r.map((c) => { const s = c === null || c === undefined ? '' : String(c); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
const hm = (d) => (d ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(d) : '');
router.get('/export/:what', ownerOnly, async (req, res) => {
  const month = String(req.query.month || T.month()); let rows;
  switch (req.params.what) {
    case 'attendance': { const [a, u] = await Promise.all([prisma.attendance.findMany({ where: { day: { startsWith: month } }, orderBy: { day: 'asc' } }), prisma.user.findMany()]); const m = Object.fromEntries(u.map((x) => [x.id, x.displayName]));
      rows = [['اليوم', 'الموظف', 'حضور', 'انصراف', 'تأخير (د)', 'إضافي (د)', 'مدة العمل (د)'], ...a.map((x) => [x.day, m[x.userId], hm(x.checkInAt), hm(x.checkOutAt), x.lateMinutes, x.overtimeMinutes, x.workMinutes])]; break; }
    case 'payroll': { const p = await work.payroll(month); rows = [['الموظف', 'الأساسي', 'أيام الحضور', 'أيام الغياب', 'خصم التأخير', 'خصم الغياب', 'الإضافي', 'السلف', 'الصافي'], ...p.map((x) => [x.name, x.base, x.presentDays, x.absentDays, x.lateDeduction, x.absentDeduction, x.overtimePay, x.advances, x.net])]; break; }
    case 'customers': { const c = await prisma.customer.findMany({ orderBy: { no: 'asc' } }); rows = [['رقم العميل', 'الاسم', 'الهاتف', 'التصنيف', 'العنوان', 'ملاحظات'], ...c.map((x) => [x.no, x.name, x.phone, x.category, x.address, x.notes])]; break; }
    case 'repairs': { const [r, c] = await Promise.all([prisma.repair.findMany({ orderBy: { no: 'asc' } }), prisma.customer.findMany()]); const m = Object.fromEntries(c.map((x) => [x.id, x]));
      rows = [['رقم الأمر', 'رقم العميل', 'العميل', 'الهاتف', 'الجهاز', 'الموديل', 'العطل', 'الحالة', 'الأجرة', 'المدفوع', 'التاريخ'], ...r.map((x) => [x.no, m[x.customerId] && m[x.customerId].no, m[x.customerId] && m[x.customerId].name, m[x.customerId] && m[x.customerId].phone, x.brand === 'أخرى' ? x.brandOther : x.brand, x.model, x.issue, x.status, x.laborPrice, x.paid, x.createdAt.toISOString().slice(0, 10)])]; break; }
    case 'txns': { const t = await prisma.txn.findMany({ where: { day: { startsWith: month } }, orderBy: { day: 'asc' } }); rows = [['اليوم', 'النوع', 'المبلغ', 'التصنيف', 'ملاحظة', 'بواسطة'], ...t.map((x) => [x.day, x.type === 'income' ? 'إيراد' : 'مصروف', x.amount, x.category, x.note, x.userName])]; break; }
    default: return res.status(404).json({ error: 'not_found' });
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', `attachment; filename="${req.params.what}-${month}.csv"`);
  res.send(csv(rows));
});
module.exports = router;
