// ── Backend สำหรับ ShiftScheduler (วางใน Google Sheet → ส่วนขยาย → Apps Script) ──
// Deploy: Deploy → Manage deployments → ✏️ → Version: New version → Deploy
// ตั้ง Execute as: Me · Who has access: Anyone · URL (…/exec) ใส่ใน js/config.js
//
// เก็บข้อมูลแบบ "แยกหมวดคนละแถว" ในชีต DATA (key→value) + STAFF (1 แถว/คน) + SWAPS (การแลก) — ไม่มีชีตอ่านง่ายแล้ว
//   client บันทึกเฉพาะส่วนที่แก้ (sections/staff diff) → ลด payload มหาศาล · อ่านทีเดียวประกอบกลับเป็นก้อนเดิม (เว็บทำงานเหมือนเดิม)

// หมวดข้อมูล (เก็บใน DATA คนละแถว key→value) · field ไหนอยู่หมวดไหน — ต้องตรงกับฝั่ง client (state-manager)
var SECTIONS = ['meta', 'settings', 'schedules', 'pubsched', 'leaves', 'locks', 'backoffice', 'report'];
var SECTION_FIELDS = {
  meta: ['year', 'month', 'published', 'publishedAt', 'publishedPos', 'publishedDraft', 'splitFlip', 'activeDraft', 'adminPass', 'reportPass', 'unit', 'sheetUrl', 'autoSync'],
  settings: ['markers', 'positions', 'workplaces', 'splits', 'boMarkers', 'customHolidays'],
  schedules: ['schedules'],
  pubsched: ['publishedSchedules'],
  leaves: ['leaves', 'leaveOrder'],
  locks: ['locks'],
  backoffice: ['backoffice'],
  report: ['reportRates', 'reportMarks', 'reportForm']
};
var CH = 45000;   // ≤45000 ตัวอักษร/เซลล์ (ต่ำกว่าลิมิต Google Sheet 50000) — ค่าใหญ่ chunk หลายแถว key เดียวกัน
var CACHE_KEY = 'ssdata';
var CACHE_TTL = 21600;   // 6 ชม. (เพดาน CacheService) — ความถูกต้องคุมด้วยเลขเวอร์ชันข้อมูล ไม่ใช่เวลาหมดอายุ
var CACHE_CH = 90000;    // ≤100000 ตัวอักษร/คีย์ (ลิมิต CacheService)
var VER_KEY = 'dataVer';

// เลขเวอร์ชันข้อมูล — เปลี่ยนทุกครั้งที่เขียนชีต · แคชที่ประทับเวอร์ชันไม่ตรง = ใช้ไม่ได้ ต้องอ่านชีตใหม่
// เดิมกันข้อมูลเก่าด้วย TTL 60 วิ ซึ่งยังพลาดได้ (บันทึกคาบเกี่ยวกับที่อีกเครื่องกำลังอ่าน) → เว็บจึงต้องสั่ง fresh=1
// ทุกครั้ง = อ่านชีตจริงทุกรอบ ซึ่งเป็นรอบที่ Google ค้างบ่อย · มีเวอร์ชันแล้วเชื่อแคชได้ 100%
function dataVer_() {
  try {
    var p = PropertiesService.getScriptProperties(), v = p.getProperty(VER_KEY);
    if (!v) { v = String(Date.now()); p.setProperty(VER_KEY, v); }
    return v;
  } catch (e) { return ''; }   // อ่านเวอร์ชันไม่ได้ = ไม่ใช้แคชเลย (ช้าแต่ไม่เสี่ยงได้ของเก่า)
}
function bumpVer_() {
  try { PropertiesService.getScriptProperties().setProperty(VER_KEY, String(Date.now()) + Math.random().toString(36).slice(2, 6)); } catch (e) { /* ignore */ }
}

