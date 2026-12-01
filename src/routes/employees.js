const express = require('express');
const bcrypt = require('bcryptjs');
const prisma = require('../lib/db');
const audit = require('../lib/audit');
const { ownerOnly, publicUser } = require('../lib/auth');
const { GROUPS, ALL, DEFAULTS } = require('../lib/perms');
const router = express.Router();
router.use(ownerOnly);

const UN = /^[a-z0-9_.]{3,30}$/;
const cleanPerms = (p) => [...new Set((Array.isArray(p) ? p : []).filter((x) => ALL.includes(x)))];
const view = (u) => ({ ...publicUser(u), isActive: u.isActive, lastLoginAt: u.lastLoginAt, createdAt: u.createdAt });

router.get('/catalog', (req, res) => res.json({ groups: GROUPS, defaults: DEFAULTS }));

router.get('/', async (req, res) => {
  const list = await prisma.user.findMany({ where: { role: 'employee' }, orderBy: { createdAt: 'asc' } });
  res.json({ employees: list.map(view) });
});

router.post('/', async (req, res) => {
  const b = req.body || {};
  const username = String(b.username || '').trim().toLowerCase();
  if (!UN.test(username)) return res.status(400).json({ error: 'bad_username' });
  if (!b.displayName || !String(b.displayName).trim()) return res.status(400).json({ error: 'name_required' });
  if (!b.password || String(b.password).length < 8) return res.status(400).json({ error: 'password_too_short' });
  if (await prisma.user.findUnique({ where: { username } })) return res.status(400).json({ error: 'username_taken' });
  const u = await prisma.user.create({ data: {
    username, displayName: String(b.displayName).trim(), role: 'employee', phone: b.phone ? String(b.phone).trim() : null,
    jobTitle: b.jobTitle ? String(b.jobTitle).trim() : null, permissions: b.permissions ? cleanPerms(b.permissions) : DEFAULTS,
    shiftStart: /^\d{2}:\d{2}$/.test(b.shiftStart || '') ? b.shiftStart : '09:00', shiftEnd: /^\d{2}:\d{2}$/.test(b.shiftEnd || '') ? b.shiftEnd : '17:00', baseSalary: Math.max(0, parseFloat(b.baseSalary) || 0), leaveBalance: b.leaveBalance !== undefined ? Math.max(0, parseInt(b.leaveBalance, 10) || 0) : 21,
    passwordHash: await bcrypt.hash(String(b.password), 10) } });
  await audit(req, { action: 'employee_created', entity: 'user', entityId: u.id, meta: { username } });
  res.json({ employee: view(u) });
});

router.patch('/:id', async (req, res) => {
  const u = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!u || u.role !== 'employee') return res.status(404).json({ error: 'not_found' });
  const b = req.body || {}; const data = {};
  if (b.displayName !== undefined) { if (!String(b.displayName).trim()) return res.status(400).json({ error: 'name_required' }); data.displayName = String(b.displayName).trim(); }
  if (b.phone !== undefined) data.phone = b.phone ? String(b.phone).trim() : null;
  if (b.jobTitle !== undefined) data.jobTitle = b.jobTitle ? String(b.jobTitle).trim() : null;
  if (b.permissions !== undefined) data.permissions = cleanPerms(b.permissions);
  if (b.isActive !== undefined) data.isActive = !!b.isActive;
  if (b.shiftStart !== undefined && /^\d{2}:\d{2}$/.test(b.shiftStart)) data.shiftStart = b.shiftStart;
  if (b.shiftEnd !== undefined && /^\d{2}:\d{2}$/.test(b.shiftEnd)) data.shiftEnd = b.shiftEnd;
  if (b.baseSalary !== undefined) data.baseSalary = Math.max(0, parseFloat(b.baseSalary) || 0);
  if (b.leaveBalance !== undefined) data.leaveBalance = Math.max(0, parseInt(b.leaveBalance, 10) || 0);
  const upd = await prisma.user.update({ where: { id: u.id }, data });
  if (data.isActive === false) await prisma.session.deleteMany({ where: { userId: u.id } });
  await audit(req, { action: 'employee_updated', entity: 'user', entityId: u.id, meta: { fields: Object.keys(data) } });
  res.json({ employee: view(upd) });
});

router.post('/:id/reset-password', async (req, res) => {
  const u = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!u || u.role !== 'employee') return res.status(404).json({ error: 'not_found' });
  const pw = String((req.body && req.body.password) || '');
  if (pw.length < 8) return res.status(400).json({ error: 'password_too_short' });
  await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(pw, 10) } });
  await prisma.session.deleteMany({ where: { userId: u.id } });
  await audit(req, { action: 'employee_password_reset', entity: 'user', entityId: u.id });
  res.json({ ok: true });
});

router.post('/:id/revoke-sessions', async (req, res) => {
  const r = await prisma.session.deleteMany({ where: { userId: req.params.id } });
  await audit(req, { action: 'employee_sessions_revoked', entity: 'user', entityId: req.params.id });
  res.json({ closed: r.count });
});

// permanent delete: removes the account and ALL of that employee's personal history. Cash ledger rows (Txn) stay but lose the link.
router.post('/:id/purge', async (req, res) => {
  const u = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!u || u.role !== 'employee') return res.status(404).json({ error: 'not_found' });
  if (String((req.body && req.body.confirm) || '').trim() !== u.displayName.trim()) return res.status(400).json({ error: 'confirm_mismatch' });
  const w = { userId: u.id };
  const counts = {};
  await prisma.$transaction(async (tx) => {
    counts.attendance = (await tx.attendance.deleteMany({ where: w })).count;
    counts.leaves = (await tx.leave.deleteMany({ where: w })).count;
    counts.advances = (await tx.advance.deleteMany({ where: w })).count;
    counts.reports = (await tx.dailyReport.deleteMany({ where: w })).count;
    counts.custody = (await tx.custody.deleteMany({ where: w })).count;
    counts.ratings = (await tx.rating.deleteMany({ where: w })).count;
    counts.tasks = (await tx.task.deleteMany({ where: { assignedTo: u.id } })).count;
    await tx.opLog.deleteMany({ where: w });
    await tx.notification.deleteMany({ where: { toUserId: u.id } }).catch(() => {});
    await tx.txn.updateMany({ where: w, data: { userId: null } });
    await tx.user.delete({ where: { id: u.id } }); // sessions, passkeys, push subscriptions cascade
  });
  await audit(req, { action: 'employee_purged', entity: 'user', entityId: u.id, meta: { name: u.displayName, username: u.username, counts } });
  res.json({ ok: true, counts });
});
module.exports = router;
