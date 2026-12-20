// Data model + localStorage persistence. Single shared global: App
const App = {
    STORAGE_KEY: 'detudom_shift_scheduler_v1',
    MAX_CELL: 4,   // เพดานจำนวนเวรต่อช่อง (หน้าแลกเปลี่ยนลงอิสระได้ถึงเท่านี้ · ตารางหลัก/สุ่มยังคุมที่ 2 เอง)

    data: {
        unit: '',
        sheetUrl: '',     // Google Apps Script web-app URL for push
        autoSync: false,  // auto pull on load + debounced push on change
        published: false, // admin has released the schedule to staff
        publishedAt: '',  // human-readable timestamp of last publish
        adminPass: '',    // hashed admin password ('' = not set yet → first login sets it)
        reportPass: '',   // รหัสหน้าสรุปเวร (report.html) — คนละชุดกับ admin
        year: 0,          // พ.ศ.
        month: 0,         // 1-12
        positions: [],    // [{ id, name }] — เภสัชกร / เจ้าพนักงานเภสัชกรรม ...
        workplaces: [],   // [{ id, name, noNightDows:[] }] — OPD/IPD... · noNightDows = วันที่ต้องมาครบ (สุ่มเลี่ยง ด)
        staff: [],        // [{ id, name, role, pos, workplace }]
        markers: [],      // [{ id, text, deco, color, group, work, label, pos, kind }] — kind = ประเภทเวรสำหรับสรุปเงิน
        schedules: {},    // { 'YYYY-MM': { staffId: { day: markerId } } }
        customHolidays: {}, // { beYear: { 'MM-DD': name } } — user-added holidays for future years
        leaves: {},       // { 'YYYY-MM': { staffId: [dayNumbers] } } — leave days per month
        leaveOrder: {},   // { 'YYYY-MM': [staffId...] } — priority order (index 0 = requested first = most protected)
        splits: [],       // [{ id, markerId, posFirst, posSecond, boundary, mode }] — เวรที่ 2 กลุ่มใช้ร่วมกัน
                          // mode 'half' (ค่าเริ่มต้น) = แบ่งครึ่งเดือน ตัวสุ่มจัดให้ · 'free' = admin จัดเอง ตัวสุ่มไม่แตะ แค่เตือนว่าเวรครบไหม
        splitFlip: {},    // { 'YYYY-MM': { splitId: true } } — true = swap which position takes the first half this month
        publishedSchedules: {}, // { 'YYYY-MM': snapshot } — admin's released schedule (frozen at publish, ignores staff swaps) for month-to-month rotation
        swapLog: {},            // { 'YYYY-MM': [{ at, by, items:[{ sid, chg:[{d, b:[ids], a:[ids]}] }] }] } — 1 รายการ = 1 การบันทึก (backend diff จากแถว SWAPS ให้ — ไม่เก็บในชีต)
        swapAt: {},             // { 'YYYY-MM': { staffId: ms } } — เวลาแถวแลกล่าสุดของแต่ละคน → ส่งกลับเป็น baseAt กันบันทึกทับกัน
        swapBase: {},           // { 'YYYY-MM': { staffId: cells } } — ตารางก่อนแก้ครั้งแรก (ใช้รวมงานเมื่อชนกับคนอื่น · ไม่ส่งขึ้นชีต)
        swapDirty: {},          // { 'YYYY-MM': { staffId: 1 } } — คนที่เวรถูกแก้ในเครื่องแต่ยังไม่ได้บันทึก (อยู่ใน data → รีเฟรอสหน้าก็ไม่หาย · ไม่อยู่ใน SECTION_FIELDS จึงไม่ถูกส่งขึ้นชีต)
        locks: {},              // { 'YYYY-MM': { staffId: [dayNumbers] } } — cells set manually by admin → preserved (not re-randomized), shared across drafts
        activeDraft: {},        // { posId: 1|2|3 } — draft ร่างสุ่มที่แต่ละตำแหน่งเลือกดู/แก้ (วันลา+pin ใช้ร่วมทุกร่าง)
        publishedPos: {},       // { posId: 'timestamp' } — เผยแพร่แยกต่อกลุ่ม/ตำแหน่ง (เจ้าหน้าที่เห็นเฉพาะกลุ่มที่เผยแพร่)
        publishedDraft: {},     // { 'YYYY-MM': { posId: 1|2|3 } } — เผยแพร่มาจากร่างไหน (เดือนก่อนหน้านี้ไม่มี → ไม่แสดง)
        closedMonths: {},       // { 'YYYY-MM': ISO } — เดือนที่ backend ปิดรอบแล้ว (ตารางจริงหลังแลกถูกเก็บเป็น publishedSchedules · ประวัติย้ายเข้าคลัง)
        boMarkers: [],          // [{ id, text, color, label, kind, hours }] — เครื่องหมายเวร back office (ชุดแยกจากเวรหลัก · ผู้ใช้กำหนดเอง)
        backoffice: {},         // { 'YYYY-MM': { staffId: { day: [boMarkerIds] } } } — เวรเบิก back office (บุคลากรลงเอง ไม่เกี่ยวการสุ่ม)
        reportRates: {},        // { posId: { normal|smc|support|oncall: { weekday, holiday } } } — ราคาเริ่มต้นต่อประเภทเวร (ใช้เมื่อไม่ได้ตั้งรายตัว)
        reportMarks: {},        // { posId: { markerId: { wdSheet, holSheet, wdRate, holRate, sym } } } — เครื่องหมายนี้ลงแผ่นไหน ราคาเท่าไร สัญลักษณ์อะไร
        reportStaffType: {},    // { staffId: 'daily' } — ไม่มีชื่อ = แบบปกติ (ใช้แยกกลุ่มในสรุปเวรเท่านั้น ไม่กระทบตารางเวร)
        reportForm: {}          // { s1..s5: { head:[], footL:[], footR:[] } } — ข้อความหัว/ท้ายกระดาษที่แก้เองในหน้าพรีวิว (ว่าง = ค่าเริ่มต้นใน ReportForm)
    },

    // ---- session (role login, not synced) ----
    SESSION_KEY: 'detudom_shift_session_v1',
    session: { role: null, staffId: null },   // role: 'admin' | 'staff' | null

    // session in sessionStorage → cleared when the browser/tab closes (auto-logout on reopen), kept across refresh
    loadSession() {
        try { const r = sessionStorage.getItem(this.SESSION_KEY); if (r) this.session = JSON.parse(r); }
        catch (e) { /* ignore */ }
    },
    saveSession() { try { sessionStorage.setItem(this.SESSION_KEY, JSON.stringify(this.session)); } catch (e) { /* ignore */ } },
    setSession(role, staffId) { this.session = { role, staffId: staffId || null }; this.saveSession(); },
    logout() { this.session = { role: null, staffId: null }; this.saveSession(); },
    // ---- admin password (basic obfuscation, synced via Sheet — not strong crypto) ----
    hashPass(str) {
        let h = 5381; str = String(str);
        for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
        return h.toString(36);
    },
    setAdminPass(p) { this.data.adminPass = p ? this.hashPass(p) : ''; this.save(); },
    checkAdminPass(p, storedHash) { return this.hashPass(p) === (storedHash || this.data.adminPass || ''); },
    setReportPass(p) { this.data.reportPass = p ? this.hashPass(p) : ''; this.save(); },
    checkReportPass(p, storedHash) { return this.hashPass(p) === (storedHash || this.data.reportPass || ''); },

    isAdmin() { return this.session.role === 'admin'; },
    isStaff() { return this.session.role === 'staff'; },
    isReport() { return this.session.role === 'report'; },
    currentStaff() { return this.session.staffId ? this.data.staff.find(s => s.id === this.session.staffId) : null; },

    // เรียก setCell ซ้ำหลายร้อยครั้ง (เช่น ตอนสุ่ม) เขียน localStorage ทั้งก้อนครั้งเดียวตอนจบ
    batch(fn) {
        this._batching = true;
        try { fn(); } finally { this._batching = false; this.save(); }
    },

    save() {
        if (this._batching) return;
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.data));
        } catch (e) {
            console.warn('save failed', e);
        }
        if (typeof this.onChange === 'function') this.onChange();
    },

    load() {
        try {
            const raw = localStorage.getItem(this.STORAGE_KEY);
            if (raw) Object.assign(this.data, JSON.parse(raw));
        } catch (e) {
            console.warn('load failed', e);
        }
        this._postLoad();
    },

    // replace the whole data set (e.g. pulled published state from Sheet) then persist
    // เดือน/ปีที่กำลังดู = view state ต่อเครื่อง — ไม่เอาค่าจากชีตมาทับ (กันเด้งกลับเดือนที่ admin เซฟไว้)
    loadFrom(obj) {
        const ver = obj ? obj.__ver : '';   // เลขรุ่นข้อมูลที่ติดมากับคำตอบของชีต — เก็บคู่ baseline ไม่เอาเข้า data
        if (obj) delete obj.__ver;
        const y = this.data.year, m = this.data.month, ad = this.data.activeDraft;
        const boKeep = BoSync.snapshot();
        Object.assign(this.data, obj);
        BoSync.restore(boKeep);
        if (y) this.data.year = y;
        if (m) this.data.month = m;
        // ร่าง/เดือนที่กำลังดู = view state ต่อเครื่อง — คงของเครื่องตัวเอง ไม่รับของเครื่องอื่นมา
        // (admin คงร่างที่ทำอยู่ · staff ถูกล้างเป็น {} ใน applyRole เพราะไม่ใช้ระบบร่าง)
        this.data.activeDraft = (ad && typeof ad === 'object') ? ad : {};
        this._postLoad();
        this.applySwapOverlay();   // staff → สร้างตารางบุคลากร (เผยแพร่+แลก) · admin → คงร่าง 1-3
        this.setBaseline(ver);     // จำสถานะ+รุ่นที่โหลดมา → บันทึกครั้งหน้าเทียบ diff ส่งเฉพาะส่วนที่แก้
        this.save();
    },

    // ---- แยกหมวดเก็บ backend + บันทึกเฉพาะส่วนที่แก้ (ลด token) — SECTION_FIELDS ต้องตรงกับ apps-script ----
    SECTION_FIELDS: {
        meta: ['year', 'month', 'published', 'publishedAt', 'publishedPos', 'publishedDraft', 'closedMonths', 'splitFlip', 'activeDraft', 'adminPass', 'reportPass', 'unit', 'sheetUrl', 'autoSync'],
        settings: ['markers', 'positions', 'workplaces', 'splits', 'boMarkers', 'customHolidays'],
        schedules: ['schedules'],
        pubsched: ['publishedSchedules'],
        leaves: ['leaves', 'leaveOrder'],
        locks: ['locks'],
        backoffice: ['backoffice'],
        // หน้าสรุปเวรบันทึกเฉพาะหมวดนี้ → ไม่เขียนทับค่าที่ admin แก้ในหมวด settings
        report: ['reportRates', 'reportMarks', 'reportForm', 'reportStaffType']
    },
    sectionValue(sec, src) {
        const d = src || this.data;
        const o = {}; (this.SECTION_FIELDS[sec] || []).forEach(f => { if (d[f] !== undefined) o[f] = d[f]; }); return o;
    },
    setBaseline(ver) { SyncMark.set(null, ver); },
    hasBaseline() { return !!SyncMark.read(); },
    dirtyPush() { return this.isReport() ? SyncMark.reportDiff() : SyncMark.diff(); },

    // staff: สร้าง "ตารางบุคลากร" ลง data.staffBoard (แยกจาก data.schedules = ร่าง admin) = publishedSchedules + การแลก (overlay)
    // admin: ไม่แตะทั้ง schedules(ร่าง) และ staffBoard → เห็นร่าง 1-3 · เก็บ swapOverlay ไว้ให้ตัวสุ่มอ่านเวรบ่ายวันสุดท้ายเดือนก่อน
    applySwapOverlay() {
        if (!this.isStaff()) return;
        const pub = this.data.publishedSchedules || {}, ov = this.data.swapOverlay || {};
        const board = this.data.staffBoard = {};   // สร้างใหม่ทุกครั้งจากต้นฉบับที่เผยแพร่ + การแลกล่าสุด
        Object.keys(pub).forEach(ym => { board[ym] = JSON.parse(JSON.stringify(pub[ym] || {})); });
        Object.keys(ov).forEach(ym => {
            const store = board[ym] = board[ym] || {};
            Object.keys(ov[ym]).forEach(sid => {
                const cells = ov[ym][sid];
                if (cells && Object.keys(cells).length) store[sid] = cells; else delete store[sid];   // ว่าง = ขายเวรออกหมดเดือน
            });
        });
        this.data.swapOverlay = null;
        this.data.swapDirty = {};   // ตารางสร้างใหม่จากชีต = งานที่ยังไม่ได้บันทึกหายไปด้วย — ค้างรายการไว้จะส่งของเก่าทับของใหม่
        this.data.swapBase = {};
    },

    _postLoad() {
        // default to current month (Buddhist year) when unset
        if (!this.data.year || !this.data.month) {
            const now = new Date();
            this.data.year = now.getFullYear() + 543;
            this.data.month = now.getMonth() + 1;
        }
        if (!this.data.positions || !this.data.positions.length) this.seedPositions();
        if (!this.data.boMarkers) this.data.boMarkers = [];
        if (!this.data.backoffice) this.data.backoffice = {};
        if (!this.data.staffBoard) this.data.staffBoard = {};   // ตารางบุคลากร (staff) แยกจากร่าง admin
        if (!this.data.workplaces) this.seedWorkplaces();
        this.data.workplaces.forEach(w => { if (!w.noNightDows) w.noNightDows = []; if (!w.noNightPos) w.noNightPos = []; });
        if (!this.data.markers || !this.data.markers.length) this.seedMarkers();

        // migrate publishedPos: global { posId: ts } → per-month { ymKey: { posId: ts } }
        if (!this.data.publishedPos || typeof this.data.publishedPos !== 'object') this.data.publishedPos = {};
        else {
            const vals = Object.values(this.data.publishedPos);
            if (vals.length && vals.every(v => typeof v === 'string')) this.data.publishedPos = { [this.currentKey()]: this.data.publishedPos };
        }

        // migrate records saved before the position dimension existed
        const fb = this.firstPosId();
        this.data.staff.forEach(s => { if (!s.pos) s.pos = fb; });
        // markers are shared across positions by default (use all current positions)
        const all = this.allPosIds();
        this.data.markers.forEach(m => {
            if (!m.positions) m.positions = all.slice();
            delete m.pos;
            // migrate morning/afternoon booleans → slot enum
            if (m.slot === undefined) {
                m.slot = m.morning ? 'morning' : m.afternoon ? 'afternoon'
                    : (m.text || '').trim() === 'ด' ? 'night' : '';
            }
            // migrate hSlot (หยุดรวม) → แยก เสาร์อาทิตย์ / หยุดราชการ
            if (m.weSlot === undefined) m.weSlot = m.hSlot || '';
            if (m.phSlot === undefined) m.phSlot = m.hSlot || '';
            // migrate reqHoliday (ส-อา+ราชการรวม) → แยก ส-อา / ราชการ
            if (m.reqWeekend === undefined) m.reqWeekend = !!m.reqHoliday;
            if (m.reqPubHol === undefined) m.reqPubHol = !!m.reqHoliday;
            // "ครึ่งวัน" (light) — smc เป็นเวรเบาโดยปริยาย (ใช้กับกติกาพักเสาร์-อาทิตย์)
            if (m.light === undefined) m.light = (m.text || '').trim().toLowerCase() === 'smc';
        });

        // อัตราสรุปเวรแบบเก่า (คีย์แบน) → กลุ่มงาน × ประเภทเวร × ชนิดวัน
        Object.values(this.data.reportRates || {}).forEach(r => {
            if (r.shift != null) r.normal = { weekday: r.shift, holiday: r.shift };
            if (typeof r.smc === 'number') r.smc = { weekday: r.smc, holiday: r.smc };
            if (typeof r.oncall === 'number') r.oncall = { weekday: r.oncall, holiday: r.oncall };
            if (r.supportWeekday != null || r.supportHoliday != null)
                r.support = { weekday: r.supportWeekday, holiday: r.supportHoliday };
            delete r.shift; delete r.night; delete r.supportWeekday; delete r.supportHoliday;
        });
    }
};
