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

    setSheetStatus(msg, kind) {
        const el = this.el('sheetStatus');
        if (!el) return;
        el.textContent = msg;
        el.className = 'sheet-status' + (kind ? ' ' + kind : '');
    },

    render() {
        this.renderControls();
        this.renderScheduleTab();
        this.renderStaffEditor();
        this.renderLeaveTab();
        this.renderPositionsManager();
        this.renderWorkplaces();
        this.renderMarkerSettings();
        this.renderSplits();
        this.renderHolidayManager();
        this.renderBoMarkerSettings();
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
        // หัวลอยจอแคบ — สร้างใหม่หลังตารางถูกวาด (หน้าสรุปเวรไม่ได้โหลดไฟล์นี้ และไม่มีตารางเวร)
        if (typeof FloatHead !== 'undefined') setTimeout(() => { this.syncPosHeadHeight(); FloatHead.build(); }, 0);
        const c = this.el('scheduleContainer');
        const toggle = this.boardToggle();
        if (this.boardMode === 'bo') {   // back office = ไม่กรองตามการเผยแพร่ (ตารางแยก บุคลากรลงเอง)
            const positions = App.data.positions;
            c.innerHTML = toggle + (positions.length ? positions.map(p => this.boBlock(p)).join('')
                : '<div class="content-box empty-hint">ยังไม่มีตำแหน่ง</div>');
            this.fitCells(c);
            return;
        }
        let positions = App.data.positions;
        if (App.isStaff()) {   // staff see only groups that have been published
            positions = positions.filter(p => App.posPublished(p.id));
            if (!positions.length) {
                c.innerHTML = toggle + '<div class="content-box empty-hint">⏳ ตารางเวรยังไม่เผยแพร่ — รอผู้จัดตารางเผยแพร่ก่อน แล้วกด “⟳ ดึงล่าสุด”</div>';
                return;
            }
        }
        if (!positions.length) { c.innerHTML = toggle; return; }
        c.innerHTML = toggle + positions.map(p => this.posBlock(p)).join('');
        this.fitCells(c);
    },

    // ---- Back office block: blank grid, own marker set, per-person self-entry ----
    boBlock(pos) {
        const staff = Schedule.staffForPos(pos.id);
        const body = staff.length
            ? this.buildBoTable(pos.id, staff)
            : `<p class="pos-empty">ยังไม่มีรายชื่อตำแหน่งนี้ — เพิ่มที่แท็บ “บุคลากร”</p>`;
        return `<div class="content-box pos-block bo-block" data-pos="${pos.id}">
            <div class="pos-inner">
                <div class="pos-head">
                    <h2>${this.esc(pos.name)} <span class="pos-sub">Back Office · ${this.monthTitle()}</span></h2>
                    <div class="pos-actions no-print">
                        <button class="pos-print btn-secondary" data-pos="${pos.id}" type="button">${this.ic('print')} พิมพ์</button>
                        ${App.isAdmin() ? `<button class="bo-save btn-primary" data-pos="${pos.id}" type="button" title="บันทึก+ซิงก์ขึ้น Google Sheet">${this.ic('save')} บันทึก</button>` : ''}
                    </div>
                </div>
                <span class="table-hint no-print">คลิกช่อง = ลงเวร back office (${App.isStaff() ? 'แถวของตัวเอง' : 'ทุกคน'}) · ใส่ได้ 2/วัน${App.isStaff() ? ' · บันทึกอัตโนมัติในเครื่อง' : ''}</span>
                ${body}
                <div class="legend-bar no-print">
                    <span class="legend-label">เครื่องหมาย:</span>
                    <div class="legend">${this.buildBoLegend()}</div>
                </div>
            </div>
        </div>`;
    },

    buildBoLegend() {
        const ms = App.data.boMarkers || [];
        if (!ms.length) return `<span class="muted-note">ยังไม่มีเครื่องหมาย back office — เพิ่มที่แท็บ “ตั้งค่าเวร” (ล่างสุด)</span>`;
        return ms.map(m =>
            `<span class="legend-item"><span class="mk-chip" style="background:${m.color}">${this.esc(m.text)}</span>${m.label ? `<span class="legend-text">${this.esc(m.label)}</span>` : ''}</span>`
        ).join('');
    },

    buildBoTable(posId, staff) {
        const { year, month } = App.data;
        const days = Schedule.daysInMonth(year, month);
        return `<div class="table-scroll"><table class="schedule-table bo-table" data-pos="${posId}">
            ${this.buildHead(year, month, days)}
            ${this.buildBoBody(year, month, days, staff)}
        </table></div>`;
    },

    buildBoBody(year, month, days, staff) {
        const ym = App.currentKey();
        const rows = staff.map(s => {
            let cells = '', cnt = 0;
            for (let d = 1; d <= days; d++) {
                if (App.getBoCell(ym, s.id, d).length) cnt++;
                cells += this.boCellHtml(s.id, d, year, month);
            }
            const role = s.role ? `<span class="staff-role">${this.esc(s.role)}</span>` : '';
            const mine = App.isStaff() && s.id === App.session.staffId;
            const rowCls = [s.inactive ? 'staff-off' : '', mine ? 'row-mine' : '', (App.isStaff() && !mine) ? 'row-locked' : '']
                .filter(Boolean).join(' ');
            return `<tr data-staff="${s.id}"${rowCls ? ` class="${rowCls}"` : ''}>
                <td class="staff-col"><span class="staff-name" title="${this.esc(s.name)}">${this.esc(s.name)}</span>${role}</td>
                ${cells}
                <td class="sum-col total-col"><b>${cnt || ''}</b></td>
            </tr>`;
        }).join('');
        return `<tbody>${rows}</tbody>`;
    },

    boCellHtml(staffId, day, year, month) {
        const we = Schedule.isWeekend(year, month, day) ? ' weekend' : '';
        const hc = Holidays.get(year, month, day) ? ' holiday' : '';
        return `<td class="cell bo-cell${we}${hc}" data-staff="${staffId}" data-day="${day}">${this.boCellInner(staffId, day)}</td>`;
    },

    boCellInner(staffId, day) {
        const ids = App.getBoCell(App.currentKey(), staffId, day);
        if (!ids.length) return '';
        const chips = ids.map(id => {
            const m = App.getBoMarker(id);
            return m ? `<span class="mk-chip" style="background:${m.color}">${this.esc(m.text)}</span>` : '';
        }).join('');
        return `<span class="cell-fit">${chips}</span>`;
    },

    // ---- Back office cell popover (reuses #cellPopover DOM · editing.bo = true) ----
    openBoPopover(td) {
        const staffId = td.dataset.staff;
        const day = parseInt(td.dataset.day, 10);
        const staff = App.data.staff.find(s => s.id === staffId);
        if (!staff || (staff.inactive && !App.isStaff())) return;
        if (App.isStaff() && staff.id !== App.session.staffId) return;   // บุคลากรเติมแถวตัวเอง
        this.editing = { staffId, day, posId: staff.pos, cell: td, bo: true };
        this.renderBoPopover();
        this.positionPopover(td);
    },

    renderBoPopover() {
        if (!this.editing) return;
        const { staffId, day } = this.editing;
        const arr = App.getBoCell(App.currentKey(), staffId, day);
        const staff = App.data.staff.find(s => s.id === staffId);
        const markers = (App.data.boMarkers || []).filter(m => App.boMarkerInPos(m, staff ? staff.pos : ''));
        const full = arr.length >= 2;
        const current = arr.length
            ? arr.map((id, idx) => {
                const m = App.getBoMarker(id);
                return `<span class="cp-chip" style="background:${m ? m.color : '#eee'}">${m ? this.esc(m.text) : '?'}<button class="cp-del" data-idx="${idx}" title="เอาออก">×</button></span>`;
            }).join('')
            : `<span class="muted-note">— ว่าง —</span>`;
        const picks = markers.length
            ? markers.map(m => {
                const dis = full || arr.includes(m.id) ? ' disabled' : '';
                return `<button class="cp-pick" data-id="${m.id}"${dis} style="background:${m.color}" title="${this.esc(m.label || m.text)}">${this.esc(m.text) || '·'}</button>`;
            }).join('')
            : '<span class="muted-note">ยังไม่มีเครื่องหมาย back office — เพิ่มที่ “ตั้งค่าเวร” (ล่างสุด)</span>';
        this.el('cellPopover').innerHTML = `
            <div class="cp-head"><span class="cp-title">${this.esc(staff ? staff.name : '')} · วันที่ ${day} · Back Office${full ? ' <span class="cp-full">(ครบ 2)</span>' : ''}</span><button class="cp-x" type="button" title="ปิด">×</button></div>
            <div class="cp-current">${current}</div>
            <div class="cp-pick-wrap">${picks}</div>
            <div class="cp-foot"><button class="cp-clear" type="button">ลบทั้งหมด</button><button class="cp-close" type="button">เสร็จ</button></div>`;
    },

    addBoToCell(markerId) {
        if (!this.editing) return;
        const { staffId, day } = this.editing;
        const arr = App.getBoCell(App.currentKey(), staffId, day);
        if (arr.length >= 2 || arr.includes(markerId)) return;
        arr.push(markerId);
        App.setBoCell(App.currentKey(), staffId, day, arr);
        this.afterBoChange();
    },
    removeBoFromCell(idx) {
        if (!this.editing) return;
        const { staffId, day } = this.editing;
        const arr = App.getBoCell(App.currentKey(), staffId, day);
        arr.splice(idx, 1);
        App.setBoCell(App.currentKey(), staffId, day, arr);
        this.afterBoChange();
    },
    clearBoCell() {
        if (!this.editing) return;
        const { staffId, day } = this.editing;
        App.setBoCell(App.currentKey(), staffId, day, []);
        this.afterBoChange();
    },
    afterBoChange() {
        const { staffId, day, posId } = this.editing;
        const table = this.el('scheduleContainer').querySelector(`table.bo-table[data-pos="${posId}"]`);
        if (table) {
            const td = table.querySelector(`td.bo-cell[data-staff="${staffId}"][data-day="${day}"]`);
            if (td) td.innerHTML = this.boCellInner(staffId, day);
            const ym = App.currentKey(), days = Schedule.daysInMonth(App.data.year, App.data.month);
            let cnt = 0; for (let d = 1; d <= days; d++) if (App.getBoCell(ym, staffId, d).length) cnt++;
            const tb = table.querySelector(`tr[data-staff="${staffId}"] .total-col b`);
            if (tb) tb.textContent = cnt || '';
            this.fitCells(table);
        }
        this.renderBoPopover();
    },

    // บรรทัดสถานะใต้ชื่อกลุ่ม — บอกตรง ๆ ว่าเจ้าหน้าที่เห็นตารางนี้แล้วหรือยัง
    posStatus(pos) {
        const when = this.fmtTime(((App.data.publishedPos && App.data.publishedPos[App.currentKey()]) || {})[pos.id]);
        // คำอธิบายท้ายป้ายเขียนถึงแอดมิน — เจ้าหน้าที่เห็นแค่ป้ายสถานะก็พอ
        if (App.posPublished(pos.id)) {
            // เจ้าหน้าที่: ป้ายสั้น เหลือแค่วันที่ (เวลาเต็มอยู่ใน title) — จะได้อยู่แถวเดียวกับชื่อกลุ่มได้
            if (App.isStaff()) {
                const day = this.fmtDay(((App.data.publishedPos && App.data.publishedPos[App.currentKey()]) || {})[pos.id]);
                return `<span class="pos-state ok" title="เผยแพร่เมื่อ ${when}">${this.ic('check')} เผยแพร่${day ? ' ' + day : ''}</span>`;
            }
            return `<span class="pos-state ok" title="เจ้าหน้าที่เห็นตารางนี้และแลกเวรได้">${this.ic('check')} เผยแพร่แล้ว${when ? ' · ' + when : ''}</span>`;
        }
        return `<span class="pos-state draft" title="${App.isStaff() ? 'ยังแลกเวรไม่ได้' : 'ยังไม่เผยแพร่ — เจ้าหน้าที่ยังไม่เห็นตารางนี้'}">● ฉบับร่าง</span>`;
    },

    posBlock(pos) {
        const staff = Schedule.staffForPos(pos.id);
        const markers = Schedule.markersForPos(pos.id);
        const orig = App.isStaff() && !!this.origPos[pos.id];   // สลับดูต้นฉบับเฉพาะกลุ่มนี้
        let body;
        if (!staff.length) body = `<p class="pos-empty">ยังไม่มีรายชื่อตำแหน่งนี้ — เพิ่มที่แท็บ “บุคลากร”</p>`;
        else if (orig) {                                        // อ่านจาก publishedSchedules แล้วปิดทันที กันหลุดไปโดนส่วนอื่น
            App.viewPublished = true;
            try { body = this.buildScheduleTable(pos.id, staff); }
            finally { App.viewPublished = false; }
        } else body = this.buildScheduleTable(pos.id, staff);
        return `<div class="content-box pos-block${orig ? ' board-orig' : ''}" data-pos="${pos.id}">
            <div class="pos-inner">
                <div class="pos-head">
                    <h2>${this.esc(pos.name)} <span class="pos-sub">${this.monthTitle()}</span></h2>
                    <div class="pos-actions no-print">
                        <span class="pos-status pos-status-top no-print">${this.posStatus(pos)}</span>
                        ${App.isStaff() ? `<button class="pos-orig${orig ? ' active' : ''}" data-pos="${pos.id}" type="button"
                            title="สลับดูตารางที่เผยแพร่ ก่อนมีการแลกเวร"><span class="btn-ic">${this.ic('eye')}</span> ตารางต้นฉบับ</button>
                        <button class="pos-hist menu-btn" data-pos="${pos.id}" type="button" title="ประวัติการแลกเวรเดือนนี้"><span class="btn-ic">${this.ic('clock')}</span> ประวัติการแลกเวร</button>
                        <button class="pos-print menu-btn" data-pos="${pos.id}" type="button" title="พิมพ์ตารางนี้"><span class="btn-ic">${this.ic('print')}</span> พิมพ์ตาราง</button>` : ''}
                        <div class="draft-tabs admin-only" title="สุ่มเปรียบเทียบ 3 ร่างของตำแหน่งนี้ (วันลา+เวรที่ปักหมุด ใช้ร่วมทุกร่าง)">
                            ${[1, 2, 3].map(n => `<button class="draft-tab${App.activeDraftNum(pos.id) === n ? ' active' : ''}" data-pos="${pos.id}" data-draft="${n}" type="button">ร่าง ${n}</button>`).join('')}
                        </div>
                        <button class="pos-random btn-primary admin-only" data-pos="${pos.id}" type="button">${this.ic('random')} สุ่มเวร</button>
                        <button class="pos-save btn-secondary admin-only" data-pos="${pos.id}" type="button" title="บันทึกงานขึ้น Google Sheet (ไม่เผยแพร่ให้เจ้าหน้าที่)">${this.ic('save')} บันทึก</button>
                        <button class="pos-publish admin-only${App.posPublished(pos.id) ? ' is-pub' : ''}" data-pos="${pos.id}" type="button" title="${App.posPublished(pos.id) ? 'กดเพื่อเผยแพร่ซ้ำ (ทับของเดิม)' : 'เผยแพร่กลุ่มนี้ให้เจ้าหน้าที่ดู'}">${App.posPublished(pos.id) ? this.ic('check') + ' เผยแพร่แล้ว' : this.ic('globe') + ' เผยแพร่'}</button>
                        <div class="menu-wrap admin-only">
                            <button class="menu-btn pos-menu-btn" type="button" title="เพิ่มเติม">⋯</button>
                            <div class="menu-pop" hidden>
                                <button class="menu-item pos-print" data-pos="${pos.id}" type="button">${this.ic('print')} พิมพ์ตารางนี้</button>
                                <button class="menu-item pos-hist" data-pos="${pos.id}" type="button">${this.ic('clock')} ประวัติการแลกเวร</button>
                                ${App.isAdmin() ? `${App.posPublished(pos.id) ? `<button class="menu-item pos-unpublish" data-pos="${pos.id}" type="button">${this.ic('undo')} ยกเลิกเผยแพร่ (เจ้าหน้าที่จะไม่เห็น)</button>` : ''}
                                <button class="menu-item danger pos-clear" data-pos="${pos.id}" type="button">${this.ic('trash')} ล้างเวรทั้งกลุ่มนี้</button>` : ''}
                            </div>
                        </div>
                    </div>
                </div>
                ${body}
                <div class="legend-bar no-print">
                    <span class="legend-label">เครื่องหมาย:</span>
                    <div class="legend">${this.buildLegend(markers)}</div>
                </div>
            </div>
        </div>`;
    },

    buildLegend(markers) {
        if (!markers.length)
            return `<span class="muted-note">ยังไม่มีเครื่องหมายของตำแหน่งนี้ — เพิ่มที่แท็บ “ตั้งค่าเวร”</span>`;
        return markers.map(m =>
            `<span class="legend-item"><span class="mk-chip" style="background:${m.color}">${this.markerInner(m)}</span>${m.label ? `<span class="legend-text">${this.esc(m.label)}</span>` : ''}</span>`
        ).join('');
    },


    buildScheduleTable(posId, staff) {
        const { year, month } = App.data;
        const days = Schedule.daysInMonth(year, month);
        return `<div class="table-scroll"><table class="schedule-table" data-pos="${posId}">
            ${this.buildHead(year, month, days)}
            ${this.buildBody(year, month, days, staff)}
            ${this.buildFoot(posId, year, month, days)}
        </table></div>`;
    },

    buildHead(year, month, days) {
        let dayCols = '';
        for (let d = 1; d <= days; d++) {
            const hol = Holidays.get(year, month, d);
            const we = Schedule.isWeekend(year, month, d) ? ' weekend' : '';
            const hc = hol ? ' holiday' : '';
            const dow = Schedule.DOW_NAMES[Schedule.dayOfWeek(year, month, d)];
            const title = hol ? ` title="${this.esc(hol)}"` : (App.isAdmin() ? ' title="คลิกเพื่อเพิ่มวันหยุด"' : '');
            dayCols += `<th class="day-col${we}${hc}" data-day="${d}"${title}><span class="dnum">${d}</span><span class="dow">${dow}</span></th>`;
        }
        return `<thead><tr>
            <th class="staff-col">บุคลากร</th>
            ${dayCols}
            <th class="sum-col total-col">รวม</th>
        </tr></thead>`;
    },

    buildBody(year, month, days, staff) {
        const rows = staff.map(s => {
            let cells = '';
            for (let d = 1; d <= days; d++) {
                cells += this.cellHtml(s.id, d, year, month);
            }
            const sm = Schedule.staffSummary(s.id);
            const role = s.role ? `<span class="staff-role">${this.esc(s.role)}</span>` : '';
            const mine = App.isStaff() && s.id === App.session.staffId;
            const rowCls = [s.inactive ? 'staff-off' : '', mine ? 'row-mine' : '', (App.isStaff() && !mine) ? 'row-locked' : '']
                .filter(Boolean).join(' ');
            return `<tr data-staff="${s.id}"${rowCls ? ` class="${rowCls}"` : ''}>
                <td class="staff-col"><span class="staff-name" title="${this.esc(s.name)}">${this.esc(s.name)}</span>${role}</td>
                ${cells}
                <td class="sum-col total-col"><b>${sm._work || ''}</b></td>
            </tr>`;
        }).join('');
        return `<tbody>${rows}</tbody>`;
    },

    cellHtml(staffId, day, year, month) {
        const we = Schedule.isWeekend(year, month, day) ? ' weekend' : '';
        const hc = Holidays.get(year, month, day) ? ' holiday' : '';
        const lv = App.getLeave(App.currentKey(), staffId).includes(day) ? ' on-leave' : '';
        const lk = (App.isAdmin() && App.isLockedCell(App.currentKey(), staffId, day)) ? ' pinned' : '';
        return `<td class="cell${we}${hc}${lv}${lk}" data-staff="${staffId}" data-day="${day}">${this.cellInner(staffId, day)}</td>`;
    },

    // ลำดับเครื่องหมายในช่อง เรียงซ้าย→ขวาตามเวลาขึ้นเวร:
    // ด (00-08 น.) → เช้า/กลางวัน → บ่าย → x (กันเวรของดึกคืนถัดไป) · ใช้ทั้งตารางบนเว็บและใบพิมพ์
    sortMarkIds(ids, cat) {
        const key = id => {
            const m = App.getMarker(id);
            if (!m) return 3;
            if (App.isNoAfternoonMarker(m)) return 5;   // x → ขวาสุด
            const f = App.slotFlags(m, cat);
            if (f.night) return 0;                        // ด → ซ้ายสุด
            if (f.morning) return 1;                      // เช้า/กลางวัน (smc เสาร์-อาทิตย์)
            if (f.afternoon) return 2;                    // บ่าย (smc วันธรรมดา)
            return 3;
        };
        return ids.slice().sort((a, b) => key(a) - key(b));
    },

    cellInner(staffId, day) {
        const ids = App.getCell(staffId, day);
        if (!ids.length) return '';
        const staff = App.data.staff.find(s => s.id === staffId);
        const dupBy = {};
        if (staff) Schedule.dupDetail(staff.pos, day).forEach(d => { dupBy[d.m.id] = d; });
        const cat = Schedule.dayCategory(App.data.year, App.data.month, day);
        const chips = this.sortMarkIds(ids, cat).map(id => {
            const m = App.getMarker(id);
            if (!m) return '';
            const d = dupBy[id];
            return `<span class="mk-chip${d ? ' dup' : ''}" style="background:${m.color}"${d ? ` title="${this.esc(this.dupTitle(d))}"` : ''}>${this.markerInner(m)}</span>`;
        }).join('');
        return `<span class="cell-fit">${chips}</span>`;   // wrap เสมอ: ไม่พอดีช่อง → พับ 2 แถว · พอดี → แถวเดียว
    },

    // เวรหลายตัวจะ wrap เป็น 2 แถวเอง (flex-wrap + ช่องสูง auto) — fit นี้ย่อเฉพาะกรณี chip เดียวกว้างเกินช่องจริง ๆ
    fitCells(scope) {
        const root = scope || this.el('scheduleContainer');
        if (!root) return;
        const fits = Array.prototype.slice.call(root.querySelectorAll('.cell-fit'));
        if (!fits.length) return;
        fits.forEach(f => { f.style.transform = ''; });               // reset to natural size
        const scales = fits.map(f => {                                // batch READ (single layout)
            const avail = f.parentElement.clientWidth - 2, w = f.scrollWidth;
            return (w > avail + 3 && avail > 0) ? Math.max(0.4, avail / w) : 1;   // +3 กัน wrap พอดีช่องแล้วโดนย่อจิ๋ว
        });
        fits.forEach((f, i) => { if (scales[i] < 1) f.style.transform = `scale(${scales[i].toFixed(3)})`; });   // batch WRITE
    },

    buildFoot(posId, year, month, days) {
        let covCells = '', reqCells = '';
        for (let d = 1; d <= days; d++) {
            const we = Schedule.isWeekend(year, month, d) ? ' weekend' : '';
            const hc = Holidays.get(year, month, d) ? ' holiday' : '';
            covCells += `<td class="cov${we}${hc}" data-day="${d}">${Schedule.dayShiftsPos(posId, d) || ''}</td>`;
            const st = this.reqState(posId, d);
            reqCells += `<td class="${st.cls}${we}${hc}" data-day="${d}"${st.title ? ` title="${this.esc(st.title)}"` : ''}>${st.txt}</td>`;
        }
        return `<tfoot>
            <tr class="cov-row">
                <td class="staff-col cov-head">รวมเวร/วัน</td>
                ${covCells}
                <td class="sum-col total-col"></td>
            </tr>
            <tr class="req-row no-print">
                <td class="staff-col cov-head">ครบเวรบังคับ</td>
                ${reqCells}
                <td class="sum-col total-col"></td>
            </tr>
        </tfoot>`;
    },

    // ชื่อเวรแบบอ่านออก: text + deco (บ สี่เหลี่ยม / ช วงกลม / ช ขีดเส้นใต้) — กันสับสน deco variant ที่ text ซ้ำกัน
    markerDesc(m) {
        if (!m) return '?';
        const deco = { circle: ' วงกลม', box: ' สี่เหลี่ยม', underline: ' ขีดเส้นใต้' }[m.deco] || '';
        return (m.text || '').trim() + deco;
    },

    // ✓ = ครบ · ขาด = โชว์ "สัญลักษณ์เวรที่ขาด" จริง (chip + deco) · ว่าง = วันนี้ไม่ได้ตั้งบังคับ
    // ชื่อคนที่ถือเวรซ้ำ — ซ้ำข้ามกลุ่มบอกชื่อกลุ่มกำกับ (ไม่งั้นหาไม่เจอว่าอีกคนอยู่กลุ่มไหน)
    dupTitle(d) {
        const who = d.who.map(w => {
            const p = d.cross ? App.getPosition(w.pos) : null;
            return w.name + (p ? ` (${p.name})` : '');
        }).join(' · ');
        return (d.cross ? 'เวรซ้ำข้ามกลุ่ม: ' : 'เวรซ้ำในวันนี้: ') + who;
    },

    reqState(posId, day) {
        const { year, month } = App.data;
        const miss = Schedule.requiredMissing(posId, year, month, day);   // null = วันนี้ไม่มีเวรบังคับ
        const missing = miss || [];
        const dups = Schedule.dupDetail(posId, day);
        if (!missing.length && !dups.length) {
            return miss === null ? { cls: 'req', txt: '', title: '' }
                : { cls: 'req ok', txt: '✓', title: 'ครบเวรบังคับ' };
        }
        const chip = (m, cls) => `<span class="mk-chip ${cls}" style="background:${m.color}">${this.markerInner(m)}</span>`;
        const txt = missing.map(m => chip(m, 'req-mk')).join('') + dups.map(d => chip(d.m, 'req-dup')).join('');
        const title = [
            missing.length ? 'ขาด: ' + missing.map(m => this.markerDesc(m)).join(' · ') : '',
            dups.length ? dups.map(d => this.markerDesc(d.m) + ' → ' + this.dupTitle(d)).join(' · ') : ''
        ].filter(Boolean).join('  ·  ');
        return { cls: 'req ' + (missing.length ? 'bad' : 'warn'), txt: `<span class="req-miss">${txt}</span>`, title };
    },

    setReqCell(table, posId, day) {
        const td = table.querySelector(`.req[data-day="${day}"]`);
        if (!td) return;
        const st = this.reqState(posId, day);
        const keep = td.className.match(/\b(weekend|holiday)\b/g) || [];
        td.className = (st.cls + ' ' + keep.join(' ')).trim();
        td.innerHTML = st.txt;   // st.txt เป็น HTML (chip สัญลักษณ์เวรที่ขาด)
        if (st.title) td.setAttribute('title', st.title); else td.removeAttribute('title');
    },

    // ---- Cell popover (pick up to 2 markers) --------------------------
    editing: null,   // { staffId, day, posId, cell }

    openCellPopover(td) {
        const staffId = td.dataset.staff;
        const day = parseInt(td.dataset.day, 10);
        const staff = App.data.staff.find(s => s.id === staffId);
        if (!staff || (staff.inactive && !App.isStaff())) return;   // "ไม่ลงเวร" กันแค่ร่าง admin/ตัวสุ่ม — เจ้าตัวยังแลกเวรได้
        if (App.isStaff() && staff.id !== App.session.staffId) return;   // staff edits own row only
        if (App.isStaff() && !App.posPublished(staff.pos)) return;       // เดือน/กลุ่มที่ยังไม่เผยแพร่ — แก้/แลกไม่ได้
        this.editing = { staffId, day, posId: staff.pos, cell: td };
        this.renderPopover();
        this.positionPopover(td);
    },

    // place the shared cellPopover under (or above) a cell, clamped to the viewport
    positionPopover(td) {
        const pop = this.el('cellPopover');
        pop.hidden = false;
        const r = td.getBoundingClientRect();
        const pw = pop.offsetWidth, ph = pop.offsetHeight;
        let left = r.left + window.scrollX;
        let top = r.bottom + window.scrollY + 4;
        if (left + pw > window.scrollX + document.documentElement.clientWidth - 8)
            left = window.scrollX + document.documentElement.clientWidth - pw - 8;
        if (r.bottom + ph + 8 > document.documentElement.clientHeight)
            top = r.top + window.scrollY - ph - 4;
        pop.style.left = Math.max(8, left) + 'px';
        pop.style.top = top + 'px';
    },

    renderPopover() {
        if (!this.editing) return;
        const { staffId, day, posId } = this.editing;
        const arr = App.getCell(staffId, day);
        const markers = Schedule.markersForPos(posId);
        const staff = App.data.staff.find(s => s.id === staffId);

        const current = arr.length
            ? arr.map((id, idx) => {
                const m = App.getMarker(id);
                return `<span class="cp-chip" style="background:${m ? m.color : '#eee'}">${m ? this.markerInner(m) : '?'}<button class="cp-del" data-idx="${idx}" title="เอาออก">×</button></span>`;
            }).join('')
            : `<span class="muted-note">— ว่าง —</span>`;

        const staffFree = App.isStaff();   // หน้าแลกเปลี่ยน: ลงอิสระ (ไม่จำกัดเวร/วัน + ไม่เช็คคู่ชน)
        const cap = staffFree ? App.MAX_CELL : 2;
        const full = arr.length >= cap;
        const cat = Schedule.dayCategory(App.data.year, App.data.month, day);
        const existing = (!staffFree && arr.length === 1) ? App.getMarker(arr[0]) : null;
        const picks = markers.map(m => {
            const conflict = existing ? this.cellPairBlocked(staff, existing, m, cat) : false;
            const dis = full || arr.includes(m.id) || conflict ? ' disabled' : '';
            const tip = conflict ? this.conflictReason(existing, m, cat) : (m.label || m.text);
            return `<button class="cp-pick" data-id="${m.id}"${dis} style="background:${m.color}" title="${this.esc(tip)}">${this.markerInner(m)}</button>`;
        }).join('');

        this.el('cellPopover').innerHTML = `
            <div class="cp-head"><span class="cp-title">${this.esc(staff ? staff.name : '')} · วันที่ ${day}${full ? ` <span class="cp-full">(ครบ ${cap} แล้ว)</span>` : ''}</span><button class="cp-x" type="button" title="ปิด">×</button></div>
            <div class="cp-current">${current}</div>
            <div class="cp-pick-wrap">${picks || '<span class="muted-note">ไม่มีเครื่องหมาย</span>'}</div>
            <div class="cp-foot">
                ${App.isAdmin() ? `<button class="cp-pin${App.isLockedCell(App.currentKey(), staffId, day) ? ' on' : ''}" type="button" title="ปักหมุดกันสุ่มทับ (ตั้งก่อนกดสุ่ม)">${this.ic('pin')} ${App.isLockedCell(App.currentKey(), staffId, day) ? 'ปักหมุดอยู่' : 'ปักหมุด'}</button>` : ''}
                <button class="cp-clear" type="button">ลบทั้งหมด</button>
                <button class="cp-close" type="button">เสร็จ</button>
            </div>`;
    },

    // ปลดล็อกคู่เวรเฉพาะหน้าแก้เซลล์/แลกเปลี่ยน ตามความสามารถของคน (ตัวสุ่มยังใช้ App.pairConflict ตรง ๆ — บล็อกเหมือนเดิม):
    //   nightMorning   = ลง ด (เลิก 08:00) ต่อเช้าได้ → ปลด ด+เช้า
    //   afternoonNight = ลงบ่ายต่อดึกได้ → ปลด x+บ่าย (x = วันก่อนขึ้นดึก)
    cellPairBlocked(staff, a, b, cat) {
        if (!App.pairConflict(a, b, cat)) return false;
        const xAfternoon = (App.isNoAfternoonMarker(a) && App.slotFlags(b, cat).afternoon)
            || (App.isNoAfternoonMarker(b) && App.slotFlags(a, cat).afternoon);
        if (xAfternoon) return !(staff && staff.afternoonNight);   // คู่ x+บ่าย
        return !(staff && staff.nightMorning);                     // คู่ ด+เช้า/กลางวัน (ที่เหลือ)
    },

    // a is the marker already in the cell, b is the one being added
    conflictReason(a, b, cat) {
        const fa = App.slotFlags(a, cat), fb = App.slotFlags(b, cat);
        if ((App.isNoAfternoonMarker(a) && fb.afternoon) || (App.isNoAfternoonMarker(b) && fa.afternoon))
            return 'X ห้ามอยู่ช่องเดียวกับเวรบ่าย';
        return 'ด ห้ามอยู่ช่องเดียวกับเวรเช้า/กลางวัน';
    },

    // เจ้าหน้าที่ลงเวรของตัวเอง: เวรที่คนอื่นถืออยู่ → ถามก่อนว่าเอามาจากใคร แล้วย้ายให้ครั้งเดียว (ไม่ต้อง login อีกคน)
    addToCell(markerId) {
        if (!this.editing) return;
        const { staffId, day, posId } = this.editing;
        if (App.isStaff() && staffId === App.session.staffId) {
            SwapUI.askTake(markerId, day, posId, from => {
                if (from) SwapUI.takeFrom(from, day, markerId, posId);
                this.addCellAt(staffId, day, posId, markerId);
            });
            return;
        }
        this.addCellAt(staffId, day, posId, markerId);
    },

    addCellAt(staffId, day, posId, markerId) {
        const arr = App.getCell(staffId, day);
        const staffFree = App.isStaff();   // หน้าแลกเปลี่ยน: ลงอิสระ ไม่จำกัดเวร/วัน + ไม่เช็คคู่ชน
        const cap = staffFree ? App.MAX_CELL : 2;
        if (arr.length >= cap || arr.includes(markerId)) return;
        if (!staffFree && arr.length === 1) {
            const cat = Schedule.dayCategory(App.data.year, App.data.month, day);
            const staff = App.data.staff.find(s => s.id === staffId);
            if (this.cellPairBlocked(staff, App.getMarker(arr[0]), App.getMarker(markerId), cat)) return;
        }
        arr.push(markerId);
        App.setCell(staffId, day, arr);
        if (staffFree) SwapUI.justAdded[day + ':' + markerId] = 1;   // เพิ่งลงเอง → เอาออกไม่ต้องถามว่ายกให้ใคร
        this.autoLinkNightFor(staffId, posId, day, markerId);
        this.afterCellChangeAt(staffId, day, posId);
    },

    // เวรดึกเป็นคู่: ลง ด วันนี้ → เติม X วันก่อน · ลง X วันนี้ → เติม ด วันถัดไป
    // find the target cell for the night partner (rolls over to prev/next month)
    nightPartnerTarget(m) { return this.nightPartnerTargetAt(m, this.editing.posId, this.editing.day); },
    nightPartnerTargetAt(m, posId, day) {
        let partnerText, delta;
        if (App.isNoMorningMarker(m)) { partnerText = 'x'; delta = -1; }       // ด → x เมื่อวาน
        else if (App.isNoAfternoonMarker(m)) { partnerText = 'ด'; delta = 1; } // x → ด พรุ่งนี้
        else return null;
        const partner = Schedule.markersForPos(posId).find(mk =>
            (mk.text || '').trim().toLowerCase() === partnerText.toLowerCase());
        if (!partner) return null;
        const t = Schedule.shiftDate(App.data.year, App.data.month, day, delta);
        return { partner, key: App.ymKey(t.year, t.month), day: t.day };
    },

    autoLinkNight(markerId) { const e = this.editing; return this.autoLinkNightFor(e.staffId, e.posId, e.day, markerId); },
    autoLinkNightFor(staffId, posId, day, markerId) {
        const m = App.getMarker(markerId);
        const tgt = m && this.nightPartnerTargetAt(m, posId, day);
        if (!tgt) return;
        const tArr = App.getCellIn(tgt.key, staffId, tgt.day);
        if (tArr.includes(tgt.partner.id) || tArr.length >= App.MAX_CELL) return;
        const [ty, tm] = tgt.key.split('-').map(Number);
        const tCat = Schedule.dayCategory(ty, tm, tgt.day);
        // บ่ายต่อดึก: วันก่อนขึ้นดึกมีเวรบ่ายอยู่แล้ว → ไม่เติม x (x แค่กันเวรมาต่อ · ไม่นับเป็นเวร)
        if (App.isNoAfternoonMarker(tgt.partner) && tArr.some(id => App.slotFlags(App.getMarker(id), tCat).afternoon)) return;
        const staff = App.data.staff.find(s => s.id === staffId);
        if (tArr.length === 1 && this.cellPairBlocked(staff, App.getMarker(tArr[0]), tgt.partner, tCat)) return;
        tArr.push(tgt.partner.id);
        App.setCellIn(tgt.key, staffId, tgt.day, tArr);
        if (tgt.key === App.currentKey()) this.refreshCell(staffId, tgt.day, posId);
    },

    // repaint every staff cell in one day-column (dup highlight) + รวมคนทำงาน + บังคับ
    refreshDayColumn(posId, day) {
        const table = this.el('scheduleContainer').querySelector(`table[data-pos="${posId}"]`);
        if (!table) return;
        table.querySelectorAll(`td.cell[data-day="${day}"]`).forEach(td => {
            td.innerHTML = this.cellInner(td.dataset.staff, day);
            td.classList.toggle('pinned', App.isAdmin() && App.isLockedCell(App.currentKey(), td.dataset.staff, day));
        });
        const cov = table.querySelector(`.cov[data-day="${day}"]`);
        if (cov) cov.textContent = Schedule.dayShiftsPos(posId, day) || '';
        this.setReqCell(table, posId, day);
        this.fitCells(table);
    },

    // update one staff's total, then repaint the whole day column
    // pins are set explicitly via the popover 📌 button — clearing a cell drops its pin
    unpinIfEmpty(key, staffId, day) {
        if (!App.getCellIn(key, staffId, day).length) App.unlockCell(key, staffId, day);
    },

    // toggle pin on the editing cell (+ its night ด/x partner) — copies content to the shared base so it survives on every draft
    togglePin() {
        if (!this.editing || !App.isAdmin()) return;
        const { staffId, day } = this.editing;
        const key = App.currentKey();
        const on = !App.isLockedCell(key, staffId, day);
        const setPin = (k, sid, d) => {
            if (on) { App.setCellBase(k, sid, d, App.getCellIn(k, sid, d)); App.lockCell(k, sid, d); }
            else App.unlockCell(k, sid, d);
        };
        App.getCell(staffId, day).forEach(id => {   // ด/x pair shares the pin (partner may be another day/month)
            const tgt = this.nightPartnerTarget(App.getMarker(id));
            if (tgt) setPin(tgt.key, staffId, tgt.day);
        });
        setPin(key, staffId, day);
        this.afterCellChange();
    },

    refreshCell(staffId, day, posId) {
        const table = this.el('scheduleContainer').querySelector(`table[data-pos="${posId}"]`);
        if (!table) return;
        const tb = table.querySelector(`tr[data-staff="${staffId}"] .total-col b`);
        if (tb) tb.textContent = Schedule.staffSummary(staffId)._work || '';
        this.refreshDayColumn(posId, day);
    },

    // ลบคู่: เอา ด ออก → ลบ X วันก่อน · เอา X ออก → ลบ ด วันถัดไป
    autoUnlinkNight(markerId) { const e = this.editing; return this.autoUnlinkNightFor(e.staffId, e.posId, e.day, markerId); },
    autoUnlinkNightFor(staffId, posId, day, markerId) {
        const m = App.getMarker(markerId);
        const tgt = m && this.nightPartnerTargetAt(m, posId, day);
        if (!tgt) return;
        const tArr = App.getCellIn(tgt.key, staffId, tgt.day);
        const i = tArr.indexOf(tgt.partner.id);
        if (i < 0) return;
        tArr.splice(i, 1);
        App.setCellIn(tgt.key, staffId, tgt.day, tArr);
        if (tgt.key === App.currentKey()) this.refreshCell(staffId, tgt.day, posId);
    },

    removeFromCell(idx) {
        if (!this.editing) return;
        const { staffId, day, posId } = this.editing;
        const removed = App.getCell(staffId, day)[idx];
        if (App.isStaff() && staffId === App.session.staffId && removed) {
            SwapUI.askGive(removed, day, posId, to => {
                this.dropCellAt(staffId, day, posId, removed);
                if (to) SwapUI.giveTo(to, day, removed, posId);
            });
            return;
        }
        this.dropCellAt(staffId, day, posId, removed);
    },

    // เอาออกด้วย id ไม่ใช้ index — หลัง popup ยืนยัน ลำดับในช่องอาจเปลี่ยนไปแล้ว
    dropCellAt(staffId, day, posId, markerId) {
        const arr = App.getCell(staffId, day);
        const i = arr.indexOf(markerId);
        if (i < 0) return;
        arr.splice(i, 1);
        App.setCell(staffId, day, arr);
        this.unpinIfEmpty(App.currentKey(), staffId, day);
        delete SwapUI.justAdded[day + ':' + markerId];
        this.autoUnlinkNightFor(staffId, posId, day, markerId);
        this.afterCellChangeAt(staffId, day, posId);
    },

    // ลบทั้งหมด = เอาออกเฉย ๆ ไม่ถามว่ายกให้ใคร (การยกเวรให้ใช้ปุ่ม × ทีละเวร)
    clearCell() {
        if (!this.editing) return;
        const { staffId, day, posId } = this.editing;
        const removed = App.getCell(staffId, day);
        App.setCell(staffId, day, []);
        this.unpinIfEmpty(App.currentKey(), staffId, day);
        removed.forEach(id => { delete SwapUI.justAdded[day + ':' + id]; this.autoUnlinkNightFor(staffId, posId, day, id); });
        this.afterCellChangeAt(staffId, day, posId);
    },

    afterCellChange() { const e = this.editing; this.afterCellChangeAt(e.staffId, e.day, e.posId); },
    afterCellChangeAt(staffId, day, posId) {
        this.stripRedundantX(staffId, day);   // บ่ายต่อดึก: มีทั้ง x และบ่ายในช่อง → เอา x ออก (ด วันถัดไปคงเดิม)
        this.refreshCell(staffId, day, posId);
        if (this.editing) this.renderPopover();   // popup อาจปิดไปแล้วหลังกดยืนยันแลกเวร
        if (App.isStaff()) { Auth._unsavedSwap = true; this.setSwapStatus('● แก้ไขแล้ว — กด 💾 บันทึกการแลกเวร', 'warn'); }
    },

    // เอา x ออกจากช่องที่มีเวรบ่าย (บ่ายต่อดึก) — x มีไว้กันเวรมาต่อเท่านั้น ไม่นับเป็นเวร · ด วันถัดไปยังอยู่
    stripRedundantX(staffId, day) {
        const arr = App.getCell(staffId, day);
        if (arr.length < 2) return;
        const cat = Schedule.dayCategory(App.data.year, App.data.month, day);
        if (!arr.some(id => App.slotFlags(App.getMarker(id), cat).afternoon)) return;
        const cleaned = arr.filter(id => !App.isNoAfternoonMarker(App.getMarker(id)));
        if (cleaned.length !== arr.length) App.setCell(staffId, day, cleaned);
    },

    setSwapStatus(msg, kind) {
        const el = this.el('swapStatus');
        if (!el) return;
        el.textContent = msg;
        el.className = 'publish-status' + (kind ? ' ' + kind : '');
    },

    closePopover() {
        this.editing = null;
        const pop = this.el('cellPopover');
        if (pop) pop.hidden = true;
    },

    // ---- Staff editor (Excel-like, with position) ---------------------
    renderStaffEditor() {
        const tbl = this.el('staffTable');
        if (!tbl) return;
        const posOpt = s => App.data.positions.map(p =>
            `<option value="${p.id}"${s.pos === p.id ? ' selected' : ''}>${this.esc(p.name)}</option>`).join('');
        const wpOpt = s => `<option value=""${!s.workplace ? ' selected' : ''}>—</option>` +
            (App.data.workplaces || []).map(w =>
                `<option value="${w.id}"${s.workplace === w.id ? ' selected' : ''}>${this.esc(w.name)}</option>`).join('');
        const head = `<thead><tr>
            <th class="num-col">#</th><th class="name-col">ชื่อ-สกุล</th><th>สังกัด (ตาราง)</th><th title="สถานที่ทำงาน (OPD/IPD…) — ใช้กติกาวันที่ต้องมาครบ">สถานที่</th><th class="mk-center" title="เวรสูงสุด/เดือน (x+ด=1) · ว่าง=ไม่จำกัด">เวร/เดือน</th><th class="mk-center" title="ดึก (ด) สูงสุด/เดือน · ว่าง=ตามค่าเริ่มต้น (2)">ดึก/เดือน</th><th class="mk-center" title="ชนิดเวรที่คนนี้ขึ้นได้ + ห้ามเวรบางวัน">เวร/เงื่อนไข</th><th class="mk-center" title="ลาศึกษาต่อ / ไม่ลงเวร — แถวจะเป็นสีเทา">ไม่มีเวร</th><th class="act-col"></th>
        </tr></thead>`;
        const rows = App.data.staff.map((s, i) => {
            const mk = Schedule.markersForPos(s.pos);
            const nBlock = (s.blockedMarkers || []).filter(id => mk.some(m => m.id === id)).length;
            const cap = nBlock ? `${mk.length - nBlock}/${mk.length}` : 'ทั้งหมด';
            return `<tr data-id="${s.id}"${s.inactive ? ' class="staff-off-row"' : ''}>
            <td class="num-col">${i + 1}</td>
            <td><input class="staff-inp name-inp" data-field="name" value="${this.esc(s.name)}" placeholder="ชื่อ-สกุล"></td>
            <td><select class="staff-inp" data-field="pos">${posOpt(s)}</select></td>
            <td><select class="staff-inp" data-field="workplace">${wpOpt(s)}</select></td>
            <td class="mk-center"><input type="number" class="max-inp" data-id="${s.id}" min="0" value="${s.maxShifts || ''}" placeholder="∞"></td>
            <td class="mk-center"><input type="number" class="maxn-inp" data-id="${s.id}" min="0" value="${s.maxNights || ''}" placeholder="2"></td>
            <td class="mk-center"><button class="cap-btn${nBlock || (s.dayBans && Object.keys(s.dayBans).length) || (s.mustHave && s.mustHave.length) ? ' has' : ''}" data-id="${s.id}">${cap}</button></td>
            <td class="mk-center"><input type="checkbox" class="staff-chk" data-field="inactive"${s.inactive ? ' checked' : ''} title="ลาศึกษาต่อ / ไม่ลงเวร"></td>
            <td class="act-col"><button class="del-staff" data-id="${s.id}" title="ลบแถว">×</button></td>
        </tr>`;
        }).join('');
        tbl.innerHTML = head + `<tbody>${rows}</tbody>`;

        const c = this.el('staffCount');
        if (c) c.textContent = App.data.staff.length ? `รวม ${App.data.staff.length} คน` : 'ยังไม่มีรายชื่อ';
    },

    // ---- Positions manager -------------------------------------------
    renderPositionsManager() {
        const wrap = this.el('positionsList');
        if (!wrap) return;
        const canDel = App.data.positions.length > 1;
        wrap.innerHTML = App.data.positions.map(p => {
            const nStaff = Schedule.staffForPos(p.id).length;
            const nMk = Schedule.markersForPos(p.id).length;
            const mode = p.matchPair ? 'match' : p.noPair ? 'no' : 'auto';
            return `<div class="pos-row" data-id="${p.id}">
                <input class="pos-inp" value="${this.esc(p.name)}" placeholder="ชื่อตำแหน่ง">
                <span class="pos-meta">${nStaff} คน · ${nMk} เครื่องหมาย</span>
                <label class="pos-pairmode" title="เสาร์-อาทิตย์: จะให้คนขึ้น เช้า+บ่าย อย่างไร">ควบ ช+บ (ส-อา):
                    <select class="pos-pairmode-sel">
                        <option value="auto"${mode === 'auto' ? ' selected' : ''}>อัตโนมัติ</option>
                        <option value="match"${mode === 'match' ? ' selected' : ''}>ควบเส้นเดียวกัน (คนเดียวทั้งวัน)</option>
                        <option value="no"${mode === 'no' ? ' selected' : ''}>ไม่ควบ (คละคน)</option>
                    </select></label>
                <button class="del-pos" data-id="${p.id}" title="ลบตำแหน่ง"${canDel ? '' : ' disabled'}>×</button>
            </div>`;
        }).join('');
    },

    // ---- Workplaces manager (OPD/IPD…) + full-attendance dow (no ด) ----
    renderWorkplaces() {
        const wrap = this.el('workplacesList');
        if (!wrap) return;
        const wps = App.data.workplaces || [];
        if (!wps.length) {
            wrap.innerHTML = '<div class="muted-note" style="padding:8px">ยังไม่มีสถานที่ — กด “+ เพิ่มสถานที่”</div>';
            return;
        }
        wrap.innerHTML = wps.map(w => {
            const nStaff = App.data.staff.filter(s => s.workplace === w.id).length;
            const posChips = App.data.positions.map(p =>
                `<label class="wp-pos-chip"><input type="checkbox" class="wp-pos" data-pos="${p.id}"${(w.noNightPos || []).includes(p.id) ? ' checked' : ''}><span>${this.esc(p.name)}</span></label>`).join('');
            const dowChips = [1, 2, 3, 4, 5, 6, 0].map(d =>
                `<label class="mk-dow-chip"><input type="checkbox" class="wp-dow" data-dow="${d}"${(w.noNightDows || []).includes(d) ? ' checked' : ''}><span>${Schedule.DOW_NAMES[d]}</span></label>`).join('');
            const allPos = !(w.noNightPos && w.noNightPos.length);
            const dows = (w.noNightDows || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
            const sum = dows.length
                ? `ต้องมาครบ: <b>${dows.map(d => Schedule.DOW_NAMES[d]).join(' ')}</b> · ${allPos ? 'ทุกตำแหน่ง'
                    : (w.noNightPos || []).map(id => this.esc((App.getPosition(id) || {}).name || '')).join(', ')}`
                : 'ยังไม่ตั้งวันที่ต้องมาครบ';
            return `<div class="wp-row" data-id="${w.id}">
                <div class="wp-head">
                    <input class="pos-inp wp-name" value="${this.esc(w.name)}" placeholder="ชื่อสถานที่">
                    <span class="pos-meta">${nStaff} คน</span>
                    <span class="wp-sum">${sum}</span>
                    <button class="wp-toggle" type="button" title="วันที่คนสังกัดนี้ต้องมาครบ → การสุ่มจะเลี่ยงลง ด ให้">⚙️ กติกา</button>
                    <button class="del-wp" data-id="${w.id}" title="ลบสถานที่">×</button>
                </div>
                <div class="wp-rules" hidden>
                    <div class="wp-sub"><span class="wp-sub-lbl">ตำแหน่งที่บังคับ${allPos ? ' <em>(ไม่ติ๊ก = ทุกตำแหน่ง)</em>' : ''}:</span>${posChips}</div>
                    <div class="wp-sub"><span class="wp-sub-lbl">วันที่ต้องมาครบ:</span>${dowChips}</div>
                </div>
            </div>`;
        }).join('');
    },

    // ---- Half-month split shifts (shared by 2 positions) ----
    renderSplits() {
        const wrap = this.el('splitsList');
        if (!wrap) return;
        const splits = App.data.splits || [];
        if (!splits.length) {
            wrap.innerHTML = '<div class="muted-note" style="padding:8px">ยังไม่มีเวรแชร์ — กด “+ เพิ่มเวรแชร์”</div>';
            return;
        }
        const ymKey = App.currentKey();
        // เครื่องหมายคนละตัวใช้ข้อความซ้ำกันได้ (เช่น smc ของเภสัชกร กับของ จพ.+จัดยา) → บอกกลุ่มกำกับไว้ด้วย
        const mkOpts = cur => '<option value="">— เลือกเวร —</option>' + App.data.markers.map(m => {
            const inPos = (m.positions || []).map(pid => (App.getPosition(pid) || {}).name).filter(Boolean);
            const where = inPos.length ? ' — ' + inPos.join(' + ') : ' — ยังไม่ได้ใส่กลุ่มงาน';
            return `<option value="${m.id}"${cur === m.id ? ' selected' : ''}>${this.esc((m.text || m.label || m.id) + where)}</option>`;
        }).join('');
        const posOpts = cur => App.data.positions.map(p =>
            `<option value="${p.id}"${cur === p.id ? ' selected' : ''}>${this.esc(p.name)}</option>`).join('');
        const modeOpts = free => `<select class="split-inp" data-field="mode" title="วิธีแบ่งเวรนี้ระหว่าง 2 กลุ่ม">
            <option value="half"${free ? '' : ' selected'}>แบ่งครึ่งเดือน (ตัวสุ่มจัดให้)</option>
            <option value="free"${free ? ' selected' : ''}>แชร์อิสระ (admin จัดเอง)</option></select>`;
        wrap.innerHTML = splits.map(sp => {
            const bnd = sp.boundary || 15;
            const free = App.splitFree(sp);
            const head = `<div class="split-head">
                    <select class="split-inp" data-field="markerId">${mkOpts(sp.markerId)}</select>
                    ${modeOpts(free)}
                    ${free ? '' : `<label class="split-bnd">วันตัด <input type="number" class="split-inp" data-field="boundary" min="1" max="28" value="${bnd}"></label>`}
                    <button class="del-split" data-id="${sp.id}" title="ลบเวรแชร์">×</button>
                </div>`;
            if (free) return `<div class="split-row" data-id="${sp.id}">${head}
                <div class="split-rule">
                    <div class="split-sub"><span class="split-lbl">กลุ่มที่ 1:</span><select class="split-inp" data-field="posFirst">${posOpts(sp.posFirst)}</select></div>
                    <div class="split-sub"><span class="split-lbl">กลุ่มที่ 2:</span><select class="split-inp" data-field="posSecond">${posOpts(sp.posSecond)}</select></div>
                    <div class="split-month"><span>ทั้ง 2 กลุ่มลงเวรนี้ได้ทุกวัน · <b>ตัวสุ่มไม่แตะ</b> — admin จัดเอง · วันไหนไม่มีใครลงเลย จะเตือนว่าเวรไม่ครบทั้ง 2 กลุ่ม</span></div>
                </div>
            </div>`;
            const flipped = App.splitFlipped(ymKey, sp.id);
            const firstPos = App.getPosition(flipped ? sp.posSecond : sp.posFirst);
            const secondPos = App.getPosition(flipped ? sp.posFirst : sp.posSecond);
            return `<div class="split-row" data-id="${sp.id}">
                ${head}
                <div class="split-rule">
                    <div class="split-sub"><span class="split-lbl">ครึ่งแรก 1–${bnd}:</span><select class="split-inp" data-field="posFirst">${posOpts(sp.posFirst)}</select></div>
                    <div class="split-sub"><span class="split-lbl">ครึ่งหลัง ${bnd + 1}–สิ้นเดือน:</span><select class="split-inp" data-field="posSecond">${posOpts(sp.posSecond)}</select></div>
                    <div class="split-month">
                        <span>เดือน ${this.monthTitle()}: <b>${firstPos ? this.esc(firstPos.name) : '?'}</b> = 1–${bnd} · <b>${secondPos ? this.esc(secondPos.name) : '?'}</b> = ${bnd + 1}–สิ้นเดือน</span>
                        <button class="swap-split btn-secondary" data-id="${sp.id}" type="button">⇄ สลับเดือนนี้</button>
                    </div>
                </div>
            </div>`;
        }).join('');
    },

    // ---- Marker settings (with position) ------------------------------
    renderMarkerSettings() {
        const tbl = this.el('markerTable');
        if (!tbl) return;
        const kindLabel = k => (App.MARKER_KINDS.find(x => x[0] === k) || ['', '—'])[1];
        const slotOpts = [['', '—'], ['morning', 'เช้า'], ['afternoon', 'บ่าย'], ['night', 'ดึก'], ['day', 'กลางวัน']];
        const varSlotOpts = [['', 'เหมือนวันธรรมดา'], ['morning', 'เช้า'], ['afternoon', 'บ่าย'], ['night', 'ดึก'], ['day', 'กลางวัน']];
        const mkSel = (opts, cur) => opts.map(([v, l]) =>
            `<option value="${v}"${(cur || '') === v ? ' selected' : ''}>${l}</option>`).join('');

        // เรียงตามประเภทสรุปเวร (เช้า → บ่าย → ดึก → SMC → ไม่นับ) แล้วค่อยตามสี — ให้เวรชนิดเดียวกันอยู่ติดกัน
        const kindRank = m => App.MARKER_KINDS.findIndex(k => k[0] === App.markerKind(m));
        const sorted = App.data.markers.slice().sort((a, b) =>
            (kindRank(a) - kindRank(b)) || (App.colorIndex(a.color) - App.colorIndex(b.color)));

        const rows = sorted.map(m => {
            const posChks = App.data.positions.map(p =>
                `<label class="mk-pos-opt"><input type="checkbox" class="mk-pos-chk" data-pos="${p.id}"${App.markerInPos(m, p.id) ? ' checked' : ''}> ${this.esc(p.name)}</label>`).join('');
            const kindSel = [['', 'อัตโนมัติ (' + kindLabel(App.markerKind({ ...m, kind: '' })) + ')']].concat(App.MARKER_KINDS)
                .map(([v, l]) => `<option value="${v}"${(m.kind || '') === v ? ' selected' : ''}>${l}</option>`).join('');
            const dowChips = [1, 2, 3, 4, 5, 6, 0].map(d =>
                `<label class="mk-dow-chip"><input type="checkbox" class="mk-dow" data-dow="${d}"${(m.reqDows || []).includes(d) ? ' checked' : ''}><span>${Schedule.DOW_NAMES[d]}</span></label>`).join('');
            return `<tr data-id="${m.id}">
                <td class="mk-prev" style="background:${m.color}">
                    <span class="mk-prev-chip">${this.markerInner(m)}</span>
                    ${m.label ? `<span class="mk-prev-label">${this.esc(m.label)}</span>` : ''}
                </td>
                <td class="mk-pos">${posChks}</td>
                <td><select class="mk-inp mk-kind" data-field="kind">${kindSel}</select></td>
                <td class="mk-type">
                    <label class="mk-slot-row"><span>ธรรมดา</span><select class="mk-inp" data-field="slot">${mkSel(slotOpts, m.slot)}</select></label>
                    <label class="mk-slot-row"><span>เสาร์ อาทิตย์</span><select class="mk-inp" data-field="weSlot">${mkSel(varSlotOpts, m.weSlot)}</select></label>
                    <label class="mk-slot-row"><span>หยุดราชการ</span><select class="mk-inp" data-field="phSlot">${mkSel(varSlotOpts, m.phSlot)}</select></label>
                </td>
                <td class="mk-center"><input type="checkbox" class="mk-inp" data-field="work"${m.work ? ' checked' : ''}></td>
                <td class="mk-center"><input type="checkbox" class="mk-inp" data-field="light"${m.light ? ' checked' : ''}></td>
                <td class="mk-center"><input type="number" class="mk-inp mk-cap" data-field="maxPerMonth" min="0" value="${m.maxPerMonth || ''}" placeholder="∞"></td>
                <td class="mk-req">
                    <div class="mk-req-presets">
                        <label><input type="checkbox" class="mk-inp" data-field="reqWeekday"${m.reqWeekday ? ' checked' : ''}> ธรรมดา</label>
                        <label><input type="checkbox" class="mk-inp" data-field="reqWeekend"${m.reqWeekend ? ' checked' : ''}> ส-อา</label>
                        <label><input type="checkbox" class="mk-inp" data-field="reqPubHol"${m.reqPubHol ? ' checked' : ''}> ราชการ</label>
                    </div>
                    <div class="mk-dow-row">${dowChips}</div>
                </td>
                <td class="mk-center"><input type="checkbox" class="mk-random"${m.noRandom ? '' : ' checked'}></td>
                <td class="mk-center"><button class="mk-gear" data-id="${m.id}" type="button" title="แก้ข้อความ / แบบ / ความหมาย / สี">⚙️</button></td>
                <td class="mk-center"><button class="del-marker" data-id="${m.id}" title="ลบ">×</button></td>
            </tr>`;
        }).join('');
        tbl.innerHTML = `<thead><tr>
            <th>เครื่องหมาย</th><th>ใช้กับกลุ่มงาน</th>
            <th title="ประเภทเวรสำหรับสรุปเงิน — บอกระบบว่าเวรนี้คือเวรอะไร (ลงแผ่นไหน · ใช้อัตราไหน) · ตั้งอัตราที่แท็บ 📊 สรุปเวร">ประเภท (สรุปเวร)</th>
            <th title="ช่วงเวลาเวร (วันธรรมดา/วันหยุด) — ใช้กับกติกา X/ด + การจับคู่สุ่ม · กลางวัน = ครองช่วงกลางวัน">ช่วงเวลา</th>
            <th title="นับเป็นวันทำงาน">นับงาน</th>
            <th title="เวรครึ่งวัน/เบา (เช่น smc) — กติกาพักเสาร์-อาทิตย์ไม่นับเป็นเวรเต็มวัน">ครึ่งวัน</th>
            <th title="จำกัดจำนวนครั้ง/เดือน/คน (ว่าง = ไม่จำกัด)">จำกัด/เดือน</th>
            <th title="เวรที่ต้องมีในแต่ละวัน — ธรรมดา/ส-อา/ราชการ · เลือกวัน = จำกัดเฉพาะวันนั้น">บังคับให้มี</th>
            <th title="ติ๊ก = สุ่มให้อัตโนมัติ · ไม่ติ๊ก = ไม่สุ่ม (ยังเตือนถ้าขาด — เติมเอง)">สุ่ม</th>
            <th title="แก้ข้อความ / แบบ / ความหมาย / สี">แก้ไข</th><th></th>
        </tr></thead><tbody>${rows}</tbody>`;
    },

    // ---- Leave days popup --------------------------------------------
    editingLeaveStaff: null,

    openLeaveModal(staffId) {
        const s = App.data.staff.find(x => x.id === staffId);
        if (!s) return;
        this.editingLeaveStaff = staffId;
        this.el('leaveModalTitle').textContent = `วันลา — ${s.name} · ${this.monthTitle()}`;
        this.renderLeaveDays();
        this.el('leaveModal').hidden = false;
    },

    renderLeaveDays() {
        const wrap = this.el('leaveDays'), sid = this.editingLeaveStaff;
        if (!wrap || !sid) return;
        const { year, month } = App.data;
        const days = Schedule.daysInMonth(year, month);
        const leave = new Set(App.getLeave(App.currentKey(), sid));
        let h = '';
        for (let d = 1; d <= days; d++) {
            const hol = Schedule.isWeekend(year, month, d) || !!Holidays.get(year, month, d);
            h += `<button class="leave-day${leave.has(d) ? ' on' : ''}${hol ? ' hol' : ''}" data-day="${d}">${d}</button>`;
        }
        wrap.innerHTML = h;
    },

    closeLeaveModal() {
        const m = this.el('leaveModal');
        if (!m || m.hidden) return;
        this.editingLeaveStaff = null;
        m.hidden = true;
        this.renderLeaveTab();
        this.renderScheduleTab();
    },

    // ---- Leave tab (priority list) -----------------------------------
    renderLeaveTab() {
        const tbl = this.el('leaveTable');
        if (!tbl) return;
        const ymKey = App.currentKey();
        const lbl = this.el('leaveMonthLabel'); if (lbl) lbl.textContent = '· ' + this.monthTitle();
        const order = App.getLeaveOrder(ymKey);

        const sel = this.el('leaveAddSelect');
        if (sel) {
            const avail = App.data.staff.filter(s => !s.inactive && !order.includes(s.id));
            sel.innerHTML = avail.length
                ? avail.map(s => `<option value="${s.id}">${this.esc(s.name)}</option>`).join('')
                : '<option value="">— ทุกคนอยู่ในรายการแล้ว —</option>';
        }

        if (!order.length) {
            tbl.innerHTML = '<tbody><tr><td class="muted-note" style="padding:14px">ยังไม่มีคนลาเดือนนี้ — เลือกชื่อด้านบนแล้วกด “เพิ่มคนลา”</td></tr></tbody>';
            return;
        }
        const head = `<thead><tr><th class="lv-prio">ลำดับ</th><th class="lv-name">ชื่อ</th><th>วันที่ลา</th><th class="lv-act">จัดการ</th></tr></thead>`;
        const rows = order.map((sid, i) => {
            const s = App.data.staff.find(x => x.id === sid); if (!s) return '';
            const days = App.getLeave(ymKey, sid).slice().sort((a, b) => a - b);
            const chips = days.map(d => `<span class="leave-chip">${d}</span>`).join('');
            return `<tr data-id="${sid}">
                <td class="lv-prio"><span class="lv-num">${i + 1}</span>
                    <button class="leave-move" data-dir="-1" title="เลื่อนขึ้น"${i === 0 ? ' disabled' : ''}>▲</button>
                    <button class="leave-move" data-dir="1" title="เลื่อนลง"${i === order.length - 1 ? ' disabled' : ''}>▼</button>
                </td>
                <td class="lv-name">${this.esc(s.name)}</td>
                <td><div class="leave-days-cell">${chips || '<span class="muted-note">ยังไม่ได้เลือกวัน</span>'}
                    ${days.length ? `<span class="lv-count">${days.length} วัน</span>` : ''}</div></td>
                <td class="lv-act">
                    <button class="leave-edit btn-secondary" data-id="${sid}">📅 เลือกวัน</button>
                    <button class="leave-clear" data-id="${sid}" title="เอาออกจากรายการลา">×</button>
                </td>
            </tr>`;
        }).join('');
        tbl.innerHTML = head + `<tbody>${rows}</tbody>`;
    },

    // ---- Randomize popup ---------------------------------------------
    randomPosId: null,   // null = ทุกตำแหน่ง · id = เฉพาะตำแหน่งนั้น
    openRandomModal(posId) {
        this.randomPosId = posId || null;
        const pos = posId ? App.getPosition(posId) : null;
        this.el('randomModalTitle').textContent = 'สุ่มเวร' + (pos ? ' — ' + this.esc(pos.name) : '') + ' · ' + this.monthTitle();
        const r = this.el('randomResult'); r.textContent = ''; r.className = 'random-result';
        this.renderRandomPickOwn();
        this.el('randomModal').hidden = false;
    },

    renderRandomPickOwn() {
        const wrap = this.el('randomPickOwn'); if (!wrap) return;
        const staff = App.data.staff.filter(s => !s.inactive && (!this.randomPosId || s.pos === this.randomPosId));
        wrap.innerHTML = staff.map(s =>
            `<label class="pickown-opt"><input type="checkbox" class="pickown-chk" data-id="${s.id}"${s.pickOwn ? ' checked' : ''}> ${this.esc(s.name)}</label>`
        ).join('');
    },

    closeRandomModal() { const m = this.el('randomModal'); if (m) m.hidden = true; },

    // พิมพ์กลุ่มเดียว — สร้างใบ A4 แยกต่างหาก (ดู js/ui-printsheet.js)
    printPos(posId) { PrintSheet.print(posId); },

    // ---- Capability (allowed markers) popup ----
    editingCapStaff: null,
    openCapModal(staffId) {
        const s = App.data.staff.find(x => x.id === staffId); if (!s) return;
        this.editingCapStaff = staffId;
        this.el('capModalTitle').textContent = 'เงื่อนไขเวร — ' + s.name;
        this.renderCapMarkers();
        this.el('capModal').hidden = false;
    },
    renderCapMarkers() {
        const wrap = this.el('capMarkers'), s = App.data.staff.find(x => x.id === this.editingCapStaff);
        if (!wrap || !s) return;
        const markers = Schedule.markersForPos(s.pos);
        const mustChips = markers.map(m =>
            `<label class="cap-must-chip"><input type="checkbox" class="cap-must-chk" data-marker="${m.id}"${App.mustHaveMarker(s, m.id) ? ' checked' : ''}><span class="mk-chip" style="background:${m.color}">${this.markerInner(m)}</span></label>`).join('');
        const rows = markers.map(m => {
            const allowed = App.canDoMarker(s, m.id);
            const bans = (s.dayBans && s.dayBans[m.id]) || [];
            const dowChips = [1, 2, 3, 4, 5, 6, 0].map(d =>
                `<label class="mk-dow-chip"><input type="checkbox" class="cap-dow" data-marker="${m.id}" data-dow="${d}"${bans.includes(d) ? ' checked' : ''}${allowed ? '' : ' disabled'}><span>${Schedule.DOW_NAMES[d]}</span></label>`).join('');
            return `<div class="cap-row${allowed ? '' : ' cap-off'}">
                <label class="cap-opt"><input type="checkbox" class="cap-chk" data-marker="${m.id}"${allowed ? ' checked' : ''}>
                    <span class="mk-chip" style="background:${m.color}">${this.markerInner(m)}</span>${m.label ? ' ' + this.esc(m.label) : ''}</label>
                <div class="cap-ban"><span class="cap-ban-lbl">ห้ามวัน:</span>${dowChips}</div>
            </div>`;
        }).join('');
        const nmRow = `<label class="cap-nm-row"><input type="checkbox" class="cap-nightmorning"${s.nightMorning ? ' checked' : ''}><span>ลง ด แล้วต่อเวรเช้าได้ (เลิกดึก 08:00 → เช้า)</span><small class="cap-nm-hint">หน้าแลกเปลี่ยนจะไม่ล็อก ด+เช้า · ตัวสุ่มยังไม่จับคู่ให้</small></label>`;
        const anRow = `<label class="cap-nm-row"><input type="checkbox" class="cap-afternoonnight"${s.afternoonNight ? ' checked' : ''}><span>ลงบ่ายต่อดึกได้ (บ่าย → ขึ้นดึก)</span><small class="cap-nm-hint">หน้าแลกเปลี่ยนจะไม่ล็อก x+บ่าย (วันก่อนขึ้นดึก) · ตัวสุ่มยังห้ามเหมือนเดิม</small></label>`;
        wrap.innerHTML = `${nmRow}${anRow}<div class="cap-must-row"><span class="cap-must-lbl">ต้องได้ ≥1 เวร/เดือน:</span>${mustChips}</div>${rows}`;
    },
    closeCapModal() {
        const m = this.el('capModal'); if (!m || m.hidden) return;
        this.editingCapStaff = null; m.hidden = true;
        this.renderStaffEditor();
    },

    // ---- Change admin password ----
    openPassModal() {
        if (!App.isAdmin()) return;
        const hasPass = !!App.data.adminPass;
        this.el('passModalTitle').textContent = hasPass ? '🔑 เปลี่ยนรหัส Admin' : '🔑 ตั้งรหัส Admin';
        this.el('passCurrentWrap').hidden = !hasPass;
        this.el('passCurrent').value = '';
        this.el('passNew').value = '';
        this.el('passConfirm').value = '';
        this.el('passMsg').textContent = '';
        this.el('passModal').hidden = false;
    },
    closePassModal() { this.el('passModal').hidden = true; },
    savePassModal() {
        const msg = this.el('passMsg');
        const hasPass = !!App.data.adminPass;
        if (hasPass && !App.checkAdminPass(this.el('passCurrent').value)) { msg.textContent = 'รหัสเดิมไม่ถูกต้อง'; return; }
        const nw = this.el('passNew').value;
        if (!nw) { msg.textContent = 'กรอกรหัสใหม่'; return; }
        if (nw !== this.el('passConfirm').value) { msg.textContent = 'ยืนยันรหัสไม่ตรงกัน'; return; }
        App.setAdminPass(nw);
        this.closePassModal();
    },

    // ---- Custom holidays ---------------------------------------------
    editingHoliday: null,

    // Admin clicks a date header → open the holiday popup
    openHolidayModal(th) {
        const day = parseInt(th.dataset.day, 10);
        const { year, month } = App.data;
        const key = Holidays.pad(month) + '-' + Holidays.pad(day);
        const custom = (App.data.customHolidays && App.data.customHolidays[year]) || {};
        this.editingHoliday = { year, month, day, key };

        const mName = Schedule.MONTH_NAMES[month - 1];
        this.el('holModalTitle').textContent = `วันหยุด — ${day} ${mName} ${year}`;
        const nameInp = this.el('holModalName');
        const delBtn = this.el('holModalDelete');
        const saveBtn = this.el('holModalSave');
        const note = this.el('holModalNote');

        if (custom[key]) {
            nameInp.value = custom[key]; nameInp.disabled = false;
            delBtn.hidden = false;
            saveBtn.hidden = false; saveBtn.textContent = 'บันทึก';
            note.textContent = 'แก้ชื่อแล้วกดบันทึก · หรือกดลบเพื่อเอาออก';
        } else {
            const builtin = Holidays.get(year, month, day);
            if (builtin) {
                nameInp.value = builtin; nameInp.disabled = true;
                delBtn.hidden = true; saveBtn.hidden = true;
                note.textContent = 'วันหยุดของระบบ — แก้ไข/ลบไม่ได้';
            } else {
                nameInp.value = ''; nameInp.disabled = false;
                delBtn.hidden = true;
                saveBtn.hidden = false; saveBtn.textContent = '+ เพิ่ม';
                note.textContent = '';
            }
        }
        this.el('holidayModal').hidden = false;
        if (!nameInp.disabled) setTimeout(() => { nameInp.focus(); nameInp.select(); }, 0);
    },

    saveHolidayModal() {
        if (!this.editingHoliday) return;
        const { year, month, day } = this.editingHoliday;
        App.addHoliday(year, month, day, this.el('holModalName').value);
        this.closeHolidayModal();
        this.renderScheduleTab();
        this.renderHolidayManager();
    },

    deleteHolidayModal() {
        if (!this.editingHoliday) return;
        const { year, key } = this.editingHoliday;
        App.removeHoliday(year, key);
        this.closeHolidayModal();
        this.renderScheduleTab();
        this.renderHolidayManager();
    },

    closeHolidayModal() {
        this.editingHoliday = null;
        const m = this.el('holidayModal');
        if (m) m.hidden = true;
    },

    renderHolidayManager() {
        const monthSel = this.el('holMonth');
        if (!monthSel) return;
        if (!monthSel.options.length)
            monthSel.innerHTML = Schedule.MONTH_NAMES.map((n, i) => `<option value="${i + 1}">${n}</option>`).join('');
        const yEl = this.el('holYear');
        if (yEl && !yEl.value) yEl.value = App.data.year;

        const list = this.el('holidayList');
        const ch = App.data.customHolidays || {};
        const years = Object.keys(ch).sort();
        if (!years.length) { list.innerHTML = '<span class="muted-note">ยังไม่มีวันหยุดเพิ่มเติม</span>'; return; }
        list.innerHTML = years.map(y =>
            Object.keys(ch[y]).sort().map(k => {
                const [mm, dd] = k.split('-');
                return `<div class="holiday-item"><span>${parseInt(dd, 10)} ${Schedule.MONTH_NAMES[parseInt(mm, 10) - 1]} ${y} — ${this.esc(ch[y][k])}</span><button class="del-holiday" data-year="${y}" data-key="${k}" title="ลบ">×</button></div>`;
            }).join('')
        ).join('');
    },

    // ---- Back office marker settings (own set, admin-defined) ----
    renderBoMarkerSettings() {
        const wrap = this.el('boMarkerList');
        if (!wrap) return;
        const ms = App.data.boMarkers || [];
        if (!ms.length) {
            wrap.innerHTML = '<span class="muted-note">ยังไม่มีเครื่องหมาย back office — กด “+ เพิ่มเครื่องหมาย” แล้วกำหนดข้อความ/สี/ความหมายเอง</span>';
            return;
        }
        const kindLbl = k => (App.BO_KINDS.find(x => x[0] === k) || ['', '—'])[1];
        wrap.innerHTML = ms.map(m => {
            const colorSel = App.PRESET_COLORS.map(c => `<option value="${c.hex}"${m.color === c.hex ? ' selected' : ''}>${c.name}</option>`).join('');
            const kindSel = [['', 'อัตโนมัติ (' + kindLbl(App.boMarkerKind({ ...m, kind: '' })) + ')']].concat(App.BO_KINDS)
                .map(([v, l]) => `<option value="${v}"${(m.kind || '') === v ? ' selected' : ''}>${l}</option>`).join('');
            const posChks = App.data.positions.map(p =>
                `<label class="mk-pos-opt"><input type="checkbox" class="bomk-pos-chk" data-pos="${p.id}"${App.boMarkerInPos(m, p.id) ? ' checked' : ''}> ${this.esc(p.name)}</label>`).join('');
            return `<div class="bomk-row" data-id="${m.id}">
                <span class="mk-chip" style="background:${m.color}">${this.esc(m.text) || '·'}</span>
                <input class="bomk-inp" data-field="text" value="${this.esc(m.text)}" placeholder="โค้ด เช่น BO, ผลิต">
                <input class="bomk-inp bomk-label" data-field="label" value="${this.esc(m.label || '')}" placeholder="ความหมาย (ไม่บังคับ)">
                <select class="bomk-inp bomk-kind" data-field="kind" title="ประเภทเวรสำหรับสรุปเงิน (แผ่น 4/5)">${kindSel}</select>
                <input class="bomk-inp bomk-hours" data-field="hours" type="number" min="0" step="0.5" value="${(m.hours === 0 || m.hours) ? m.hours : ''}" placeholder="${App.boMarkerHours(m) || 'ชม.'}" title="ชั่วโมงที่เบิกได้ต่อ 1 ครั้ง (ว่าง = อ่านเลขท้ายโค้ด)">
                <select class="bomk-inp mk-color" data-field="color" style="background:${m.color}">${colorSel}</select>
                <span class="bomk-pos" title="ใช้กับกลุ่มงานไหน">${posChks}</span>
                <button class="bomk-del btn-danger" data-id="${m.id}" title="ลบ">×</button>
            </div>`;
        }).join('');
    },

    esc(s) {
        return String(s).replace(/[&<>"]/g, ch =>
            ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    }
};
