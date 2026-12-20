// Bootstrap + event binding
(function () {
    App.loadSession();
    if (App.isReport()) App.logout();   // session ของหน้าสรุปเวร (report.html) ใช้กับหน้านี้ไม่ได้ · ต้องล้างก่อน applyRole
    App.load();
    Auth.initUrl();
    UI.render();
    Auth.applyRole();
    Auth.showLastFetch();
    // staff ที่ login ค้างไว้ต้องได้ตาราง/เวลาเผยแพร่ล่าสุดทุกครั้งที่เปิดหน้า ไม่งั้นแลกเวรโดน server ปฏิเสธว่าเป็นตารางรอบเก่า
    Auth._unsavedSwap = App.isStaff() && (App.swapDirtyMonths().length > 0 || BoSync.hasDirty());
    if (App.isStaff() && Auth.validUrl()) Auth.refresh({ auto: true });

    // ปิดหน้า/รีเฟรชทิ้งการแลกที่ยังไม่บันทึก → เตือนก่อน (ดึงข้อมูลใหม่จะสร้างตารางจากชีต งานในเครื่องหาย)
    window.addEventListener('beforeunload', e => {
        if (App.isStaff() && Auth._unsavedSwap) { e.preventDefault(); e.returnValue = ''; }
    });

    // no auto-sync: local edits save to this browser only — admin pushes to the Sheet manually (บันทึก / เผยแพร่ per group)

    // --- Auth / role controls ---
    function submitAdminLogin() {
        const inp = UI.el('adminPass'), msg = UI.el('loginMsg');
        const entered = inp.value, stored = Auth.storedAdminPass();
        if (!stored) {
            if (!Auth.canFirstSetup()) {
                msg.textContent = Auth.gateWaitMsg();
                if (Auth.gateState === 'failed') Auth.loadGatePreview();
                return;
            }
            if (!entered) { msg.textContent = 'ครั้งแรก: ตั้งรหัส Admin ก่อนเข้าใช้'; return; }
            inp.value = '';
            Auth.loginAdmin();
            App.setAdminPass(entered);   // stored locally; synced to Sheet on the next manual บันทึก / เผยแพร่
        } else if (App.checkAdminPass(entered, stored)) {
            inp.value = '';
            Auth.loginAdmin();
        } else {
            msg.textContent = 'รหัสไม่ถูกต้อง';
        }
    }
    UI.el('loginAdminBtn').addEventListener('click', submitAdminLogin);
    UI.el('adminPass').addEventListener('keydown', e => { if (e.key === 'Enter') submitAdminLogin(); });
    UI.el('loginStaffBtn').addEventListener('click', () => Auth.loginStaff());
    UI.el('loginPos').addEventListener('change', () => { Auth.gatePick.pos = UI.el('loginPos').value; Auth.fillGateNames(); });
    UI.el('loginName').addEventListener('change', () => { Auth.gatePick.name = UI.el('loginName').value; });
    UI.syncAppBarHeight();
    window.addEventListener('resize', () => UI.syncAppBarHeight());
    FloatHead.init();
    AdminBar.init();
    AdminBar.render();
    Keys.init();
    Undo.render();
    PrintSheet.hookBrowserPrint();
    UI.el('logoutBtn').addEventListener('click', () => Auth.logout());
    UI.el('refreshBtn').addEventListener('click', () => Auth.refresh());
    UI.el('saveSettingsBtn').addEventListener('click', () => Auth.pushSave());
    UI.el('saveSwapBtn').addEventListener('click', () => Auth.saveMySwap());

    let _fitTimer;
    window.addEventListener('resize', () => { clearTimeout(_fitTimer); _fitTimer = setTimeout(() => UI.fitCells(), 200); });

    // --- Change admin password ---
    UI.el('changePassBtn').addEventListener('click', () => UI.openPassModal());
    UI.el('passCancel').addEventListener('click', () => UI.closePassModal());
    UI.el('passSave').addEventListener('click', () => UI.savePassModal());
    UI.el('passConfirm').addEventListener('keydown', e => { if (e.key === 'Enter') UI.savePassModal(); });

    // --- Tab switching ---
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tab = btn.dataset.tab;
            UI.rememberTab(tab);
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
            document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.dataset.panel === tab));
            if (tab === 'schedule') UI.renderScheduleTab();
            if (tab === 'leave') UI.renderLeaveTab();
            if (tab === 'report') ReportUI.render();
        });
    });
    ReportUI.bind();
    Settings.init();

    // --- General controls ---
    function applyMonth() { App.data.activeDraft = {}; App.save(); UI.render(); }
    UI.el('monthSelect').addEventListener('change', e => { App.data.month = parseInt(e.target.value, 10); applyMonth(); });
    UI.el('yearInput').addEventListener('change', e => {
        const y = parseInt(e.target.value, 10);
        if (y >= 2500 && y <= 2700) { App.data.year = y; applyMonth(); }
    });
    function shiftMonth(d) {
        let m = App.data.month + d, y = App.data.year;
        if (m < 1) { m = 12; y--; } else if (m > 12) { m = 1; y++; }
        App.data.month = m; App.data.year = y; applyMonth();
    }
    UI.el('prevMonthBtn').addEventListener('click', () => shiftMonth(-1));
    UI.el('nextMonthBtn').addEventListener('click', () => shiftMonth(1));

    // --- Randomize popup ---
    UI.el('randomCancel').addEventListener('click', () => UI.closeRandomModal());
    UI.el('randomPickOwn').addEventListener('change', e => {
        const chk = e.target.closest('.pickown-chk');
        if (!chk) return;
        const s = App.data.staff.find(x => x.id === chk.dataset.id);
        if (s) { s.pickOwn = chk.checked; App.save(); }
    });
    UI.el('capMarkers').addEventListener('change', e => {
        if (!UI.editingCapStaff) return;
        const nmk = e.target.closest('.cap-nightmorning');
        if (nmk) { const s = App.data.staff.find(x => x.id === UI.editingCapStaff); if (s) { s.nightMorning = nmk.checked; App.save(); } return; }
        const ank = e.target.closest('.cap-afternoonnight');
        if (ank) { const s = App.data.staff.find(x => x.id === UI.editingCapStaff); if (s) { s.afternoonNight = ank.checked; App.save(); } return; }
        const chk = e.target.closest('.cap-chk');
        if (chk) { App.setBlockedMarker(UI.editingCapStaff, chk.dataset.marker, !chk.checked); UI.renderCapMarkers(); return; }
        const must = e.target.closest('.cap-must-chk');
        if (must) { App.toggleMustHave(UI.editingCapStaff, must.dataset.marker, must.checked); return; }
        const dow = e.target.closest('.cap-dow');
        if (dow) App.toggleDayBan(UI.editingCapStaff, dow.dataset.marker, parseInt(dow.dataset.dow, 10), dow.checked);
    });
    UI.el('capClose').addEventListener('click', () => UI.closeCapModal());
    UI.el('randomRun').addEventListener('click', async () => {
        const one = UI.randomPosId ? App.getPosition(UI.randomPosId) : null;
        const sure = await Dialog.confirm({
            title: 'สุ่มเวรทับร่างนี้',
            html: `<p class="pa-what">ทับ <b>ร่าง ${one ? App.activeDraftNum(one.id) : 'ที่เลือกอยู่'}</b>${one ? ' ของ ' + UI.esc(one.name) : ' ของทุกกลุ่ม'} · ${UI.monthTitle()}</p>
                <p class="pa-note">เวรของคนที่ถูกสุ่มจะถูกล้าง · เวรที่ปักหมุด คนเลือกเอง และคนไม่ลงเวรไม่ถูกแตะ · ร่างอื่นไม่เปลี่ยน · กดย้อนกลับได้</p>`,
            ok: 'สุ่มทับ'
        });
        if (!sure) return;
        Undo.mark('สุ่มเวร' + (one ? ' ' + one.name : ''));
        let filled = 0, total = 0, doubles = 0, nightViol = 0, aftViol = 0, consecViol = 0; const unfilled = [], broken = [], errs = [];
        const positions = UI.randomPosId ? App.data.positions.filter(p => p.id === UI.randomPosId) : App.data.positions;
        positions.forEach(p => {
            const r = Randomizer.run(p.id);
            if (r.error) { errs.push(r.error); return; }
            filled += r.filled; total += r.total; doubles += r.doubles || 0; nightViol += r.nightViol || 0; aftViol += r.aftViol || 0; consecViol += r.consecViol || 0;
            r.unfilled.forEach(u => unfilled.push(u));
            r.broken.forEach(b => broken.push(b));
        });
        UI.renderScheduleTab();
        const el = UI.el('randomResult');
        if (total === 0) { el.textContent = 'สุ่มไม่ได้ — ' + (errs.join(' · ') || 'ไม่มีข้อมูล'); el.className = 'random-result err'; return; }
        let msg = '✓ เติม ' + filled + '/' + total + ' ช่อง';
        if (doubles) msg += ' · ขึ้นคู่ ' + doubles + ' ช่อง';
        if (nightViol) msg += ' · ดึกห่างแค่ขั้นต่ำ ' + nightViol + ' ครั้ง';
        if (aftViol) msg += ' · บ่ายกระจุก ' + aftViol;
        if (consecViol) msg += ' · ทำงานติดกันเกินกำหนด ' + consecViol + ' จุด';
        if (unfilled.length) msg += ' · เว้น ' + unfilled.length + ' (คนไม่พอจริง)';
        if (broken.length) {
            const by = {};
            broken.forEach(b => { const n = (App.data.staff.find(s => s.id === b.staffId) || {}).name || '?'; (by[n] = by[n] || []).push(b.day); });
            msg += ' · ดึงคนลามาลง: ' + Object.keys(by).map(n => n + ' (วัน ' + by[n].sort((a, c) => a - c).join(',') + ')').join(' · ');
        }
        const kept = Randomizer.keptManual(positions.map(p => p.id));
        el.textContent = msg + (kept ? '\n' + kept : ''); el.className = 'random-result ' + (unfilled.length || broken.length ? 'warn' : 'ok');
    });

    // --- Leave tab ---
    UI.el('leaveAddBtn').addEventListener('click', () => {
        const id = UI.el('leaveAddSelect').value;
        if (id) UI.openLeaveModal(id);
    });
    UI.el('leaveTable').addEventListener('click', e => {
        const mv = e.target.closest('.leave-move');
        if (mv) { App.moveLeavePriority(App.currentKey(), mv.closest('tr').dataset.id, parseInt(mv.dataset.dir, 10)); UI.renderLeaveTab(); return; }
        const ed = e.target.closest('.leave-edit');
        if (ed) { UI.openLeaveModal(ed.dataset.id); return; }
        const cl = e.target.closest('.leave-clear');
        if (cl) { Undo.mark('ลบคนลา'); App.clearLeave(App.currentKey(), cl.dataset.id); UI.renderLeaveTab(); UI.renderScheduleTab(); return; }
    });

    // --- Schedule container: cell popover + staff actions (delegated) ---
    const container = UI.el('scheduleContainer');

    container.addEventListener('click', e => {
        // toggle: ตารางเวร ↔ ลงเวร Back Office
        const po = e.target.closest('.pos-orig');
        if (po) { UI.origPos[po.dataset.pos] = !UI.origPos[po.dataset.pos]; UI.renderScheduleTab(); return; }
        const bt = e.target.closest('.board-toggle-btn');
        if (bt) { e.stopPropagation(); UI.setBoardMode(bt.dataset.mode); return; }
        const bosv = e.target.closest('.bo-save');
        if (bosv) { e.stopPropagation(); Auth.pushSave(); return; }
        // per-position action buttons in the table header
        const dt = e.target.closest('.draft-tab');
        if (dt) { e.stopPropagation(); App.setActiveDraft(dt.dataset.pos, parseInt(dt.dataset.draft, 10)); UI.renderScheduleTab(); return; }
        const pr = e.target.closest('.pos-random');
        if (pr) { e.stopPropagation(); UI.openRandomModal(pr.dataset.pos); return; }
        const pp = e.target.closest('.pos-print');
        if (pp) { e.stopPropagation(); UI.printPos(pp.dataset.pos); return; }
        const ph = e.target.closest('.pos-hist');
        if (ph) { e.stopPropagation(); SwapUI.openHist(ph.dataset.pos); return; }
        const pc = e.target.closest('.pos-clear');
        if (pc) {
            e.stopPropagation();
            const pos = App.getPosition(pc.dataset.pos);
            if (!pos) return;
            Dialog.confirm({
                title: `ล้างเวร ${UI.esc(pos.name)}`,
                html: `<p class="pa-what">ล้างเวรของ <b>ร่าง ${App.activeDraftNum(pos.id)}</b> เดือน ${UI.monthTitle()} ทั้งหมด (รายชื่อยังอยู่) · กดย้อนกลับได้</p>`,
                ok: 'ล้างเวรร่างนี้',
                danger: true
            }).then(sure => {
                if (!sure) return;
                Undo.mark('ล้างเวร ' + pos.name);
                App.clearMonthPos(pos.id);
                UI.renderScheduleTab();
            });
            return;
        }
        const ps = e.target.closest('.pos-summary');
        if (ps) { e.stopPropagation(); AdminBar.openStaffSummary(ps.dataset.pos); return; }
        const pub = e.target.closest('.pos-publish');
        if (pub) { e.stopPropagation(); Auth.publishPos(pub.dataset.pos); return; }
        const unpub = e.target.closest('.pos-unpublish');
        if (unpub) { e.stopPropagation(); Auth.unpublishPos(unpub.dataset.pos); return; }
        const dayHead = e.target.closest('th.day-col');
        if (dayHead && App.isAdmin() && UI.boardMode !== 'bo') { UI.openHolidayModal(dayHead); return; }
        const boCell = e.target.closest('td.bo-cell');
        if (boCell) { UI.openBoPopover(boCell); e.stopPropagation(); return; }
        const cell = e.target.closest('td.cell');
        if (cell && !cell.closest('.pos-block.board-orig')) { UI.openCellPopover(cell); e.stopPropagation(); }   // ตารางต้นฉบับ = ดูอย่างเดียว
    });

    // --- Cell popover actions ---
    const popover = UI.el('cellPopover');
    popover.addEventListener('click', e => {
        e.stopPropagation();
        const bo = UI.editing && UI.editing.bo;
        const pick = e.target.closest('.cp-pick');
        if (pick && !pick.disabled) { bo ? UI.addBoToCell(pick.dataset.id) : UI.addToCell(pick.dataset.id); return; }
        const del = e.target.closest('.cp-del');
        if (del) { bo ? UI.removeBoFromCell(parseInt(del.dataset.idx, 10)) : UI.removeFromCell(parseInt(del.dataset.idx, 10)); return; }
        if (e.target.closest('.cp-pin')) { UI.togglePin(); return; }
        if (e.target.closest('.cp-clear')) { bo ? UI.clearBoCell() : UI.clearCell(); return; }
        if (e.target.closest('.cp-x')) { UI.closePopover(); return; }
        if (e.target.closest('.cp-close')) { UI.closePopover(); return; }
    });
    // ยืนยันการแลกเวร — คลิกพื้นหลังไม่ปิด (กดพลาดแล้วการแลกหาย)
    UI.el('swapAsk').addEventListener('click', e => {
        e.stopPropagation();
        const o = e.target.closest('[data-pick]');
        if (o) { SwapUI.pick(o.dataset.pick); return; }
        if (e.target.closest('.sw-ok')) { SwapUI.confirm(); return; }
        if (e.target.closest('.sw-cancel') || e.target.closest('.sw-x')) { SwapUI.close(); return; }
    });
    UI.el('swapHist').addEventListener('click', e => {
        e.stopPropagation();
        if (e.target.closest('.sh-x') || e.target.closest('.sh-close')) SwapUI.closeHist();
    });

    document.addEventListener('click', () => UI.closePopover());
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { SwapUI.closeHist(); UI.closePopover(); UI.closeHolidayModal(); UI.closeLeaveModal(); UI.closeCapModal(); UI.closeRandomModal(); Settings.close(); } });

    // --- Leave popup ---
    UI.el('leaveDays').addEventListener('click', e => {
        const b = e.target.closest('.leave-day');
        if (!b || !UI.editingLeaveStaff) return;
        Undo.mark('แก้วันลา');
        App.toggleLeave(App.currentKey(), UI.editingLeaveStaff, parseInt(b.dataset.day, 10));
        UI.renderLeaveDays();
    });
    UI.el('leaveModalClose').addEventListener('click', () => UI.closeLeaveModal());

    // --- Holiday popup ---
    UI.el('holModalSave').addEventListener('click', () => UI.saveHolidayModal());
    UI.el('holModalDelete').addEventListener('click', () => UI.deleteHolidayModal());
    UI.el('holModalCancel').addEventListener('click', () => UI.closeHolidayModal());
    UI.el('holModalName').addEventListener('keydown', e => { if (e.key === 'Enter') UI.saveHolidayModal(); });

    container.addEventListener('dblclick', e => {
        const row = e.target.closest('tr[data-staff]');
        if (!row || !e.target.closest('.staff-col')) return;
        const s = App.data.staff.find(x => x.id === row.dataset.staff);
        if (!s) return;
        if (!App.isAdmin()) return;
        Dialog.prompt({
            title: 'แก้ชื่อบุคลากร',
            fields: [{ label: 'ชื่อ-สกุล', value: s.name }, { label: 'ตำแหน่ง (เว้นว่างได้)', value: s.role || '' }],
            ok: 'บันทึกชื่อ'
        }).then(v => {
            if (!v) return;
            Undo.mark('แก้ชื่อ ' + s.name);
            App.renameStaff(s.id, v[0] || s.name, v[1]);
            UI.render();
        });
    });

    // --- Staff editor tab ---
    const staffTable = UI.el('staffTable');

    function addRow() {
        const id = App.addStaff('', '');
        UI.renderStaffEditor();
        UI.renderScheduleTab();
        const inp = document.querySelector(`#staffTable tr[data-id="${id}"] .staff-inp[data-field="name"]`);
        if (inp) inp.focus();
    }
    UI.el('addRowBtn').addEventListener('click', addRow);
    UI.el('staffSearch').addEventListener('input', e => { UI.staffFilter.q = e.target.value; UI.applyStaffFilter(); });
    UI.el('staffGroupFilter').addEventListener('change', e => { UI.staffFilter.pos = e.target.value; UI.applyStaffFilter(); });
    UI.el('clearStaffBtn').addEventListener('click', () => {
        if (!App.data.staff.length) return;
        Dialog.confirm({
            title: 'ลบรายชื่อบุคลากรทั้งหมด',
            html: `<div class="pa-box bad"><b>${UI.ic('alert')} รายชื่อ ${App.data.staff.length} คน และร่างตารางเวรทุกเดือนจะหาย</b></div>
                <p class="pa-note">กดย้อนกลับได้จนกว่าจะรีเฟรชหน้า</p>`,
            ok: 'ลบทั้งหมด',
            cancel: 'ไม่ลบ',
            danger: true
        }).then(sure => {
            if (!sure) return;
            Undo.mark('ลบรายชื่อทั้งหมด');
            App.clearAllStaff();
            UI.render();
        });
    });

    staffTable.addEventListener('input', e => {
        const mi = e.target.closest('.max-inp');
        if (mi) {
            const s = App.data.staff.find(x => x.id === mi.dataset.id);
            if (s) { const v = parseInt(mi.value, 10); s.maxShifts = (v > 0) ? v : 0; App.save(); }
            return;
        }
        const mn = e.target.closest('.maxn-inp');
        if (mn) {
            const s = App.data.staff.find(x => x.id === mn.dataset.id);
            if (s) { const v = parseInt(mn.value, 10); s.maxNights = (v > 0) ? v : 0; App.save(); }
            return;
        }
        const inp = e.target.closest('.staff-inp');
        if (!inp) return;
        const s = App.data.staff.find(x => x.id === inp.closest('tr').dataset.id);
        if (!s) return;
        const f = inp.dataset.field;
        s[f] = inp.value;
        App.save();
        if (f === 'pos') { UI.renderScheduleTab(); UI.renderPositionsManager(); }
    });
    // <select> fires 'change'; reuse same logic for pos
    staffTable.addEventListener('change', e => {
        const chk = e.target.closest('.staff-chk');
        if (chk) {
            const st = App.data.staff.find(x => x.id === chk.closest('tr').dataset.id);
            if (st) { st[chk.dataset.field] = chk.checked; App.save(); UI.renderStaffEditor(); UI.renderScheduleTab(); }
            return;
        }
        const sel = e.target.closest('select.staff-inp');
        if (!sel) return;
        const s = App.data.staff.find(x => x.id === sel.closest('tr').dataset.id);
        if (!s) return;
        s[sel.dataset.field] = sel.value;
        App.save();
        UI.renderScheduleTab();
        UI.renderPositionsManager();
        UI.renderWorkplaces();
    });

    staffTable.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        const inp = e.target.closest('.staff-inp');
        if (inp && inp.dataset.field === 'name') { e.preventDefault(); addRow(); }
    });
    staffTable.addEventListener('click', e => {
        const cap = e.target.closest('.cap-btn');
        if (cap) { UI.openCapModal(cap.dataset.id); return; }
        const del = e.target.closest('.del-staff');
        if (!del) return;
        AdminBar.confirmRemoveStaff(del.dataset.id);
    });
    staffTable.addEventListener('paste', e => {
        const text = (e.clipboardData || window.clipboardData).getData('text');
        if (!text || !/[\n\t]/.test(text)) return;
        e.preventDefault();
        text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach(line => {
            const parts = line.split('\t');
            const name = (parts[0] || '').trim();
            const role = (parts[1] || '').trim();
            if (name) App.addStaff(name, role);
        });
        UI.renderStaffEditor();
        UI.renderScheduleTab();
    });

    // --- Positions manager ---
    const positionsList = UI.el('positionsList');
    positionsList.addEventListener('input', e => {
        const inp = e.target.closest('.pos-inp');
        if (!inp) return;
        App.renamePosition(inp.closest('.pos-row').dataset.id, inp.value);
        UI.renderScheduleTab();
        UI.renderStaffEditor();
        UI.renderMarkerSettings();
        UI.renderRandomRules();
    });
    positionsList.addEventListener('click', e => {
        const del = e.target.closest('.del-pos');
        if (!del || del.disabled) return;
        const p = App.getPosition(del.dataset.id);
        if (!p) return;
        Dialog.confirm({
            title: `ลบกลุ่มงาน ${UI.esc(p.name)}`,
            html: '<p class="pa-what">บุคลากรและเครื่องหมายของกลุ่มงานนี้จะย้ายไปกลุ่มงานแรก</p>',
            ok: 'ลบกลุ่มงาน',
            danger: true
        }).then(sure => {
            if (!sure) return;
            Undo.mark('ลบกลุ่มงาน ' + p.name);
            App.removePosition(p.id);
            UI.render();
        });
    });
    UI.el('addPositionBtn').addEventListener('click', () => {
        const id = App.addPosition('กลุ่มงานใหม่');
        UI.render();
        const inp = document.querySelector(`#positionsList .pos-row[data-id="${id}"] .pos-inp`);
        if (inp) { inp.focus(); inp.select(); }
    });

    // --- Workplaces manager (OPD/IPD…) ---
    const workplacesList = UI.el('workplacesList');
    workplacesList.addEventListener('input', e => {
        const inp = e.target.closest('.wp-name');
        if (!inp) return;
        App.renameWorkplace(inp.closest('.wp-row').dataset.id, inp.value);
        UI.renderStaffEditor();
    });
    workplacesList.addEventListener('change', e => {
        const dow = e.target.closest('.wp-dow');
        if (dow) { App.toggleWorkplaceDow(dow.closest('.wp-row').dataset.id, parseInt(dow.dataset.dow, 10), dow.checked); return; }
        const pos = e.target.closest('.wp-pos');
        if (pos) { App.toggleWorkplacePos(pos.closest('.wp-row').dataset.id, pos.dataset.pos, pos.checked); UI.renderWorkplaces(); }
    });
    workplacesList.addEventListener('click', e => {
        const del = e.target.closest('.del-wp');
        if (!del) return;
        const w = App.getWorkplace(del.dataset.id);
        if (!w) return;
        Dialog.confirm({
            title: `ลบสถานที่ ${UI.esc(w.name)}`,
            html: '<p class="pa-what">เจ้าหน้าที่ที่สังกัดสถานที่นี้จะถูกตั้งเป็น “—”</p>',
            ok: 'ลบสถานที่',
            danger: true
        }).then(sure => {
            if (!sure) return;
            Undo.mark('ลบสถานที่ ' + w.name);
            App.removeWorkplace(w.id);
            UI.renderWorkplaces();
            UI.renderStaffEditor();
        });
    });
    UI.el('addWorkplaceBtn').addEventListener('click', () => {
        const id = App.addWorkplace('สถานที่ใหม่');
        UI.renderWorkplaces();
        UI.renderStaffEditor();
        const inp = document.querySelector(`#workplacesList .wp-row[data-id="${id}"] .wp-name`);
        if (inp) { inp.focus(); inp.select(); }
    });

    // --- Half-month split shifts ---
    const splitsList = UI.el('splitsList');
    splitsList.addEventListener('change', e => {
        const inp = e.target.closest('.split-inp');
        if (!inp) return;
        const id = inp.closest('.split-row').dataset.id;
        const f = inp.dataset.field;
        const val = f === 'boundary' ? Math.min(28, Math.max(1, parseInt(inp.value, 10) || 15)) : inp.value;
        App.updateSplit(id, { [f]: val });
        UI.renderSplits();
        UI.renderMarkerSettings();   // ติ๊ก "สุ่ม" ขึ้นกับโหมดของเวรแชร์
        UI.renderScheduleTab();
    });
    splitsList.addEventListener('click', e => {
        const swap = e.target.closest('.swap-split');
        if (swap) { App.toggleSplitFlip(App.currentKey(), swap.dataset.id); UI.renderSplits(); UI.renderScheduleTab(); return; }
        const del = e.target.closest('.del-split');
        if (del) { App.removeSplit(del.dataset.id); UI.renderSplits(); UI.renderMarkerSettings(); UI.renderScheduleTab(); }
    });
    UI.el('addSplitBtn').addEventListener('click', () => { App.addSplit(); UI.renderSplits(); });

    // --- Marker settings tab ---
    const markerTable = UI.el('markerTable');
    function onMarkerEdit(e) {
        const chk = e.target.closest('.mk-pos-chk');
        if (chk) {
            App.toggleMarkerPosition(chk.closest('tr').dataset.id, chk.dataset.pos, chk.checked);
            UI.renderScheduleTab();
            UI.renderPositionsManager();
            return;
        }
        const rnd = e.target.closest('.mk-random');
        if (rnd) {
            App.updateMarker(rnd.closest('tr').dataset.id, { noRandom: !rnd.checked });   // ติ๊ก=สุ่มให้ · เอาออก=ไม่สุ่ม (ยังเตือนถ้าขาด)
            UI.renderSplits();
            return;
        }
        const dow = e.target.closest('.mk-dow');
        if (dow) {
            App.toggleMarkerDow(dow.closest('tr').dataset.id, parseInt(dow.dataset.dow, 10), dow.checked);
            UI.renderScheduleTab();
            return;
        }
        const inp = e.target.closest('.mk-inp');
        if (!inp) return;
        const row = inp.closest('tr');
        const id = row.dataset.id;
        const field = inp.dataset.field;
        let val = inp.type === 'checkbox' ? inp.checked : inp.value;
        if (field === 'maxPerMonth') { const v = parseInt(inp.value, 10); val = (v > 0) ? v : 0; }
        App.updateMarker(id, { [field]: val });

        UI.renderScheduleTab();
        UI.renderPositionsManager();
        ReportUI.render();
        if (field === 'kind') UI.renderMarkerSettings();   // ป้าย "อัตโนมัติ (…)" ของแถวอื่นอาจเปลี่ยนตาม
    }
    markerTable.addEventListener('input', onMarkerEdit);
    markerTable.addEventListener('change', onMarkerEdit);
    markerTable.addEventListener('click', e => {
        const more = e.target.closest('.mk-more');
        if (more) { UI.mkOpen[more.dataset.id] = !UI.mkOpen[more.dataset.id]; UI.renderMarkerSettings(); return; }
        const del = e.target.closest('.del-marker');
        if (!del) return;
        const m = App.getMarker(del.dataset.id);
        if (!m) return;
        const use = App.markerUsage(m.id);
        Dialog.confirm({
            title: `ลบเครื่องหมาย ${UI.esc(m.text || m.label || '')}`,
            html: `<p class="pa-what">เครื่องหมายนี้ถูกใช้ในร่าง ${use.draft} ช่อง — จะถูกล้างออก</p>
                ${use.published ? `<div class="pa-box warn"><b>${UI.ic('alert')} ใช้ในตารางที่เผยแพร่แล้ว ${use.published} ช่อง</b><p>ช่องเหล่านั้นจะไม่แสดงเครื่องหมายนี้ และไม่ถูกนับในสรุปเวร ถ้าแค่ไม่อยากให้สุ่มอีก ให้เอาติ๊ก "สุ่ม" ออกแทน</p></div>` : ''}`,
            ok: 'ลบเครื่องหมาย',
            cancel: 'ไม่ลบ',
            danger: true
        }).then(sure => {
            if (!sure) return;
            Undo.mark('ลบเครื่องหมาย ' + (m.text || m.label || ''));
            App.removeMarker(m.id);
            UI.render();
        });
    });
    UI.el('addMarkerBtn').addEventListener('click', () => {
        const id = App.addMarker();
        UI.renderMarkerSettings();
        UI.renderScheduleTab();
        const inp = document.querySelector(`#markerTable tr[data-id="${id}"] .mk-inp[data-field="text"]`);
        if (inp) inp.focus();
    });
    // --- Custom holidays ---
    UI.el('addHolidayBtn').addEventListener('click', () => {
        const ok = App.addHoliday(UI.el('holYear').value, UI.el('holMonth').value, UI.el('holDay').value, UI.el('holName').value);
        if (!ok) return;
        UI.el('holDay').value = '';
        UI.el('holName').value = '';
        UI.renderHolidayManager();
        UI.renderScheduleTab();
    });
    UI.el('holidayList').addEventListener('click', e => {
        const del = e.target.closest('.del-holiday');
        if (!del) return;
        App.removeHoliday(parseInt(del.dataset.year, 10), del.dataset.key);
        UI.renderHolidayManager();
        UI.renderScheduleTab();
    });

    UI.bindRandomRules();
    UI.restoreTab();   // ท้ายสุด: ต้องผูกปุ่มแท็บเสร็จก่อน
})();
