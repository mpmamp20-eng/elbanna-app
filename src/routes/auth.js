const express = require('express');
const bcrypt = require('bcryptjs');
const prisma = require('../lib/db');
const audit = require('../lib/audit');
const { authRequired, issueSession, destroySession, publicUser } = require('../lib/auth');
const router = express.Router();

const fails = new Map(); // ip|user -> [timestamps]
const tooMany = (k) => { const now = Date.now(); const a = (fails.get(k) || []).filter((t) => now - t < 600000); fails.set(k, a); return a.length >= 8; };

// First run: no owner yet -> the app shows the setup screen. Closed for good once an owner exists.
router.get('/status', async (req, res) => res.json({ needsSetup: (await prisma.user.count({ where: { role: 'owner' } })) === 0 }));
router.post('/setup', async (req, res) => {
  const b = req.body || {};
  const username = String(b.username || '').trim().toLowerCase();
  if (!/^[a-z0-9_.]{3,30}$/.test(username)) return res.status(400).json({ error: 'bad_username' });
  if (!b.displayName || !String(b.displayName).trim()) return res.status(400).json({ error: 'name_required' });
  if (!b.password || String(b.password).length < 8) return res.status(400).json({ error: 'password_too_short' });
  const hash = await bcrypt.hash(String(b.password), 10);
  const user = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('LOCK TABLE "User" IN EXCLUSIVE MODE');
    if ((await tx.user.count({ where: { role: 'owner' } })) > 0) return null;
    return tx.user.create({ data: { username, passwordHash: hash, displayName: String(b.displayName).trim(), role: 'owner' } });
  });
  if (!user) return res.status(403).json({ error: 'already_set_up' });
  await issueSession(res, user, req);
  await audit({ user }, { action: 'owner_setup', entity: 'user', entityId: user.id });
  res.json({ user: publicUser(user) });
});

router.post('/login', async (req, res) => {
  const username = String((req.body && req.body.username) || '').trim().toLowerCase();
  const password = String((req.body && req.body.password) || '');
  const key = (req.ip || '') + '|' + username;
  if (tooMany(key)) return res.status(429).json({ error: 'too_many_attempts' });
  const user = username ? await prisma.user.findUnique({ where: { username } }) : null;
  const ok = user && user.isActive && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) {
    fails.set(key, [...(fails.get(key) || []), Date.now()]);
    await audit({ user: null }, { action: 'login_failed', entity: 'auth', meta: { username } });
    return res.status(401).json({ error: 'invalid_credentials' });
  }
  fails.delete(key);
  await issueSession(res, user, req);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit({ user }, { action: 'login', entity: 'auth' });
  res.json({ user: publicUser(user) });
});

router.post('/logout', async (req, res) => { await destroySession(req, res); res.json({ ok: true }); });

router.get('/me', authRequired, (req, res) => res.json({ user: publicUser(req.user), permissions: [...req.perms] }));

router.post('/change-password', authRequired, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || String(newPassword).length < 8) return res.status(400).json({ error: 'password_too_short' });
  if (!(await bcrypt.compare(String(currentPassword || ''), req.user.passwordHash))) return res.status(400).json({ error: 'wrong_current_password' });
  await prisma.user.update({ where: { id: req.user.id }, data: { passwordHash: await bcrypt.hash(String(newPassword), 10) } });
  await prisma.session.deleteMany({ where: { userId: req.user.id, id: { not: req.sessionId } } });
  await audit(req, { action: 'password_changed', entity: 'user', entityId: req.user.id });
  res.json({ ok: true });
});
module.exports = router;
