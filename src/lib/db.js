const { PrismaClient } = require('@prisma/client');
// Soft delete: rows with deletedAt set are hidden from every normal read.
// A query that names deletedAt itself (trash, restore, repView) bypasses the filter.
const SOFT = ['customer', 'part', 'repair', 'txn', 'task', 'announcement'];
const hide = ({ args, query }) => { args = args || {}; const w = args.where; if (!w || !('deletedAt' in w)) args.where = { ...(w || {}), deletedAt: null }; return query(args); };
const ops = {}; for (const op of ['findMany', 'findFirst', 'findUnique', 'findFirstOrThrow', 'findUniqueOrThrow', 'count', 'groupBy', 'aggregate']) ops[op] = hide;
const query = {}; for (const m of SOFT) query[m] = ops;
module.exports = global.__prisma || (global.__prisma = new PrismaClient().$extends({ query }));
