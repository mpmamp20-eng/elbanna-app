const express = require('express');
const prisma = require('../lib/db');
const audit = require('../lib/audit');
const { notify } = require('../lib/notify');
const settings = require('../lib/settings');
const { distance } = require('../lib/geo');
const T = require('../lib/time');
const { requirePerm, ownerOnly } = require('../lib/auth');
const jwt = require('jsonwebtoken');
const SECRET = process.env.JWT_SECRET || 'dev-only-secret';
const router = express.Router();

const num = (x) => (typeof x === 'number' ? x : parseFloat(x));
const okPos = (b) => Number.isFinite(num(b.lat)) && Number.isFinite(num(b.lng)) && Math.abs(num(b.lat)) <= 90 && Math.abs(num(b.lng)) <= 180;

router.get('/workplace', async (req, res) => { const s = await settings.getAll(); res.json({ workplace: s.workplace, graceMinutes: s.graceMinutes }); });
// Owner opens the page at the shop: current location is saved with an allowed radius.
router.put('/workplace', ownerOnly, async (req, res) => {
  const b = req.body || {};
  if (!okPos(b)) return res.status(400).json({ error: 'bad_location' });
  const radius = Math.min(Math.max(parseInt(b.radius, 10) || 100, 30), 2000);
  const w = { lat: num(b.lat), lng: num(b.lng), radius, name: String(b.name || 'مقر العمل').slice(0, 60), savedAt: new Date().toISOString() };
  await settings.set('workplace', w);
  if (b.graceMinutes !== undefined) await settings.set('graceMinutes', Math.min(Math.max(parseInt(b.graceMinutes, 10) || 0, 0), 120));
  await audit(req, { action: 'workplace_saved', entity: 'settings', meta: { radius } });
  res.json({ workplace: w });
});

router.get('/today', async (req, res) => {
  const a = await prisma.attendance.findUnique({ where: { userId_day: { userId: req.user.id, day: T.today() } } });
  const rep = await prisma.dailyReport.findUnique({ where: { userId_day: { userId: req.user.id, day: T.today() } } });
  const s = await settings.getAll();
  res.json({ attendance: a, reportDone: !!rep, workplaceSet: !!s.workplace, radius: s.workplace && s.workplace.radius, shift: { start: req.user.shiftStart, end: req.user.shiftEnd } });
});

// If the user enrolled a fingerprint/face on this device, a live check-in must prove it.
// Records that were captured offline are accepted without the proof but marked lateSync + no bio.
async function bioCheck(req) {
  const n = await prisma.passkey.count({ where: { userId: req.user.id } });
  if (!n) return { verified: false, late: false };
  const b = req.body || {};
  try { const p = jwt.verify(String(b.bioToken || ''), SECRET); if (p && p.bio && p.uid === req.user.id) return { verified: true, late: !!b.__queued }; } catch (e) { }
  if (b.__queued === true) return { verified: false, late: true };
  return { required: true };
}

async function geoCheck(req, res) {
  const b = req.body || {};
  if (!okPos(b)) { res.status(400).json({ error: 'bad_location' }); return null; }
  const s = await settings.getAll();
  if (!s.workplace) { res.status(400).json({ error: 'workplace_not_set' }); return null; }
  const acc = num(b.accuracy);
  if (Number.isFinite(acc) && acc > 150) { res.status(400).json({ error: 'weak_gps', accuracy: Math.round(acc) }); return null; }
  const dist = distance(num(b.lat), num(b.lng), s.workplace.lat, s.workplace.lng);
  if (dist > s.workplace.radius) { res.status(400).json({ error: 'outside_radius', distance: dist, radius: s.workplace.radius }); return null; }
  return { dist, s, lat: num(b.lat), lng: num(b.lng) };
}

router.post('/check-in', requirePerm('attendance.self'), async (req, res) => {
  const day = T.today();
  const ex = await prisma.attendance.findUnique({ where: { userId_day: { userId: req.user.id, day } } });
  if (ex && ex.checkInAt) return res.status(400).json({ error: 'already_checked_in' });
  const bio = await bioCheck(req); if (bio.required) return res.status(400).json({ error: 'biometric_required' });
  const g = await geoCheck(req, res); if (!g) return;
  const now = new Date();
  const cap = req.body && req.body.capturedAt ? new Date(req.body.capturedAt) : null;
  const at = cap && !isNaN(cap) && Math.abs(now - cap) < 86400000 && cap <= now ? cap : now;
  const late = Math.max(0, T.minutesOf(at) - T.hhmmToMin(req.user.shiftStart) - (g.s.graceMinutes || 0));
  const data = { checkInAt: at, status: late > 0 ? 'late' : 'present', lateMinutes: late, inLat: g.lat, inLng: g.lng, inDist: g.dist, inBio: bio.verified, inCapturedAt: cap || null, lateSync: !!bio.late || !!(cap && now - cap > 120000) };
  const a = ex ? await prisma.attendance.update({ where: { id: ex.id }, data }) : await prisma.attendance.create({ data: { userId: req.user.id, day, ...data } });
  await notify({ title: `${req.user.displayName} سجّل حضوره`, body: late ? `متأخر ${late} دقيقة` : 'في الميعاد', kind: 'attendance', link: 'attendance' });
  res.json({ attendance: a });
});

