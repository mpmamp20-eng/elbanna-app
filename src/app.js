require('express-async-errors');
const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const { authRequired } = require('./lib/auth');
const prisma = require('./lib/db');
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use((req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'same-origin'); next(); });
app.get('/api/health', (req, res) => res.json({ ok: true, app: 'elbanna', v: 14, push: require('./lib/push').enabled }));
const sec = require('./routes/security');
const shop = require('./routes/shop');
app.use('/api/auth', sec.pub);
app.use('/api/auth', require('./routes/auth'));
app.use('/api', shop.pub);
app.use('/api', authRequired);
// Idempotency for writes that were queued offline: the same X-Op-Id returns the first stored answer once.
app.use('/api', async (req, res, next) => {
  const opId = req.get('X-Op-Id');
  if (!opId || req.method === 'GET' || !req.user) return next();
  try {
    const ex = await prisma.opLog.findUnique({ where: { userId_opId: { userId: req.user.id, opId } } });
    if (ex) return res.status(ex.status).json(ex.body || { ok: true });
    const orig = res.json.bind(res);
    res.json = (body) => { prisma.opLog.create({ data: { userId: req.user.id, opId, status: res.statusCode, body } }).catch(() => {}); return orig(body); };
  } catch (e) { /* dedupe is best effort */ }
  next();
});
app.use('/api/employees', require('./routes/employees'));
app.use('/api', require('./routes/home'));
app.use('/api/attendance', require('./routes/attendance'));
app.use('/api', require('./routes/requests'));
app.use('/api', shop.router);
app.use('/api', require('./routes/money'));
app.use('/api', require('./routes/work'));
app.use('/api', require('./routes/trash').router);
app.use('/api', require('./routes/admin'));
app.use('/api/me', sec.router);
app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));
// Digital Asset Links: lets the Android app (signed with the El-Banna keystore) open the site full-screen as a Trusted Web Activity.
app.get('/.well-known/assetlinks.json', (req, res) => res.json([{ relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'], target: { namespace: 'android_app', package_name: 'com.elbanna.app', sha256_cert_fingerprints: ['40:26:95:CF:6B:52:4D:C9:0A:10:0A:51:02:15:10:9F:57:D7:CC:78:62:B9:B3:70:D6:3C:C3:03:41:D5:00:1D'] } }]));
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h', etag: true, setHeaders: (res, p) => { if (p.endsWith('.html') || p.endsWith('sw.js') || p.endsWith('.webmanifest')) res.setHeader('Cache-Control', 'no-cache'); } }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'server_error' }); });
module.exports = app;
