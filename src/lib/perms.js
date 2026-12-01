// Feature catalog. The owner picks which of these each employee gets.
const GROUPS = [
  { key: 'attendance', ar: 'الحضور والإجازات', items: [
    ['attendance.self', 'تسجيل حضوره وانصرافه'], ['leave.request', 'طلب إجازة'], ['advance.request', 'طلب سلفة']] },
  { key: 'customers', ar: 'العملاء', items: [
    ['customers.view', 'عرض العملاء'], ['customers.create', 'إضافة عميل'], ['customers.edit', 'تعديل عميل'], ['customers.delete', 'حذف عميل (يوصل إشعار للمالك)']] },
  { key: 'repairs', ar: 'الصيانة', items: [
    ['repairs.view', 'عرض أجهزة الصيانة'], ['repairs.create', 'استقبال جهاز'], ['repairs.status', 'تغيير حالة الجهاز'], ['repairs.invoice', 'طباعة الفاتورة'], ['parts.view', 'عرض قطع الغيار'], ['parts.manage', 'إدارة المخزن'], ['repairs.delete', 'حذف أمر صيانة (إشعار للمالك)'], ['parts.delete', 'حذف قطعة غيار (إشعار للمالك)']] },
  { key: 'money', ar: 'المصروفات والإيرادات', items: [
    ['expenses.view', 'عرض المصروفات'], ['expenses.create', 'إضافة مصروف'], ['income.create', 'إضافة إيراد'], ['expenses.delete', 'حذف حركة أضافها (إشعار للمالك)']] },
  { key: 'work', ar: 'العمل اليومي', items: [
    ['reports.daily', 'كتابة التقرير اليومي'], ['tasks.view', 'عرض المهام المسندة له']] },
];
const ALL = GROUPS.flatMap((g) => g.items.map((i) => i[0]));
// Given to every new employee unless the owner changes it.
const DEFAULTS = ['attendance.self', 'leave.request', 'advance.request', 'reports.daily'];
module.exports = { GROUPS, ALL, DEFAULTS };
