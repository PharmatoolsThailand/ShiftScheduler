// UI: ตาราง Back Office + popover
Object.assign(UI, {
    // ---- Back office block: blank grid, own marker set, per-person self-entry ----
    boBlock(pos) {
        const staff = Schedule.staffForPos(pos.id);
        const body = staff.length
            ? this.buildBoTable(pos.id, staff)
            : `<p class="pos-empty">ยังไม่มีรายชื่อในกลุ่มงานนี้ — เพิ่มที่แท็บ “บุคลากร”</p>`;
        return `<div class="content-box pos-block bo-block" data-pos="${pos.id}">
            <div class="pos-inner">
                <div class="pos-head">
                    <h2>${this.esc(pos.name)} <span class="pos-sub">Back Office · ${this.monthTitle()}</span></h2>
                    <div class="pos-actions no-print">
                        <button class="pos-print btn-secondary" data-pos="${pos.id}" type="button">${this.ic('print')} พิมพ์</button>
                        ${App.isAdmin() ? `<button class="bo-save btn-primary" data-pos="${pos.id}" type="button" title="บันทึก+ซิงก์ขึ้น Google Sheet">${this.ic('save')} บันทึก</button>` : ''}
                    </div>
                </div>
                <span class="table-hint no-print">คลิกช่อง = ลงเวร back office (${App.isStaff() ? 'แถวของตัวเอง' : 'ทุกคน'}) · ใส่ได้ 2/วัน${App.isStaff() ? ' · ลงแล้วกดบันทึก เพื่อส่งขึ้นชีต' : ''}</span>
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
        if (!ms.length) return `<span class="muted-note">ยังไม่มีเครื่องหมาย back office — ตั้งที่หน้าสรุปเวร (report.html)</span>`;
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
            : '<span class="muted-note">ยังไม่มีเครื่องหมาย back office — ตั้งที่หน้าสรุปเวร (report.html)</span>';
        this.el('cellPopover').innerHTML = `
            <div class="cp-head"><span class="cp-title">${this.esc(staff ? staff.name : '')} · วันที่ ${day} · Back Office${full ? ' <span class="cp-full">(ครบ 2)</span>' : ''}</span><button class="cp-x" type="button" title="ปิด">×</button></div>
            <div class="cp-current">${current}</div>
            <div class="cp-pick-wrap">${picks}</div>
            <div class="cp-foot"><button class="cp-clear" type="button">ลบทั้งหมด</button><button class="cp-close" type="button">เสร็จ</button></div>`;
    },

    addBoToCell(markerId) {
        if (!this.editing) return;
        Undo.mark('แก้เวร Back Office');
        const { staffId, day } = this.editing;
        const arr = App.getBoCell(App.currentKey(), staffId, day);
        if (arr.length >= 2 || arr.includes(markerId)) return;
        arr.push(markerId);
        App.setBoCell(App.currentKey(), staffId, day, arr);
        this.afterBoChange();
    },
    removeBoFromCell(idx) {
        if (!this.editing) return;
        Undo.mark('แก้เวร Back Office');
        const { staffId, day } = this.editing;
        const arr = App.getBoCell(App.currentKey(), staffId, day);
        arr.splice(idx, 1);
        App.setBoCell(App.currentKey(), staffId, day, arr);
        this.afterBoChange();
    },
    clearBoCell() {
        if (!this.editing) return;
        Undo.mark('แก้เวร Back Office');
        const { staffId, day } = this.editing;
        App.setBoCell(App.currentKey(), staffId, day, []);
        this.afterBoChange();
    },
    afterBoChange() {
        const { staffId, day, posId } = this.editing;
        if (App.isStaff()) { Auth._unsavedSwap = true; this.setSwapStatus('● ลงเวร Back Office แล้ว — กดบันทึกเพื่อส่งขึ้นชีต', 'warn'); }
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
});
