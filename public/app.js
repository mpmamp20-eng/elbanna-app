const { createApp, ref, reactive, computed, onMounted, watch } = Vue;
const ERR = {
  invalid_credentials: 'اسم المستخدم أو كلمة المرور غير صحيحة', too_many_attempts: 'محاولات كثيرة. استنى شوية وجرب تاني',
  bad_username: 'اسم المستخدم لازم يكون 3 إلى 30 حرف إنجليزي أو أرقام أو _ .', password_too_short: 'كلمة المرور لازم تكون 8 أحرف على الأقل',
  name_required: 'الاسم مطلوب', username_taken: 'اسم المستخدم ده مستخدم قبل كده', already_set_up: 'الحساب اتجهز قبل كده. سجل دخولك',
  wrong_current_password: 'كلمة المرور الحالية غلط', forbidden: 'ليس لديك صلاحية', owner_only: 'للمالك فقط', server_error: 'حصل خطأ. جرب تاني',
  outside_radius: 'أنت خارج نطاق مكان العمل', weak_gps: 'إشارة الموقع ضعيفة. اطلع لمكان مفتوح وجرب تاني', workplace_not_set: 'المالك لسه ما حدّدش موقع العمل',
  already_checked_in: 'سجلت حضورك النهاردة', not_checked_in: 'لازم تسجل الحضور الأول', already_checked_out: 'سجلت انصرافك النهاردة',
  report_required: 'لازم تكتب التقرير اليومي قبل الانصراف', report_empty: 'اكتب تقريرك (3 حروف على الأقل)', bad_location: 'تعذر تحديد الموقع',
  bad_days: 'عدد الأيام غير صحيح', bad_date: 'التاريخ غير صحيح', reason_required: 'السبب مطلوب في الإجازة المرضية', bad_amount: 'المبلغ غير صحيح',
  not_pending: 'الطلب اتقفل قبل كده', bad_phone: 'رقم التليفون غير صحيح', has_history: 'العميل ليه سجل صيانة. مينفعش يتحذف', bad_brand: 'اختر نوع الجهاز',
  brand_other_required: 'اكتب نوع الجهاز', issue_required: 'اكتب العطل', not_enough_stock: 'الكمية في المخزن مش كفاية', customer_not_found: 'العميل غير موجود',
  locked_delivered: 'الجهاز اتسلم. المالك فقط يعدله', day_closed: 'اليوم اتقفل. مينفعش التعديل', challenge_expired: 'انتهت المحاولة. جرب تاني', passkey_failed: 'فشل التحقق بالبصمة',
  idle_timeout: 'انتهت الجلسة بسبب عدم النشاط. سجل دخولك تاني', bad_value: 'قيمة غير صحيحة', bad_status: 'حالة غير صحيحة',
};
const msg = (e) => { if (e && e.extra && e.message === 'outside_radius') return `أنت بعيد ${e.extra.distance} متر. النطاق المسموح ${e.extra.radius} متر`; return ERR[e && e.message] || 'حصل خطأ. جرب تاني'; };
async function api(path, o = {}) {
  const r = await fetch('/api' + path, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', ...(o.poll ? { 'X-Poll': '1' } : {}) }, credentials: 'same-origin', body: o.body ? JSON.stringify(o.body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || 'server_error'); e.status = r.status; e.extra = d; throw e; }
  return d;
}
const PAGES = {
  home: { t: 'نظرة عامة', i: 'home', m: 'emp' }, attendance: { t: 'الحضور والانصراف', i: 'pin', m: 'emp' }, requests: { t: 'الإجازات والسلف', i: 'calendar', m: 'emp' },
  team: { t: 'الموظفون', i: 'users', m: 'emp', o: 1 }, reports: { t: 'التقارير اليومية', i: 'file', m: 'emp' }, tasks: { t: 'المهام', i: 'clip', m: 'emp' },
  payroll: { t: 'المرتبات', i: 'wallet', m: 'emp', o: 1 }, custody: { t: 'العُهد', i: 'box', m: 'emp' }, announce: { t: 'الإعلانات والتقييم', i: 'mega', m: 'emp' },
  cushome: { t: 'نظرة عامة', i: 'home', m: 'cus', p: 'repairs.view' }, customers: { t: 'العملاء', i: 'users', m: 'cus', p: 'customers.view' },
  repairs: { t: 'أجهزة الصيانة', i: 'wrench', m: 'cus', p: 'repairs.view' }, parts: { t: 'المخزن', i: 'box', m: 'cus', p: 'parts.view' }, cash: { t: 'الخزينة', i: 'dollar', m: 'cus', p: 'expenses.view' },
};
const BOTTOM = { emp: ['home', 'attendance', 'requests', 'team'], cus: ['cushome', 'customers', 'repairs', 'parts'] };
const LEAVE = { annual: 'سنوية', sick: 'مرضية', unpaid: 'بدون مرتب', other: 'أخرى' };
const ST = { pending: 'قيد المراجعة', approved: 'تمت الموافقة', rejected: 'مرفوض' };
const CAT = { vip: 'VIP', retail: 'قطاعي', wholesale: 'جملة', semi: 'نص جملة' };
const RST = { received: 'تم الاستلام', inspected: 'تم الفحص', repaired: 'تم الإصلاح', delivered: 'تم التسليم', rejected: 'ملغي / مرفوض' };
const BRANDS = ['شاشة LED','شاشة LCD','شاشة OLED / QLED','تلفزيون سمارت','شاشة كمبيوتر (مونيتور)','شاشة عرض / ديجيتال ساينج','بروجيكتور','ريسيفر / ديكودر','أخرى'];
const PARTS_SUGGEST = ['بانيل (Panel) شاشة','T-con (بوردة التحكم)','بوردة باور (Power Board)','بوردة مين (Main Board)','شرائط إضاءة خلفية (Backlight LED)','سوبلاي / ترانس','بوردة Inverter','كابلات LVDS / FFC','ريموت كنترول','سماعات / سبيكر','مفاتيح وأزرار','ستاند / قاعدة'];
const trkSteps = [{ k: 'received', t: 'تم الاستلام' }, { k: 'inspected', t: 'تم الفحص' }, { k: 'repair', t: 'تحت الإصلاح' }, { k: 'ready', t: 'جاهز للاستلام' }, { k: 'delivered', t: 'تم التسليم' }];
const trkNow = (t) => { const m = { received: [0, 'تم الاستلام', 'استلمنا جهازك وهنبدأ الفحص قريبًا.'], inspected: [2, 'تحت الإصلاح', 'تم فحص جهازك وهو الآن تحت الإصلاح.'], repaired: [3, 'جاهز للاستلام', 'جهازك جاهز. تقدر تعدي علينا تستلمه.'], delivered: [4, 'تم التسليم', 'تم تسليم الجهاز. شكرًا لثقتك فينا.'], rejected: [0, 'ملغي', 'تم إلغاء أمر الصيانة. كلّمنا لو محتاج تفاصيل.'] }[t.status] || [0, t.statusLabel, '']; return { ix: m[0], label: m[1], msg: m[2] }; };
const wa = (phone, text) => { let p = String(phone || '').replace(/[^0-9]/g, ''); if (p.startsWith('00')) p = p.slice(2); else if (p.startsWith('0')) p = '20' + p.slice(1); return 'https://wa.me/' + p + '?text=' + encodeURIComponent(text); };
const M = (n) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('ar-EG');
const qrSvg = (text) => { try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ scalable: true, margin: 0 }); } catch (e) { return ''; } };

