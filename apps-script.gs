// ── Backend สำหรับ ShiftScheduler (วางใน Google Sheet → ส่วนขยาย → Apps Script) ──
// Deploy: Deploy → Manage deployments → ✏️ → Version: New version → Deploy
// ตั้ง Execute as: Me · Who has access: Anyone · URL (…/exec) ใส่ใน js/config.js
//
// เก็บข้อมูลแบบ "แยกหมวดคนละแถว" ในชีต DATA (key→value) + STAFF (1 แถว/คน) + SWAPS (การแลก) — ไม่มีชีตอ่านง่ายแล้ว
//   client บันทึกเฉพาะส่วนที่แก้ (sections/staff diff) → ลด payload มหาศาล · อ่านทีเดียวประกอบกลับเป็นก้อนเดิม (เว็บทำงานเหมือนเดิม)

// หมวดข้อมูล (เก็บใน DATA คนละแถว key→value) · field ไหนอยู่หมวดไหน — ต้องตรงกับฝั่ง client (state-manager)
var SECTIONS = ['meta', 'settings', 'schedules', 'pubsched', 'leaves', 'locks', 'backoffice'];
var SECTION_FIELDS = {
  meta: ['year', 'month', 'published', 'publishedAt', 'publishedPos', 'splitFlip', 'activeDraft', 'adminPass', 'unit', 'sheetUrl', 'autoSync'],
  settings: ['markers', 'positions', 'workplaces', 'splits', 'boMarkers', 'customHolidays', 'reportRates', 'reportMarks', 'reportForm'],
  schedules: ['schedules'],
  pubsched: ['publishedSchedules'],
  leaves: ['leaves', 'leaveOrder'],
  locks: ['locks'],
  backoffice: ['backoffice']
};
var CH = 45000;   // ≤45000 ตัวอักษร/เซลล์ (ต่ำกว่าลิมิต Google Sheet 50000) — ค่าใหญ่ chunk หลายแถว key เดียวกัน

function doPost(e) {
  var lock = LockService.getDocumentLock();
  try { lock.waitLock(25000); } catch (le) { return json_({ ok: false, error: 'ระบบกำลังบันทึกของผู้อื่น กรุณาลองใหม่' }); }
  try {
    var body = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (body.action === 'saveData' || body.action === 'publish') {
      ensureSectioned_(ss);   // ฟอร์แมตเก่า (blob) → แปลงเป็นแยกหมวดครั้งเดียว
      cleanupSheets_(ss);     // ลบชีตที่ไม่ใช้ (idempotent — ครั้งแรกลบ ครั้งต่อไปไม่มีอะไรลบ)
      if (body.data) {        // full fallback (บันทึกครั้งแรก/ไม่มี baseline) — เขียนทั้งชุด
        var d = body.data; d.swapLog = null; d.swapOverlay = null; d.staffBoard = null;
        migrateBadKeys_(d);
        setData_(ss, d);
      } else {                // partial — เขียนเฉพาะหมวด/คนที่แก้
        applyPartial_(ss, body);
      }
      if (body.action === 'publish' && body.swapReset && body.swapReset.ym && body.swapReset.staffIds)
        clearSwapOverlay_(ss, body.swapReset.ym, body.swapReset.staffIds);
      return json_({ ok: true });
    }

    if (body.action === 'swap') {   // การแลกเวรของ staff → SWAPS แถวเดียว/คน/เดือน (เร็ว ไม่แตะ DATA)
      var swYm = normYm_(body.ym);
      // รับเฉพาะการแลกบนตารางที่เผยแพร่ "รอบล่าสุด" ของกลุ่ม — เครื่องที่เปิดค้างตั้งแต่ก่อนเผยแพร่/ก่อนเผยแพร่ซ้ำ ส่งตารางเก่ามาทับไม่ได้
      var curPub = String(((readSection_(ss, 'meta').publishedPos || {})[swYm] || {})[staffPos_(ss, body.staffId)] || '');
      if (!curPub) return json_({ ok: false, code: 'unpublished', error: 'กลุ่มนี้ยังไม่เผยแพร่ตารางเดือนนี้ — บันทึกการแลกไม่ได้' });
      if (body.pubAt !== curPub) return json_({ ok: false, code: 'stale', error: 'Admin เผยแพร่ตารางใหม่แล้ว — กด ⟳ ดึงล่าสุด แล้วแลกเวรใหม่ (ถ้ายังขึ้นอีกให้รีเฟรชหน้าเว็บ)' });
      var sh = swapsSheet_(ss);
      var vals = sh.getDataRange().getValues(), matchRows = [];
      for (var i = 1; i < vals.length; i++) {
        if (normYm_(vals[i][0]) === swYm && String(vals[i][1]) === String(body.staffId)) matchRows.push(i + 1);
      }
      for (var mr = matchRows.length - 1; mr >= 0; mr--) sh.deleteRow(matchRows[mr]);
      // cells ว่าง = ขายเวรออกหมดเดือน (ตั้งใจ) ต้องเก็บไว้ · pubAt เก็บเป็น JSON กันชีตแปลงเวลาแบบไทยเป็น Date
      sh.appendRow([swYm, String(body.staffId), JSON.stringify(body.cells || {}), body.byName || '', new Date().toISOString(), JSON.stringify(curPub)]);
      return json_({ ok: true });
    }
    return json_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (e && e.parameter && e.parameter.mode === 'data') {
      var data = getData_(ss) || {};
      migrateBadKeys_(data);
      attachSwapData_(ss, data);      // แนบ swapOverlay (สร้างสดจาก SWAPS)
      restoreBaseForSwapped_(data);   // admin เห็นต้นฉบับ: คืนช่องที่ยังปนเปื้อน (schedules==แลก) = published
      return json_({ ok: true, data: data });
    }
    return json_({ ok: true, staff: (getData_(ss) || {}).staff || [] });
  } catch (err) { return json_({ ok: false, error: String(err) }); }
}

