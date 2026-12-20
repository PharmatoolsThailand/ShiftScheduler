// เจ้าหน้าที่ลงเวร Back Office ของตัวเองขึ้นชีต — เดิมอยู่แค่ในเครื่อง โหลดข้อมูลรอบถัดไปก็ถูกทับ
//   แถวที่ยังไม่ขึ้นชีตจำใน data.boDirty (ไม่อยู่ใน SECTION_FIELDS จึงไม่ถูกส่งไปกับการบันทึกของ admin)
const BoSync = {
    POST_MS: [20000, 32000, 45000],

    dirty() { return App.data.boDirty || {}; },
    hasDirty() { return Object.values(this.dirty()).some(m => Object.keys(m).length); },
    cells(ym, id) { return ((App.data.backoffice || {})[ym] || {})[id] || {}; },

    // ทุกทางที่รับข้อมูลจากชีต (App.loadFrom) ต้องไม่ทับแถวที่ยังไม่ได้ส่ง
    snapshot() {
        const out = [];
        Object.keys(this.dirty()).forEach(ym => Object.keys(this.dirty()[ym]).forEach(id => {
            out.push({ ym, id, cells: JSON.parse(JSON.stringify(this.cells(ym, id))) });
        }));
        return out;
    },
    restore(list) {
        list.forEach(x => {
            const root = App.data.backoffice || (App.data.backoffice = {});
            (root[x.ym] || (root[x.ym] = {}))[x.id] = x.cells;
        });
    },

    // คืนข้อความ error หรือ '' เมื่อสำเร็จ/ไม่มีอะไรต้องส่ง
    async push() {
        const months = Object.keys(this.dirty()).filter(ym => Object.keys(this.dirty()[ym]).length);
        for (const ym of months) {
            const rows = Object.keys(this.dirty()[ym]).map(id => ({ staffId: id, cells: JSON.parse(JSON.stringify(this.cells(ym, id))) }));
            const json = await Auth.postJson({ action: 'bo', ym, rows }, { timeouts: this.POST_MS });
            if (!json.ok) return 'บันทึกเวร Back Office ไม่สำเร็จ: ' + json.error + ' — กดบันทึกอีกครั้ง';
            rows.forEach(r => {   // แก้เพิ่มระหว่างรอ = ค้างไว้ส่งรอบหน้า
                if (JSON.stringify(this.cells(ym, r.staffId)) === JSON.stringify(r.cells)) delete this.dirty()[ym][r.staffId];
            });
            if (!Object.keys(this.dirty()[ym]).length) delete this.dirty()[ym];
        }
        App.save();
        return '';
    }
};
