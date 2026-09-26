// Bootstrap ของหน้า report.html — มีแค่ส่วนสรุปเวร (ไม่มีแท็บ admin · แก้ตารางเวรไม่ได้)
// ใช้ข้อมูลชุดเดียวกับหน้าหลักผ่าน Google Sheet · บันทึกได้เฉพาะหมวด report (ราคา/สัญลักษณ์/ข้อความบนกระดาษ)
const ReportPage = {
    boot() {
        App.loadSession();
        App.load();
        Auth.initUrl();
        if (App.isStaff()) App.logout();   // session ของหน้าแลกเวรใช้กับหน้านี้ไม่ได้
        UI.render = () => ReportUI.render();   // หน้านี้ไม่มี DOM ของตารางเวร/บุคลากร
        Settings.initMenus();
        this.fillMonths();
        this.bind();
        ReportUI.bind();
        Auth.loadGatePreview = () => this.loadGate();   // หน้านี้ไม่มีรายชื่อให้เลือก — ดึงข้อมูลแบบของหน้านี้แทน
        Auth.applyRole();
        Auth.showLastFetch();
        if (App.session.role) {
            ReportUI.render();
            if (Auth.validUrl()) Auth.refresh();   // เปิดหน้ามา = เอาตารางที่เผยแพร่ล่าสุดเสมอ
        }
        this.hint();
    },

    fillMonths() {
        UI.el('monthSelect').innerHTML = Schedule.MONTH_NAMES.map((n, i) => `<option value="${i + 1}">${n}</option>`).join('');
        this.syncMonth();
    },
    syncMonth() {
        UI.el('monthSelect').value = App.data.month;
        UI.el('yearInput').value = App.data.year;
    },
    shiftMonth(d) {
        let m = App.data.month + d, y = App.data.year;
        if (m < 1) { m = 12; y--; } else if (m > 12) { m = 1; y++; }
        App.data.month = m; App.data.year = y;
        this.applyMonth();
    },
    applyMonth() {
        App.save();
        this.syncMonth();
        ReportUI.render();
    },

    // ดึงรายการที่เผยแพร่มาก่อน login — ได้ทั้งรหัสหน้าสรุปเวรที่ตั้งไว้ และข้อมูลไว้ใช้ต่อหลัง login
    async loadGate() {
        const msg = UI.el('loginMsg');
        msg.textContent = 'กำลังเชื่อมต่อ...';
        try {
            const data = await Auth.fetchPublished();
            if (data) Auth._preview = data;
            msg.textContent = data ? '' : 'ยังไม่มีข้อมูลบน Google Sheet — ให้ Admin บันทึก/เผยแพร่ก่อน';
        } catch (e) {
            msg.textContent = 'เชื่อมต่อไม่สำเร็จ: ' + e.message;
        }
        this.hint();
    },
    hint() {
        const el = UI.el('reportHint');
        el.textContent = Auth.storedReportPass() ? '' : '⚠ ยังไม่ได้ตั้งรหัสหน้าสรุปเวร — พิมพ์รหัสที่ต้องการแล้วกดเข้าสู่ระบบเพื่อตั้งครั้งแรก';
    },

    login() {
        const inp = UI.el('reportPassInput'), msg = UI.el('loginMsg');
        const v = inp.value.trim();
        if (!v) { msg.textContent = 'ใส่รหัสก่อน'; return; }
        const stored = Auth.storedReportPass();
        if (stored && !App.checkReportPass(v, stored)) { msg.textContent = 'รหัสไม่ถูกต้อง'; return; }
        if (!stored && !confirm('ยังไม่มีรหัสหน้าสรุปเวร\nใช้รหัสที่พิมพ์เป็นรหัสของหน้านี้เลยไหม?')) return;

        App.setSession('report', null);
        if (Auth._preview) App.loadFrom(Auth._preview);
        inp.value = '';
        if (!stored) { App.setReportPass(v); }
        Auth.applyRole();
        this.syncMonth();
        ReportUI.render();
        if (!stored) Auth.pushSave();   // เก็บรหัสที่พึ่งตั้งขึ้น Sheet ให้เครื่องอื่นใช้ได้
    },

    changePass() {
        const v = (prompt('รหัสใหม่ของหน้าสรุปเวร (เว้นว่าง = ยกเลิก)') || '').trim();
        if (!v) return;
        App.setReportPass(v);
        Auth.pushSave();
        alert('เปลี่ยนรหัสแล้ว — เครื่องอื่นต้องกด ⟳ ดึงล่าสุด ถึงจะใช้รหัสใหม่');
    },

    bind() {
        UI.el('loginReportBtn').addEventListener('click', () => this.login());
        UI.el('reportPassInput').addEventListener('keydown', e => { if (e.key === 'Enter') this.login(); });
        UI.el('logoutBtn').addEventListener('click', () => { Auth.logout(); this.hint(); });
        UI.el('changePassBtn').addEventListener('click', () => this.changePass());
        UI.el('refreshBtn').addEventListener('click', () => Auth.refresh().then(() => this.syncMonth()));
        UI.el('saveSettingsBtn').addEventListener('click', () => Auth.pushSave());
        UI.el('monthSelect').addEventListener('change', e => { App.data.month = parseInt(e.target.value, 10); this.applyMonth(); });
        UI.el('yearInput').addEventListener('change', e => { App.data.year = parseInt(e.target.value, 10) || App.data.year; this.applyMonth(); });
        UI.el('prevMonthBtn').addEventListener('click', () => this.shiftMonth(-1));
        UI.el('nextMonthBtn').addEventListener('click', () => this.shiftMonth(1));
        // หน้านี้มีแต่กระดาษสรุปเวร → Ctrl+P ต้องได้กระดาษ A4 เสมอ (หน้าหลักเช็คว่าอยู่แท็บไหนก่อน)
        window.addEventListener('beforeprint', () => document.body.classList.add('printing-paper'));
    }
};

ReportPage.boot();
