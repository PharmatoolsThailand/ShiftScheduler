// สรุปเวรรายเดือน → ชุดข้อมูล 5 แผ่นของแบบฟอร์มเบิกเงิน (report-ui พรีวิว · report-export เขียน Excel)
// เครื่องหมายไหนลงแผ่นไหน/ราคาเท่าไร/แสดงเป็นสัญลักษณ์อะไร อ่านจาก App.reportMark(posId, marker) — ตั้งได้ที่แท็บสรุปเวร
const ReportData = {
    // ลำดับแสดงในช่องวันเดียวกัน: เช้า → บ่าย → ดึก (ให้ออกมาเป็น "ช/บ" เหมือนแบบฟอร์ม)
    slotRank(m, cat) {
        const f = App.slotFlags(m, cat);
        return f.morning ? 0 : f.afternoon ? 1 : f.night ? 2 : 3;
    },

    // อัตราของแถวในแบบฟอร์ม: ทุกเวรของคนนี้ราคาเดียวกัน → โชว์เลข · ราคาปนกัน → เว้นว่าง (เงินรวมยังถูก)
    uniform(set) { return set.size === 1 ? [...set][0] : null; },

    // ตารางที่ใช้จริง = ตารางที่เผยแพร่ + การแลกเวรของเจ้าหน้าที่เท่านั้น (ร่างที่ยังไม่เผยแพร่ไม่นับ)
    cellReader(ymKey, staffId) {
        const ov = (App.data.swapOverlay || {})[ymKey];
        const src = (ov && ov[staffId]) || ((App.data.publishedSchedules || {})[ymKey] || {})[staffId] || {};
        return day => { const v = src[day]; return Array.isArray(v) ? v.slice() : (v ? [v] : []); };
    },

    build(groupKey) {
        const grp = App.parseGroupKey(groupKey);
        const posId = grp.posId;
        const year = App.data.year, month = App.data.month;
        const ymKey = App.ymKey(year, month);
        const days = Schedule.daysInMonth(year, month);
        const pos = App.getPosition(posId);

        const dayInfo = [];
        for (let d = 1; d <= days; d++) {
            const dow = Schedule.dayOfWeek(year, month, d);
            const cat = Schedule.dayCategory(year, month, d);
            dayInfo.push({ day: d, dow, dowName: Schedule.DOW_NAMES[dow], cat, holiday: cat !== 'weekday' });
        }

        const normal = [], smc = [], night = [], support = [], oncall = [];
        const cfgCache = { mk: {}, bo: {} };
        const cfgOf = (m, isBo) => {
            const box = isBo ? cfgCache.bo : cfgCache.mk;
            return box[m.id] || (box[m.id] = App.reportMark(groupKey, m, isBo));
        };
        const add = (row, d, txt) => { row.cells[d] = (row.cells[d] ? row.cells[d] + '/' : '') + txt; };

        const published = App.posPublished(posId, ymKey);
        (published ? App.reportStaffFor(posId, grp.type) : []).forEach(s => {
            const read = this.cellReader(ymKey, s.id);
            const nRow = { id: s.id, name: s.name, cells: {}, count: 0, amount: 0, _r: new Set() };
            const sRow = { id: s.id, name: s.name, cells: {}, count: 0, amount: 0, _r: new Set() };
            const dRow = { id: s.id, name: s.name, cells: {}, count: 0 };
            const supRow = { id: s.id, name: s.name, cells: {}, wdHours: 0, holHours: 0, amount: 0 };
            const ocRow = { id: s.id, name: s.name, cells: {}, hours: 0, amount: 0, _r: new Set() };

            for (let d = 1; d <= days; d++) {
                const cat = dayInfo[d - 1].cat, holiday = dayInfo[d - 1].holiday;
                const texts = [];
                read(d).map(id => App.getMarker(id)).filter(Boolean)
                    .sort((a, b) => this.slotRank(a, cat) - this.slotRank(b, cat))
                    .forEach(m => {
                        const c = cfgOf(m, false);
                        const sheet = holiday ? c.holSheet : c.wdSheet;
                        const r = holiday ? c.holRate : c.wdRate;
                        if (sheet === 1) { texts.push(c.sym); nRow.count++; nRow.amount += r; nRow._r.add(r); }
                        else if (sheet === 2) { add(sRow, d, c.sym); sRow.count++; sRow.amount += r; sRow._r.add(r); }
                        else if (sheet === 3) { add(dRow, d, c.sym); dRow.count++; }   // ไม่มีจำนวนเงิน (แลกเป็นวันหยุด)
                    });
                if (texts.length) nRow.cells[d] = texts.join('/');

                App.getBoCell(ymKey, s.id, d).map(id => App.getBoMarker(id)).filter(Boolean).forEach(m => {
                    const hours = App.boMarkerHours(m);
                    if (!hours) return;
                    if (!App.boMarkerInPos(m, posId)) return;   // เครื่องหมาย back office ของกลุ่มอื่น
                    const c = cfgOf(m, true);
                    const sheet = holiday ? c.holSheet : c.wdSheet;
                    const r = holiday ? c.holRate : c.wdRate;
                    if (sheet === 4) {
                        supRow.cells[d] = (supRow.cells[d] ? supRow.cells[d] + '+' : '') + hours;
                        if (holiday) supRow.holHours += hours; else supRow.wdHours += hours;
                        supRow.amount += hours * r;
                    } else if (sheet === 5) {
                        ocRow.cells[d] = (ocRow.cells[d] ? ocRow.cells[d] + ' ' : '') + (c.sym || hours);
                        ocRow.hours += hours; ocRow.amount += hours * r; ocRow._r.add(r);
                    }
                });
            }

            [nRow, sRow, ocRow].forEach(r => { r.rate = this.uniform(r._r); delete r._r; });
            if (nRow.count) normal.push(nRow);
            if (sRow.count) smc.push(sRow);
            night.push(dRow);                 // แผ่นดึก-off โชว์ทุกคนในกลุ่ม (ไม่ใช่ใบเบิกเงิน)
            if (supRow.wdHours || supRow.holHours) support.push(supRow);
            if (ocRow.hours) oncall.push(ocRow);
        });

        const sum = (rows, f) => rows.reduce((a, r) => a + (r[f] || 0), 0);
        return {
            groupKey, type: grp.type, posId, posName: App.reportGroupName(groupKey),
            unitName: (App.data.unit || '').trim() || (pos ? pos.name : ''),   // ชื่อหน่วยงานบนหัวแบบฟอร์ม
            year, month, monthName: Schedule.MONTH_NAMES[month - 1], ymKey, days, dayInfo,
            published,
            normal: { rows: normal, count: sum(normal, 'count'), amount: sum(normal, 'amount') },
            smc: { rows: smc, count: sum(smc, 'count'), amount: sum(smc, 'amount') },
            night: { rows: night, count: sum(night, 'count') },
            support: {
                rows: support, wdHours: sum(support, 'wdHours'),
                holHours: sum(support, 'holHours'), amount: sum(support, 'amount')
            },
            oncall: { rows: oncall, hours: sum(oncall, 'hours'), amount: sum(oncall, 'amount') }
        };
    }
};
