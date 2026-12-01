const express = require('express');
const prisma = require('../lib/db');
const audit = require('../lib/audit');
const push = require('../lib/push');
const { issueSession, authRequired, publicUser } = require('../lib/auth');
const W = require('@simplewebauthn/server');
const jwt = require('jsonwebtoken');
const SECRET = process.env.JWT_SECRET || 'dev-only-secret';
const router = express.Router();
const pub = express.Router();
const challenges = new Map(); // short-lived, single instance
const keep = (k, v) => { challenges.set(k, { v, exp: Date.now() + 300000 }); for (const [a, b] of challenges) if (b.exp < Date.now()) challenges.delete(a); };
const take = (k) => { const c = challenges.get(k); challenges.delete(k); return c && c.exp > Date.now() ? c.v : null; };
const rp = (req) => ({ rpID: req.hostname, origin: `${req.protocol}://${req.get('host')}`, rpName: 'البنا' });
const b64 = (u8) => Buffer.from(u8).toString('base64url');
// @simplewebauthn/server renamed these fields across majors: accept both shapes.
const regInfo = (v) => { const r = v.registrationInfo || {}; const c = r.credential || {}; return { id: c.id || r.credentialID, publicKey: c.publicKey || r.credentialPublicKey, counter: c.counter !== undefined ? c.counter : (r.counter || 0) }; };
const verifyAuth = async (args, cred) => {
  const stored = { credentialID: cred.credId, credentialPublicKey: Buffer.from(cred.publicKey, 'base64url'), counter: cred.counter, transports: cred.transports };
  try { return await W.verifyAuthenticationResponse({ ...args, authenticator: stored }); }
  catch (e) { return await W.verifyAuthenticationResponse({ ...args, credential: stored }); }
};