// ---- เขียนเฉพาะส่วนที่แก้ (partial) ----
function applyPartial_(ss, body) {
  if (body.sections) Object.keys(body.sections).forEach(function (sec) {
    if (SECTION_FIELDS[sec]) saveSection_(ss, sec, body.sections[sec]);
  });
  if (body.staff) {
    (body.staff.upsert || []).forEach(function (p) { if (p && p.id) upsertStaff_(ss, p); });
    (body.staff.remove || []).forEach(function (id) { deleteStaff_(ss, id); });
  }
}

// ---- DATA sheet (แยกหมวด key→value รายแถว · value ใหญ่ chunk หลายแถว key เดียวกัน) ----
function dataSheet_(ss) { return ss.getSheetByName('DATA') || ss.insertSheet('DATA'); }
function pickSection_(data, sec) {
  var o = {}; SECTION_FIELDS[sec].forEach(function (f) { if (data[f] !== undefined) o[f] = data[f]; }); return o;
}
function chunkRows_(sec, value) {
  var str = JSON.stringify(value == null ? {} : value), rows = [];
  if (str.length <= CH) rows.push([sec, str]);
  else for (var i = 0; i < str.length; i += CH) rows.push([sec, str.substr(i, CH)]);
  return rows;
}
// เขียนทั้งชุด (full) — แยกทุกหมวด + STAFF ทั้งหมด (ใช้ตอน migrate/บันทึกครั้งแรก)
function setData_(ss, data) {
  var sh = dataSheet_(ss), rows = [];
  SECTIONS.forEach(function (sec) { rows = rows.concat(chunkRows_(sec, pickSection_(data, sec))); });
  sh.clearContents();
  if (rows.length) sh.getRange(1, 1, rows.length, 2).setValues(rows);
  writeStaff_(ss, data.staff || []);
}
// เขียนเฉพาะหมวดเดียว — ลบแถวเก่าของ key นี้ แล้วเขียนใหม่ (หมวดอื่นไม่แตะ)
function saveSection_(ss, sec, value) {
  var sh = dataSheet_(ss), last = sh.getLastRow();
  var vals = last ? sh.getRange(1, 1, last, 2).getValues() : [];
  for (var i = vals.length - 1; i >= 0; i--) { if (String(vals[i][0]) === sec) sh.deleteRow(i + 1); }
  var rows = chunkRows_(sec, value);
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, 2).setValues(rows);
}
// อ่านทั้งชุด → ประกอบกลับเป็น data object เดิม · รองรับฟอร์แมตเก่า (blob เซลล์เดียว/หลายเซลล์คอลัมน์ A)
function getData_(ss) {
  var sh = ss.getSheetByName('DATA'); if (!sh) return null;
  var last = sh.getLastRow(); if (last < 1) return null;
  var vals = sh.getRange(1, 1, last, 2).getValues();
  var a1 = String(vals[0][0] || '');
  if (a1.charAt(0) === '{' || a1.charAt(0) === '[') {   // OLD: JSON blob ในคอลัมน์ A (staff อยู่ในก้อน)
    var str = ''; for (var i = 0; i < vals.length; i++) str += (vals[i][0] || '');
    try { return JSON.parse(str); } catch (e) { return null; }
  }
  var byKey = {};   // NEW: key→value (ต่อ chunk key เดียวกัน)
  for (var j = 0; j < vals.length; j++) { var k = String(vals[j][0] || ''); if (!k) continue; byKey[k] = (byKey[k] || '') + (vals[j][1] || ''); }
  var data = {};
  Object.keys(byKey).forEach(function (sec) { var v; try { v = JSON.parse(byKey[sec]); } catch (e) { v = null; } if (v && typeof v === 'object') for (var f in v) data[f] = v[f]; });
  data.staff = readStaff_(ss);
  return data;
}
// ฟอร์แมตเก่า (blob) → เขียนใหม่แบบแยกหมวด + เคลียร์ชีตที่ไม่ใช้ (ครั้งเดียวตอนบันทึก/เผยแพร่ครั้งแรกหลังอัปเดต)
function ensureSectioned_(ss) {
  var sh = ss.getSheetByName('DATA');
  var a1 = (sh && sh.getLastRow() >= 1) ? String(sh.getRange(1, 1).getValue() || '') : '';
  if (a1.charAt(0) === '{' || a1.charAt(0) === '[') {
    var data = getData_(ss); if (data) setData_(ss, data);
    cleanupSheets_(ss);
  }
}
// ►►► รันครั้งเดียวเองจาก Apps Script editor: เลือกฟังก์ชัน "cleanupNow" แล้วกด Run (▶)
//     → แปลง blob เก่า→แยกหมวด + ลบชีตที่ไม่ใช้ทันที (ไม่ต้อง redeploy/กดบันทึกในเว็บ)
function cleanupNow() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSectioned_(ss);   // ถ้ายังเป็น blob → แยกหมวด (ถ้าแยกแล้วข้าม)
  cleanupSheets_(ss);     // ลบ SWAPLOG/บุคลากร/เผยแพร่·/แลกเปลี่ยน· ทิ้ง
  var left = ss.getSheets().map(function (s) { return s.getName(); }).join(', ');
  return 'เสร็จ · เหลือชีต: ' + left;
}
// ลบชีตที่ไม่ใช้แล้ว เหลือแค่ DATA/STAFF/SWAPS
function cleanupSheets_(ss) {
  var keep = { DATA: 1, STAFF: 1, SWAPS: 1 };
  ss.getSheets().forEach(function (sh) {
    var n = sh.getName();
    if (keep[n]) return;
    if (n === 'SWAPLOG' || n === 'บุคลากร' || n.indexOf('เผยแพร่') === 0 || n.indexOf('แลกเปลี่ยน') === 0) {
      try { ss.deleteSheet(sh); } catch (e) { }
    }
  });
}

