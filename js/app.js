/* ===== תנ"ך בנועם – לוגיקת האתר ===== */
(function () {
  'use strict';

  const TB = window.TB, CFG = window.TB_CONFIG || {};
  const N = TB.TITLES.length;
  const PER = CFG.PER_WEEK || 4;
  const app = document.getElementById('app');

  /* ---------- עזרים ---------- */
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rnd = n => Math.floor(Math.random() * n);
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  const range = (a, b) => { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; };
  const title = n => TB.TITLES[n - 1];
  const emo = n => TB.EMOJI[n - 1];
  const chName = n => TB.chName(n);     // מלכים א' פרק ג'
  const chShort = n => TB.chShort(n);   // מל"א ג'
  const BK = TB.KEY;                    // הספר שנלמד עכשיו
  const fmt = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  /* ---------- שמירה במכשיר ---------- */
  const mem = {};
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? (k in mem ? mem[k] : d) : JSON.parse(v); } catch (e) { return k in mem ? mem[k] : d; } },
    set(k, v) { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* גלישה פרטית – נשמר בזיכרון בלבד */ } }
  };
  /* ההתקדמות נשמרת לכל ספר בנפרד (books). פרופיל ישן, מלפני שהיו כמה ספרים, שייך לחומש בראשית.
     השדות done / stars / pos מצביעים תמיד על הספר הנוכחי. */
  const newUid = () => Date.now().toString(36) + '-' + Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 8)).join('');
  let normFix = false;
  function norm(p) {
    if (!p.uid) { p.uid = newUid(); normFix = true; }   // מזהה פנימי – מבדיל בין שתי תלמידות שקיבלו במקרה אותו קוד
    if (!p.books) p.books = { gen: { done: p.done || {}, stars: p.stars || {}, pos: p.pos || {} } };
    if (!p.books[BK]) p.books[BK] = { done: {}, stars: {}, pos: {} };
    const b = p.books[BK];
    p.done = b.done; p.stars = b.stars; p.pos = b.pos;
    return p;
  }
  let profiles = LS.get('tb_profiles', {}) || {};
  Object.keys(profiles).forEach(k => norm(profiles[k]));
  if (normFix) LS.set('tb_profiles', profiles);
  let me = profiles[LS.get('tb_current', '')] || null;

  function save() {
    if (!me) return;
    profiles[me.code] = me;
    LS.set('tb_profiles', profiles);
    LS.set('tb_current', me.code);
  }
  function blank(code, name) { return norm({ code, name, books: {}, wins: 0, joined: Date.now() }); }
  function freshCode() {
    let code;
    do { code = TB.CODE_WORDS[rnd(TB.CODE_WORDS.length)] + '-' + (100 + rnd(900)); } while (profiles[code]);
    return code;
  }
  function newProfile(name) {
    me = blank(freshCode(), name);
    save();
    report('join');
  }
  const doneCount = () => Object.keys(me.done).length;
  const starCount = () => Object.keys(me.stars).reduce((a, k) => a + (me.stars[k] || 0), 0);

  /* ---------- שמירה בענן (רק אם הוגדרו CLOUD_URL ו-CLOUD_KEY) ----------
     בכל שינוי האתר שולח לשרת את כל מה ששמור במכשיר על התלמידה. השרת מאחד עם מה ששמור אצלו
     (פרק שסומן נשאר מסומן, והכוכבים הם הגבוהים מבין השניים) ומחזיר את התמונה המלאה.
     כך אותה תלמידה יכולה ללמוד בכמה מכשירים, וגם בלי רשת שום דבר לא הולך לאיבוד. */
  const CLOUD = !!(CFG.CLOUD_URL && CFG.CLOUD_KEY);
  const SYNC = CLOUD || !!CFG.SHEET_ENDPOINT;
  async function rpc(fn, body) {
    const r = await fetch(String(CFG.CLOUD_URL).replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { apikey: CFG.CLOUD_KEY, Authorization: 'Bearer ' + CFG.CLOUD_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error('cloud ' + r.status);
    return r.json();
  }
  function stateOf(p) {
    const st = {};
    Object.keys(p.books || {}).forEach(k => {
      const b = p.books[k], o = {};
      Object.keys(b.done || {}).forEach(n => { o[n] = { d: true }; });
      Object.keys(b.stars || {}).forEach(n => { (o[n] = o[n] || { d: false }).s = b.stars[n]; });
      if (Object.keys(o).length) st[k] = o;
    });
    return st;
  }
  function mergeState(p, books) {
    let changed = false;
    Object.keys(books || {}).forEach(k => {
      if (!p.books[k]) p.books[k] = { done: {}, stars: {}, pos: {} };
      const b = p.books[k];
      Object.keys(books[k] || {}).forEach(n => {
        const c = books[k][n] || {};
        if (c.d && !b.done[n]) { b.done[n] = Date.now(); changed = true; }
        if (typeof c.s === 'number' && c.s > (b.stars[n] || 0)) { b.stars[n] = c.s; changed = true; }
      });
    });
    return changed;
  }
  function markDirty(code, setName) {
    const d = LS.get('tb_dirty', {}) || {};
    d[code] = (setName || d[code] === 'n') ? 'n' : 1;
    LS.set('tb_dirty', d);
  }
  function refreshAfterSync() {
    const a = location.hash.replace(/^#\/?/, '').split('/')[0];
    if (a === '' || a === 'me' || a === 'timeline') route();
  }
  async function syncOne(p, setName, tries) {
    const d = LS.get('tb_dirty', {}) || {};
    delete d[p.code]; LS.set('tb_dirty', d);
    let j;
    try { j = await rpc('tb_sync', { p_code: p.code, p_uid: p.uid, p_name: p.name, p_set_name: !!setName, p_state: stateOf(p) }); }
    catch (e) { markDirty(p.code, setName); throw e; }
    if (j && j.conflict) {
      /* הקוד כבר שייך לתלמידה אחרת – מחליפים לקוד חדש ושומרים שוב */
      if ((tries || 0) >= 5 || profiles[p.code] !== p) return;
      delete profiles[p.code];
      p.code = freshCode(); profiles[p.code] = p;
      LS.set('tb_profiles', profiles);
      if (me === p) { LS.set('tb_current', p.code); refreshAfterSync(); }
      return syncOne(p, true, (tries || 0) + 1);
    }
    if (!j || !j.ok) return;
    let changed = mergeState(p, j.books);
    if (j.name && j.name !== p.name && !setName) { p.name = j.name; changed = true; }
    if (changed && profiles[p.code] === p) { LS.set('tb_profiles', profiles); if (p === me) refreshAfterSync(); }
  }
  let syncing = false, syncAgain = false;
  async function cloudSync(pull) {
    if (!CLOUD) return;
    if (pull && me) markDirty(me.code);   // גם בלי שינוי: מושכים מה שנשמר ממכשיר אחר
    if (syncing) { syncAgain = true; return; }
    syncing = true;
    try {
      do {
        syncAgain = false;
        const d = LS.get('tb_dirty', {}) || {};
        for (const code of Object.keys(d)) {
          const p = profiles[code];
          if (p) await syncOne(p, d[code] === 'n');
          else { const x = LS.get('tb_dirty', {}) || {}; delete x[code]; LS.set('tb_dirty', x); }
        }
      } while (syncAgain);
    } catch (e) { /* אין רשת או שהשרת לא זמין – ננסה שוב בפעם הבאה */ }
    syncing = false;
  }
  /* קוד אישי כפי שהוקלד: בלי רווחים, עם מקף רגיל, וגם "כוכב317" מתקבל */
  function normCode(v) {
    v = String(v || '').trim().replace(/\s+/g, '').replace(/[\u05BE\u2010-\u2015\u2212_]/g, '-');
    const m = v.match(/^([\u05D0-\u05EA]+)(\d{3})$/);
    return m ? m[1] + '-' + m[2] : v;
  }

  /* ---------- דיווח לגיליון של המורה (רק אם הוגדר) ---------- */
  function report(event, chapter, stars) {
    if (CLOUD && me) { markDirty(me.code, event === 'join' || event === 'rename'); cloudSync(); return; }
    if (!CFG.SHEET_ENDPOINT || !me) return;
    const q = LS.get('tb_queue', []);
    q.push({ code: me.code, name: me.name, book: BK, event, chapter: chapter || '', stars: stars == null ? '' : stars, t: Date.now() });
    LS.set('tb_queue', q.slice(-200));
    flush();
  }
  let flushing = false;
  async function flush() {
    if (flushing || !CFG.SHEET_ENDPOINT) return;
    flushing = true;
    try {
      let q = LS.get('tb_queue', []);
      while (q.length) {
        await fetch(CFG.SHEET_ENDPOINT, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(q[0]) });
        q = LS.get('tb_queue', []); q.shift(); LS.set('tb_queue', q);
      }
    } catch (e) { /* אין רשת – ננסה שוב בפעם הבאה */ }
    flushing = false;
  }
  async function restore(code) {
    if (CLOUD) {
      const j = await rpc('tb_load', { p_code: code });
      if (!j || !j.ok || !j.name) return false;
      const p = profiles[code] || blank(code, j.name);
      p.name = j.name;
      if (j.uid) p.uid = j.uid;
      mergeState(p, j.books);
      me = p; save();
      return true;
    }
    const r = await fetch(CFG.SHEET_ENDPOINT + '?book=' + BK + '&code=' + encodeURIComponent(code));
    const j = await r.json();
    if (!j || !j.ok || !j.name) return false;
    const p = profiles[code] || blank(code, j.name);
    p.name = j.name;
    Object.keys(j.done || {}).forEach(k => {
      if (!p.done[k]) p.done[k] = Date.now();
      if (typeof j.done[k] === 'number') p.stars[k] = Math.max(p.stars[k] || 0, j.done[k]);
    });
    me = p; save();
    return true;
  }

  /* ---------- תאריך עברי (חישוב הלוח העברי, בלי תלות בדפדפן) ---------- */
  function gem(n) {
    const H = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'], T = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'], O = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
    n = n % 1000;
    const r = n % 100;
    const s = H[Math.floor(n / 100)] + (r === 15 ? 'טו' : r === 16 ? 'טז' : T[Math.floor(r / 10)] + O[r % 10]);
    return s.length === 1 ? s + "'" : s.slice(0, -1) + '"' + s.slice(-1);
  }
  function hebNewYear(y) {   // מספר היום (מאז 1.1.1970) של א' בתשרי בשנה העברית y
    const el = yy => {
      const m = Math.floor((235 * yy - 234) / 19), parts = 12084 + 13753 * m;
      const d = m * 29 + Math.floor(parts / 25920);
      return (3 * (d + 1)) % 7 < 3 ? d + 1 : d;
    };
    const a = el(y - 1), b = el(y), c = el(y + 1);
    return b + (c - b === 356 ? 2 : b - a === 382 ? 1 : 0) - 1373427 - 719163;
  }
  function hebDate(dt, withYear) {
    const day0 = Math.floor(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()) / 864e5);
    let y = dt.getFullYear() + 3761;
    while (hebNewYear(y) > day0) y--;
    const len = hebNewYear(y + 1) - hebNewYear(y), leap = len > 380;
    const months = [['תשרי', 30], ['חשוון', len % 10 === 5 ? 30 : 29], ['כסלו', len % 10 === 3 ? 29 : 30], ['טבת', 29], ['שבט', 30]]
      .concat(leap ? [["אדר א'", 30], ["אדר ב'", 29]] : [['אדר', 29]])
      .concat([['ניסן', 30], ['אייר', 29], ['סיוון', 30], ['תמוז', 29], ['אב', 30], ['אלול', 29]]);
    let d = day0 - hebNewYear(y), i = 0;
    while (d >= months[i][1]) { d -= months[i][1]; i++; }
    return gem(d + 1) + ' ב' + months[i][0] + (withYear ? ' ' + gem(y) : '');
  }

  /* ---------- לוח הזמנים: ארבעה פרקים בשבוע ---------- */
  const WEEK_MS = 6048e5;
  const parseDate = s => new Date(s + 'T00:00:00');
  function sched() {
    const start = CFG.START_DATE ? parseDate(CFG.START_DATE) : null;
    if (!start || isNaN(start)) return { preview: true, week: 1, open: N, from: 1, to: Math.min(N, PER) };
    const skip = new Set((CFG.SKIP_WEEKS || []).map(s => Math.floor((parseDate(s) - start) / WEEK_MS)));
    const nowW = Math.floor((Date.now() - start) / WEEK_MS);
    let week = 0;
    for (let w = 0; w <= nowW; w++) if (!skip.has(w)) week++;
    week = Math.max(1, week);
    const to = Math.min(N, week * PER);
    const from = Math.min(to, (week - 1) * PER + 1);
    return { preview: false, week, open: to, from, to, start, skip, over: (week - 1) * PER >= N };
  }
  const openUpTo = () => (CFG.LOCK_FUTURE === false ? N : sched().open);
  const isOpen = n => n <= openUpTo();
  const weekOf = n => Math.ceil(n / PER);
  function nextChapter() {
    const o = openUpTo();
    for (let n = 1; n <= o; n++) if (!me.done[n]) return n;
    return 0;
  }

  /* ---------- הודעות וחגיגות ---------- */
  let toastT;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800);
  }
  function party(emoji) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = document.createElement('div');
    box.className = 'party'; box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 18; i++) {
      const s = document.createElement('span');
      s.textContent = i % 3 === 0 ? emoji : (i % 3 === 1 ? '⭐' : '✨');
      s.style.left = (4 + Math.random() * 92) + '%';
      s.style.animationDelay = (Math.random() * 0.5) + 's';
      s.style.fontSize = (20 + rnd(18)) + 'px';
      box.appendChild(s);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 2800);
  }

  /* ---------- מסגרת האתר ---------- */
  function chrome(tab, docTitle) {
    $$('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
    const who = $('#who');
    if (me) { who.hidden = false; who.innerHTML = '<span>⭐ ' + starCount() + '</span><b>' + esc(me.name) + '</b>'; }
    else who.hidden = true;
    document.body.classList.toggle('guest', !me);
    document.title = (docTitle ? docTitle + ' · ' : '') + 'תנ"ך בנועם';
  }

  /* ---------- נגן ההקראה ----------
     השרת של 929 לא מאפשר לדפדפן לדלג בתוך קובץ שמתנגן ישירות ממנו.
     לכן, בלחיצה על "נגן" מתחילים לנגן מיד מהשרת, ובמקביל מורידים את הקובץ השלם.
     כשההורדה מסתיימת עוברים לנגן מהעותק שירד, ואז אפשר לדלג קדימה ואחורה בחופשיות. */
  const audio = new Audio();
  audio.preload = 'none';
  const RATES = [1, 1.25, 1.5, 0.75];
  let rateI = 0, aCh = 0, aKind = '', aWant = false, aSaved = 0, seeking = false, aFailed = false;
  let aBlob = null,     // כתובת העותק שירד (אם ירד)
      aCtrl = null,     // ההורדה שרצה כרגע
      aPct = 0,         // אחוז ההורדה; -1 = ההורדה נכשלה
      aFull = false,    // מנגנים מהעותק שירד
      aDead = false,    // הניגון הישיר נכשל, מחכים לעותק שיורד
      aPending = null,  // נקודה שביקשו לדלג אליה, ומחכה לסוף ההורדה
      aGoto = 0,        // נקודה לקפוץ אליה ברגע שהעותק ייטען בנגן
      aResume = 0;      // איפה הפסיקה בפעם הקודמת

  const setRate = () => { audio.defaultPlaybackRate = audio.playbackRate = RATES[rateI]; };
  const setPending = v => { aPending = v; audio.muted = v != null; };
  const aPos = () => (aPending != null ? aPending : (audio.currentTime || (aNative() && !(audio.duration > 0) ? aResume : 0) || 0));
  const aNative = () => aKind === 'mamre' || !TB.BLOB_SEEK;   // השרת תומך בדילוג רגיל
  const aOn = () => !aFailed && (!audio.paused || (aDead && aWant));

  function aLoad(n) {
    if (aCtrl) aCtrl.abort();
    aCtrl = null;
    if (aBlob) { URL.revokeObjectURL(aBlob); aBlob = null; }
    aCh = n; aKind = '929'; aWant = false; aFailed = false; aFull = false; aDead = false; aGoto = 0; aPct = 0; aSaved = 0;
    setPending(null);
    aResume = me && me.pos[n] > 5 ? me.pos[n] : 0;
    audio.preload = 'none';
    audio.src = TB.url929(n);
    setRate();
  }
  function aStop() { aWant = false; if (!audio.paused) audio.pause(); }

  /* 929 לא זמין – עוברים להקראה של מכון ממרא */
  function toMamre() {
    if (aCtrl) aCtrl.abort();
    aCtrl = null; aFull = false; aDead = false; aGoto = 0;
    setPending(null);
    aKind = 'mamre';
    audio.preload = 'none';
    audio.src = TB.urlMamre(aCh);
    setRate();
    if (aWant) audio.play().catch(() => {});
  }

  /* מורידים את הקובץ השלם ברקע */
  function aNeed() {
    if (TB.BLOB_SEEK && aKind === '929' && !aFull && !aCtrl && aPct !== -1 && window.fetch && window.AbortController) aFetch(aCh);
  }
  async function aFetch(n) {
    const ctrl = aCtrl = new AbortController();
    try {
      const r = await fetch(TB.url929(n), { signal: ctrl.signal });
      if (!r.ok) throw new Error('status ' + r.status);
      const total = +r.headers.get('Content-Length') || 0;
      let blob;
      if (r.body && r.body.getReader) {
        const reader = r.body.getReader(), parts = [];
        let got = 0;
        for (;;) {
          const x = await reader.read();
          if (x.done) break;
          parts.push(x.value); got += x.value.length;
          if (total && aCtrl === ctrl) {
            const pct = Math.min(99, Math.floor(got / total * 100));
            if (pct !== aPct) { aPct = pct; aUI(); }
          }
        }
        blob = new Blob(parts, { type: 'audio/mpeg' });
      } else {
        blob = await r.blob();
        blob = blob.slice(0, blob.size, 'audio/mpeg');
      }
      if (aCtrl !== ctrl || aCh !== n) return;
      if (!blob.size) throw new Error('empty');
      aCtrl = null; aPct = 100;
      aBlob = URL.createObjectURL(blob);
      aSwap();
    } catch (e) {
      if (aCtrl !== ctrl) return;
      /* ההורדה נכשלה – ממשיכים לנגן ישירות מהשרת, בלי דילוגים */
      aCtrl = null; aPct = -1;
      if (aDead) toMamre();
      else if (aPending != null) { setPending(null); toast('לא הצלחנו לדלג כרגע, נסי שוב בעוד רגע'); }
    }
    aUI();
  }
  /* עוברים לנגן מהעותק שירד, באותה נקודה */
  function aSwap() {
    if (aKind !== '929' || aFull || !aBlob) return;
    const cur = aDead ? 0 : (audio.currentTime || 0);
    aGoto = aPending != null ? aPending : (cur < 1 && aResume ? aResume : cur);
    aResume = 0; aDead = false;
    setPending(null);
    aFull = true;
    audio.preload = 'auto';
    audio.src = aBlob;
    setRate();
    if (aWant) audio.play().catch(() => {});
    else audio.load();
  }

  function canSeek(t) {
    const s = audio.seekable;
    for (let i = 0; i < s.length; i++) if (t >= s.start(i) && t <= s.end(i)) return true;
    return false;
  }
  function aSeek(t) {
    const d = audio.duration, ok = isFinite(d) && d > 0;
    t = Math.max(0, ok ? Math.min(d - 1, t) : t);
    if (Math.abs(t - aPos()) < 0.5) return;
    if (aFull) {
      if (ok) audio.currentTime = t; else aGoto = t;
    } else if (aNative()) {
      if (ok) audio.currentTime = t; else aResume = t;   // עוד לא נטען – נקפוץ לשם כשייטען
    } else if (ok && !aDead && canSeek(t)) {
      setPending(null); audio.currentTime = t;
    } else {
      if (aPct === -1) aPct = 0;
      aNeed();
      if (aCtrl) setPending(t);   // נקפוץ לשם כשההורדה תסתיים
    }
    aUI();
  }

  function aUI() {
    const p = $('#plPlay'); if (!p) return;
    const on = aOn();
    p.textContent = on ? '❚❚' : '▶';
    p.setAttribute('aria-label', on ? 'השהיית ההקראה' : 'הפעלת ההקראה');
    p.classList.toggle('playing', on);
    const d = audio.duration, ok = isFinite(d) && d > 0;
    $('#plDur').textContent = ok ? fmt(d) : '--:--';
    if (!seeking) {
      $('#plCur').textContent = fmt(aPos());
      if (ok) $('#plSeek').value = Math.round(Math.min(1, aPos() / d) * 1000);
    }
    $('#plSrc').textContent = aKind === 'mamre' ? 'ההקראה מתוך אתר מכון ממרא' : 'ההקראה מתוך אתר 929 – תנ"ך ביחד' + (TB.TXT.reader ? ' · ' + TB.TXT.reader : '');
    $('#plRate').textContent = 'מהירות ×' + RATES[rateI];
    $('#plMsg').hidden = !aFailed;
    const wait = aPending != null || (aDead && aWant), w = $('#plWait');
    w.hidden = !wait;
    if (wait) w.textContent = 'עוד רגע, ההקראה נטענת…' + (aPct > 0 ? ' ' + aPct + '%' : '');
  }
  ['play', 'pause', 'durationchange', 'seeked'].forEach(ev => audio.addEventListener(ev, aUI));
  audio.addEventListener('loadedmetadata', () => {
    const d = audio.duration;
    if (aFull) {
      if (aGoto > 0 && aGoto < d - 1) audio.currentTime = aGoto;
      aGoto = 0;
    } else if (aNative()) {
      if (aResume > 5 && aResume < d - 15) audio.currentTime = aResume;
      aResume = 0;
    }
    aUI();
  });
  audio.addEventListener('timeupdate', () => {
    aUI();
    if (me && aCh && aPending == null && Math.abs(audio.currentTime - aSaved) > 5) {
      aSaved = audio.currentTime; me.pos[aCh] = Math.floor(aSaved); save();
    }
  });
  audio.addEventListener('ended', () => {
    aWant = false;
    if (me && aCh) { me.pos[aCh] = 0; save(); }
    toast('סיימת להאזין לפרק! 🎧');
    const b = $('#doneBtn'); if (b) b.classList.add('pulse');
    aUI();
  });
  audio.addEventListener('error', () => {
    if (!aCh) return;
    if (aKind === '929' && !aFull && aCtrl) aDead = true;   // הניגון הישיר נכשל – מחכים לעותק שיורד
    else if (aKind === '929') toMamre();
    else { aFailed = true; aWant = false; audio.pause(); }
    aUI();
  });

  function bindPlayer() {
    $('#plPlay').onclick = () => {
      if (!aOn()) {
        if ((audio.error && !aDead) || aFailed) aLoad(aCh);
        if (aPct === -1) aPct = 0;
        aNeed();
        /* ממשיכות מאיפה שהפסיקה: מחכים בשקט לסוף ההורדה וקופצים לשם */
        if (aKind === '929' && !aFull && aCtrl && aResume && aPending == null && (audio.currentTime || 0) < 1) { setPending(aResume); aResume = 0; }
        aWant = true; aFailed = false;
        if (!aDead) audio.play().catch(() => {});
      } else { aWant = false; audio.pause(); }
      aUI();
    };
    const seek = $('#plSeek');
    seek.oninput = () => { seeking = true; const d = audio.duration; if (isFinite(d) && d > 0) $('#plCur').textContent = fmt(seek.value / 1000 * d); };
    seek.onchange = () => { seeking = false; const d = audio.duration; if (isFinite(d) && d > 0) aSeek(seek.value / 1000 * d); else aUI(); };
    $('#plBack').onclick = () => aSeek(aPos() - 15);
    $('#plFwd').onclick = () => aSeek(aPos() + 15);
    $('#plRate').onclick = () => { rateI = (rateI + 1) % RATES.length; setRate(); aUI(); };
    aUI();
  }

  /* ---------- שאלות ---------- */
  function runQuiz(box, items, onFinish) {
    let i = 0, stars = 0;
    function show() {
      const it = items[i];
      let first = true;
      const opts = shuffle(it.opts.map((t, k) => ({ t, ok: k === 0 })));
      box.innerHTML =
        '<div class="q-step">שאלה ' + (i + 1) + ' מתוך ' + items.length + '</div>' +
        (it.tag ? '<div class="q-tag">' + esc(it.tag) + '</div>' : '') +
        '<h3 class="q-text">' + esc(it.q) + '</h3>' +
        '<div class="q-opts">' + opts.map((o, k) => '<button type="button" class="q-opt" data-k="' + k + '">' + esc(o.t) + '</button>').join('') + '</div>' +
        '<div class="q-fb" aria-live="polite"></div>';
      const fb = $('.q-fb', box);
      $$('.q-opt', box).forEach(b => {
        b.onclick = () => {
          const o = opts[+b.dataset.k];
          if (o.ok) {
            b.classList.add('ok');
            $$('.q-opt', box).forEach(x => { x.disabled = true; });
            if (first) stars++;
            fb.innerHTML = '<span class="good">' + (first ? 'נכון מאוד! ⭐' : 'יפה, מצאת! 👍') + '</span>' +
              '<button type="button" class="btn primary" id="qNext">' + (i < items.length - 1 ? 'לשאלה הבאה' : 'סיום') + '</button>';
            const nx = $('#qNext', box);
            nx.onclick = () => { i++; if (i < items.length) show(); else onFinish(stars, items.length); };
            nx.focus();
          } else {
            first = false;
            b.classList.add('no'); b.disabled = true;
            fb.innerHTML = '<span class="try">כמעט… נסי שוב 🙂</span>';
          }
        };
      });
    }
    show();
  }
  const starRow = (s, total) => '<span class="stars" aria-label="' + s + ' כוכבים מתוך ' + total + '">' + '⭐'.repeat(s) + '<i>' + '☆'.repeat(total - s) + '</i></span>';
  const qItems = n => (TB.Q[n] || []).map(a => ({ q: a[0], opts: a.slice(1) }));

  /* ---------- אריח פרק ---------- */
  function tile(n) {
    const open = isOpen(n), done = !!me.done[n];
    const inner =
      '<span class="t-emo" aria-hidden="true">' + (open ? emo(n) : '🔒') + '</span>' +
      '<span class="t-num">' + chShort(n) + '</span>' +
      '<span class="t-title">' + esc(title(n)) + '</span>';
    if (!open) return '<div class="tile locked">' + inner + '<span class="t-when">ייפתח בשבוע ' + weekOf(n) + '</span></div>';
    return '<a class="tile' + (done ? ' done' : '') + '" href="#/p/' + n + '">' + inner + (done ? '<span class="t-badge" aria-label="הושלם">✓</span>' : '') + '</a>';
  }

  /* ================= עמודים ================= */

  /* ----- כניסה ראשונה ----- */
  function viewWelcome(mode) {
    chrome('');
    const list = Object.keys(profiles).map(k => profiles[k]);
    let h = '<section class="welcome card"><div class="hero-emoji" aria-hidden="true">📖</div><h1>תנ"ך בנועם</h1>' +
      '<p class="lead">' + esc(TB.TXT.lead) + '</p>';
    if (list.length && mode !== 'new') {
      h += '<h2>מי לומדת עכשיו?</h2><div class="who-list">' +
        list.map(p => '<button type="button" class="btn soft big" data-pick="' + esc(p.code) + '">' + esc(p.name) + '</button>').join('') +
        '</div><button type="button" class="btn link" id="newGirl">בת חדשה? לחצי כאן</button>';
    } else {
      h += '<form id="nameForm" autocomplete="off"><label for="nm">איך קוראים לך?</label>' +
        '<input id="nm" maxlength="20" placeholder="השם שלך" required>' +
        '<button class="btn primary big">יוצאות לדרך 🚀</button></form>' +
        '<p class="tiny">' + (SYNC ? 'בלי סיסמה. ההתקדמות שלך נשמרת, ותקבלי קוד אישי שאיתו אפשר להמשיך מכל מכשיר.' : 'בלי הרשמה ובלי סיסמה – ההתקדמות נשמרת במכשיר הזה.') + '</p>';
      if (SYNC) {
        h += '<details class="restore"><summary>יש לי כבר קוד אישי</summary>' +
          '<form id="codeForm"><input id="cd" placeholder="למשל: כוכב-317" required><button class="btn">להמשיך מאיפה שהפסקתי</button></form>' +
          '<p class="tiny" id="cdMsg"></p></details>';
      }
      if (list.length) h += '<button type="button" class="btn link" id="backPick">חזרה לרשימה</button>';
    }
    h += '</section>';
    app.innerHTML = h;

    $$('[data-pick]').forEach(b => { b.onclick = () => { me = profiles[b.dataset.pick]; save(); go('#/'); }; });
    const ng = $('#newGirl'); if (ng) ng.onclick = () => viewWelcome('new');
    const bp = $('#backPick'); if (bp) bp.onclick = () => viewWelcome();
    const nf = $('#nameForm');
    if (nf) nf.onsubmit = e => {
      e.preventDefault();
      const name = $('#nm').value.trim().slice(0, 20);
      if (!name) return;
      newProfile(name);
      go('#/');
      toast('ברוכה הבאה, ' + name + '! 🌟');
    };
    const cf = $('#codeForm');
    if (cf) cf.onsubmit = async e => {
      e.preventDefault();
      const msg = $('#cdMsg'); msg.textContent = 'מחפשים…';
      try {
        const ok = await restore(normCode($('#cd').value));
        if (ok) { go('#/'); toast('מצאנו אותך, ' + me.name + '! ממשיכות 🎉'); }
        else msg.textContent = 'לא מצאנו את הקוד הזה. בדקי שכתבת נכון, או בקשי מהמורה.';
      } catch (err) { msg.textContent = 'לא הצלחנו להתחבר כרגע. נסי שוב בעוד רגע.'; }
    };
  }

  /* ----- עמוד הבית: המסע ----- */
  function viewHome() {
    chrome('home');
    const sc = sched(), dc = doneCount(), nx = nextChapter();
    const pct = Math.round(dc / N * 100);
    let h = '<section class="hello"><div class="hello-txt"><h1>שלום, ' + esc(me.name) + '! 👋</h1>' +
      '<p>' + (dc === 0 ? esc(TB.TXT.start) : dc >= N ? 'סיימת את כל ' + TB.BOOK_LONG + ' – אלופה!' : (dc === 1 ? 'כבר פרק אחד באוסף שלך. ממשיכות!' : 'כבר ' + dc + ' פרקים באוסף שלך. ממשיכות!')) + '</p></div>' +
      '<div class="ring" style="--p:' + pct + '" role="img" aria-label="' + dc + ' פרקים מתוך ' + N + '"><b>' + dc + '</b><span>מתוך ' + N + '</span></div></section>';

    if (SYNC && !me.seenCode) h += '<section class="card code-tip"><p>🔑 הקוד האישי שלך: <b>' + esc(me.code) + '</b></p>' +
      '<p class="muted">כדאי לרשום אותו. איתו אפשר להמשיך מכל טלפון או מחשב.</p>' +
      '<button type="button" class="btn soft" id="okCode">רשמתי 👍</button></section>';
    if (nx) h += '<a class="btn primary big cont" href="#/p/' + nx + '"><span aria-hidden="true">▶</span> ' + (dc ? 'ממשיכות' : 'מתחילות') + ': ' + chShort(nx) + ' – ' + esc(title(nx)) + '</a>';
    else h += '<a class="btn gold big cont" href="#/games">🎉 סיימת את כל הפרקים הפתוחים! בואי לשחק באלופות התנ"ך</a>';

    /* הפרקים של השבוע (או, במצב תצוגה, ארבעת הפרקים הבאים של התלמידה) */
    let wFrom = sc.from, wTo = sc.to, wHead = 'הפרקים של השבוע <small>שבוע ' + sc.week + '</small>', wShow = !sc.over;
    if (sc.preview) {
      wShow = !!nx;
      wFrom = (Math.ceil((nx || 1) / PER) - 1) * PER + 1; wTo = Math.min(N, wFrom + PER - 1);
      wHead = dc === 0 ? 'מתחילות כאן' : 'הפרקים הבאים שלך';
    }
    if (wShow) h += '<section class="block"><h2>' + wHead + '</h2><div class="grid week">' + range(wFrom, wTo).map(tile).join('') + '</div></section>';

    h += '<section class="block"><h2>מפת המסע – ' + TB.BOOK_LONG + '</h2>';
    TB.ERAS.forEach(er => {
      const d = range(er.from, er.to).filter(n => me.done[n]).length;
      h += '<div class="era" style="--era:' + er.color + '"><h3><span aria-hidden="true">' + er.icon + '</span> ' + er.long +
        ' <small>' + TB.rangeName(er.from, er.to) + ' · ' + d + '/' + (er.to - er.from + 1) + '</small></h3>' +
        '<div class="grid">' + range(er.from, er.to).map(tile).join('') + '</div></div>';
    });
    h += '</section>';
    app.innerHTML = h;
    const okc = $('#okCode');
    if (okc) okc.onclick = () => { me.seenCode = 1; save(); viewHome(); };
  }

  /* ----- עמוד פרק ----- */
  const textCache = {};
  async function loadText(n) {
    if (textCache[n]) return textCache[n];
    const r = await fetch(TB.DIR + n + '.json');
    if (!r.ok) throw new Error('text ' + r.status);
    return (textCache[n] = await r.json());
  }
  /* הסברים בעברית פשוטה וכותרות ביניים (אם יש לספר) – חסרונם לא מפריע לקריאה */
  const xCache = {};
  async function loadX(n) {
    if (!TB.HAS_X) return null;
    if (xCache[n]) return xCache[n];
    try {
      const r = await fetch(TB.DIR + 'x/' + n + '.json');
      if (!r.ok) return null;
      const j = await r.json();
      return (xCache[n] = j && Array.isArray(j.e) ? j : null);
    } catch (e) { return null; }
  }

  function viewChapter(n) {
    chrome('home', chName(n) + ' – ' + title(n));
    if (!isOpen(n)) {
      app.innerHTML = '<section class="card center"><div class="hero-emoji">🔒</div><h1>' + chName(n) + ' עוד לא נפתח</h1>' +
        '<p class="lead">הפרק הזה ייפתח בשבוע ' + weekOf(n) + ' של החוג. בינתיים – יש עוד פרקים שמחכים לך!</p>' +
        '<a class="btn primary" href="#/">חזרה למסע</a></section>';
      return;
    }
    const ei = TB.eraOf(n), era = TB.ERAS[ei];

    /* רצועת ההקשר – איפה אנחנו ברצף הפרקים */
    let strip = '';
    for (let i = 1; i <= N; i++) {
      const cls = 'chip' + (i === n ? ' cur' : '') + (me.done[i] ? ' done' : '') + (isOpen(i) ? '' : ' locked');
      const inner = '<b>' + TB.chNum(i) + '</b><span>' + esc(title(i)) + '</span>';
      if (TB.PARTS.length > 1) TB.PARTS.forEach(p => { if (p.from === i) strip += '<span class="chip part">' + p.name + '</span>'; });
      strip += isOpen(i) && i !== n ? '<a class="' + cls + '" href="#/p/' + i + '">' + inner + '</a>'
        : '<span class="' + cls + '"' + (i === n ? ' aria-current="page"' : '') + '>' + inner + '</span>';
    }
    /* פס התקופות – איפה אנחנו בציר הזמן */
    const bar = TB.ERAS.map((er, i) => '<span class="seg' + (i === ei ? ' on' : '') + '" style="--era:' + er.color + '">' + er.name + '</span>').join('');
    const mark = ((ei + (n - era.from + 0.5) / (era.to - era.from + 1)) / TB.ERAS.length * 100).toFixed(1);

    const st = me.stars[n];
    app.innerHTML =
      '<nav class="ctx" aria-label="מיקום הפרק">' +
        '<div class="erabar"><div class="segs">' + bar + '</div><i class="mark" style="right:' + mark + '%"><em>אנחנו כאן</em></i></div>' +
        '<div class="strip" id="strip">' + strip + '</div>' +
      '</nav>' +
      '<section class="ch-hero" style="--era:' + era.color + '">' +
        '<div class="ch-emo" aria-hidden="true">' + emo(n) + '</div>' +
        '<div><p class="ch-sub">' + chName(n) + ' · ' + era.long + '</p><h1>' + esc(title(n)) + '</h1></div>' +
      '</section>' +
      '<section class="card player" aria-label="נגן ההקראה">' +
        '<div class="pl-head"><b>🎧 מאזינות לפרק</b></div>' +
        '<div class="pl-row">' +
          '<button type="button" class="pl-play" id="plPlay">▶</button>' +
          '<div class="pl-mid"><input type="range" id="plSeek" min="0" max="1000" value="0" aria-label="מיקום בהקראה">' +
          '<div class="pl-time"><span id="plCur">0:00</span><span id="plDur">--:--</span></div></div>' +
        '</div>' +
        '<div class="pl-ctl"><button type="button" id="plBack" aria-label="15 שניות אחורה">↺ 15</button>' +
          '<button type="button" id="plRate" dir="rtl">מהירות ×1</button>' +
          '<button type="button" id="plFwd" aria-label="15 שניות קדימה">15 ↻</button></div>' +
        '<p class="pl-wait" id="plWait" hidden></p>' +
        '<p class="pl-credit" id="plSrc"></p>' +
        '<p class="pl-msg" id="plMsg" hidden>לא הצלחנו לטעון את ההקראה כרגע. בדקי את החיבור לאינטרנט ונסי שוב – ובינתיים אפשר לקרוא את הפרק כאן למטה.</p>' +
      '</section>' +
      '<section class="card text">' +
        '<div class="text-head"><h2>📜 קוראות את הפרק</h2><div class="fsz"><button type="button" id="fMinus" aria-label="הקטנת הכתב">א−</button><button type="button" id="fPlus" aria-label="הגדלת הכתב">א+</button></div></div>' +
        '<label class="xtog" id="xTog" hidden><input type="checkbox" id="xChk"><span class="sw" aria-hidden="true"></span><span>💡 הסבר בעברית פשוטה מתחת לכל פסוק</span></label>' +
        '<div class="psukim" id="psukim"><p class="muted">הפרק נטען…</p></div>' +
      '</section>' +
      '<section class="card quiz"><h2>✨ שלוש שאלות על הפרק</h2>' +
        '<p class="muted">רק בשביל הכיף – אפשר לנסות כמה פעמים שרוצים.</p><div id="quiz"></div></section>' +
      '<section class="finish" id="finish"></section>' +
      '<nav class="pn" aria-label="מעבר בין פרקים">' +
        (n > 1 ? '<a class="btn soft" href="#/p/' + (n - 1) + '">→ ' + chShort(n - 1) + '</a>' : '<span></span>') +
        (n < N && isOpen(n + 1) ? '<a class="btn soft" href="#/p/' + (n + 1) + '">' + chShort(n + 1) + ' ←</a>' : '<span></span>') +
      '</nav>';

    /* מרכזים את הפרק הנוכחי ברצועה */
    const strEl = $('#strip'), cur = $('.chip.cur', strEl);
    if (cur) strEl.scrollLeft = cur.offsetLeft - (strEl.clientWidth - cur.offsetWidth) / 2;

    /* נגן */
    if (aCh !== n) { aStop(); aLoad(n); }
    bindPlayer();

    /* טקסט */
    const ps = $('#psukim');
    let fs = LS.get('tb_font', 22);
    const setFs = v => { fs = Math.max(17, Math.min(34, v)); ps.style.fontSize = fs + 'px'; LS.set('tb_font', fs); };
    setFs(fs);
    $('#fPlus').onclick = () => setFs(fs + 2);
    $('#fMinus').onclick = () => setFs(fs - 2);
    Promise.all([loadText(n), loadX(n)]).then(res => {
      if (!$('#psukim') || $('#psukim') !== ps) return;
      const vs = res[0], x = res[1], ex = x && x.e.length === vs.length ? x.e : null;
      const sec = {};
      if (x && Array.isArray(x.s)) x.s.forEach(a => { sec[a[0]] = a[1]; });
      let showX = LS.get('tb_expl', true) !== false;
      function draw() {
        let h = '';
        vs.forEach((v, i) => {
          if (sec[i + 1]) h += '<h3 class="sec">' + esc(sec[i + 1]) + '</h3>';
          h += '<p><span class="vn">' + TB.heb(i + 1).replace(/['"]/g, '') + '</span>' + esc(v) + '</p>';
          if (ex && showX && ex[i]) h += '<p class="xp">' + esc(ex[i]) + '</p>';
        });
        if (ex && showX && TB.TXT.xCredit) h += '<p class="x-credit">' + esc(TB.TXT.xCredit) + '</p>';
        ps.innerHTML = h;
        ps.classList.toggle('with-x', !!(ex && showX));
      }
      if (ex) {
        const tog = $('#xTog'), chk = $('#xChk');
        tog.hidden = false; chk.checked = showX;
        chk.onchange = () => { showX = chk.checked; LS.set('tb_expl', showX); draw(); };
      }
      draw();
    }).catch(() => { ps.innerHTML = '<p class="muted">לא הצלחנו לטעון את הפסוקים. נסי לרענן את העמוד.</p>'; });

    /* שאלות */
    const qb = $('#quiz');
    function quizIntro() {
      const s = me.stars[n];
      if (s == null) { runQuiz(qb, qItems(n), quizEnd); return; }
      qb.innerHTML = '<div class="q-done">' + starRow(s, 3) + '<p>' + (s === 3 ? 'שלושה כוכבים – מושלם!' : 'יש לך ' + s + ' כוכבים בפרק הזה.') + '</p>' +
        '<button type="button" class="btn soft" id="qAgain">' + (s === 3 ? 'לשחק שוב' : 'לנסות להוסיף כוכבים') + '</button></div>';
      $('#qAgain').onclick = () => runQuiz(qb, qItems(n), quizEnd);
    }
    function quizEnd(s) {
      const best = Math.max(me.stars[n] || 0, s);
      const improved = me.stars[n] == null || best > me.stars[n];
      me.stars[n] = best; save();
      if (improved) report('stars', n, best);
      if (s === 3) party('⭐');
      chrome('home', chName(n) + ' – ' + title(n));
      quizIntro();
    }
    quizIntro();

    /* סיום הפרק */
    const fin = $('#finish');
    function finishUI(fresh) {
      if (me.done[n]) {
        const nx = n < N && isOpen(n + 1) ? n + 1 : 0;
        fin.innerHTML = '<div class="sticker-card' + (fresh ? ' fresh' : '') + '"><div class="sticker" aria-hidden="true">' + emo(n) + '</div>' +
          '<div><b>' + (fresh ? 'כל הכבוד! מדבקה חדשה נוספה לאוסף שלך' : 'הפרק הזה כבר באוסף שלך ✓') + '</b>' +
          '<div class="st-name">המדבקה של ' + chName(n) + ': ' + esc(title(n)) + '</div>' +
          '<div class="row">' + (nx ? '<a class="btn primary" href="#/p/' + nx + '">לפרק הבא ←</a>' : '') +
          '<a class="btn soft" href="#/me">לאוסף שלי</a></div></div></div>';
      } else {
        fin.innerHTML = '<button type="button" class="btn primary big" id="doneBtn">סיימתי את הפרק ✓</button>' +
          '<p class="tiny">האזנת או קראת את הפרק? לחצי כאן וקבלי מדבקה לאוסף.</p>';
        $('#doneBtn').onclick = () => {
          me.done[n] = Date.now(); save();
          report('done', n, me.stars[n]);
          party(emo(n));
          finishUI(true);
        };
      }
    }
    finishUI(false);
  }

  /* ----- ציר הזמן ----- */
  function viewTimeline() {
    chrome('timeline', 'ציר הזמן');
    const cur = nextChapter() || Math.min(N, openUpTo());
    const curEra = TB.eraOf(cur);
    let h = '<h1 class="page-h">ציר הזמן</h1><section class="card"><h2>התמונה הגדולה של התנ"ך</h2><ol class="bigtl">';
    TB.BIG.forEach(b => {
      const here = b.era === curEra, past = !!b.past || (b.era != null && b.era < curEra), later = b.era == null && !b.past;
      h += '<li class="' + (here ? 'here' : past ? 'past' : later ? 'later' : '') + '"><span class="dot"></span><div><b>' + b.t + '</b><small>' + b.s + '</small></div>' +
        (here ? '<em>אנחנו כאן</em>' : later ? '<em class="soon">בהמשך המסע</em>' : '') + '</li>';
    });
    h += '</ol></section><section class="card"><h2>הסיפורים של ' + TB.BOOK_LONG + '</h2>';
    TB.ERAS.forEach(er => {
      h += '<div class="tl-era" style="--era:' + er.color + '"><h3><span aria-hidden="true">' + er.icon + '</span> ' + er.long + '</h3><ol class="tl">';
      range(er.from, er.to).forEach(n => {
        const open = isOpen(n);
        const cls = (me.done[n] ? 'done ' : '') + (n === cur ? 'here ' : '') + (open ? '' : 'locked');
        const inner = '<span class="tl-emo" aria-hidden="true">' + (open ? emo(n) : '🔒') + '</span><span><b>' + esc(title(n)) + '</b><small>' + chShort(n) + (me.done[n] ? ' · ✓' : '') + '</small></span>' + (n === cur ? '<em>אנחנו כאן</em>' : '');
        h += '<li class="' + cls + '">' + (open ? '<a href="#/p/' + n + '">' + inner + '</a>' : '<div>' + inner + '</div>') + '</li>';
      });
      h += '</ol></div>';
    });
    app.innerHTML = h + '</section>';
  }

  /* ----- אלופות התנ"ך: משחקים ----- */
  const pool = () => range(1, openUpTo());
  function win(emoji) { me.wins = (me.wins || 0) + 1; save(); party(emoji || '🏆'); }
  const gameShell = (name, body) => '<a class="back" href="#/games">→ לכל המשחקים</a><h1 class="page-h">' + name + '</h1><section class="card game" id="game">' + body + '</section>';
  const gameEnd = (msg, again) => '<div class="g-end"><p class="lead">' + msg + '</p><div class="row"><a class="btn primary" href="' + again + '" data-again>לשחק שוב</a><a class="btn soft" href="#/games">משחק אחר</a></div></div>';
  function bindAgain(fn) { const a = $('[data-again]'); if (a) a.onclick = e => { e.preventDefault(); fn(); }; }

  function viewGames() {
    chrome('games', 'אלופות התנ"ך');
    const p = pool().length;
    app.innerHTML = '<h1 class="page-h">אלופות התנ"ך 🏆</h1>' +
      '<p class="lead center">משחקים על הפרקים שכבר נפתחו (' + p + ' פרקים). אין ציונים – רק כיף!</p>' +
      '<div class="games">' +
      '<a class="gcard" href="#/games/quiz"><span>⚡</span><b>חידון בזק</b><small>חמש שאלות מהירות מכל הפרקים</small></a>' +
      '<a class="gcard" href="#/games/order"><span>🔢</span><b>מה קרה קודם?</b><small>סדרי את הסיפורים לפי הסדר</small></a>' +
      '<a class="gcard" href="#/games/who"><span>💬</span><b>מי אמר?</b><small>גלי מי אמר את המשפט</small></a>' +
      '<a class="gcard" href="#/games/memory"><span>🧠</span><b>זיכרון פרקים</b><small>התאימי מספר פרק לסיפור שלו</small></a>' +
      '</div>' +
      '<p class="center muted">ניצחונות עד עכשיו: <b>' + (me.wins || 0) + '</b> 🏆</p>';
  }

  function gameQuiz() {
    chrome('games', 'חידון בזק');
    const all = [];
    pool().forEach(n => (TB.Q[n] || []).forEach(a => all.push({ q: a[0], opts: a.slice(1), tag: chShort(n) + ' · ' + title(n) })));
    const items = shuffle(all).slice(0, 5);
    app.innerHTML = gameShell('חידון בזק ⚡', '<div id="quiz"></div>');
    runQuiz($('#quiz'), items, (s, t) => {
      if (s >= t - 1) win('⚡');
      $('#game').innerHTML = starRow(s, t) + gameEnd(s === t ? 'מושלם! ענית נכון על כל השאלות בניסיון הראשון.' : 'ענית נכון על ' + s + ' מתוך ' + t + ' בניסיון הראשון. יפה מאוד!', '#/games/quiz');
      bindAgain(gameQuiz);
    });
  }

  function gameWho() {
    chrome('games', 'מי אמר?');
    const open = openUpTo();
    const qs = shuffle(TB.QUOTES.filter(q => q.ch <= open)).slice(0, 5);
    if (qs.length < 2) {
      app.innerHTML = gameShell('מי אמר? 💬', '<p class="lead center">המשחק הזה ייפתח אחרי שנלמד עוד כמה פרקים. 🙂</p><div class="row center"><a class="btn soft" href="#/games">משחק אחר</a></div>');
      return;
    }
    const same = (a, b) => a === b || a.indexOf(b) >= 0 || b.indexOf(a) >= 0 || (/^אבר/.test(a) && /^אבר/.test(b));
    const items = qs.map(q => {
      const wrong = shuffle(TB.PEOPLE.filter(p => !same(p, q.who))).slice(0, 2);
      return { q: '"' + q.t + '"', opts: [q.who].concat(wrong), tag: 'מי אמר את המשפט הזה?' };
    });
    app.innerHTML = gameShell('מי אמר? 💬', '<div id="quiz"></div>');
    runQuiz($('#quiz'), items, (s, t) => {
      if (s >= t - 1) win('💬');
      $('#game').innerHTML = starRow(s, t) + gameEnd('זיהית ' + s + ' מתוך ' + t + ' בניסיון הראשון!', '#/games/who');
      bindAgain(gameWho);
    });
  }

  function gameOrder() {
    chrome('games', 'מה קרה קודם?');
    const p = pool();
    if (p.length < 4) { app.innerHTML = gameShell('מה קרה קודם? 🔢', '<p class="lead center">צריך לפחות ארבעה פרקים פתוחים.</p>'); return; }
    const right = shuffle(p).slice(0, 4).sort((a, b) => a - b);
    let bank = shuffle(right), mine = [0, 0, 0, 0];
    if (bank.every((v, i) => v === right[i])) bank = bank.slice().reverse();
    app.innerHTML = gameShell('מה קרה קודם? 🔢', '<p class="muted">' + esc(TB.TXT.order) + '</p>' +
      '<div class="o-mine" id="oMine"></div><div class="o-bank" id="oBank"></div><div class="q-fb" id="oFb"></div>');
    function draw(checked) {
      $('#oMine').innerHTML = mine.map((n, i) => {
        if (!n) return '<div class="o-slot"><i>' + (i + 1) + '</i></div>';
        const st = checked ? (n === right[i] ? ' ok' : ' no') : '';
        return '<button type="button" class="o-slot full' + st + '" data-un="' + n + '"><i>' + (i + 1) + '</i><span>' + emo(n) + ' ' + esc(title(n)) + (checked ? ' <small>' + chShort(n) + '</small>' : '') + '</span></button>';
      }).join('');
      $('#oBank').innerHTML = bank.filter(n => mine.indexOf(n) < 0).map(n => '<button type="button" class="o-item" data-n="' + n + '">' + emo(n) + ' ' + esc(title(n)) + '</button>').join('');
      $$('[data-n]').forEach(b => { b.onclick = () => { mine[mine.indexOf(0)] = +b.dataset.n; $('#oFb').innerHTML = ''; draw(); check(); }; });
      if (!checked) $$('[data-un]').forEach(b => { b.onclick = () => { mine[mine.indexOf(+b.dataset.un)] = 0; $('#oFb').innerHTML = ''; draw(); }; });
    }
    function check() {
      if (mine.indexOf(0) >= 0) return;
      draw(true);
      if (mine.every((v, i) => v === right[i])) {
        win('🔢');
        $('#oFb').innerHTML = gameEnd('בדיוק כך! סידרת את הסיפורים לפי הסדר. 🎉', '#/games/order');
        bindAgain(gameOrder);
      } else {
        $('#oFb').innerHTML = '<span class="try">כמעט! מה שמסומן בירוק כבר במקום הנכון.</span> <button type="button" class="btn primary" id="oFix">לתקן</button>';
        $('#oFix').onclick = () => { mine = mine.map((v, i) => (v === right[i] ? v : 0)); $('#oFb').innerHTML = ''; draw(); };
      }
    }
    draw();
  }

  function gameMemory() {
    chrome('games', 'זיכרון פרקים');
    const p = pool(), pairs = Math.min(6, p.length);
    if (pairs < 3) { app.innerHTML = gameShell('זיכרון פרקים 🧠', '<p class="lead center">צריך לפחות שלושה פרקים פתוחים.</p>'); return; }
    const chs = shuffle(p).slice(0, pairs);
    const cards = shuffle(chs.map(n => ({ n, k: 'num' })).concat(chs.map(n => ({ n, k: 'ttl' }))));
    let openIdx = [], matched = 0, moves = 0, busy = false;
    app.innerHTML = gameShell('זיכרון פרקים 🧠', '<p class="muted">הפכי שני קלפים: מספר של פרק והסיפור שמסופר בו.</p>' +
      '<div class="mem" id="mem">' + cards.map((c, i) => '<button type="button" class="m-card" data-i="' + i + '" aria-label="קלף הפוך">' +
        '<span class="m-back" aria-hidden="true">?</span><span class="m-face ' + c.k + '">' + (c.k === 'num' ? '<small>' + (TB.PARTS.length > 1 ? TB.part(c.n) + ' · ' : '') + 'פרק</small><b>' + TB.chNum(c.n) + '</b>' : '<i>' + emo(c.n) + '</i>' + esc(title(c.n))) + '</span></button>').join('') + '</div><div class="q-fb" id="mFb"></div>');
    $$('.m-card').forEach(b => {
      b.onclick = () => {
        const i = +b.dataset.i;
        if (busy || b.classList.contains('up')) return;
        b.classList.add('up'); b.setAttribute('aria-label', cards[i].k === 'num' ? chName(cards[i].n) : title(cards[i].n));
        openIdx.push(i);
        if (openIdx.length < 2) return;
        moves++;
        const a = cards[openIdx[0]], c = cards[openIdx[1]];
        const els = openIdx.map(x => $('.m-card[data-i="' + x + '"]'));
        if (a.n === c.n && a.k !== c.k) {
          els.forEach(e => e.classList.add('hit')); openIdx = []; matched++;
          if (matched === pairs) {
            win('🧠');
            $('#mFb').innerHTML = gameEnd('מצאת את כל הזוגות ב־' + moves + ' מהלכים! 🎉', '#/games/memory');
            bindAgain(gameMemory);
          }
        } else {
          busy = true;
          setTimeout(() => { els.forEach(e => { e.classList.remove('up'); e.setAttribute('aria-label', 'קלף הפוך'); }); openIdx = []; busy = false; }, 1100);
        }
      };
    });
  }

  /* ----- האוסף שלי ----- */
  function viewMe() {
    chrome('me', 'האוסף שלי');
    const dc = doneCount();
    let h = '<h1 class="page-h">האוסף שלי</h1>' +
      '<section class="card me-card"><div class="me-name"><span>' + esc(me.name) + '</span><button type="button" class="btn link" id="editName">שינוי שם</button></div>' +
      '<div class="stats"><div><b>' + dc + '</b><span>פרקים</span></div><div><b>' + starCount() + '</b><span>כוכבים</span></div><div><b>' + (me.wins || 0) + '</b><span>ניצחונות</span></div></div>' +
      '<div class="code-box"><span>הקוד האישי שלי</span><b>' + esc(me.code) + '</b><small>' +
      (SYNC ? 'כדאי לרשום את הקוד – איתו אפשר להמשיך גם ממכשיר אחר.' : 'זה הקוד שלך בחוג.') + '</small></div></section>' +
      '<section class="card"><h2>אלבום המדבקות <small>' + dc + ' מתוך ' + N + '</small></h2><div class="album">';
    for (let n = 1; n <= N; n++) {
      if (TB.PARTS.length > 1) TB.PARTS.forEach(p => { if (p.from === n) h += '<h3 class="alb-part">' + p.name + '</h3>'; });
      h += me.done[n]
        ? '<a class="st got" href="#/p/' + n + '" title="' + chName(n) + ' – ' + esc(title(n)) + '"><span>' + emo(n) + '</span><small>' + TB.chNum(n) + '</small></a>'
        : '<span class="st" title="' + chName(n) + '"><span>?</span><small>' + TB.chNum(n) + '</small></span>';
    }
    h += '</div></section>';
    /* מדבקות שנאספו בספרים קודמים – נשארות באלבום */
    Object.keys(TB.PAST || {}).forEach(k => {
      const got = me.books && me.books[k] ? Object.keys(me.books[k].done || {}).map(Number).filter(x => TB.PAST[k].emoji[x - 1]).sort((a, b) => a - b) : [];
      if (!got.length) return;
      h += '<section class="card"><h2>מדבקות מ' + TB.PAST[k].name + ' <small>' + got.length + '</small></h2><div class="album">' +
        got.map(x => '<span class="st got"><span>' + TB.PAST[k].emoji[x - 1] + '</span><small>' + TB.heb(x) + '</small></span>').join('') + '</div></section>';
    });
    h += '<section class="card"><h2>עוד</h2><div class="row">' +
      '<button type="button" class="btn soft" id="switchUser">החלפת תלמידה במכשיר הזה</button></div>' +
      '<p class="tiny">ההתקדמות של כל תלמידה נשמרת בנפרד, ושום דבר לא נמחק.</p></section>';
    app.innerHTML = h;
    $('#editName').onclick = () => {
      const v = (window.prompt('איך קוראים לך?', me.name) || '').trim().slice(0, 20);
      if (v && v !== me.name) { me.name = v; save(); report('rename'); viewMe(); }
    };
    $('#switchUser').onclick = () => { aStop(); me = null; LS.set('tb_current', ''); go('#/'); };
  }

  /* ----- עמוד המורה ----- */
  let teacherIn = false, teacherCode = '';
  /* רשימת כל התלמידות מהענן – רק למי שיודע את קוד המורה (נבדק בשרת) */
  async function cloudList() {
    const box = $('#cloudList');
    if (!box) return;
    let j;
    try { j = await rpc('tb_teacher', { p_teacher: teacherCode }); }
    catch (e) { if ($('#cloudList') === box) box.innerHTML = '<p class="muted">לא הצלחנו להתחבר לענן כרגע. נסו לרענן את העמוד.</p>'; return; }
    if ($('#cloudList') !== box) return;
    if (j && !j.ok && !j.locked) {
      /* הקוד השמור כבר לא נכון – חוזרים למסך הכניסה */
      teacherIn = false; teacherCode = '';
      try { sessionStorage.removeItem('tb_teacher'); } catch (err) { /* לא נורא */ }
      viewTeacher(); return;
    }
    if (!j || !j.ok) { box.innerHTML = '<p class="muted">' + (j && j.locked ? 'היו יותר מדי ניסיונות עם קוד שגוי. הרשימה תיפתח שוב בעוד שעה.' : 'קוד המורה לא התקבל בשרת.') + '</p>'; return; }
    const list = j.students || [];
    if (!list.length) { box.innerHTML = '<p class="muted">עוד אין תלמידות רשומות. ברגע שבת תכתוב את שמה באתר – היא תופיע כאן.</p>'; return; }
    const fmtD = v => { const d = new Date(v); return isNaN(d) ? '' : hebDate(d); };
    box.innerHTML = '<p class="muted">' + (list.length === 1 ? 'תלמידה אחת רשומה' : list.length + ' תלמידות רשומות') + '. הפרקים והכוכבים הם של ' + TB.BOOK_LONG + '.</p>' +
      '<div class="tbl"><table><thead><tr><th>שם</th><th>קוד אישי</th><th>פרקים</th><th>כוכבים</th><th>הפרק האחרון</th><th>פעילות אחרונה</th><th></th></tr></thead><tbody>' +
      list.map(st => {
        const b = (st.books || {})[BK] || {};
        const done = Object.keys(b).filter(n => b[n] && b[n].d).map(Number).filter(n => n >= 1 && n <= N).sort((x, y) => x - y);
        const stars = Object.keys(b).reduce((a, n) => a + ((b[n] && b[n].s) || 0), 0);
        return '<tr><td><b>' + esc(st.name) + '</b></td><td>' + esc(st.code) + '</td><td>' + done.length + ' מתוך ' + N + '</td><td>' + stars + '</td><td>' +
          (done.length ? chShort(done[done.length - 1]) : '–') + '</td><td>' + fmtD(st.seen) + '</td>' +
          '<td><button type="button" class="btn soft" data-cdel="' + esc(st.code) + '" data-cname="' + esc(st.name) + '">מחיקה</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    $$('[data-cdel]').forEach(b => {
      b.onclick = async () => {
        if (!window.confirm('למחוק את ' + b.dataset.cname + ' (' + b.dataset.cdel + ') מהרשימה?\nהשם וההתקדמות שלה יימחקו מהענן. אי אפשר לבטל.')) return;
        b.disabled = true;
        try { await rpc('tb_teacher_remove', { p_teacher: teacherCode, p_code: b.dataset.cdel }); toast('התלמידה נמחקה מהרשימה'); }
        catch (e) { toast('לא הצלחנו למחוק כרגע'); }
        cloudList();
      };
    });
  }
  function viewTeacher() {
    chrome('', 'עמוד המורה');
    if (!teacherIn && CLOUD) {
      /* באותה לשונית לא מבקשים את הקוד שוב אחרי רענון; הרשימה תיטען רק אם השרת מאשר אותו */
      let sv = '';
      try { sv = sessionStorage.getItem('tb_teacher') || ''; } catch (err) { /* לא נורא */ }
      if (sv) { teacherIn = true; teacherCode = sv; }
    }
    if (!teacherIn) {
      app.innerHTML = '<section class="card welcome"><div class="hero-emoji">🔑</div><h1>כניסת מורה</h1>' +
        '<form id="tForm"><label for="tc">קוד מורה</label><input id="tc" type="password" inputmode="numeric" autocomplete="off" required>' +
        '<button class="btn primary">כניסה</button></form><p class="tiny" id="tMsg"></p>' +
        '<a class="btn link" href="#/">חזרה לאתר</a></section>';
      $('#tForm').onsubmit = async e => {
        e.preventDefault();
        const v = $('#tc').value.trim(), msg = $('#tMsg');
        if (CLOUD) {
          /* הקוד לא כתוב באתר: הוא נבדק בשרת בלבד */
          msg.textContent = 'בודק…';
          try {
            const j = await rpc('tb_teacher', { p_teacher: v });
            if (j && j.ok) {
              teacherIn = true; teacherCode = v;
              try { sessionStorage.setItem('tb_teacher', v); } catch (err) { /* לא נורא */ }
              viewTeacher();
            } else msg.textContent = j && j.locked ? 'היו יותר מדי ניסיונות עם קוד שגוי. נסו שוב בעוד שעה.' : 'הקוד לא נכון.';
          } catch (err) { msg.textContent = 'לא הצלחנו להתחבר כרגע. נסו שוב בעוד רגע.'; }
          return;
        }
        if (CFG.TEACHER_CODE && v === String(CFG.TEACHER_CODE)) { teacherIn = true; teacherCode = v; viewTeacher(); }
        else msg.textContent = 'הקוד לא נכון.';
      };
      return;
    }
    const sc = sched();
    const fmtD = d => hebDate(d, true);
    const fmtC = d => d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
    let h = '<h1 class="page-h">עמוד המורה</h1><section class="card"><h2>מצב האתר</h2><ul class="plain">';
    h += sc.preview
      ? '<li>🟡 <b>מצב תצוגה</b> – עוד לא הוגדר תאריך פתיחה, ולכן כל ' + N + ' הפרקים פתוחים.</li>'
      : (Date.now() < sc.start
        ? '<li>🟢 החוג מתחיל ב־' + fmtD(sc.start) + '. כבר עכשיו פתוחים הפרקים ' + TB.rangeName(1, sc.open) + ', וכל יום ראשון נפתחים ' + PER + ' פרקים נוספים.</li>'
        : '<li>🟢 החוג התחיל ב־' + fmtD(sc.start) + '. עכשיו <b>שבוע ' + sc.week + '</b>, פתוחים הפרקים ' + TB.rangeName(1, sc.open) + '.</li>');
    h += CLOUD
      ? '<li>🟢 השמירה בענן פעילה – כל תלמידה נרשמת בשמה, ההתקדמות שלה נשמרת, ועם הקוד האישי היא ממשיכה מכל מכשיר.</li>'
      : CFG.SHEET_ENDPOINT
      ? '<li>🟢 גיליון ההתקדמות מחובר – כל סיום פרק נרשם בגיליון שלך ב-Google Sheets.</li>'
      : '<li>🟡 גיליון ההתקדמות עוד לא מחובר – בינתיים ההתקדמות נשמרת רק במכשיר של כל תלמידה.</li>';
    h += '<li>את ההגדרות משנים בקובץ <code>js/config.js</code> (תאריך פתיחה, שבועות חופשה).' + (CLOUD ? ' קוד המורה לא כתוב באתר – הוא שמור רק בשרת.' : '') + '</li></ul></section>';

    if (CLOUD) h += '<section class="card"><h2>כל התלמידות</h2><div id="cloudList"><p class="muted">טוען את הרשימה…</p></div></section>';

    /* תלמידות שרשומות במכשיר הזה – אפשר להסיר שם שלא בשימוש */
    const devList = Object.keys(profiles).map(k => profiles[k]);
    h += '<section class="card"><h2>תלמידות במכשיר הזה</h2>';
    if (!devList.length) h += '<p class="muted">אין תלמידות רשומות במכשיר הזה.</p>';
    else h += '<p class="muted">הרשימה שמופיעה ב"מי לומדת עכשיו?" במכשיר הזה. הסרה מוחקת את השם ואת ההתקדמות שנשמרה כאן.</p><ul class="plain devlist">' +
      devList.map(p => '<li><span><b>' + esc(p.name) + '</b> <small class="muted">' + esc(p.code) + ' · ' + (Object.keys(p.done).length === 1 ? 'פרק אחד' : Object.keys(p.done).length + ' פרקים') + '</small></span>' +
        '<button type="button" class="btn soft" data-del="' + esc(p.code) + '">הסרה</button></li>').join('') + '</ul>';
    h += '</section>';

    h += '<section class="card"><h2>לוח הפרקים של ' + TB.BOOK_LONG + ' – ' + PER + ' פרקים בשבוע</h2><div class="tbl"><table><thead><tr><th>שבוע</th>' + (sc.preview ? '' : '<th>מתחיל ב־</th>') + '<th>פרקים</th><th>נושאים</th></tr></thead><tbody>';
    let cal = 0;
    for (let w = 1; (w - 1) * PER < N; w++) {
      const a = (w - 1) * PER + 1, b = Math.min(N, w * PER);
      let dt = '';
      if (!sc.preview) { while (sc.skip.has(cal)) cal++; const wd = new Date(sc.start.getTime() + cal * WEEK_MS); dt = '<td>' + hebDate(wd) + ' <small class="muted">(' + fmtC(wd) + ')</small></td>'; cal++; }
      h += '<tr' + (!sc.preview && w === sc.week ? ' class="now"' : '') + '><td>' + w + '</td>' + dt + '<td>' + TB.rangeName(a, b) + '</td><td>' + range(a, b).map(n => esc(title(n))).join(' · ') + '</td></tr>';
    }
    h += '</tbody></table></div></section>';

    h += '<section class="card"><h2>כל השאלות והתשובות</h2><p class="muted">לבדיקה ולהכנת המפגש השבועי. התשובה הנכונה מודגשת.</p>';
    for (let n = 1; n <= N; n++) {
      h += '<details class="tq"><summary>' + chName(n) + ' – ' + esc(title(n)) + '</summary><ol>' +
        (TB.Q[n] || []).map(a => '<li>' + esc(a[0]) + '<br><b>' + esc(a[1]) + '</b> <span class="muted">/ ' + esc(a[2]) + ' / ' + esc(a[3]) + '</span></li>').join('') + '</ol></details>';
    }
    app.innerHTML = h + '</section><p class="center"><a class="btn link" href="#/">חזרה לאתר</a></p>';
    if (CLOUD) cloudList();
    $$('[data-del]').forEach(b => {
      b.onclick = () => {
        const p = profiles[b.dataset.del];
        if (!p) return;
        if (!window.confirm('להסיר את ' + p.name + ' מהמכשיר הזה?\nההתקדמות שלה שנשמרה במכשיר תימחק.')) return;
        delete profiles[p.code];
        LS.set('tb_profiles', profiles);
        if (me && me.code === p.code) { aStop(); me = null; LS.set('tb_current', ''); }
        viewTeacher();
        toast('השם הוסר מהמכשיר');
      };
    });
  }

  /* ================= ניתוב ================= */
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
  function route() {
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    const a = parts[0], b = parts[1];
    if (!(a === 'p' && +b === aCh)) aStop();
    if (a === 'teacher') viewTeacher();
    else if (!me) viewWelcome();
    else if (a === 'p' && +b >= 1 && +b <= N && String(+b) === b) viewChapter(+b);
    else if (a === 'timeline') viewTimeline();
    else if (a === 'games') {
      if (b === 'quiz') gameQuiz(); else if (b === 'who') gameWho(); else if (b === 'order') gameOrder(); else if (b === 'memory') gameMemory(); else viewGames();
    }
    else if (a === 'me') viewMe();
    else viewHome();
    try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, 0); }
  }

  $('#footSchool').textContent = CFG.SCHOOL || '';
  window.addEventListener('hashchange', route);
  window.addEventListener('online', () => { flush(); cloudSync(); });
  route();
  flush();
  cloudSync(true);
})();