// คำตอบก้อนเต็มยาวเกิน 1 คีย์ → หั่นเก็บหลายคีย์ + คีย์ _n บอกจำนวนชิ้น (ชิ้นไหนหายไป = ถือว่าไม่มีแคช)
function cacheGet_(ver) {
  try {
    if (!ver) return null;
    var c = CacheService.getScriptCache(), head = String(c.get(CACHE_KEY + '_n') || '').split('|');
    var n = Number(head[0] || 0);
    if (!n || head[1] !== ver) return null;   // ไม่มีแคช หรือแคชเป็นของข้อมูลรุ่นก่อน
    var keys = [];
    for (var i = 0; i < n; i++) keys.push(CACHE_KEY + '_' + i);
    var got = c.getAll(keys), out = '';
    for (var j = 0; j < n; j++) {
      var part = got[CACHE_KEY + '_' + j];
      if (part == null) return null;
      out += part;
    }
    return out;
  } catch (e) { return null; }
}
function cachePut_(str, ver) {
  try {
    if (!ver) return;
    var c = CacheService.getScriptCache(), map = {}, n = 0;
    for (var i = 0; i < str.length; i += CACHE_CH) { map[CACHE_KEY + '_' + n] = str.substr(i, CACHE_CH); n++; }
    map[CACHE_KEY + '_n'] = String(n) + '|' + ver;   // ประทับเวอร์ชันที่อ่านไว้ "ก่อน" เริ่มอ่านชีต → ถ้ามีคนบันทึกคาบเกี่ยว แคชก้อนนี้จะถูกทิ้งเอง
    c.putAll(map, CACHE_TTL);
  } catch (e) { /* แคชพังก็แค่ช้าลง ไม่ให้กระทบการทำงาน */ }
}
function cacheDrop_() { try { CacheService.getScriptCache().remove(CACHE_KEY + '_n'); } catch (e) { } }

