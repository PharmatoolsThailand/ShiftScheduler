// App: ตำแหน่ง · สถานที่ทำงาน · เครื่องหมายเวร
Object.assign(App, {
    DEFAULT_POSITIONS: [
        { id: 'pharm', name: 'เภสัชกร' },
        { id: 'tech', name: 'เจ้าพนักงานเภสัชกรรม' }
    ],

    seedPositions() {
        this.data.positions = this.DEFAULT_POSITIONS.map(p => ({ ...p }));
    },

    firstPosId() {
        return this.data.positions[0] ? this.data.positions[0].id : '';
    },

    // ---- workplaces (OPD/IPD…) — orthogonal to positions; drive the "no ด" full-attendance rule ----
    // noNightDows = วันที่ต้องมาครบ · noNightPos = ตำแหน่งที่กติกาบังคับ (ว่าง = ทุกตำแหน่ง)
    DEFAULT_WORKPLACES: [
        { id: 'opd', name: 'OPD', noNightDows: [], noNightPos: [] },
        { id: 'ipd', name: 'IPD', noNightDows: [], noNightPos: [] }
    ],

    seedWorkplaces() {
        this.data.workplaces = this.DEFAULT_WORKPLACES.map(w =>
            ({ ...w, noNightDows: w.noNightDows.slice(), noNightPos: w.noNightPos.slice() }));
    },

    getWorkplace(id) { return (this.data.workplaces || []).find(w => w.id === id) || null; },

    addWorkplace(name) {
        const id = 'w' + Date.now() + Math.floor(Math.random() * 1000);
        if (!this.data.workplaces) this.data.workplaces = [];
        this.data.workplaces.push({ id, name: (name || '').trim(), noNightDows: [] });
        this.save();
        return id;
    },

    renameWorkplace(id, name) {
        const w = this.getWorkplace(id);
        if (w) { w.name = name.trim(); this.save(); }
    },

    removeWorkplace(id) {
        this.data.workplaces = (this.data.workplaces || []).filter(w => w.id !== id);
        this.data.staff.forEach(s => { if (s.workplace === id) s.workplace = ''; });
        this.save();
    },

    toggleWorkplaceDow(id, dow, on) {
        const w = this.getWorkplace(id);
        if (!w) return;
        if (!w.noNightDows) w.noNightDows = [];
        const has = w.noNightDows.includes(dow);
        if (on && !has) w.noNightDows.push(dow);
        else if (!on && has) w.noNightDows = w.noNightDows.filter(d => d !== dow);
        this.save();
    },

    toggleWorkplacePos(id, posId, on) {
        const w = this.getWorkplace(id);
        if (!w) return;
        if (!w.noNightPos) w.noNightPos = [];
        const has = w.noNightPos.includes(posId);
        if (on && !has) w.noNightPos.push(posId);
        else if (!on && has) w.noNightPos = w.noNightPos.filter(p => p !== posId);
        this.save();
    },

    // this staff must be present (no ด) on this day-of-week?
    //   workplace requires full attendance on this dow AND (no position filter, or this staff's position is included)
    staffNoNightOn(s, dow) {
        const w = s && s.workplace ? this.getWorkplace(s.workplace) : null;
        if (!w || !w.noNightDows || !w.noNightDows.includes(dow)) return false;
        return !w.noNightPos || !w.noNightPos.length || w.noNightPos.includes(s.pos);
    },

    getPosition(id) {
        return this.data.positions.find(p => p.id === id) || null;
    },

    addPosition(name) {
        const id = 'p' + Date.now() + Math.floor(Math.random() * 1000);
        this.data.positions.push({ id, name: (name || '').trim() });
        // a new position inherits the shared marker set by default
        this.data.markers.forEach(m => {
            if (!m.positions) m.positions = [];
            if (!m.positions.includes(id)) m.positions.push(id);
        });
        this.save();
        return id;
    },

    renamePosition(id, name) {
        const p = this.getPosition(id);
        if (p) { p.name = name.trim(); this.save(); }
    },

    removePosition(id) {
        if (this.data.positions.length <= 1) return false;   // keep at least one
        this.data.positions = this.data.positions.filter(p => p.id !== id);
        const fallback = this.firstPosId();
        this.data.staff.forEach(s => { if (s.pos === id) s.pos = fallback; });
        this.data.markers.forEach(m => {
            if (m.positions) m.positions = m.positions.filter(p => p !== id);
        });
        this.save();
        return true;
    },

    // fixed swatches — markers may only use these (keeps colours consistent);
    // array order = display sort order
    PRESET_COLORS: [
        { hex: '#fef3c7', name: 'เหลือง (เช้า)' },
        { hex: '#dbeafe', name: 'ฟ้า (บ่าย)' },
        { hex: '#e0e7ff', name: 'คราม (ดึก)' },
        { hex: '#ccfbf1', name: 'เขียวมิ้นต์' },
        { hex: '#d1fae5', name: 'เขียว' },
        { hex: '#ffedd5', name: 'ส้ม' },
        { hex: '#fee2e2', name: 'แดงอ่อน' },
        { hex: '#fce7f3', name: 'ชมพู' },
        { hex: '#ede9fe', name: 'ม่วง' },
        { hex: '#f1f5f9', name: 'เทา (หยุด)' }
    ],

    colorIndex(hex) {
        const i = this.PRESET_COLORS.findIndex(c => c.hex === hex);
        return i < 0 ? this.PRESET_COLORS.length : i;   // unknown colours sort last
    },

    DEFAULT_COLOR: '#f1f5f9',

    // seed list transcribed from the real roster (labels left blank for the user)
    // ช่วงเวลาแยกตามชนิดวัน: slot=ธรรมดา · weSlot=เสาร์อาทิตย์ · phSlot=หยุดราชการ (ว่าง = เหมือนธรรมดา)
    //   'morning'=เช้า 'afternoon'=บ่าย 'night'=ดึก 'day'=กลางวัน — ขับกติกา X/ด + การจับคู่สุ่ม
    DEFAULT_MARKERS: [
        { id: 'ช', text: 'ช', deco: '', color: '#fef3c7', work: true, slot: 'morning' },
        { id: 'cP', text: '(ช)', deco: '', color: '#fef3c7', work: true, slot: 'morning' },
        { id: 'cO', text: 'ช', deco: 'circle', color: '#fef3c7', work: true, slot: 'morning' },
        { id: 'cA', text: 'ช*', deco: '', color: '#fef3c7', work: true, slot: 'morning' },
        { id: 'cU', text: 'ช', deco: 'underline', color: '#fef3c7', work: true, slot: 'morning' },
        { id: 'cB', text: 'ช', deco: 'box', color: '#fef3c7', work: true, slot: 'morning' },
        { id: 'cPlus', text: 'ช+', deco: '', color: '#fef3c7', work: true, slot: 'morning' },
        { id: 'cDeg', text: '(ช°)', deco: '', color: '#fef3c7', work: true, slot: 'morning' },
        { id: 'cC', text: 'ชC', deco: '', color: '#fef3c7', work: true, slot: 'morning' },
        { id: 'บ', text: 'บ', deco: '', color: '#dbeafe', work: true, slot: 'afternoon' },
        { id: 'bP', text: '(บ)', deco: '', color: '#dbeafe', work: true, slot: 'afternoon' },
        { id: 'bB', text: 'บ', deco: 'box', color: '#dbeafe', work: true, slot: 'afternoon' },
        { id: 'bS', text: 'บส', deco: '', color: '#dbeafe', work: true, slot: 'afternoon' },
        { id: 'smc', text: 'smc', deco: '', color: '#ccfbf1', work: true, slot: 'afternoon', weSlot: 'day', phSlot: 'day', light: true },
        { id: 'ด', text: 'ด', deco: '', color: '#e0e7ff', work: true, slot: 'night' },
        { id: 'x', text: 'x', deco: '', color: '#f1f5f9', work: false, slot: '' }
    ],

    // ช่วงเวลาที่มีผลจริงในวันนั้น ตามชนิดวัน (cat: 'weekday'|'weekend'|'pubhol')
    // 'day' (กลางวัน) นับเป็นช่วงเช้าในเชิงกติกา (ครองช่วงกลางวัน → ชนกับ ด)
    slotFlags(m, cat) {
        let s = m ? (m.slot || '') : '';
        if (m) {
            if (cat === 'weekend' && m.weSlot) s = m.weSlot;
            else if (cat === 'pubhol' && m.phSlot) s = m.phSlot;
        }
        return { morning: s === 'morning' || s === 'day', afternoon: s === 'afternoon', night: s === 'night' };
    },

    allPosIds() {
        return this.data.positions.map(p => p.id);
    },

    seedMarkers() {
        const all = this.allPosIds();
        this.data.markers = this.DEFAULT_MARKERS.map(m => ({ ...m, label: '', positions: all.slice() }));
    },

    getMarker(id) {
        return this.data.markers.find(m => m.id === id) || null;
    },

    // X = ห้ามอยู่ช่องเดียวกับเวรบ่าย · ด = ห้ามอยู่ช่องเดียวกับเวรเช้า
    isNoAfternoonMarker(m) { return !!m && (m.text || '').trim().toLowerCase() === 'x'; },
    isNoMorningMarker(m) { return !!m && (m.text || '').trim() === 'ด'; },

    // true if two markers must not share one day-cell (day-type aware — smc = บ่าย/กลางวัน)
    pairConflict(a, b, cat) {
        if (!a || !b) return false;
        const fa = this.slotFlags(a, cat), fb = this.slotFlags(b, cat);
        if ((this.isNoAfternoonMarker(a) && fb.afternoon) || (this.isNoAfternoonMarker(b) && fa.afternoon)) return true;
        if ((this.isNoMorningMarker(a) && fb.morning) || (this.isNoMorningMarker(b) && fa.morning)) return true;
        return false;
    },

    markerInPos(m, posId) {
        return !!(m.positions && m.positions.includes(posId));
    },

    toggleMarkerPosition(id, posId, on) {
        const m = this.getMarker(id);
        if (!m) return;
        if (!m.positions) m.positions = [];
        const has = m.positions.includes(posId);
        if (on && !has) m.positions.push(posId);
        else if (!on && has) m.positions = m.positions.filter(p => p !== posId);
        this.save();
    },

    addMarker() {
        const id = 'm' + Date.now() + Math.floor(Math.random() * 1000);
        this.data.markers.push({ id, text: '', deco: '', work: true, label: '', color: this.DEFAULT_COLOR, positions: this.allPosIds() });
        this.save();
        return id;
    },

    updateMarker(id, patch) {
        const m = this.getMarker(id);
        if (!m) return;
        Object.assign(m, patch);
        this.save();
    },

    // required day-of-week (0=อา..6=ส) for coverage checking
    toggleMarkerDow(id, dow, on) {
        const m = this.getMarker(id);
        if (!m) return;
        if (!m.reqDows) m.reqDows = [];
        const has = m.reqDows.includes(dow);
        if (on && !has) m.reqDows.push(dow);
        else if (!on && has) m.reqDows = m.reqDows.filter(d => d !== dow);
        this.save();
    },

    removeMarker(id) {
        this.data.markers = this.data.markers.filter(m => m.id !== id);
        // ตารางที่เผยแพร่แล้วเป็นบันทึกแช่แข็ง ไม่แก้ — ช่องวาดเฉพาะเครื่องหมายที่ยังมีอยู่ จึงไม่ค้างบนจอ
        [this.data.schedules, this.data.staffBoard].forEach(root => Object.values(root || {}).forEach(month => {
            Object.values(month || {}).forEach(days => {
                Object.keys(days || {}).forEach(d => {
                    const left = (Array.isArray(days[d]) ? days[d] : [days[d]]).filter(x => x !== id);
                    if (left.length) days[d] = left; else delete days[d];
                });
            });
        }));
        this.save();
    },
    markerUsage(id) {
        const count = root => {
            let n = 0;
            Object.values(root || {}).forEach(month => Object.values(month || {}).forEach(days => Object.values(days || {}).forEach(v => {
                if ((Array.isArray(v) ? v : [v]).includes(id)) n++;
            })));
            return n;
        };
        return { draft: count(this.data.schedules), published: count(this.data.publishedSchedules) };
    },
});
