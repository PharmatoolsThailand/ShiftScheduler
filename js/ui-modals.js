// UI: popup และแท็บย่อย (วันลา · สุ่ม · เงื่อนไขเวร · รหัส · วันหยุด)
Object.assign(UI, {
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
                    <button class="leave-edit btn-secondary" data-id="${sid}">เลือกวัน</button>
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
        this.el('randomModalTitle').textContent = 'สุ่มเวร' + (pos ? ' — ' + pos.name + ' · ร่าง ' + App.activeDraftNum(pos.id) : '') + ' · ' + this.monthTitle();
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
        this.el('passModalTitle').textContent = hasPass ? 'เปลี่ยนรหัส Admin' : 'ตั้งรหัส Admin';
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
});
