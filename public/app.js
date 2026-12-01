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
// ---------- offline-first plumbing ----------
// Reads fall back to the last copy saved on the phone. Writes are queued and replayed once
// there is any connection, each with a stable op id so the server never applies it twice.
const OQ = 'elbanna_outbox';
const readQ = () => { try { return JSON.parse(localStorage.getItem(OQ) || '[]'); } catch (e) { return []; } };
const writeQ = (q) => { try { localStorage.setItem(OQ, JSON.stringify(q)); } catch (e) { } };
// @simplewebauthn/browser v10 takes the options object directly, v11+ take { optionsJSON }.
const swaReg = (o) => SimpleWebAuthnBrowser.startRegistration(o).catch((e) => (e && e.name === 'TypeError' ? SimpleWebAuthnBrowser.startRegistration({ optionsJSON: o }) : Promise.reject(e)));
const swaAuth = (o) => SimpleWebAuthnBrowser.startAuthentication(o).catch((e) => (e && e.name === 'TypeError' ? SimpleWebAuthnBrowser.startAuthentication({ optionsJSON: o }) : Promise.reject(e)));
const net = reactive({ online: navigator.onLine !== false, pending: readQ().length, syncing: false, queuedAt: 0, cached: false });
// ---------- in-app update prompt ----------
// The TWA appends its own version as ?apk=X.Y when it launches. When /version.json names a
// newer APK than the one running, the app offers an Update button so no link is sent by hand.
const upd = ref(null);
const apkVer = (() => { try { const q = new URLSearchParams(location.search).get('apk'); if (q && /^[0-9]+(\.[0-9]+)*$/.test(q)) localStorage.apkVer = q; } catch (e) { } return localStorage.apkVer || ''; })();
const verNewer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; } return false; };
// A TWA that cannot report its version (older APKs) still gets the prompt: Chrome marks the
// first page it opens for the app with an android-app referrer, which we remember here.
try { if ((document.referrer || '').startsWith('android-app://')) localStorage.isTwa = '1'; } catch (e) { }
const checkUpdate = async () => {
  if (!apkVer && localStorage.isTwa !== '1') return;
  try {
    const v = await (await fetch('/version.json', { cache: 'no-store' })).json();
    if (v && v.apk && v.url && (!apkVer || verNewer(v.apk, apkVer)) && localStorage.updDismissed !== v.apk) upd.value = v;
  } catch (e) { }
};
const dismissUpdate = () => { if (upd.value) { try { localStorage.updDismissed = upd.value.apk; } catch (e) { } upd.value = null; } };
const doUpdate = () => { if (upd.value && upd.value.url) window.location.href = upd.value.url; };
// ---------- notification tones (in-app) ----------
const TONES = [{ id: 'chime', n: 'جرس' }, { id: 'bell', n: 'رنين' }, { id: 'pop', n: 'خفيفة' }, { id: 'soft', n: 'هادئة' }, { id: 'alert', n: 'تنبيه قوي' }];
const isQueued = () => Date.now() - net.queuedAt < 1800;
async function api(path, o = {}) {
  const method = o.method || 'GET';
  let r;
  try {
    r = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(o.poll ? { 'X-Poll': '1' } : {}), ...(o.opId ? { 'X-Op-Id': o.opId } : {}) }, credentials: 'same-origin', body: o.body ? JSON.stringify(o.body) : undefined });
  } catch (err) {
    net.online = false;
    if (method === 'GET') {
      const c = localStorage.getItem('eb_cache:' + path);
      if (c) { net.cached = true; try { return JSON.parse(c).d; } catch (e) { } }
    } else if (!o.noQueue) {
      const op = { path, method, body: o.body && typeof o.body === 'object' ? { ...o.body, __queued: true } : (o.body || null), opId: o.opId || (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)), at: new Date().toISOString() };
      const q = readQ(); q.push(op); writeQ(q); net.pending = q.length; net.queuedAt = Date.now();
      return { queued: true, opId: op.opId };
    }
    const e2 = new Error('offline'); e2.offline = true; throw e2;
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || 'server_error'); e.status = r.status; e.extra = d; throw e; }
  net.online = true; net.cached = false;
  if (method === 'GET' && !o.noCache) { try { localStorage.setItem('eb_cache:' + path, JSON.stringify({ t: Date.now(), d })); } catch (e) { } }
  return d;
}
// Offline sign-in: only on a device where this user already signed in online. We keep a slow
// PBKDF2 verifier, never the password. Valid 30 days, 5 tries then a 15 minute lock.
const OC = 'elbanna_offlogin';
const OC_DAYS = 30;
const offlineCred = () => { try { return JSON.parse(localStorage.getItem(OC) || 'null'); } catch (e) { return null; } };
const pbkdf2 = async (pw, salt) => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: Uint8Array.from(atob(salt), (c) => c.charCodeAt(0)), iterations: 150000, hash: 'SHA-256' }, key, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
};
const saveOfflineCred = async (u, pw, user) => {
  try {
    const salt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    const v = await pbkdf2(String(pw), salt);
    localStorage.setItem(OC, JSON.stringify({ u: String(u).trim().toLowerCase(), salt, v, at: Date.now(), fails: 0,
      user: { id: user.id, username: user.username, displayName: user.displayName, role: user.role, permissions: user.permissions || [], idleMinutes: user.idleMinutes, jobTitle: user.jobTitle, shiftStart: user.shiftStart, shiftEnd: user.shiftEnd, baseSalary: user.baseSalary, leaveBalance: user.leaveBalance } }));
  } catch (e) { }
};
const offlineLogin = async (u, pw) => {
  const c = offlineCred();
  const name = String(u || '').trim().toLowerCase();
  if (!c || c.u !== name) return { ok: false, msg: 'مفيش بيانات محفوظة على الجهاز ده. لازم تسجل دخول مرة والنت شغال' };
  if (Date.now() - c.at > OC_DAYS * 86400000) return { ok: false, msg: 'البيانات المحفوظة انتهت (' + OC_DAYS + ' يوم). سجل دخول والنت شغال' };
  if ((c.fails || 0) >= 5 && Date.now() - (c.lockAt || 0) < 900000) return { ok: false, msg: 'محاولات كثيرة. استنى 15 دقيقة وجرب تاني' };
  const v = await pbkdf2(String(pw || ''), c.salt);
  if (v !== c.v) { c.fails = (c.fails || 0) + 1; c.lockAt = Date.now(); localStorage.setItem(OC, JSON.stringify(c)); return { ok: false, msg: c.fails >= 5 ? 'محاولات كثيرة. استنى 15 دقيقة' : 'كلمة المرور غير صحيحة (أوفلاين)' }; }
  c.fails = 0; localStorage.setItem(OC, JSON.stringify(c));
  return { ok: true, user: c.user };
};
let flushing = false;
async function flushQ() {
  if (flushing) return 0;
  let q = readQ(); if (!q.length) { net.pending = 0; return 0; }
  flushing = true; net.syncing = true; let dropped = 0;
  for (const op of [...q]) {
    try {
      const res = await fetch('/api' + op.path, { method: op.method, headers: { 'Content-Type': 'application/json', 'X-Op-Id': op.opId }, credentials: 'same-origin', body: op.body ? JSON.stringify(op.body) : undefined });
      if (res.status === 401) break;
      if (!res.ok) {
        if (res.status >= 400 && res.status < 500 && res.status !== 429) { q = q.filter((x) => x.opId !== op.opId); writeQ(q); dropped++; continue; }
        break;
      }
      q = q.filter((x) => x.opId !== op.opId); writeQ(q);
    } catch (e) { break; }
  }
  flushing = false; net.syncing = false; net.pending = q.length;
  if (!q.length) { net.online = true; net.queuedAt = Date.now(); }
  return dropped;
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
    const say = (t) => { toast.value = (isQueued() ? 'أوفلاين — ' : '') + t + (isQueued() ? ' | هتتزامن أول ما النت يرجع' : ''); setTimeout(() => { toast.value = ''; }, 2800); };
    const tz = 'Africa/Cairo';
    const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', timeZone: tz }) : '--:--');
    const fmtDT = (d) => new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short', timeZone: tz });
    const fmtD = (d) => new Date(d).toLocaleDateString('ar-EG', { dateStyle: 'medium', timeZone: tz });
    const mins = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    const stColor = (s) => ({ pending: 'warn', approved: 'on', rejected: 'off', received: 'warn', inspected: 'info', repaired: 'on', delivered: 'done', rejected_: 'off' }[s] || '');

    // ---------- sound / push ----------
    const unlockAudio = () => {
      try { if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) { }
    };
    const tone = ref(localStorage.notifTone || 'chime');
    const playTone = (id) => { try { const a = new Audio('/sounds/' + (id || tone.value) + '.wav?v=13'); a.play().catch(() => { }); } catch (e) { } };
    const setTone = (id) => { tone.value = id; try { localStorage.notifTone = id; } catch (e) { } playTone(id); };
    const beep = () => {
      if (!soundOn.value) return;
      unlockAudio();
      playTone();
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
    const guard = (e) => { if (e && e.offline) { say('مفيش نت. التطبيق شغال بالبيانات المحفوظة'); return; } if (e && e.status === 401) { notice.value = e.message === 'idle_timeout' ? ERR.idle_timeout : ''; toLogin(); } else if (e) say(msg(e)); };
    const loadHome = async (poll) => {
      try { home.value = await api(mode.value === 'cus' && can('repairs.view') ? '/home' : '/home', { poll }); const n = home.value.unread || 0; if (lastUnread >= 0 && n > lastUnread) beep(); lastUnread = n; unread.value = n; } catch (e) { if (e.status === 401) guard(e); }
    };
    const L = {
      home: () => loadHome(), cushome: async () => { try { D.cov = await api('/shop-overview'); } catch (e) { guard(e); } },
      team: async () => { const [a, b] = await Promise.all([api('/employees'), D.cat.length ? null : api('/employees/catalog')]); D.emps = a.employees; if (b) D.cat = b.groups; },
      attendance: async () => { if (isOwner.value) { const [a, w] = await Promise.all([api('/attendance/day' + (Q.day ? '?day=' + Q.day : '')), api('/attendance/workplace')]); D.att = a; D.wp = w.workplace; if (w.workplace && w.workplace.radius) Q.radius = w.workplace.radius; } else { const [t, m] = await Promise.all([api('/attendance/today'), api('/attendance/month?month=' + Q.month)]); D.today = t; D.att = m; } },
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
    // ---------- Android back button: walk the app step by step, exit only from home ----------
    // Every page, sheet, drawer and panel pushes a history entry; Back unwinds them one at a time.
    const navStack = [];
    let ignorePops = 0;
    const basePage = () => (mode.value === 'cus' ? 'cushome' : 'home');
    const uiPush = (kind) => { navStack.push(kind); try { history.pushState({ elb: navStack.length }, ''); } catch (e) { } };
    const uiClose = (kind) => {
      const i = navStack.lastIndexOf(kind);
      if (i < 0) return;
      navStack.splice(i, 1);
      if (i === navStack.length) { ignorePops++; try { history.back(); } catch (e) { } }
    };
    window.addEventListener('popstate', () => {
      if (ignorePops > 0) { ignorePops--; return; }
      const top = navStack[navStack.length - 1];
      if (!top || view.value !== 'app') return;
      navStack.pop();
      if (top === 'sheet') S.name = null;
      else if (top === 'menu') menu.value = false;
      else if (top === 'notifs') notifs.show = false;
      else if (top === 'print') printDoc.value = null;
      else if (top.startsWith('page:')) { const prev = [...navStack].reverse().find((x) => x.startsWith('page:')); go(prev ? prev.slice(5) : basePage(), true); }
    });
    const go = async (p, fromBack) => { if (!fromBack && page.value !== p) uiPush('page:' + p); page.value = p; menu.value = false; window.scrollTo(0, 0); if (!D.meta) api('/meta').then((m) => { D.meta = m; }).catch(() => {}); await load(p); };
    watch(menu, (v) => { v ? uiPush('menu') : uiClose('menu'); });
    watch(() => S.name, (v, o) => { if (v && !o) uiPush('sheet'); else if (!v && o) uiClose('sheet'); });
    watch(() => notifs.show, (v) => { v ? uiPush('notifs') : uiClose('notifs'); });
    watch(printDoc, (v) => { v ? uiPush('print') : uiClose('print'); });
    const setMode = (m) => { mode.value = m; localStorage.mode = m; go(m === 'emp' ? 'home' : 'cushome'); };
    const enter = async (u) => {
      navStack.length = 0; me.value = u; view.value = 'app'; lastUnread = -1; notice.value = '';
      if (mode.value === 'cus' && !hasCus.value) mode.value = 'emp';
      page.value = mode.value === 'emp' ? 'home' : 'cushome';
      api('/meta').then((m) => { D.meta = m; }).catch(() => {});
      api('/me/passkeys').then((r) => { D.passkeys = r.passkeys || []; }).catch(() => {});
      flushQ().then((d) => { if (d) say('فيه ' + d + ' عملية قديمة اترفضت من السيرفر'); }).catch(() => {});
      try { await Promise.all([loadHome(), load(page.value)]); } catch (e) { }
      clearInterval(timer); timer = setInterval(() => { loadHome(true); if (page.value === 'attendance' && isOwner.value) load('attendance'); }, 8000);
      lastAct = Date.now(); clearInterval(idleTimer); idleTimer = setInterval(idleCheck, 15000);
    };
    const idleCheck = () => { const lim = (me.value.idleMinutes || 10) * 60000; if (view.value === 'app' && Date.now() - lastAct > lim) { notice.value = ERR.idle_timeout; api('/auth/logout', { method: 'POST', noQueue: true }).catch(() => {}); toLogin(); } };
    const toLogin = () => { clearInterval(timer); clearInterval(idleTimer); navStack.length = 0; me.value = {}; home.value = null; menu.value = false; S.name = null; notifs.show = false; printDoc.value = null; f.username = f.password = ''; view.value = 'login'; };
    const actPing = () => { lastAct = Date.now(); };
    ['click', 'keydown', 'touchstart', 'scroll'].forEach((ev) => window.addEventListener(ev, actPing, { passive: true }));

    // ---------- auth ----------
    const boot = async () => {
      checkUpdate();
      if (location.pathname.startsWith('/t/')) { view.value = 'track'; try { D.track = await api('/track/' + location.pathname.split('/')[2]); } catch (e) { D.track = { error: true }; } return; }
      api('/auth/passkey/exists', { noQueue: true }).then((r) => { hasPk.value = !!r.exists && !!window.SimpleWebAuthnBrowser; }).catch(() => { });
      try { const d = await api('/auth/me'); const c = offlineCred(); if (c && c.user && c.user.id === d.user.id) { c.at = Date.now(); localStorage.setItem(OC, JSON.stringify(c)); } await enter(d.user); return; } catch (e) { if (e.message === 'idle_timeout') notice.value = ERR.idle_timeout; }
      try { const s = await api('/auth/status'); view.value = s.needsSetup ? 'setup' : 'login'; } catch (e) { view.value = 'login'; }
    };
    const doLogin = async () => {
      err.value = ''; busy.value = true;
      if (!navigator.onLine) {
        const r = await offlineLogin(f.username, f.password);
        if (r.ok) { f.password = ''; await enter(r.user); say('دخلت أوفلاين. التعديلات هتتزامن لما النت يرجع'); }
        else err.value = r.msg;
        busy.value = false; return;
      }
      try { const d = await api('/auth/login', { method: 'POST', noQueue: true, body: { username: f.username, password: f.password } }); await saveOfflineCred(f.username, f.password, d.user); f.password = ''; await enter(d.user); }
      catch (e) {
        if (e && e.offline) {
          const r = await offlineLogin(f.username, f.password);
          if (r.ok) { f.password = ''; await enter(r.user); say('دخلت أوفلاين. التعديلات هتتزامن لما النت يرجع'); }
          else err.value = r.msg;
        } else err.value = msg(e);
      }
      busy.value = false;
    };
    const doSetup = async () => {
      err.value = ''; if (f.password !== f.password2) { err.value = 'كلمتا المرور غير متطابقتين'; return; }
      busy.value = true;
      try { const d = await api('/auth/setup', { method: 'POST', noQueue: true, body: { username: f.username, password: f.password, displayName: f.displayName } }); await saveOfflineCred(f.username, f.password, d.user); f.password = f.password2 = ''; await enter(d.user); say('تم إنشاء حسابك'); } catch (e) { err.value = msg(e); }
      busy.value = false;
    };
    const logout = async () => { await api('/auth/logout', { method: 'POST', noQueue: true }).catch(() => {}); notice.value = ''; toLogin(); };
    const toggleTheme = () => { light.value = !light.value; document.documentElement.classList.toggle('light', light.value); localStorage.theme = light.value ? 'light' : 'dark'; };
    const hasPk = ref(!!window.SimpleWebAuthnBrowser && localStorage.pk === '1');
    const canOffline = ref(!!offlineCred());
    const bioOk = () => !!(window.SimpleWebAuthnBrowser && window.PublicKeyCredential);
    const passkeyLogin = async () => {
      err.value = ''; busy.value = true;
      try {
        const o = await api('/auth/passkey/options', { method: 'POST', noQueue: true, body: {} }); const cid = o.cid;
        const resp = await swaAuth(o);
        const d = await api('/auth/passkey/verify', { method: 'POST', noQueue: true, body: { cid, response: resp } }); await enter(d.user);
      } catch (e) { err.value = e.name === 'NotAllowedError' ? 'تم إلغاء التحقق بالبصمة' : msg(e); }
      busy.value = false;
    };
    const addPasskey = async () => {
      if (!bioOk()) { say('المتصفح ده مش بيدعم البصمة. افتح التطبيق من موبايل فيه بصمة مفعّلة'); return; }
      busy.value = true;
      try {
        if (navigator.credentials && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) {
          const av = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false);
          if (!av) { say('مفيش بصمة أو وش متسجل على الجهاز ده. سجّلها من إعدادات الموبايل الأول'); busy.value = false; return; }
        }
        const o = await api('/me/passkeys/options', { method: 'POST', body: {}, noQueue: true });
        const resp = await swaReg(o);
        await api('/me/passkeys/verify', { method: 'POST', body: { response: resp, name: (navigator.userAgent.match(/\(([^)]+)\)/) || [, 'هذا الجهاز'])[1].slice(0, 30) }, noQueue: true });
        localStorage.pk = '1'; hasPk.value = true; say('تم تفعيل البصمة / الوجه على الجهاز ده'); load('settings');
      } catch (e) {
        const nm = e && e.name;
        say(nm === 'NotAllowedError' ? 'تم إلغاء التحقق بالبصمة'
          : nm === 'SecurityError' ? 'الجهاز مش مسموح له يستخدم البصمة هنا. جرّب تفتح الموقع من Chrome'
          : nm === 'InvalidStateError' ? 'البصمة متسجلة قبل كده على الجهاز ده'
          : (e && e.status ? msg(e) : 'تعذر تفعيل البصمة على الجهاز ده' + (nm ? ' (كود: ' + nm + ')' : '') + '. لو المشكلة مستمرة: افتح نفس الموقع من متصفح Chrome وسجل دخولك وفعّل البصمة من الإعدادات — نفس البصمة هتشتغل في التطبيق'));
      }
      busy.value = false;
    };
    // Ask for the fingerprint/face of the signed-in user right now (used before attendance).
    const bioVerify = async () => {
      const o = await api('/me/passkeys/assert-options', { method: 'POST', body: {}, noQueue: true });
      const resp = await swaAuth(o);
      const r = await api('/me/passkeys/assert-verify', { method: 'POST', body: { cid: o.cid, response: resp }, noQueue: true });
      return r.bioToken;
    };
    const pushTest = async () => {
      try { const r = await api('/me/push/test', { method: 'POST', body: {}, noQueue: true }); pushState.value = 'تم إرسال إشعار تجريبي (' + r.subs + ' جهاز)'; }
      catch (e) { pushState.value = e.message === 'push_disabled' ? 'الإشعارات الخارجية مش مفعّلة على السيرفر' : e.message === 'no_subscription' ? 'فعّل إشعارات الخلفية الأول' : 'تعذر الإرسال'; }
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
    const purgeEmp = () => run(async () => { await api('/employees/' + S.d.id + '/purge', { method: 'POST', body: { confirm: S.d.delName } }); close(); await load('team'); }, 'تم حذف الموظف نهائيًا');
    const revoke = () => run(() => api('/employees/' + S.d.id + '/revoke-sessions', { method: 'POST' }), 'تم تسجيل الخروج من كل الأجهزة');

    // attendance
    const getPos = () => new Promise((ok, no) => { if (!navigator.geolocation) return no(new Error('bad_location')); navigator.geolocation.getCurrentPosition((p) => ok(p.coords), () => no(new Error('bad_location')), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }); });
    const saveWorkplace = async (radius) => { busy.value = true; try { const c = await getPos(); await api('/attendance/workplace', { method: 'PUT', body: { lat: c.latitude, lng: c.longitude, radius } }); say('تم حفظ موقع العمل والنطاق ' + radius + ' متر'); await load('attendance'); } catch (e) { say(msg(e)); } busy.value = false; };
    const punch = async (kind) => {
      busy.value = true;
      try {
        const c = await getPos();
        let bioToken = null;
        if ((D.passkeys || []).length) {
          try { bioToken = await bioVerify(); }
          catch (e) {
            if (e && e.name === 'NotAllowedError') { say('تم إلغاء التحقق بالبصمة'); busy.value = false; return; }
            if (!(e && e.offline)) { say('تعذر التحقق بالبصمة. جرّب تاني أو سجل من الإعدادات'); busy.value = false; return; }
            // offline: skip the biometric step, the punch is queued with its real capture time
          }
        }
        const capturedAt = new Date().toISOString();
        const r = await api('/attendance/' + kind, { method: 'POST', body: { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy, bioToken, capturedAt } });
        say(r.queued ? (kind === 'check-in' ? 'اتسجل حضورك على الموبايل' : 'اتسجل انصرافك على الموبايل') : (kind === 'check-in' ? 'تم تسجيل حضورك' : 'تم تسجيل انصرافك'));
        if (r.queued && D.today) { const a = D.today.attendance || (D.today.attendance = {}); if (kind === 'check-in') { a.checkInAt = capturedAt; a.status = a.status || 'present'; } else a.checkOutAt = capturedAt; }
        await load('attendance'); loadHome(true);
      } catch (e) {
        if (e.message === 'report_required') { say(msg(e)); open('report', { done: '', issues: '' }); }
        else if (e.message === 'biometric_required') say('لازم تأكيد بالبصمة. لو المشكلة مستمرة امسح البصمة من الإعدادات وسجل من جديد');
        else say(msg(e));
      }
      busy.value = false;
    };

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

    onMounted(() => {
      boot();
      if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
      ['pointerdown', 'touchstart', 'keydown', 'click'].forEach((ev) => document.addEventListener(ev, unlockAudio, { passive: true }));
      window.addEventListener('online', () => { net.online = true; flushQ().then((d) => { if (net.pending === 0) say('رجعت الشبكة. تمت مزامنة التعديلات'); }); });
      window.addEventListener('offline', () => { net.online = false; });
      setInterval(() => { if (navigator.onLine && net.pending) flushQ(); }, 25000);
      setInterval(() => { net.online = navigator.onLine; }, 5000);
    });
    const doPrint = () => window.print();
    return { I, doPrint, view, page, mode, menu, busy, err, show, toast, light, me, home, unread, notice, f, pw, D, Q, S, notifs, printDoc, soundOn, pushState, net, flushQ, bioOk, pushTest, canOffline, upd, doUpdate, dismissUpdate, TONES, tone, playTone, setTone, isOwner, can, vis, hasCus, bottom, side, moreList, pageTitle, initial,
      fmtTime, fmtDT, fmtD, mins, stColor, M, LEAVE, ST, CAT, RST, BRANDS, trkSteps, trkNow, PARTS_SUGGEST, catKeys, hasPk,
      go, setMode, doLogin, doSetup, logout, toggleTheme, passkeyLogin, addPasskey, delPasskey, changePw, setIdle, toggleSound, enablePush, beep,
      open, close, openEmp, togglePerm, saveEmp, toggleActive, purgeEmp, resetPw, revoke, saveWorkplace, punch, openLeave, saveLeave, openAdv, saveAdv, decide, openReport, saveReport,
      openTask, saveTask, doneTask, delTask, openCustody, saveCustody, settleCustody, openAnn, saveAnn, delAnn, openRate, saveRate,
      openCus, saveCus, showCus, delCus, openRepair, lookup, saveRepair, showRepair, setStatus, saveMoney, addPart, delPart, payRepair, trackUrl, devName, waStatus, statusMsg, waCus, cusMsg, wa,
      delPartItem, delRepair, openEditRep, saveEditRep, restoreItem, openPart, savePart, openTxn, saveTxn, delTxn, openClose, saveClose, saveSettings, download, openNotifs, openNotif, printInvoice, printSlip, printPayroll, printAttendance, closePrint, L, load };
  },
}).component('pk', window.PK).mount('#app');
