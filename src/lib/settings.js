const prisma = require('./db');
const DEFAULTS = { workplace: null, graceMinutes: 10, weekend: [5], overtimeRate: 1.5, shopName: 'البنا للإلكترونيات', shopPhone: '', defaultWarrantyDays: 0, currency: 'ج.م' };
async function getAll() {
  const rows = await prisma.setting.findMany();
  const o = { ...DEFAULTS }; rows.forEach((r) => { o[r.key] = r.value; }); return o;
}
async function set(key, value) { await prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } }); }
module.exports = { getAll, set, DEFAULTS };