function doPost(e) {
  var lock = LockService.getDocumentLock();
  try { lock.waitLock(25000); } catch (le) { return json_({ ok: false, error: 'ระบบกำลังบันทึกของผู้อื่น กรุณาลองใหม่' }); }
  try {
    var body = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (body.action === 'saveData' || body.action === 'publish') {
      ensureReady_(ss);       // แปลงฟอร์แมตเก่า + ลบชีตที่ไม่ใช้ — ทำครั้งเดียวพอ ไม่ต้องเช็คซ้ำทุกครั้งที่บันทึก
      if (body.data) {        // full fallback (บันทึกครั้งแรก/ไม่มี baseline) — เขียนทั้งชุด
        var d = body.data; d.swapLog = null; d.swapOverlay = null; d.staffBoard = null;
        migrateBadKeys_(d);
        setData_(ss, d);
      } else {                // partial — เขียนเฉพาะหมวด/คนที่แก้
        applyPartial_(ss, body);
      }
      if (body.action === 'publish' && body.swapReset && body.swapReset.ym && body.swapReset.staffIds)
        clearSwapOverlay_(ss, body.swapReset.ym, body.swapReset.staffIds);
      bumpVer_();
      cacheDrop_();
      return json_({ ok: true });
    }

    if (body.action === 'swap') {   // การแลกเวร → ต่อแถวใหม่ (ไม่ทับของเก่า) = แถวสุดท้ายคือตารางที่ใช้ · แถวก่อนหน้า = ประวัติ
      var swYm = normYm_(body.ym);
      var rows = body.rows || [{ staffId: body.staffId, cells: body.cells, baseAt: body.baseAt }];   // เว็บรุ่นก่อนส่งมาคนเดียว
      if (!rows.length) return json_({ ok: true });
      var curPos = (readSectionFast_(ss, 'meta').publishedPos || {})[swYm] || {};
      var posMap = staffPosMapFast_(ss);
      var sh = swapsSheet_(ss);
      var swLast = sh.getLastRow();
      // อ่านแค่คอลัมน์ ym/staffId/at — คอลัมน์ cells เป็น JSON ก้อนใหญ่ ดึงมาทั้งชีตทำให้บันทึกช้าลงเรื่อย ๆ ตามประวัติ
      var swKey = swLast > 1 ? sh.getRange(2, 1, swLast - 1, 2).getValues() : [];
      var swAt = swLast > 1 ? sh.getRange(2, 5, swLast - 1, 1).getValues() : [];
      var latest = swapLatestAt_(swKey, swAt, swYm);      // แถวล่าสุดของแต่ละคน { at, row } — กันแก้ทับกัน
      var by = body.byName || '', at = new Date().toISOString(), add = [], seenAt = 0;
      for (var ri = 0; ri < rows.length; ri++) {
        var sid = String(rows[ri].staffId || ''); if (!sid) continue;
        // รับเฉพาะการแลกบนตารางที่เผยแพร่ "รอบล่าสุด" — เครื่องที่เปิดค้างส่งตารางเก่ามาทับไม่ได้
        var curPub = String(curPos[posMap[sid] || ''] || '');
        if (!curPub) return json_({ ok: false, code: 'unpublished', error: 'กลุ่มนี้ยังไม่เผยแพร่ตารางเดือนนี้ — บันทึกการแลกไม่ได้' });
        // แลกข้ามกลุ่ม (เวรแชร์ บ+/smc) → แต่ละแถวเทียบกับรอบเผยแพร่ของกลุ่มตัวเอง · เว็บรุ่นก่อนส่งมาค่าเดียว
        var rowPub = (rows[ri].pubAt === undefined || rows[ri].pubAt === null) ? body.pubAt : String(rows[ri].pubAt);
        if (rowPub !== curPub) return json_({ ok: false, code: 'stale', error: 'Admin เผยแพร่ตารางใหม่แล้ว — กด ⟳ ดึงล่าสุด แล้วแลกเวรใหม่ (ถ้ายังขึ้นอีกให้รีเฟรอสหน้าเว็บ)' });
        // มีคนแก้เวรคนนี้หลังจากที่เครื่องนี้ดึงข้อมูลไป → ห้ามทับ (2 คนแก้คนเดียวกันพร้อมกัน)
        var baseAt = Number(rows[ri].baseAt || 0);
        var cells = rows[ri].cells || {};
        if (latest[sid] && latest[sid].at > baseAt + 1000) {
          // คำตอบหายกลางทางแล้วเว็บยิงซ้ำ: แถวล่าสุดเนื้อหาตรงกับที่ส่งมา = บันทึกสำเร็จไปแล้ว ไม่ใช่การชนกัน
          if (cellsKey_(sh.getRange(latest[sid].row, 3).getValue()) === cellsKey_(cells)) {
            if (latest[sid].at > seenAt) seenAt = latest[sid].at;
            continue;
          }
          return json_({ ok: false, code: 'conflict', error: 'มีคนอื่นแลกเวรของ "' + String(rows[ri].name || 'คนนี้') + '" ไปก่อนหน้า — กด ⟳ ดึงล่าสุด แล้วแลกอีกครั้ง' });
        }
        add.push([swYm, sid, JSON.stringify(cells), by, at, JSON.stringify(curPub)]);
      }
      // เขียนครั้งเดียวทุกคน = atomic (แลกค้างครึ่งไม่ได้) · ต่อท้ายเร็วกว่าเดิมที่หาแถว+ทับ+ลบแถวซ้ำ
      if (add.length) {
        sh.getRange(swLast + 1, 1, add.length, 6).setValues(add);
        bumpVer_();
        cacheDrop_();   // ยิงซ้ำที่ไม่ได้เขียนอะไร = ไม่ต้องทิ้งแคช (ทุกเครื่องยังดึงข้อมูลได้เร็วเหมือนเดิม)
      }
      // ส่ง at กลับ — บันทึกสองครั้งติดกันโดยไม่กด ⟳ ต้องไม่ติด conflict กับแถวของตัวเอง
      return json_({ ok: true, at: add.length ? at : new Date(seenAt || Date.now()).toISOString() });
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
      var fresh = e.parameter.fresh === '1';   // ข้ามแคช — ไว้ตรวจสอบด้วยมือเท่านั้น เว็บไม่ใช้แล้ว
      var ver = dataVer_();
      if (!fresh) {
        var hit = cacheGet_(ver);
        if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);
      }
      var data = getData_(ss) || {};
      migrateBadKeys_(data);
      attachSwapData_(ss, data);      // แนบ swapOverlay (สร้างสดจาก SWAPS)
      restoreBaseForSwapped_(data);   // admin เห็นต้นฉบับ: คืนช่องที่ยังปนเปื้อน (schedules==แลก) = published
      var out = JSON.stringify({ ok: true, data: data });
      cachePut_(out, ver);
      return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
    }
    return json_({ ok: true, staff: (getData_(ss) || {}).staff || [] });
  } catch (err) { return json_({ ok: false, error: String(err) }); }
}

