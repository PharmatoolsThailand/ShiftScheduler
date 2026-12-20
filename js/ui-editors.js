// UI: หน้าแก้ข้อมูลหลัก (บุคลากร · ตำแหน่ง · สถานที่ · เวรแชร์ · เครื่องหมาย)
Object.assign(UI, {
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
            <th class="num-col">#</th><th class="name-col">ชื่อ-สกุล</th><th>กลุ่มงาน</th><th title="สถานที่ทำงาน (OPD/IPD…) — ใช้กติกาวันที่ต้องมาครบ">สถานที่</th><th class="mk-center" title="เวรสูงสุด/เดือน (x+ด=1) · ว่าง=ไม่จำกัด">เวร/เดือน</th><th class="mk-center" title="ดึก (ด) สูงสุด/เดือน · ว่าง = ตามแท็บกติกาการสุ่มของกลุ่มงาน">ดึก/เดือน</th><th class="mk-center" title="ชนิดเวรที่คนนี้ขึ้นได้ + ห้ามเวรบางวัน">เวร/เงื่อนไข</th><th class="mk-center" title="ลาศึกษาต่อ / ไม่ลงเวร — แถวจะเป็นสีเทา">ไม่มีเวร</th><th class="act-col"></th>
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
            <td class="mk-center"><input type="number" class="maxn-inp" data-id="${s.id}" min="0" value="${s.maxNights || ''}" placeholder="${App.randomRules(s.pos).maxNights}"></td>
            <td class="mk-center"><button class="cap-btn${nBlock || (s.dayBans && Object.keys(s.dayBans).length) || (s.mustHave && s.mustHave.length) ? ' has' : ''}" data-id="${s.id}">${cap}</button></td>
            <td class="mk-center"><input type="checkbox" class="staff-chk" data-field="inactive"${s.inactive ? ' checked' : ''} title="ลาศึกษาต่อ / ไม่ลงเวร"></td>
            <td class="act-col"><button class="del-staff" data-id="${s.id}" title="ลบแถว">×</button></td>
        </tr>`;
        }).join('');
        tbl.innerHTML = head + `<tbody>${rows}</tbody>`;

        const c = this.el('staffCount');
        if (c) c.textContent = App.data.staff.length ? `รวม ${App.data.staff.length} คน` : 'ยังไม่มีรายชื่อ';
        this.renderStaffFilter();
    },

    // ---- ค้นหา/กรองบุคลากร: ซ่อนแถวด้วย class ไม่วาดใหม่ เลขลำดับและช่องที่กำลังพิมพ์จึงไม่กระโดด ----
    staffFilter: { q: '', pos: '' },
    renderStaffFilter() {
        const sel = this.el('staffGroupFilter');
        if (sel) {
            const html = '<option value="">ทุกกลุ่มงาน</option>' + App.data.positions.map(p => `<option value="${p.id}">${this.esc(p.name)}</option>`).join('');
            if (sel.dataset.html !== html) { sel.innerHTML = html; sel.dataset.html = html; }
            sel.value = this.staffFilter.pos;
        }
        this.applyStaffFilter();
    },
    applyStaffFilter() {
        const { q, pos } = this.staffFilter;
        const needle = q.trim().toLowerCase();
        const rows = document.querySelectorAll('#staffTable tbody tr[data-id]');
        let shown = 0;
        rows.forEach(tr => {
            const s = App.data.staff.find(x => x.id === tr.dataset.id);
            // แถวเปล่าที่เพิ่งกด "เพิ่มแถว" ต้องเห็นเสมอ ไม่งั้นกรอกชื่อไม่ได้
            const ok = !s || !s.name || ((!needle || s.name.toLowerCase().includes(needle)) && (!pos || s.pos === pos));
            tr.hidden = !ok;
            if (ok) shown++;
        });
        const c = this.el('staffFilterCount');
        if (c) c.textContent = (needle || pos) ? `แสดง ${shown}/${rows.length} คน` : '';
    },

    // ---- Positions manager -------------------------------------------
    renderPositionsManager() {
        const wrap = this.el('positionsList');
        if (!wrap) return;
        const canDel = App.data.positions.length > 1;
        wrap.innerHTML = App.data.positions.map(p => {
            const nStaff = Schedule.staffForPos(p.id).length;
            const nMk = Schedule.markersForPos(p.id).length;
            return `<div class="pos-row" data-id="${p.id}">
                <input class="pos-inp" value="${this.esc(p.name)}" placeholder="ชื่อกลุ่มงาน">
                <span class="pos-meta">${nStaff} คน · ${nMk} เครื่องหมาย</span>
                <button class="del-pos" data-id="${p.id}" title="ลบกลุ่มงาน"${canDel ? '' : ' disabled'}>×</button>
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
                ? `ต้องมาครบ: <b>${dows.map(d => Schedule.DOW_NAMES[d]).join(' ')}</b> · ${allPos ? 'ทุกกลุ่มงาน'
                    : (w.noNightPos || []).map(id => this.esc((App.getPosition(id) || {}).name || '')).join(', ')}`
                : 'ยังไม่ตั้งวันที่ต้องมาครบ';
            return `<div class="wp-row" data-id="${w.id}">
                <div class="wp-head">
                    <input class="pos-inp wp-name" value="${this.esc(w.name)}" placeholder="ชื่อสถานที่">
                    <span class="pos-meta">${nStaff} คน</span>
                    <span class="wp-sum">${sum}</span>
                    <button class="wp-toggle" type="button" title="วันที่คนสังกัดนี้ต้องมาครบ → การสุ่มจะเลี่ยงลง ด ให้">กติกา</button>
                    <button class="del-wp" data-id="${w.id}" title="ลบสถานที่">×</button>
                </div>
                <div class="wp-rules" hidden>
                    <div class="wp-sub"><span class="wp-sub-lbl">กลุ่มงานที่บังคับ${allPos ? ' <em>(ไม่ติ๊ก = ทุกกลุ่มงาน)</em>' : ''}:</span>${posChips}</div>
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
                        <button class="swap-split btn-secondary" data-id="${sp.id}" type="button" title="สลับครึ่งแรก/ครึ่งหลังเฉพาะเดือนนี้ (จำค่าแต่ละเดือน)">⇄ สลับเดือนนี้</button>
                    </div>
                    ${(App.getMarker(sp.markerId) || {}).noRandom ? '<div class="split-warn">เครื่องหมายนี้ปิด “สุ่ม” อยู่ ตัวสุ่มจึงไม่ลงให้ — เปิดได้ที่แท็บเครื่องหมายเวร</div>' : ''}
                </div>
            </div>`;
        }).join('');
    },

    // ---- Marker settings (with position) ------------------------------
    mkOpen: {},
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
            // ส่วนใหญ่ใช้ค่าเดียวทุกวัน: เก็บตัวเลือกแยกวันไว้จนกว่าจะขอ แถวเตี้ยลงครึ่งหนึ่ง · ตั้งค่าไว้แล้วกางเองเสมอ
            const hasMore = !!(m.weSlot || m.phSlot || (m.reqDows && m.reqDows.length));
            const open = hasMore || this.mkOpen[m.id];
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
                    <label class="mk-slot-row"><span>${open ? 'ธรรมดา' : 'ทุกวัน'}</span><select class="mk-inp" data-field="slot">${mkSel(slotOpts, m.slot)}</select></label>
                    ${open ? `<label class="mk-slot-row"><span>เสาร์ อาทิตย์</span><select class="mk-inp" data-field="weSlot">${mkSel(varSlotOpts, m.weSlot)}</select></label>
                    <label class="mk-slot-row"><span>หยุดราชการ</span><select class="mk-inp" data-field="phSlot">${mkSel(varSlotOpts, m.phSlot)}</select></label>` : ''}
                    ${hasMore ? '' : `<button class="mk-more" data-id="${m.id}" type="button">${open ? 'ซ่อนตัวเลือก' : 'ตั้งแยกวันหยุด / เจาะจงวัน'}</button>`}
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
                    ${open ? `<div class="mk-dow-row">${dowChips}</div>` : ''}
                </td>
                <td class="mk-center"><input type="checkbox" class="mk-random"${App.splitFree(App.splitForMarker(m.id)) ? ' disabled title="แชร์อิสระ: ตัวสุ่มข้ามเวรนี้เสมอ เปลี่ยนได้ที่แท็บเวรแชร์"' : (m.noRandom ? '' : ' checked')}></td>
                <td class="mk-center"><button class="mk-gear" data-id="${m.id}" type="button" title="แก้ข้อความ / แบบ / ความหมาย / สี" aria-label="แก้ไขเครื่องหมาย">${this.ic('gear')}</button></td>
                <td class="mk-center"><button class="del-marker" data-id="${m.id}" title="ลบ">×</button></td>
            </tr>`;
        }).join('');
        tbl.innerHTML = `<thead><tr>
            <th rowspan="2">เครื่องหมาย</th><th rowspan="2" class="mk-gs">ใช้กับกลุ่มงาน</th>
            <th colspan="4" class="mk-grp mk-gs">ลักษณะเวร</th><th colspan="3" class="mk-grp mk-gs">การจัดเวร</th>
            <th rowspan="2" class="mk-gs" title="แก้ข้อความ / แบบ / ความหมาย / สี">แก้ไข</th><th rowspan="2"></th>
        </tr><tr>
            <th class="mk-gs" title="ประเภทเวรสำหรับสรุปเงิน — บอกระบบว่าเวรนี้คือเวรอะไร (ลงแผ่นไหน · ใช้อัตราไหน) · ตั้งอัตราที่หน้าสรุปเวร (report.html)">ประเภท (สรุปเวร)</th>
            <th title="ช่วงเวลาเวร (วันธรรมดา/วันหยุด) — ใช้กับกติกา X/ด + การจับคู่สุ่ม · กลางวัน = ครองช่วงกลางวัน">ช่วงเวลา</th>
            <th title="นับเป็นวันทำงาน">นับงาน</th>
            <th title="เวรครึ่งวัน/เบา (เช่น smc) — กติกาพักเสาร์-อาทิตย์ไม่นับเป็นเวรเต็มวัน">ครึ่งวัน</th>
            <th class="mk-gs" title="จำกัดจำนวนครั้ง/เดือน/คน (ว่าง = ไม่จำกัด)">จำกัด/เดือน</th>
            <th title="เวรที่ต้องมีในแต่ละวัน — ธรรมดา/ส-อา/ราชการ · เลือกวัน = จำกัดเฉพาะวันนั้น">บังคับให้มี</th>
            <th title="ติ๊ก = สุ่มให้อัตโนมัติ · ไม่ติ๊ก = ไม่สุ่ม (ยังเตือนถ้าขาด — เติมเอง)">สุ่ม</th>
        </tr></thead><tbody>${rows}</tbody>`;
    },
});
