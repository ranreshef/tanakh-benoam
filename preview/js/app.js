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
  const NS = CFG.NS || '';   // גרסת בדיקה שומרת בנפרד, כדי לא לגעת במה ששמור באתר החי
  const mem = {};
  const SS = {   // נשמר רק עד שסוגרים את הלשונית
    get(k) { try { return sessionStorage.getItem(NS + k) || ''; } catch (e) { return ''; } },
    set(k, v) { try { sessionStorage.setItem(NS + k, v); } catch (e) { /* לא נורא */ } },
    del(k) { try { sessionStorage.removeItem(NS + k); } catch (e) { /* לא נורא */ } }
  };
  const LS = {
    get(k, d) { k = NS + k; try { const v = localStorage.getItem(k); return v == null ? (k in mem ? mem[k] : d) : JSON.parse(v); } catch (e) { return k in mem ? mem[k] : d; } },
    set(k, v) { k = NS + k; mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* גלישה פרטית – נשמר בזיכרון בלבד */ } }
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
    if (!b.st) b.st = {};   // אילו תחנות סומנו בכל פרק (נשמר במכשיר, ומסתנכרן בענן בספר עזר)
    p.done = b.done; p.stars = b.stars; p.pos = b.pos; p.st = b.st;
    return p;
  }
  let profiles = LS.get('tb_profiles', {}) || {};
  Object.keys(profiles).forEach(k => norm(profiles[k]));
  if (normFix) LS.set('tb_profiles', profiles);
  let me = profiles[LS.get('tb_current', '')] || null;
  /* מצב הדגמה (אורחת): נשמר רק בלשונית הזאת, לא נכנס לרשימת התלמידות ולא נשלח לענן */
  try { const dv = SS.get('tb_demo'); if (dv) me = norm(JSON.parse(dv)); } catch (e) { /* לא נורא */ }
  function startDemo() { me = norm({ code: 'הדגמה', name: 'אורחת', demo: 1, books: {}, wins: 0, joined: Date.now() }); save(); }
  function endDemo() { aStop(); SS.del('tb_demo'); me = profiles[LS.get('tb_current', '')] || null; }

  function save() {
    if (!me) return;
    if (me.demo) { SS.set('tb_demo', JSON.stringify(me)); return; }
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
  const pracCount = () => Object.keys(me.stars).length;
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
      /* התחנות שסומנו: נשלחות בספר עזר (שם הספר + st). תחנה k בפרק n = "פרק" מספר (n-1)*3+k+1 */
      const t = {};
      Object.keys(b.st || {}).forEach(n => { (b.st[n] || []).forEach((v, i) => { if (v && +n >= 1 && +n <= 66 && i < 3) t[(+n - 1) * 3 + i + 1] = { d: true }; }); });
      if (Object.keys(t).length && /^[a-z0-9]{2,10}$/.test(k)) st[k + 'st'] = t;
    });
    return st;
  }
  function mergeState(p, books) {
    let changed = false;
    Object.keys(books || {}).forEach(k => {
      const sm = /^(.+)st$/.exec(k);
      if (sm && (p.books[sm[1]] || sm[1] === BK)) {
        /* ספר העזר של התחנות: מסמנים את התחנות שסומנו במכשיר אחר */
        const sb = p.books[sm[1]] || (p.books[sm[1]] = { done: {}, stars: {}, pos: {} });
        if (!sb.st) sb.st = {};
        Object.keys(books[k] || {}).forEach(x => {
          if (!(books[k][x] || {}).d) return;
          const n = Math.floor((+x - 1) / 3) + 1, i = (+x - 1) % 3;
          if (!(n >= 1)) return;
          const t = Array.isArray(sb.st[n]) ? sb.st[n] : (sb.st[n] = [0, 0, 0]);
          if (!t[i]) { t[i] = 1; changed = true; }
        });
        return;
      }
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
    else if (a === 'p' && typeof onStSync === 'function') onStSync();
  }
  let onStSync = null;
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
    if (pull && me && !me.demo) markDirty(me.code);   // גם בלי שינוי: מושכים מה שנשמר ממכשיר אחר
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
    if (me && me.demo) return;   // במצב הדגמה שום דבר לא נשלח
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
      if (j && j.locked) return 'locked';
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
    const demo = !!(me && me.demo), note = CFG.PREVIEW_NOTE || '';
    let bar = $('#modeBar');
    if (!bar && (demo || note)) { bar = document.createElement('div'); bar.id = 'modeBar'; document.body.insertBefore(bar, document.body.firstChild); }
    if (bar) {
      bar.hidden = !(demo || note);
      bar.innerHTML = (note ? '<span>🧪 ' + esc(note) + '</span>' : '') +
        (demo ? '<span>🎬 מצב הדגמה: אורחת. שום דבר לא נרשם ולא נשלח לענן.</span><button type="button" id="demoOut">יציאה מההדגמה</button>' : '');
      const o = $('#demoOut'); if (o) o.onclick = () => { endDemo(); go('#/'); };
    }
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
  let aJumpTo = null,   // תחילת תחנה שביקשו לקפוץ אליה לפני שההקלטה נטענה
      plSeen = true;    // הנגן נראה עכשיו על המסך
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
    aJumpTo = null;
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

  /* מתחילות להאזין מתחילת תחנה. הזמן בהקלטה מקורב. */
  function aJump(t) {
    if ((audio.error && !aDead) || aFailed) aLoad(aCh);
    const d = audio.duration;
    if (aKind === 'mamre') toast('בהקראה הזאת אי אפשר לקפוץ לתחנה. אפשר לגרור את הפס שבנגן.');
    else if (isFinite(d) && d > 0) audio.currentTime = Math.min(Math.max(0, t), d - 1);
    else { aJumpTo = t; aResume = 0; }
    aWant = true; aFailed = false;
    audio.play().catch(() => {});
    aUI();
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
    /* כפתור קטן וצף: עוצרים וממשיכים גם כשהנגן לא על המסך */
    const f = $('#plFloat');
    if (f) {
      f.hidden = plSeen || !(on || aPos() > 0);
      f.textContent = (on ? '❚❚ ' : '▶ ') + fmt(aPos());
      f.setAttribute('aria-label', on ? 'השהיית ההקראה' : 'המשך ההקראה');
    }
  }
  ['play', 'pause', 'durationchange', 'seeked'].forEach(ev => audio.addEventListener(ev, aUI));
  audio.addEventListener('loadedmetadata', () => {
    const d = audio.duration;
    if (aFull) {
      if (aGoto > 0 && aGoto < d - 1) audio.currentTime = aGoto;
      aGoto = 0;
    } else if (aNative()) {
      if (aJumpTo != null) { if (aJumpTo < d - 1) audio.currentTime = aJumpTo; }
      else if (aResume > 5 && aResume < d - 15) audio.currentTime = aResume;
      aResume = 0; aJumpTo = null;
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
  /* ---------- שלוש השאלות של הפרק: בקיאות, חזרה אל הפסוק, הבנה ----------
     טעות ראשונה: רמז והפניה לפסוקים, ואפשר לנסות שוב. טעות שנייה: התשובה עם הסבר קצר.
     כוכב מקבלים על תשובה נכונה בניסיון הראשון. זה תרגול, לא מבחן. */
  const Q_KIND = { bk: '🔎 בקיאות', verse: '📖 חוזרות אל הפסוק', und: '💡 הבנה' };
  const Q_KIND_T = { bk: 'בקיאות', verse: 'חזרה אל הפסוק', und: 'הבנה' };
  const vnum = v => TB.heb(v).replace(/['"]/g, '');
  const vref = (a, b) => (a === b ? 'פסוק ' + vnum(a) : 'פסוקים ' + vnum(a) + '–' + vnum(b));
  function runStudyQuiz(box, n, getVs, onFinish) {
    const S = (TB.STUDY || {})[n], base = TB.Q[n] || [];
    if (!S || !S.q || S.q.length !== base.length) { runQuiz(box, qItems(n), onFinish); return; }
    let i = 0, stars = 0;
    const next = () => { i++; if (i < base.length) show(); else onFinish(stars, base.length); };
    const nextBtn = () => '<button type="button" class="btn primary" id="qNext">' + (i < base.length - 1 ? 'לשאלה הבאה' : 'סיום') + '</button>';
    const bindNext = () => { const b = $('#qNext', box); b.onclick = next; b.focus(); };
    const versesHtml = (a, b) => {
      const vs = getVs();
      return vs ? '<div class="q-verses">' + range(a, b).map(v => '<p><span class="vn">' + vnum(v) + '</span>' + esc(vs[v - 1] || '') + '</p>').join('') + '</div>' : '';
    };
    function show() {
      const it = base[i], X = S.q[i], a = X.v[0], b = X.v[1];
      const stn = S.st.findIndex(t => a >= t[0] && a <= t[1]);
      let wrong = 0;
      const opts = shuffle(it.slice(1).map((t, k) => ({ t, ok: k === 0 })));
      box.innerHTML =
        '<div class="q-step">שאלה ' + (i + 1) + ' מתוך ' + base.length + '</div>' +
        '<div class="q-tag k-' + X.t + '">' + Q_KIND[X.t] + '</div>' +
        '<h3 class="q-text">' + esc(it[0]) + '</h3>' +
        '<div class="q-opts" id="qMain">' + opts.map((o, k) => '<button type="button" class="q-opt" data-k="' + k + '">' + esc(o.t) + '</button>').join('') + '</div>' +
        '<div class="q-fb" aria-live="polite"></div>';
      const fb = $('.q-fb', box), main = $$('#qMain .q-opt', box);
      const lock = () => main.forEach(x => { x.disabled = true; if (opts[+x.dataset.k].ok) x.classList.add('ok'); });
      /* אחרי התשובה: הסבר קצר. בשאלת "חוזרות אל הפסוק" גם מוצאות את הפסוק עצמו. */
      function after(msg) {
        lock();
        if (X.t === 'verse' && X.d && getVs()) { fb.innerHTML = msg + '<p class="q-x">' + esc(X.x) + '</p>'; findVerse(); }
        else { fb.innerHTML = msg + '<p class="q-x">' + esc(X.x) + ' <span class="q-ref">(' + vref(a, b) + ')</span></p>' + nextBtn(); bindNext(); }
      }
      function findVerse() {
        const vs = getVs();
        const cut = t => { const w = String(t).split(' '); return w.slice(0, 7).join(' ') + (w.length > 7 ? '…' : ''); };
        const vo = [a].concat(X.d).sort((p, q) => p - q);
        let miss = 0;
        const wrap = document.createElement('div');
        wrap.className = 'q-find';
        wrap.innerHTML = '<h4>ובאיזה פסוק זה כתוב?</h4><div class="q-opts">' +
          vo.map(v => '<button type="button" class="q-opt q-v" data-v="' + v + '"><b>פסוק ' + vnum(v) + '</b><span>' + esc(cut(vs[v - 1] || '')) + '</span></button>').join('') +
          '</div><div class="q-fb2" aria-live="polite"></div>';
        fb.appendChild(wrap);
        const fb2 = $('.q-fb2', wrap), vb = $$('.q-v', wrap);
        const done = good => {
          vb.forEach(x => { x.disabled = true; if (+x.dataset.v === a) x.classList.add('ok'); });
          fb2.innerHTML = '<span class="' + (good ? 'good' : 'try') + '">' + (good ? 'מצאת את הפסוק! 📖' : 'זה כתוב ב' + vref(a, b) + ':') + '</span>' + versesHtml(a, b) + nextBtn();
          bindNext();
        };
        vb.forEach(x => {
          x.onclick = () => {
            if (+x.dataset.v === a) { done(true); return; }
            miss++; x.classList.add('no'); x.disabled = true;
            if (miss >= 2) done(false);
            else fb2.innerHTML = '<span class="try">לא שם. קראי שוב את תחילת הפסוקים ונסי פעם נוספת 🙂</span>';
          };
        });
      }
      main.forEach(btn => {
        btn.onclick = () => {
          const o = opts[+btn.dataset.k];
          if (o.ok) {
            if (!wrong) stars++;
            after('<span class="good">' + (wrong ? 'יפה, מצאת! 👍' : 'נכון מאוד! ⭐') + '</span>');
          } else if (!wrong) {
            wrong = 1; btn.classList.add('no'); btn.disabled = true;
            const where = X.t === 'verse' && stn >= 0 ? 'תחנה ' + (stn + 1) + ' (' + vref(S.st[stn][0], S.st[stn][1]) + ')' : vref(a, b);
            fb.innerHTML = '<div class="q-hint"><p><b>💡 רמז:</b> ' + esc(X.h) + '</p><p><b>📖 איפה לחפש:</b> ' + where +
              (X.t === 'verse' ? '' : ' <button type="button" class="btn link" id="qShow">להציג את ' + (a === b ? 'הפסוק' : 'הפסוקים') + '</button>') + '</p>' +
              '<div id="qVs"></div><p class="try">נסי שוב 🙂</p></div>';
            const sb = $('#qShow', box);
            if (sb) sb.onclick = () => { $('#qVs', box).innerHTML = versesHtml(a, b) || '<p class="muted">הפסוקים עוד נטענים. נסי שוב בעוד רגע.</p>'; if (getVs()) sb.hidden = true; };
          } else {
            btn.classList.add('no');
            after('<span class="try">התשובה הנכונה: <b>' + esc(it[1]) + '</b></span>');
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
    return '<a class="tile' + (done ? ' done' : '') + '" href="#/p/' + n + '">' + inner + (done ? '<span class="t-badge" aria-label="קראתי את כל הפרק">✓</span>' : '') +
      (me.stars[n] != null ? '<span class="t-prac" aria-label="עניתי על השאלות">✨</span>' : '') + '</a>';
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
    h += '<p class="tiny"><a class="btn link" href="#/demo">רק מציצות? כניסה כאורחת (מצב הדגמה, בלי להירשם)</a></p></section>';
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
        if (ok === 'locked') msg.textContent = 'היו יותר מדי ניסיונות. נסי שוב בעוד שעה, או בקשי מהמורה.';
        else if (ok) { go('#/'); toast('מצאנו אותך, ' + me.name + '! ממשיכות 🎉'); }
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

    if (SYNC && !me.demo && !me.seenCode) h += '<section class="card code-tip"><p>🔑 הקוד האישי שלך: <b>' + esc(me.code) + '</b></p>' +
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

    h += '<section class="block"><h2>מפת המסע – ' + TB.BOOK_LONG + '</h2>' +
      '<p class="tiny t-legend"><span class="lg-r">✓</span> קראתי או האזנתי לכל הפרק <span class="lg-p">✨</span> עניתי על השאלות</p>';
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

  /* קטעי העשרה לפרק (אם יש) */
  const hCache = {};
  async function loadH(n) {
    if (!TB.HAS_H) return null;
    if (hCache[n]) return hCache[n];
    try {
      const r = await fetch(TB.DIR + 'h/' + n + '.json');
      if (!r.ok) return null;
      const j = await r.json();
      return (hCache[n] = j && Array.isArray(j.items) && j.items.length ? j.items : null);
    } catch (e) { return null; }
  }
  /* הסבר לפסוק: "ביאור" בעברית פשוטה. אחרי הסימן § באה תוספת: פירוש של מפרש (ששמו כתוב) או הערה. */
  const SRC_RE = /רש״י|רד״ק|רלב״ג|מצוד|תרגום|חז״ל|חז"ל|מפרשים|חוקרים|בגמרא|מדרש/;
  function xpHtml(t, cls) {
    const parts = String(t).split('§').map(x => x.trim()).filter(Boolean);
    return parts.map((x, i) => '<p class="' + cls + (i ? ' xs' : '') + '"><span class="lb' + (i ? ' src' : '') + '">' + (i ? (SRC_RE.test(x) ? 'לפי המפרשים' : 'תוספת ביאור') : 'ביאור') + '</span>' + esc(x) +
      (!i && parts.length === 1 && SRC_RE.test(x) ? ' <span class="lb src in">כולל פירוש</span>' : '') + '</p>').join('');
  }
  const H_KIND = { know: 'הידעת?', place: 'איפה זה היום?', find: 'מן הממצאים', word: 'ביטוי מהפרק', talk: 'לדבר על זה' };
  function enrichHtml(items) {
    return items.map((x, i) => '<details class="en-item k-' + esc(x.k) + '"' + (i === 0 ? ' open' : '') + '><summary><span class="en-i" aria-hidden="true">' + esc(x.i || '💡') + '</span>' +
      '<span class="en-h"><small>' + (H_KIND[x.k] || 'העשרה') + '</small>' + (x.k === 'talk' ? '' : '<b>' + esc(x.t) + '</b>') + '</span></summary>' +
      '<p>' + esc(x.b) + (x.v && x.k !== 'talk' ? ' <span class="en-v">(פסוק ' + TB.heb(x.v).replace(/['"]/g, '') + ')</span>' : '') + '</p></details>').join('');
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
      '<section class="card prep" id="prep" hidden></section>' +
      (TB.IMG_N && n <= TB.IMG_N ? '<img class="ch-img" src="' + TB.IMG_DIR + n + '.jpg" alt="" width="1200" height="800" onerror="this.remove()">' : '') +
      '<button type="button" class="map-jump" id="mapJump" hidden></button>' +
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
        (TB.page929 ? '<p class="pl-credit"><a href="' + TB.page929(n) + '" target="_blank" rel="noopener">לעמוד הפרק באתר 929 ↗</a></p>' : '') +
        '<p class="pl-msg" id="plMsg" hidden>לא הצלחנו לטעון את ההקראה כרגע. בדקי את החיבור לאינטרנט ונסי שוב – ובינתיים אפשר לקרוא את הפרק כאן למטה. הקריאה נחשבת בדיוק כמו ההאזנה.</p>' +
      '</section>' +
      '<button type="button" class="pl-float" id="plFloat" hidden></button>' +
      '<section class="card text">' +
        '<div class="text-head"><h2>📜 קוראות את הפרק</h2><div class="fsz"><button type="button" id="fMinus" aria-label="הקטנת הכתב">א−</button><button type="button" id="fPlus" aria-label="הגדלת הכתב">א+</button></div></div>' +
        '<label class="xtog" id="xTog" hidden><input type="checkbox" id="xChk"><span class="sw" aria-hidden="true"></span><span>💡 הסבר בעברית פשוטה מתחת לכל פסוק</span></label>' +
        '<p class="tiny legend" id="xLegend" hidden>הכתב הגדול והמנוקד הוא <b>לשון הפסוק</b>. מתחתיו <span class="lb">ביאור</span> בעברית פשוטה. <span class="lb src">לפי המפרשים</span> מסמן פירוש של מפרש, והשם שלו כתוב שם.</p>' +
        '<div class="psukim" id="psukim"><p class="muted">הפרק נטען…</p></div>' +
      '</section>' +
      '<section class="finish" id="finish"></section>' +
      '<section class="card quiz" id="quizCard"><h2>✨ שלוש שאלות קצרות</h2>' +
        '<p class="muted">תרגול, לא מבחן. טעית? מקבלים רמז ומנסים שוב. השאלות לא מסמנות שקראת את הפרק.</p><div id="quiz"></div></section>' +
      '<section class="card enrich" id="enrich" hidden><h2>🔎 העשרה <span class="opt">רשות</span></h2>' +
        '<p class="muted">להעמקה, למי שרוצה. זה לא חלק מהמשימה השבועית. כשמובא מקור (חז"ל, מפרש או ממצא), הוא כתוב בתוך הקטע.</p><div id="enrichList"></div></section>' +
      '<section class="card mapc" id="chMap" hidden></section>' +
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
    plSeen = true;
    if (plIO) plIO.disconnect();
    plIO = null;
    if (window.IntersectionObserver) {
      plIO = new IntersectionObserver(en => { plSeen = en[en.length - 1].isIntersecting; aUI(); });
      plIO.observe($('.player'));
    }
    $('#plFloat').onclick = () => $('#plPlay').click();

    /* הכנה ושלוש תחנות: כל הפרק לפי הסדר. סימון תחנה נשמר (גם בענן), וכך ממשיכים פרק ארוך בפעם אחרת, גם ממכשיר אחר. */
    const SD = (TB.STUDY || {})[n] || null;
    const ps = $('#psukim'), prepBox = $('#prep'), fin = $('#finish'), qb = $('#quiz');
    let vsAll = null, drawText = null;
    const ticks = () => { const t = me.st[n]; return me.done[n] ? [1, 1, 1] : Array.isArray(t) ? t : [0, 0, 0]; };   // פרק שסומן במכשיר אחר: כל התחנות מסומנות
    const toStation = k => { const el = $('#stn' + (k + 1)) || ps; el.scrollIntoView({ behavior: Math.abs(el.getBoundingClientRect().top) > 3000 ? 'auto' : 'smooth', block: 'start' }); };   // קפיצה רחוקה – בלי גלילה איטית
    function drawPrep() {
      if (!SD) return;
      const t = ticks(), got = t.filter(Boolean).length, s = me.stars[n], nxt = t.findIndex(v => !v), pos = me.pos[n] || 0;
      prepBox.hidden = false;
      prepBox.innerHTML =
        '<h2>🧭 לפני שמתחילות</h2><ul class="prep-l">' + SD.prep.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
        '<div class="pills"><span class="pill' + (me.done[n] ? ' on' : '') + '"><small>📖 קריאה והאזנה</small>' + (me.done[n] ? '✓ קראתי או האזנתי לכל הפרק' : got ? 'בדרך: ' + got + ' מתוך 3 תחנות' : 'עוד לא סיימתי') + '</span>' +
        '<span class="pill' + (s != null ? ' on p' : '') + '"><small>✨ תרגול</small>' + (s != null ? 'עניתי על השאלות ' + '⭐'.repeat(s) : 'עוד לא עניתי על השאלות') + '</span></div>' +
        '<h3>המשימה: לקרוא או להאזין לכל הפרק. שלוש תחנות, לפי הסדר:</h3>' +
        '<ol class="stns">' + SD.st.map((x, k) => '<li class="stn' + (t[k] ? ' done' : '') + '"><div class="stn-t"><b>' + (t[k] ? '✓ ' : '') + 'תחנה ' + (k + 1) + '</b><span>' + vref(x[0], x[1]) + '</span></div><p>' + esc(x[2]) + '</p>' +
          '<div class="stn-b"><button type="button" class="btn soft" data-st-play="' + k + '">🎧 להאזין מכאן</button><button type="button" class="btn soft" data-st-read="' + k + '">📜 לקרוא מכאן</button></div></li>').join('') + '</ol>' +
        '<p class="tiny">' + (SD.st[2][1] >= 40 ? '⏸ פרק ארוך: אפשר ללמוד אותו בשתי פעמים. עוצרים בסוף תחנה, מסמנים אותה, והמקום נשמר' + (CLOUD ? ', גם כשנכנסים ממכשיר אחר עם הקוד האישי. ' : ' במכשיר הזה. ') : 'בסוף כל תחנה מסמנים אותה, והמקום נשמר' + (CLOUD ? ', גם כשנכנסים ממכשיר אחר עם הקוד האישי. ' : ' במכשיר הזה. ')) + 'תחילת התחנה בהקלטה מקורבת.</p>' +
        '<div class="row">' + (!me.done[n] && nxt > 0 ? '<button type="button" class="btn primary" id="resumeBtn">▶ ממשיכות מתחנה ' + (nxt + 1) + '</button>' : '') +
        (!me.done[n] && pos > 5 ? '<button type="button" class="btn soft" id="resumeA">🎧 ממשיכות להאזין מ־' + fmt(pos) + '</button>' : '') +
        '<button type="button" class="btn soft" id="toQuiz">✨ לשאלות</button></div>';
      $$('[data-st-play]', prepBox).forEach(b => { b.onclick = () => { const k = +b.dataset.stPlay; aJump(SD.st[k][3]); toStation(k); }; });
      $$('[data-st-read]', prepBox).forEach(b => { b.onclick = () => toStation(+b.dataset.stRead); });
      const rb = $('#resumeBtn'); if (rb) rb.onclick = () => toStation(nxt);
      const ra = $('#resumeA'); if (ra) ra.onclick = () => { if (!aOn()) $('#plPlay').click(); $('.player').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      $('#toQuiz').onclick = () => $('#quizCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    function markRead() {
      me.st[n] = [1, 1, 1];
      me.done[n] = Date.now(); save();
      report('done', n, me.stars[n]);
      party(emo(n));
      drawPrep(); if (drawText) drawText();
      finishUI(true);
    }
    function tickStation(k) {
      const t = ticks().slice(); t[k] = 1; me.st[n] = t; save();
      if (!t.every(Boolean)) report('station', n);
      if (t.every(Boolean)) { if (!me.done[n]) markRead(); return; }
      toast(k === 2 ? 'סימנת את תחנה 3. כדי לסיים את הפרק צריך לסמן גם את התחנות שלפניה.' : 'תחנה ' + (k + 1) + ' הושלמה ✓ המקום נשמר');
      drawPrep(); if (drawText) drawText();
    }
    drawPrep();
    onStSync = () => { if (!$('#prep')) { onStSync = null; return; } drawPrep(); if (drawText) drawText(); if (me.done[n]) finishUI(true); };

    /* טקסט */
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
      const stOk = SD && SD.st[2][1] === vs.length;   // התחנות מכסות בדיוק את כל הפרק
      vsAll = vs;
      function draw() {
        const t = ticks();
        let h = '';
        vs.forEach((v, i) => {
          const k = stOk ? SD.st.findIndex(a => a[0] === i + 1) : -1;
          if (k >= 0) h += '<div class="stn-mark' + (t[k] ? ' done' : '') + '" id="stn' + (k + 1) + '"><b>' + (t[k] ? '✓ ' : '') + 'תחנה ' + (k + 1) + '</b><span>' + vref(SD.st[k][0], SD.st[k][1]) + '</span></div>';
          if (sec[i + 1]) h += '<h3 class="sec">' + esc(sec[i + 1]) + '</h3>';
          h += '<p><span class="vn">' + vnum(i + 1) + '</span>' + esc(v) + '</p>';
          if (ex && showX && ex[i]) h += xpHtml(ex[i], 'xp');
          const e = stOk ? SD.st.findIndex(a => a[1] === i + 1) : -1;
          if (e >= 0) h += '<div class="stn-end">' + (t[e] ? '<span class="stn-ok">✓ תחנה ' + (e + 1) + ' הושלמה</span>' : '<button type="button" class="btn soft" data-st-done="' + e + '">✓ סיימתי את תחנה ' + (e + 1) + '</button>') +
            (e < 2 && !t[e] ? '<small>אפשר לעצור כאן ולהמשיך בפעם אחרת.</small>' : '') + '</div>';
        });
        if (ex && showX && TB.TXT.xCredit) h += '<p class="x-credit">' + esc(TB.TXT.xCredit) + '</p>';
        ps.innerHTML = h;
        ps.classList.toggle('with-x', !!(ex && showX));
        $('#xLegend').hidden = !(ex && showX);
        $$('[data-st-done]', ps).forEach(b => { b.onclick = () => tickStation(+b.dataset.stDone); });
      }
      if (ex) {
        const tog = $('#xTog'), chk = $('#xChk');
        tog.hidden = false; chk.checked = showX;
        chk.onchange = () => { showX = chk.checked; LS.set('tb_expl', showX); draw(); };
      }
      drawText = draw;
      draw();
    }).catch(() => { ps.innerHTML = '<p class="muted">לא הצלחנו לטעון את הפסוקים. נסי לרענן את העמוד.</p>'; });

    chapterMap(n);

    /* העשרה */
    loadH(n).then(items => {
      const box = $('#enrich');
      if (!items || !box || !$('#psukim') || $('#psukim') !== ps) return;
      $('#enrichList').innerHTML = enrichHtml(items);
      box.hidden = false;
    });

    /* שאלות: תרגול, בנפרד מסימון הקריאה */
    const startQuiz = () => runStudyQuiz(qb, n, () => vsAll, quizEnd);
    function quizIntro() {
      const s = me.stars[n];
      if (s == null) { startQuiz(); return; }
      qb.innerHTML = '<div class="q-done">' + starRow(s, 3) + '<p>' + (s === 3 ? 'ענית נכון על שלוש השאלות בניסיון הראשון!' : 'ענית על השאלות: ' + s + ' מתוך 3 בניסיון הראשון.') + '</p>' +
        (me.done[n] ? '' : '<p class="tiny">שימי לב: השאלות לא מסמנות שקראת את הפרק. את זה מסמנים בסוף הקריאה.</p>') +
        '<button type="button" class="btn soft" id="qAgain">לתרגל שוב</button></div>';
      $('#qAgain').onclick = startQuiz;
    }
    function quizEnd(s) {
      const best = Math.max(me.stars[n] || 0, s);
      const improved = me.stars[n] == null || best > me.stars[n];
      me.stars[n] = best; save();
      if (improved) report('stars', n, best);
      if (s === 3) party('⭐');
      chrome('home', chName(n) + ' – ' + title(n));
      drawPrep(); finishUI(false);
      quizIntro();
    }
    quizIntro();

    /* סיום הקריאה או ההאזנה (המדבקה). לא תלוי בשאלות. */
    function finishUI(fresh) {
      if (me.done[n]) {
        const nx = n < N && isOpen(n + 1) ? n + 1 : 0;
        fin.innerHTML = '<div class="sticker-card' + (fresh ? ' fresh' : '') + '"><div class="sticker" aria-hidden="true">' + emo(n) + '</div>' +
          '<div><b>' + (fresh ? 'כל הכבוד! קראת את כל הפרק, ומדבקה חדשה נוספה לאוסף שלך' : 'קראת את כל הפרק ✓ המדבקה באוסף שלך') + '</b>' +
          '<div class="st-name">המדבקה של ' + chName(n) + ': ' + esc(title(n)) + '</div>' +
          '<div class="row">' + (me.stars[n] == null ? '<button type="button" class="btn primary" id="finQ">ועכשיו לשאלות ✨</button>' : '') +
          (nx ? '<a class="btn ' + (me.stars[n] == null ? 'soft' : 'primary') + '" href="#/p/' + nx + '">לפרק הבא ←</a>' : '') +
          '<a class="btn soft" href="#/me">לאוסף שלי</a></div></div></div>';
        const fq = $('#finQ'); if (fq) fq.onclick = () => $('#quizCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        fin.innerHTML = '<button type="button" class="btn primary big" id="doneBtn">קראתי או האזנתי לכל הפרק ✓</button>' +
          '<p class="tiny">קראת או האזנת לכל הפסוקים, מהראשון עד האחרון? לחצי כאן וקבלי מדבקה לאוסף. את השאלות עונים בנפרד.</p>';
        $('#doneBtn').onclick = markRead;
      }
    }
    finishUI(false);
  }
  let plIO = null;

  /* ----- ציר הזמן ----- */
  /* ---------- מפה: ארץ ישראל וסביבתה בימי המלכים ---------- */
  const GEO = {
    win: [33.9, 36.7, 29.3, 33.75],   // קו אורך ממערב למזרח, קו רוחב מדרום לצפון
    coast: [[35.45, 33.75], [35.37, 33.56], [35.29, 33.45], [35.22, 33.30], [35.19, 33.27], [35.21, 33.24], [35.11, 33.10], [35.09, 33.01], [35.07, 32.93], [35.08, 32.85], [35.00, 32.82], [34.96, 32.83], [34.94, 32.69], [34.92, 32.61], [34.89, 32.50], [34.85, 32.33], [34.80, 32.17], [34.75, 32.05], [34.64, 31.81], [34.55, 31.67], [34.44, 31.52], [34.24, 31.32], [33.9, 31.17]],
    kinneret: [[35.59, 32.89], [35.63, 32.86], [35.645, 32.80], [35.62, 32.73], [35.58, 32.705], [35.555, 32.73], [35.535, 32.78], [35.545, 32.84], [35.57, 32.88]],
    dead: [[35.53, 31.76], [35.56, 31.72], [35.58, 31.60], [35.58, 31.45], [35.56, 31.33], [35.52, 31.27], [35.53, 31.15], [35.47, 31.05], [35.40, 31.06], [35.38, 31.15], [35.40, 31.25], [35.40, 31.40], [35.44, 31.55], [35.47, 31.70], [35.50, 31.76]],
    eilat: [[34.955, 29.55], [34.99, 29.545], [35.0, 29.45], [34.97, 29.3], [34.83, 29.3], [34.89, 29.45]],
    rivers: [
      [[35.65, 33.24], [35.62, 33.10], [35.61, 32.89]],
      [[35.575, 32.705], [35.57, 32.60], [35.56, 32.45], [35.55, 32.30], [35.55, 32.10], [35.54, 31.95], [35.545, 31.85], [35.53, 31.76]],
      [[35.58, 32.64], [35.75, 32.68], [36.0, 32.72]],
      [[35.55, 32.11], [35.75, 32.19], [35.95, 32.25]],
      [[35.57, 31.46], [35.8, 31.45]]
    ],
    seaNames: [['הים הגדול', 34.35, 32.25], ['ים המלח', 35.49, 31.42], ['ים כנרת', 35.59, 32.79]],
    lands: [['עמק יזרעאל', 35.24, 32.63], ['הרי יהודה', 35.06, 31.58], ['מדבר יהודה', 35.33, 31.50], ['השרון', 34.93, 32.32], ['הנגב', 34.75, 30.70], ['בקעת הירדן', 35.50, 32.22], ['הר חרמון', 35.86, 33.36], ['הר שעיר', 35.45, 30.30]],
    deco: [['🌲', 35.62, 33.63], ['⛵', 34.35, 32.82], ['⛵', 34.22, 31.55], ['🐪', 34.52, 30.32], ['🐪', 36.30, 30.95], ['🐑', 36.22, 31.62], ['🌴', 35.36, 32.00], ['🍇', 35.02, 32.43]]
  };
  /* ירושלים מקרוב: ציור סכמטי של העיר, הנחלים וההרים שסביבה */
  const JGEO = {
    win: [35.2235, 35.2475, 31.7640, 31.7845],
    kidron: [[35.2392, 31.7845], [35.2390, 31.7810], [35.2387, 31.7780], [35.2380, 31.7755], [35.2372, 31.7730], [35.2366, 31.7705], [35.2360, 31.7677], [35.2372, 31.7655], [35.2392, 31.7640]],
    hinnom: [[35.2262, 31.7805], [35.2266, 31.7765], [35.2270, 31.7730], [35.2280, 31.7703], [35.2302, 31.7688], [35.2332, 31.7680], [35.2360, 31.7677]],
    david: [[35.2348, 31.7757], [35.2362, 31.7757], [35.2364, 31.7735], [35.2360, 31.7712], [35.2353, 31.7700], [35.2345, 31.7703], [35.2343, 31.7725], [35.2344, 31.7745]],
    mount: [[35.2343, 31.7797], [35.2371, 31.7800], [35.2370, 31.7760], [35.2346, 31.7759]],
    west: [[35.2343, 31.7797], [35.2300, 31.7795], [35.2285, 31.7770], [35.2290, 31.7725], [35.2315, 31.7705], [35.2343, 31.7703]],
    hills: [[35.2445, 31.7770, 0.0028, 0.0080], [35.2312, 31.7750, 0.0026, 0.0042], [35.2356, 31.7755, 0.0016, 0.0052]],
    olives: [35.2445, 31.7790],
    labels: [['נחל קדרון', 35.2412, 31.7822], ['גיא בן הינום', 35.2295, 31.7668], ['עיר דוד', 35.2322, 31.7730], ['הר הבית', 35.2357, 31.7809], ['הר הזיתים', 35.2445, 31.7772]]
  };
  const JLM = 'ירושלים', ARROW = { N: '↑', NE: '↗', E: '→', SE: '↘', S: '↓', SW: '↙', W: '←', NW: '↖' };
  const inJlm = p => { const j = TB.MAP.places.find(x => x.n === JLM); return !!j && p.n !== JLM && Math.abs(p.lat - j.lat) < 0.015 && Math.abs(p.lon - j.lon) < 0.015; };

  /* מציירת מפה בתוך el. list – המקומות שמסומנים; all – האם להראות ברקע גם את שאר המקומות */
  function drawMap(el, list, o) {
    o = o || {};
    const K = 0.848, G = GEO.win, W = o.w || Math.max(240, Math.round((el.clientWidth || 340) * (o.zoom || 1)));
    let b;
    if (o.jlm) b = JGEO.win.slice();
    else if (o.full || !list.length) b = [G[0], G[1], G[2], G[3]];
    else {
      const lo = list.map(p => p.lon), la = list.map(p => p.lat), minS = o.minSpan || 0.5;
      let x0 = Math.min.apply(0, lo), x1 = Math.max.apply(0, lo), y0 = Math.min.apply(0, la), y1 = Math.max.apply(0, la);
      let sy = Math.max((y1 - y0) * 1.4, minS), sx = Math.max((x1 - x0) * K * 1.4, minS * 0.9);
      if (sy / sx > 1.3) sx = sy / 1.3; if (sx / sy > 1.15) sy = sx / 1.15;
      sy = Math.min(sy, G[3] - G[2]); sx = Math.min(sx, (G[1] - G[0]) * K);
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      x0 = cx - sx / K / 2; x1 = cx + sx / K / 2; y0 = cy - sy / 2; y1 = cy + sy / 2;
      if (x0 < G[0]) { x1 += G[0] - x0; x0 = G[0]; } if (x1 > G[1]) { x0 -= x1 - G[1]; x1 = G[1]; }
      if (y0 < G[2]) { y1 += G[2] - y0; y0 = G[2]; } if (y1 > G[3]) { y0 -= y1 - G[3]; y1 = G[3]; }
      b = [x0, x1, y0, y1];
    }
    const S = W / ((b[1] - b[0]) * K), H = Math.round((b[3] - b[2]) * S);
    const X = lon => (lon - b[0]) * K * S, Y = lat => (b[3] - lat) * S;
    const path = (pts, close) => pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('') + (close ? 'Z' : '');
    const close = (b[3] - b[2]) < 0.2;
    let h = '<svg class="map-svg" xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="מפה">' +
      '<rect width="' + W + '" height="' + H + '" class="m-land"/>';
    const boxes = [], FS = 12.5, hit = (r, t) => !(r[0] > t[2] || r[2] < t[0] || r[1] > t[3] || r[3] < t[1]);
    if (o.jlm) {
      const J = JGEO, named = {}; list.forEach(p => { named[p.n] = 1; });
      h += J.hills.map(e => '<ellipse class="m-hill" cx="' + X(e[0]).toFixed(1) + '" cy="' + Y(e[1]).toFixed(1) + '" rx="' + (e[2] * K * S).toFixed(1) + '" ry="' + (e[3] * S).toFixed(1) + '"/>').join('') +
        '<path class="m-val" d="' + path(J.kidron) + '"/><path class="m-val" d="' + path(J.hinnom) + '"/>' +
        '<path class="m-wadi" d="' + path(J.kidron) + '"/><path class="m-wadi" d="' + path(J.hinnom) + '"/>' +
        '<path class="m-city later" d="' + path(J.west, true) + '"/><path class="m-city" d="' + path(J.mount, true) + '"/><path class="m-city core" d="' + path(J.david, true) + '"/>' +
        '<path class="m-peak" d="M' + (X(J.olives[0]) - 7).toFixed(1) + ' ' + (Y(J.olives[1]) + 6).toFixed(1) + 'l7 -12l7 12Z"/>';
      J.labels.forEach(l => { if (named[l[0]]) return; const x = X(l[1]), y = Y(l[2]), w = l[0].length * 6.6 + 4;
        h += '<text class="m-bgl" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="middle">' + l[0] + '</text>'; boxes.push([x - w / 2, y - 12, x + w / 2, y + 4]); });
    } else {
      const R = TB.MAP.relief;
      if (R) h += '<image href="' + R.src + '" x="' + X(R.win[0]).toFixed(1) + '" y="' + Y(R.win[3]).toFixed(1) + '" width="' + (X(R.win[1]) - X(R.win[0])).toFixed(1) + '" height="' + (Y(R.win[2]) - Y(R.win[3])).toFixed(1) + '" preserveAspectRatio="none"/>' +
        GEO.rivers.slice(0, 2).map(r => '<path class="m-riv main" d="' + path(r) + '"/>').join('');
      else h += '<path class="m-sea" d="' + path(GEO.coast.concat([[G[0], G[3]]]), true) + '"/>' +
        '<path class="m-sea" d="' + path(GEO.kinneret, true) + '"/><path class="m-sea" d="' + path(GEO.dead, true) + '"/><path class="m-sea" d="' + path(GEO.eilat, true) + '"/>' +
        GEO.rivers.map((r, i) => '<path class="m-riv' + (i < 2 ? ' main' : '') + '" d="' + path(r) + '"/>').join('');
    }
    if (!close && !o.jlm) GEO.seaNames.forEach(sn => { if ((o.all ? TB.MAP.places : list).some(p => p.n === sn[0])) return; const x = X(sn[1]), y = Y(sn[2]); if (x > 30 && x < W - 30 && y > 12 && y < H - 6) h += '<text class="m-seat" x="' + x.toFixed(0) + '" y="' + y.toFixed(0) + '" text-anchor="middle">' + sn[0] + '</text>'; });
    /* מקומות: קודם המסומנים, אחריהם (במפה המלאה) החשובים */
    const marked = {}; if (!o.full) list.forEach(p => { marked[p.n] = 1; });
    const pts = (o.all ? TB.MAP.places.filter(p => !inJlm(p)) : list).map(p => ({ p, x: X(p.lon), y: Y(p.lat), on: !!marked[p.n] }))
      .filter(q => q.x > 3 && q.x < W - 3 && q.y > 3 && q.y < H - 3)
      .sort((a, c) => (c.on - a.on) || (c.p.ch.length - a.p.ch.length));
    /* סרגל מרחק, ומפה קטנה שמראה איפה אנחנו בארץ */
    let extra = '';
    if (!o.full) {
      const kmPx = S / 111, steps = [0.2, 0.5, 1, 2, 5, 10, 20, 50, 100]; let km = steps[0]; steps.forEach(v => { if (v * kmPx <= W * 0.3) km = v; });
      const L = km * kmPx, y = H - 12;
      extra += '<path class="m-scale" d="M10 ' + (y - 4) + 'V' + y + 'H' + (10 + L).toFixed(1) + 'V' + (y - 4) + '"/><text class="m-scalet" x="' + (10 + L / 2).toFixed(1) + '" y="' + (y - 5) + '" text-anchor="middle">' + (km < 1 ? km * 1000 + ' מטר' : km + ' ק״מ') + '</text>';
      boxes.push([4, y - 20, 16 + L, H]);
      if ((b[3] - b[2]) < (G[3] - G[2]) * 0.55) {
        const iw = 44, is = iw / ((G[1] - G[0]) * K), ih = Math.round((G[3] - G[2]) * is), ix = lon => 6 + (lon - G[0]) * K * is, iy = lat => 6 + (G[3] - lat) * is;
        const ip = (pts2, cl) => pts2.map((p, i) => (i ? 'L' : 'M') + ix(p[0]).toFixed(1) + ' ' + iy(p[1]).toFixed(1)).join('') + (cl ? 'Z' : '');
        const rw = Math.max(5, (b[1] - b[0]) * K * is), rh = Math.max(5, (b[3] - b[2]) * is), rx = ix((b[0] + b[1]) / 2) - rw / 2, ry = iy((b[2] + b[3]) / 2) - rh / 2;
        extra += '<g class="m-inset"><rect x="6" y="6" width="' + iw + '" height="' + ih + '" rx="4" class="m-inl"/><clipPath id="ic' + (drawMap.n = (drawMap.n || 0) + 1) + '"><rect x="6" y="6" width="' + iw + '" height="' + ih + '" rx="4"/></clipPath>' +
          '<g clip-path="url(#ic' + drawMap.n + ')"><path class="m-ins" d="' + ip(GEO.coast.concat([[G[0], G[3]]]), true) + '"/><path class="m-ins" d="' + ip(GEO.kinneret, true) + '"/><path class="m-ins" d="' + ip(GEO.dead, true) + '"/></g>' +
          '<rect class="m-inr" x="' + rx.toFixed(1) + '" y="' + ry.toFixed(1) + '" width="' + rw.toFixed(1) + '" height="' + rh.toFixed(1) + '"/><rect x="6" y="6" width="' + iw + '" height="' + ih + '" rx="4" class="m-inb"/></g>';
        boxes.push([2, 2, 10 + iw, 10 + ih]);
      }
    }
    pts.forEach(q => boxes.push([q.x - 5, q.y - 5, q.x + 5, q.y + 5]));
    let dots = '', labs = '';
    pts.forEach(q => {
      const p = q.p, reg = p.k === 'region', w = p.n.length * FS * 0.6 + 6, r = reg ? 0 : 5;
      const cand = reg ? [[q.x - w / 2, q.y - 8]] : [[q.x - r - 3 - w, q.y - 8], [q.x + r + 3, q.y - 8], [q.x - w / 2, q.y - r - 18], [q.x - w / 2, q.y + r + 2]];
      let best = null;
      for (let i = 0; i < cand.length && !best; i++) {
        const c = [Math.max(2, Math.min(W - w - 2, cand[i][0])), Math.max(2, Math.min(H - 18, cand[i][1]))], bx = [c[0], c[1], c[0] + w, c[1] + 16];
        if (!boxes.some(t => hit(bx, t) && !(t[0] === q.x - 5 && t[1] === q.y - 5 && !reg && i < 2))) best = bx;
      }
      const must = q.on || !!o.all;
      if (!best && q.on && !o.all) { const c = cand[0]; best = [Math.max(2, Math.min(W - w - 2, c[0])), Math.max(2, c[1]), 0, 0]; best[2] = best[0] + w; best[3] = best[1] + 16; }
      if (p.cap && !reg) { let d = ''; for (let a = 0; a < 10; a++) { const rr = a % 2 ? 3.6 : 8.5, t = Math.PI * a / 5 - Math.PI / 2; d += (a ? 'L' : 'M') + (q.x + rr * Math.cos(t)).toFixed(1) + ' ' + (q.y + rr * Math.sin(t)).toFixed(1); }
        dots += '<path class="m-dot cap' + (q.on ? ' on' : '') + '" data-pl="' + esc(p.n) + '" d="' + d + 'Z"/>'; }
      else if (!reg) dots += (p.k === 'mount' ? '<path class="m-dot mt' : '<circle class="m-dot' + (p.k === 'water' ? ' wa' : '')) + (q.on ? ' on' : '') + (p.q ? ' q' : '') + '" data-pl="' + esc(p.n) + '" ' +
        (p.k === 'mount' ? 'd="M' + (q.x - 6).toFixed(1) + ' ' + (q.y + 5).toFixed(1) + 'L' + q.x.toFixed(1) + ' ' + (q.y - 6).toFixed(1) + 'L' + (q.x + 6).toFixed(1) + ' ' + (q.y + 5).toFixed(1) + 'Z"/>' : 'cx="' + q.x.toFixed(1) + '" cy="' + q.y.toFixed(1) + '" r="' + (q.on ? 5.5 : 3.5) + '"/>');
      if (best && must) { boxes.push(best); labs += '<text class="m-lab' + (reg ? ' reg' : '') + (q.on ? ' on' : '') + '" data-pl="' + esc(p.n) + '" x="' + ((best[0] + best[2]) / 2).toFixed(1) + '" y="' + (best[1] + 12.5).toFixed(1) + '" text-anchor="middle">' + esc(p.n) + '</text>'; }
    });
    let lands = '';
    if (!o.jlm && TB.MAP.relief) GEO.lands.forEach(l => {
      if (TB.MAP.places.some(p => p.n === l[0])) return;
      const x = X(l[1]), y = Y(l[2]), w = l[0].length * 6.4 + 6, bx = [x - w / 2, y - 12, x + w / 2, y + 4];
      if (x < w / 2 + 2 || x > W - w / 2 - 2 || y < 14 || y > H - 22 || boxes.some(t => hit(bx, t))) return;
      boxes.push(bx); lands += '<text class="m-landt" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="middle">' + l[0] + '</text>';
    });
    if (!o.jlm && TB.MAP.relief && !close) GEO.deco.forEach(dc => {
      const x = X(dc[1]), y = Y(dc[2]), bx = [x - 13, y - 17, x + 13, y + 7];
      if (x < 16 || x > W - 16 || y < 20 || y > H - 24 || boxes.some(t => hit(bx, t))) return;
      boxes.push(bx); lands += '<text class="m-deco" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="middle">' + dc[0] + '</text>';
    });
    const cx = o.full ? 24 : W - 22, cy = 28;
    h += lands + dots + labs + extra + '<g class="m-rose"><circle cx="' + cx + '" cy="' + cy + '" r="15"/><path d="M' + cx + ' ' + (cy - 13) + 'l3.5 9.5l9.5 3.5l-9.5 3.5l-3.5 9.5l-3.5 -9.5l-9.5 -3.5l9.5 -3.5Z"/><path class="n" d="M' + cx + ' ' + (cy - 13) + 'l3.5 9.5h-7Z"/>' +
      '<text x="' + cx + '" y="' + (cy - 17) + '" text-anchor="middle">צ</text></g></svg>';
    el.innerHTML = h;
  }
  function placeInfo(p, far) {
    const open = n => (isOpen(n) ? '<a class="w-ch" href="#/p/' + n + '">' + TB.chShort(n) + '</a>' : '<span class="w-ch off">' + TB.chShort(n) + '</span>');
    return '<b>' + (far ? ARROW[p.dir] + ' ' : '📍 ') + esc(p.n) + '</b>' + (far ? '<span class="pl-q">מחוץ למפה</span>' : p.q ? '<span class="pl-q">זיהוי גיאוגרפי משוער</span>' : '') +
      '<p>' + esc(p.d) + '</p>' + (p.t ? '<p class="pl-t">היום: ' + esc(p.t) + '</p>' : '') + '<div class="pl-ch">' + p.ch.slice(0, 10).map(open).join('') + (p.ch.length > 10 ? '<span class="muted">ועוד</span>' : '') + '</div>';
  }
  /* מחברת מפה לרשימת שמות ולתיבת מידע */
  function mapWidget(box, list, far, o) {
    const mapEl = $('.map-box', box), info = $('.pl-info', box), chips = $('.pl-chips', box);
    const byN = {}; TB.MAP.places.forEach(p => { byN[p.n] = p; }); (far || []).forEach(p => { byN['>' + p.n] = p; });
    let zoom = 1;
    const render = () => { if (list.length) drawMap(mapEl, list, Object.assign({}, o, { zoom })); };
    const pick = (key, scroll) => {
      const p = byN[key]; if (!p) return;
      info.innerHTML = placeInfo(p, key[0] === '>'); info.hidden = false;
      $$('.on2', box).forEach(e => e.classList.remove('on2'));
      $$('[data-pl]', box).forEach(e => { if (e.dataset.pl === key) e.classList.add('on2'); });
      const d = mapEl.querySelector('.m-dot.on2'); if (d && scroll && zoom > 1) d.scrollIntoView({ block: 'nearest', inline: 'center' });
    };
    if (chips) chips.innerHTML = list.slice().sort((a, c) => a.n.localeCompare(c.n, 'he')).map(p => '<button type="button" class="pl-chip" data-pl="' + esc(p.n) + '">' + esc(p.n) + '</button>').join('') +
      (far && far.length ? '<span class="pl-far">מחוץ למפה:</span>' + far.map(p => '<button type="button" class="pl-chip far" data-pl="&gt;' + esc(p.n) + '">' + ARROW[p.dir] + ' ' + esc(p.n) + '</button>').join('') : '');
    box.onclick = e => {
      const z = e.target.closest('[data-zoom]'); if (z) { zoom = Math.max(1, Math.min(3, zoom + (+z.dataset.zoom))); render(); return; }
      const t = e.target.closest('[data-pl]'); if (t) pick(t.dataset.pl, !!t.closest('.pl-chips'));
    };
    render();
    return { render, pick };
  }
  const MAP_SHELL = z => '<div class="map-wrap">' + (z ? '<div class="map-zoom"><button type="button" data-zoom="1" aria-label="הגדלה">＋</button><button type="button" data-zoom="-1" aria-label="הקטנה">－</button></div>' : '') +
    '<div class="map-box"></div></div><div class="pl-info" hidden aria-live="polite"></div><div class="pl-chips"></div>';

  /* המפה של הפרק */
  function chapterMap(n) {
    const sec = $('#chMap'); if (!sec || !TB.MAP) return;
    let list = TB.MAP.places.filter(p => p.ch.indexOf(n) >= 0);
    const far = (TB.MAP.far || []).filter(p => p.ch.indexOf(n) >= 0);
    if (!list.length && !far.length) return;
    const inner = list.filter(inJlm), outer = list.filter(p => !inJlm(p) && p.n !== JLM);
    const JNOTE = '<p class="tiny">ירושלים של אז הייתה קטנה: עיר דוד, גבעה צרה מעל נחל קדרון, ומצפון לה הר הבית. הקו המקווקו מראה לאן העיר גדלה אחר כך.</p>';
    const onlyJ = inner.length && !outer.length, both = inner.length && outer.length;
    if (both) { list = list.filter(p => !inJlm(p)); if (!list.some(p => p.n === JLM)) { const j = TB.MAP.places.find(p => p.n === JLM); if (j) list.push(j); } }
    sec.innerHTML = '<h2>🗺️ המקומות של הפרק <span class="opt">רשות</span></h2><p class="muted">לחצי על נקודה או על שם כדי לקרוא על המקום. נקודה חלולה: זיהוי גיאוגרפי משוער.</p>' +
      '<div class="map-main">' + (onlyJ ? '<h3 class="map-h">🔍 ירושלים מקרוב</h3>' : '') + MAP_SHELL(false) + (onlyJ ? JNOTE : '') + '</div>' +
      (both ? '<div class="map-jl"><h3 class="map-h">🔍 ובתוך ירושלים, מקרוב</h3>' + MAP_SHELL(false) + JNOTE + '</div>' : '');
    sec.hidden = false;
    const jb = $('#mapJump'), nm = TB.MAP.places.filter(p => p.ch.indexOf(n) >= 0).map(p => p.n).concat(far.map(p => p.n));
    if (jb) { jb.innerHTML = '<span aria-hidden="true">🗺️</span><span><b>המקומות של הפרק במפה</b><small>' + esc(nm.slice(0, 4).join(' · ') + (nm.length > 4 ? ' ועוד ' + (nm.length - 4) : '')) + '</small></span><i aria-hidden="true">↓</i>';
      jb.hidden = false; jb.onclick = () => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    if (!list.length) { $('.map-wrap', sec).hidden = true; }
    mapWidget($('.map-main', sec), onlyJ ? inner : list, far, onlyJ ? { jlm: 1 } : {});
    if (both) mapWidget($('.map-jl', sec), inner, [], { jlm: 1 });
  }

  /* עמוד המפה המלאה */
  function viewMap() {
    if (!TB.MAP) return go('#/timeline');
    chrome('timeline', 'מפה');
    app.innerHTML = '<h1 class="page-h">המפה של ' + TB.BOOK_LONG + '</h1>' + tlSwitch('map') +
      '<section class="card" id="bigMap"><p class="muted">כל המקומות שבספר. לחצי על נקודה או על שם, והשתמשי ב־＋ כדי להתקרב.</p>' + MAP_SHELL(true) +
      '<p class="tiny">המקומות מסומנים לפי הזיהוי המקובל. נקודה חלולה היא זיהוי גיאוגרפי משוער (לא יודעים בוודאות איפה היה המקום), וכוכב הוא עיר בירה. התבליט צויר מנתוני גובה פתוחים (Terrain Tiles).</p></section>';
    const box = $('#bigMap'), list = TB.MAP.places.filter(p => !inJlm(p));
    mapWidget(box, list, TB.MAP.far, { full: true, all: true });
  }

  function tlSwitch(on) {
    if (!TB.WHO && !TB.MAP) return '';
    return '<nav class="seg" aria-label="תצוגה"><a href="#/timeline"' + (on === 'timeline' ? ' class="on" aria-current="page"' : '') + '>🧭 ציר הזמן</a>' +
      '<a href="#/who"' + (on === 'who' ? ' class="on" aria-current="page"' : '') + '>🌳 מי זה מי</a>' +
      (TB.MAP ? '<a href="#/map"' + (on === 'map' ? ' class="on" aria-current="page"' : '') + '>🗺️ מפה</a>' : '') + '</nav>';
  }

  /* ---------- מי זה מי: עץ משפחת המלכים והדמויות שבספר ---------- */
  /* תרשים הדורות: יהודה מול ישראל, שורה לכל מלך יהודה, ומתחת לכל מלך הדמויות של ימיו */
  function whoChart(W, chLink) {
    const T = TB.TL || {}, yr = { 'Jדוד': '40 שנה' }, len = { 'דוד': 40 };
    (T.united || []).concat(T.judah || []).forEach(k => { yr['J' + k.n] = k.y; len[k.n] = k.b - k.a; });
    (T.israel || []).forEach(k => { yr['I' + k.n] = k.y; });
    const jn = W.judah.map(k => k.n), ik = [];
    W.israel.forEach(g => g.kings.forEach((k, i) => ik.push({ k, first: i === 0, house: g.house })));
    const inn = ik.map(x => x.k.n), chips = {};
    W.people.forEach(p => (W.at[p.n] || []).forEach(a => {
      if (a[0] === 'X') { (chips.X = chips.X || []).push({ p }); return; }
      const names = a[0] === 'J' ? jn : inn, i = names.indexOf(a[1]), j = a[2] ? names.indexOf(a[2]) : i;
      for (let x = i; x >= 0 && x <= j; x++) (chips[a[0] + names[x]] = chips[a[0] + names[x]] || []).push({ p, cont: x > i });
    }));
    const chipH = l => (l && l.length ? '<div class="g-cs">' + l.map(c => '<button type="button" class="g-c g-' + c.p.g + (c.cont ? ' g-cont' : '') + '" data-see="' + esc(c.p.n) + '"' +
      (c.cont ? ' aria-label="' + esc(c.p.n) + ' (המשך)"' : '') + '>' + esc(c.p.n) + '</button>').join('') + '</div>' : '');
    const box = (side, k, tag) => '<div class="g-k ' + (side === 'J' ? 'j' : 'i') + (k.q ? ' q' : '') + '"' + (side === 'J' ? ' style="min-height:' + Math.round(54 + (len[k.n] || 0) * 1.5) + 'px"' : '') + '>' +
      (tag ? '<span class="g-new">' + tag + '</span>' : '') + '<div class="g-kh"><b>' + esc(k.n) + '</b>' + (yr[side + k.n] ? '<span class="g-y">' + esc(yr[side + k.n]) + '</span>' : '') + (k.ch ? chLink(k.ch) : '') + '</div>' +
      (k.rel ? '<small>' + esc(k.rel) + '</small>' : '') + chipH(chips[side + k.n]) + '</div>';
    const leg = WHO_G.slice(1).map(g => '<span><i class="g-' + g[0] + '"></i>' + g[1] + '</span>').join('');
    let h = '<section class="card" id="whoChart"><h2>🧭 תרשים הדורות: מי חי בימי מי</h2>' +
      '<p class="muted">מלמעלה למטה, לפי סדר הזמן. מימין מלכי יהודה, ומשמאל מלכי ישראל שהתחילו למלוך בימיהם. מתחת לכל מלך – הדמויות של ימיו. לחצי על שם כדי לקרוא עליו. שם במסגרת בלבד = הדמות ממשיכה מהמלך הקודם.</p>' +
      '<div class="g-legend">' + leg + '</div><div class="g-chart">';
    let split = false, fell = false;
    W.judah.forEach(k => {
      const united = k.n === 'דוד' || k.n === 'שלמה';
      if (united) { h += '<div class="g-row u"><div class="g-cell">' + box('J', k) + '</div></div>'; return; }
      if (!split) { split = true; h += '<div class="g-band">✂️ הממלכה מתפלגת</div><div class="g-row g-head"><b class="j">👑 יהודה</b><b class="i">🏰 ישראל</b></div>'; }
      const mine = ik.filter(x => W.sync[x.k.n] === k.n);
      let ih = mine.map(x => box('I', x.k, x.k.n === 'ירבעם' ? '' : x.first ? '⚔️ בית חדש' : '↓ ' + x.house)).join('');
      if (!fell && k.n === 'חזקיהו') { fell = true; ih = '<div class="g-fall">🚶 שומרון נכבשת, ועשרת השבטים גולים לאשור</div>'; }
      h += '<div class="g-row"><div class="g-cell j">' + box('J', k) + '</div><div class="g-cell i">' + ih + '</div></div>';
      (W.cross || []).filter(c => c.j === k.n).forEach(c => { h += '<div class="g-x">' + esc(c.t) + (c.ch ? ' ' + chLink(c.ch) : '') + '</div>'; });
    });
    h += '<div class="g-band dark">🔥 חורבן בית המקדש וגלות בבל</div>';
    if (chips.X) h += '<div class="g-row u"><div class="g-cell"><div class="g-k x"><div class="g-kh"><b>אחרי החורבן</b></div>' + chipH(chips.X) + '</div></div></div>';
    return h + '</div></section>';
  }

  const WHO_G = [['', 'כולם'], ['priest', 'כהנים'], ['prophet', 'נביאים'], ['official', 'שרים ואנשי חצר'], ['army', 'שרי צבא'], ['woman', 'נשים'], ['other', 'אחרים']];
  function viewWho() {
    const W = TB.WHO; if (!W) return go('#/timeline');
    chrome('timeline', 'מי זה מי');
    const chLink = n => (isOpen(n) ? '<a class="w-ch" href="#/p/' + n + '">' + TB.chShort(n) + '</a>' : '<span class="w-ch off">' + TB.chShort(n) + '</span>');
    let h = '<h1 class="page-h">מי זה מי</h1>' + tlSwitch('who');
    if (W.at) h += whoChart(W, chLink);

    h += '<section class="card"><h2>👑 בית דוד – מלכי יהודה</h2><p class="muted">מלך אחרי מלך, כמעט תמיד אב ובנו. כך נשמרה מלכות בית דוד בירושלים.</p><ol class="w-tree">';
    W.judah.forEach(k => {
      h += '<li class="' + (k.q ? 'q' : '') + '"><div class="w-node"><b>' + esc(k.n) + '</b>' + (k.rel ? '<span class="w-rel">' + esc(k.rel) + '</span>' : '') +
        (k.m ? '<span class="w-m">אימו: ' + esc(k.m) + '</span>' : '') + (k.x ? '<small>' + esc(k.x) + '</small>' : '') + (k.ch ? chLink(k.ch) : '') + '</div></li>';
    });
    h += '</ol></section>';

    h += '<section class="card"><h2>🏰 ממלכת ישראל – בית אחרי בית</h2><p class="muted">בממלכת ישראל המלוכה עברה ממשפחה למשפחה. כל מסגרת היא בית מלוכה אחד.</p>';
    W.israel.forEach(g => {
      h += '<div class="w-house"><h3>' + esc(g.house) + '</h3><div class="w-row">' + g.kings.map(k => '<div class="w-node is"><b>' + esc(k.n) + '</b>' +
        (k.rel ? '<span class="w-rel">' + esc(k.rel) + '</span>' : '') + (k.ch ? chLink(k.ch) : '') + '</div>').join('<i class="w-arr" aria-hidden="true">←</i>') + '</div>' +
        (g.end ? '<p class="w-end">' + esc(g.end) + '</p>' : '') + '</div>';
    });
    h += '</section>';

    if (W.links && W.links.length) {
      h += '<section class="card"><h2>🔗 קשרים שכדאי להכיר</h2><ul class="w-links">' + W.links.map(l => '<li><b>' + esc(l.t) + '</b><span>' + esc(l.b) + '</span>' + (l.ch ? chLink(l.ch) : '') + '</li>').join('') + '</ul></section>';
    }

    const used = {}; W.people.forEach(p => { used[p.g] = 1; });
    h += '<section class="card" id="whoList"><h2>🔎 הדמויות שבספר</h2><p class="muted">כהנים, נביאים, שרים ועוד. לחצי על שם קשור כדי לקפוץ אליו.</p>' +
      '<input id="whoQ" class="w-q" type="search" placeholder="חיפוש שם…" aria-label="חיפוש שם" autocomplete="off">' +
      '<div class="w-filter" role="group" aria-label="סינון">' + WHO_G.filter(g => !g[0] || used[g[0]]).map((g, i) => '<button type="button" class="chip' + (i ? '' : ' on') + '" data-g="' + g[0] + '">' + g[1] + '</button>').join('') + '</div><div id="whoPeople"></div></section>';
    app.innerHTML = h;

    const gName = {}; WHO_G.forEach(g => { gName[g[0]] = g[1]; });
    const idOf = {}; W.people.forEach((p, i) => { idOf[p.n] = 'who' + i; });
    let grp = '', q = '';
    const draw = () => {
      const list = W.people.filter(p => (!grp || p.g === grp) && (!q || (p.n + ' ' + p.role).indexOf(q) >= 0));
      $('#whoPeople').innerHTML = list.length ? list.map(p => '<article class="w-p g-' + p.g + '" id="' + idOf[p.n] + '"><header><b>' + esc(p.n) + '</b><span>' + esc(p.role) + '</span></header>' +
        (p.days ? '<p class="w-days">' + esc(p.days) + '</p>' : '') + '<p>' + esc(p.b) + '</p>' +
        (p.fam ? '<p class="w-fam">👪 ' + esc(p.fam) + '</p>' : '') + (p.hz ? '<p class="w-hz">📚 ' + esc(p.hz) + '</p>' : '') +
        '<footer>' + (p.see || []).filter(n => idOf[n]).map(n => '<button type="button" class="w-see" data-see="' + esc(n) + '">' + esc(n) + ' ←</button>').join('') +
        (p.ch || []).slice(0, 6).map(chLink).join('') + '</footer></article>').join('') : '<p class="muted">לא מצאנו שם כזה.</p>';
    };
    draw();
    $('#whoQ').oninput = e => { q = e.target.value.trim(); back = []; draw(); };
    $$('.w-filter .chip').forEach(b => { b.onclick = () => { grp = b.dataset.g; back = []; $$('.w-filter .chip').forEach(x => x.classList.toggle('on', x === b)); draw(); }; });
    /* קפיצה לדמות: הכרטיס נשאר מודגש, ובסופו כפתור שמחזיר למקום שממנו באנו (גם אחרי כמה קפיצות ברצף) */
    let back = [];
    const glide = (el, y) => {
      const to = el ? el.getBoundingClientRect().top + window.scrollY - Math.max(80, (window.innerHeight - el.offsetHeight) / 2) : y;
      window.scrollTo({ top: Math.max(0, to), behavior: Math.abs(to - window.scrollY) > 1500 ? 'instant' : 'smooth' });
    };
    const blink = el => { if (!el) return; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 3000); };
    const setHit = el => {
      $$('.w-p.hit').forEach(x => { x.classList.remove('hit'); const r = x.querySelector('.w-back'); if (r) x.removeChild(r); });
      if (!el) return;
      el.classList.add('hit');
      if (back.length) { const r = document.createElement('button'); r.type = 'button'; r.className = 'w-back'; r.textContent = '↩ חזרה למקום שהייתי'; el.appendChild(r); }
    };
    const jump = e => {
      if (e.target.closest('.w-back')) {
        const s = back.pop(); if (!s) return;
        const card = s.card ? document.getElementById(s.card) : null;
        setHit(card && back.length ? card : null);
        if (card) { glide(card); blink(card); } else { glide(null, s.y); blink(s.el && s.el.isConnected ? s.el : null); }
        return;
      }
      const b = e.target.closest('[data-see]'); if (!b) return;
      const from = b.closest('.w-p'), fromId = from ? from.id : '', y = window.scrollY;
      if (grp || q) { grp = ''; q = ''; $('#whoQ').value = ''; $$('.w-filter .chip').forEach((x, i) => x.classList.toggle('on', !i)); draw(); }
      const el = document.getElementById(idOf[b.dataset.see]); if (!el) return;
      back.push({ y, card: fromId, el: b });
      setHit(el); glide(el);
    };
    $('#whoPeople').onclick = jump; if ($('#whoChart')) $('#whoChart').onclick = jump;
  }

  function viewTimeline() {
    chrome('timeline', 'ציר הזמן');
    const cur = nextChapter() || Math.min(N, openUpTo());
    const curEra = TB.eraOf(cur);
    let h = '<h1 class="page-h">ציר הזמן</h1>' + tlSwitch('timeline') + (TB.TL ? '<section class="card kt-card" id="ktCard"></section>' : '') +
      '<section class="card"><h2>התמונה הגדולה של התנ"ך</h2><ol class="bigtl">';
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
    if (TB.TL) kingsTimeline($('#ktCard'), cur);
  }

  /* ----- ציר הזמן המפורט: מלכים, נביאים והעולם, זה מול זה ----- */
  function kingsTimeline(box, cur) {
    const T = TB.TL, PX = 5.2, GAP = 3;
    const need = k => Math.max(50, (k.s || k.n).length * 9.5 + 22);
    /* ציר "נמתח": כל מלך מקבל רוחב שמספיק לשמו, גם אם מלך שבוע */
    const kings = T.united.concat(T.judah, T.israel);
    const pts = Array.from(new Set([T.from, T.to].concat(...kings.map(k => [k.a, k.b])))).sort((a, b) => a - b);
    const w = pts.slice(1).map((p, i) => (p - pts[i]) * PX);
    for (let pass = 0; pass < 3; pass++) kings.forEach(k => {
      const ix = []; pts.forEach((p, i) => { if (i < w.length && p >= k.a - 1e-9 && pts[i + 1] <= k.b + 1e-9) ix.push(i); });
      const sum = ix.reduce((t, i) => t + w[i], 0), lack = need(k) + GAP - sum;
      if (lack > 0 && ix.length) ix.forEach(i => { w[i] += lack / ix.length; });
    });
    const cum = [0]; w.forEach(v => cum.push(cum[cum.length - 1] + v));
    const X = t => {
      t = Math.max(T.from, Math.min(T.to, t));
      let i = 0; while (i < pts.length - 2 && pts[i + 1] <= t) i++;
      return cum[i] + (t - pts[i]) / (pts[i + 1] - pts[i]) * w[i];
    };
    const W = Math.ceil(cum[cum.length - 1]);

    /* שורות: פריטים שחופפים בזמן מסודרים זה מתחת לזה */
    function rows(list, minW) {
      const ends = [];
      return list.slice().sort((a, b) => a.a - b.a).map(k => {
        const x = X(k.a), ww = Math.max(X(k.b) - x, minW(k));
        let r = ends.findIndex(e => e <= x - 4); if (r < 0) r = ends.length;
        ends[r] = x + ww;
        return { k, x, w: ww, r };
      });
    }
    const pr = rows(T.prophets, k => (k.s || k.n).length * 8.6 + 20);
    const wr = rows(T.world, k => (k.s || k.n).length * 8.2 + 34);
    const nRows = a => a.reduce((m, o) => Math.max(m, o.r + 1), 1);
    /* אירועים: תווית ממורכזת מעל הקו; תוויות קרובות יורדות לשורה פנויה מתחת */
    const evEnd = [], evRow = T.events.map(e => {
      const x = X(e.at), half = (e.n.length * 7.4 + 40) / 2;
      let r = 0; while (evEnd[r] != null && evEnd[r] > x - half - 6) r++;
      evEnd[r] = x + half; return r;
    });
    const H_EV = 6 + evEnd.length * 26, H_K = 48, H_P = 30, H_W = 30;
    const nP = nRows(pr), nW = nRows(wr);
    const yJ = H_EV, yI = yJ + H_K, yP = yI + H_K + 6, yW = yP + nP * H_P + 6, H = yW + nW * H_W + 26;

    const all = [];
    const add = (k, kind) => { all.push({ k, kind }); return all.length - 1; };
    const GOOD = "עשה הישר בעיני ה'", BAD = "עשה הרע בעיני ה'";
    const rate = k => (k.r === 'g' ? '<i class="kt-r g">✓</i>' : k.r === 'b' ? '<i class="kt-r b">✗</i>' : k.r === 'm' ? '<i class="kt-r m">±</i>' : '');
    const bar = (k, kind, x, ww, y, hh) => '<button type="button" class="kt-b ' + kind + '" data-i="' + add(k, kind) + '" style="right:' + x.toFixed(1) + 'px;width:' + (ww - GAP).toFixed(1) + 'px;top:' + y + 'px;height:' + (hh - 4) + 'px">' +
      '<b>' + esc(k.s || k.n) + '</b>' + (k.y && ww > need(k) + 6 ? '<small>' + esc(k.y) + '</small>' : '') + rate(k) + '</button>';
    let h = '';
    T.events.forEach((e, ei) => {
      const x = X(e.at), r = evRow[ei];
      h += '<i class="kt-line" style="right:' + x.toFixed(1) + 'px;top:' + (26 + r * 26) + 'px"></i><button type="button" class="kt-ev" data-i="' + add(e, 'ev') + '" style="right:' + x.toFixed(1) + 'px;top:' + (2 + r * 26) + 'px">' +
        '<b><span aria-hidden="true">' + e.i + '</span> ' + esc(e.n) + '</b></button>';
    });
    T.united.forEach(k => { h += bar(k, 'un', X(k.a), X(k.b) - X(k.a), yJ, H_K * 2); });
    T.judah.forEach(k => { h += bar(k, 'ju', X(k.a), X(k.b) - X(k.a), yJ, H_K); });
    T.israel.forEach(k => { h += bar(k, 'is', X(k.a), X(k.b) - X(k.a), yI, H_K); });
    pr.forEach(o => { h += bar(o.k, 'pr', o.x, o.w + GAP, yP + o.r * H_P, H_P); });
    wr.forEach(o => { h += bar(o.k, 'wo' + (o.k.app ? ' app' : ''), o.x, o.w + GAP, yW + o.r * H_W, H_W); });
    const xh = X(T.chAt[cur] != null ? T.chAt[cur] : T.from);
    h += '<i class="kt-here" style="right:' + xh.toFixed(1) + 'px"><em>אנחנו כאן</em></i>';
    /* אחרי גלות עשרת השבטים שורת ישראל ריקה */
    h += '<span class="kt-gone" style="right:' + (X(260) + 10).toFixed(1) + 'px;top:' + (yI + 12) + 'px">ממלכת ישראל גלתה</span>';

    const lab = (t, y, hh, cls) => '<span class="' + (cls || '') + '" style="top:' + y + 'px;height:' + hh + 'px">' + t + '</span>';
    box.innerHTML = '<h2>מי חי מתי? מלכים, נביאים והעולם</h2>' +
      '<p class="muted">גררי את הציר הצידה, ולחצי על כל שם כדי לקרוא עליו. למעלה מלכי יהודה, ומתחתם מלכי ישראל באותן שנים.</p>' +
      '<div class="kt"><div class="kt-labs" style="height:' + H + 'px" aria-hidden="true">' +
        lab('אירועים', 0, H_EV) + lab('יהודה', yJ, H_K, 'ju') + lab('ישראל', yI, H_K, 'is') + lab('נביאים', yP, nP * H_P, 'pr') + lab('בעולם', yW, nW * H_W, 'wo') + '</div>' +
      '<div class="kt-scroll" id="ktScroll" tabindex="0" aria-label="ציר הזמן של ספר מלכים"><div class="kt-in" style="width:' + W + 'px;height:' + H + 'px">' + h + '</div></div></div>' +
      '<p class="kt-leg"><span><i class="kt-r g">✓</i> ' + GOOD + '</span><span><i class="kt-r b">✗</i> ' + BAD + '</span><span><i class="kt-r m">±</i> גם וגם</span></p>' +
      '<div class="kt-info" id="ktInfo" aria-live="polite"><p class="muted">👆 לחצי על מלך, נביא או אירוע בציר.</p></div>' +
      '<p class="tiny">הציר בנוי לפי שנות המלוכה שכתובות בספר מלכים. הוא נועד להתמצאות, ואינו לוח שנים מדויק.</p>';

    const sc = $('#ktScroll'), info = $('#ktInfo');
    const center = x => { const v = Math.max(0, x - sc.clientWidth / 2); sc.scrollLeft = -v; if (v > 0 && sc.scrollLeft === 0) sc.scrollLeft = sc.scrollWidth - sc.clientWidth - v; };
    center(xh);
    const KIND = { un: 'מלך על כל ישראל', ju: 'מלך יהודה', is: 'מלך ישראל', pr: 'נביא', wo: 'בעולם', ev: 'אירוע' };
    box.onclick = e => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      const o = all[+b.dataset.i], k = o.k, kind = o.kind.split(' ')[0];
      box.querySelectorAll('.on').forEach(x => x.classList.remove('on')); b.classList.add('on');
      let t = '<p class="kt-kind ' + kind + '">' + (kind === 'wo' && k.w ? 'בעולם · ' + esc(k.w) : k.n === 'עתליה' ? 'מלכה ביהודה' : k.n === 'חולדה' ? 'נביאה' : KIND[kind]) + '</p><h3>' + (k.i ? k.i + ' ' : '') + esc(k.n) + '</h3>';
      if (k.y) t += '<p class="kt-y">' + (k.n === 'עתליה' ? 'מלכה ' : 'מלך ') + esc(k.y) + (k.r === 'g' ? ' · ' + GOOD : k.r === 'b' ? ' · ' + BAD : '') + '</p>';
      if (k.d) t += '<p>' + esc(k.d) + '</p>';
      if (k.ch) t += isOpen(k.ch) ? '<a class="btn soft" href="#/p/' + k.ch + '">' + emo(k.ch) + ' ' + chName(k.ch) + ': ' + esc(title(k.ch)) + ' ←</a>'
        : '<p class="tiny">🔒 ' + chName(k.ch) + ' ייפתח בשבוע ' + weekOf(k.ch) + ' של החוג.</p>';
      info.innerHTML = t;
    };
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
      '<div class="stats s4"><div><b>' + dc + '</b><span>פרקים שקראתי</span></div><div><b>' + pracCount() + '</b><span>פרקים שתרגלתי</span></div><div><b>' + starCount() + '</b><span>כוכבים</span></div><div><b>' + (me.wins || 0) + '</b><span>ניצחונות</span></div></div>' +
      (me.demo ? '<div class="code-box"><span>מצב הדגמה</span><small>אורחת: אין קוד אישי, ושום דבר לא נשמר אחרי שסוגרים את הלשונית.</small></div></section>'
        : '<div class="code-box"><span>הקוד האישי שלי</span><b>' + esc(me.code) + '</b><small>' +
      (SYNC ? 'כדאי לרשום את הקוד – איתו אפשר להמשיך גם ממכשיר אחר.' : 'זה הקוד שלך בחוג.') + '</small></div></section>') +
      '<section class="card"><h2>אלבום המדבקות <small>' + dc + ' מתוך ' + N + '</small></h2>' +
      '<p class="tiny">מדבקה מקבלים על פרק שקראת או האזנת לכולו. ✨ מסמן פרק שגם ענית על השאלות שלו.</p><div class="album">';
    for (let n = 1; n <= N; n++) {
      if (TB.PARTS.length > 1) TB.PARTS.forEach(p => { if (p.from === n) h += '<h3 class="alb-part">' + p.name + '</h3>'; });
      h += me.done[n]
        ? '<a class="st got" href="#/p/' + n + '" title="' + chName(n) + ' – ' + esc(title(n)) + '"><span>' + emo(n) + '</span><small>' + TB.chNum(n) + (me.stars[n] != null ? ' ✨' : '') + '</small></a>'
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
    $('#switchUser').onclick = () => { if (me.demo) { endDemo(); go('#/'); return; } aStop(); me = null; LS.set('tb_current', ''); go('#/'); };
  }

  /* ----- עמוד המורה ----- */
  let teacherIn = false, teacherCode = '';
  /* פרטיות בהקרנה: הקודים האישיים מוסתרים כברירת מחדל, ואפשר להסתיר גם את השמות */
  let tCodes = false, tNoNames = false, tLast = null;
  const tName = (name, i) => (tNoNames ? 'תלמידה ' + (i + 1) : esc(name));
  const tCode = code => (tCodes ? esc(code) : '<span class="hid" aria-label="הקוד מוסתר">••••</span>');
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
      teacherIn = false; teacherCode = ''; tLast = null;
      SS.del('tb_teacher');
      viewTeacher(); return;
    }
    if (!j || !j.ok) { box.innerHTML = '<p class="muted">' + (j && j.locked ? 'היו יותר מדי ניסיונות עם קוד שגוי. הרשימה תיפתח שוב בעוד שעה.' : 'קוד המורה לא התקבל בשרת.') + '</p>'; return; }
    tLast = j.students || [];
    cloudRender();
  }
  function cloudRender() {
    const box = $('#cloudList'), list = tLast;
    if (!box || !list) return;
    if (!list.length) { box.innerHTML = '<p class="muted">עוד אין תלמידות רשומות. ברגע שבת תכתוב את שמה באתר – היא תופיע כאן.</p>'; return; }
    const fmtD = v => { const d = new Date(v); return isNaN(d) ? '' : hebDate(d); };
    const inR = n => n >= 1 && n <= N;
    box.innerHTML = '<p class="muted">' + (list.length === 1 ? 'תלמידה אחת רשומה' : list.length + ' תלמידות רשומות') + '. הנתונים הם של ' + TB.BOOK_LONG + '. ' +
      '<b>קראה / האזינה</b>: התלמידה סימנה בעצמה שסיימה את כל הפרק. <b>תרגלה</b>: ענתה על שלוש השאלות. הסימון אינו הוכחה להבנה.</p>' +
      '<div class="tbl"><table><thead><tr><th>שם</th><th>קוד אישי</th><th>קראה / האזינה</th><th>תרגלה</th><th>כוכבים</th><th>הפרק האחרון</th><th>פעילות אחרונה</th><th></th></tr></thead><tbody>' +
      list.map((st, i) => {
        const b = (st.books || {})[BK] || {};
        const done = Object.keys(b).filter(n => b[n] && b[n].d).map(Number).filter(inR).sort((x, y) => x - y);
        const prac = Object.keys(b).filter(n => b[n] && typeof b[n].s === 'number').map(Number).filter(inR);
        const stars = Object.keys(b).reduce((a, n) => a + ((b[n] && b[n].s) || 0), 0);
        return '<tr><td><b>' + tName(st.name, i) + '</b></td><td>' + tCode(st.code) + '</td><td>' + done.length + ' מתוך ' + N + '</td><td>' + prac.length + ' מתוך ' + N + '</td><td>' + stars + '</td><td>' +
          (done.length ? chShort(done[done.length - 1]) : '–') + '</td><td>' + fmtD(st.seen) + '</td>' +
          '<td><button type="button" class="btn soft" data-cdel="' + i + '">מחיקה</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    $$('[data-cdel]', box).forEach(b => {
      b.onclick = async () => {
        const i = +b.dataset.cdel, st = list[i];
        if (!st) return;
        const label = (tNoNames ? 'תלמידה ' + (i + 1) : st.name) + (tCodes ? ' (' + st.code + ')' : '');
        if (!window.confirm('למחוק את ' + label + ' מהרשימה?\nהשם וההתקדמות שלה יימחקו מהענן. אי אפשר לבטל.')) return;
        b.disabled = true;
        try { await rpc('tb_teacher_remove', { p_teacher: teacherCode, p_code: st.code }); toast('התלמידה נמחקה מהרשימה'); }
        catch (e) { toast('לא הצלחנו למחוק כרגע'); }
        cloudList();
      };
    });
  }
  /* באותה לשונית זוכרים שהמורה כבר נכנס */
  function teacherRestore() {
    if (teacherIn || !CLOUD) return;
    let sv = '';
    sv = SS.get('tb_teacher');
    if (sv) { teacherIn = true; teacherCode = sv; }
  }

  /* ----- מסך המפגש השבועי: שקפים גדולים להקרנה בכיתה ----- */
  const meetScore = [0, 0];
  async function viewMeet(w) {
    teacherRestore();
    if (!teacherIn) { location.hash = '#/teacher'; return; }
    const weeks = Math.ceil(N / PER);
    w = Math.max(1, Math.min(weeks, w));
    const a = (w - 1) * PER + 1, b = Math.min(N, w * PER), chs = range(a, b);
    const nx = b < N ? range(b + 1, Math.min(N, b + PER)) : [];
    const M = (TB.MEET && TB.MEET[w]) || {};
    document.body.classList.add('meeting');
    document.title = 'מפגש שבוע ' + w + ' · תנ"ך בנועם';
    app.innerHTML = '<section class="card center"><p class="lead">מכין את מסך המפגש…</p></section>';
    const xs = await Promise.all(chs.map(loadX)), hs = await Promise.all(chs.map(loadH));
    if (location.hash.replace(/^#\/?/, '') !== 'meet/' + w && location.hash.replace(/^#\/?/, '') !== 'meet') return;

    const S = [];   // השקפים
    const chip = n => '<span class="m-chip"><i aria-hidden="true">' + emo(n) + '</i><b>' + chShort(n) + '</b><small>' + esc(title(n)) + '</small></span>';
    S.push('<p class="m-kick">תנ"ך בנועם · מפגש שבוע ' + w + '</p><h1>' + (TB.part(a) === TB.part(b) ? TB.part(a) + ' · פרקים ' + TB.chNum(a) + '–' + TB.chNum(b) : TB.rangeName(a, b)) + '</h1><div class="m-chips">' + chs.map(chip).join('') + '</div>');
    /* מה קרה בפרקים */
    S.push('<p class="m-kick">נזכרות יחד</p><h2>מה קרה בארבעת הפרקים?</h2><div class="m-recap">' + chs.map((n, i) =>
      '<div><h3><span aria-hidden="true">' + emo(n) + '</span> ' + chShort(n) + ' · ' + esc(title(n)) + '</h3><ul>' +
      ((xs[i] && xs[i].s) || []).map(t => '<li>' + esc(t[1]) + '</li>').join('') + '</ul></div>').join('') + '</div>' +
      '<p class="m-tip">מי מספרת במשפט אחד מה קרה בכל פרק?</p>');
    /* חידון קבוצתי: שתי שאלות מכל פרק */
    const qs = [];
    chs.forEach(n => (TB.Q[n] || []).slice(0, 2).forEach(q => qs.push({ n, q: q[0], right: q[1], opts: shuffle(q.slice(1)) })));
    qs.forEach((q, i) => S.push('<p class="m-kick">חידון קבוצתי · שאלה ' + (i + 1) + ' מתוך ' + qs.length + ' · ' + chShort(q.n) + '</p><h2>' + esc(q.q) + '</h2>' +
      '<div class="m-opts">' + q.opts.map(o => '<button type="button" class="m-opt" data-ok="' + (o === q.right ? 1 : 0) + '">' + esc(o) + '</button>').join('') + '</div>'));
    /* מי אמר למי */
    const quotes = (TB.QUOTES || []).filter(q => q.ch >= a && q.ch <= b).slice(0, 3);
    quotes.forEach((q, i) => S.push('<p class="m-kick">מי אמר? · ' + (i + 1) + ' מתוך ' + quotes.length + '</p><blockquote class="m-quote">״' + esc(q.t) + '״</blockquote>' +
      '<div class="m-reveal"><button type="button" class="btn gold" data-reveal>מי אמר את זה?</button><p hidden><b>' + esc(q.who) + '</b> <span class="muted">(' + chShort(q.ch) + ')</span></p></div>'));
    /* הסיפור לעומק */
    if (M.deep) S.push('<p class="m-kick">הסיפור של השבוע · ' + chShort(M.deep.ch) + '</p><h2><span aria-hidden="true">' + emo(M.deep.ch) + '</span> ' + esc(M.deep.t) + '</h2>' +
      '<ol class="m-qs">' + M.deep.q.map(t => '<li>' + esc(t) + '</li>').join('') + '</ol>' +
      '<p class="m-tip"><a href="#/p/' + M.deep.ch + '" target="_blank" rel="noopener">לפתיחת הפרק בלשונית חדשה ↗</a></p>');
    /* הידעת */
    const facts = [];
    chs.forEach((n, i) => { const it = (hs[i] || []).find(x => x.k !== 'talk'); if (it) facts.push({ n, it }); });
    if (facts.length) S.push('<p class="m-kick">העשרה</p><h2>הידעת?</h2><div class="m-facts">' + facts.map(f =>
      '<details><summary><span aria-hidden="true">' + esc(f.it.i || '💡') + '</span> ' + esc(f.it.t) + ' <small>' + chShort(f.n) + '</small></summary><p>' + esc(f.it.b) + '</p></details>').join('') + '</div>');
    /* לדבר על זה */
    const tk = M.deep ? (hs[chs.indexOf(M.deep.ch)] || []).find(x => x.k === 'talk') : (hs.find(h => h) || []).find(x => x.k === 'talk');
    if (tk) S.push('<p class="m-kick">לדבר על זה</p><h2 class="m-talk">' + esc(tk.b) + '</h2>');
    /* פעילות */
    if (M.act) S.push('<p class="m-kick">פעילות</p><h2>🎭 ' + esc(M.act.t) + '</h2><p class="m-big">' + esc(M.act.b) + '</p>' + (M.act.m ? '<p class="m-tip">מה צריך: ' + esc(M.act.m) + '</p>' : ''));
    /* בשבוע הבא */
    if (nx.length) S.push('<p class="m-kick">בשבוע הבא · ' + TB.rangeName(nx[0], nx[nx.length - 1]) + '</p>' +
      (M.next ? '<h2 class="m-hook">' + esc(M.next.hook) + '</h2>' : '<h2>ומה מחכה לנו בשבוע הבא?</h2>') + '<div class="m-chips">' + nx.map(chip).join('') + '</div>' +
      (M.next && M.next.words ? '<div class="m-words">' + M.next.words.map(x => '<span><b>' + esc(x[0]) + '</b> ' + esc(x[1]) + '</span>').join('') + '</div>' : '') +
      (M.next && M.next.who ? '<p class="m-tip">נפגוש את: ' + esc(M.next.who) + '</p>' : ''));
    S.push('<p class="m-kick">עד המפגש הבא</p><h2>' + (nx.length ? 'מאזינות, קוראות ואוספות ' + nx.length + ' מדבקות חדשות' : 'סיימנו את ' + TB.BOOK_LONG + '. כל הכבוד!') + '</h2>' +
      '<p class="m-big">' + (nx.length ? 'באתר החוג נפתחים הפרקים של השבוע. מי שמסיימת פרק מקבלת מדבקה לאוסף.' : 'אפשר לחזור לכל פרק באתר, לשחק ולהשלים את אלבום המדבקות.') + '</p>' +
      '<p class="m-score-end">קבוצה א׳: <b id="mEndA"></b> · קבוצה ב׳: <b id="mEndB"></b></p>');

    meetRun(S);
  }

  /* מריץ רשימת שקפים על מסך המפגש */
  function meetRun(S, onShow) {
    let i = 0;
    app.innerHTML = '<div class="meet"><div class="m-top"><a class="m-x" href="#/teacher" aria-label="יציאה ממסך המפגש">✕ יציאה</a>' +
      '<div class="m-score"><button type="button" data-t="0">קבוצה א׳ <b></b></button><button type="button" data-t="1">קבוצה ב׳ <b></b></button></div>' +
      '<button type="button" class="m-full" id="mFull">⛶ מסך מלא</button></div>' +
      '<div class="m-slide" id="mSlide" aria-live="polite"></div>' +
      '<div class="m-nav"><button type="button" class="btn soft" id="mPrev">→ הקודם</button><span id="mPos"></span><button type="button" class="btn primary" id="mNext">הבא ←</button></div></div>';
    const sl = $('#mSlide');
    const score = () => { $$('.m-score button').forEach(bt => { bt.querySelector('b').textContent = meetScore[+bt.dataset.t]; }); const ea = $('#mEndA'); if (ea) { ea.textContent = meetScore[0]; $('#mEndB').textContent = meetScore[1]; } };
    function show(k) {
      i = Math.max(0, Math.min(S.length - 1, k));
      sl.innerHTML = '<div class="m-in">' + S[i] + '</div>'; sl.scrollTop = 0; sl.classList.remove('show-x');
      $('#mPos').textContent = (i + 1) + ' / ' + S.length;
      $('#mPrev').disabled = i === 0; $('#mNext').disabled = i === S.length - 1;
      score(); if (onShow) onShow(sl);
    }
    $('#mPrev').onclick = () => show(i - 1);
    $('#mNext').onclick = () => show(i + 1);
    $('#mFull').onclick = () => { const el = document.documentElement; if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen().catch(() => {}); };
    $$('.m-score button').forEach(bt => { bt.onclick = () => { meetScore[+bt.dataset.t]++; score(); }; bt.oncontextmenu = e => { e.preventDefault(); meetScore[+bt.dataset.t] = Math.max(0, meetScore[+bt.dataset.t] - 1); score(); }; });
    sl.onclick = e => {
      const o = e.target.closest('.m-opt');
      if (o) { const ok = o.dataset.ok === '1'; o.classList.add(ok ? 'ok' : 'no'); if (ok) { $$('.m-opt', sl).forEach(x => { x.disabled = true; }); party('⭐'); } return; }
      const r = e.target.closest('[data-reveal]');
      if (r) { r.hidden = true; r.nextElementSibling.hidden = false; return; }
      const x = e.target.closest('[data-x]'); if (x) { const on = sl.classList.toggle('show-x'); x.textContent = on ? '💡 להסתיר את ההסבר' : '💡 הסבר בעברית פשוטה'; return; }
      const c = e.target.closest('[data-camp]'); if (c) { c.classList.add('camp-' + c.dataset.camp); c.querySelector('em').hidden = false; }
    };
    if (meetKey) document.removeEventListener('keydown', meetKey);
    meetKey = e => {
      if (!document.body.classList.contains('meeting')) return;
      if (e.key === 'ArrowLeft' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); show(i + 1); }
      else if (e.key === 'ArrowRight' || e.key === 'PageUp') { e.preventDefault(); show(i - 1); }
    };
    document.addEventListener('keydown', meetKey);
    show(0);
  }

  /* מפגש הפתיחה: לפני שלמדו פרקים בבית. התוכן ב-TB.MEET_OPEN */
  async function viewMeetOpen() {
    teacherRestore();
    if (!teacherIn) { location.hash = '#/teacher'; return; }
    const O = TB.MEET_OPEN, sc = sched();
    const fmtC = d => d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
    document.body.classList.add('meeting');
    document.title = 'מפגש פתיחה · תנ"ך בנועם';
    app.innerHTML = '<section class="card center"><p class="lead">מכין את מסך המפגש…</p></section>';
    const tx = await loadText(1).catch(() => null), x = await loadX(1);
    if (location.hash.replace(/^#\/?/, '') !== 'meet/0') return;
    const S = [], chs = range(1, Math.min(N, PER));
    const chip = n => '<span class="m-chip"><i aria-hidden="true">' + emo(n) + '</i><b>' + chShort(n) + '</b><small>' + esc(title(n)) + '</small></span>';
    const verses = (a, b) => '<div class="m-verses">' + range(a, b).map(v => (tx && tx[v - 1] ? '<p><span class="vn">' + TB.heb(v).replace(/['"]/g, '') + '</span>' + esc(tx[v - 1]) + '</p>' +
      (x && x.e[v - 1] ? xpHtml(x.e[v - 1], 'm-xp') : '') : '')).join('') + '</div>' + (x ? '<button type="button" class="btn soft" data-x>💡 הסבר בעברית פשוטה</button>' : '');
    S.push('<p class="m-kick">תנ"ך בנועם · מפגש פתיחה</p><h1>' + esc(O.title) + '</h1><p class="m-big">' + esc(O.sub) + '</p>');
    if (TB.IMG_N) S.push('<p class="m-kick">תמונה אחת</p><img class="m-img" src="' + TB.IMG_DIR + '1.jpg" alt=""><ol class="m-qs">' + O.img.map(t => '<li>' + esc(t) + '</li>').join('') + '</ol>');
    S.push('<p class="m-kick">איפה אנחנו בתנ"ך?</p><ol class="m-bigtl">' + TB.BIG.map(b => '<li class="' + (b.era === 0 ? 'here' : b.past ? 'past' : '') + '"><b>' + esc(b.t) + '</b><small>' + esc(b.s) + '</small>' + (b.era === 0 ? '<em>אנחנו כאן</em>' : '') + '</li>').join('') + '</ol>' +
      '<p class="m-tip">' + esc(O.know) + '</p>');
    S.push('<p class="m-kick">הסיפור מתחיל · ' + chName(1) + '</p>' + O.bridge.map((t, i) => (i === O.bridge.length - 1 ? '<h2>' : '<p class="m-big">') + esc(t) + (i === O.bridge.length - 1 ? '</h2>' : '</p>')).join(''));
    O.parts.forEach((p, i) => {
      const kick = '<p class="m-kick">' + chShort(1) + ' · חלק ' + (i + 1) + ' מתוך ' + O.parts.length + (p.v ? ' · פסוקים ' + TB.heb(p.v[0]).replace(/['"]/g, '') + '–' + TB.heb(p.v[1]).replace(/['"]/g, '') : '') + '</p><h2>' + esc(p.t) + '</h2>';
      S.push(kick + (p.tell ? '<ul class="m-tell">' + p.tell.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') + (p.v ? verses(p.v[0], p.v[1]) : ''));
      if (p.shout) S.push('<p class="m-kick">כולן יחד</p><h1>📯 ' + esc(p.shout) + '</h1>');
      if (p.q) S.push('<p class="m-kick">עוצרות לחשוב</p><h2 class="m-talk">' + esc(p.q) + '</h2>');
    });
    const mp = TB.MAP && O.map ? TB.MAP.places.filter(p => O.map.places.indexOf(p.n) >= 0) : [];
    if (mp.length) S.push('<p class="m-kick">רגע של מפה · ירושלים מקרוב</p><h2>' + esc(O.map.t) + '</h2><div class="m-map" data-jmap></div><p class="m-big">' + esc(O.map.b) + '</p>');
    S.push('<p class="m-kick">משחק</p><h2>🏃‍♀️ מי במחנה של מי?</h2><p class="m-tip">רצות לצד הנכון של החדר. אחר כך לוחצים על השם כדי לבדוק.</p><div class="m-camps">' +
      O.camps.who.map(c => '<button type="button" class="m-camp" data-camp="' + c[2] + '"><b>' + esc(c[0]) + '</b><small>' + esc(c[1]) + '</small><em hidden>' + esc(c[2] === 'a' ? O.camps.a : O.camps.b) + '</em></button>').join('') + '</div>' +
      '<p class="m-tip">' + esc(O.camps.end) + '</p>');
    S.push('<p class="m-kick">ככה לומדות בבית</p><h2>פרק אחד, כעשר דקות</h2><div class="m-home">' + O.home.map(h => '<div><i aria-hidden="true">' + h[0] + '</i><b>' + esc(h[1]) + '</b></div>').join('') + '</div><p class="m-big">' + esc(O.code) + '</p>');
    const qs = (TB.Q[1] || []).slice(0, 3);
    qs.forEach((q, i) => S.push('<p class="m-kick">מנסות יחד · שאלה ' + (i + 1) + ' מתוך ' + qs.length + '</p><h2>' + esc(q[0]) + '</h2>' +
      '<div class="m-opts">' + shuffle(q.slice(1)).map(o => '<button type="button" class="m-opt" data-ok="' + (o === q[1] ? 1 : 0) + '">' + esc(o) + '</button>').join('') + '</div>'));
    S.push('<p class="m-kick">השבוע בבית · ' + TB.rangeName(chs[0], chs[chs.length - 1]) + '</p><div class="m-chips">' + chs.map(chip).join('') + '</div><ul class="m-tell">' +
      O.teasers.map(t => '<li><b>' + chShort(t[0]) + ':</b> ' + esc(t[1]) + '</li>').join('') + '</ul>');
    const nd = sc.preview ? null : new Date(sc.start.getTime() + WEEK_MS);
    S.push('<p class="m-kick">שאלה לקחת הביתה</p><h2 class="m-talk">' + esc(O.ask) + '</h2>' + (nd ? '<p class="m-big">נפגשות שוב ב' + hebDate(nd) + ' (' + fmtC(nd) + ')</p>' : ''));
    meetRun(S, sl => {
      const el = sl.querySelector('[data-jmap]'); if (!el) return;
      drawMap(el, mp, { jlm: 1, w: 380 }); const sv = el.querySelector('svg'); if (sv) { sv.style.width = '100%'; sv.style.height = 'auto'; }
    });
  }
  let meetKey = null;

  function viewTeacher(reuse) {
    chrome('', 'עמוד המורה');
    if (!teacherIn && CLOUD) {
      /* באותה לשונית לא מבקשים את הקוד שוב אחרי רענון; הרשימה תיטען רק אם השרת מאשר אותו */
      let sv = '';
      sv = SS.get('tb_teacher');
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
              SS.set('tb_teacher', v);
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
        ? '<li>🟢 החוג מתחיל ב־' + fmtD(sc.start) + '. כבר עכשיו פתוחים הפרקים ' + TB.rangeName(1, sc.open) + ', וכל יום ' + ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'][sc.start.getDay()] + ' נפתחים ' + PER + ' פרקים נוספים.</li>'
        : '<li>🟢 החוג התחיל ב־' + fmtD(sc.start) + '. עכשיו <b>שבוע ' + sc.week + '</b>, פתוחים הפרקים ' + TB.rangeName(1, sc.open) + '.</li>');
    h += CLOUD
      ? '<li>🟢 השמירה בענן פעילה – כל תלמידה נרשמת בשמה, ההתקדמות שלה נשמרת, ועם הקוד האישי היא ממשיכה מכל מכשיר.</li>'
      : CFG.SHEET_ENDPOINT
      ? '<li>🟢 גיליון ההתקדמות מחובר – כל סיום פרק נרשם בגיליון שלך ב-Google Sheets.</li>'
      : '<li>🟡 גיליון ההתקדמות עוד לא מחובר – בינתיים ההתקדמות נשמרת רק במכשיר של כל תלמידה.</li>';
    h += '<li>את ההגדרות משנים בקובץ <code>js/config.js</code> (תאריך פתיחה, שבועות חופשה).' + (CLOUD ? ' קוד המורה לא כתוב באתר – הוא שמור רק בשרת.' : '') + '</li>' +
      (CFG.PREVIEW_NOTE ? '<li>🧪 <b>גרסת בדיקה</b>: אין חיבור לענן, והנתונים כאן נפרדים מהאתר החי. קוד המורה כאן הוא קוד בדיקה בלבד.</li>' : '') + '</ul></section>';

    h += '<section class="card t-priv"><h2>🔒 פרטיות בהקרנה</h2><p class="muted">הקודים האישיים מוסתרים כברירת מחדל. לפני שמקרינים את העמוד הזה בכיתה אפשר להסתיר גם את השמות.</p>' +
      '<div class="row"><button type="button" class="btn soft" id="tCodes">' + (tCodes ? '🙈 הסתרת הקודים האישיים' : '👁 הצגת הקודים האישיים') + '</button>' +
      '<button type="button" class="btn soft" id="tNames">' + (tNoNames ? '👁 הצגת השמות' : '🙈 הסתרת השמות') + '</button>' +
      '<a class="btn soft" href="#/demo">🎬 מצב הדגמה (אורחת)</a></div>' +
      '<p class="tiny">מצב הדגמה: נכנסים לאתר כ"אורחת" בלי להירשם. מתאים להצגת האתר במפגש הראשון. שום דבר לא נרשם ולא נשלח לענן.</p></section>';

    if (CLOUD) h += '<section class="card"><h2>כל התלמידות</h2><div id="cloudList"><p class="muted">טוען את הרשימה…</p></div></section>';

    /* תלמידות שרשומות במכשיר הזה – אפשר להסיר שם שלא בשימוש */
    const devList = Object.keys(profiles).map(k => profiles[k]);
    h += '<section class="card"><h2>תלמידות במכשיר הזה</h2>';
    if (!devList.length) h += '<p class="muted">אין תלמידות רשומות במכשיר הזה.</p>';
    else h += '<p class="muted">הרשימה שמופיעה ב"מי לומדת עכשיו?" במכשיר הזה. הסרה מוחקת את השם ואת ההתקדמות שנשמרה כאן.</p><ul class="plain devlist">' +
      devList.map((p, i) => '<li><span><b>' + tName(p.name, i) + '</b> <small class="muted">' + tCode(p.code) + ' · קראה ' + Object.keys(p.done).length + ' · תרגלה ' + Object.keys(p.stars).length + '</small></span>' +
        '<button type="button" class="btn soft" data-del="' + esc(p.code) + '">הסרה</button></li>').join('') + '</ul>';
    h += '</section>';

    h += '<section class="card"><h2>לוח הפרקים של ' + TB.BOOK_LONG + ' – ' + PER + ' פרקים בשבוע</h2><div class="tbl"><table><thead><tr><th>שבוע</th>' + (sc.preview ? '' : '<th>מתחיל ב־</th>') + '<th>פרקים</th><th>נושאים</th><th>מפגש</th></tr></thead><tbody>';
    if (TB.MEET_OPEN) h += '<tr><td>פתיחה</td>' + (sc.preview ? '' : '<td>' + hebDate(sc.start) + ' <small class="muted">(' + fmtC(sc.start) + ')</small></td>') + '<td>' + chName(1) + '</td><td>מפגש פתיחה: מכירות את הספר ואת האתר, ולומדות יחד את הפרק הראשון</td><td><a class="btn soft m-go" href="#/meet/0">🖥️ מסך פתיחה</a></td></tr>';
    let cal = 0;
    for (let w = 1; (w - 1) * PER < N; w++) {
      const a = (w - 1) * PER + 1, b = Math.min(N, w * PER);
      let dt = '';
      if (!sc.preview) { while (sc.skip.has(cal)) cal++; const wd = new Date(sc.start.getTime() + cal * WEEK_MS); dt = '<td>' + hebDate(wd) + ' <small class="muted">(' + fmtC(wd) + ')</small></td>'; cal++; }
      h += '<tr' + (!sc.preview && w === sc.week ? ' class="now"' : '') + '><td>' + w + '</td>' + dt + '<td>' + TB.rangeName(a, b) + '</td><td>' + range(a, b).map(n => esc(title(n))).join(' · ') + '</td><td><a class="btn soft m-go" href="#/meet/' + w + '">🖥️ מסך מפגש</a></td></tr>';
    }
    h += '</tbody></table></div></section>';

    h += '<section class="card"><h2>כל השאלות והתשובות</h2><p class="muted">לבדיקה ולהכנת המפגש השבועי. התשובה הנכונה מודגשת.</p>';
    for (let n = 1; n <= N; n++) {
      h += '<details class="tq"><summary>' + chName(n) + ' – ' + esc(title(n)) + '</summary><ol>' +
        (TB.Q[n] || []).map((a, i) => {
          const X = ((TB.STUDY || {})[n] || {}).q, x = X && X[i];
          return '<li>' + (x ? '<small class="lb">' + Q_KIND_T[x.t] + '</small> ' : '') + esc(a[0]) + '<br><b>' + esc(a[1]) + '</b> <span class="muted">/ ' + esc(a[2]) + ' / ' + esc(a[3]) + (x ? ' · ' + vref(x.v[0], x.v[1]) : '') + '</span>' +
            (x ? '<br><span class="muted">רמז: ' + esc(x.h) + '</span>' : '') + '</li>';
        }).join('') + '</ol></details>';
    }
    app.innerHTML = h + '</section><p class="center"><a class="btn link" href="#/">חזרה לאתר</a></p>';
    if (CLOUD) { if (reuse && tLast) cloudRender(); else cloudList(); }
    $('#tCodes').onclick = () => { tCodes = !tCodes; viewTeacher(true); };
    $('#tNames').onclick = () => { tNoNames = !tNoNames; viewTeacher(true); };
    $$('[data-del]').forEach(b => {
      b.onclick = () => {
        const p = profiles[b.dataset.del];
        if (!p) return;
        if (!window.confirm('להסיר את ' + (tNoNames ? 'תלמידה ' + (devList.indexOf(p) + 1) : p.name) + ' מהמכשיר הזה?\nההתקדמות שלה שנשמרה במכשיר תימחק.')) return;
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
    document.body.classList.remove('meeting');
    if (a === 'teacher') viewTeacher();
    else if (a === 'meet') { if (b === '0' && TB.MEET_OPEN) viewMeetOpen(); else viewMeet(+b || 1); }
    else if (a === 'demo') { if (!(me && me.demo)) startDemo(); go('#/'); return; }
    else if (!me) viewWelcome();
    else if (a === 'p' && +b >= 1 && +b <= N && String(+b) === b) viewChapter(+b);
    else if (a === 'timeline') viewTimeline();
    else if (a === 'who') viewWho();
    else if (a === 'map') viewMap();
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
