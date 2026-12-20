// จำลายนิ้วมือของข้อมูลชุดล่าสุดที่ตรงกับชีต — ตัวตัดสินเดียวว่าหมวดไหนต้องส่งขึ้นชีต
//   อยู่รอดข้ามการรีเฟรช: เปิดหน้าใหม่แล้วบันทึกยังส่งเฉพาะที่แก้ ไม่ต้องส่งก้อนเต็มไปทับงานของคนอื่น
//   เก็บแยกจาก App.data → ไม่ถูกส่งขึ้นชีต
const SyncMark = {
    KEY: 'ss_syncMark2',
    _mem: null,   // เบราว์เซอร์ที่ปิด storage ยังต้องส่งเฉพาะที่แก้ได้ระหว่างเปิดหน้านี้
    // หน้าสรุปเวรเขียนได้แค่หมวด report กับ 3 ฟิลด์นี้ (ต้องตรงกับ PATCH_FIELDS ใน apps-script)
    REPORT_FIELDS: ['reportPass', 'unit', 'boMarkers'],
    VIEW_FIELDS: ['year', 'month', 'activeDraft'],   // เดือน/ร่างที่กำลังดู ไม่ใช่งานที่ต้องบันทึก
    LABELS: {
        meta: 'ตั้งค่าระบบ', settings: 'ตั้งค่าเวร', schedules: 'ตารางเวร', locks: 'ตารางเวร',
        pubsched: 'ตารางเผยแพร่', leaves: 'วันลา', backoffice: 'Back Office', report: 'สรุปเวร'
    },

    // ค่าตรงกัน = ไม่ส่งขึ้นชีต จึงใช้ 2 ค่าคู่กับความยาว ให้โอกาสชนกันแทบเป็นศูนย์
    hash(str) {
        let a = 5381, b = 52711;
        for (let i = 0; i < str.length; i++) {
            const c = str.charCodeAt(i);
            a = (a * 33 + c) | 0;
            b = Math.imul(b ^ c, 16777619);
        }
        return str.length + ':' + a + ':' + b;
    },
    // แค่เปิดดูร่าง 2/3 ก็สร้างกิ่งว่างใน schedules — ยังไม่มีงานจริง ไม่ควรขึ้นว่ายังไม่บันทึก
    prune(v) {
        if (Array.isArray(v) || v === null || typeof v !== 'object') return v;
        const out = {};
        Object.keys(v).sort().forEach(k => {
            const c = this.prune(v[k]);
            const empty = c === undefined || (Array.isArray(c) ? !c.length : (c && typeof c === 'object' && !Object.keys(c).length));
            if (!empty) out[k] = c;
        });
        return out;
    },
    print(src) {
        const data = src || App.data;
        const sections = {}, staff = {};
        Object.keys(App.SECTION_FIELDS).forEach(sec => {
            const v = App.sectionValue(sec, data);
            if (sec === 'meta') this.VIEW_FIELDS.forEach(f => { delete v[f]; });
            sections[sec] = this.hash(JSON.stringify(this.prune(v)));
        });
        (data.staff || []).forEach(p => { staff[p.id] = this.hash(JSON.stringify(this.prune(p))); });
        const fields = {};
        this.REPORT_FIELDS.forEach(f => { fields[f] = this.hash(JSON.stringify(this.prune({ v: data[f] }))); });
        return { sections, staff, fields };
    },
    // ver = เลขรุ่นข้อมูลของชีตที่ลายนิ้วมือชุดนี้ตรงกับ · ส่งกลับไปตอนบันทึก (baseVer) ให้ backend กันเครื่องข้อมูลเก่าเขียนทับ
    // ไม่รู้ ver (ดึงไม่ผ่าน/backend รุ่นเก่าไม่ส่งมา) = '' → ไม่ส่ง baseVer → backend ยอมให้เขียนเหมือนเดิม
    set(src, ver) {
        this._mem = Object.assign({ at: Date.now(), ver: String(ver || '') }, this.print(src));
        try { localStorage.setItem(this.KEY, JSON.stringify(this._mem)); } catch (e) { /* ใช้ _mem แทน */ }
    },
    ver() { const m = this.read(); return (m && m.ver) || ''; },
    read() {
        try { return JSON.parse(localStorage.getItem(this.KEY)) || this._mem; } catch (e) { return this._mem; }
    },
    // สิ่งที่ต้องส่งขึ้นชีต: { sections:{หมวดที่แก้}, staff:{upsert,remove}|null }
    diff() {
        const mark = this.read() || { sections: {}, staff: {} }, cur = this.print();
        const sections = {};
        Object.keys(cur.sections).forEach(sec => { if (cur.sections[sec] !== mark.sections[sec]) sections[sec] = App.sectionValue(sec); });
        const upsert = (App.data.staff || []).filter(p => cur.staff[p.id] !== mark.staff[p.id]);
        const remove = Object.keys(mark.staff).filter(id => !(id in cur.staff));
        return { sections, staff: (upsert.length || remove.length) ? { upsert, remove } : null };
    },
    // ทั้งก้อนของหมวด meta/settings จากหน้าสรุปเวรจะทับค่าที่ admin เพิ่งแก้ จึงส่งเป็นรายฟิลด์
    reportDiff() {
        const mark = this.read() || { sections: {}, fields: {} }, cur = this.print();
        const sections = {}, fields = {};
        if (cur.sections.report !== mark.sections.report) sections.report = App.sectionValue('report');
        this.REPORT_FIELDS.forEach(f => { if (cur.fields[f] !== (mark.fields || {})[f]) fields[f] = App.data[f]; });
        return { sections, staff: null, fields: Object.keys(fields).length ? fields : null };
    },
    // ชื่อหมวดที่ข้อมูลในเครื่องต่างจากลายนิ้วมือที่ให้มา
    labelsAgainst(mark) {
        const cur = this.print(), labels = [];
        Object.keys(cur.sections).forEach(sec => {
            const label = this.LABELS[sec];
            if (cur.sections[sec] !== mark.sections[sec] && !labels.includes(label)) labels.push(label);
        });
        const ids = new Set([...Object.keys(cur.staff), ...Object.keys(mark.staff || {})]);
        let people = 0;
        ids.forEach(id => { if (cur.staff[id] !== (mark.staff || {})[id]) people++; });
        if (people) labels.push(`บุคลากร ${people} คน`);
        return labels;
    },
    // null = เครื่องนี้ยังไม่เคยดึง/บันทึกกับชีต · { at, labels:[] } = ว่างแปลว่าตรงกับชีตแล้ว
    changes() {
        const mark = this.read();
        if (!mark || !mark.sections) return null;
        return { at: mark.at, labels: this.labelsAgainst(mark) };
    }
};