// ---- เขียนเฉพาะส่วนที่แก้ (partial) ----
function applyPartial_(ss, body) {
  if (body.sections) saveSections_(ss, body.sections);
  if (body.staff) applyStaff_(ss, body.staff);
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
  var o = {}; o[sec] = value; saveSections_(ss, o);
}
// เขียนหลายหมวดพร้อมกัน: อ่าน 1 ครั้ง → เขียน 1 ครั้ง (เดิมลบทีละแถวทีละหมวด แต่ละ deleteRow คือ 1 คำสั่งช้า ๆ)
function saveSections_(ss, sections) {
  var keys = Object.keys(sections || {}).filter(function (k) { return SECTION_FIELDS[k]; });
  if (!keys.length) return;
  var sh = dataSheet_(ss), last = sh.getLastRow();
  var vals = last ? sh.getRange(1, 1, last, 2).getValues() : [];
  var at = {};                                          // หมวด → เลขแถวที่ใช้อยู่
  for (var i = 0; i < vals.length; i++) {
    var k0 = String(vals[i][0] || '');
    if (k0) (at[k0] = at[k0] || []).push(i);
  }
  var made = {}, inPlace = true;
  keys.forEach(function (k) {
    made[k] = chunkRows_(k, sections[k]);
    var rowsAt = at[k];
    if (!rowsAt || rowsAt.length !== made[k].length) { inPlace = false; return; }
    for (var j = 1; j < rowsAt.length; j++) if (rowsAt[j] !== rowsAt[j - 1] + 1) { inPlace = false; return; }
  });
  if (inPlace) {                                        // ปกติ: จำนวนแถวเท่าเดิม → ทับเฉพาะแถวของหมวดนั้น
    keys.forEach(function (k) { sh.getRange(at[k][0] + 1, 1, made[k].length, 2).setValues(made[k]); });
    return;
  }
  var drop = {}; keys.forEach(function (k) { drop[k] = 1; });
  var rows = [];
  for (var m = 0; m < vals.length; m++) {
    var k1 = String(vals[m][0] || '');
    if (!k1 || drop[k1]) continue;                      // หมวดที่กำลังเขียนใหม่ = ทิ้งของเดิม
    rows.push([vals[m][0], vals[m][1]]);
  }
  keys.forEach(function (k) { rows = rows.concat(made[k]); });
  writeRows_(sh, rows, last, 2);
}
// เขียนทับตั้งแต่แถว 1 แล้วล้างเฉพาะแถวที่เหลือท้าย — ไม่มีจังหวะที่ชีตว่างเปล่า
function writeRows_(sh, rows, prevLast, cols) {
  if (rows.length) sh.getRange(1, 1, rows.length, cols).setValues(rows);
  var extra = (prevLast || sh.getLastRow()) - rows.length;
  if (extra > 0) sh.getRange(rows.length + 1, 1, extra, cols).clearContent();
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
// ทำครั้งเดียวตลอดอายุสคริปต์ (จำไว้ใน ScriptProperties) — สั่งซ้ำได้เองด้วย cleanupNow()
function ensureReady_(ss) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('ss_ready') === '1') return;
  ensureSectioned_(ss);
  cleanupSheets_(ss);
  props.setProperty('ss_ready', '1');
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
  var dropped = pruneSwaps_(ss);   // ตัดประวัติการแลกที่เกิน 4 เดือน (ตารางเดิมครบเหมือนเดิม)
  bumpVer_(); cacheDrop_();   // แก้ชีตด้วยมือ/สั่งจาก editor ก็ต้องทำให้แคชตกรุ่น (แคชอยู่ได้ 6 ชม.)
  var left = ss.getSheets().map(function (s) { return s.getName(); }).join(', ');
  return 'เสร็จ · เหลือชีต: ' + left + ' · ตัดแถวประวัติเก่า: ' + dropped;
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
// เพิ่ม/แก้/ลบบุคลากรทั้งชุดในรอบเดียว: อ่าน 1 ครั้ง → เขียน 1 ครั้ง
function applyStaff_(ss, staff) {
  var ups = (staff && staff.upsert) || [], rem = (staff && staff.remove) || [];
  if (!ups.length && !rem.length) return;
  var sh = staffSheet_(ss), vals = sh.getDataRange().getValues();
  if (!vals.length) vals = [['staffId', 'data']];
  var idx = {};
  for (var i = 1; i < vals.length; i++) idx[String(vals[i][0] || '')] = i;
  var idx0 = idx, base = vals.length;
  ups.forEach(function (p) {
    if (!p || !p.id) return;
    var id = String(p.id), row = idx[id];
    if (row) vals[row][1] = JSON.stringify(p);
    else { vals.push([id, JSON.stringify(p)]); idx[id] = vals.length - 1; }
  });
  if (!rem.length) {                                    // ไม่มีการลบ = ไม่ต้องเรียงชีตใหม่
    var add = [];
    ups.forEach(function (p) {
      if (!p || !p.id) return;
      var row = idx0[String(p.id)];
      if (row) sh.getRange(row + 1, 2).setValue(JSON.stringify(p));
      else add.push([String(p.id), JSON.stringify(p)]);
    });
    if (add.length) sh.getRange(base + 1, 1, add.length, 2).setValues(add);
    return;
  }
  var gone = {}; rem.forEach(function (id) { gone[String(id)] = 1; });
  var out = [vals[0]];
  for (var j = 1; j < vals.length; j++) {
    var sid = String(vals[j][0] || '');
    if (!sid || gone[sid]) continue;
    out.push([sid, vals[j][1]]);
  }
  writeRows_(sh, out, sh.getLastRow(), 2);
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
// เผยแพร่รอบใหม่ → ล้างแถวแลกของรอบก่อนทิ้ง (buildSwapData_ กรองด้วย pubAt อยู่แล้ว เก็บไว้ก็ไม่ได้ใช้)
// เขียนทั้งชีตใหม่ครั้งเดียว — เดิม deleteRow รายแถว (append-only ทำให้แถวเยอะขึ้น เสี่ยงเผยแพร่หมดเวลา)
function clearSwapOverlay_(ss, ym, staffIds) {
  var sh = ss.getSheetByName('SWAPS'); if (!sh || sh.getLastRow() < 2) return;
  var idset = {}; (staffIds || []).forEach(function (id) { idset[String(id)] = 1; });
  var vals = sh.getDataRange().getValues(), keep = [vals[0]], dropped = 0;
  for (var i = 1; i < vals.length; i++) {
    // ชีตแปลง "2569-10" เป็น Date เอง → เทียบดิบไม่เคยตรง แถวแลกเก่าไม่ถูกลบ ต้อง normYm_ เหมือนตอนอ่าน
    if (normYm_(vals[i][0]) === normYm_(ym) && idset[String(vals[i][1])]) { dropped++; continue; }
    keep.push(vals[i]);
  }
  if (!dropped) return;
  sh.clearContents();
  sh.getRange(1, 1, keep.length, 6).setValues(keep);
}
// แถวใน SWAPS = สแน็กชอตตารางทั้งเดือนของคนนั้น เรียงตามเวลา
//   แถวสุดท้าย/คน = ตารางที่ใช้จริง (overlay) · diff ระหว่างแถว = ประวัติการแลกแต่ละครั้ง (log)
//   สร้างคราวเดียวตอน doGet แล้วเข้าแคช — หน้าประวัติจึงไม่ต้องยิง request เพิ่ม
function buildSwapData_(ss, data) {
  var out = { overlay: {}, log: {}, at: {} };
  var sh = ss.getSheetByName('SWAPS'); if (!sh) return out;
  var posOf = {}; (data.staff || []).forEach(function (p) { posOf[String(p.id)] = p.pos; });
  var pp = data.publishedPos || {}, pub = data.publishedSchedules || {};
  var vals = sh.getDataRange().getValues(), hist = {}, entryOf = {};
  for (var i = 1; i < vals.length; i++) {
    var ym = normYm_(vals[i][0]), sid = String(vals[i][1]); if (!ym || !sid) continue;
    var at = new Date(vals[i][4]).getTime(); if (isNaN(at)) at = 0;
    var pubAt = null; if (vals[i][5] !== '' && vals[i][5] != null) { try { pubAt = String(JSON.parse(vals[i][5])); } catch (e) { pubAt = String(vals[i][5]); } }
    if (pubAt !== null && pubAt !== String((pp[ym] || {})[posOf[sid]] || '')) continue;   // แลกบนตารางรอบก่อน (เผยแพร่ใหม่แล้ว) → ไม่ใช้ทั้งตารางและประวัติ
    var cells; try { cells = JSON.parse(vals[i][2] || '{}'); } catch (e2) { cells = {}; }
    var key = ym + '|' + sid;
    (hist[key] || (hist[key] = [])).push({ ym: ym, sid: sid, cells: cells, at: at, by: String(vals[i][3] || '') });
  }
  Object.keys(hist).forEach(function (k) {
    var list = hist[k].sort(function (x, y) { return x.at - y.at; }), last = list[list.length - 1];
    (out.overlay[last.ym] || (out.overlay[last.ym] = {}))[last.sid] = last.cells;   // cells ว่าง = ขายเวรออกหมดเดือน (ตั้งใจ) ต้องเก็บไว้
    (out.at[last.ym] || (out.at[last.ym] = {}))[last.sid] = last.at;
    var prev = (pub[last.ym] || {})[last.sid] || {};                                 // ต้นทางเทียบ = ตารางที่แอดมินเผยแพร่
    for (var j = 0; j < list.length; j++) {
      var chg = diffCells_(prev, list[j].cells);
      prev = list[j].cells;
      if (!chg.length) continue;
      // แถวที่เขียนพร้อมกัน (at+by เดียวกัน) = การบันทึกครั้งเดียว → รวบเป็นประวัติ 1 รายการ
      // (แลกทีเดียว 10 คู่ เดิมได้ 20 รายการ — หน้าประวัติบวมจนหนืดและกระตุก)
      var ymLog = out.log[list[j].ym] || (out.log[list[j].ym] = []);
      var k = list[j].ym + '|' + list[j].at + '|' + list[j].by, ent = entryOf[k];
      if (!ent) { ent = { at: list[j].at, by: list[j].by, items: [] }; entryOf[k] = ent; ymLog.push(ent); }
      ent.items.push({ sid: list[j].sid, chg: chg });
    }
  });
  Object.keys(out.log).forEach(function (ym) {
    out.log[ym].sort(function (x, y) { return y.at - x.at; });                                 // ใหม่สุดก่อน
    if (out.log[ym].length > SWAP_LOG_MAX) out.log[ym] = out.log[ym].slice(0, SWAP_LOG_MAX);   // ส่งเท่าที่คนดูไหว กัน payload บวม
  });
  return out;
}
function cellArr_(v) { return Array.isArray(v) ? v : (v ? [v] : []); }
function diffCells_(a, b) {
  var days = {}, out = [];
  Object.keys(a || {}).forEach(function (d) { days[d] = 1; });
  Object.keys(b || {}).forEach(function (d) { days[d] = 1; });
  Object.keys(days).map(Number).sort(function (x, y) { return x - y; }).forEach(function (d) {
    var x = cellArr_((a || {})[d]), y = cellArr_((b || {})[d]);
    if (x.join(',') !== y.join(',')) out.push({ d: d, b: x, a: y });
  });
  return out;
}
// แถวล่าสุดของแต่ละคนในเดือนนั้น → { sid: { at, row } } (รับค่าที่อ่านมาแล้ว — อยู่ใน lock ห้ามอ่านซ้ำ)
// key = คอลัมน์ 1-2 (ym, staffId) · ats = คอลัมน์ 5 (at) · ทั้งคู่เริ่มจากแถว 2 (ข้ามหัวตาราง)
function swapLatestAt_(key, ats, ym) {
  var out = {};
  for (var i = 0; i < key.length; i++) {
    if (normYm_(key[i][0]) !== normYm_(ym)) continue;
    var sid = String(key[i][1]), at = new Date((ats[i] || [])[0]).getTime(); if (isNaN(at)) at = 0;
    if (!out[sid] || at > out[sid].at) out[sid] = { at: at, row: i + 2 };
  }
  return out;
}
// เทียบตารางทั้งเดือนของคน 1 คนแบบไม่สนลำดับคีย์/ช่องว่าง — ใช้ดูว่าแถวล่าสุดคือสิ่งที่เพิ่งส่งมาซ้ำหรือไม่
function cellsKey_(v) {
  var o = v;
  if (typeof v === 'string') { try { o = JSON.parse(v || '{}'); } catch (e) { o = {}; } }
  if (!o || typeof o !== 'object') o = {};
  var days = Object.keys(o).map(Number).filter(function (d) { return !isNaN(d); }).sort(function (a, b) { return a - b; });
  var out = [];
  for (var i = 0; i < days.length; i++) {
    var arr = cellArr_(o[days[i]]);
    if (arr.length) out.push(days[i] + ':' + arr.join('+'));
  }
  return out.join('|');
}
// ตัดประวัติเก่า: เดือนล่าสุด SWAP_KEEP_YM เดือนเก็บทุกแถว · เก่ากว่านั้นเหลือแถวสุดท้าย/คน (ตารางยังครบ เหลือแต่ประวัติหาย)
// เรียกด้วยมือจาก cleanupNow เท่านั้น — ไม่เรียกตอนบันทึก เพราะ clearContents+setValues กลางคำสั่งบันทึกเสี่ยงของหายถ้า script หมดเวลากลางทาง
var SWAP_KEEP_YM = 4, SWAP_LOG_MAX = 100;   // ประวัติส่งให้เว็บสูงสุด 100 การบันทึกล่าสุด/เดือน
function pruneSwaps_(ss) {
  var sh = ss.getSheetByName('SWAPS'); if (!sh || sh.getLastRow() < 3) return 0;
  var vals = sh.getDataRange().getValues(), yms = {};
  for (var i = 1; i < vals.length; i++) yms[normYm_(vals[i][0])] = 1;
  var keepYm = {}; Object.keys(yms).sort().reverse().slice(0, SWAP_KEEP_YM).forEach(function (y) { keepYm[y] = 1; });
  var lastIdx = {};
  for (var j = 1; j < vals.length; j++) {
    var k = normYm_(vals[j][0]) + '|' + String(vals[j][1]), at = new Date(vals[j][4]).getTime(); if (isNaN(at)) at = 0;
    if (!lastIdx[k] || at >= lastIdx[k].at) lastIdx[k] = { at: at, row: j };
  }
  var keep = [vals[0]];
  for (var r = 1; r < vals.length; r++) {
    var ym = normYm_(vals[r][0]), key = ym + '|' + String(vals[r][1]);
    if (keepYm[ym] || (lastIdx[key] && lastIdx[key].row === r)) keep.push(vals[r]);
  }
  var dropped = vals.length - keep.length;
  if (!dropped) return 0;
  sh.clearContents();
  sh.getRange(1, 1, keep.length, 6).setValues(keep);
  return dropped;
}
function attachSwapData_(ss, data) {
  if (!data) return;
  var r = buildSwapData_(ss, data);
  data.swapOverlay = r.overlay; data.swapLog = r.log; data.swapAt = r.at;
}
// อ่านเฉพาะหมวดที่ต้องการ: ดึงคอลัมน์คีย์ก่อน (เล็ก) แล้วค่อยหยิบเฉพาะแถวของหมวดนั้น
// (เดิมดึงทั้งชีตรวมก้อน schedules/pubsched หลักแสนตัวอักษร ทั้งที่ต้องการแค่ meta ไม่กี่ร้อยไบต์)
function readSectionFast_(ss, sec) {
  var sh = ss.getSheetByName('DATA'); if (!sh) return {};
  var last = sh.getLastRow(); if (last < 1) return {};
  var keys = sh.getRange(1, 1, last, 1).getValues(), str = '';
  for (var i = 0; i < last; i++) {
    if (String(keys[i][0]) !== sec) continue;
    str += (sh.getRange(i + 1, 2).getValue() || '');
  }
  try { return JSON.parse(str) || {}; } catch (e) { return {}; }
}
function staffPosFast_(ss, id) {
  var sh = ss.getSheetByName('STAFF'); if (!sh) return '';
  var last = sh.getLastRow(); if (last < 2) return '';
  var ids = sh.getRange(1, 1, last, 1).getValues();
  for (var i = 1; i < last; i++) {
    if (String(ids[i][0]) !== String(id)) continue;
    try { return JSON.parse(sh.getRange(i + 1, 2).getValue() || '{}').pos || ''; } catch (e) { return ''; }
  }
  return '';
}
// pos ของทุกคนในการอ่านครั้งเดียว — แลกทีเดียวแตะหลายคน ใช้ staffPosFast_ รายคนจะอ่านซ้ำหลายรอบ
function staffPosMapFast_(ss) {
  var out = {}, sh = ss.getSheetByName('STAFF'); if (!sh) return out;
  var last = sh.getLastRow(); if (last < 2) return out;
  var vals = sh.getRange(1, 1, last, 2).getValues();
  for (var i = 1; i < last; i++) {
    try { out[String(vals[i][0])] = JSON.parse(vals[i][1] || '{}').pos || ''; } catch (e) { out[String(vals[i][0])] = ''; }
  }
  return out;
}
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
