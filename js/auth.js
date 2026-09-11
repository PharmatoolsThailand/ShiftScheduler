// Login gate, role gating, and cross-device publish/sync via Google Sheet
const Auth = {
    _preview: null,   // published blob fetched for the login dropdowns (not loaded into App yet)

    // ---- Web-app URL: baked-in CONFIG > synced data > per-device localStorage ----
    URL_KEY: 'detudom_shift_sheeturl',
    bakedUrl() { return (typeof CONFIG !== 'undefined' && CONFIG.SHEET_URL) ? CONFIG.SHEET_URL.trim() : ''; },
    getUrl() { return (App.data.sheetUrl || localStorage.getItem(this.URL_KEY) || this.bakedUrl() || '').trim(); },
    // adopt the baked-in URL on first run so admin push/pull (which read data.sheetUrl) work too
    initUrl() { const c = this.bakedUrl(); if (c && !App.data.sheetUrl) this.setUrl(c); },
    validUrl(u) { return /^https:\/\/script\.google\.com\/.*\/exec$/.test((u || this.getUrl()).trim()); },
    setUrl(u) {
        u = (u || '').trim();
        App.data.sheetUrl = u;
        try { localStorage.setItem(this.URL_KEY, u); } catch (e) { /* ignore */ }
        App.save();
    },

    // ---- network helpers: retry + backoff so transient failures / server-busy don't lose data ----
    _delay(ms) { return new Promise(r => setTimeout(r, ms)); },

    async postJson(body, tries) {
        tries = tries || 3;
        let lastErr = 'ไม่ทราบสาเหตุ';
        for (let i = 0; i < tries; i++) {
            try {
                const res = await fetch(this.getUrl(), {
                    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: JSON.stringify(body)
                });
                const json = await res.json().catch(() => null);
                if (json && json.ok) return json;
                if (json && json.code) return json;   // server ปฏิเสธโดยเจตนา (เช่น ตารางเผยแพร่ใหม่แล้ว) — ยิงซ้ำก็ไม่ผ่าน
                lastErr = (json && json.error) || ('HTTP ' + res.status);
            } catch (e) { lastErr = e.message; }
            if (i < tries - 1) await this._delay(500 * (i + 1) + Math.random() * 300);   // backoff + jitter
        }
        return { ok: false, error: lastErr };
    },

    // ---- apply the current role to the DOM ----
    applyRole() {
        document.body.classList.toggle('role-admin', App.isAdmin());
        document.body.classList.toggle('role-staff', App.isStaff());
        // เจ้าหน้าที่ไม่ใช้ระบบร่าง — ล้าง activeDraft ที่อาจค้างจากเวอร์ชันก่อน (กันแก้เวรลง store ร่างผิด)
        if (App.isStaff() && App.data.activeDraft && Object.keys(App.data.activeDraft).length) { App.data.activeDraft = {}; App.save(); }
        const gate = UI.el('loginGate'), bar = UI.el('userBar');

        if (!App.session.role) {
            gate.hidden = false; bar.hidden = true;
            this.renderGate();
            if (this.validUrl()) this.loadGatePreview();
            return;
        }
        gate.hidden = true; bar.hidden = false;

        if (App.isAdmin()) {
            UI.el('userWho').textContent = '🛠️ ผู้จัดตารางเวร (Admin)';
        } else {
            const s = App.currentStaff(), p = s && App.getPosition(s.pos);
            UI.el('userWho').textContent = '👤 ' + (s ? s.name : '?') + (p ? ` · ${p.name}` : '');
            // force staff onto the schedule tab
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === 'schedule'));
            document.querySelectorAll('.tab-panel').forEach(pn => pn.classList.toggle('active', pn.dataset.panel === 'schedule'));
        }
        UI.el('adminPublish').hidden = !App.isAdmin();
        const cp = UI.el('changePassBtn'); if (cp) cp.hidden = !App.isAdmin();
        const sb = UI.el('saveSwapBtn'); if (sb) sb.hidden = !App.isStaff();
        const sw = UI.el('swapStatus'); if (sw && !App.isStaff()) { sw.textContent = ''; sw.className = 'publish-status'; }
        this.renderPublishStatus();
    },

    // stored admin-password hash from the best source (local data, else published preview)
    storedAdminPass() { return App.data.adminPass || (this._preview && this._preview.adminPass) || ''; },

    renderPublishStatus() {
        const el = UI.el('publishStatus');
        if (!el) return;
        const total = App.data.positions.length;
        const pub = App.data.positions.filter(p => App.posPublished(p.id)).length;
        if (!pub) { el.textContent = 'ยังไม่เผยแพร่ (ฉบับร่าง)'; el.className = 'publish-status'; }
        else { el.textContent = `เผยแพร่แล้ว ${pub}/${total} กลุ่ม · ${App.data.publishedAt || ''}`; el.className = 'publish-status' + (pub === total ? ' ok' : ''); }
    },

    // ---- login gate ----
    renderGate() { this.fillGateStaff(); this.updateAdminHint(); },

    updateAdminHint() {
        const el = UI.el('adminHint');
        if (!el) return;
        el.textContent = this.storedAdminPass() ? '' : '⚠ ยังไม่ได้ตั้งรหัส — พิมพ์รหัสที่ต้องการแล้วกดเข้าสู่ระบบเพื่อตั้งครั้งแรก';
    },

    // use published data from Sheet when available, otherwise the names typed on this device
    gateData() {
        return (this._preview && this._preview.positions && this._preview.positions.length) ? this._preview : App.data;
    },

    fillGateStaff() {
        const src = this.gateData();
        const posSel = UI.el('loginPos'), nameSel = UI.el('loginName');
        if (!src.positions || !src.positions.length) {
            posSel.innerHTML = '<option value="">— ยังไม่มีตำแหน่ง —</option>';
            nameSel.innerHTML = '';
            return;
        }
        posSel.innerHTML = src.positions.map(p => `<option value="${p.id}">${UI.esc(p.name)}</option>`).join('');
        this.fillGateNames();
    },

    fillGateNames() {
        const src = this.gateData();
        const nameSel = UI.el('loginName');
        const pos = UI.el('loginPos').value;
        const staff = (src.staff || []).filter(s => s.pos === pos);   // คน "ไม่ลงเวร" ยังเข้าระบบมาแลกเวรได้ (ธงนี้มีผลแค่ตัวสุ่ม)
        nameSel.innerHTML = staff.length
            ? staff.map(s => `<option value="${s.id}">${UI.esc(s.name)}</option>`).join('')
            : '<option value="">— ไม่มีรายชื่อในตำแหน่งนี้ —</option>';
    },

    async loadGatePreview() {
        const msg = UI.el('loginMsg');
        if (!this.validUrl()) { msg.textContent = 'ใส่ลิงก์ Apps Script (.../exec) ก่อน'; return; }
        msg.textContent = 'กำลังดึงรายชื่อ...';
        try {
            const data = await this.fetchPublished();
            if (!data) { msg.textContent = 'ยังไม่มีตารางที่เผยแพร่ — ให้ Admin เผยแพร่ก่อน'; return; }
            this._preview = data;
            this.fillGateStaff();
            this.updateAdminHint();
            msg.textContent = data.published ? 'เลือกชื่อแล้วกดเข้าสู่ระบบ' : '⏳ ตารางยังไม่เผยแพร่ (เข้าได้แต่จะยังไม่เห็นเวร)';
        } catch (e) { msg.textContent = 'ดึงไม่สำเร็จ: ' + e.message; }
    },

    // fetch the published blob WITHOUT overwriting local App.data (retries on transient failure)
    // cache-buster + no-store: บังคับดึงสดทุกครั้ง กัน proxy/บราวเซอร์ cache ตอบข้อมูลเก่า (เวรที่พึ่งแลกจะไม่หาย)
    async fetchPublished(tries) {
        tries = tries || 3;
        const url = this.getUrl();
        let lastErr;
        for (let i = 0; i < tries; i++) {
            try {
                const u = url + (url.includes('?') ? '&' : '?') + 'mode=data&_=' + Date.now();
                const res = await fetch(u, { method: 'GET', cache: 'no-store' });
                const json = await res.json();
                if (!json || !json.ok || !json.data) return null;
                return typeof json.data === 'string' ? JSON.parse(json.data) : json.data;
            } catch (e) { lastErr = e; if (i < tries - 1) await this._delay(500 * (i + 1)); }
        }
        throw lastErr || new Error('ดึงข้อมูลไม่สำเร็จ');
    },

    loginAdmin() { App.setSession('admin', null); this.afterLogin(); },

    loginStaff() {
        const id = UI.el('loginName').value;
        if (!id) { UI.el('loginMsg').textContent = 'เลือกชื่อก่อน'; return; }
        App.setSession('staff', id);   // ตั้ง role ก่อน loadFrom เพื่อให้ applySwapOverlay สร้างตารางบุคลากรถูก
        // adopt the published schedule only if it actually has data (don't wipe local names)
        if (this._preview && this._preview.staff && this._preview.staff.length) App.loadFrom(this._preview);
        this.afterLogin();
    },

    afterLogin() { this.applyRole(); UI.render(); },
    logout() { App.logout(); this._preview = null; this.applyRole(); },

    // ---- publish (admin): per-position or all — promote each group's draft, snapshot, push full blob ----
    async _releasePositions(posIds) {
        if (!App.isAdmin()) return;
        if (!this.validUrl()) { alert('ตั้งค่าลิงก์ Google Sheet ก่อน (แท็บ ⚙️ ตั้งค่าเวร)'); return; }
        const ym = App.currentKey();
        // เผยแพร่ = COPY ร่างที่เลือก → ตารางบุคลากร (publishedSchedules) เท่านั้น · ไม่ promote ทับร่าง 1-3 (แยกตารางกัน)
        posIds.forEach(pid => { App.snapshotPublishedPos(ym, pid); App.markPosPublished(pid); });
        const staffIds = App.data.staff.filter(s => posIds.includes(s.pos)).map(s => s.id);   // ลบ overlay การแลกเก่าของกลุ่มที่เผยแพร่ (เริ่มใหม่บนตารางที่เพิ่งเผยแพร่)
        App.save();
        UI.render();
        const st = UI.el('publishStatus');
        if (st) { st.textContent = 'กำลังเผยแพร่...'; st.className = 'publish-status'; }
        const body = this.saveBody('publish'); body.swapReset = { ym, staffIds };
        const json = await this.postJson(body);
        if (json.ok) App.setBaseline();
        if (st) {
            if (json.ok) { st.textContent = `เผยแพร่แล้ว ✓ ${App.data.publishedAt}`; st.className = 'publish-status ok'; }
            else { st.textContent = 'เผยแพร่ไม่สำเร็จ: ' + json.error; st.className = 'publish-status err'; }
        }
        this.renderPublishStatus();
    },
    publishPos(posId) {
        const p = App.getPosition(posId);
        if (p && confirm(`เผยแพร่กลุ่ม "${p.name}" ให้เจ้าหน้าที่ดู?\n(ร่างที่เลือกอยู่ของกลุ่มนี้กลายเป็นตารางจริง · ร่างอื่นของกลุ่มถูกล้าง)`)) this._releasePositions([posId]);
    },
    async unpublishPos(posId) {
        if (!App.isAdmin()) return;
        if (!this.validUrl()) { alert('ตั้งค่าลิงก์ Google Sheet ก่อน (แท็บ ⚙️ ตั้งค่าเวร)'); return; }
        const p = App.getPosition(posId);
        if (!p || !confirm(`ยกเลิกการเผยแพร่กลุ่ม "${p.name}"?\nเจ้าหน้าที่จะไม่เห็นตารางกลุ่มนี้ (จอเปล่า) — ข้อมูลเวรยังอยู่ กดเผยแพร่ใหม่ได้`)) return;
        App.unmarkPosPublished(posId);
        App.save();
        UI.render();
        const st = UI.el('publishStatus');
        if (st) { st.textContent = 'กำลังยกเลิกเผยแพร่...'; st.className = 'publish-status'; }
        const json = await this.postJson(this.saveBody('publish'));   // meta (publishedPos) เปลี่ยน → เซฟเฉพาะส่วนที่แก้
        if (json.ok) App.setBaseline();
        if (json.ok) this.setSyncStatus(`ยกเลิกเผยแพร่ "${p.name}" แล้ว ✓`, 'ok');
        else this.setSyncStatus('ไม่สำเร็จ: ' + json.error, 'err');
        this.renderPublishStatus();
    },

    // payload ทั้งชุด (ครั้งแรก/ยังไม่มี baseline) — ตัด field ที่ backend ไม่ได้ใช้ (swapLog/swapOverlay/staffBoard)
    pushBlob() {
        const c = Object.assign({}, App.data);
        delete c.swapLog;
        c.swapOverlay = null;
        c.staffBoard = null;
        return c;
    },
    // body บันทึก — มี baseline: ส่งเฉพาะหมวด/คนที่แก้ (partial ลด token) · ไม่มี: ส่งทั้งชุด (backend จะ migrate เป็นแยกหมวดให้)
    saveBody(action) {
        if (!App.hasBaseline()) return { action, data: this.pushBlob() };
        const diff = App.dirtyPush();
        return { action, sections: diff.sections, staff: diff.staff };
    },

    // ---- manual save (admin): back up ALL working data (staff/ตั้งค่า/วันลา/ตาราง) to the Sheet
    //      WITHOUT publishing — action 'saveData' writes only the DATA blob, no readable sheets → nothing leaks ----
    async pushSave() {
        if (!App.isAdmin()) return;
        if (!this.validUrl()) { alert('ตั้งค่าลิงก์ Google Sheet ก่อน (แท็บ ⚙️ ตั้งค่าเวร)'); return; }
        App.save();
        if (App.hasBaseline()) {   // ไม่มีอะไรเปลี่ยน → ไม่ต้องยิง (ประหยัด)
            const diff = App.dirtyPush();
            if (!Object.keys(diff.sections).length && !diff.staff) { this.setSyncStatus('บันทึกแล้ว (ไม่มีการเปลี่ยนแปลง) ✓', 'ok'); return; }
        }
        const st = UI.el('publishStatus');
        if (st) { st.textContent = '💾 กำลังบันทึก...'; st.className = 'publish-status'; }
        const json = await this.postJson(this.saveBody('saveData'));
        if (json.ok) { App.setBaseline(); this.setSyncStatus(`บันทึกแล้ว ✓ ${new Date().toLocaleTimeString('th-TH')}`, 'ok'); }
        else this.setSyncStatus('บันทึกไม่สำเร็จ: ' + json.error, 'err');
    },
    saveGroup() { return this.pushSave(); },   // per-position 💾 saves the whole working blob (atomic)

    setSyncStatus(msg, kind) {
        const el = UI.el('publishStatus');
        if (!el) return;
        el.textContent = (App.data.published ? '' : '(ฉบับร่าง) ') + msg;
        el.className = 'publish-status' + (kind ? ' ' + kind : '');
    },

    // ---- staff swap: MANUAL save (no auto-sync) — push only this staff's row ----
    _unsavedSwap: false,
    async saveMySwap() {
        if (!App.isStaff() || !App.session.staffId) return;
        if (!this.validUrl()) { alert('ยังไม่ได้ตั้งค่าลิงก์ Google Sheet'); return; }
        // กลุ่มยังไม่เผยแพร่ = ตารางว่าง → ถ้าบันทึกจะได้แถว SWAPS ว่างที่ทับตารางเผยแพร่ภายหลังจนเวรหายทั้งเดือน
        const me = App.currentStaff();
        if (!me || !App.posPublished(me.pos)) { UI.setSwapStatus('เดือนนี้ยังไม่เผยแพร่ — ยังบันทึกการแลกไม่ได้', 'err'); return; }
        UI.setSwapStatus('กำลังบันทึก...', '');
        await this.pushSwap(App.session.staffId);
    },
    async pushSwap(staffId, retried) {
        if (!this.validUrl()) return;
        const ym = App.currentKey();
        const cells = (App.data.staffBoard && App.data.staffBoard[ym] && App.data.staffBoard[ym][staffId]) || {};
        const st = App.data.staff.find(s => s.id === staffId);
        // เวลาเผยแพร่ของตารางที่แลกอยู่ — server เทียบกับรอบล่าสุด กันตารางเก่าทับตารางที่เผยแพร่ใหม่
        const pubAt = String(((App.data.publishedPos || {})[ym] || {})[st && st.pos] || '');
        const json = await this.postJson({ action: 'swap', ym, staffId, cells, byName: st ? st.name : '', pubAt });
        if (json.code === 'stale' && !retried) {
            const r = await this._rebaseSwap(staffId, ym, cells);
            if (r === 'same') return this.pushSwap(staffId, true);
            if (r === 'changed') { this._unsavedSwap = false; UI.setSwapStatus('Admin เผยแพร่ตารางของคุณใหม่ (มีเวรเปลี่ยน) — โหลดตารางใหม่ให้แล้ว กรุณาแลกเวรอีกครั้ง', 'err'); return; }
        }
        if (json.ok) { this._unsavedSwap = false; UI.setSwapStatus('บันทึกการแลกเวรแล้ว ✓', 'ok'); }
        else UI.setSwapStatus('บันทึกไม่สำเร็จ: ' + json.error + (json.code ? '' : ' — กดบันทึกอีกครั้ง'), 'err');
    },
    // admin เผยแพร่ซ้ำระหว่างที่ staff เปิดหน้าค้าง: ดึงล่าสุด · ตารางเผยแพร่ของคนนี้ไม่เปลี่ยน → การแลกที่ทำไว้ยังใช้ได้ วางกลับให้ ('same')
    // เปลี่ยน → โหลดตารางใหม่ทิ้งการแลกเดิม ('changed') · ดึงไม่ได้ → '' (แสดงข้อความ server ตามเดิม)
    async _rebaseSwap(staffId, ym, cells) {
        let data;
        try { data = await this.fetchPublished(); } catch (e) { return ''; }
        if (!data) return '';
        const pubOf = d => JSON.stringify(((d.publishedSchedules || {})[ym] || {})[staffId] || {});
        const same = pubOf(App.data) === pubOf(data);
        App.loadFrom(data);
        if (same) { (App.data.staffBoard[ym] || (App.data.staffBoard[ym] = {}))[staffId] = cells; App.save(); }
        UI.render();
        return same ? 'same' : 'changed';
    },

    // ---- refresh: pull the latest published state into App.data ----
    setRefreshStatus(msg, kind) {
        const el = UI.el('refreshStatus');
        if (!el) return;
        el.textContent = msg;
        el.className = 'refresh-status' + (kind ? ' ' + kind : '');
    },
    fmtFetchTime(iso) {
        const d = new Date(iso);
        if (isNaN(d)) return '';
        return d.toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    },
    showLastFetch() {   // แสดงเวลาที่ดึงล่าสุดตอนเปิดหน้า (จำใน localStorage ต่อเครื่อง)
        const t = localStorage.getItem('ss_lastFetch');
        if (t) this.setRefreshStatus('ข้อมูลล่าสุด: ' + this.fmtFetchTime(t), '');
    },
    async refresh() {
        if (!this.validUrl()) { alert('ยังไม่ได้ตั้งค่าลิงก์ Google Sheet'); return; }
        if (App.isAdmin() && !confirm('โหลดตารางที่เผยแพร่ล่าสุด? งานที่ยังไม่เผยแพร่ในเครื่องนี้จะถูกทับ')) return;
        if (App.isStaff() && this._unsavedSwap && !confirm('มีการแลกเวรที่ยังไม่บันทึก จะทิ้งแล้วดึงข้อมูลใหม่ไหม?')) return;
        const btn = UI.el('refreshBtn');
        if (btn) { btn.classList.add('loading'); btn.disabled = true; }
        this.setRefreshStatus('กำลังดึงข้อมูล...', '');
        try {
            const data = await this.fetchPublished();
            if (!data) { this.setRefreshStatus('ยังไม่มีตารางที่เผยแพร่', 'err'); return; }
            App.loadFrom(data);
            this._unsavedSwap = false;
            this.applyRole();
            UI.render();
            UI.setSwapStatus('', '');
            const now = new Date().toISOString();
            localStorage.setItem('ss_lastFetch', now);
            this.setRefreshStatus('ข้อมูลล่าสุด: ' + this.fmtFetchTime(now), 'ok');
        } catch (e) {
            this.setRefreshStatus('ดึงไม่สำเร็จ — ลองใหม่', 'err');
        } finally {
            if (btn) { btn.classList.remove('loading'); btn.disabled = false; }
        }
    }
};
