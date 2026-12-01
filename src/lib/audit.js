const prisma = require('./db');
module.exports = async function audit(req, { action, entity, entityId, meta }) {
  try {
    await prisma.auditLog.create({ data: { userId: req.user ? req.user.id : null, userName: req.user ? req.user.displayName : null, action, entity: entity || null, entityId: entityId || null, meta: meta || undefined } });
  } catch (e) { console.error('audit', e.message); }
};
