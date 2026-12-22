// DOM rendering + event handling
const UI = {
    el(id) { return document.getElementById(id); },

    // ISO → readable (publishedPos เก็บเป็น ISO เพื่อเทียบเวลาแลกเวร) · ค่าเก่า/ไม่ใช่ ISO คืนตามเดิม
    fmtTime(v) {
        if (!v) return '';
        return /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v).toLocaleString('th-TH') : v;
    },
    // วันที่สั้น (ตัดเวลาออก) — ป้ายสถานะของเจ้าหน้าที่ต้องแชร์แถวเดียวกับชื่อกลุ่ม
    fmtDay(v) {
        if (!v) return '';
        if (!/^\d{4}-\d\d-\d\dT/.test(v)) return String(v).split(' ')[0];
        return new Date(v).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
    },

    markerInner(m) {
        const t = this.esc(m.text || '');
        if (m.deco === 'circle') return `<span class="deco-circle">${t}</span>`;
        if (m.deco === 'box') return `<span class="deco-box">${t}</span>`;
        if (m.deco === 'underline') return `<span class="deco-underline">${t}</span>`;
        return t;
    },

    monthTitle() {
        const { year, month, unit } = App.data;
        return `${Schedule.MONTH_NAMES[month - 1]} ${year}` + (unit ? ` — ${unit}` : '');
    },

    // ---- Top controls -------------------------------------------------
    renderControls() {
        const monthSel = this.el('monthSelect');
        monthSel.innerHTML = Schedule.MONTH_NAMES
            .map((n, i) => `<option value="${i + 1}">${n}</option>`).join('');
        monthSel.value = App.data.month;
        this.el('yearInput').value = App.data.year;
    },

    render() {
        this.renderControls();
        this.renderScheduleTab();
        this.renderStaffEditor();
        this.renderLeaveTab();
        this.renderPositionsManager();
        this.renderRandomRules();
        this.renderWorkplaces();
        this.renderMarkerSettings();
        this.renderSplits();
        this.renderHolidayManager();
        ReportUI.render();
    },

    // ---- Schedule tab: toggle [ตารางเวร | ลงเวร Back Office] then blocks per position ----
    boardMode: (typeof localStorage !== 'undefined' && localStorage.getItem('ss_boardMode') === 'bo') ? 'bo' : 'shift',
    origPos: {},   // กลุ่มไหนกำลังดูตารางต้นฉบับอยู่ (สลับแยกกันรายกลุ่ม)
    setBoardMode(mode) {
        this.boardMode = (mode === 'bo') ? 'bo' : 'shift';
        try { localStorage.setItem('ss_boardMode', this.boardMode); } catch (e) { /* ignore */ }
        this.closePopover();
        this.renderScheduleTab();
    },
    boardToggle() {
        return `<div class="board-toggle no-print">
            <button class="board-toggle-btn${this.boardMode === 'shift' ? ' active' : ''}" data-mode="shift" type="button">${this.ic('board')} ตารางเวร</button>
            <button class="board-toggle-btn${this.boardMode === 'bo' ? ' active' : ''}" data-mode="bo" type="button">${this.ic('folder')} ลงเวร Back Office</button>
        </div>`;
    },

    // จำแท็บที่เปิดอยู่ ปิด/รีเฟรชแล้วกลับมาที่เดิม · ตัวเลือกเดือนซ่อนในหน้าที่ไม่ขึ้นกับเดือน
    rememberTab(tab) {
        document.body.dataset.tab = tab;
        try { localStorage.setItem('ss_tab', tab); } catch (e) { /* ไม่มี storage = ไม่จำ */ }
    },
    restoreTab() {
        let tab = 'schedule';
        try { tab = localStorage.getItem('ss_tab') || tab; } catch (e) { /* ใช้ค่าเริ่มต้น */ }
        const btn = document.querySelector(`.tab-btn[data-tab="${tab}"]`);
        if (App.isAdmin() && btn) btn.click(); else document.body.dataset.tab = 'schedule';
    },

    // ไอคอนเส้น (stroke = สีของปุ่ม) แทนอิโมจิ — คมทุกความละเอียด หน้าตาเหมือนกันทุกเครื่อง
    IC: {
        eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 1.8"/>',
        print: '<path d="M7 9V3h10v6"/><path d="M7 18H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7" rx="1"/>',
        board: '<rect x="3" y="4.5" width="18" height="16.5" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
        folder: '<path d="M3 7.5a2 2 0 0 1 2-2h3.8l2 2.5H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
        user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
        save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M8 21v-7h8v7"/><path d="M8 3v4h6"/>',
        random: '<path d="M16 3.5h4.5V8"/><path d="M3.5 20.5 20.5 3.5"/><path d="M20.5 16v4.5H16"/><path d="M14.5 14.5l6 6"/><path d="M3.5 3.5l5 5"/>',
        globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 2.5 15.4 0 18-2.5-2.6-2.5-15.4 0-18Z"/>',
        check: '<path d="M20 6.5 9.2 17.3 4 12.1"/>',
        gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.4v2.8M12 18.8v2.8M21.6 12h-2.8M5.2 12H2.4M18.8 5.2 16.8 7.2M7.2 16.8l-2 2M18.8 18.8l-2-2M7.2 7.2l-2-2"/>',
        alert: '<path d="M12 3.5 2.5 20h19Z"/><path d="M12 10v4.5"/><path d="M12 17.3v.2"/>',
        undo: '<path d="M9 14.5 4 9.5l5-5"/><path d="M4 9.5h10.5a5 5 0 0 1 0 10H10"/>',
        trash: '<path d="M3.5 6h17"/><path d="M8.5 6V3.8h7V6"/><path d="M18.5 6l-.9 13.3a2 2 0 0 1-2 1.9h-7.2a2 2 0 0 1-2-1.9L5.5 6"/><path d="M10.2 10.5v6.5M13.8 10.5v6.5"/>',
        pin: '<path d="M12 16.5V22"/><path d="M9.2 2.5h5.6l-.9 5.8 3.6 3.4v1.8H6.5v-1.8l3.6-3.4Z"/>'
    },
    ic(name) {
        return `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${this.IC[name] || ''}</svg>`;
    },

    // หัวคอลัมน์วันที่เกาะใต้แถบเมนู — ต้องรู้ความสูงจริงของแถบ (ห่อบรรทัดได้ตามความกว้างจอ)
    syncAppBarHeight() {
        const bar = document.querySelector('.app-bar');
        if (!bar) return;
        document.documentElement.style.setProperty('--appbar-h', Math.round(bar.getBoundingClientRect().height) + 'px');
    },

    // หัวการ์ด (ชื่อกลุ่ม+ปุ่ม) เกาะใต้แถบเมนู → หัวคอลัมน์วันที่ต้องเกาะต่อจากนั้น จึงต้องรู้ความสูงจริงของหัวการ์ด
    syncPosHeadHeight() {
        document.querySelectorAll('.pos-block').forEach(b => {
            const h = b.querySelector('.pos-head');
            if (h) b.style.setProperty('--poshead-h', Math.round(h.getBoundingClientRect().height) + 'px');
            else b.style.removeProperty('--poshead-h');
        });
    },

    renderScheduleTab() {
        this.syncAppBarHeight();
        this.rotClear();   // วาดใหม่ทั้งแท็บ = คิดคนที่ซ้ำเดือนก่อนใหม่ (เปลี่ยนเดือน/ร่าง/สุ่มใหม่)
        if (typeof AdminBar !== 'undefined') AdminBar.schedule();
        // หัวลอยจอแคบ — สร้างใหม่หลังตารางถูกวาด (หน้าสรุปเวรไม่ได้โหลดไฟล์นี้ และไม่มีตารางเวร)
        if (typeof FloatHead !== 'undefined') setTimeout(() => { this.syncPosHeadHeight(); FloatHead.build(); }, 0);
        const c = this.el('scheduleContainer');
        const toggle = this.boardToggle();
        if (this.boardMode === 'bo') {   // back office = ไม่กรองตามการเผยแพร่ (ตารางแยก บุคลากรลงเอง)
            const positions = App.data.positions;
            c.innerHTML = toggle + (positions.length ? positions.map(p => this.boBlock(p)).join('')
                : '<div class="content-box empty-hint">ยังไม่มีกลุ่มงาน</div>');
            this.fitCells(c);
            return;
        }
        let positions = App.data.positions;
        if (App.isStaff()) {   // staff see only groups that have been published
            positions = positions.filter(p => App.posPublished(p.id));
            if (!positions.length) {
                c.innerHTML = toggle + '<div class="content-box empty-hint">ตารางเวรยังไม่เผยแพร่ — รอผู้จัดตารางเผยแพร่ก่อน แล้วกด “⟳ ดึงล่าสุด”</div>';
                return;
            }
        }
        if (!positions.length) { c.innerHTML = toggle; return; }
        c.innerHTML = toggle + positions.map(p => this.posBlock(p)).join('');
        if (typeof Keys !== 'undefined') Keys.armGrid();
        this.fitCells(c);
    },

    esc(s) {
        return String(s).replace(/[&<>"]/g, ch =>
            ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    }
};
