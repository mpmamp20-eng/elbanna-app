const jwt = require('jsonwebtoken');
const prisma = require('./db');
const COOKIE = 'eb_session';
const SECRET = process.env.JWT_SECRET || 'dev-only-secret';
const DAYS = 30;

async function issueSession(res, user, req) {
  const expiresAt = new Date(Date.now() + DAYS * 86400000);
  const s = await prisma.session.create({ data: { userId: user.id, expiresAt, userAgent: String(req.headers['user-agent'] || '').slice(0, 200) } });
  const token = jwt.sign({ sid: s.id }, SECRET, { expiresIn: DAYS + 'd' });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: DAYS * 86400000, path: '/' });
}
async function destroySession(req, res) {
  try { const p = jwt.verify(req.cookies[COOKIE], SECRET); await prisma.session.deleteMany({ where: { id: p.sid } }); } catch (e) { /* ignore */ }
  res.clearCookie(COOKIE, { path: '/' });
}
async function authRequired(req, res, next) {
  try {
    const p = jwt.verify(req.cookies[COOKIE] || '', SECRET);
    const s = await prisma.session.findUnique({ where: { id: p.sid }, include: { user: true } });
    if (!s || s.expiresAt < new Date() || !s.user.isActive) return res.status(401).json({ error: 'unauthorized' });
    req.user = s.user; req.sessionId = s.id;
    req.perms = new Set(s.user.role === 'owner' ? ['*'] : s.user.permissions);
    next();
  } catch (e) { res.status(401).json({ error: 'unauthorized' }); }
}
const can = (req, p) => req.perms.has('*') || req.perms.has(p);
const requirePerm = (p) => (req, res, next) => (can(req, p) ? next() : res.status(403).json({ error: 'forbidden' }));
const ownerOnly = (req, res, next) => (req.user.role === 'owner' ? next() : res.status(403).json({ error: 'owner_only' }));
const publicUser = (u) => ({ id: u.id, username: u.username, displayName: u.displayName, role: u.role, phone: u.phone, jobTitle: u.jobTitle, permissions: u.permissions });
module.exports = { authRequired, issueSession, destroySession, requirePerm, ownerOnly, can, publicUser, COOKIE };
