// UI: แก้ช่องเวร (popover · คู่ ด/x · pin)
Object.assign(UI, {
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
        Undo.mark('แก้เวร');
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
        this.refreshRotWarn(table, posId);   // คิดใหม่ก่อนวาดช่อง — cellInner ใช้ผลชุดเดียวกัน
        table.querySelectorAll(`td.cell[data-day="${day}"]`).forEach(td => {
            td.innerHTML = this.cellInner(td.dataset.staff, day);
            td.classList.toggle('pinned', App.isAdmin() && App.isLockedCell(App.currentKey(), td.dataset.staff, day));
        });
        const cov = table.querySelector(`.cov[data-day="${day}"]`);
        if (cov) cov.textContent = Schedule.dayShiftsPos(posId, day) || '';
        this.setReqCell(table, posId, day);
        this.fitCells(table);
    },

    // ⚠ หน้าชื่อ = เตือนระดับคน (ไม่ผูกวัน) → อัปเดตทุกแถวของกลุ่มนี้ ไม่ใช่เฉพาะคอลัมน์ที่เพิ่งแก้
    refreshRotWarn(table, posId) {
        this.rotClear();   // แก้ช่องแล้วคนที่เข้าเกณฑ์อาจเปลี่ยน (ดึกเหลือ 1 / ไม่มี cU แล้ว) — ต้องคิดใหม่เสมอ
        const rot = this.rotInfo(posId);
        table.querySelectorAll('tr[data-staff]').forEach(tr => {
            const on = !!(rot && rot.set.has(tr.dataset.staff));
            const cell = tr.querySelector('.staff-col');
            const cur = cell && cell.querySelector('.staff-warn');
            if (!cell || on === !!cur) return;
            if (on) cell.querySelector('.staff-name').insertAdjacentHTML('afterend',
                `<span class="staff-warn" title="${this.esc(this.ROT_TIP)}">${this.ic('alert')}</span>`);
            else cur.remove();
        });
    },

    // update one staff's total, then repaint the whole day column
    // pins are set explicitly via the popover button — clearing a cell drops its pin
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
        Undo.mark('แก้เวร');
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
        Undo.mark('ล้างช่องเวร');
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
        if (App.isStaff()) { Auth._unsavedSwap = true; this.setSwapStatus('● แก้ไขแล้ว — กด บันทึกการแลกเวร', 'warn'); }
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
});