// ---- STAFF sheet: 1 แถว/คน [staffId, JSON(ข้อมูลคนนั้น)] ----
function staffSheet_(ss) {
  var sh = ss.getSheetByName('STAFF');
  if (!sh) { sh = ss.insertSheet('STAFF'); sh.getRange(1, 1, 1, 2).setValues([['staffId', 'data']]); }
  return sh;
}
function readStaff_(ss) {
  var sh = ss.getSheetByName('STAFF'); if (!sh) return [];
  var vals = sh.getDataRange().getValues(), out = [];
  for (var i = 1; i < vals.length; i++) {
    var id = String(vals[i][0] || ''); if (!id) continue;
    var p; try { p = JSON.parse(vals[i][1] || '{}'); } catch (e) { p = null; }
    if (p && typeof p === 'object') { p.id = id; out.push(p); }
  }
  return out;
}
function writeStaff_(ss, staff) {
  var sh = staffSheet_(ss); sh.clearContents();
  var rows = [['staffId', 'data']];
  (staff || []).forEach(function (p) { if (p && p.id) rows.push([String(p.id), JSON.stringify(p)]); });
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
}
function upsertStaff_(ss, p) {
  var sh = staffSheet_(ss), vals = sh.getDataRange().getValues();
  for (var i = 1; i < vals.length; i++) { if (String(vals[i][0]) === String(p.id)) { sh.getRange(i + 1, 2).setValue(JSON.stringify(p)); return; } }
  sh.appendRow([String(p.id), JSON.stringify(p)]);
}
function deleteStaff_(ss, id) {
  var sh = ss.getSheetByName('STAFF'); if (!sh) return;
  var vals = sh.getDataRange().getValues();
  for (var i = vals.length - 1; i >= 1; i--) { if (String(vals[i][0]) === String(id)) sh.deleteRow(i + 1); }
}

