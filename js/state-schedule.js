// App: ร่าง 1-3 · การเผยแพร่ · อ่าน/เขียนช่องเวร · รายการแลกที่ค้าง · pin
Object.assign(App, {
    ymKey(year, month) {
        return year + '-' + String(month).padStart(2, '0');
    },

    currentKey() {
        return this.ymKey(this.data.year, this.data.month);
    },

    // ---- draft comparison: ร่าง 1/2/3 PER POSITION ------------------------------
    // base store (ymKey) = ร่าง 1 ของทุกตำแหน่ง + pin ทั้งหมด (แหล่งจริง) · ร่าง 2/3 (ymKey::d2/d3) = เวรสุ่มของตำแหน่งที่เลือกร่างนั้น
    // activeDraft = { posId: n } — แต่ละตำแหน่งเลือกร่างของตัวเองอิสระ · เซลล์ของ staff อ่านจาก store ตามร่างของ "ตำแหน่ง" ตัวเอง
    draftMap() { const a = this.data.activeDraft; return (a && typeof a === 'object') ? a : {}; },
    activeDraftNum(posId) { return this.draftMap()[posId] || 1; },
    // เดือนที่ backend ปิดรอบแล้ว → คืนเวลาที่ปิด ('' = ยังไม่ปิด)
    // ปิดรอบ = ตารางจริงหลังแลกถูกย้ายไปเก็บเป็น publishedSchedules (สำเนาเดียวที่เว็บอ่านได้) → เผยแพร่ซ้ำจะทับของจริง
    monthClosed(ymKey) {
        return ((this.data.closedMonths || {})[ymKey || this.currentKey()]) || '';
    },

    // ร่างที่ถูกเผยแพร่ของเดือนนี้ — 0 = ไม่รู้ (เผยแพร่ก่อนมีการเก็บข้อมูลนี้)
    publishedDraftNum(posId) {
        return ((this.data.publishedDraft || {})[this.currentKey()] || {})[posId] || 0;
    },
    anyDraftActive() { return Object.values(this.draftMap()).some(n => n > 1); },
    draftKeyFor(ymKey, posId) { const n = this.activeDraftNum(posId); return n === 1 ? ymKey : ymKey + '::d' + n; },
    setActiveDraft(posId, n) {
        n = Math.max(1, Math.min(3, n | 0));
        if (!this.data.activeDraft || typeof this.data.activeDraft !== 'object') this.data.activeDraft = {};
        this.data.activeDraft[posId] = n;
        if (n > 1) { const k = this.currentKey() + '::d' + n; if (!this.data.schedules[k]) this.data.schedules[k] = {}; }
        this.save();
    },
    // draft store a given staff's random cells live in (resolved from their position's active draft)
    staffDraftKey(ymKey, staffId) {
        const s = this.data.staff.find(x => x.id === staffId);
        return this.draftKeyFor(ymKey, s ? s.pos : null);
    },
    // shifts that are shared across every draft (pin หรือ เจ้าหน้าที่เลือกเวรเอง) → อ่านจาก base
    sharedCell(ymKey, staffId, day) {
        if (this.isLockedCell(ymKey, staffId, day)) return true;
        const s = this.data.staff.find(x => x.id === staffId);
        return !!(s && s.pickOwn);
    },

    prevKey() {
        let y = this.data.year, m = this.data.month - 1;
        if (m < 1) { m = 12; y -= 1; }
        return this.ymKey(y, m);
    },

    // ---- per-position + per-MONTH publish (แต่ละกลุ่ม/แต่ละเดือนปล่อยเอง) --------------------------------
    // เดือนที่ยังไม่เผยแพร่ → เจ้าหน้าที่ไม่เห็น/แก้ไม่ได้ (กันเผลอกดล็อกเวรเดือนถัดไป)
    posPublished(posId, ymKey) {
        ymKey = ymKey || this.currentKey();
        const pp = this.data.publishedPos && this.data.publishedPos[ymKey];
        if (pp && pp[posId]) return true;
        if (pp) return false;   // มี record รายกลุ่ม (แม้ว่าง = ยกเลิกครบทุกกลุ่มแล้ว) ห้ามตกไปใช้กติกาเก่า
        // legacy per-month: เดือนนี้มี snapshot เผยแพร่ แต่ไม่มี record รายกลุ่ม → ถือว่าเผยแพร่ทุกกลุ่ม (กันตารางเดิมหาย)
        const snap = this.data.publishedSchedules && this.data.publishedSchedules[ymKey];
        if (snap && Object.keys(snap).length) return true;
        return false;
    },

    // เผยแพร่ = COPY "ร่างที่ admin ดูอยู่" ไปเป็นตารางบุคลากร (publishedSchedules) — ไม่แตะร่าง 1-3 (แยกตารางกัน)
    snapshotPublishedPos(ymKey, posId) {
        if (!this.data.publishedSchedules) this.data.publishedSchedules = {};
        const snap = this.data.publishedSchedules[ymKey] || (this.data.publishedSchedules[ymKey] = {});
        const [y, m] = ymKey.split('-').map(Number);
        const days = Schedule.daysInMonth(y, m);
        this.data.staff.filter(s => s.pos === posId).forEach(s => {
            const cells = {};
            for (let d = 1; d <= days; d++) { const c = this.getCellIn(ymKey, s.id, d); if (c.length) cells[d] = c; }   // ร่างที่เลือกอยู่ (getCellIn)
            snap[s.id] = cells;
        });
    },

    markPosPublished(posId) {
        if (!this.data.publishedPos || typeof this.data.publishedPos !== 'object') this.data.publishedPos = {};
        const ymKey = this.currentKey();
        const mm = this.data.publishedPos[ymKey] || (this.data.publishedPos[ymKey] = {});
        mm[posId] = new Date().toISOString();   // ISO → ใช้เทียบกับเวลาที่ staff แลกเวร (กันเวรแลกเก่าทับตารางที่เผยแพร่ใหม่)
        if (!this.data.publishedDraft) this.data.publishedDraft = {};
        (this.data.publishedDraft[ymKey] || (this.data.publishedDraft[ymKey] = {}))[posId] = this.activeDraftNum(posId);
        this.data.published = true;   // legacy month-level flag (any group published → login shows released)
        this.data.publishedAt = new Date().toLocaleString('th-TH');
    },

    // ยกเลิกเผยแพร่กลุ่มนี้ (เดือนปัจจุบัน) — เจ้าหน้าที่จะไม่เห็นตารางกลุ่มนี้ (จอเปล่า)
    unmarkPosPublished(posId) {
        if (!this.data.publishedPos || typeof this.data.publishedPos !== 'object') this.data.publishedPos = {};
        const ymKey = this.currentKey();
        const legacy = !this.data.publishedPos[ymKey];
        const mm = this.data.publishedPos[ymKey] || (this.data.publishedPos[ymKey] = {});
        const snap = this.data.publishedSchedules && this.data.publishedSchedules[ymKey];
        if (legacy && snap && Object.keys(snap).length) {
            // legacy: เผยแพร่แบบเดือน (เห็นทุกกลุ่ม) → บันทึกกลุ่มอื่นเป็น "เผยแพร่แล้ว" ก่อน แล้วค่อยเอากลุ่มนี้ออก
            const now = new Date().toISOString();
            this.data.positions.forEach(p => { if (p.id !== posId) mm[p.id] = now; });
        } else {
            delete mm[posId];
        }
        const dm = this.data.publishedDraft && this.data.publishedDraft[ymKey];
        if (dm) { delete dm[posId]; if (!Object.keys(dm).length) delete this.data.publishedDraft[ymKey]; }
        this.data.published = Object.values(this.data.publishedPos).some(m => m && Object.keys(m).length > 0);
    },

    // did this staff hold this marker LAST month? (for month-to-month rotation)
    // เผยแพร่แล้ว → อ่านต้นฉบับที่เผยแพร่ (แช่แข็ง ไม่สนการแลก — ตั้งใจ)
    // ยังไม่เผยแพร่ → อ่านร่างที่ admin ดูอยู่ของเดือนก่อน · จัดล่วงหน้า 2 เดือนพร้อมกัน (ก.พ.+มี.ค.) โดยยังไม่เผยแพร่เดือนแรก
    // ถ้าไม่ดูร่าง การหมุนจะมองไม่เห็นว่าใครเพิ่งได้ไป แล้วสุ่มคนเดิมซ้ำ 2 เดือนติด
    hadMarkerLastPublished(staffId, markerId) {
        const pk = this.prevKey();
        const has = days => !!days && Object.keys(days).some(d => {
            const v = days[d];
            return (Array.isArray(v) ? v : [v]).includes(markerId);
        });
        const pub = ((this.data.publishedSchedules || {})[pk] || {})[staffId];
        if (pub) return has(pub);
        const s = this.data.staff.find(x => x.id === staffId);
        if (!s || this.posPublished(s.pos, pk)) return false;   // เผยแพร่แล้วแต่ไม่มีแถวของคนนี้ = เดือนนั้นเขาไม่มีเวรจริง ๆ
        return this.draftHasMarker(pk, staffId, markerId);
    },
    // ร่างของเดือนนั้นมีเครื่องหมายนี้ไหม — ผ่าน getCellIn จึงได้ทั้งร่างที่เลือกอยู่และเวรที่ pin ไว้ (เก็บคนละ store)
    draftHasMarker(ymKey, staffId, markerId) {
        const [y, m] = ymKey.split('::')[0].split('-').map(Number);
        const days = Schedule.daysInMonth(y, m);
        for (let d = 1; d <= days; d++) if (this.getCellIn(ymKey, staffId, d).includes(markerId)) return true;
        return false;
    },

    // LIVE (แลกแล้ว) cell ของวันในเดือนก่อน: การแลก (swapOverlay) ทับตารางที่เผยแพร่ (publishedSchedules) — คนไม่แลกก็เท่าตารางเผยแพร่
    liveCellPrevMonth(staffId, eveYear, eveMonth, day) {
        const pk = this.ymKey(eveYear, eveMonth);
        const ov = this.data.swapOverlay && this.data.swapOverlay[pk] && this.data.swapOverlay[pk][staffId];
        const src = ov || (this.data.publishedSchedules && this.data.publishedSchedules[pk] && this.data.publishedSchedules[pk][staffId]);
        const v = src && src[day];
        return Array.isArray(v) ? v.slice() : (v ? [v] : []);
    },

    // เวรบ่ายในวันนั้นของเดือนก่อน (ตารางที่แลกแล้ว) — ใช้กัน ดึกวันที่ 1 ชน บ่ายวันสุดท้ายเดือนก่อน (x ก่อนดึกจะทับบ่าย)
    prevMonthHasAfternoon(staffId, eve) {
        const key = this.ymKey(eve.year, eve.month);
        const ids = this.liveCellPrevMonth(staffId, eve.year, eve.month, eve.day).concat(this.getCellIn(key, staffId, eve.day));
        if (!ids.length) return false;
        const cat = Schedule.dayCategory(eve.year, eve.month, eve.day);
        return ids.some(id => this.slotFlags(this.getMarker(id), cat).afternoon);
    },

    // a cell holds up to 2 marker ids; normalize legacy string values to array
    getCell(staffId, day) {
        return this.getCellIn(this.currentKey(), staffId, day);
    },

    // ตารางบุคลากร (staff) เก็บแยกจากร่าง admin — data.schedules ไม่ถูก staff แตะเด็ดขาด (กันตารางแลกทับร่าง)
    staffBoardRoot() { return this.data.staffBoard || (this.data.staffBoard = {}); },

    // MANUAL edit (current month): staff → staffBoard · admin: shared cell (pin/เลือกเวรเอง) → base · อื่น → draft store
    setCell(staffId, day, ids) {
        const key = this.currentKey();
        if (this.isStaff()) { this.setCellIn(key, staffId, day, ids); return; }
        if (this.sharedCell(key, staffId, day)) this.setCellBase(key, staffId, day, ids);
        else this.setCellIn(key, staffId, day, ids);
    },

    // ดูตารางต้นฉบับที่เผยแพร่ (ก่อนแลกเวร) — เปิดชั่วคราวตอนวาดตารางเท่านั้น แล้วปิดทันที
    viewPublished: false,
    publishedCell(ymKey, staffId, day) {
        const v = (((this.data.publishedSchedules || {})[ymKey] || {})[staffId] || {})[day];
        if (Array.isArray(v)) return v.slice();
        return v ? [v] : [];
    },

    // read a cell: staff → staffBoard[ymKey] · admin → schedules (shared pin/pickOwn จาก base, อื่น = draft store ของตำแหน่ง)
    getCellIn(ymKey, staffId, day) {
        if (this.viewPublished) return this.publishedCell(ymKey, staffId, day);
        let root, store;
        if (this.isStaff()) { root = this.staffBoardRoot(); store = ymKey; }
        else {
            root = this.data.schedules; store = ymKey;   // fast path: ไม่มีร่าง active → base (hot path ตอนสุ่ม)
            if (this.anyDraftActive() && !this.sharedCell(ymKey, staffId, day)) store = this.staffDraftKey(ymKey, staffId);
        }
        const m = root[store];
        const v = m && m[staffId] && m[staffId][day];
        if (Array.isArray(v)) return v.slice();
        return v ? [v] : [];
    },

    // MANUAL write to base store (shared across drafts) — for pins incl. cross-month night pairs (admin เท่านั้น)
    setCellBase(ymKey, staffId, day, ids) {
        if (this.viewPublished) return;   // โหมดดูต้นฉบับ = ห้ามเขียนทุกกรณี
        if (!this.data.schedules[ymKey]) this.data.schedules[ymKey] = {};
        const m = this.data.schedules[ymKey];
        if (!m[staffId]) m[staffId] = {};
        if (ids && ids.length) m[staffId][day] = ids.slice(0, this.MAX_CELL);
        else delete m[staffId][day];
        this.save();
    },

    // RANDOMIZER/draft write · staff แลกเวร → staffBoard[ymKey] · admin → draft store ของตำแหน่ง (ร่าง 2/3 แยก · ร่าง 1 = base)
    setCellIn(ymKey, staffId, day, ids) {
        if (this.viewPublished) return;   // โหมดดูต้นฉบับ = ห้ามเขียนทุกกรณี
        const root = this.isStaff() ? this.staffBoardRoot() : this.data.schedules;
        const store = this.isStaff() ? ymKey : this.staffDraftKey(ymKey, staffId);
        if (this.isStaff()) this.swapBaseKeep(ymKey, staffId);   // ต้องเก็บ "ก่อน" ทับ — ไม่งั้นรวมงานตอนชนกันไม่ได้
        if (!root[store]) root[store] = {};
        const m = root[store];
        if (!m[staffId]) m[staffId] = {};
        if (ids && ids.length) m[staffId][day] = ids.slice(0, this.MAX_CELL);
        else delete m[staffId][day];
        if (this.isStaff()) this.swapDirtyAdd(ymKey, staffId);   // ส่งขึ้นชีตเฉพาะคนที่เวรเปลี่ยนจริง
        this.save();
    },

    // วางตารางทั้งเดือนของคนหนึ่งลงตารางบุคลากร — ใช้ตอนวางงานกลับ/รวมงานหลังดึงข้อมูลใหม่
    putSwapCells(ymKey, staffId, cells) {
        this.swapBaseKeep(ymKey, staffId);
        const root = this.staffBoardRoot();
        (root[ymKey] || (root[ymKey] = {}))[staffId] = JSON.parse(JSON.stringify(cells || {}));
        this.swapDirtyAdd(ymKey, staffId);
        this.save();
    },

    // ---- คนที่ต้องส่งแถวแลกขึ้นชีต — รวมอีกฝ่ายที่เราแลกเวรด้วย ----
    swapDirtyAdd(ymKey, staffId) {
        const r = this.data.swapDirty || (this.data.swapDirty = {});
        (r[ymKey] || (r[ymKey] = {}))[staffId] = 1;
    },
    swapDirtyIds(ymKey) { return Object.keys((this.data.swapDirty || {})[ymKey] || {}); },
    swapDirtyMonths() { return Object.keys(this.data.swapDirty || {}).filter(ym => this.swapDirtyIds(ym).length); },
    // ส่งสำเร็จแล้ว: แถวที่ไม่ถูกแก้เพิ่มระหว่างรอ = จบ · แถวที่แก้เพิ่ม = ยังค้าง และฐานเทียบใหม่คือสิ่งที่เพิ่งส่งไป
    swapSettle(ymKey, rows, changedIds) {
        const dirty = (this.data.swapDirty || {})[ymKey] || {};
        const base = (this.data.swapBase || {})[ymKey] || {};
        rows.forEach(r => {
            if (changedIds.includes(r.staffId)) { base[r.staffId] = r.cells; return; }
            delete dirty[r.staffId];
            delete base[r.staffId];
        });
        if (!Object.keys(dirty).length && this.data.swapDirty) delete this.data.swapDirty[ymKey];
        if (!Object.keys(base).length && this.data.swapBase) delete this.data.swapBase[ymKey];
        this.save();
    },

    // ---- ตารางก่อนแก้ (ต่อเดือน/ต่อคน) — เก็บครั้งเดียวก่อนการแก้ครั้งแรก ----
    swapBaseKeep(ymKey, staffId) {
        const r = this.data.swapBase || (this.data.swapBase = {});
        const ym = r[ymKey] || (r[ymKey] = {});
        if (ym[staffId]) return;
        ym[staffId] = JSON.parse(JSON.stringify((this.staffBoardRoot()[ymKey] || {})[staffId] || {}));
    },
    swapBaseOf(ymKey, staffId) { return ((this.data.swapBase || {})[ymKey] || {})[staffId] || null; },

    // ---- manual locks: cells the admin picked by hand are pinned so สุ่ม keeps them ----
    lockCell(ymKey, staffId, day) {
        if (!this.data.locks) this.data.locks = {};
        if (!this.data.locks[ymKey]) this.data.locks[ymKey] = {};
        const arr = this.data.locks[ymKey][staffId] || (this.data.locks[ymKey][staffId] = []);
        if (!arr.includes(day)) { arr.push(day); this.save(); }
    },
    unlockCell(ymKey, staffId, day) {
        const m = this.data.locks && this.data.locks[ymKey] && this.data.locks[ymKey][staffId];
        if (!m) return;
        const i = m.indexOf(day);
        if (i >= 0) { m.splice(i, 1); this.save(); }
    },
    isLockedCell(ymKey, staffId, day) {
        const m = this.data.locks && this.data.locks[ymKey] && this.data.locks[ymKey][staffId];
        return !!(m && m.includes(day));
    },
    lockedDaysFor(ymKey, staffId) {
        const m = this.data.locks && this.data.locks[ymKey] && this.data.locks[ymKey][staffId];
        return m ? m.slice() : [];
    },
});
