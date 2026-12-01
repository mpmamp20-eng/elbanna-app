/* in-theme Arabic pickers: time (12h ص/م), date, month, and list sheet for <select> */
(function () {
  const AR = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  const p2 = (n) => String(n).padStart(2, '0');
  const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  const DAYS = ['ح','ن','ث','ر','خ','ج','س']; // Sunday-first labels
  let open = null;
  function sheet(title, build, onOk, opts) {
    opts = opts || {};
    if (open) open.close();
    const ov = document.createElement('div'); ov.className = 'pkov';
    const sh = document.createElement('div'); sh.className = 'pksheet';
    sh.innerHTML = '<div class="pkgrab"></div><div class="pktitle"></div><div class="pkbody"></div><div class="pkacts"></div>';
    sh.querySelector('.pktitle').textContent = title;
    ov.appendChild(sh); document.body.appendChild(ov);
    const close = () => { ov.classList.add('out'); setTimeout(() => ov.remove(), 160); if (open && open.ov === ov) open = null; };
    open = { ov, close };
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    const body = sh.querySelector('.pkbody'), acts = sh.querySelector('.pkacts');
    const refresh = build(body);
    if (!opts.noConfirm) {
      const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'pkbtn ok'; ok.textContent = 'تأكيد';
      ok.onclick = () => { onOk(); close(); };
      const cn = document.createElement('button'); cn.type = 'button'; cn.className = 'pkbtn'; cn.textContent = 'إلغاء'; cn.onclick = close;
      acts.appendChild(ok); acts.appendChild(cn);
      if (opts.clear) { const cl = document.createElement('button'); cl.type = 'button'; cl.className = 'pkbtn warn'; cl.textContent = 'مسح'; cl.onclick = () => { opts.clear(); close(); }; acts.appendChild(cl); }
    } else {
      const cn = document.createElement('button'); cn.type = 'button'; cn.className = 'pkbtn'; cn.textContent = 'إلغاء'; cn.onclick = close; acts.appendChild(cn);
    }
    return { body, close, refresh };
  }
  function grid(cls) { const g = document.createElement('div'); g.className = 'pkgrid ' + (cls || ''); return g; }
  function cell(txt, on, fn, cls) { const b = document.createElement('button'); b.type = 'button'; b.className = 'pkcell' + (on ? ' on' : '') + (cls ? ' ' + cls : ''); b.textContent = txt; b.onclick = fn; return b; }

  function pickTime(val, cb, title) {
    let h24 = 9, m = 0;
    const mm = /^(\d{1,2}):(\d{2})/.exec(val || ''); if (mm) { h24 = +mm[1]; m = +mm[2]; }
    let pm = h24 >= 12, h12 = h24 % 12 || 12;
    sheet(title || 'اختر الوقت', (body) => {
      const disp = document.createElement('div'); disp.className = 'pkbig';
      const hH = document.createElement('div'); hH.className = 'pklabel'; hH.textContent = 'الساعة';
      const hG = grid('c6'); const mH = document.createElement('div'); mH.className = 'pklabel'; mH.textContent = 'الدقيقة';
      const mG = grid('c6'); const seg = document.createElement('div'); seg.className = 'pkseg';
      const bAM = document.createElement('button'); bAM.type = 'button'; bAM.textContent = 'ص';
      const bPM = document.createElement('button'); bPM.type = 'button'; bPM.textContent = 'م';
      seg.appendChild(bPM); seg.appendChild(bAM);
      const step = document.createElement('div'); step.className = 'pkstep';
      const minus = document.createElement('button'); minus.type = 'button'; minus.textContent = '− دقيقة';
      const plus = document.createElement('button'); plus.type = 'button'; plus.textContent = '+ دقيقة';
      step.appendChild(plus); step.appendChild(minus);
      const draw = () => {
        disp.innerHTML = '<span class="pkn">' + AR(p2(h12)) + '</span><span class="pkc">:</span><span class="pkn">' + AR(p2(m)) + '</span><span class="pkap">' + (pm ? 'م' : 'ص') + '</span>';
        hG.innerHTML = ''; for (let i = 1; i <= 12; i++) hG.appendChild(cell(AR(i), i === h12, () => { h12 = i; draw(); }));
        mG.innerHTML = ''; for (let i = 0; i < 60; i += 5) mG.appendChild(cell(AR(p2(i)), i === m, () => { m = i; draw(); }));
        bAM.className = pm ? '' : 'on'; bPM.className = pm ? 'on' : '';
      };
      bAM.onclick = () => { pm = false; draw(); }; bPM.onclick = () => { pm = true; draw(); };
      minus.onclick = () => { m = (m + 59) % 60; draw(); }; plus.onclick = () => { m = (m + 1) % 60; draw(); };
      [disp, seg, hH, hG, mH, mG, step].forEach((x) => body.appendChild(x)); draw();
    }, () => { const h = (h12 % 12) + (pm ? 12 : 0); cb(p2(h) + ':' + p2(m)); }, { clear: () => cb('') });
    // OK handler reads closure state
  }

  function pickDate(val, cb, title) {
    const now = new Date(); let y = now.getFullYear(), mo = now.getMonth(), d = 0;
    const mm = /^(\d{4})-(\d{2})-(\d{2})/.exec(val || ''); if (mm) { y = +mm[1]; mo = +mm[2] - 1; d = +mm[3]; }
    const todayKey = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate());
    sheet(title || 'اختر التاريخ', (body) => {
      const nav = document.createElement('div'); nav.className = 'pknav';
      const nx = document.createElement('button'); nx.type = 'button'; nx.textContent = '›';
      const pv = document.createElement('button'); pv.type = 'button'; pv.textContent = '‹';
      const ttl = document.createElement('b');
      nav.appendChild(nx); nav.appendChild(ttl); nav.appendChild(pv);
      const g = grid('c7');
      const draw = () => {
        ttl.textContent = MONTHS[mo] + ' ' + AR(y); g.innerHTML = '';
        DAYS.forEach((x) => { const s = document.createElement('span'); s.className = 'pkdow'; s.textContent = x; g.appendChild(s); });
        const first = new Date(y, mo, 1).getDay(), len = new Date(y, mo + 1, 0).getDate();
        for (let i = 0; i < first; i++) g.appendChild(document.createElement('span'));
        for (let i = 1; i <= len; i++) { const key = y + '-' + p2(mo + 1) + '-' + p2(i); g.appendChild(cell(AR(i), i === d, () => { d = i; draw(); }, key === todayKey ? 'today' : '')); }
      };
      pv.onclick = () => { mo--; if (mo < 0) { mo = 11; y--; } d = 0; draw(); };
      nx.onclick = () => { mo++; if (mo > 11) { mo = 0; y++; } d = 0; draw(); };
      const tb = document.createElement('button'); tb.type = 'button'; tb.className = 'pkcell wide'; tb.textContent = 'النهارده';
      tb.onclick = () => { y = now.getFullYear(); mo = now.getMonth(); d = now.getDate(); draw(); };
      body.appendChild(nav); body.appendChild(g); body.appendChild(tb); draw();
    }, () => { if (d) cb(y + '-' + p2(mo + 1) + '-' + p2(d)); }, {});
  }

  function pickMonth(val, cb, title) {
    const now = new Date(); let y = now.getFullYear(), mo = now.getMonth();
    const mm = /^(\d{4})-(\d{2})/.exec(val || ''); if (mm) { y = +mm[1]; mo = +mm[2] - 1; }
    sheet(title || 'اختر الشهر', (body) => {
      const nav = document.createElement('div'); nav.className = 'pknav';
      const nx = document.createElement('button'); nx.type = 'button'; nx.textContent = '›';
      const pv = document.createElement('button'); pv.type = 'button'; pv.textContent = '‹';
      const ttl = document.createElement('b'); nav.appendChild(nx); nav.appendChild(ttl); nav.appendChild(pv);
      const g = grid('c3');
      const draw = () => { ttl.textContent = AR(y); g.innerHTML = ''; MONTHS.forEach((n, i) => g.appendChild(cell(n, i === mo, () => { mo = i; draw(); }))); };
      pv.onclick = () => { y--; draw(); }; nx.onclick = () => { y++; draw(); };
      body.appendChild(nav); body.appendChild(g); draw();
    }, () => cb(y + '-' + p2(mo + 1)), {});
  }

  function pickSelect(sel) {
    const label = (sel.closest('label') && sel.closest('label').firstChild && sel.closest('label').firstChild.nodeType === 3 ? sel.closest('label').firstChild.nodeValue.trim() : '') || 'اختر';
    const s = sheet(label, (body) => {
      const list = document.createElement('div'); list.className = 'pklist';
      Array.from(sel.options).forEach((o, i) => {
        if (o.disabled) return;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'pkrow' + (i === sel.selectedIndex ? ' on' : '');
        b.innerHTML = '<span></span><i>' + (i === sel.selectedIndex ? '✓' : '') + '</i>'; b.firstChild.textContent = o.text || '—';
        b.onclick = () => { sel.selectedIndex = i; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); open && open.close(); };
        list.appendChild(b);
      });
      body.appendChild(list);
      setTimeout(() => { const on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'center' }); }, 30);
    }, null, { noConfirm: true });
  }

  document.addEventListener('mousedown', (e) => { if (e.target.tagName === 'SELECT') e.preventDefault(); }, true);
  document.addEventListener('click', (e) => { const t = e.target; if (t.tagName === 'SELECT') { e.preventDefault(); t.blur(); pickSelect(t); } }, true);
  document.addEventListener('keydown', (e) => { if (e.target.tagName === 'SELECT' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pickSelect(e.target); } }, true);

  const fmt = {
    time: (v) => { const m = /^(\d{1,2}):(\d{2})/.exec(v || ''); if (!m) return ''; const h = +m[1]; return '\u200E' + AR(h % 12 || 12) + ':' + AR(m[2]) + '\u200E ' + (h >= 12 ? 'م' : 'ص'); },
    date: (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? AR(+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + AR(m[1]) : ''; },
    month: (v) => { const m = /^(\d{4})-(\d{2})/.exec(v || ''); return m ? MONTHS[+m[2] - 1] + ' ' + AR(m[1]) : ''; },
  };
  window.PK = {
    props: { modelValue: { default: '' }, kind: { default: 'date' }, title: { default: '' } },
    emits: ['update:modelValue', 'change'],
    methods: {
      show() {
        const set = (v) => { this.$emit('update:modelValue', v); this.$emit('change', v); };
        ({ time: pickTime, date: pickDate, month: pickMonth })[this.kind](this.modelValue, set, this.title);
      },
    },
    computed: { text() { return fmt[this.kind](this.modelValue); } },
    template: '<button type="button" class="pkfield" @click="show"><span :class="{ph:!text}">{{ text || (kind==="time"?"اختر الوقت":kind==="month"?"اختر الشهر":"اختر التاريخ") }}</span><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle v-if="kind===\'time\'" cx="12" cy="12" r="9"/><path v-if="kind===\'time\'" d="M12 7v5l3 2"/><rect v-if="kind!==\'time\'" x="4" y="5" width="16" height="15" rx="3"/><path v-if="kind!==\'time\'" d="M8 3v4M16 3v4M4 10h16"/></svg></button>',
  };
})();