// ---- SWAPS: การแลกเวรของ staff แยกจาก DATA (1 แถว/คน/เดือน) ----
function swapsSheet_(ss) {
  var sh = ss.getSheetByName('SWAPS');
  if (!sh) { sh = ss.insertSheet('SWAPS'); sh.getRange(1, 1, 1, 6).setValues([['ym', 'staffId', 'cells', 'byName', 'at', 'pubAt']]); }
  return sh;
}
function clearSwapOverlay_(ss, ym, staffIds) {
  var sh = ss.getSheetByName('SWAPS'); if (!sh) return;
  var idset = {}; (staffIds || []).forEach(function (id) { idset[String(id)] = 1; });
  var vals = sh.getDataRange().getValues();
  for (var i = vals.length - 1; i >= 1; i--) {
    // ชีตแปลง "2569-10" เป็น Date เอง → เทียบดิบไม่เคยตรง แถวแลกเก่าไม่ถูกลบ ต้อง normYm_ เหมือนตอนอ่าน
    if (normYm_(vals[i][0]) === normYm_(ym) && idset[String(vals[i][1])]) sh.deleteRow(i + 1);
  }
}
function buildSwapOverlay_(ss, data) {
  var sh = ss.getSheetByName('SWAPS'); if (!sh) return {};
  var posOf = {}; (data.staff || []).forEach(function (p) { posOf[String(p.id)] = p.pos; });
  var pp = data.publishedPos || {};
  var vals = sh.getDataRange().getValues(), latest = {}, out = {};
  for (var i = 1; i < vals.length; i++) {
    var ym = normYm_(vals[i][0]), sid = String(vals[i][1]); if (!ym || !sid) continue;
    var at = new Date(vals[i][4]).getTime(); if (isNaN(at)) at = 0;
    var key = ym + '|' + sid;
    if (!latest[key] || at >= latest[key].at) {
      var cells; try { cells = JSON.parse(vals[i][2] || '{}'); } catch (e) { cells = {}; }
      var pubAt = null; if (vals[i][5] !== '' && vals[i][5] != null) { try { pubAt = String(JSON.parse(vals[i][5])); } catch (e) { pubAt = String(vals[i][5]); } }
      latest[key] = { ym: ym, sid: sid, cells: cells, at: at, pubAt: pubAt };
    }
  }
  Object.keys(latest).forEach(function (k) {
    var r = latest[k];
    if (r.pubAt !== null && r.pubAt !== String((pp[r.ym] || {})[posOf[r.sid]] || '')) return;   // แลกบนตารางรอบก่อน → เผยแพร่ใหม่แล้ว ไม่ใช้
    out[r.ym] = out[r.ym] || {}; out[r.ym][r.sid] = r.cells;
  });
  return out;
}
function attachSwapData_(ss, data) { if (!data) return; data.swapOverlay = buildSwapOverlay_(ss, data); data.swapLog = {}; }
function readSection_(ss, sec) {
  var sh = ss.getSheetByName('DATA'); if (!sh || sh.getLastRow() < 1) return {};
  var vals = sh.getRange(1, 1, sh.getLastRow(), 2).getValues(), str = '';
  for (var i = 0; i < vals.length; i++) if (String(vals[i][0]) === sec) str += (vals[i][1] || '');
  try { return JSON.parse(str) || {}; } catch (e) { return {}; }
}
function staffPos_(ss, id) {
  var sh = ss.getSheetByName('STAFF'); if (!sh) return '';
  var vals = sh.getDataRange().getValues();
  for (var i = 1; i < vals.length; i++) {
    if (String(vals[i][0]) === String(id)) { try { return JSON.parse(vals[i][1] || '{}').pos || ''; } catch (e) { return ''; } }
  }
  return '';
}