// ---- passkeys (fingerprint / face) ----
router.get('/passkeys', async (req, res) => res.json({ passkeys: (await prisma.passkey.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' } })).map((p) => ({ id: p.id, name: p.name, createdAt: p.createdAt })) }));
router.delete('/passkeys/:id', async (req, res) => { await prisma.passkey.deleteMany({ where: { id: req.params.id, userId: req.user.id } }); res.json({ ok: true }); });
router.post('/passkeys/options', async (req, res) => {
  const { rpID, rpName } = rp(req);
  const existing = await prisma.passkey.findMany({ where: { userId: req.user.id } });
  const o = await W.generateRegistrationOptions({ rpName, rpID, userName: req.user.username, userDisplayName: req.user.displayName, userID: new TextEncoder().encode(req.user.id), attestationType: 'none',
    excludeCredentials: existing.map((p) => ({ id: p.credId, transports: p.transports })), authenticatorSelection: { residentKey: 'required', userVerification: 'required' } });
  keep('reg:' + req.user.id, o.challenge); res.json(o);
});
router.post('/passkeys/verify', async (req, res) => {
  const { rpID, origin } = rp(req); const ch = take('reg:' + req.user.id);
  if (!ch) return res.status(400).json({ error: 'challenge_expired' });
  let v; try { v = await W.verifyRegistrationResponse({ response: req.body.response, expectedChallenge: ch, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true }); } catch (e) { return res.status(400).json({ error: 'passkey_failed' }); }
  if (!v.verified) return res.status(400).json({ error: 'passkey_failed' });
  const c = regInfo(v);
  if (!c.id || !c.publicKey) return res.status(400).json({ error: 'passkey_failed' });
  await prisma.passkey.create({ data: { userId: req.user.id, credId: c.id, publicKey: b64(c.publicKey), counter: c.counter, transports: (req.body.response.response && req.body.response.response.transports) || [], name: String(req.body.name || 'هذا الجهاز').slice(0, 40) } });
  await audit(req, { action: 'passkey_added', entity: 'auth' });
  res.json({ ok: true });
});
pub.get('/passkey/exists', async (req, res) => res.json({ exists: (await prisma.passkey.count()) > 0 }));
pub.post('/passkey/options', async (req, res) => {
  const { rpID } = rp(req);
  const o = await W.generateAuthenticationOptions({ rpID, userVerification: 'required', allowCredentials: [] });
  const id = require('crypto').randomBytes(12).toString('hex'); keep('auth:' + id, o.challenge); res.json({ ...o, cid: id });
});
pub.post('/passkey/verify', async (req, res) => {
  const { rpID, origin } = rp(req); const ch = take('auth:' + req.body.cid);
  if (!ch) return res.status(400).json({ error: 'challenge_expired' });
  const cred = await prisma.passkey.findUnique({ where: { credId: String(req.body.response && req.body.response.id) }, include: { user: true } });
  if (!cred || !cred.user.isActive) return res.status(401).json({ error: 'passkey_failed' });
  let v; try { v = await verifyAuth({ response: req.body.response, expectedChallenge: ch, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true }, cred); } catch (e) { return res.status(401).json({ error: 'passkey_failed' }); }
  if (!v.verified) return res.status(401).json({ error: 'passkey_failed' });
  await prisma.passkey.update({ where: { id: cred.id }, data: { counter: v.authenticationInfo.newCounter } });
  await prisma.user.update({ where: { id: cred.userId }, data: { lastLoginAt: new Date() } });
  await issueSession(res, cred.user, req);
  await audit({ user: cred.user }, { action: 'login_passkey', entity: 'auth' });
  res.json({ user: publicUser(cred.user) });
});

// Step-up check: the signed-in user proves it is really him with his fingerprint/face.
router.post('/passkeys/assert-options', async (req, res) => {
  const { rpID } = rp(req);
  const mine = await prisma.passkey.findMany({ where: { userId: req.user.id } });
  if (!mine.length) return res.status(400).json({ error: 'no_passkey' });
  const o = await W.generateAuthenticationOptions({ rpID, userVerification: 'required', allowCredentials: mine.map((p) => ({ id: p.credId, transports: p.transports })) });
  const id = require('crypto').randomBytes(12).toString('hex'); keep('step:' + id, o.challenge); res.json({ ...o, cid: id });
});
router.post('/passkeys/assert-verify', async (req, res) => {
  const { rpID, origin } = rp(req); const ch = take('step:' + req.body.cid);
  if (!ch) return res.status(400).json({ error: 'challenge_expired' });
  const cred = await prisma.passkey.findUnique({ where: { credId: String(req.body.response && req.body.response.id) } });
  if (!cred || cred.userId !== req.user.id) return res.status(401).json({ error: 'passkey_failed' });
  let v; try { v = await verifyAuth({ response: req.body.response, expectedChallenge: ch, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true }, cred); } catch (e) { return res.status(401).json({ error: 'passkey_failed' }); }
  if (!v.verified) return res.status(401).json({ error: 'passkey_failed' });
  await prisma.passkey.update({ where: { id: cred.id }, data: { counter: v.authenticationInfo.newCounter } });
  const bioToken = jwt.sign({ uid: req.user.id, bio: 1 }, SECRET, { expiresIn: '3m' });
  res.json({ ok: true, bioToken });
});

// ---- idle timeout (per user, in settings) ----
router.put('/idle', async (req, res) => {
  const m = parseInt(req.body.minutes, 10); if (![2, 5, 10, 15, 30, 60].includes(m)) return res.status(400).json({ error: 'bad_value' });
  await prisma.user.update({ where: { id: req.user.id }, data: { idleMinutes: m } }); res.json({ idleMinutes: m });
});

// ---- web push ----
router.get('/push/key', (req, res) => res.json({ key: push.publicKey }));
router.post('/push/subscribe', async (req, res) => {
  const s = req.body && req.body.subscription; if (!s || !s.endpoint) return res.status(400).json({ error: 'bad_subscription' });
  await prisma.pushSub.upsert({ where: { endpoint: s.endpoint }, update: { userId: req.user.id, data: s }, create: { userId: req.user.id, endpoint: s.endpoint, data: s } });
  res.json({ ok: true });
});
router.post('/push/test', async (req, res) => {
  const n = await prisma.pushSub.count({ where: { userId: req.user.id } });
  if (!push.enabled) return res.status(400).json({ error: 'push_disabled', subs: n });
  if (!n) return res.status(400).json({ error: 'no_subscription', subs: 0 });
  await push.send({ toUserId: req.user.id, title: 'اختبار الإشعارات', body: 'لو الرسالة دي وصلت يبقى الإشعارات شغالة', link: '/' });
  res.json({ ok: true, subs: n });
});
router.post('/push/unsubscribe', async (req, res) => { if (req.body && req.body.endpoint) await prisma.pushSub.deleteMany({ where: { endpoint: req.body.endpoint, userId: req.user.id } }); res.json({ ok: true }); });
module.exports = { router, pub };
