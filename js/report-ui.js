// แท็บ สรุปเวร — แถบตั้งค่า (ยุบได้) + พรีวิวกระดาษ A4 แนวนอนแบบเรียลไทม์ + export Excel 5 แผ่น
const ReportUI = {
    groupKey: null,
    SET_KEY: 'ss_repSetOpen',
    view: 'report',            // 'report' = กระดาษสรุปเวร · 'staff' = ตั้งค่าบุคลากร · 'bo' = ตั้งค่า Back Office
    setOpen() { try { return localStorage.getItem(this.SET_KEY) === '1'; } catch (e) { return false; } },
    toggleSet() {
        const open = !this.setOpen();
        try { localStorage.setItem(this.SET_KEY, open ? '1' : '0'); } catch (e) { /* ไม่มี storage = ไม่จำ */ }
        this.render();
    },
    showPage(view) {
        this.view = this.view === view ? 'report' : view;
        this.render();
    },
    // จัดแถวเป็นกลุ่มตามประเภทเวร · rate = คีย์ราคาที่ตั้งทั้งกลุ่มได้ (เช้ากับบ่ายราคาเดียวกันเสมอ จึงรวมกลุ่ม)
    GROUPS: [
        { rate: 'normal', title: 'เวรปกติ (เช้า / บ่าย)', kinds: ['morning', 'afternoon'] },
        { rate: '', title: 'เวรดึก', kinds: ['night'], note: 'วันธรรมดาลงแผ่น 3 ไม่มีเงิน · วันหยุดใช้ราคาแผ่น 1' },
        { rate: 'smc', title: 'SMC', kinds: ['smc'] },
        { rate: '', title: 'ไม่นับในสรุปเวร', kinds: ['none'] }
    ],
    BO_GROUPS: [
        { rate: 'support', title: 'เวรสนับสนุน', kinds: ['support'], unit: '/ชม.' },
        { rate: 'oncall', title: 'on call', kinds: ['oncall'], unit: '/ชม.' },
        { rate: '', title: 'ไม่นับในสรุปเวร', kinds: ['none'] }
    ],

    // กลุ่มในสรุปเวร = ตำแหน่ง × ประเภท (ปกติ/รายวัน) — คีย์กลุ่มคือคีย์ของค่าตั้งราคา/สัญลักษณ์ด้วย
    curGroup() {
        const list = App.reportGroups();
        if (!list.length) return null;
        if (!this.groupKey || !list.find(g => g.key === this.groupKey)) this.groupKey = list[0].key;
        return this.groupKey;
    },

    num(v, dec) { return v ? v.toLocaleString('en-US', { maximumFractionDigits: dec || 0 }) : ''; },

    ZOOMS: [['fit', 'พอดีจอ'], ['50', '50%'], ['75', '75%'], ['100', '100%'], ['140', '140%']],

    // ยอดรวมสั้น ๆ บนแถบเครื่องมือ — เห็นทันทีว่าเดือนนี้ได้เท่าไร
    sumLine(m) {
        const money = m.normal.amount + m.smc.amount + m.support.amount + m.oncall.amount;
        const p = [];
        if (m.normal.count) p.push('เวรปกติ ' + m.normal.count + ' เวร');
        if (m.smc.count) p.push('SMC ' + m.smc.count + ' เวร');
        if (m.night.count) p.push('ดึกวันธรรมดา ' + m.night.count + ' วัน');
        if (m.support.wdHours || m.support.holHours) p.push('สนับสนุน ' + this.num(m.support.wdHours + m.support.holHours, 2) + ' ชม.');
        if (m.oncall.hours) p.push('on call ' + this.num(m.oncall.hours, 2) + ' ชม.');
        p.push('<b>รวม ' + this.num(money, 2) + ' บาท</b>');
        return p.join(' · ');
    },

    render() {
        const wrap = UI.el('reportContainer');
        if (!wrap) return;
        const key = this.curGroup();
        if (!key) { wrap.innerHTML = '<div class="content-box empty-hint">ยังไม่มีกลุ่มงาน</div>'; return; }
        const staffPage = this.view === 'staff', boPage = this.view === 'bo';
        const dailyTotal = (App.data.staff || []).filter(st => App.staffReportType(st.id) === 'daily').length;
        const groups = App.reportGroups();
        const tabs = groups.map(g =>
            `<button class="pricegrp-tab${this.view === 'report' && g.key === key ? ' active' : ''}" data-g="${g.key}" type="button">${UI.esc(g.name)}</button>`).join('')
            + `<button id="repTypeToggle" class="pricegrp-tab rstype-tab${staffPage ? ' active' : ''}" type="button"
                title="ตั้งว่าใครเป็นเจ้าหน้าที่แบบปกติ / รายวัน">ตั้งค่าบุคลากร${dailyTotal ? `<span class="rstype-badge">รายวัน ${dailyTotal}</span>` : ''}</button>`
            + `<button id="repBoToggle" class="pricegrp-tab rstype-tab${boPage ? ' active' : ''}" type="button"
                title="เครื่องหมาย ประเภท และชั่วโมงของเวร Back Office">ตั้งค่า Back Office</button>`;

        if (boPage) { wrap.innerHTML = this.boPageHtml(tabs); return; }

        if (staffPage) {
            wrap.innerHTML = `<div class="content-box no-paper">
                <div class="table-title">
                    <h2>ตั้งค่าบุคลากร <span class="pos-sub">ประเภทในสรุปเวร · ปกติ / รายวัน</span></h2>
                    <span class="table-hint">ตั้งได้จากหน้านี้เลย ไม่กระทบตารางเวรหรือข้อมูลบุคลากร · ใครเป็น <b>รายวัน</b> จะถูกแยกไปอีกกลุ่มหนึ่ง
                        มีกระดาษ 5 แผ่นของตัวเอง ตั้งราคาแยกได้ (ครั้งแรกที่แยก ระบบคัดลอกราคาเดิมมาให้ก่อน) · กลุ่มงานไหนไม่มีคนรายวันเลย ก็ไม่แตกกลุ่มเพิ่ม</span>
                </div>
                <div class="pricegrp-tabs">${tabs}</div>
                ${this.staffTypeHtml('')}
            </div>`;
            return;
        }

        const model = this._model = ReportData.build(key);
        const open = this.setOpen();
        const zoom = ReportPaper.zoom();
        const zoomOpts = this.ZOOMS.map(([v, l]) => `<option value="${v}"${v === zoom ? ' selected' : ''}>${l}</option>`).join('');

        wrap.innerHTML = `<div class="content-box no-paper">
            <div class="table-title">
                <h2>สรุปเวร <span class="pos-sub">${UI.esc(model.posName)} · ${model.monthName} ${model.year}</span></h2>
                <span class="table-hint">${model.published
                ? 'ยึดตารางที่เผยแพร่ + การแลกเวรของเจ้าหน้าที่เท่านั้น · กระดาษด้านล่างคือหน้าตาจริงตอนพิมพ์ A4 แนวนอน (แก้หัวกระดาษ/เพิ่มกล่องข้อความได้เลย)'
                : '⚠ เดือนนี้ยังไม่ได้เผยแพร่ตารางของกลุ่มนี้ — สรุปเวรจะขึ้นหลังกด เผยแพร่ ในแท็บตารางเวร'}</span>
            </div>
            <div class="pricegrp-tabs">${tabs}</div>
            <div class="rep-toolbar">
                <label class="report-rate"><span>หน่วยงาน</span>
                    <input id="reportUnit" class="bomk-inp" value="${UI.esc(App.data.unit || '')}" placeholder="เช่น เภสัชกรรม"></label>
                <span class="rep-sum">${this.sumLine(model)}</span>
                <span class="rep-space"></span>
                <label class="report-rate"><span>ซูม</span><select id="paperZoom" class="rm-sheet">${zoomOpts}</select></label>
                <button id="paperPrintBtn" class="btn-secondary" type="button"${model.published ? '' : ' disabled'}>พิมพ์กระดาษ</button>
                <button id="reportExportBtn" class="btn-primary" type="button"${model.published ? '' : ' disabled'}>⬇ Excel กลุ่มนี้</button>
                <button id="reportExportAllBtn" class="btn-secondary" type="button"
                    title="รวมทุกกลุ่มไว้ในไฟล์เดียว (${groups.length} กลุ่ม × 5 แผ่น = ${groups.length * 5} แผ่น)">⬇ Excel ทุกกลุ่ม</button>
                <span id="reportStatus" class="publish-status"></span>
            </div>
            <button id="repSetToggle" class="rep-toggle${open ? ' open' : ''}" type="button" aria-expanded="${open}">
                <span class="rep-caret">▸</span> ตั้งค่าเครื่องหมาย · ราคา · ลงกระดาษแผ่นไหน
                <small>${open ? 'กดเพื่อซ่อน' : 'กดเพื่อเปิดตั้งค่า'}</small></button>
            <div id="repSetBody" class="rep-setbody"${open ? '' : ' hidden'}>
                <p class="table-hint rep-sethint">กำหนดรายเครื่องหมายได้เลยว่า <b>ลงกระดาษแผ่นไหน</b> · <b>ราคาวันธรรมดา/วันหยุดเท่าไร</b> · <b>พิมพ์เป็นสัญลักษณ์อะไร</b> ในแบบฟอร์ม — แต่ละกลุ่มงานตั้งของตัวเองแยกกัน<br>เครื่องหมายอยู่กลุ่มไหน ยึดตาม “ประเภท (สรุปเวร)” ในแท็บ ตั้งค่าเวร · ถ้าคนไหนมีหลายราคาในแผ่นเดียว ช่อง “อัตรา” จะเว้นว่าง (จำนวนเงินยังคิดครบ)</p>
                <div class="table-scroll"><table class="price-table rate-table mark-table">${this.markTableHtml(key)}</table></div>
                ${this.boHint()}
            </div>
        </div>
        ${model.published
                ? `<div class="paper-box"><div id="paperArea">${ReportPaper.render(model)}</div></div>`
                : `<div class="content-box empty-hint">⚠ ยังไม่ได้เผยแพร่ตารางเวรเดือน ${model.monthName} ${model.year} ของกลุ่ม ${UI.esc(model.posName)}<br>
                    <span class="muted-note">สรุปเวรยึดตารางที่เผยแพร่แล้ว + การแลกเวรของเจ้าหน้าที่เท่านั้น — กลับไปที่แท็บ ตารางเวร แล้วกด เผยแพร่ ก่อน</span></div>`}`;
        ReportPaper.fit();
        ReportPaper.applyZoom();
    },

    // โมเดลล่าสุดที่วาดอยู่ (ใช้ตอนเติมค่า {เดือน} ฯลฯ กลับเข้าหัวกระดาษ)
    model() { return this._model || ReportData.build(this.curGroup()); },

    // วาดเฉพาะกระดาษ (ตอนแก้ข้อความบนฟอร์ม) — คงตำแหน่งเลื่อนไว้
    renderPaper() {
        const area = UI.el('paperArea');
        if (!area) return this.render();
        const box = area.parentElement, top = box.scrollTop;
        this._model = ReportData.build(this.curGroup());
        area.innerHTML = ReportPaper.render(this._model);
        ReportPaper.fit();
        ReportPaper.applyZoom();
        box.scrollTop = top;
    },

    markTableHtml(key) {
        const posId = App.parseGroupKey(key).posId;
        const head = `<tr><th class="price-mk-col" rowspan="2">เครื่องหมาย</th>
                <th rowspan="2">สัญลักษณ์<br><small>ที่พิมพ์ในแบบฟอร์ม</small></th>
                <th colspan="2" class="rm-half">วันธรรมดา</th>
                <th colspan="2" class="rm-half">วันหยุด <small>(ส-อา / ราชการ)</small></th></tr>
            <tr><th>ลงกระดาษแผ่นที่</th><th>ราคา</th><th>ลงกระดาษแผ่นที่</th><th>ราคา</th></tr>`;
        const mks = App.data.markers.filter(m => App.markerInPos(m, posId));
        const bos = (App.data.boMarkers || []).filter(m => App.boMarkerInPos(m, posId));
        const boHead = bos.length
            ? '<tr class="rm-sec"><td colspan="6">เวร Back Office <small>— เบิกเป็นชั่วโมง (แผ่น 4-5)</small></td></tr>'
            : '';
        return head + this.groupRows(key, this.GROUPS, mks, false)
            + boHead + this.groupRows(key, this.BO_GROUPS, bos, true);
    },

    // ปกติ/รายวัน ของตำแหน่งเดียวกันเป็นคนละกลุ่ม → ตั้งราคาแยกกันได้จากตารางเดียวกันนี้
    // แถบเดียวเห็นครบทุกกลุ่มงาน (ไม่ต้องสลับแท็บไปตั้งทีละกลุ่ม) · กลุ่มงานที่กำลังดูอยู่ทำไฮไลต์ไว้
    staffTypeHtml(curPosId) {
        const blocks = [];
        const seen = {};
        const rowsHtml = list => '<div class="rstype-grid">' + list.map(st => {
            seen[st.id] = true;
            const t = App.staffReportType(st.id);
            const opts = App.REPORT_TYPES.map(([v, l]) => `<option value="${v}"${v === t ? ' selected' : ''}>${l}</option>`).join('');
            return `<label class="rstype-row${t === 'daily' ? ' daily' : ''}"><span>${UI.esc(st.name)}</span>
                <select class="rstype-sel" data-staff="${st.id}">${opts}</select></label>`;
        }).join('') + '</div>';

        (App.data.positions || []).forEach(p => {
            const list = Schedule.staffForPos(p.id);
            const daily = list.filter(st => App.staffReportType(st.id) === 'daily').length;
            const tag = daily
                ? `<em class="rstype-count on">แยก 2 กลุ่ม · รายวัน ${daily} คน</em>`
                : '<em class="rstype-count">ไม่มีรายวัน — กลุ่มเดียว</em>';
            blocks.push(`<div class="rstype-pos${p.id === curPosId ? ' cur' : ''}">${UI.esc(p.name)}
                <small>${list.length} คน</small>${tag}</div>`
                + (list.length ? rowsHtml(list) : '<p class="report-note muted-note">ยังไม่มีเจ้าหน้าที่ในกลุ่มงานนี้</p>'));
        });

        const orphan = (App.data.staff || []).filter(st => !seen[st.id]);
        if (orphan.length) blocks.push('<div class="rstype-pos">ไม่ได้อยู่กลุ่มงานไหน <small>' + orphan.length + ' คน</small></div>' + rowsHtml(orphan));
        return blocks.join('');
    },

    groupRows(posId, groups, list, isBo) {
        const kindOf = m => isBo ? App.boMarkerKind(m) : App.markerKind(m);
        return groups.map(g => {
            const rows = list.filter(m => g.kinds.includes(kindOf(m)));
            if (!rows.length) return '';
            return this.grpHead(posId, g, rows) + rows.map(m => this.markRow(posId, m, isBo, g)).join('');
        }).join('');
    },

    // หัวกลุ่ม: ชื่อประเภท + ช่องตั้งราคาทีเดียวทั้งกลุ่ม (วางตรงคอลัมน์ราคา — แก้แล้วทุกแถวในกลุ่มเปลี่ยนตาม)
    grpHead(posId, g, rows) {
        const label = `<b>${g.title}</b> <small class="muted-note">${rows.length} เครื่องหมาย${g.note ? ' · ' + g.note : ''}</small>`;
        if (!g.rate) return `<tr class="rm-grp"><td class="price-mk" colspan="6">${label}</td></tr>`;
        const ids = rows.map(m => m.id).join(',');
        const r = App.reportRates(posId)[g.rate];
        const inp = day => `<label class="price-wrap"><span class="price-cur">฿</span>
            <input class="rate-inp rm-bulk-inp" data-key="${g.rate}" data-day="${day}" data-ids="${ids}" type="number" min="0" step="1"
                value="${r[day]}" title="เปลี่ยนราคาให้ทุกแถวในกลุ่มนี้พร้อมกัน"></label>${g.unit ? `<em class="rm-unit">${g.unit}</em>` : ''}`;
        return `<tr class="rm-grp"><td class="price-mk" colspan="3">${label}
                <small class="rm-allnote">ตั้งราคาทั้งกลุ่ม →</small></td>
            <td>${inp('weekday')}</td><td></td><td>${inp('holiday')}</td></tr>`;
    },

    markRow(posId, m, isBo, g) {
        const c = App.reportMark(posId, m, isBo);
        const bo = isBo ? '1' : '';
        const sheetSel = (field, cur) => `<select class="rm-inp rm-sheet" data-id="${m.id}" data-bo="${bo}" data-field="${field}">`
            + (isBo ? App.BO_SHEETS : App.SHEETS).map(([v, l]) =>
                `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`).join('') + '</select>';
        const rateCell = (field, sheet, val) => App.SHEET_RATE[sheet]
            ? `<td><label class="price-wrap"><span class="price-cur">฿</span>
                <input class="rate-inp rm-inp" data-id="${m.id}" data-bo="${bo}" data-field="${field}" type="number" min="0" step="1" value="${val}"></label>${g.unit ? `<em class="rm-unit">${g.unit}</em>` : ''}</td>`
            : '<td class="muted-note">—</td>';
        return `<tr>
            <td class="price-mk"><span class="mk-chip" style="background:${m.color}">${UI.markerInner(m)}</span>${m.label ? `<span class="rm-label">${UI.esc(m.label)}</span>` : ''}</td>
            <td><input class="rm-inp rm-sym" data-id="${m.id}" data-bo="${bo}" data-field="sym" value="${UI.esc(c.sym)}" placeholder="${UI.esc(m.text || '')}" maxlength="10"></td>
            <td>${sheetSel('wdSheet', c.wdSheet)}</td>${rateCell('wdRate', c.wdSheet, c.wdRate)}
            <td>${sheetSel('holSheet', c.holSheet)}</td>${rateCell('holRate', c.holSheet, c.holRate)}</tr>`;
    },

    boHint() {
        const codes = 'จำนวน <b>ชั่วโมง</b> ที่เบิกได้ต่อครั้งของเวร Back Office ตั้งที่แท็บ ตั้งค่า Back Office (ไม่ตั้ง = อ่านเลขท้ายโค้ด: “4” = 4 ชม. · “บสi3” = 3 ชม.)';
        if ((App.data.boMarkers || []).length) return `<p class="report-note muted-note">${codes}</p>`;
        return `<p class="report-note muted-note">ยังไม่มีเครื่องหมาย Back Office — แผ่น 4 (เวรสนับสนุน) และ 5 (on call) จะว่าง<br>${codes}
            <button id="reportSeedBoBtn" class="btn-secondary" type="button">⚡ สร้างชุดเริ่มต้น 16 ตัว</button></p>`;
    },

    status(msg, kind) {
        const el = UI.el('reportStatus');
        if (el) { el.textContent = msg || ''; el.className = 'publish-status' + (kind ? ' ' + kind : ''); }
    },

    exportExcel() {
        const btn = UI.el('reportExportBtn');
        if (btn) btn.disabled = true;
        this.status('กำลังสร้างไฟล์…');
        ReportExcel.download(ReportData.build(this.curGroup()))
            .then(() => this.status('✓ ดาวน์โหลดแล้ว', 'ok'))
            .catch(err => this.status('ไม่สำเร็จ: ' + err.message, 'err'))
            .then(() => { if (btn) btn.disabled = false; });
    },

    exportAll() {
        const groups = App.reportGroups();
        const models = groups.map(g => ReportData.build(g.key));
        const ready = models.filter(m => m.published);
        if (!ready.length) { this.status('ยังไม่มีกลุ่มไหนเผยแพร่เดือนนี้', 'err'); return; }
        const btn = UI.el('reportExportAllBtn');
        if (btn) btn.disabled = true;
        const skipped = models.length - ready.length;
        this.status(`กำลังสร้างไฟล์ ${ready.length} กลุ่ม (${ready.length * 5} แผ่น)…`);
        ReportExcel.downloadAll(ready)
            .then(() => this.status(`✓ ดาวน์โหลดแล้ว ${ready.length} กลุ่ม` + (skipped ? ` · ข้าม ${skipped} กลุ่มที่ยังไม่เผยแพร่` : ''), 'ok'))
            .catch(err => this.status('ไม่สำเร็จ: ' + err.message, 'err'))
            .then(() => { if (btn) btn.disabled = false; });
    },

    bind() {
        const wrap = UI.el('reportContainer');
        if (!wrap) return;
        wrap.addEventListener('click', e => {
            if (e.target.closest('#repTypeToggle')) { this.showPage('staff'); return; }
            if (e.target.closest('#repBoToggle')) { this.showPage('bo'); return; }
            const tab = e.target.closest('.pricegrp-tab');
            if (tab) { this.groupKey = tab.dataset.g; this.view = 'report'; this.render(); return; }
            if (e.target.closest('#reportExportBtn')) { this.exportExcel(); return; }
            if (e.target.closest('#reportExportAllBtn')) { this.exportAll(); return; }
            if (e.target.closest('#repSetToggle')) { this.toggleSet(); return; }
            if (e.target.closest('#paperPrintBtn')) { ReportPaper.print(); return; }
            if (e.target.closest('#reportSeedBoBtn')) {
                const n = App.seedBoPreset();
                this.render();
                Dialog.notice('เครื่องหมาย Back Office', n ? `เพิ่มแล้ว ${n} ตัว — อย่าลืมกดบันทึกเพื่อส่งขึ้นชีต` : 'มีเครื่องหมายชุดนี้อยู่แล้ว');
            }
        });
        ReportPaper.bind(wrap);
        this.bindBo(wrap);
        wrap.addEventListener('change', e => {
            if (e.target.closest('#paperZoom')) { ReportPaper.setZoom(e.target.value); return; }
            const unit = e.target.closest('#reportUnit');
            if (unit) { App.data.unit = unit.value.trim(); App.save(); UI.render(); this.render(); return; }
            const type = e.target.closest('.rstype-sel');
            if (type) { App.setStaffReportType(type.dataset.staff, type.value); this.render(); return; }
            const bulk = e.target.closest('.rm-bulk-inp');
            if (bulk) {
                App.setGroupRate(this.curGroup(), bulk.dataset.key, bulk.dataset.day, bulk.value, (bulk.dataset.ids || '').split(','));
                this.render();
                return;
            }
            const inp = e.target.closest('.rm-inp');
            if (!inp) return;
            App.setReportMark(this.curGroup(), inp.dataset.id, inp.dataset.field, inp.value);
            this.render();
        });
    }
};
