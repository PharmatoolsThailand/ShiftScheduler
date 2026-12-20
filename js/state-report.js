// App: เครื่องหมาย/ตาราง Back Office + ค่าตั้งของสรุปเวร (ประเภทเวร · ราคา · กลุ่ม)
Object.assign(App, {
    // ---- Back office: เครื่องหมายชุดแยก + ตารางเบิกเวร (บุคลากรลงเอง ไม่ยุ่งการสุ่ม/เผยแพร่) ----
    getBoMarker(id) { return (this.data.boMarkers || []).find(m => m.id === id) || null; },
    // ไม่เคยตั้งกลุ่มงาน = ใช้ได้ทุกกลุ่ม (ของเดิมก่อนมีฟีเจอร์นี้)
    boMarkerInPos(m, posId) { return !!m && (!m.positions || m.positions.includes(posId)); },
    toggleBoMarkerPosition(id, posId, on) {
        const m = this.getBoMarker(id);
        if (!m) return;
        if (!m.positions) m.positions = this.allPosIds();
        m.positions = on ? m.positions.concat(m.positions.includes(posId) ? [] : [posId])
            : m.positions.filter(p => p !== posId);
        this.save();
    },
    addBoMarker() {
        const id = 'bo' + Date.now() + Math.floor(Math.random() * 1000);
        if (!this.data.boMarkers) this.data.boMarkers = [];
        this.data.boMarkers.push({ id, text: '', color: this.DEFAULT_COLOR, label: '', positions: this.allPosIds() });
        this.save();
        return id;
    },
    updateBoMarker(id, patch) { const m = this.getBoMarker(id); if (m) { Object.assign(m, patch); this.save(); } },
    removeBoMarker(id) {
        this.data.boMarkers = (this.data.boMarkers || []).filter(m => m.id !== id);
        Object.values(this.data.backoffice || {}).forEach(month => Object.values(month).forEach(days => {
            Object.keys(days).forEach(d => {
                const kept = (Array.isArray(days[d]) ? days[d] : [days[d]]).filter(x => x !== id);
                if (kept.length) days[d] = kept; else delete days[d];
            });
        }));
        this.save();
    },

    boMarkerUses(id) {
        let n = 0;
        Object.values(this.data.backoffice || {}).forEach(month => Object.values(month).forEach(days => Object.values(days).forEach(v => {
            if ((Array.isArray(v) ? v : [v]).includes(id)) n++;
        })));
        return n;
    },

    getBoCell(ymKey, staffId, day) {
        const m = this.data.backoffice && this.data.backoffice[ymKey] && this.data.backoffice[ymKey][staffId];
        const v = m && m[day];
        const ids = Array.isArray(v) ? v : (v ? [v] : []);
        // หน้าสรุปเวรลบเครื่องหมายได้แต่เขียนหมวด backoffice ไม่ได้ → id ที่ค้างในชีตต้องไม่นับเป็นเวร
        return ids.filter(id => this.getBoMarker(id));
    },
    setBoCell(ymKey, staffId, day, ids) {
        if (!this.data.backoffice) this.data.backoffice = {};
        if (!this.data.backoffice[ymKey]) this.data.backoffice[ymKey] = {};
        const m = this.data.backoffice[ymKey];
        if (!m[staffId]) m[staffId] = {};
        if (ids && ids.length) m[staffId][day] = ids.slice(0, 2); else delete m[staffId][day];
        if (this.isStaff()) {   // เจ้าหน้าที่ไม่มีหมวดให้บันทึก ต้องจำไว้ว่าแถวไหนยังไม่ขึ้นชีต (ดู sync-bo.js)
            const r = this.data.boDirty || (this.data.boDirty = {});
            (r[ymKey] || (r[ymKey] = {}))[staffId] = 1;
        }
        this.save();
    },

    // ---- ประเภทเวรสำหรับสรุปเงิน (kind) — ผูกกับเครื่องหมายตายตัว ระบบไม่เดาจากข้อความ ----
    // เวรหลัก: เช้า/บ่าย → แผ่น 1 · ดึก → แผ่น 1 (วันหยุด) หรือ แผ่น 3 (ธรรมดา ไม่มีเงิน) · SMC → แผ่น 2
    MARKER_KINDS: [['morning', 'เวรเช้า'], ['afternoon', 'เวรบ่าย'], ['night', 'เวรดึก'], ['smc', 'SMC'], ['none', 'ไม่นับ']],
    BO_KINDS: [['support', 'เวรสนับสนุน'], ['oncall', 'on call'], ['none', 'ไม่นับ']],
    // แผ่นในแบบฟอร์มเบิกเงิน · เครื่องหมายเวรหลักลงได้แผ่น 1-3 · เวร back office ลงแผ่น 4-5 (คิดเป็นชั่วโมง)
    SHEETS: [[1, 'แผ่น 1 เวรปกติ'], [2, 'แผ่น 2 SMC'], [3, 'แผ่น 3 ดึกวันธรรมดา'], [0, 'ไม่นับ']],
    BO_SHEETS: [[4, 'แผ่น 4 เวรสนับสนุน'], [5, 'แผ่น 5 on call'], [0, 'ไม่นับ']],
    // แผ่นเริ่มต้นของแต่ละประเภท [วันธรรมดา, วันหยุด] — ดึกวันธรรมดาไปแผ่น 3 (แลกเป็น off) · วันหยุดไปแผ่น 1
    KIND_SHEET: { morning: [1, 1], afternoon: [1, 1], night: [3, 1], smc: [2, 2], support: [4, 4], oncall: [5, 5], none: [0, 0] },
    SHEET_RATE: { 1: 'normal', 2: 'smc', 4: 'support', 5: 'oncall' },   // แผ่น 3 ไม่มีช่องจำนวนเงิน

    // ยังไม่ได้เลือกประเภทเอง → เดาจากช่วงเวลา/ข้อความ (ของเก่าใช้ได้ทันที · เลือกเองแล้วยึดตามที่เลือก)
    markerKind(m) {
        if (!m) return 'none';
        if (m.kind) return m.kind;
        if (this.isNoAfternoonMarker(m)) return 'none';                       // x = ตัวกันเวร
        if ((m.text || '').trim().toLowerCase() === 'smc') return 'smc';
        if (!m.work) return 'none';                                            // ไม่ติ๊ก "นับงาน"
        if (m.slot === 'night') return 'night';
        if (m.slot === 'afternoon') return 'afternoon';
        if (m.slot === 'morning' || m.slot === 'day') return 'morning';
        return 'none';
    },
    boMarkerKind(m) {
        if (!m) return 'none';
        if (m.kind) return m.kind;
        const t = (m.text || '').trim();
        if (/^\d+(\.\d+)?$/.test(t)) return 'support';
        if (/^บส/.test(t)) return 'oncall';
        return 'none';
    },
    // ชั่วโมงที่เบิกได้ของเวร back office 1 ครั้ง — กรอกเองได้ · ไม่กรอก = อ่านตัวเลขท้ายโค้ด ("4"→4, "บสi3"→3)
    boMarkerHours(m) {
        if (!m) return 0;
        if (m.hours === 0 || m.hours) return Number(m.hours) || 0;
        const g = (m.text || '').trim().match(/(\d+(?:\.\d+)?)\s*$/);
        return g ? Number(g[1]) : 0;
    },

    // ---- อัตราค่าตอบแทนสรุปเวร: กลุ่มงาน × ประเภทเวร × ชนิดวัน — ค่าเริ่มต้นตามแบบฟอร์มเบิกเงินของ รพ. ----
    // ราคาต่อ 1 เวร (แผ่น 1-2) หรือต่อ 1 ชั่วโมง (แผ่น 4-5) — ปรับรายเครื่องหมายทับได้ที่ reportMarks
    DEFAULT_REPORT_RATES: {
        normal: { weekday: 810, holiday: 810 },
        smc: { weekday: 500, holiday: 500 },
        support: { weekday: 50, holiday: 60 },
        oncall: { weekday: 101, holiday: 101 }
    },
    reportRates(posId) {
        const saved = (this.data.reportRates || {})[posId] || {};
        const out = {};
        Object.keys(this.DEFAULT_REPORT_RATES).forEach(k => {
            out[k] = {};
            Object.keys(this.DEFAULT_REPORT_RATES[k]).forEach(d => {
                const v = saved[k] && saved[k][d];
                out[k][d] = (v === 0 || v) ? Number(v) : this.DEFAULT_REPORT_RATES[k][d];
            });
        });
        return out;
    },
    // การตั้งค่าที่ใช้จริงของเครื่องหมาย 1 ตัวในกลุ่มงานนี้ — ไม่ได้ตั้งเอง = ตามประเภทเวร (kind)
    reportMark(posId, m, isBo) {
        const kind = isBo ? this.boMarkerKind(m) : this.markerKind(m);
        const def = this.KIND_SHEET[kind] || [0, 0];
        const saved = ((this.data.reportMarks || {})[posId] || {})[m.id] || {};
        const numOr = (v, d) => (v === 0 || v) ? Number(v) : d;
        const wdSheet = numOr(saved.wdSheet, def[0]), holSheet = numOr(saved.holSheet, def[1]);
        const rate = (sheet, holiday, own) => {
            if (own === 0 || own) return Number(own);
            const row = this.reportRates(posId)[this.SHEET_RATE[sheet]];
            if (!row) return 0;                                  // แผ่น 3 / ไม่นับ = ไม่มีเงิน
            const v = holiday ? row.holiday : row.weekday;
            return (v === 0 || v) ? v : 0;
        };
        return {
            wdSheet, holSheet,
            wdRate: rate(wdSheet, false, saved.wdRate),
            holRate: rate(holSheet, true, saved.holRate),
            sym: (saved.sym || '').trim() || (m.text || '').trim()
        };
    },
    // ---- กลุ่มในสรุปเวร = ตำแหน่ง × ประเภท (ปกติ/รายวัน) · คีย์กลุ่มใช้แทน posId ได้ทุกที่ที่อ่านค่าตั้งสรุปเวร ----
    REPORT_TYPES: [['normal', 'ปกติ'], ['daily', 'รายวัน']],
    groupKey(posId, type) { return type === 'daily' ? posId + '::daily' : posId; },
    parseGroupKey(key) {
        const i = String(key || '').indexOf('::');
        return i < 0 ? { posId: key, type: 'normal' } : { posId: String(key).slice(0, i), type: 'daily' };
    },
    staffReportType(staffId) { return ((this.data.reportStaffType || {})[staffId] === 'daily') ? 'daily' : 'normal'; },
    reportStaffFor(posId, type) { return Schedule.staffForPos(posId).filter(s => this.staffReportType(s.id) === type); },
    // แตกกลุ่มครั้งแรก = ก๊อปราคา/สัญลักษณ์ของกลุ่มเดิมมาตั้งต้น แล้วค่อยแก้แยกกันทีหลัง
    seedGroupConfig(key, posId) {
        const copy = o => JSON.parse(JSON.stringify(o));
        if (!this.data.reportMarks) this.data.reportMarks = {};
        if (!this.data.reportRates) this.data.reportRates = {};
        if (!this.data.reportMarks[key] && this.data.reportMarks[posId]) this.data.reportMarks[key] = copy(this.data.reportMarks[posId]);
        if (!this.data.reportRates[key] && this.data.reportRates[posId]) this.data.reportRates[key] = copy(this.data.reportRates[posId]);
    },
    setStaffReportType(staffId, type) {
        if (!this.data.reportStaffType) this.data.reportStaffType = {};
        const st = (this.data.staff || []).find(s => s.id === staffId);
        if (type === 'daily') {
            this.data.reportStaffType[staffId] = 'daily';
            if (st) this.seedGroupConfig(this.groupKey(st.pos, 'daily'), st.pos);
        } else delete this.data.reportStaffType[staffId];
        this.save();
    },
    // ตำแหน่งไหนไม่มีคนรายวัน ก็ไม่แตกกลุ่มเพิ่ม (เหลือกลุ่มเดียวชื่อเดิม)
    reportGroups() {
        const out = [];
        (this.data.positions || []).forEach(p => {
            const daily = this.reportStaffFor(p.id, 'daily').length;
            if (!daily) { out.push({ key: p.id, posId: p.id, type: 'normal', name: p.name }); return; }
            if (this.reportStaffFor(p.id, 'normal').length) out.push({ key: p.id, posId: p.id, type: 'normal', name: p.name });
            out.push({ key: this.groupKey(p.id, 'daily'), posId: p.id, type: 'daily', name: p.name + ' (รายวัน)' });
        });
        return out;
    },
    reportGroupName(key) {
        const g = this.reportGroups().find(x => x.key === key);
        if (g) return g.name;
        const p = this.getPosition(this.parseGroupKey(key).posId);
        return p ? p.name : '';
    },

    setReportMark(posId, markerId, field, val) {
        if (!this.data.reportMarks) this.data.reportMarks = {};
        const p = this.data.reportMarks[posId] || (this.data.reportMarks[posId] = {});
        const o = p[markerId] || (p[markerId] = {});
        if (val === '' || val == null) delete o[field];
        else o[field] = field === 'sym' ? String(val).trim() : Number(val);
        if (!Object.keys(o).length) delete p[markerId];
        this.save();
    },
    // ตั้งราคาทีเดียวทั้งกลุ่ม: เขียนราคาเริ่มต้นของประเภท + ล้างราคาที่เคยตั้งรายตัวไว้ (ทุกแถวจึงเห็นเลขเดียวกัน)
    setGroupRate(posId, rateKey, dayType, val, markerIds) {
        const own = dayType === 'holiday' ? 'holRate' : 'wdRate';
        const p = (this.data.reportMarks || {})[posId];
        if (p) (markerIds || []).forEach(id => { if (p[id]) delete p[id][own]; });
        this.setReportRate(posId, rateKey, dayType, val);
    },
    setReportRate(posId, rateKey, dayType, val) {
        if (!this.DEFAULT_REPORT_RATES[rateKey] || !(dayType in this.DEFAULT_REPORT_RATES[rateKey])) return;
        if (!this.data.reportRates) this.data.reportRates = {};
        const p = this.data.reportRates[posId] || (this.data.reportRates[posId] = {});
        if (!p[rateKey]) p[rateKey] = {};
        if (val === '' || val == null) delete p[rateKey][dayType];
        else p[rateKey][dayType] = Number(val);
        this.save();
    },

    // ชุดเครื่องหมาย back office เริ่มต้น (โค้ด/ประเภท/ชั่วโมง พร้อมใช้กับแผ่น 4-5)
    BO_PRESET: [1, 2, 3, 4, 5, 6, 7, 8].map(n =>
        ({ text: String(n), color: '#ccfbf1', label: 'เวรสนับสนุน ' + n + ' ชม.', kind: 'support', hours: n })
    ).concat([1, 2, 3, 4].map(n =>
        ({ text: 'บสi' + n, color: '#ffedd5', label: 'on call (i) ' + n + ' ชม.', kind: 'oncall', hours: n })
    )).concat([1, 2, 3, 4].map(n =>
        ({ text: 'บสo' + n, color: '#ede9fe', label: 'on call (o) ' + n + ' ชม.', kind: 'oncall', hours: n })
    )),
    // เพิ่มเฉพาะโค้ดที่ยังไม่มี — ของเดิมและเวรที่ลงไว้แล้วไม่ถูกแตะ
    seedBoPreset() {
        if (!this.data.boMarkers) this.data.boMarkers = [];
        const have = new Set(this.data.boMarkers.map(m => (m.text || '').trim()));
        let added = 0;
        this.BO_PRESET.forEach((p, i) => {
            if (have.has(p.text)) return;
            this.data.boMarkers.push({ id: 'bo' + Date.now() + i, ...p });
            added++;
        });
        if (added) this.save();
        return added;
    },
});
