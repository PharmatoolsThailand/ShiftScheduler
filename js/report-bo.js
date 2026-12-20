// หน้าตั้งค่าเครื่องหมาย Back Office ของ report.html — ประเภท/ชั่วโมงกำหนดยอดเงินแผ่น 4-5 จึงอยู่กับคนสรุปเวร
// บันทึกผ่าน fields.boMarkers (SyncMark.REPORT_FIELDS) · index.html ไม่โหลดไฟล์นี้
Object.assign(ReportUI, {
    boAutoLabel(m) {
        const kind = App.boMarkerKind({ ...m, kind: '' });
        return 'อัตโนมัติ (' + (App.BO_KINDS.find(x => x[0] === kind) || ['', '—'])[1] + ')';
    },

    boPageHtml(tabs) {
        return `<div class="content-box no-paper">
            <div class="table-title">
                <h2>ตั้งค่า Back Office <span class="pos-sub">เครื่องหมาย · ประเภท · ชั่วโมง</span></h2>
                <span class="table-hint">เครื่องหมายชุดแยกสำหรับตาราง “ลงเวร Back Office” ที่บุคลากรลงเอง ไม่เกี่ยวการสุ่ม/เผยแพร่ · เลือก <b>ประเภท</b> (เวรสนับสนุน/on call) + <b>ชั่วโมง</b> ต่อครั้ง เพื่อให้คิดเงินถูก · แก้แล้วกด <b>บันทึกการตั้งค่าสรุปเวร</b> เพื่อส่งขึ้นชีต</span>
            </div>
            <div class="pricegrp-tabs">${tabs}</div>
            <div id="boMarkerList" class="bomk-list">${this.boRowsHtml()}</div>
            <div class="staff-actions">
                <button id="addBoMarkerBtn" class="btn-primary" type="button">+ เพิ่มเครื่องหมาย</button>
            </div>
        </div>`;
    },

    boRowsHtml() {
        const ms = App.data.boMarkers || [];
        if (!ms.length) {
            return `<span class="muted-note">ยังไม่มีเครื่องหมาย Back Office — กด “+ เพิ่มเครื่องหมาย” หรือ</span>
                <button id="reportSeedBoBtn" class="btn-secondary" type="button">⚡ สร้างชุดเริ่มต้น 16 ตัว</button>`;
        }
        return ms.map(m => {
            const colorSel = App.PRESET_COLORS.map(c => `<option value="${c.hex}"${m.color === c.hex ? ' selected' : ''}>${c.name}</option>`).join('');
            const kindSel = [['', this.boAutoLabel(m)]].concat(App.BO_KINDS)
                .map(([v, l]) => `<option value="${v}"${(m.kind || '') === v ? ' selected' : ''}>${l}</option>`).join('');
            const posChks = App.data.positions.map(p =>
                `<label class="mk-pos-opt"><input type="checkbox" class="bomk-pos-chk" data-pos="${p.id}"${App.boMarkerInPos(m, p.id) ? ' checked' : ''}> ${UI.esc(p.name)}</label>`).join('');
            return `<div class="bomk-row" data-id="${m.id}">
                <span class="mk-chip" style="background:${m.color}">${UI.esc(m.text) || '·'}</span>
                <input class="bomk-inp" data-field="text" value="${UI.esc(m.text)}" placeholder="โค้ด เช่น BO, ผลิต">
                <input class="bomk-inp bomk-label" data-field="label" value="${UI.esc(m.label || '')}" placeholder="ความหมาย (ไม่บังคับ)">
                <select class="bomk-inp bomk-kind" data-field="kind" title="ประเภทเวรสำหรับสรุปเงิน (แผ่น 4/5)">${kindSel}</select>
                <input class="bomk-inp bomk-hours" data-field="hours" type="number" min="0" step="0.5" value="${(m.hours === 0 || m.hours) ? m.hours : ''}" placeholder="${App.boMarkerHours(m) || 'ชม.'}" title="ชั่วโมงที่เบิกได้ต่อ 1 ครั้ง (ว่าง = อ่านเลขท้ายโค้ด)">
                <select class="bomk-inp mk-color" data-field="color" style="background:${m.color}">${colorSel}</select>
                <span class="bomk-pos" title="ใช้กับกลุ่มงานไหน">${posChks}</span>
                <button class="bomk-del btn-danger" data-id="${m.id}" type="button" title="ลบ">×</button>
            </div>`;
        }).join('');
    },

    // แก้ในแถวเดิม ไม่วาดใหม่ — ไม่งั้นเคอร์เซอร์หลุดทุกครั้งที่พิมพ์หรือกด Tab ไปช่องถัดไป
    onBoEdit(e) {
        const row = e.target.closest('.bomk-row');
        if (!row) return;
        const id = row.dataset.id;
        const posChk = e.target.closest('.bomk-pos-chk');
        if (posChk) { App.toggleBoMarkerPosition(id, posChk.dataset.pos, posChk.checked); return; }
        const inp = e.target.closest('.bomk-inp');
        if (!inp) return;
        const field = inp.dataset.field;
        const val = field === 'hours' ? (inp.value === '' ? undefined : Math.max(0, Number(inp.value))) : inp.value;
        App.updateBoMarker(id, { [field]: val });
        const m = App.getBoMarker(id);
        if (!m) return;
        const chip = row.querySelector('.mk-chip');
        chip.style.background = m.color;
        chip.textContent = m.text || '·';
        if (field === 'color') inp.style.background = inp.value;
        if (field === 'text') {   // ประเภทอัตโนมัติ/ชั่วโมงอ่านจากโค้ด
            row.querySelector('.bomk-kind option[value=""]').textContent = this.boAutoLabel(m);
            row.querySelector('.bomk-hours').placeholder = App.boMarkerHours(m) || 'ชม.';
        }
    },

    async removeBoMarker(id) {
        const m = App.getBoMarker(id);
        if (!m) return;
        const uses = App.boMarkerUses(id);
        const sure = await Dialog.confirm({
            title: `ลบเครื่องหมาย Back Office ${UI.esc(m.text || m.label || '')}`,
            html: uses
                ? `<p class="pa-what">บุคลากรลงเครื่องหมายนี้ไว้แล้ว ${uses} ช่อง — ช่องเหล่านี้จะหายจากตาราง Back Office และยอดเงินทุกเดือน</p>`
                : '<p class="pa-what">ยังไม่มีใครลงเครื่องหมายนี้</p>',
            ok: 'ยืนยันการลบ',
            danger: true
        });
        if (!sure) return;
        App.removeBoMarker(id);
        this.render();
    },

    bindBo(wrap) {
        wrap.addEventListener('input', e => this.onBoEdit(e));
        wrap.addEventListener('change', e => this.onBoEdit(e));
        wrap.addEventListener('click', e => {
            const del = e.target.closest('.bomk-del');
            if (del) { this.removeBoMarker(del.dataset.id); return; }
            if (!e.target.closest('#addBoMarkerBtn')) return;
            const id = App.addBoMarker();
            this.render();
            const inp = wrap.querySelector(`.bomk-row[data-id="${id}"] .bomk-inp[data-field="text"]`);
            if (inp) inp.focus();
        });
    }
});
