// Bootstrap ของหน้า report.html — มีแค่ส่วนสรุปเวร (ไม่มีแท็บ admin · แก้ตารางเวรไม่ได้)
// ใช้ข้อมูลชุดเดียวกับหน้าหลักผ่าน Google Sheet · บันทึกได้เฉพาะหมวด report (ราคา/สัญลักษณ์/ข้อความบนกระดาษ)
const ReportPage = {
    boot() {
        App.loadSession();
        App.load();
        Auth.initUrl();
        if (App.session.role && !App.isReport()) App.logout();   // หน้านี้ส่งเฉพาะค่าของสรุปเวร (SyncMark.reportDiff) ต้องใช้ role report เท่านั้น
        UI.render = () => ReportUI.render();   // หน้านี้ไม่มี DOM ของตารางเวร/บุคลากร
        Settings.initMenus();
        this.fillMonths();
        this.bind();
        ReportUI.bind();
        Auth.loadGatePreview = () => this.loadGate();   // หน้านี้ไม่มีรายชื่อให้เลือก — ดึงข้อมูลแบบของหน้านี้แทน
        Auth.applyRole();
        Auth.showLastFetch();
        App.onChange = () => { clearTimeout(this._t); this._t = setTimeout(() => this.showDirty(), 200); };
        if (App.session.role) {
            ReportUI.render();
            // เปิดหน้ามา = เอาตารางล่าสุด ยกเว้นมีงานที่ยังไม่กดบันทึก (ดึงมาจะทับหายเงียบ ๆ)
            if (Auth.validUrl() && !this.showDirty()) Auth.refresh({ auto: true });
        }
        this.hint();
    },

    showDirty() {
        if (!App.isReport()) return false;
        const ch = SyncMark.changes(), el = UI.el('publishStatus');
        const d = ch && SyncMark.reportDiff();
        const dirty = !!d && (Object.keys(d.sections).length > 0 || !!d.fields);
        if (dirty && el && !el.classList.contains('busy')) {
            el.textContent = '● ยังไม่บันทึก — กดบันทึกเพื่อส่งขึ้นชีต';
            el.className = 'publish-status warn';
        } else if (!dirty && el && el.classList.contains('warn')) Auth.renderPublishStatus();
        return dirty;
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
            const data = await Auth.fetchGate();
            if (data) Auth._preview = data;
            msg.textContent = data ? '' : 'ดึงข้อมูลไม่สำเร็จ — ฝั่ง Google ขัดข้อง ลองรีเฟรชหน้าอีกครั้ง';
        } catch (e) {
            msg.textContent = 'เชื่อมต่อไม่สำเร็จ: ' + e.message;
        }
        this.hint();
    },
    hint() {
        const el = UI.el('reportHint');
        el.textContent = (Auth.storedReportPass() || !Auth.canFirstSetup()) ? '' : '⚠ ยังไม่ได้ตั้งรหัสหน้าสรุปเวร — พิมพ์รหัสที่ต้องการแล้วกดเข้าสู่ระบบเพื่อตั้งครั้งแรก';
    },

    async login() {
        const inp = UI.el('reportPassInput'), msg = UI.el('loginMsg');
        const v = inp.value.trim();
        if (!v) { msg.textContent = 'ใส่รหัสก่อน'; return; }
        const stored = Auth.storedReportPass();
        if (stored && !App.checkReportPass(v, stored)) { msg.textContent = 'รหัสไม่ถูกต้อง'; return; }
        if (!stored && !Auth.canFirstSetup()) {
            msg.textContent = Auth.gateWaitMsg();
            if (Auth.gateState === 'failed') this.loadGate();
            return;
        }
        if (!stored && !await Dialog.confirm({
            title: 'ยังไม่มีรหัสหน้าสรุปเวร',
            html: '<p class="pa-what">ใช้รหัสที่พิมพ์เป็นรหัสของหน้านี้เลยไหม? เครื่องอื่นจะต้องใช้รหัสนี้ด้วย</p>',
            ok: 'ตั้งเป็นรหัสนี้'
        })) return;

        App.setSession('report', null);
        if (Auth._preview) App.loadFrom(Auth._preview);
        inp.value = '';
        if (!stored) { App.setReportPass(v); }
        Auth.applyRole();
        this.syncMonth();
        ReportUI.render();
        if (!stored) Auth.pushSave();   // เก็บรหัสที่พึ่งตั้งขึ้น Sheet ให้เครื่องอื่นใช้ได้
    },

    async changePass() {
        const r = await Dialog.prompt({ title: 'เปลี่ยนรหัสหน้าสรุปเวร', fields: [{ label: 'รหัสใหม่', type: 'password' }], ok: 'เปลี่ยนรหัส' });
        const v = r ? r[0].trim() : '';
        if (!v) return;
        App.setReportPass(v);
        Auth.pushSave();
        Dialog.notice('เปลี่ยนรหัสแล้ว', 'เครื่องอื่นต้องกด "ดึงล่าสุด" ถึงจะใช้รหัสใหม่');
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
