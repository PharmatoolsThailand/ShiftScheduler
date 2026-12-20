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

    // Google ล่มชั่วคราวจะตอบหน้าเว็บ "ไม่พบเพจ / เปิดไฟล์ไม่ได้ในเวลานี้" กลับมาพร้อมสถานะ 200
    // ไม่ใช่ JSON — ต้องจับเองไม่งั้นแอปจะคิดว่าสำเร็จแล้วไปพังตอนแปลงข้อมูล
    GET_TIMEOUT: 25000,       // เพดานต่อ 1 เส้น
    POST_TIMEOUT: 45000,
    RACE_MS: 30000,           // เพดานรวมต่อการดึง 1 ครั้ง — เกินนี้คือฝั่ง Google ค้างจริง บอกผู้ใช้ให้กดใหม่ดีกว่าลากไปเป็นนาที (ข้อมูลในเครื่องยังใช้งานได้ปกติ)
    HEDGE_MS: 4000,           // เส้นแรกเงียบเกินเท่านี้ = ยิงเส้นสำรองแข่ง (วัดจริงผ่านแคช: กลาง 1.3-2.2 วิ · p90 3.8 วิ)
    HEDGE_MAX: 2,             // ยิงแข่งแค่ 2 เส้น — จังหวะที่ Google ค้าง ทุกเส้นค้างพร้อมกัน และการตัดทิ้งไม่ได้หยุดงานฝั่งเขา ยิงเยอะยิ่งทบคิวให้ช้าลง
    LINE_MAX: 5,              // เพดานเส้นต่อการดึง 1 ครั้ง (รวมเส้นที่ยิงแทนเส้นที่ล้มเร็ว)
    LINE_MIN_LEFT: 3000,      // ยิงเส้นใหม่แทนเส้นที่ล้มเมื่อเหลือเวลามากพอให้เส้นใหม่วิ่งจบ
    _isHtml(text) { return !text || (text.charAt(0) !== '{' && text.charAt(0) !== '['); },
    // ยิงแบบมีเพดานเวลา — Google ค้างทีเป็นนาที ตัดจบแล้วยิงใหม่เร็วกว่ารอ
    async _fetchTimed(url, opt, ms) {
        const ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const timer = ctl ? setTimeout(() => ctl.abort(), ms) : null;
        try {
            const res = await fetch(url, ctl ? Object.assign({ signal: ctl.signal }, opt) : opt);
            return { res, text: await res.text() };
        } catch (e) {
            throw (e && e.name === 'AbortError')
                ? new Error('Google ไม่ตอบภายใน ' + Math.round(ms / 1000) + ' วินาที')
                : e;
        } finally { if (timer) clearTimeout(timer); }
    },

    // opt.timeouts = เพดานเวลาต่อรอบ (รอบแรกสั้น ยิงใหม่เร็วกว่ารอเส้นที่ค้าง — ใช้ได้เพราะฝั่ง server ยิงซ้ำไม่ซ้ำข้อมูล)
    async postJson(body, opt) {
        opt = opt || {};
        const ms = opt.timeouts && opt.timeouts.length ? opt.timeouts : [this.POST_TIMEOUT];
        const tries = opt.tries || Math.max(3, ms.length);
        let lastErr = 'ไม่ทราบสาเหตุ';
        for (let i = 0; i < tries; i++) {
            try {
                const r = await this._fetchTimed(this.getUrl(), {
                    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: JSON.stringify(body)
                }, ms[Math.min(i, ms.length - 1)]);
                let json = null;
                if (!this._isHtml(r.text)) { try { json = JSON.parse(r.text); } catch (e) { json = null; } }
                if (json && json.ok) return json;
                if (json && json.code) return json;   // server ปฏิเสธโดยเจตนา (เช่น ตารางเผยแพร่ใหม่แล้ว) — ยิงซ้ำก็ไม่ผ่าน
                lastErr = (json && json.error)
                    || (this._isHtml(r.text) ? 'ฝั่ง Google ขัดข้องชั่วคราว' : ('HTTP ' + r.res.status));
            } catch (e) { lastErr = e.message; }
            if (i < tries - 1) await this._delay(500 * (i + 1) + Math.random() * 300);   // backoff + jitter
        }
        return { ok: false, error: lastErr };
    },

    // ---- apply the current role to the DOM ----
    applyRole() {
        document.body.classList.toggle('role-admin', App.isAdmin());
        document.body.classList.toggle('role-staff', App.isStaff());
        document.body.classList.toggle('role-report', App.isReport());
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
            this.setUserWho('ผู้จัดตารางเวร (Admin)', 'Admin');
        } else if (App.isReport()) {
            this.setUserWho('เจ้าหน้าที่สรุปเวร', 'สรุปเวร');
        } else {
            const s = App.currentStaff(), p = s && App.getPosition(s.pos);
            const nm = s ? s.name : '?';
            this.setUserWho(nm + (p ? ` · ${p.name}` : ''), this.shortName(nm));
            // force staff onto the schedule tab
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === 'schedule'));
            document.querySelectorAll('.tab-panel').forEach(pn => pn.classList.toggle('active', pn.dataset.panel === 'schedule'));
        }
        UI.el('adminPublish').hidden = !App.isAdmin();
        const cp = UI.el('changePassBtn'); if (cp) cp.hidden = !(App.isAdmin() || App.isReport());
        const sb = UI.el('saveSwapBtn'); if (sb) sb.hidden = !App.isStaff();
        const sw = UI.el('swapStatus'); if (sw && !App.isStaff()) { sw.textContent = ''; sw.className = 'publish-status'; }
        this.renderPublishStatus();
    },

    // ชื่อสั้นสำหรับจอแคบ: ตัดคำนำหน้า (ภก./ภญ./นาย…) เหลือแค่ชื่อต้น
    shortName(name) {
        const bare = String(name || '').replace(/^(ภก|ภญ|นาย|นางสาว|นาง|น\.ส|นส)\.?\s*/, '').trim();
        return (bare.split(/\s+/)[0] || bare || '?');
    },
    // เก็บ 2 แบบไว้ใน DOM — CSS เลือกว่าจอไหนโชว์อันไหน (ไม่ต้องให้ JS คอยดูความกว้างจอ)
    setUserWho(full, short) {
        const el = UI.el('userWho');
        if (!el) return;
        el.innerHTML = `${UI.ic('user')}<span class="uw-full">${UI.esc(full)}</span><span class="uw-short">${UI.esc(short)}</span>`;
        el.title = full;
    },

    // stored admin-password hash from the best source (local data, else published preview)
    storedAdminPass() { return App.data.adminPass || (this._preview && this._preview.adminPass) || ''; },
    storedReportPass() { return App.data.reportPass || (this._preview && this._preview.reportPass) || ''; },

    renderPublishStatus() {
        if (App.isAdmin() && typeof AdminBar !== 'undefined') { AdminBar.render(); return; }   // แอดมินเห็นสถานะเผยแพร่ที่ป้ายของแต่ละกลุ่มอยู่แล้ว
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
        el.textContent = (this.storedAdminPass() || !this.canFirstSetup()) ? '' : '⚠ ยังไม่ได้ตั้งรหัส — พิมพ์รหัสที่ต้องการแล้วกดเข้าสู่ระบบเพื่อตั้งครั้งแรก';
    },

    // use published data from Sheet when available, otherwise the names typed on this device
    gateData() {
        return (this._preview && this._preview.positions && this._preview.positions.length) ? this._preview : App.data;
    },

    // รายชื่อมาถึงทีหลังต้องไม่รีเซ็ตสิ่งที่ผู้ใช้เลือกไว้ — วาดใหม่เฉพาะตอนรายชื่อเปลี่ยนจริง แล้วคืนค่าที่เลือก
    gatePick: { pos: '', name: '' },
    rememberGatePick() {
        const p = UI.el('loginPos'), n = UI.el('loginName');
        if (p && p.value) this.gatePick.pos = p.value;
        if (n && n.value) this.gatePick.name = n.value;
    },
    _fillSel(sel, html, want) {
        if (!sel) return;
        if (sel.innerHTML === html) return;            // เหมือนเดิม = ไม่ต้องวาดใหม่ (ไม่กระพริบ ไม่หลุดตัวเลือก)
        const cur = want || sel.value;
        sel.innerHTML = html;
        if (cur && [].some.call(sel.options, o => o.value === cur)) sel.value = cur;
    },

    fillGateStaff() {
        const src = this.gateData();
        const posSel = UI.el('loginPos'), nameSel = UI.el('loginName');
        if (!src.positions || !src.positions.length) {
            this._fillSel(posSel, '<option value="">— ยังไม่มีกลุ่มงาน —</option>');
            this._fillSel(nameSel, '');
            return;
        }
        this._fillSel(posSel, src.positions.map(p => `<option value="${p.id}">${UI.esc(p.name)}</option>`).join(''), this.gatePick.pos);
        this.fillGateNames(true);
    },

    fillGateNames(keep) {
        const src = this.gateData();
        const nameSel = UI.el('loginName');
        const pos = UI.el('loginPos').value;
        const staff = (src.staff || []).filter(s => s.pos === pos);   // คน "ไม่ลงเวร" ยังเข้าระบบมาแลกเวรได้ (ธงนี้มีผลแค่ตัวสุ่ม)
        const html = staff.length
            ? staff.map(s => `<option value="${s.id}">${UI.esc(s.name)}</option>`).join('')
            : '<option value="">— ไม่มีรายชื่อในกลุ่มงานนี้ —</option>';
        this._fillSel(nameSel, html, keep ? this.gatePick.name : '');
        if (!keep) this.gatePick.name = nameSel.value || '';   // ผู้ใช้เปลี่ยนตำแหน่งเอง = เริ่มเลือกชื่อใหม่
    },

    // "ยังไม่มีรหัส" เชื่อได้เมื่อชีตตอบกลับมาแล้วเท่านั้น — กำลังโหลด/ดึงไม่สำเร็จ ไม่ได้แปลว่าไม่เคยตั้ง
    gateState: 'idle',   // idle | loading | ok | failed
    canFirstSetup() { return !this.validUrl() || this.gateState === 'ok'; },
    gateWaitMsg() {
        return this.gateState === 'failed'
            ? 'เชื่อมต่อชีตไม่สำเร็จ ตรวจรหัสไม่ได้ — กำลังลองใหม่ รอสักครู่แล้วกดอีกครั้ง'
            : 'กำลังโหลดข้อมูลจากชีต รอสักครู่แล้วกดอีกครั้ง';
    },
    // _getOnce คืน null เมื่อเซิร์ฟเวอร์ตอบ ok:false (ชีตว่างจริงจะได้ {}) จึงนับเป็นล้มเหลว
    async fetchGate() {
        this.gateState = 'loading';
        try {
            const data = await this.fetchPublished();
            this.gateState = data ? 'ok' : 'failed';
            return data;
        } catch (e) { this.gateState = 'failed'; throw e; }
    },

    async loadGatePreview() {
        const msg = UI.el('loginMsg');
        if (!this.validUrl()) { msg.textContent = 'ใส่ลิงก์ Apps Script (.../exec) ก่อน'; return; }
        const hasLocal = (App.data.staff || []).length > 0;
        msg.textContent = hasLocal ? 'กำลังอัปเดตรายชื่อ... (เลือกชื่อแล้วเข้าสู่ระบบได้เลย)' : 'กำลังดึงรายชื่อ...';
        try {
            const data = await this.fetchGate();
            if (!data) { msg.textContent = 'ดึงข้อมูลไม่สำเร็จ — ฝั่ง Google ขัดข้อง ลองรีเฟรชหน้าอีกครั้ง'; return; }
            this._preview = data;
            this.rememberGatePick();     // กันตัวเลือกที่ผู้ใช้เพิ่งกดหลุดตอนเติมรายชื่อชุดใหม่
            this.fillGateStaff();
            this.updateAdminHint();
            msg.textContent = data.published ? 'เลือกชื่อแล้วกดเข้าสู่ระบบ' : 'ตารางยังไม่เผยแพร่ (เข้าได้แต่จะยังไม่เห็นเวร)';
        } catch (e) { msg.textContent = 'ดึงไม่สำเร็จ: ' + e.message; }
    },

    // fetch the published blob WITHOUT overwriting local App.data (retries on transient failure)
    // cache-buster + no-store: กัน proxy/บราวเซอร์ cache ตอบข้อมูลเก่า (เวรที่พึ่งแลกจะไม่หาย)
    // ฝั่ง Google ตอบจากแคชที่ประทับเลขเวอร์ชันข้อมูลไว้ — มีคนบันทึก เวอร์ชันเปลี่ยน แคชถูกทิ้งเอง จึงไม่ต้องสั่งข้ามแคช
    async _getOnce(url) {
        const u = url + (url.includes('?') ? '&' : '?') + 'mode=data'
            + '&_=' + Date.now() + Math.random().toString(36).slice(2, 7);
        const r = await this._fetchTimed(u, { method: 'GET', cache: 'no-store' }, this.GET_TIMEOUT);
        if (!r.res.ok) throw new Error('HTTP ' + r.res.status);
        if (this._isHtml(r.text)) throw new Error('Google ส่งหน้าเว็บกลับมาแทนข้อมูล (ฝั่ง Google ขัดข้องชั่วคราว)');
        const json = JSON.parse(r.text);
        if (!json || !json.ok || !json.data) return null;
        const data = typeof json.data === 'string' ? JSON.parse(json.data) : json.data;
        if (data && typeof data === 'object') data.__ver = String(json.ver || '');   // เลขรุ่นข้อมูล → loadFrom/FirstSync เก็บคู่ baseline ไว้ส่งกลับตอนบันทึก
        return data;
    },

    // Google ช้าเป็นราย request ไม่ได้ช้าทั้งระบบ → เส้นแรกเงียบเกิน HEDGE_MS ก็ยิงอีกเส้นแข่ง เอาอันที่ถึงก่อน
    // (อ่านอย่างเดียว ยิงซ้ำไม่กระทบข้อมูล · ใช้กับการบันทึกไม่ได้)
    _raceGet(url) {
        return new Promise((resolve, reject) => {
            let done = false, pending = 0, lines = 0, timer = null, deadline = null;
            const t0 = Date.now();
            const finish = (ok, v) => {
                if (done) return;
                done = true;
                if (timer) clearTimeout(timer);
                if (deadline) clearTimeout(deadline);
                ok ? resolve(v) : reject(v);
            };
            deadline = setTimeout(() => finish(false, new Error('ฝั่ง Google ค้างนานผิดปกติ')), this.RACE_MS);
            const launch = () => {
                pending++; lines++;
                this._getOnce(url).then(
                    d => finish(true, d),
                    e => {
                        pending--;
                        if (done) return;
                        // Google ตอบหน้า error กลับมาเร็ว ๆ (ไม่ใช่ JSON) บ่อย — ยังมีเวลาเหลือก็ยิงเส้นใหม่แทนทันที
                        if (lines < this.LINE_MAX && Date.now() - t0 < this.RACE_MS - this.LINE_MIN_LEFT) return launch();
                        if (!pending) finish(false, e);
                    }
                );
                if (lines < this.HEDGE_MAX) timer = setTimeout(() => { if (!done) hedge(); }, this.HEDGE_MS);
            };
            const hedge = () => {
                this.setRefreshStatus(`Google ตอบช้า — ยิงเส้นสำรองแข่ง (${lines + 1})...`, '');
                launch();
            };
            launch();
        });
    },

    fetchPublished() { return this._raceGet(this.getUrl()); },

    loginAdmin() {
        App.setSession('admin', null);
        // เครื่องใหม่ไม่มีอะไรให้เสีย → เอาข้อมูลจากชีตมาเลย แทนการเปิดแอปเปล่าที่ชวนให้กรอกใหม่
        const p = this._preview;
        if (!App.hasBaseline() && !(App.data.staff || []).length && p && p.staff && p.staff.length) App.loadFrom(p);
        this.afterLogin();
    },

    loginStaff() {
        const id = UI.el('loginName').value;
        if (!id) { UI.el('loginMsg').textContent = 'เลือกชื่อก่อน'; return; }
        App.setSession('staff', id);   // ตั้ง role ก่อน loadFrom เพื่อให้ applySwapOverlay สร้างตารางบุคลากรถูก
        // adopt the published schedule only if it actually has data (don't wipe local names)
        const ready = this._preview && this._preview.staff && this._preview.staff.length;
        if (ready) App.loadFrom(this._preview);
        this.afterLogin();
        if (!ready && this.validUrl()) this.refresh();   // เข้าระบบก่อนข้อมูลมาถึง → ดึงต่อให้เลย ไม่ต้องกด ⟳ เอง
    },

    afterLogin() { this.applyRole(); UI.render(); },
    logout() { App.logout(); this._preview = null; this.applyRole(); },

    // ---- publish (admin): per-position or all — promote each group's draft, snapshot, push full blob ----
    async _releasePositions(posIds) {
        if (!App.isAdmin()) return;
        if (!this.validUrl()) { Dialog.notice('ยังไม่ได้เชื่อม Google Sheet', 'ตั้งค่าลิงก์ Apps Script ใน js/config.js ก่อน'); return; }
        if (!await FirstSync.ensure()) return;
        const ym = App.currentKey();
        const undo = this.pubSnapshot();   // server ปฏิเสธตรง ๆ = ไม่ได้เขียนอะไรแน่นอน → ต้องคืนสถานะในเครื่อง ไม่งั้นจอขึ้น "เผยแพร่แล้ว" ทั้งที่ชีตไม่รู้เรื่อง
        // เผยแพร่ = COPY ร่างที่เลือก → ตารางบุคลากร (publishedSchedules) เท่านั้น · ไม่ promote ทับร่าง 1-3 (แยกตารางกัน)
        posIds.forEach(pid => { App.snapshotPublishedPos(ym, pid); App.markPosPublished(pid); });
        const staffIds = App.data.staff.filter(s => posIds.includes(s.pos)).map(s => s.id);   // ลบ overlay การแลกเก่าของกลุ่มที่เผยแพร่ (เริ่มใหม่บนตารางที่เพิ่งเผยแพร่)
        App.save();
        UI.render();
        const st = UI.el('publishStatus');
        if (st) { st.textContent = 'กำลังเผยแพร่...'; st.className = 'publish-status busy'; }
        const body = this.saveBody('publish'); body.swapReset = { ym, staffIds };
        const json = await this.postJson(body);
        if (json.ok) App.setBaseline(json.ver);
        else if (json.code) this.pubRestore(undo);   // ตีกลับโดยเจตนา = ชีตไม่ถูกแตะ → เครื่องนี้ต้องไม่ค้างสถานะ "เผยแพร่แล้ว"
        if (st) {
            if (json.ok) { st.textContent = `เผยแพร่แล้ว ✓ ${App.data.publishedAt}`; st.className = 'publish-status ok'; }
            else { st.textContent = 'เผยแพร่ไม่สำเร็จ: ' + json.error; st.className = 'publish-status err'; }
        }
        UI.render();
        AdminBar.settle();
        await this.staleStop(json);
    },

    // สถานะการเผยแพร่ทั้งชุด — ใช้คืนค่าเมื่อ server ปฏิเสธ (เผยแพร่/ยกเลิกเผยแพร่ แก้ในเครื่องก่อนยิงขึ้นชีต)
    PUB_FIELDS: ['publishedPos', 'publishedDraft', 'publishedSchedules', 'published', 'publishedAt'],
    pubSnapshot() {
        const o = {};
        this.PUB_FIELDS.forEach(f => { o[f] = JSON.parse(JSON.stringify(App.data[f] === undefined ? null : App.data[f])); });
        return o;
    },
    pubRestore(snap) {
        if (!snap) return;
        this.PUB_FIELDS.forEach(f => { App.data[f] = snap[f]; });
        App.save();
    },
    publishPos(posId) { AdminBar.openPublish(posId); },
    async unpublishPos(posId) {
        if (!App.isAdmin()) return;
        if (!this.validUrl()) { Dialog.notice('ยังไม่ได้เชื่อม Google Sheet', 'ตั้งค่าลิงก์ Apps Script ใน js/config.js ก่อน'); return; }
        const p = App.getPosition(posId);
        if (p && !await FirstSync.ensure()) return;
        if (!p) return;
        const sure = await Dialog.confirm({
            title: `ยกเลิกเผยแพร่ ${UI.esc(p.name)}`,
            html: '<p class="pa-what">เจ้าหน้าที่จะไม่เห็นตารางกลุ่มนี้และแลกเวรไม่ได้ · ร่างยังอยู่ กดเผยแพร่ใหม่ได้</p>',
            ok: 'ยกเลิกเผยแพร่',
            cancel: 'ไม่ยกเลิก',
            danger: true
        });
        if (!sure) return;
        const undo = this.pubSnapshot();
        App.unmarkPosPublished(posId);
        App.save();
        UI.render();
        const st = UI.el('publishStatus');
        if (st) { st.textContent = 'กำลังยกเลิกเผยแพร่...'; st.className = 'publish-status busy'; }
        const json = await this.postJson(this.saveBody('publish'));   // meta (publishedPos) เปลี่ยน → เซฟเฉพาะส่วนที่แก้
        if (json.ok) App.setBaseline(json.ver);
        else if (json.code) { this.pubRestore(undo); UI.render(); }   // ชีตยังเผยแพร่อยู่ → เครื่องนี้ต้องไม่ขึ้นว่ายกเลิกแล้ว
        if (json.ok) this.setSyncStatus(`ยกเลิกเผยแพร่ "${p.name}" แล้ว ✓`, 'ok');
        else this.setSyncStatus('ไม่สำเร็จ: ' + json.error, 'err');
        AdminBar.settle();
        await this.staleStop(json);
    },

    // payload ทั้งชุด (ครั้งแรก/ยังไม่มี baseline) — ตัด field ที่ backend ไม่ได้ใช้ (swapLog/swapOverlay/staffBoard)
    pushBlob() {
        const c = Object.assign({}, App.data);
        delete c.swapLog;
        delete c.swapAt;
        delete c.swapDirty;
        c.swapOverlay = null;
        c.staffBoard = null;
        return c;
    },
    // body บันทึก — มี baseline: ส่งเฉพาะหมวด/คนที่แก้ (partial ลด token) · ไม่มี: ส่งทั้งชุด (backend จะ migrate เป็นแยกหมวดให้)
    saveBody(action) {
        const baseVer = SyncMark.ver();   // ชีตเปลี่ยนหลังจากเครื่องนี้ดึงข้อมูล → backend ตีกลับ code:'stale' แทนที่จะปล่อยให้เขียนทับ
        if (!App.hasBaseline()) return { action, baseVer, data: this.pushBlob() };
        const diff = App.dirtyPush();
        return { action, baseVer, sections: diff.sections, staff: diff.staff, fields: diff.fields };
    },

    // backend ตีกลับเพราะชีตใหม่กว่า — บอกให้รู้ว่าต้องทำอะไรต่อ แทนตัวหนังสือแดงบรรทัดเดียวที่มองข้ามง่าย
    // คืน true = จัดการแล้ว (ผู้เรียกไม่ต้องขึ้น error ซ้ำ)
    async staleStop(json) {
        if (!json || json.code !== 'stale') return false;
        this.setSyncStatus('ยังไม่ได้บันทึก — ชีตมีของใหม่กว่า', 'err');
        const go = await Dialog.confirm({
            title: 'ชีตมีการบันทึกใหม่กว่าในเครื่องนี้',
            html: `<p class="pa-what">มีคนบันทึกขึ้นชีตหลังจากเครื่องนี้ดึงข้อมูลไป — ถ้าบันทึกทับตอนนี้งานของเขาจะหาย ระบบจึงยังไม่บันทึกให้</p>
                <p class="pa-note">ดึงล่าสุดมาก่อน (งานที่ยังไม่บันทึกในเครื่องนี้จะถูกถามก่อนทับ) แล้วค่อยบันทึกใหม่</p>`,
            ok: 'ดึงล่าสุดเลย',
            cancel: 'ไว้ก่อน'
        });
        if (go) this.refresh();
        return true;
    },

    // ---- manual save (admin): back up ALL working data (staff/ตั้งค่า/วันลา/ตาราง) to the Sheet
    //      WITHOUT publishing — action 'saveData' writes only the DATA blob, no readable sheets → nothing leaks ----
    async pushSave() {
        if (!App.isAdmin() && !App.isReport()) return;   // หน้าสรุปเวรบันทึกได้เฉพาะหมวด report (dirtyPush ส่งเฉพาะที่แก้)
        if (!this.validUrl()) { Dialog.notice('ยังไม่ได้เชื่อม Google Sheet', 'ตั้งค่าลิงก์ Apps Script ใน js/config.js ก่อน'); return; }
        App.save();
        if (!await FirstSync.ensure()) return;
        if (App.hasBaseline()) {   // ไม่มีอะไรเปลี่ยน → ไม่ต้องยิง (ประหยัด)
            const diff = App.dirtyPush();
            if (!Object.keys(diff.sections).length && !diff.staff && !diff.fields) { this.setSyncStatus('บันทึกแล้ว (ไม่มีการเปลี่ยนแปลง) ✓', 'ok'); return; }
        }
        const st = UI.el('publishStatus');
        if (st) { st.textContent = 'กำลังบันทึก...'; st.className = 'publish-status busy'; }
        const json = await this.postJson(this.saveBody('saveData'));
        if (json.ok) { App.setBaseline(json.ver); this.setSyncStatus(`บันทึกแล้ว ✓ ${new Date().toLocaleTimeString('th-TH')}`, 'ok'); }
        else this.setSyncStatus('บันทึกไม่สำเร็จ: ' + json.error, 'err');
        if (typeof AdminBar !== 'undefined') AdminBar.settle();
        await this.staleStop(json);
    },

    setSyncStatus(msg, kind) {
        const el = UI.el('publishStatus');
        if (!el) return;
        el.textContent = msg;
        el.className = 'publish-status' + (kind ? ' ' + kind : '');
    },

    // ---- staff swap: MANUAL save (no auto-sync) — push only this staff's row ----
    _unsavedSwap: false,
    async saveMySwap() {
        if (!App.isStaff() || !App.session.staffId) return;
        if (!this.validUrl()) { Dialog.notice('ยังไม่ได้เชื่อม Google Sheet', 'ตั้งค่าลิงก์ Apps Script ใน js/config.js ก่อน'); return; }
        // กลุ่มยังไม่เผยแพร่ = ตารางว่าง → ถ้าบันทึกจะได้แถว SWAPS ว่างที่ทับตารางเผยแพร่ภายหลังจนเวรหายทั้งเดือน
        const me = App.currentStaff();
        if (this._savingSwap) return;   // ช้าได้ถึงหลายสิบวิ — กันกดซ้ำซ้อน งานที่แก้ระหว่างรอจะค้างให้กดบันทึกรอบถัดไป
        this._savingSwap = true;
        const saveBtn = UI.el('saveSwapBtn');
        if (saveBtn) saveBtn.disabled = true;
        try { await this._saveMySwap(me); }
        finally {
            this._savingSwap = false;
            if (saveBtn) saveBtn.disabled = false;
        }
    },
    async _saveMySwap(me) {
        const hadBo = BoSync.hasDirty(), hadSwap = App.swapDirtyMonths().length > 0;
        UI.setSwapStatus('กำลังบันทึก...', '');
        const boErr = await BoSync.push();
        if (boErr) { UI.setSwapStatus(boErr, 'err'); return; }
        if (hadBo && !hadSwap) {
            this._unsavedSwap = false;
            UI.setSwapStatus('บันทึกเวร Back Office แล้ว ✓', 'ok');
            return;
        }
        if (!me || !App.posPublished(me.pos)) { UI.setSwapStatus('เดือนนี้ยังไม่เผยแพร่ — ยังบันทึกการแลกไม่ได้', 'err'); return; }
        UI.setSwapStatus('กำลังบันทึก...', '');
        await this.pushSwap();
    },

    // ส่งทุกคนที่เวรถูกแก้ในการยิงครั้งเดียว (แลกเวร = เรา + อีกฝ่าย) — server เขียนทีเดียว แลกค้างครึ่งไม่ได้
    // ขั้นกู้เมื่อบันทึกไม่ผ่าน (ยิงซ้ำ/วางงานกลับ/รวมงาน) อยู่ใน js/sync-swap.js
    pushSwap() { return this.validUrl() ? SwapSync.push() : undefined; },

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
    // รับข้อมูลจากชีตมาแทนของในเครื่อง
    adopt(data) {
        App.loadFrom(data);
        this._unsavedSwap = false;
        this.applyRole();
        UI.render();
        UI.setSwapStatus('', '');
        const now = new Date().toISOString();
        localStorage.setItem('ss_lastFetch', now);
        this.setRefreshStatus('✓ ข้อมูลล่าสุด: ' + this.fmtFetchTime(now), 'ok');
    },

    // opt.auto = ดึงเองตอนเปิดหน้า: ห้ามถาม และต้องไม่ทิ้งงานที่ยังไม่บันทึก
    async refresh(opt) {
        const auto = !!(opt && opt.auto);
        if (!this.validUrl()) { Dialog.notice('ยังไม่ได้เชื่อม Google Sheet', 'ตั้งค่าลิงก์ Apps Script ใน js/config.js ก่อน'); return; }
        let discard = false;
        if (!auto && (App.isAdmin() || App.isReport())) {
            const ch = SyncMark.changes();
            if (!ch || ch.labels.length) {
                const sure = await Dialog.confirm({
                    title: 'ดึงข้อมูลจากชีตมาแทนของในเครื่อง',
                    html: ch
                        ? `<div class="pa-box warn"><b>${UI.ic('alert')} งานที่ยังไม่บันทึกจะถูกทับ</b><p>${ch.labels.map(l => UI.esc(l)).join(' · ')}</p></div>`
                        : '<p class="pa-what">ข้อมูลในเครื่องนี้จะถูกแทนด้วยข้อมูลบนชีต</p>',
                    ok: 'ดึงมาทับ',
                    danger: true
                });
                if (!sure) return;
            }
        }
        if (!auto && App.isStaff() && this._unsavedSwap) {
            discard = await Dialog.confirm({
                title: 'มีการแลกเวรที่ยังไม่บันทึก',
                html: '<p class="pa-what">ดึงข้อมูลใหม่ตอนนี้ การแลกที่ยังไม่บันทึกจะหาย</p>',
                ok: 'ทิ้งการแลกแล้วดึงใหม่',
                cancel: 'กลับไปบันทึกก่อน',
                danger: true
            });
            if (!discard) return;
            App.data.boDirty = {};
        }
        const btn = UI.el('refreshBtn');
        if (btn) { btn.classList.add('loading'); btn.disabled = true; }
        this.setRefreshStatus('กำลังดึงข้อมูล...', 'busy');
        try {
            const data = await this.fetchPublished();
            if (!data) { this.setRefreshStatus('ดึงไม่สำเร็จ — ฝั่ง Google ขัดข้อง ลองใหม่อีกครั้ง', 'err'); return; }
            // ตอนดึงอาจช้าหลายสิบวิ เจ้าหน้าที่แลกเวรต่อได้ จึงเก็บงานค้าง "ตอนได้คำตอบ" ไม่ใช่ตอนเริ่ม
            const keep = App.isStaff() && !discard ? SwapSync.dirtySnapshot() : [];
            Undo.mark('ดึงข้อมูลจากชีต');
            this.adopt(data);
            if (keep.length) {
                const r = SwapSync.reapply(keep, data);
                this._unsavedSwap = r.kept > 0 || BoSync.hasDirty();
                if (r.lost || r.clash) UI.setSwapStatus(`การแลกบางส่วนวางกลับไม่ได้ (Admin เผยแพร่ใหม่หรือมีคนแลกวันเดียวกันไปก่อน) — ตรวจตารางอีกครั้ง`, 'err');
                else if (r.kept) UI.setSwapStatus('● มีการแลกที่ยังไม่บันทึก — กดบันทึกการแลกเวร', 'warn');
                if (r.kept) UI.render();
            } else if (BoSync.hasDirty()) {
                this._unsavedSwap = true;
                UI.setSwapStatus('● มีเวร Back Office ที่ยังไม่บันทึก — กดบันทึก', 'warn');
            }
        } catch (e) {
            this.setRefreshStatus('ดึงไม่สำเร็จ (' + e.message + ') — ยังใช้ข้อมูลในเครื่องได้ กด ⟳ ลองใหม่', 'err');
        } finally {
            if (btn) { btn.classList.remove('loading'); btn.disabled = false; }
        }
    }
};
