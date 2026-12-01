// Creates the owner account if none exists. Password comes from OWNER_PASSWORD (never printed).
require('dotenv').config();
const bcrypt = require('bcryptjs');
const prisma = require('./lib/db');
(async () => {
  const username = (process.env.OWNER_USERNAME || 'owner').toLowerCase();
  const pw = process.env.OWNER_PASSWORD;
  if (!pw || pw.length < 8) { console.error('OWNER_PASSWORD (8+ chars) required'); process.exit(1); }
  const hash = await bcrypt.hash(pw, 10);
  const u = await prisma.user.upsert({ where: { username }, update: { passwordHash: hash, isActive: true, role: 'owner' }, create: { username, passwordHash: hash, displayName: process.env.OWNER_NAME || 'المالك', role: 'owner' } });
  console.log('owner ready:', u.username);
  process.exit(0);
})();
