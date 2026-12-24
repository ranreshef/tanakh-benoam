/**
 * תנ"ך בנועם – גיליון ההתקדמות של המורה (Google Apps Script)
 *
 * מה הקוד עושה:
 *   - כל פעם שתלמידה מסיימת פרק, האתר שולח לכאן שורה, והיא נרשמת בלשונית "יומן".
 *   - לכל ספר יש לשונית משלו (למשל "בנות – מלכים"), ובה שורה אחת לכל תלמידה:
 *     קוד, שם, ומה מצב כל פרק (✓ או מספר כוכבים).
 *   - תלמידה שעוברת מכשיר מקלידה את הקוד שלה, והאתר מקבל מכאן את ההתקדמות שלה.
 *
 * הוראות התקנה מפורטות נמצאות בקובץ README.md שבתיקייה הראשית.
 */

var LOG = 'יומן';
var FIRST_CH_COL = 6;   // העמודה של הפרק הראשון בלשונית של הספר

/* הספרים שהאתר מכיר. דיווח בלי שם ספר (מגרסה ישנה של האתר) נחשב לבראשית. */
var BOOKS = {
  gen:   { tab: 'בנות – בראשית', chapters: 50, label: function (i) { return i; } },
  kings: { tab: 'בנות – מלכים',  chapters: 47, label: function (i) { return i <= 22 ? 'מל"א ' + i : 'מל"ב ' + (i - 22); } }
};
function book_(key) { return BOOKS[key] ? key : 'gen'; }

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var d = JSON.parse(e.postData.contents);
    var code = clean_(d.code, 30), name = clean_(d.name, 40), event = clean_(d.event, 12);
    if (!code) return out_({ ok: false });
    var bk = book_(d.book), B = BOOKS[bk], CHAPTERS = B.chapters;
    var ch = parseInt(d.chapter, 10);
    var stars = (d.stars === '' || d.stars === null || d.stars === undefined) ? '' : Math.max(0, Math.min(3, parseInt(d.stars, 10) || 0));
    var now = new Date();
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    sheet_(ss, LOG, ['זמן', 'קוד', 'שם', 'אירוע', 'פרק', 'כוכבים', 'ספר']).appendRow([now, code, name, event, ch || '', stars, bk]);

    var sh = sheet_(ss, B.tab, header_(B));
    var row = findRow_(sh, code);
    if (!row) { sh.appendRow([code, name, now, now, 0]); row = sh.getLastRow(); }
    if (name) sh.getRange(row, 2).setValue(name);
    sh.getRange(row, 4).setValue(now);
    if (ch >= 1 && ch <= CHAPTERS) {
      var cell = sh.getRange(row, FIRST_CH_COL + ch - 1);
      var old = cell.getValue();
      if (stars !== '') cell.setValue(typeof old === 'number' ? Math.max(old, stars) : stars);
      else if (old === '') cell.setValue('✓');
    }
    var vals = sh.getRange(row, FIRST_CH_COL, 1, CHAPTERS).getValues()[0];
    var count = 0;
    for (var i = 0; i < vals.length; i++) if (vals[i] !== '') count++;
    sh.getRange(row, 5).setValue(count);
    return out_({ ok: true });
  } catch (err) {
    return out_({ ok: false });
  } finally {
    lock.releaseLock();
  }
}

/* שחזור התקדמות לפי קוד אישי */
function doGet(e) {
  var code = clean_((e && e.parameter && e.parameter.code) || '', 30);
  if (!code) return out_({ ok: true, service: 'tanakh-benoam' });
  var B = BOOKS[book_(e.parameter.book)], CHAPTERS = B.chapters;
  var sh = sheet_(SpreadsheetApp.getActiveSpreadsheet(), B.tab, header_(B));
  var row = findRow_(sh, code);
  if (!row) return out_({ ok: false });
  var name = sh.getRange(row, 2).getValue();
  var vals = sh.getRange(row, FIRST_CH_COL, 1, CHAPTERS).getValues()[0];
  var done = {};
  for (var i = 0; i < vals.length; i++) if (vals[i] !== '') done[i + 1] = (typeof vals[i] === 'number') ? vals[i] : true;
  return out_({ ok: true, name: String(name), done: done });
}

/* ---------- עזרים ---------- */
function header_(B) {
  var h = ['קוד', 'שם', 'הצטרפה', 'פעילות אחרונה', 'פרקים שהושלמו'];
  for (var i = 1; i <= B.chapters; i++) h.push(B.label(i));
  return h;
}
function sheet_(ss, name, header) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(header);
    sh.setFrozenRows(1);
    sh.setRightToLeft(true);
    sh.getRange(1, 1, 1, header.length).setFontWeight('bold');
  }
  return sh;
}
function findRow_(sh, code) {
  var last = sh.getLastRow();
  if (last < 2) return 0;
  var codes = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < codes.length; i++) if (String(codes[i][0]) === code) return i + 2;
  return 0;
}
function clean_(v, max) {
  /* מסירים תווים שיכולים להפוך לנוסחה בגיליון */
  return String(v == null ? '' : v).replace(/^[=+@\t\r]+/, '').trim().slice(0, max);
}
function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
