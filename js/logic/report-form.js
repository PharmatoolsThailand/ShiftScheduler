// สเปกแบบฟอร์มเบิกเงิน 5 แผ่น — ใช้ร่วมกันระหว่างพรีวิวกระดาษ (report-paper) กับไฟล์ Excel (report-export)
// ข้อความหัวกระดาษแก้ได้ทุกบรรทัดในหน้าพรีวิว → เก็บที่ App.data.reportForm[key].head (ว่าง = ค่าเริ่มต้นด้านล่าง)
// ใช้ตัวแทนค่า {เดือน} {ปี} {หน่วยงาน} ในข้อความได้ — ตอนแสดง/พิมพ์จะเติมค่าจริงให้เอง
const ReportForm = {
    HOSPITAL: 'โรงพยาบาลสมเด็จพระยุพราชเดชอุดม',
    TOKENS: 'ใช้ {เดือน} {ปี} {หน่วยงาน} แทนค่าอัตโนมัติได้',

    MONEY_COLS: [
        { key: 'rate', title: 'อัตรา\nค่าตอบแทน', mm: 14, xl: 10, value: r => (r.rate === 0 || r.rate) ? r.rate : '', fmt: '#,##0' },
        { key: 'amount', title: 'จำนวนเงิน', mm: 17, xl: 12, value: r => r.amount, fmt: '#,##0' },
        { key: 'sign', title: 'ลายมือชื่อ\nผู้รับเงิน', mm: 24, xl: 17 }
    ],

    SHEETS: [
        {
            key: 's1', xlName: '1.เวรปกติ', tab: 'แผ่น 1 เวรปกติ', sec: 'normal',
            head: ['หลักฐานการเบิกจ่ายเงินค่าตอบแทนปฏิบัติงานนอกเวลาราชการและวันหยุดราชการ',
                'ที่ปฏิบัติงานนอกเวลาราชการและวันหยุดราชการ โรงพยาบาลสมเด็จพระยุพราชเดชอุดม',
                'ประจำเดือน......{เดือน}.......พ.ศ. {ปี}......',
                'หน่วยงาน..............{หน่วยงาน}............'],
            count: { key: 'count', title: 'จำนวนวันที่\nปฏิบัติงาน (*)', mm: 15, xl: 11, value: r => r.count, fmt: '#,##0.##' }
        },
        {
            key: 's2', xlName: '2.SMC', tab: 'แผ่น 2 SMC', sec: 'smc',
            head: ['หลักฐานการเบิกจ่ายเงินค่าตอบแทนปฏิบัติงานนอกเวลาราชการและวันหยุดราชการ',
                'ที่ปฏิบัติงานนอกเวลาราชการและวันหยุดราชการ โรงพยาบาลสมเด็จพระยุพราชเดชอุดม',
                'ประจำเดือน......{เดือน}.......พ.ศ. {ปี}......(เวร SMC)',
                'หน่วยงาน..............{หน่วยงาน}............'],
            count: { key: 'count', title: 'จำนวนวันที่\nปฏิบัติงาน (*)', mm: 15, xl: 11, value: r => r.count, fmt: '#,##0.##' }
        },
        {
            key: 's3', xlName: '3.ดึกวันธรรมดา', tab: 'แผ่น 3 ดึกวันธรรมดา', sec: 'night', noMoney: true, cols: [],
            head: ['ตารางขึ้นปฏิบัติงานนอกเวลาราชการกลุ่มงาน{หน่วยงาน} ประจำเดือน {เดือน} {ปี}   (ปฏิบัติงานจริง-off ดึก)']
        },
        {
            key: 's4', xlName: '4.เวรสนับสนุน', tab: 'แผ่น 4 เวรสนับสนุน', sec: 'support',
            head: ['หลักฐานการเบิกจ่ายเงินค่าตอบแทนปฏิบัติงานนอกเวลาราชการและวันหยุดราชการ',
                'ส่วนราชการ โรงพยาบาลสมเด็จพระยุพราชเดชอุดม',
                'ประจำเดือน......{เดือน}.......พ.ศ. {ปี}......(เวรสนับสนุน)',
                'กลุ่มงาน..............{หน่วยงาน}............'],
            indexTitle: 'ลำดับที่', dayGroup: 'วันที่ปฏิบัติงาน / จำนวนชั่วโมง',
            colGroup: { title: 'จำนวนเวลาปฏิบัติงาน', cols: ['wd', 'hol'] },
            totalLeft: 'รวมเงินจ่ายทั้งสิ้น (ตัวอักษร)',
            cols: [
                { key: 'wd', title: 'วันปกติ\n(ชั่วโมง)', mm: 12, xl: 9, value: r => r.wdHours || '', fmt: '#,##0.##' },
                { key: 'hol', title: 'วันหยุด\n(ชั่วโมง)', mm: 12, xl: 9, value: r => r.holHours || '', fmt: '#,##0.##' },
                { key: 'amount', title: 'จำนวนเงิน', mm: 16, xl: 12, value: r => r.amount, fmt: '#,##0.00' },
                { key: 'sign', title: 'ลายมือชื่อ\nผู้รับเงิน', mm: 22, xl: 17 },
                { key: 'date', title: 'วัน เดือน ปี\nที่รับเงิน', mm: 15, xl: 12 },
                { key: 'note', title: 'หมายเหตุ', mm: 13, xl: 11 }
            ],
            totals: sec => ({ wd: sec.wdHours, hol: sec.holHours, amount: sec.amount })
        },
        {
            key: 's5', xlName: '5.on call', tab: 'แผ่น 5 on call', sec: 'oncall',
            head: ['หลักฐานการเบิกจ่ายเงินค่าตอบแทนปฏิบัติงานนอกเวลาราชการและวันหยุดราชการ',
                'ที่ปฏิบัติงานนอกเวลาราชการและวันหยุดราชการ โรงพยาบาลสมเด็จพระยุพราชเดชอุดม',
                'ประจำเดือน......{เดือน}.......พ.ศ. {ปี}......(เวร on Call)',
                'หน่วยงาน..............{หน่วยงาน}............'],
            count: { key: 'count', title: 'จำนวนชั่วโมงที่\nปฏิบัติงาน (*)', mm: 15, xl: 11, value: r => r.hours, fmt: '#,##0.##' }
        }
    ],

    spec(key) { return this.SHEETS.find(s => s.key === key) || null; },

    // คอลัมน์สรุปท้ายตาราง (แผ่นเงิน = จำนวน + อัตรา + จำนวนเงิน + ลายมือชื่อ)
    cols(spec) {
        return spec.cols || [spec.count].concat(this.MONEY_COLS);
    },
    // แถวรวมของแบบฟอร์มไม่ใส่ยอดจำนวนวัน/ชั่วโมง (ตามฟอร์มจริง) — ใส่แค่คำว่า "รวม" กับจำนวนเงิน
    totals(spec, sec) {
        if (spec.totals) return spec.totals(sec);
        return { rate: this.label(spec.key, 'totalWord', 'รวม'), amount: sec.amount };
    },
    totalText(sec) { return '(' + BahtText.convert(sec.amount) + ')'; },

    // ---- ข้อความหัวกระดาษ: เก็บแบบดิบ (มี {เดือน} ฯลฯ) · fill() ใช้ตอนแสดงและตอนเขียน Excel ----
    head(key) {
        const spec = this.spec(key) || {};
        const saved = (App.data.reportForm || {})[key] || {};
        return Array.isArray(saved.head) ? saved.head : (spec.head || []);
    },
    setLine(key, i, text) {
        const lines = this.head(key).slice();
        lines[i] = text;
        if (!App.data.reportForm) App.data.reportForm = {};
        const o = App.data.reportForm[key] || (App.data.reportForm[key] = {});
        o.head = lines;
        App.save();
    },
    // ---- ข้อความคงที่บนตาราง (หัวคอลัมน์ / คำว่ารวม) แก้ได้ในหน้าพรีวิว → เก็บทับค่าเริ่มต้นไว้ที่ labels ----
    label(key, id, def) {
        const saved = ((App.data.reportForm || {})[key] || {}).labels || {};
        return saved[id] === undefined ? def : saved[id];
    },
    setLabel(key, id, text) {
        if (!App.data.reportForm) App.data.reportForm = {};
        const o = App.data.reportForm[key] || (App.data.reportForm[key] = {});
        if (!o.labels) o.labels = {};
        o.labels[id] = text;
        App.save();
    },

    // ---- กล่องข้อความใต้ตาราง: 1 บรรทัด = เต็มความกว้างกระดาษ · ใช้ร่วมทุกเดือน (ไม่ผูกกับเดือนไหน) ----
    NOTE_DEF: { t: '', size: 13, bold: false, underline: false, align: 'left' },
    SIZE_MIN: 8, SIZE_MAX: 28,
    _normNote(n) {
        if (Array.isArray(n)) {   // ของเดิมเป็น 3 ช่อง [ซ้าย,กลาง,ขวา] → ยุบเป็นบรรทัดเดียว จัดตามช่องที่เคยพิมพ์
            const align = n[2] ? 'right' : (n[1] ? 'center' : 'left');
            return Object.assign({}, this.NOTE_DEF, { t: n.filter(x => x).join('   '), align });
        }
        return Object.assign({}, this.NOTE_DEF, n || {});
    },
    notes(key) {
        const saved = (App.data.reportForm || {})[key] || {};
        return (Array.isArray(saved.notes) ? saved.notes : []).map(n => this._normNote(n));
    },
    _notes(key) {
        if (!App.data.reportForm) App.data.reportForm = {};
        const o = App.data.reportForm[key] || (App.data.reportForm[key] = {});
        o.notes = (Array.isArray(o.notes) ? o.notes : []).map(n => this._normNote(n));
        return o.notes;
    },
    setNote(key, row, patch) {
        const rows = this._notes(key);
        if (!rows[row]) return;
        if (patch.size !== undefined) patch.size = Math.max(this.SIZE_MIN, Math.min(this.SIZE_MAX, patch.size));
        Object.assign(rows[row], patch);
        App.save();
    },
    addNoteRow(key) {
        this._notes(key).push(Object.assign({}, this.NOTE_DEF));
        App.save();
    },
    delNoteRow(key, row) {
        const rows = this._notes(key);
        rows.splice(row, 1);
        App.save();
    },

    fill(line, model) {
        return String(line)
            .replace(/\{เดือน\}/g, model.monthName)
            .replace(/\{ปี\}/g, model.year)
            .replace(/\{หน่วยงาน\}/g, model.unitName);
    },
    headLines(key, model) {
        return this.head(key).map(l => ({ raw: l, text: this.fill(l, model) }));
    }
};