createApp({
  setup() {
    const view = ref('loading'), page = ref('home'), mode = ref(localStorage.mode || 'emp'), menu = ref(false), busy = ref(false), err = ref(''), show = ref(false), toast = ref('');
    const light = ref(document.documentElement.classList.contains('light'));
    const me = ref({}), home = ref(null), unread = ref(0), notice = ref('');
    const f = reactive({ username: '', password: '', password2: '', displayName: '' });
    const pw = reactive({ cur: '', n1: '', msg: '', ok: false });
    const D = reactive({ emps: [], cat: [], att: null, today: null, wp: null, leaves: [], advs: [], balance: 0, reps: [], tasks: [], payroll: [], custody: [], ann: [], ratings: [], cov: null, customers: [], repairs: [], parts: [], trash: [], txns: null, dc: null, meta: null, audit: [], settings: null, passkeys: [], track: null });
    const Q = reactive({ cus: '', cat: '', rep: '', repSt: '', month: new Date().toISOString().slice(0, 7), day: '', cashMonth: new Date().toISOString().slice(0, 7) });
    const S = reactive({ name: null, d: {}, err: '' });   // generic bottom sheet
    const notifs = reactive({ show: false, list: [] });
    const printDoc = ref(null);
    const soundOn = ref(localStorage.sound !== 'off'), pushState = ref('');
    let timer = null, idleTimer = null, lastAct = Date.now(), lastUnread = -1, audioCtx = null;

    const isOwner = computed(() => me.value.role === 'owner');
    const can = (p) => isOwner.value || (me.value.permissions || []).includes(p);
    const vis = (k) => { const p = PAGES[k]; if (!p) return false; if (p.o && !isOwner.value) return false; if (p.p && !can(p.p)) return false;
      if (!isOwner.value) { if (k === 'attendance') return can('attendance.self'); if (k === 'requests') return can('leave.request') || can('advance.request'); if (k === 'reports') return can('reports.daily'); if (k === 'tasks') return can('tasks.view'); }
      return true; };
    const hasCus = computed(() => ['cushome', 'customers', 'repairs', 'parts', 'cash'].some(vis));
    const modePages = computed(() => Object.keys(PAGES).filter((k) => PAGES[k].m === mode.value && vis(k)));
    const bottom = computed(() => BOTTOM[mode.value].filter(vis).map((k) => ({ k, t: PAGES[k].t, i: PAGES[k].i })).concat([{ k: 'more', t: 'المزيد', i: 'more' }]));
    const side = computed(() => modePages.value.map((k) => ({ k, t: PAGES[k].t, i: PAGES[k].i })).concat(isOwner.value ? [{ k: 'trash', t: 'المحذوفات', i: 'trash' }] : []).concat([{ k: 'settings', t: 'الإعدادات', i: 'sliders' }]));
    const moreList = computed(() => modePages.value.filter((k) => !BOTTOM[mode.value].includes(k)).map((k) => ({ k, t: PAGES[k].t, i: PAGES[k].i })).concat(isOwner.value ? [{ k: 'trash', t: 'المحذوفات', i: 'trash' }] : []).concat([{ k: 'settings', t: 'الإعدادات', i: 'sliders' }]));
    const pageTitle = computed(() => (PAGES[page.value] ? PAGES[page.value].t : page.value === 'trash' ? 'المحذوفات' : page.value === 'settings' ? 'الإعدادات' : 'المزيد'));
    const initial = computed(() => (me.value.displayName || '؟').charAt(0));
    const say = (t) => { toast.value = t; setTimeout(() => { toast.value = ''; }, 2600); };
    const tz = 'Africa/Cairo';
    const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', timeZone: tz }) : '--:--');
    const fmtDT = (d) => new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short', timeZone: tz });
    const fmtD = (d) => new Date(d).toLocaleDateString('ar-EG', { dateStyle: 'medium', timeZone: tz });
    const mins = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    const stColor = (s) => ({ pending: 'warn', approved: 'on', rejected: 'off', received: 'warn', inspected: 'info', repaired: 'on', delivered: 'done', rejected_: 'off' }[s] || '');

    // ---------- sound / push ----------
    const beep = () => {
      if (!soundOn.value) return;
      try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); const o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.type = 'sine'; o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
        g.gain.setValueAtTime(0.0001, audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(0.25, audioCtx.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.5); o.start(); o.stop(audioCtx.currentTime + 0.5);
        setTimeout(() => { try { const o2 = audioCtx.createOscillator(), g2 = audioCtx.createGain(); o2.frequency.value = 1320; o2.connect(g2); g2.connect(audioCtx.destination); g2.gain.setValueAtTime(0.2, audioCtx.currentTime); g2.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.4); o2.start(); o2.stop(audioCtx.currentTime + 0.4); } catch (e) { /* */ } }, 180); } catch (e) { /* no audio */ }
      if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
    };
    const toggleSound = () => { soundOn.value = !soundOn.value; localStorage.sound = soundOn.value ? 'on' : 'off'; if (soundOn.value) beep(); };
    const b64u = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...b].map((c) => c.charCodeAt(0))); };
    const enablePush = async () => {
      try {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) { pushState.value = 'جهازك أو متصفحك لا يدعم إشعارات الخلفية. ثبّت التطبيق على الشاشة الرئيسية أولًا'; return; }
        const perm = await Notification.requestPermission(); if (perm !== 'granted') { pushState.value = 'لم يتم السماح بالإشعارات'; return; }
        const { key } = await api('/me/push/key'); if (!key) { pushState.value = 'الإشعارات الخارجية غير مفعلة على السيرفر'; return; }
        const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) });
        await api('/me/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } }); localStorage.push = '1'; pushState.value = 'تم تفعيل إشعارات الخلفية على هذا الجهاز';
      } catch (e) { pushState.value = 'تعذر التفعيل: ' + (e.message || ''); }
    };

    // ---------- loaders ----------
    const guard = (e) => { if (e && e.status === 401) { notice.value = e.message === 'idle_timeout' ? ERR.idle_timeout : ''; toLogin(); } else if (e) say(msg(e)); };
    const loadHome = async (poll) => {
      try { home.value = await api(mode.value === 'cus' && can('repairs.view') ? '/home' : '/home', { poll }); const n = home.value.unread || 0; if (lastUnread >= 0 && n > lastUnread) beep(); lastUnread = n; unread.value = n; } catch (e) { if (e.status === 401) guard(e); }
    };
    const L = {
      home: () => loadHome(), cushome: async () => { try { D.cov = await api('/shop-overview'); } catch (e) { guard(e); } },
      team: async () => { const [a, b] = await Promise.all([api('/employees'), D.cat.length ? null : api('/employees/catalog')]); D.emps = a.employees; if (b) D.cat = b.groups; },
      attendance: async () => { if (isOwner.value) { const [a, w] = await Promise.all([api('/attendance/day' + (Q.day ? '?day=' + Q.day : '')), api('/attendance/workplace')]); D.att = a; D.wp = w.workplace; } else { const [t, m] = await Promise.all([api('/attendance/today'), api('/attendance/month?month=' + Q.month)]); D.today = t; D.att = m; } },
      requests: async () => { const [a, b] = await Promise.all([api('/leaves'), api('/advances')]); D.leaves = a.leaves; D.balance = a.balance; D.advs = b.advances; },
      reports: async () => { D.reps = (await api('/reports' + (isOwner.value && Q.day ? '?day=' + Q.day : ''))).reports; },
      tasks: async () => { D.tasks = (await api('/tasks')).tasks; if (isOwner.value && !D.emps.length) await L.team(); },
      payroll: async () => { D.payroll = (await api('/payroll?month=' + Q.month)).rows; },
      custody: async () => { D.custody = (await api('/custody')).custody; if (isOwner.value && !D.emps.length) await L.team(); },
      announce: async () => { const [a, r] = await Promise.all([api('/announcements'), api('/ratings')]); D.ann = a.announcements; D.ratings = r.ratings; if (isOwner.value && !D.emps.length) await L.team(); },
      customers: async () => { D.customers = (await api('/customers?q=' + encodeURIComponent(Q.cus) + (Q.cat ? '&cat=' + Q.cat : ''))).customers; },
      repairs: async () => { D.repairs = (await api('/repairs?q=' + encodeURIComponent(Q.rep) + (Q.repSt ? '&status=' + Q.repSt : ''))).repairs; },
      parts: async () => { D.parts = (await api('/parts')).parts; },
      cash: async () => { D.txns = await api('/txns?month=' + Q.cashMonth); if (isOwner.value) D.dc = await api('/dayclose'); },
      trash: async () => { D.trash = (await api('/trash')).items; },
      settings: async () => { D.passkeys = (await api('/me/passkeys')).passkeys; if (isOwner.value) D.settings = (await api('/settings')).settings; },
    };
    const load = async (k) => { try { if (L[k]) await L[k](); } catch (e) { guard(e); } };
    const go = async (p) => { page.value = p; menu.value = false; window.scrollTo(0, 0); if (!D.meta) api('/meta').then((m) => { D.meta = m; }).catch(() => {}); await load(p); };
    const setMode = (m) => { mode.value = m; localStorage.mode = m; go(m === 'emp' ? 'home' : 'cushome'); };
    const enter = async (u) => {
      me.value = u; view.value = 'app'; lastUnread = -1; notice.value = '';
      if (mode.value === 'cus' && !hasCus.value) mode.value = 'emp';
      page.value = mode.value === 'emp' ? 'home' : 'cushome';
      api('/meta').then((m) => { D.meta = m; }).catch(() => {});
      await Promise.all([loadHome(), load(page.value)]);
      clearInterval(timer); timer = setInterval(() => { loadHome(true); if (page.value === 'attendance' && isOwner.value) load('attendance'); }, 8000);
      lastAct = Date.now(); clearInterval(idleTimer); idleTimer = setInterval(idleCheck, 15000);
    };
    const idleCheck = () => { const lim = (me.value.idleMinutes || 10) * 60000; if (view.value === 'app' && Date.now() - lastAct > lim) { notice.value = ERR.idle_timeout; api('/auth/logout', { method: 'POST' }).catch(() => {}); toLogin(); } };
    const toLogin = () => { clearInterval(timer); clearInterval(idleTimer); me.value = {}; home.value = null; menu.value = false; S.name = null; notifs.show = false; printDoc.value = null; f.username = f.password = ''; view.value = 'login'; };
    const actPing = () => { lastAct = Date.now(); };
    ['click', 'keydown', 'touchstart', 'scroll'].forEach((ev) => window.addEventListener(ev, actPing, { passive: true }));

    // ---------- auth ----------
    const boot = async () => {
      if (location.pathname.startsWith('/t/')) { view.value = 'track'; try { D.track = await api('/track/' + location.pathname.split('/')[2]); } catch (e) { D.track = { error: true }; } return; }
      try { const d = await api('/auth/me'); await enter(d.user); return; } catch (e) { if (e.message === 'idle_timeout') notice.value = ERR.idle_timeout; }
      try { const s = await api('/auth/status'); view.value = s.needsSetup ? 'setup' : 'login'; } catch (e) { view.value = 'login'; }
    };
    const doLogin = async () => {
      err.value = ''; busy.value = true;
      try { const d = await api('/auth/login', { method: 'POST', body: { username: f.username, password: f.password } }); f.password = ''; await enter(d.user); } catch (e) { err.value = msg(e); }
      busy.value = false;
    };
    const doSetup = async () => {
      err.value = ''; if (f.password !== f.password2) { err.value = 'كلمتا المرور غير متطابقتين'; return; }
      busy.value = true;
      try { const d = await api('/auth/setup', { method: 'POST', body: { username: f.username, password: f.password, displayName: f.displayName } }); f.password = f.password2 = ''; await enter(d.user); say('تم إنشاء حسابك'); } catch (e) { err.value = msg(e); }
      busy.value = false;
    };
    const logout = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); notice.value = ''; toLogin(); };
    const toggleTheme = () => { light.value = !light.value; document.documentElement.classList.toggle('light', light.value); localStorage.theme = light.value ? 'light' : 'dark'; };
    const hasPk = ref(localStorage.pk === '1' && !!window.SimpleWebAuthnBrowser);
    const passkeyLogin = async () => {
      err.value = ''; busy.value = true;
      try {
        const o = await api('/auth/passkey/options', { method: 'POST', body: {} }); const cid = o.cid;
        const resp = await SimpleWebAuthnBrowser.startAuthentication({ optionsJSON: o });
        const d = await api('/auth/passkey/verify', { method: 'POST', body: { cid, response: resp } }); await enter(d.user);
      } catch (e) { err.value = e.name === 'NotAllowedError' ? 'تم إلغاء التحقق بالبصمة' : msg(e); }
      busy.value = false;
    };
    const addPasskey = async () => {
      try {
        const o = await api('/me/passkeys/options', { method: 'POST', body: {} });
        const resp = await SimpleWebAuthnBrowser.startRegistration({ optionsJSON: o });
        await api('/me/passkeys/verify', { method: 'POST', body: { response: resp, name: (navigator.userAgent.match(/\(([^)]+)\)/) || [, 'هذا الجهاز'])[1].slice(0, 30) } });
        localStorage.pk = '1'; say('تم تفعيل الدخول بالبصمة / الوجه'); load('settings');
      } catch (e) { say(e.name === 'NotAllowedError' ? 'تم الإلغاء' : (e.status ? msg(e) : 'جهازك لا يدعم الدخول بالبصمة هنا')); }
    };
    const delPasskey = async (id) => { await api('/me/passkeys/' + id, { method: 'DELETE' }); load('settings'); };
    const changePw = async () => { pw.msg = ''; try { await api('/auth/change-password', { method: 'POST', body: { currentPassword: pw.cur, newPassword: pw.n1 } }); pw.ok = true; pw.msg = 'تم تغيير كلمة المرور'; pw.cur = pw.n1 = ''; } catch (e) { pw.ok = false; pw.msg = msg(e); } };
    const setIdle = async (m) => { try { const r = await api('/me/idle', { method: 'PUT', body: { minutes: m } }); me.value.idleMinutes = r.idleMinutes; say('تم الحفظ'); } catch (e) { guard(e); } };

    // ---------- generic sheet ----------
    const open = (name, d = {}) => { S.name = name; S.d = reactive(JSON.parse(JSON.stringify(d))); S.err = ''; menu.value = false; };
    const close = () => { S.name = null; };
    const run = async (fn, okMsg, reload) => { S.err = ''; busy.value = true; try { const r = await fn(); if (okMsg) say(okMsg); if (reload) await load(page.value); loadHome(true); busy.value = false; return r || true; } catch (e) { if (e.status === 401) guard(e); else S.err = msg(e); busy.value = false; return false; } };

    // employees
    const openEmp = async (e) => { if (!D.cat.length) await L.team(); open('emp', e ? { id: e.id, username: e.username, displayName: e.displayName, phone: e.phone || '', jobTitle: e.jobTitle || '', perms: [...e.permissions], isActive: e.isActive, shiftStart: e.shiftStart, shiftEnd: e.shiftEnd, baseSalary: e.baseSalary, leaveBalance: e.leaveBalance, reset: false, newpw: '' }
      : { id: null, username: '', password: '', displayName: '', phone: '', jobTitle: '', perms: ['attendance.self', 'leave.request', 'advance.request', 'reports.daily'], isActive: true, shiftStart: '09:00', shiftEnd: '17:00', baseSalary: 0, leaveBalance: 21 }); };
    const togglePerm = (k) => { const p = S.d.perms, i = p.indexOf(k); if (i >= 0) p.splice(i, 1); else p.push(k); };
    const saveEmp = () => { const d = S.d; return run(async () => { const body = { displayName: d.displayName, phone: d.phone, jobTitle: d.jobTitle, permissions: d.perms, shiftStart: d.shiftStart, shiftEnd: d.shiftEnd, baseSalary: d.baseSalary, leaveBalance: d.leaveBalance };
      if (d.id) await api('/employees/' + d.id, { method: 'PATCH', body }); else await api('/employees', { method: 'POST', body: { ...body, username: d.username, password: d.password } }); close(); await load('team'); }, 'تم الحفظ'); };
    const toggleActive = () => run(async () => { await api('/employees/' + S.d.id, { method: 'PATCH', body: { isActive: !S.d.isActive } }); close(); await load('team'); }, 'تم');
    const resetPw = () => run(async () => { await api('/employees/' + S.d.id + '/reset-password', { method: 'POST', body: { password: S.d.newpw } }); S.d.reset = false; S.d.newpw = ''; }, 'تم تغيير كلمة المرور');
    const revoke = () => run(() => api('/employees/' + S.d.id + '/revoke-sessions', { method: 'POST' }), 'تم تسجيل الخروج من كل الأجهزة');

    // attendance
    const getPos = () => new Promise((ok, no) => { if (!navigator.geolocation) return no(new Error('bad_location')); navigator.geolocation.getCurrentPosition((p) => ok(p.coords), () => no(new Error('bad_location')), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }); });
    const saveWorkplace = async (radius) => { busy.value = true; try { const c = await getPos(); await api('/attendance/workplace', { method: 'PUT', body: { lat: c.latitude, lng: c.longitude, radius } }); say('تم حفظ موقع العمل والنطاق ' + radius + ' متر'); await load('attendance'); } catch (e) { say(msg(e)); } busy.value = false; };
    const punch = async (kind) => { busy.value = true; try { const c = await getPos(); await api('/attendance/' + kind, { method: 'POST', body: { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy } }); say(kind === 'check-in' ? 'تم تسجيل حضورك' : 'تم تسجيل انصرافك'); await load('attendance'); loadHome(true); } catch (e) { if (e.message === 'report_required') { say(msg(e)); open('report', { done: '', issues: '' }); } else say(msg(e)); } busy.value = false; };

    // requests
    const openLeave = () => open('leave', { type: 'annual', fromDay: new Date().toISOString().slice(0, 10), days: 1, reason: '' });
    const saveLeave = () => run(async () => { await api('/leaves', { method: 'POST', body: { ...S.d, days: +S.d.days } }); close(); await load('requests'); }, 'تم إرسال الطلب للمالك');
    const openAdv = () => open('adv', { amount: '', reason: '' });
    const saveAdv = () => run(async () => { await api('/advances', { method: 'POST', body: { amount: +S.d.amount, reason: S.d.reason } }); close(); await load('requests'); }, 'تم إرسال الطلب للمالك');
    const decide = async (kind, id, status) => { try { await api('/' + kind + '/' + id, { method: 'PATCH', body: { status } }); say(status === 'approved' ? 'تمت الموافقة' : 'تم الرفض'); await load('requests'); loadHome(true); } catch (e) { guard(e); } };
    // reports
    const openReport = () => open('report', { done: '', issues: '' });
    const saveReport = () => run(async () => { await api('/reports', { method: 'POST', body: S.d }); close(); if (page.value === 'attendance') await load('attendance'); else if (page.value === 'reports') await load('reports'); }, 'تم إرسال التقرير');
    // tasks
    const openTask = (t) => open('task', t && t.id ? { id: t.id, title: t.title, details: t.details || '', assignedTo: t.assignedTo, dueDay: t.dueDay || '' } : { title: '', details: '', assignedTo: (D.emps[0] || {}).id || '', dueDay: '' });
    const saveTask = () => run(async () => { await api(S.d.id ? '/tasks/' + S.d.id : '/tasks', { method: S.d.id ? 'PATCH' : 'POST', body: S.d }); close(); await load('tasks'); }, 'تم إسناد المهمة');
    const doneTask = async (t) => { try { await api('/tasks/' + t.id + '/done', { method: 'POST' }); await load('tasks'); } catch (e) { guard(e); } };
    const delTask = async (t) => { if (!confirm('حذف المهمة؟ هتروح لسلة المحذوفات وتقدر تسترجعها.')) return; try { await api('/tasks/' + t.id, { method: 'DELETE' }); await load('tasks'); } catch (e) { guard(e); } };
    // custody
    const openCustody = () => open('custody', { userId: (D.emps[0] || {}).id || '', amount: '', note: '' });
    const saveCustody = () => run(async () => { await api('/custody', { method: 'POST', body: { ...S.d, amount: +S.d.amount } }); close(); await load('custody'); }, 'تم تسجيل العهدة');
    const settleCustody = async (c) => { try { await api('/custody/' + c.id + '/settle', { method: 'POST' }); await load('custody'); } catch (e) { guard(e); } };
    // announcements / ratings
    const openAnn = (a) => open('ann', a && a.id ? { id: a.id, title: a.title, body: a.body || '' } : { title: '', body: '' });
    const saveAnn = () => run(async () => { await api(S.d.id ? '/announcements/' + S.d.id : '/announcements', { method: S.d.id ? 'PATCH' : 'POST', body: S.d }); close(); await load('announce'); }, 'تم نشر الإعلان');
    const delAnn = async (a) => { if (!confirm('حذف الإعلان؟ هيروح لسلة المحذوفات.')) return; try { await api('/announcements/' + a.id, { method: 'DELETE' }); await load('announce'); } catch (e) { guard(e); } };
    const openRate = () => open('rate', { userId: (D.emps[0] || {}).id || '', score: 5, note: '' });
    const saveRate = () => run(async () => { await api('/ratings', { method: 'POST', body: { ...S.d, score: +S.d.score } }); close(); await load('announce'); }, 'تم حفظ التقييم');

    // customers
    const catKeys = Object.keys(CAT);
    const openCus = (c) => open('cus', c ? { ...c, edit: true } : { name: '', phone: '', category: 'retail', address: '', notes: '' });
    const saveCus = () => run(async () => { const b = { name: S.d.name, phone: S.d.phone, category: S.d.category, address: S.d.address, notes: S.d.notes }; if (S.d.id) await api('/customers/' + S.d.id, { method: 'PATCH', body: b }); else await api('/customers', { method: 'POST', body: b }); close(); await load('customers'); }, 'تم الحفظ');
    const showCus = async (c) => { try { const r = await api('/customers/' + c.id); open('cusview', { c: r.customer, repairs: r.repairs }); } catch (e) { guard(e); } };
    const delCus = () => confirm('حذف العميل؟' + (isOwner.value ? ' هيروح لسلة المحذوفات.' : ' المالك هيتبلغ.')) && run(async () => { await api('/customers/' + S.d.c.id, { method: 'DELETE' }); close(); await load('customers'); }, 'تم حذف العميل');
    // repairs
    const openRepair = (c) => open('newrep', { customerId: c ? c.id : '', customerName: c ? c.name : '', customerPhone: c ? c.phone : '', customerCategory: c ? c.category : 'retail', found: c ? c.name : '', brand: 'شاشة LED', brandOther: '', model: '', imei: '', issue: '', accessories: '', password: '', estimate: '', warrantyDays: 0 });
    const lookup = async () => { const p = (S.d.customerPhone || '').trim(); if (p.length < 7 || !can('customers.view')) return; try { const r = (await api('/customers?q=' + encodeURIComponent(p))).customers.find((x) => x.phone === p); if (r) { S.d.customerId = r.id; S.d.customerName = r.name; S.d.customerCategory = r.category; S.d.found = r.name; } else { S.d.customerId = ''; S.d.found = ''; } } catch (e) { /* */ } };
    const saveRepair = () => run(async () => { const d = S.d; const r = await api('/repairs', { method: 'POST', body: { customerId: d.customerId || undefined, customerName: d.customerName, customerPhone: d.customerPhone, customerCategory: d.customerCategory, brand: d.brand, brandOther: d.brandOther, model: d.model, imei: d.imei, issue: d.issue, accessories: d.accessories, password: d.password, estimate: d.estimate, warrantyDays: +d.warrantyDays || 0 } }); close(); await load('repairs'); showRepair(r.repair); }, 'تم استلام الجهاز');
    const showRepair = async (r) => { try { const x = await api('/repairs/' + r.id); open('repair', { r: x.repair, events: x.events, shop: x.shop, partId: '', partName: '', partQty: 1, partPrice: '', partCost: '', pay: '', note: '', labor: x.repair.laborPrice, disc: x.repair.discount, warranty: x.repair.warrantyDays }); if (!D.parts.length && can('parts.view')) L.parts(); } catch (e) { guard(e); } };
    const refreshRepair = async () => { const keep = { ...S.d }; const x = await api('/repairs/' + S.d.r.id); S.d.r = x.repair; S.d.events = x.events; S.d.labor = x.repair.laborPrice; S.d.disc = x.repair.discount; load(page.value); return keep; };
    const setStatus = (st) => run(async () => { await api('/repairs/' + S.d.r.id + '/status', { method: 'POST', body: { status: st, note: S.d.note } }); S.d.note = ''; await refreshRepair(); }, 'تم تحديث الحالة');
    const saveMoney = () => run(async () => { await api('/repairs/' + S.d.r.id, { method: 'PATCH', body: { laborPrice: +S.d.labor || 0, discount: +S.d.disc || 0, warrantyDays: +S.d.warranty || 0 } }); await refreshRepair(); }, 'تم الحفظ');
    const addPart = () => run(async () => { const d = S.d; await api('/repairs/' + d.r.id + '/parts', { method: 'POST', body: { partId: d.partId || undefined, name: d.partName, qty: +d.partQty || 1, price: d.partPrice, cost: d.partCost } }); d.partId = d.partName = d.partPrice = d.partCost = ''; d.partQty = 1; await refreshRepair(); if (can('parts.view')) L.parts(); }, 'تمت إضافة القطعة');
    const delPart = (p) => run(async () => { await api('/repairs/' + S.d.r.id + '/parts/' + p.id, { method: 'DELETE' }); await refreshRepair(); if (can('parts.view')) L.parts(); });
    const payRepair = () => run(async () => { await api('/repairs/' + S.d.r.id + '/pay', { method: 'POST', body: { amount: +S.d.pay } }); S.d.pay = ''; await refreshRepair(); }, 'تم تسجيل الدفعة');
    const trackUrl = (r) => location.origin + '/t/' + r.token;
    const devName = (r) => (r.brandLabel || (r.brand === 'أخرى' && r.brandOther ? r.brandOther : r.brand)) + (r.model ? ' ' + r.model : '');
    const SHOP = (shop) => (shop && shop.name) || (D.settings && D.settings.shopName) || 'البنا للإلكترونيات';
    const STMSG = { received: 'تم استلام الجهاز وهنبدأ الفحص قريبًا', inspected: 'تم فحص الجهاز وجاري تجهيز الإصلاح', repaired: 'تم إصلاح الجهاز وهو جاهز للاستلام', delivered: 'تم تسليم الجهاز. شكرًا لثقتك فينا', rejected: 'تم إلغاء الأمر' };
    const STHEAD = { received: 'تم استلام جهازك', inspected: 'تم فحص جهازك', repaired: 'تم إصلاح جهازك وهو جاهز للاستلام', delivered: 'تم تسليم جهازك. شكرًا لثقتك فينا', rejected: 'تم إلغاء أمر الصيانة' };
    const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
    const statusMsg = (r, shop) => {
      const lines = [`مرحبًا ${firstName(r.customer.name)}، ${STHEAD[r.status] || RST[r.status]}`, `من ${SHOP(shop)}`, '', `رقم الأمر: ${r.no}`, `الجهاز: ${devName(r)}`, `الحالة: ${RST[r.status]}`];
      if (r.remaining > 0 && r.status !== 'rejected') lines.push(`المتبقي للدفع: ${M(r.remaining)} جنيه`);
      lines.push('', 'تابع حالة جهازك من هنا:', trackUrl(r), '', SHOP(shop));
      return lines.join('\n');
    };
    const waStatus = (r, shop) => wa(r.customer.phone, statusMsg(r, shop));
    const cusMsg = (c, repairs) => {
      const list = (repairs || []).filter((x) => x.status !== 'rejected'); const cur = list.filter((x) => x.status !== 'delivered');
      const lines = [`مرحبًا ${firstName(c.name)}${cur.length === 1 ? '، ' + (STHEAD[cur[0].status] || RST[cur[0].status]) : ''}`, `من ${SHOP()}`];
      cur.forEach((x) => lines.push('', `رقم الأمر: ${x.no}`, `الجهاز: ${devName(x)}`, `الحالة: ${RST[x.status]}`, 'تابع حالة جهازك:', trackUrl(x)));
      lines.push('', SHOP());
      return lines.join('\n');
    };
    const waCus = (c, repairs) => wa(c.phone, cusMsg(c, repairs));
    // parts
    const openPart = (p) => open('part', p ? { ...p } : { name: '', sku: '', qty: 0, minQty: 2, cost: '', price: '' });
    const savePart = () => run(async () => { const b = { name: S.d.name, sku: S.d.sku, qty: S.d.qty, minQty: S.d.minQty, cost: S.d.cost, price: S.d.price }; if (S.d.id) await api('/parts/' + S.d.id, { method: 'PATCH', body: b }); else await api('/parts', { method: 'POST', body: b }); close(); await load('parts'); }, 'تم الحفظ');
    // cash
    const openTxn = (type, t) => open('txn', t ? { id: t.id, type: t.type, amount: t.amount, category: t.category || '', note: t.note || '' } : { type, amount: '', category: '', note: '' });
    const saveTxn = () => run(async () => { await api(S.d.id ? '/txns/' + S.d.id : '/txns', { method: S.d.id ? 'PATCH' : 'POST', body: { ...S.d, amount: +S.d.amount } }); close(); await load('cash'); }, 'تم التسجيل');
    const delPartItem = () => confirm('حذف القطعة؟' + (isOwner.value ? ' هتروح لسلة المحذوفات.' : ' المالك هيتبلغ.')) && run(async () => { await api('/parts/' + S.d.id, { method: 'DELETE' }); close(); await load('parts'); }, 'تم حذف القطعة');
    const delRepair = () => confirm('حذف أمر الصيانة؟' + (isOwner.value ? ' هيروح لسلة المحذوفات.' : ' المالك هيتبلغ.')) && run(async () => { await api('/repairs/' + S.d.r.id, { method: 'DELETE' }); close(); await load('repairs'); }, 'تم حذف الأمر');
    const openEditRep = () => { const r = S.d.r; open('editrep', { id: r.id, no: r.no, brand: r.brand, brandOther: r.brandOther || '', model: r.model || '', imei: r.imei || '', issue: r.issue || '', accessories: r.accessories || '', estimate: r.estimate || 0, warrantyDays: r.warrantyDays || 0 }); };
    const saveEditRep = () => run(async () => { const d = S.d; await api('/repairs/' + d.id, { method: 'PATCH', body: { brand: d.brand, brandOther: d.brandOther, model: d.model, imei: d.imei, issue: d.issue, accessories: d.accessories, estimate: d.estimate, warrantyDays: d.warrantyDays } }); close(); await load('repairs'); }, 'تم حفظ التعديل');
    const restoreItem = (t) => run(async () => { await api('/trash/' + t.kind + '/' + t.id + '/restore', { method: 'POST' }); await load('trash'); }, 'تم الاسترجاع');
    const delTxn = async (t) => { if (!confirm(isOwner.value ? 'حذف هذه العملية؟ هتروح لسلة المحذوفات.' : 'حذف هذه العملية؟ المالك هيتبلغ.')) return; try { await api('/txns/' + t.id, { method: 'DELETE' }); await load('cash'); } catch (e) { guard(e); } };
    const openClose = () => open('close', { counted: D.dc ? D.dc.expected : '', note: '' });
    const saveClose = () => run(async () => { await api('/dayclose', { method: 'POST', body: { counted: +S.d.counted, note: S.d.note } }); close(); await load('cash'); }, 'تم إقفال اليوم');
    // settings
    const saveSettings = () => run(async () => { const s = D.settings; D.settings = (await api('/settings', { method: 'PUT', body: { shopName: s.shopName, shopPhone: s.shopPhone, defaultWarrantyDays: s.defaultWarrantyDays, overtimeRate: s.overtimeRate, graceMinutes: s.graceMinutes } })).settings; }, 'تم حفظ الإعدادات');
    const download = (path) => { window.location.href = '/api' + path; };
    // notifications
    const openNotifs = async () => { notifs.show = true; menu.value = false; try { notifs.list = (await api('/notifications')).notifications; await api('/notifications/read-all', { method: 'POST' }); unread.value = 0; lastUnread = 0; if (home.value) home.value.unread = 0; } catch (e) { guard(e); } };
    const openNotif = (n) => { notifs.show = false; if (n.link === 'trash') { if (isOwner.value) go('trash'); return; } const k = { attendance: 'attendance', leave: 'requests', advance: 'requests', report: 'reports', task: 'tasks', repair: 'repairs', stock: 'parts', money: 'cash', custody: 'custody', announce: 'announce' }[n.link || n.kind]; if (k && vis(k)) { mode.value = PAGES[k].m; go(k); } };
    // printing
    const printNow = (doc) => { printDoc.value = doc;  };
    const printInvoice = (kind) => { const d = S.d; printNow({ type: kind, r: d.r, shop: d.shop, qr: qrSvg(trackUrl(d.r)), now: new Date() }); };
    const printSlip = (row) => printNow({ type: 'slip', row, month: Q.month, shop: (D.settings && D.settings.shopName) || 'البنا للإلكترونيات', now: new Date() });
    const printPayroll = () => printNow({ type: 'payroll', rows: D.payroll, month: Q.month, shop: (D.settings && D.settings.shopName) || 'البنا للإلكترونيات', now: new Date() });
    const printAttendance = () => printNow({ type: 'attday', att: D.att, shop: (D.settings && D.settings.shopName) || 'البنا للإلكترونيات', now: new Date() });
    const closePrint = () => { printDoc.value = null; };
    window.addEventListener('afterprint', () => { /* keep preview open so user can reprint */ });

    onMounted(() => { boot(); if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {}); });
    const doPrint = () => window.print();
    return { I, doPrint, view, page, mode, menu, busy, err, show, toast, light, me, home, unread, notice, f, pw, D, Q, S, notifs, printDoc, soundOn, pushState, isOwner, can, vis, hasCus, bottom, side, moreList, pageTitle, initial,
      fmtTime, fmtDT, fmtD, mins, stColor, M, LEAVE, ST, CAT, RST, BRANDS, trkSteps, trkNow, PARTS_SUGGEST, catKeys, hasPk,
      go, setMode, doLogin, doSetup, logout, toggleTheme, passkeyLogin, addPasskey, delPasskey, changePw, setIdle, toggleSound, enablePush, beep,
      open, close, openEmp, togglePerm, saveEmp, toggleActive, resetPw, revoke, saveWorkplace, punch, openLeave, saveLeave, openAdv, saveAdv, decide, openReport, saveReport,
      openTask, saveTask, doneTask, delTask, openCustody, saveCustody, settleCustody, openAnn, saveAnn, delAnn, openRate, saveRate,
      openCus, saveCus, showCus, delCus, openRepair, lookup, saveRepair, showRepair, setStatus, saveMoney, addPart, delPart, payRepair, trackUrl, devName, waStatus, statusMsg, waCus, cusMsg, wa,
      delPartItem, delRepair, openEditRep, saveEditRep, restoreItem, openPart, savePart, openTxn, saveTxn, delTxn, openClose, saveClose, saveSettings, download, openNotifs, openNotif, printInvoice, printSlip, printPayroll, printAttendance, closePrint, L, load };
  },
}).mount('#app');
