// ใบพิมพ์ตารางเวร — A4 แนวนอน 1 กลุ่ม = 1 แผ่นเสมอ หน้าตาชุดเดียวกับใบสรุปเวร (TH Sarabun + เส้นตารางบาง)
// ไม่ได้สั่งพิมพ์ตารางบนเว็บตรง ๆ เพราะตารางนั้นทำไว้ให้กดแก้ (ชิปสี ช่องสูง คอลัมน์ล็อก) พิมพ์ออกมาแล้วไม่เรียบ
const PrintSheet = {
    PAGE_W: 283, PAGE_H: 196,        // พื้นที่พิมพ์จริงของ A4 แนวนอน หลังหัก @page margin 7mm
    IDX_W: 7, NAME_W: 44, SUM_W: 9,  // mm
    HEAD_MM: 16, HEAD_UNIT_MM: 23, FOOT_MM: 12,  // มีบรรทัดชื่อหน่วยงาน = หัวสูงขึ้นอีกบรรทัด
    // ขนาดแถวปกติ = เท่าใบสรุปเวร (แถวชิดกัน อ่านง่าย) · คนเยอะจนไม่พอหน้าค่อยบีบลง
    ROW_MM: 4.6, FS_PT: 11, FS_MIN: 5.5,

    el() {
        let d = document.getElementById('printSheet');
        if (!d) { d = document.createElement('div'); d.id = 'printSheet'; document.body.appendChild(d); }
        return d;
    },

    // ข้อความในช่อง: ยาวขึ้น = ย่อฟอนต์ลง ไม่ให้ล้นช่องวัน (ช่องกว้างราว 7mm)
    cellClass(txt) {
        const n = txt.replace(/\s/g, '').length;
        return n >= 5 ? ' s3' : n >= 3 ? ' s2' : '';
    },

    markHtml(id, bo) {
        const m = bo ? App.getBoMarker(id) : App.getMarker(id);
        if (!m) return '';
        const t = UI.esc(m.text || '');
        if (m.deco === 'circle') return `<span class="d-cir">${t}</span>`;
        if (m.deco === 'box') return `<span class="d-box">${t}</span>`;
        if (m.deco === 'underline') return `<span class="d-und">${t}</span>`;
        return t;
    },

    build(posId) {
        const bo = UI.boardMode === 'bo';
        const pos = App.getPosition(posId) || { name: '' };
        const { year, month, unit } = App.data;
        const days = Schedule.daysInMonth(year, month);
        const staff = Schedule.staffForPos(posId);
        const ymKey = App.ymKey(year, month);
        const dayW = (this.PAGE_W - this.IDX_W - this.NAME_W - this.SUM_W) / days;

        // บีบแถว+ฟอนต์ให้จบใน 1 แผ่นเสมอ (คนเยอะก็ยังไม่ขึ้นหน้า 2)
        const avail = this.PAGE_H - (unit ? this.HEAD_UNIT_MM : this.HEAD_MM) - this.FOOT_MM;
        const rowh = Math.min(this.ROW_MM, avail / (staff.length + 2));
        const fs = Math.max(this.FS_MIN, Math.min(this.FS_PT, rowh * 2.4));

        const info = [];
        for (let d = 1; d <= days; d++) {
            info.push({
                d,
                dow: Schedule.DOW_NAMES[Schedule.dayOfWeek(year, month, d)],
                off: Schedule.isHoliday(year, month, d),
                cat: Schedule.dayCategory(year, month, d)
            });
        }
        const headCells = info.map(i => `<th class="dy${i.off ? ' off' : ''}">${i.d}</th>`).join('');
        const dowCells = info.map(i => `<th class="dy${i.off ? ' off' : ''}">${i.dow}</th>`).join('');

        const rows = staff.map((s, i) => {
            const leave = App.getLeave(ymKey, s.id) || [];
            const cells = info.map(it => {
                const ids = bo ? App.getBoCell(ymKey, s.id, it.d) : UI.sortMarkIds(App.getCell(s.id, it.d) || [], it.cat);
                const txt = ids.map(id => ((bo ? App.getBoMarker(id) : App.getMarker(id)) || {}).text || '').join(' ');
                const inner = ids.map(id => this.markHtml(id, bo)).join(' ');
                const cls = 'dy' + (it.off ? ' off' : '') + (leave.includes(it.d) ? ' lv' : '') + this.cellClass(txt);
                return `<td class="${cls}">${inner || (leave.includes(it.d) ? '<i>ลา</i>' : '')}</td>`;
            }).join('');
            const sum = bo ? (info.filter(it => App.getBoCell(ymKey, s.id, it.d).length).length || '') : (Schedule.staffSummary(s.id)._work || '');
            return `<tr><td class="ix">${i + 1}</td><td class="nm">${UI.esc(s.name)}</td>${cells}<td class="sm">${sum}</td></tr>`;
        }).join('');

        // ลงให้ครบทุกเครื่องหมายของกลุ่ม — ตัวไหนไม่ได้ตั้งคำอธิบายไว้ ก็ขึ้นเฉพาะสัญลักษณ์
        const legendMarks = bo ? (App.data.boMarkers || []).filter(m => App.boMarkerInPos(m, posId)) : Schedule.markersForPos(posId);
        const legend = legendMarks
            .map(m => `<span><i>${this.markHtml(m.id, bo)}</i>${m.label ? ' = ' + UI.esc(m.label) : ''}</span>`).join('');

        return `<div class="sch-sheet" style="--rowh:${rowh.toFixed(2)}mm; --fs:${fs.toFixed(1)}pt; --dayw:${dayW.toFixed(2)}mm">
            <div class="sch-head">
                ${unit ? `<div class="sch-h0">${UI.esc(unit)}</div>` : ''}
                <div class="sch-h1">${bo ? 'ตารางเวร Back Office' : 'ตารางปฏิบัติงาน'} ${UI.esc(pos.name)}</div>
                <div class="sch-h2">ประจำเดือน${Schedule.MONTH_NAMES[month - 1]} ${year}</div>
            </div>
            <table class="sch-table">
                <colgroup>
                    <col style="width:${this.IDX_W}mm"><col style="width:${this.NAME_W}mm">
                    ${info.map(() => `<col style="width:var(--dayw)">`).join('')}
                    <col style="width:${this.SUM_W}mm">
                </colgroup>
                <thead>
                    <tr><th rowspan="2" class="ix">ลำดับ</th><th rowspan="2" class="nm">ชื่อ - สกุล</th>${headCells}<th rowspan="2" class="sm">รวม</th></tr>
                    <tr>${dowCells}</tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>
            ${legend ? `<div class="sch-legend"><b>คำอธิบายเครื่องหมาย</b>${legend}</div>` : ''}
        </div>`;
    },

    // กด Ctrl+P / เมนูพิมพ์ของเบราว์เซอร์ — ให้ได้ใบเดียวกันกับปุ่ม (ทุกกลุ่ม กลุ่มละแผ่น)
    hookBrowserPrint() {
        window.addEventListener('beforeprint', () => {
            if (document.body.classList.contains('printing-sheet')) return;    // มาจากปุ่ม — เตรียมไว้แล้ว
            if (document.body.classList.contains('printing-paper')) return;    // กำลังพิมพ์ใบสรุปเวร
            const panel = document.querySelector('.tab-panel[data-panel="schedule"]');
            if (!panel || !panel.classList.contains('active')) return;
            const ids = Array.from(document.querySelectorAll('.pos-block')).map(b => b.dataset.pos).filter(Boolean);
            if (!ids.length) return;
            this.el().innerHTML = ids.map(id => this.build(id)).join('');
            document.body.classList.add('printing-sheet');
            this._auto = true;
        });
        window.addEventListener('afterprint', () => {
            if (!this._auto) return;
            this._auto = false;
            document.body.classList.remove('printing-sheet');
            this.el().innerHTML = '';
        });
    },

    print(posId) {
        const box = this.el();
        box.innerHTML = this.build(posId);
        document.body.classList.add('printing-sheet');
        const done = () => {
            document.body.classList.remove('printing-sheet');
            box.innerHTML = '';
            window.removeEventListener('afterprint', done);
        };
        window.addEventListener('afterprint', done);
        window.print();
        setTimeout(done, 1500);   // เผื่อเบราว์เซอร์ไม่ยิง afterprint
    }
};
