// หน้าตั้งค่า: แท็บย่อย · เมนู ⋯ · กติกาสถานที่ทำงาน · popup ตั้งค่าเครื่องหมายเวรแบบละเอียด
const Settings = {
    // ---- เมนู ⋯ (ใช้ร่วมทุกที่: แถบบน + หัวการ์ดกลุ่มงาน) ----
    closeMenus(except) {
        document.querySelectorAll('.menu-pop').forEach(p => { if (p !== except) p.hidden = true; });
    },
    initMenus() {
        document.addEventListener('click', e => {
            const btn = e.target.closest('.menu-btn');
            if (btn) {
                const pop = btn.parentElement.querySelector('.menu-pop');
                const willOpen = pop && pop.hidden;
                this.closeMenus();
                if (pop) pop.hidden = !willOpen;
                return;
            }
            // กดรายการในเมนู = ปิดเมนู · แต่ปุ่มปรับขนาดอักษรกดซ้ำได้ (เมนูค้างไว้)
            if (e.target.closest('.menu-pop')) {
                if (e.target.closest('.menu-item')) setTimeout(() => this.closeMenus(), 0);
                return;
            }
            this.closeMenus();
        });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') this.closeMenus(); });
    },

    // ---- แท็บย่อยของหน้า “ตั้งค่าเวร” ----
    initSubtabs() {
        document.querySelectorAll('.subtab-nav').forEach(nav => {
            nav.addEventListener('click', e => {
                const btn = e.target.closest('.subtab-btn');
                if (!btn) return;
                const panel = nav.parentElement;
                panel.querySelectorAll('.subtab-btn').forEach(b => b.classList.toggle('active', b === btn));
                panel.querySelectorAll('.subtab-panel').forEach(p => p.classList.toggle('active', p.dataset.sub === btn.dataset.sub));
            });
        });
    },

    // ---- สถานที่ทำงาน: กางกติกา “วันที่ต้องมาครบ” เฉพาะแถวที่กด ----
    initWorkplaces() {
        const list = UI.el('workplacesList');
        if (!list) return;
        list.addEventListener('click', e => {
            const btn = e.target.closest('.wp-toggle');
            if (!btn) return;
            const rules = btn.closest('.wp-row').querySelector('.wp-rules');
            rules.hidden = !rules.hidden;
            btn.classList.toggle('open', !rules.hidden);
        });
    },

    // ---- popup แก้ไขหน้าตาเครื่องหมาย (ข้อความ · แบบ · ความหมาย · สี) — กติกาอยู่ในตาราง ----
    editing: null,
    sel(field, opts, cur) {
        return `<select class="mkm-inp" data-field="${field}">` + opts.map(([v, l]) =>
            `<option value="${v}"${(cur || '') === v ? ' selected' : ''}>${l}</option>`).join('') + '</select>';
    },

    open(id) {
        const m = App.getMarker(id);
        if (!m) return;
        this.editing = id;
        this.render();
        UI.el('markerModal').hidden = false;
    },
    close() {
        const el = UI.el('markerModal');
        if (!el || el.hidden) return;
        el.hidden = true;
        this.editing = null;
        UI.renderMarkerSettings();
        UI.renderScheduleTab();
        ReportUI.render();
    },

    render() {
        const m = App.getMarker(this.editing);
        if (!m) return;
        const decoOpts = [['', 'ปกติ'], ['circle', 'วงกลม'], ['box', 'กรอบ'], ['underline', 'ขีดเส้นใต้']];
        const colorOpts = App.PRESET_COLORS.map(c => [c.hex, c.name]);

        UI.el('mkModalTitle').innerHTML = `⚙️ แก้ไขเครื่องหมาย <span class="mk-preview-chip" style="background:${m.color}">${UI.markerInner(m)}</span> ${UI.esc(m.label || m.text || '')}`;
        UI.el('mkModalBody').innerHTML = `
            <div class="mk-group">
                <h4>ชื่อและรูปแบบที่แสดงในตารางเวร</h4>
                <div class="field-row">
                    <label class="field"><span>ข้อความในช่อง</span>
                        <input type="text" class="mkm-inp mkm-text" data-field="text" value="${UI.esc(m.text)}" placeholder="ช, บ, ด..."></label>
                    <label class="field"><span>แบบตัวอักษร</span>${this.sel('deco', decoOpts, m.deco)}</label>
                    <label class="field"><span>สี</span>${this.sel('color', colorOpts, m.color)}</label>
                </div>
                <div class="field-row">
                    <label class="field mkm-label-field"><span>ความหมาย (แสดงใต้เครื่องหมาย + ในคำอธิบายท้ายตาราง)</span>
                        <input type="text" class="mkm-inp" data-field="label" value="${UI.esc(m.label || '')}" placeholder="เช่น หัวหน้าเวร, จ่ายยา"></label>
                </div>
            </div>
            <p class="mk-modal-hint">ช่วงเวลา · เวรบังคับ · การสุ่ม · จำกัดจำนวนครั้ง ตั้งได้ที่ตารางด้านหลัง popup นี้</p>`;
    },

    onEdit(e) {
        if (!this.editing) return;
        const inp = e.target.closest('.mkm-inp');
        if (!inp) return;
        App.updateMarker(this.editing, { [inp.dataset.field]: inp.value });
        const m = App.getMarker(this.editing);
        UI.el('mkModalTitle').innerHTML = `⚙️ แก้ไขเครื่องหมาย <span class="mk-preview-chip" style="background:${m.color}">${UI.markerInner(m)}</span> ${UI.esc(m.label || m.text || '')}`;
        UI.renderScheduleTab();
    },

    init() {
        this.initMenus();
        this.initSubtabs();
        this.initWorkplaces();
        const body = UI.el('mkModalBody');
        if (body) {
            body.addEventListener('input', e => this.onEdit(e));
            body.addEventListener('change', e => this.onEdit(e));
        }
        const close = () => this.close();
        const x = UI.el('mkModalX'), done = UI.el('mkModalClose');
        if (x) x.addEventListener('click', close);
        if (done) done.addEventListener('click', close);
        const tbl = UI.el('markerTable');
        if (tbl) tbl.addEventListener('click', e => {
            const gear = e.target.closest('.mk-gear');
            if (gear) this.open(gear.dataset.id);
        });
    }
};
