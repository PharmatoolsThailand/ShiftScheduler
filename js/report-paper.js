// พรีวิวกระดาษ A4 แนวนอนแบบเรียลไทม์ — 1 แผ่น = 1 หน้ากระดาษเสมอ (คนเยอะ = บีบแถวลง ไม่ขึ้นหน้า 2)
const ReportPaper = {
    CONTENT_W: 283,          // 297mm - ขอบ 7mm สองข้าง
    IDX_W: 8, NAME_W: 42,
    ROW_MM: 4.5, FONT_PT: 11,      // ความสูงแถว/ฟอนต์ตามฟอร์มจริง (เหลือที่ว่างท้ายกระดาษ) · ไม่พอหน้าเมื่อไร fit() ลดให้เอง
    PX_PER_MM: 96 / 25.4,
    ZOOM_KEY: 'ss_paperZoom',

    zoom() {
        try { return localStorage.getItem(this.ZOOM_KEY) || 'fit'; } catch (e) { return 'fit'; }
    },
    setZoom(v) {
        try { localStorage.setItem(this.ZOOM_KEY, v); } catch (e) { /* ไม่มี storage ก็ใช้ค่าเริ่มต้น */ }
        this.applyZoom();
    },
    applyZoom() {
        const area = UI.el('paperArea');
        if (!area) return;
        const z = this.zoom(), box = area.parentElement;
        area.style.zoom = z === 'fit'
            ? Math.min(1, (box.clientWidth - 24) / (297 * this.PX_PER_MM))
            : Number(z) / 100;
    },

    dayWidth(spec, model) {
        const sum = ReportForm.cols(spec).reduce((a, c) => a + c.mm, 0);
        return (this.CONTENT_W - this.IDX_W - this.NAME_W - sum) / model.days;
    },

    // ข้อความคงที่บนตาราง (หัวคอลัมน์ / คำว่ารวม) — คลิกแก้ได้เหมือนหัวกระดาษ
    lb(key, id, def) {
        const text = ReportForm.label(key, id, def);
        return `<span class="ppr-lb" contenteditable="true" spellcheck="false"
            data-key="${key}" data-lk="${id}" title="คลิกเพื่อแก้ข้อความ">${UI.esc(text).replace(/\n/g, '<br>')}</span>`;
    },

    // ---- หัวตาราง: [ลำดับ][ชื่อ][วันที่ 1..31][คอลัมน์สรุป] · แผ่นเวรสนับสนุนมีแถวหัวคร่อมเพิ่ม ----
    thead(spec, model, cols) {
        const rows = spec.dayGroup ? 3 : 2;
        const L = (id, def) => this.lb(spec.key, id, def);
        const grouped = (spec.colGroup && spec.colGroup.cols) || [];
        const dayNums = model.dayInfo.map(i => `<th class="ppr-day${i.holiday ? ' hol' : ''}">${i.day}</th>`).join('');
        const dayDows = model.dayInfo.map(i => `<th class="ppr-day${i.holiday ? ' hol' : ''}">${i.dowName}</th>`).join('');
        const plainCols = cols.filter(c => !grouped.includes(c.key))
            .map(c => `<th rowspan="${rows}">${L('col:' + c.key, c.title)}</th>`).join('');
        const groupCols = cols.filter(c => grouped.includes(c.key))
            .map(c => `<th rowspan="2">${L('col:' + c.key, c.title)}</th>`).join('');

        if (spec.dayGroup) {
            return `<thead><tr><th rowspan="${rows}" class="ppr-idx">${L('idx', spec.indexTitle || 'ลำดับ')}</th>
                <th rowspan="${rows}" class="ppr-name">${L('name', 'ชื่อ - สกุล')}</th>
                <th colspan="${model.days}">${L('dayGroup', spec.dayGroup)}</th>`
                + (grouped.length ? `<th colspan="${grouped.length}">${L('colGroup', spec.colGroup.title)}</th>` : '')
                + `${plainCols}</tr><tr>${dayNums}${groupCols}</tr><tr>${dayDows}</tr></thead>`;
        }
        return `<thead><tr><th rowspan="2" class="ppr-idx">${L('idx', spec.indexTitle || 'ลำดับ')}</th>
            <th rowspan="2" class="ppr-name">${L('name', 'ชื่อ - สกุล')}</th>${dayNums}${plainCols}</tr>
            <tr>${dayDows}</tr></thead>`;
    },

    num(v, fmt) {
        if (typeof v !== 'number') return String(v);
        const dec = fmt && fmt.indexOf('.00') > 0 ? 2 : (v % 1 ? 2 : 0);
        return v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: 2 });   // en-US = เลขอารบิกเสมอ
    },

    bodyRows(spec, model, cols, rows) {
        if (!rows.length) return `<tr class="ppr-empty"><td colspan="${2 + model.days + cols.length}">— เดือนนี้ไม่มีข้อมูลของแผ่นนี้ —</td></tr>`;
        return rows.map((r, i) => {
            const cells = model.dayInfo.map(info => {
                const v = r.cells[info.day] || '';
                return `<td class="ppr-day${info.holiday ? ' hol' : ''}${v.length > 3 ? ' tiny' : ''}">${UI.esc(v)}</td>`;
            }).join('');
            const sums = cols.map(c => {
                const v = c.value ? c.value(r) : '';
                return `<td>${v === '' || v === undefined || v === null ? '' : UI.esc(this.num(v, c.fmt))}</td>`;
            }).join('');
            return `<tr><td>${i + 1}</td><td class="ppr-name">${UI.esc(r.name)}</td>${cells}${sums}</tr>`;
        }).join('');
    },

    totalRow(spec, model, cols, sec) {
        const t = ReportForm.totals(spec, sec);
        const cells = cols.map(c => {
            const v = t[c.key];
            if (v === undefined) return '<td></td>';
            return `<td>${typeof v === 'number' ? UI.esc(this.num(v, c.fmt)) : this.lb(spec.key, 'totalWord', v)}</td>`;
        }).join('');
        const left = spec.totalLeft ? `<span>${this.lb(spec.key, 'totalLeft', spec.totalLeft)}</span>` : '';
        return `<tr class="ppr-total"><td colspan="${2 + model.days}">
            <div class="ppr-tl${left ? ' both' : ''}">${left}<span>${UI.esc(ReportForm.totalText(sec))}</span></div></td>${cells}</tr>`;
    },

    // หัวกระดาษ: แก้ได้ทีละบรรทัด · เก็บข้อความดิบที่มี {เดือน} {ปี} {หน่วยงาน} ไว้ใน data-raw
    headBlock(spec, model) {
        return '<div class="ppr-head">' + ReportForm.headLines(spec.key, model).map((l, i) =>
            `<div class="ppr-h ppr-h${i > 1 ? 'n' : i}" contenteditable="true" spellcheck="false"
                data-key="${spec.key}" data-i="${i}" data-raw="${UI.esc(l.raw)}"
                title="${UI.esc(ReportForm.TOKENS)}">${UI.esc(l.text)}</div>`).join('') + '</div>';
    },

    // กล่องข้อความใต้ตาราง — 1 บรรทัด = เต็มความกว้างกระดาษ ตรงกับช่อง merge ใน Excel
    noteStyle(n) {
        return `font-size:${n.size}pt;font-weight:${n.bold ? 700 : 400};`
            + `text-decoration:${n.underline ? 'underline' : 'none'};text-align:${n.align}`;
    },
    notesBlock(spec) {
        return `<div class="ppr-notes">
            ${ReportForm.notes(spec.key).map((n, i) => `<div class="ppr-nrow">
                <div class="ppr-note" contenteditable="true" spellcheck="false"
                    data-key="${spec.key}" data-row="${i}" style="${this.noteStyle(n)}">${UI.esc(n.t)}</div>
                <button class="ppr-ndel no-print" data-key="${spec.key}" data-row="${i}" type="button" title="ลบบรรทัดนี้">×</button></div>`).join('')}
            <button class="ppr-nadd no-print" data-key="${spec.key}" type="button">+ เพิ่มบรรทัดข้อความ / ช่องเซ็นชื่อ</button>
        </div>`;
    },

    sheetHtml(spec, model) {
        const sec = model[spec.sec];
        const cols = ReportForm.cols(spec);
        const dayW = this.dayWidth(spec, model).toFixed(2);
        const colgroup = `<colgroup><col style="width:${this.IDX_W}mm"><col style="width:${this.NAME_W}mm">`
            + model.dayInfo.map(() => `<col style="width:${dayW}mm">`).join('')
            + cols.map(c => `<col style="width:${c.mm}mm">`).join('') + '</colgroup>';

        return `<div class="ppr-wrap">
            <div class="ppr-tag no-print">${UI.esc(spec.tab)} · ${sec.rows.length} คน</div>
            <div class="paper" lang="en">
                ${this.headBlock(spec, model)}
                <table class="ppr-table">${colgroup}${this.thead(spec, model, cols)}
                    <tbody>${this.bodyRows(spec, model, cols, sec.rows)}
                    ${spec.noMoney ? '' : this.totalRow(spec, model, cols, sec)}</tbody></table>
                ${this.notesBlock(spec)}
            </div></div>`;
    },

    render(model) {
        return ReportForm.SHEETS.map(spec => this.sheetHtml(spec, model)).join('');
    },

    // บีบแถว/ตัวอักษรจนทุกแผ่นจบใน 1 หน้า A4 (คนเยอะแค่ไหนก็ไม่ขึ้นหน้า 2)
    fit() {
        // ฟอนต์ฝังมาช้ากว่า HTML — วัดครั้งแรกอาจได้เมตริกซ์ของฟอนต์สำรอง เลยวัดซ้ำหลังฟอนต์พร้อม
        if (document.fonts && !this._refit) {
            this._refit = true;
            document.fonts.ready.then(() => this.fit());
        }
        document.querySelectorAll('#paperArea .paper').forEach(p => {
            const n = p.querySelectorAll('tbody tr').length || 1;
            let rh = Math.min(this.ROW_MM, (196 - 44) / n);   // 44mm = หัวกระดาษ + หัวตาราง + แถวรวม
            let fs = Math.min(this.FONT_PT, rh * 2.4);
            const set = () => {
                p.style.setProperty('--rowh', rh.toFixed(2) + 'mm');
                p.style.setProperty('--fs', fs.toFixed(2) + 'pt');
            };
            set();
            let guard = 0;
            while (p.scrollHeight > p.clientHeight && guard++ < 40) {
                rh = Math.max(2.2, rh - 0.15);
                fs = Math.max(5, fs - 0.3);
                set();
            }
        });
    },

    // ---- แถบจัดรูปแบบกล่องข้อความ (ขนาด/ตัวหนา/ขีดเส้นใต้/จัดชิด) — ลอยเหนือบรรทัดที่กำลังพิมพ์ ----
    TOOL_HTML: `<button class="ppr-tbtn" data-act="size-" type="button" title="เล็กลง">A−</button>
        <span class="ppr-tsize">13</span>
        <button class="ppr-tbtn" data-act="size+" type="button" title="ใหญ่ขึ้น">A+</button>
        <span class="ppr-tsep"></span>
        <button class="ppr-tbtn" data-act="bold" type="button" title="ตัวหนา (Ctrl+B)"><b>B</b></button>
        <button class="ppr-tbtn" data-act="underline" type="button" title="ขีดเส้นใต้ (Ctrl+U)"><u>U</u></button>
        <span class="ppr-tsep"></span>
        <button class="ppr-tbtn" data-act="left" type="button" title="ชิดซ้าย"><i class="al al-l"></i></button>
        <button class="ppr-tbtn" data-act="center" type="button" title="กึ่งกลาง"><i class="al al-c"></i></button>
        <button class="ppr-tbtn" data-act="right" type="button" title="ชิดขวา"><i class="al al-r"></i></button>`,

    tools() {
        const box = document.querySelector('.paper-box');
        if (!box) return null;
        let el = box.querySelector('.ppr-tools');
        if (!el) {
            el = document.createElement('div');
            el.className = 'ppr-tools no-print';
            el.innerHTML = this.TOOL_HTML;
            el.addEventListener('mousedown', e => e.preventDefault());   // กดปุ่มแล้วเคอร์เซอร์ต้องไม่หลุดจากช่องข้อความ
            el.addEventListener('click', e => {
                const b = e.target.closest ? e.target.closest('.ppr-tbtn') : null;
                if (b) this.format(b.dataset.act);
            });
            box.appendChild(el);
        }
        return el;
    },

    plain(el, multi) {
        const t = el.innerText.replace(/\u00a0/g, ' ');
        return (multi ? t : t.replace(/\n/g, ' ')).trim();
    },
    styleNote(el, n) {
        el.setAttribute('style', this.noteStyle(n));
    },

    showTools(el) {
        const bar = this.tools();
        if (!bar || !el.isConnected) return;
        const n = ReportForm.notes(el.dataset.key)[Number(el.dataset.row)];
        if (!n) return;
        this._noteEl = el;
        bar.querySelector('.ppr-tsize').textContent = n.size;
        bar.querySelectorAll('.ppr-tbtn').forEach(b => {
            const a = b.dataset.act;
            b.classList.toggle('on', a === 'bold' ? n.bold : a === 'underline' ? n.underline : a === n.align);
        });
        const box = bar.parentElement, r = el.getBoundingClientRect(), br = box.getBoundingClientRect();
        bar.style.display = 'flex';
        bar.style.top = Math.max(2, r.top - br.top + box.scrollTop - bar.offsetHeight - 6) + 'px';
        bar.style.left = Math.max(2, r.left - br.left + box.scrollLeft) + 'px';
    },
    hideTools() {
        const bar = document.querySelector('.paper-box .ppr-tools');
        if (bar) bar.style.display = 'none';
        this._noteEl = null;
    },

    format(act) {
        const el = this._noteEl;
        if (!el) return;
        const key = el.dataset.key, row = Number(el.dataset.row), cur = ReportForm.notes(key)[row];
        if (!cur) return;
        const patch = { t: this.plain(el) };
        if (act === 'bold') patch.bold = !cur.bold;
        else if (act === 'underline') patch.underline = !cur.underline;
        else if (act === 'size+') patch.size = cur.size + 1;
        else if (act === 'size-') patch.size = cur.size - 1;
        else patch.align = act;
        ReportForm.setNote(key, row, patch);
        this.styleNote(el, ReportForm.notes(key)[row]);
        this.fit();
        this.showTools(el);
    },

    // ---- แก้ข้อความหัวกระดาษ: โฟกัส = เห็นข้อความดิบ (มีตัวแทนค่า) · ออกจากช่อง = เก็บ + วาดใหม่ ----
    bind(wrap) {
        wrap.addEventListener('focus', e => {
            const note = e.target.closest ? e.target.closest('.ppr-note') : null;
            if (note) { this.showTools(note); return; }
            const el = e.target.closest ? e.target.closest('.ppr-h') : null;
            if (el && el.dataset.raw !== el.innerText) el.textContent = el.dataset.raw;
        }, true);
        wrap.addEventListener('blur', e => {
            const note = e.target.closest ? e.target.closest('.ppr-note') : null;
            if (note) {
                ReportForm.setNote(note.dataset.key, Number(note.dataset.row), { t: this.plain(note) });
                this.hideTools();
                return;
            }
            const lab = e.target.closest ? e.target.closest('.ppr-lb') : null;
            if (lab) {
                ReportForm.setLabel(lab.dataset.key, lab.dataset.lk, this.plain(lab, true));
                ReportUI.renderPaper();
                return;
            }
            const el = e.target.closest ? e.target.closest('.ppr-h') : null;
            if (!el) return;
            const txt = this.plain(el);
            if (txt === el.dataset.raw) { el.textContent = ReportForm.fill(txt, ReportUI.model()); return; }
            ReportForm.setLine(el.dataset.key, Number(el.dataset.i), txt);
            ReportUI.renderPaper();
        }, true);
        wrap.addEventListener('click', e => {
            const add = e.target.closest ? e.target.closest('.ppr-nadd') : null;
            if (add) { this.hideTools(); ReportForm.addNoteRow(add.dataset.key); ReportUI.renderPaper(); return; }
            const del = e.target.closest ? e.target.closest('.ppr-ndel') : null;
            if (del) { this.hideTools(); ReportForm.delNoteRow(del.dataset.key, Number(del.dataset.row)); ReportUI.renderPaper(); }
        });
        wrap.addEventListener('keydown', e => {
            const box = e.target.closest ? e.target.closest('.ppr-h, .ppr-lb, .ppr-note') : null;
            if (!box) return;
            if (e.key === 'Enter' && !(e.shiftKey && box.classList.contains('ppr-lb'))) { e.preventDefault(); box.blur(); return; }
            // Ctrl+B / Ctrl+U ในกล่องข้อความ = สั่งผ่านแถบเครื่องมือ ไม่ให้เบราว์เซอร์ยัด <b>/<u> ลง HTML เอง
            if ((e.ctrlKey || e.metaKey) && box.classList.contains('ppr-note')) {
                const k = e.key.toLowerCase();
                if (k === 'b' || k === 'u') { e.preventDefault(); this.format(k === 'b' ? 'bold' : 'underline'); }
            }
        });
        window.addEventListener('resize', () => this.applyZoom());
        // Ctrl+P ตอนอยู่แท็บสรุปเวร = พิมพ์กระดาษชุดนี้ (แท็บอื่นยังพิมพ์ตารางเวรเหมือนเดิม)
        window.addEventListener('beforeprint', () => {
            const tab = document.querySelector('.tab-btn.active');
            if (tab && tab.dataset.tab === 'report') document.body.classList.add('printing-paper');
        });
        window.addEventListener('afterprint', () => document.body.classList.remove('printing-paper'));
    },

    print() {
        document.body.classList.add('printing-paper');
        window.print();
        setTimeout(() => document.body.classList.remove('printing-paper'), 800);
    }
};