// admin เห็น "ต้นฉบับที่เผยแพร่": คืน schedules ของคนที่แลก = publishedSchedules เฉพาะช่องที่ยังปนเปื้อน (==ตารางแลก)
// ร่างที่ admin แก้เอง (ต่างจากตารางแลก) ไม่ถูกแตะ · เดือนที่ยังไม่เผยแพร่ (ไม่มี publishedSchedules) ไม่ถูกแตะ
function restoreBaseForSwapped_(data) {
  var ov = data.swapOverlay || {}, pub = data.publishedSchedules || {};
  data.schedules = data.schedules || {};
  Object.keys(ov).forEach(function (ym) {
    if (!pub[ym]) return;
    data.schedules[ym] = data.schedules[ym] || {};
    Object.keys(ov[ym]).forEach(function (sid) {
      if (pub[ym][sid] === undefined) return;
      if (JSON.stringify(data.schedules[ym][sid]) === JSON.stringify(ov[ym][sid]))
        data.schedules[ym][sid] = JSON.parse(JSON.stringify(pub[ym][sid]));
    });
  });
}

// normalize month key: "YYYY-MM"(::d2) คงเดิม · Date-string (บั๊กเก่า) → "YYYY-MM"
function normYm_(v) {
  var s = String(v == null ? '' : v);
  if (/^\d{4}-\d\d(::d[23])?$/.test(s)) return s;
  var dt = new Date(s);
  if (!isNaN(dt.getTime())) return dt.getFullYear() + '-' + ('0' + (dt.getMonth() + 1)).slice(-2);
  return s;
}
// กู้ข้อมูลใต้ key เพี้ยน (Date string) กลับ key ที่ถูก — ใช้เฉพาะตอนบันทึกทั้งชุด (full fallback)
function migrateBadKeys_(data) {
  if (!data) return;
  ['schedules', 'publishedSchedules'].forEach(function (field) {
    var obj = data[field]; if (!obj) return;
    Object.keys(obj).forEach(function (k) {
      var nk = normYm_(k); if (nk === k) return;
      obj[nk] = obj[nk] || {};
      var src = obj[k] || {};
      Object.keys(src).forEach(function (sid) {
        obj[nk][sid] = obj[nk][sid] || {};
        var cells = src[sid] || {};
        Object.keys(cells).forEach(function (day) { if (obj[nk][sid][day] === undefined) obj[nk][sid][day] = cells[day]; });
      });
      delete obj[k];
    });
  });
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
