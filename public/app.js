const { createApp, ref, reactive, computed, onMounted } = Vue;
const I = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/>',
  userplus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/><path d="M19 8v6"/><path d="M22 11h-6"/>',
  at: '<path d="M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
  lock: '<path d="M5 11h14v10H5z"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/>',
  eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A9.7 9.7 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 4"/><path d="M6.6 6.6A17 17 0 0 0 2 12s4 7 10 7a9.6 9.6 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  sliders: '<path d="M4 21v-7"/><path d="M4 10V3"/><path d="M12 21v-9"/><path d="M12 8V3"/><path d="M20 21v-5"/><path d="M20 12V3"/><path d="M1 14h6"/><path d="M9 8h6"/><path d="M17 16h6"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h12"/>',
  menu: '<path d="M3 6h18"/><path d="M3 12h18"/><path d="M3 18h18"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  clock: '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"/><path d="M12 7v5l3 2"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  sun: '<path d="M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z"/><path d="M12 1v2"/><path d="M12 21v2"/><path d="M4.2 4.2l1.4 1.4"/><path d="M18.4 18.4l1.4 1.4"/><path d="M1 12h2"/><path d="M21 12h2"/><path d="M4.2 19.8l1.4-1.4"/><path d="M18.4 5.6l1.4-1.4"/>',
};
const ERR = {
  invalid_credentials: 'اسم المستخدم أو كلمة المرور غير صحيحة', too_many_attempts: 'محاولات كثيرة. استنى شوية وجرب تاني',
  bad_username: 'اسم المستخدم لازم يكون 3 إلى 30 حرف إنجليزي أو أرقام أو _ .', password_too_short: 'كلمة المرور لازم تكون 8 أحرف على الأقل',
  name_required: 'الاسم مطلوب', username_taken: 'اسم المستخدم ده مستخدم قبل كده', already_set_up: 'الحساب اتجهز قبل كده. سجل دخولك',
  wrong_current_password: 'كلمة المرور الحالية غلط', forbidden: 'ليس لديك صلاحية', owner_only: 'للمالك فقط', server_error: 'حصل خطأ. جرب تاني',
};
const msg = (e) => ERR[e && e.message] || 'حصل خطأ. جرب تاني';
async function api(path, o = {}) {
  const r = await fetch('/api' + path, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: o.body ? JSON.stringify(o.body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || 'server_error'); e.status = r.status; throw e; }
  return d;
}

