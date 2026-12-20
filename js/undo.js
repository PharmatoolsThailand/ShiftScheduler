// ย้อนกลับงานของแอดมิน — เก็บสำเนาก่อนลงมือ (อยู่ในหน่วยความจำ รีเฟรชแล้วหาย เพราะกินพื้นที่ localStorage เกินคุ้ม)
// ครอบคลุมเฉพาะข้อมูลในเครื่อง: สิ่งที่บันทึก/เผยแพร่ขึ้นชีตไปแล้วต้องบันทึกซ้ำหลังย้อน
const Undo = {
    FIELDS: ['schedules', 'locks', 'staff', 'markers', 'leaves', 'leaveOrder', 'positions', 'workplaces', 'splits', 'backoffice', 'customHolidays'],
    LIMIT: 20,
    stack: [],

    mark(label) {
        if (!App.isAdmin()) return;
        const snap = {};
        this.FIELDS.forEach(f => { snap[f] = App.data[f]; });
        this.stack.push({ label, snap: JSON.stringify(snap) });
        if (this.stack.length > this.LIMIT) this.stack.shift();
        this.render();
    },
    back() {
        const top = this.stack.pop();
        if (!top) return;
        Object.assign(App.data, JSON.parse(top.snap));
        App.save();
        UI.render();
        this.render();
    },
    render() {
        const btn = document.getElementById('undoBtn');
        if (!btn) return;
        const top = this.stack[this.stack.length - 1];
        btn.disabled = !top;
        btn.title = top ? `ย้อนกลับ: ${top.label} (Ctrl+Z)` : 'ยังไม่มีอะไรให้ย้อนกลับ';
    }
};