router.post('/check-out', requirePerm('attendance.self'), async (req, res) => {
  const day = T.today();
  const ex = await prisma.attendance.findUnique({ where: { userId_day: { userId: req.user.id, day } } });
  if (!ex || !ex.checkInAt) return res.status(400).json({ error: 'not_checked_in' });
  if (ex.checkOutAt) return res.status(400).json({ error: 'already_checked_out' });
  if (req.user.permissions.includes('reports.daily')) {
    const rep = await prisma.dailyReport.findUnique({ where: { userId_day: { userId: req.user.id, day } } });
    if (!rep) return res.status(400).json({ error: 'report_required' });
  }
  const bio = await bioCheck(req); if (bio.required) return res.status(400).json({ error: 'biometric_required' });
  const g = await geoCheck(req, res); if (!g) return;
  const now = new Date();
  const cap = req.body && req.body.capturedAt ? new Date(req.body.capturedAt) : null;
  const at = cap && !isNaN(cap) && Math.abs(now - cap) < 86400000 && cap >= ex.checkInAt ? cap : now;
  const work = Math.max(0, Math.round((at - ex.checkInAt) / 60000));
  const ot = Math.max(0, T.minutesOf(at) - T.hhmmToMin(req.user.shiftEnd));
  const a = await prisma.attendance.update({ where: { id: ex.id }, data: { checkOutAt: at, workMinutes: work, overtimeMinutes: ot, outLat: g.lat, outLng: g.lng, outDist: g.dist, outBio: bio.verified, outCapturedAt: cap || null, lateSync: ex.lateSync || !!bio.late || !!(cap && now - cap > 120000) } });
  await notify({ title: `${req.user.displayName} سجّل انصرافه`, body: `ساعات العمل ${Math.floor(work / 60)}:${String(work % 60).padStart(2, '0')}${ot ? ' | إضافي ' + ot + ' د' : ''}`, kind: 'attendance', link: 'attendance' });
  res.json({ attendance: a });
});

// Owner: who is in today. Employee: own month.
router.get('/day', ownerOnly, async (req, res) => {
  const day = String(req.query.day || T.today());
  const [users, rows, reps, leaves] = await Promise.all([
    prisma.user.findMany({ where: { role: 'employee', isActive: true }, orderBy: { displayName: 'asc' } }),
    prisma.attendance.findMany({ where: { day } }),
    prisma.dailyReport.findMany({ where: { day } }),
    prisma.leave.findMany({ where: { status: 'approved', fromDay: { lte: day } } }),
  ]);
  const onLeave = (uid) => leaves.some((l) => l.userId === uid && new Date(l.fromDay + 'T12:00:00Z').getTime() + (l.days - 1) * 86400000 >= new Date(day + 'T12:00:00Z').getTime());
  res.json({ day, rows: users.map((u) => { const a = rows.find((r) => r.userId === u.id); return { userId: u.id, name: u.displayName, jobTitle: u.jobTitle, shift: u.shiftStart + '-' + u.shiftEnd, checkInAt: a && a.checkInAt, checkOutAt: a && a.checkOutAt, lateMinutes: a ? a.lateMinutes : 0, overtimeMinutes: a ? a.overtimeMinutes : 0, inDist: a && a.inDist, lateSync: !!(a && a.lateSync), inBio: !!(a && a.inBio), outBio: !!(a && a.outBio), inCapturedAt: a && a.inCapturedAt, reportDone: reps.some((r) => r.userId === u.id), onLeave: onLeave(u.id) }; }) });
});
router.get('/month', async (req, res) => {
  const month = String(req.query.month || T.month());
  const userId = req.user.role === 'owner' ? (req.query.userId || req.user.id) : req.user.id;
  const rows = await prisma.attendance.findMany({ where: { userId, day: { startsWith: month } }, orderBy: { day: 'asc' } });
  res.json({ month, rows });
});
module.exports = router;
