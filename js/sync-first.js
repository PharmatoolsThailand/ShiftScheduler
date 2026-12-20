// บันทึกครั้งแรกของเครื่อง: เทียบกับชีตจริง ถ้าต่างให้ยืนยันก่อนทับ (2 ปุ่มพอ — ปุ่มดึงข้อมูลทำให้คนอื่นสับสน ผู้ใช้สั่งเอาออก)
//   ส่งเฉพาะส่วนที่ต่าง เซิร์ฟเวอร์ปฏิเสธการส่งก้อนเต็มอยู่แล้วถ้าชีตมีรายชื่อ
const FirstSync = {
    SHEET_WINS: ['publishedSchedules', 'publishedPos', 'publishedDraft', 'published', 'publishedAt', 'adminPass', 'reportPass', 'boMarkers'],

    // true = บันทึกต่อได้ · false = หยุด (ยกเลิก / เครื่องว่าง / ต่อชีตไม่ได้)
    async ensure() {
        if (App.hasBaseline()) return true;
        if (!App.isAdmin() || typeof AdminBar === 'undefined') {   // หน้าสรุปเวรไม่มีสิทธิ์ทับข้อมูลทั้งชุด
            Auth.setSyncStatus('กด "ดึงล่าสุด" ก่อนบันทึก', 'err');
            return false;
        }
        const st = UI.el('publishStatus');
        if (st) { st.textContent = 'กำลังเทียบกับชีต...'; st.className = 'publish-status busy'; }
        let server;
        try { server = await Auth.fetchPublished(); }
        catch (e) { server = null; }
        if (st) st.className = 'publish-status';   // เลิกกันทับแล้ว ไม่งั้นกดยกเลิกในกล่องถาม ข้อความ "กำลังเทียบ" จะค้าง
        if (!server) {
            Auth.setSyncStatus('ยังบันทึกไม่ได้ — เชื่อมต่อชีตไม่สำเร็จ ลองใหม่อีกครั้ง', 'err');
            AdminBar.settle();
            return false;
        }
        if (!(server.staff || []).length) return true;   // ชีตว่างจริง ไม่มีอะไรให้ทับ

        // เครื่องที่ไม่มีรายชื่อไม่มีงานให้บันทึก ส่งไปมีแต่จะล้างรายชื่อทุกคนบนชีต
        if (!(App.data.staff || []).length) {
            Auth.adopt(server);
            Auth.setSyncStatus('เครื่องนี้ยังไม่มีข้อมูล — ดึงจากชีตมาให้แล้ว ยังไม่ได้บันทึกอะไร', 'ok');
            AdminBar.settle();
            return false;
        }
        // "บันทึก" ไม่ใช่ "เผยแพร่": เครื่องที่ข้อมูลเก่าต้องไม่ย้อนตารางที่เจ้าหน้าที่เห็น (pubAt เปลี่ยน = การแลกเวรทั้งเดือนหาย) หรือรหัสผ่าน
        const before = {};
        this.SHEET_WINS.concat('staff').forEach(f => { before[f] = App.data[f]; });
        this.SHEET_WINS.forEach(f => { if (server[f] !== undefined) App.data[f] = server[f]; });
        // คนที่มีแต่บนชีตคือเครื่องอื่นเพิ่มไว้ ไม่ใช่คนที่เครื่องนี้ลบ
        const mine = new Set(App.data.staff.map(s => s.id));
        App.data.staff = App.data.staff.concat(server.staff.filter(p => !mine.has(p.id)));

        // เทียบหลังรวมแล้ว รายการในกล่องจึงมีแต่ส่วนที่จะถูกทับจริง
        const labels = SyncMark.labelsAgainst(SyncMark.print(server));
        if (labels.length && !await Dialog.confirm({
            title: 'เครื่องนี้ยังไม่เคยซิงก์กับชีต',
            html: `<p class="pa-what">ข้อมูลในเครื่องนี้ต่างจากบนชีต ระบบบอกไม่ได้ว่าฝั่งไหนใหม่กว่า</p>
                <div class="pa-box warn"><b>${UI.ic('alert')} ส่วนที่จะถูกทับบนชีต</b><p>${labels.map(l => UI.esc(l)).join(' · ')}</p></div>
                <p class="pa-note">ส่วนที่ไม่ได้ต่างกันจะไม่ถูกแตะ · ตารางที่เผยแพร่แล้วและรหัสผ่านไม่เปลี่ยน</p>`,
            ok: 'ยืนยันการบันทึก',
            danger: true
        })) {
            Object.assign(App.data, before);
            AdminBar.render();
            return false;
        }
        SyncMark.set(server, server.__ver);   // เทียบกับของบนชีต (+จำรุ่น) → ส่งทับเฉพาะส่วนที่ต่าง ส่วนที่ตรงกันไม่ต้องเขียนซ้ำ
        App.save();
        UI.render();
        return true;
    }
};