createApp({
  setup() {
    const view = ref('loading'), page = ref('home'), menu = ref(false), busy = ref(false), err = ref(''), show = ref(false), toast = ref('');
    const light = ref(document.documentElement.classList.contains('light'));
    const me = ref({}), home = ref(null), emps = ref([]), cat = ref([]), unread = ref(0);
    const f = reactive({ username: '', password: '', password2: '', displayName: '' });
    const pw = reactive({ cur: '', n1: '', msg: '', ok: false });
    const emp = reactive({ show: false, id: null, username: '', password: '', displayName: '', phone: '', jobTitle: '', perms: [], isActive: true, err: '', reset: false, newpw: '' });
    const notifs = reactive({ show: false, list: [] });
    let timer = null;

    const isOwner = computed(() => me.value.role === 'owner');
    const nav = computed(() => isOwner.value
      ? [{ k: 'home', t: 'الرئيسية', i: 'home' }, { k: 'employees', t: 'الموظفون', i: 'users' }, { k: 'settings', t: 'الإعدادات', i: 'sliders' }]
      : [{ k: 'home', t: 'الرئيسية', i: 'home' }, { k: 'settings', t: 'الإعدادات', i: 'sliders' }]);
    const initial = computed(() => (me.value.displayName || '؟').charAt(0));
    const say = (t) => { toast.value = t; setTimeout(() => { toast.value = ''; }, 2600); };
    const fmtTime = (d) => new Date(d).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' });
    const fmtDT = (d) => new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' });

    const loadHome = async () => { try { home.value = await api('/home'); unread.value = home.value.unread || 0; } catch (e) { if (e.status === 401) boot(); } };
    const loadEmps = async () => { if (!isOwner.value) return; const [a, b] = await Promise.all([api('/employees'), cat.value.length ? null : api('/employees/catalog')]); emps.value = a.employees; if (b) cat.value = b.groups; };
    const go = async (p) => { page.value = p; menu.value = false; window.scrollTo(0, 0); if (p === 'home') loadHome(); if (p === 'employees') loadEmps(); };
    const enter = async (u) => {
      me.value = u; view.value = 'app'; page.value = 'home'; await loadHome(); if (u.role === 'owner') loadEmps();
      clearInterval(timer); timer = setInterval(loadHome, 30000);
    };
    const boot = async () => {
      try { const d = await api('/auth/me'); await enter(d.user); return; } catch (e) { /* not signed in */ }
      try { const s = await api('/auth/status'); view.value = s.needsSetup ? 'setup' : 'login'; } catch (e) { view.value = 'login'; }
    };
    const doLogin = async () => {
      err.value = ''; busy.value = true;
      try { const d = await api('/auth/login', { method: 'POST', body: { username: f.username, password: f.password } }); f.password = ''; await enter(d.user); } catch (e) { err.value = msg(e); }
      busy.value = false;
    };
    const doSetup = async () => {
      err.value = '';
      if (f.password !== f.password2) { err.value = 'كلمتا المرور غير متطابقتين'; return; }
      busy.value = true;
      try { const d = await api('/auth/setup', { method: 'POST', body: { username: f.username, password: f.password, displayName: f.displayName } }); f.password = f.password2 = ''; await enter(d.user); say('تم إنشاء حسابك'); } catch (e) { err.value = msg(e); }
      busy.value = false;
    };
    const logout = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); clearInterval(timer); me.value = {}; home.value = null; menu.value = false; f.username = f.password = ''; view.value = 'login'; };
    const toggleTheme = () => { light.value = !light.value; document.documentElement.classList.toggle('light', light.value); localStorage.theme = light.value ? 'light' : 'dark'; };

    const openEmp = (e) => {
      Object.assign(emp, e ? { show: true, id: e.id, username: e.username, password: '', displayName: e.displayName, phone: e.phone || '', jobTitle: e.jobTitle || '', perms: [...e.permissions], isActive: e.isActive, err: '', reset: false, newpw: '' }
        : { show: true, id: null, username: '', password: '', displayName: '', phone: '', jobTitle: '', perms: ['attendance.self', 'leave.request', 'advance.request', 'reports.daily'], isActive: true, err: '', reset: false, newpw: '' });
      menu.value = false; if (!cat.value.length) loadEmps();
    };
    const togglePerm = (k) => { const i = emp.perms.indexOf(k); if (i >= 0) emp.perms.splice(i, 1); else emp.perms.push(k); };
    const saveEmp = async () => {
      emp.err = ''; busy.value = true;
      try {
        if (emp.id) await api('/employees/' + emp.id, { method: 'PATCH', body: { displayName: emp.displayName, phone: emp.phone, jobTitle: emp.jobTitle, permissions: emp.perms } });
        else await api('/employees', { method: 'POST', body: { username: emp.username, password: emp.password, displayName: emp.displayName, phone: emp.phone, jobTitle: emp.jobTitle, permissions: emp.perms } });
        emp.show = false; say('تم الحفظ'); loadEmps(); loadHome();
      } catch (e) { emp.err = msg(e); }
      busy.value = false;
    };
    const toggleActive = async () => { try { await api('/employees/' + emp.id, { method: 'PATCH', body: { isActive: !emp.isActive } }); emp.show = false; say(emp.isActive ? 'تم إيقاف الحساب' : 'تم تفعيل الحساب'); loadEmps(); loadHome(); } catch (e) { emp.err = msg(e); } };
    const resetPw = async () => { try { await api('/employees/' + emp.id + '/reset-password', { method: 'POST', body: { password: emp.newpw } }); emp.reset = false; emp.newpw = ''; say('تم تغيير كلمة المرور'); } catch (e) { emp.err = msg(e); } };
    const revoke = async () => { try { await api('/employees/' + emp.id + '/revoke-sessions', { method: 'POST' }); say('تم تسجيل الخروج من كل الأجهزة'); } catch (e) { emp.err = msg(e); } };
    const openNotifs = async () => {
      notifs.show = true; menu.value = false;
      try { notifs.list = (await api('/notifications')).notifications; await api('/notifications/read-all', { method: 'POST' }); unread.value = 0; if (home.value) home.value.unread = 0; } catch (e) { /* ignore */ }
    };
    const changePw = async () => {
      pw.msg = ''; try { await api('/auth/change-password', { method: 'POST', body: { currentPassword: pw.cur, newPassword: pw.n1 } }); pw.ok = true; pw.msg = 'تم تغيير كلمة المرور'; pw.cur = pw.n1 = ''; } catch (e) { pw.ok = false; pw.msg = msg(e); }
    };
    onMounted(boot);
    return { I, view, page, menu, busy, err, show, toast, light, me, home, emps, cat, unread, f, pw, emp, notifs, nav, initial, isOwner,
      go, doLogin, doSetup, logout, toggleTheme, openEmp, togglePerm, saveEmp, toggleActive, resetPw, revoke, openNotifs, changePw, fmtTime, fmtDT };
  },
}).mount('#app');
