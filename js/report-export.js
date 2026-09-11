// เขียนไฟล์ Excel 5 แผ่นตามแบบฟอร์มเบิกเงินของ รพ. — โครงแผ่น/คอลัมน์/ข้อความ อ่านจาก ReportForm (ชุดเดียวกับพรีวิวกระดาษ)
const ReportExcel = {
    LIB_SRC: 'js/vendor/exceljs.min.js',
    FONT: 'TH Sarabun New',
    GRAY: 'FFD9D9D9',

    ensureLib() {
        if (window.ExcelJS) return Promise.resolve();
        if (this._libP) return this._libP;
        this._libP = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = this.LIB_SRC;
            s.onload = () => resolve();
            s.onerror = () => { this._libP = null; reject(new Error('โหลดไลบรารี Excel ไม่ได้ — ตรวจไฟล์ ' + this.LIB_SRC)); };
            document.head.appendChild(s);
        });
        return this._libP;
    },

    // ---- helpers ----
    THIN: { style: 'thin', color: { argb: 'FF000000' } },
    put(ws, r, c, v, o) {
        o = o || {};
        const cell = ws.getRow(r).getCell(c);
        if (v !== undefined && v !== null && v !== '') cell.value = v;
        cell.font = { name: this.FONT, size: o.size || 13, bold: !!o.bold, underline: !!o.underline };
        cell.alignment = { horizontal: o.align || 'center', vertical: 'middle', wrapText: !!o.wrap };
        if (!o.noBorder) cell.border = { top: this.THIN, left: this.THIN, bottom: this.THIN, right: this.THIN };
        if (o.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: o.fill } };
        if (o.fmt) cell.numFmt = o.fmt;
        return cell;
    },
    box(ws, r1, c1, r2, c2, v, o) {
        if (r1 !== r2 || c1 !== c2) ws.mergeCells(r1, c1, r2, c2);
        const cell = this.put(ws, r1, c1, v, o);
        if (!(o && o.noBorder)) for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++)
            ws.getRow(r).getCell(c).border = { top: this.THIN, left: this.THIN, bottom: this.THIN, right: this.THIN };
        return cell;
    },
    titleLine(ws, r, lastCol, text, o) {
        ws.mergeCells(r, 1, r, lastCol);
        this.put(ws, r, 1, text, Object.assign({ bold: true, size: 14, noBorder: true }, o || {}));
        ws.getRow(r).height = 19;
    },

    newSheet(wb, name, model, colDefs) {
        const ws = wb.addWorksheet(name, {
            pageSetup: {
                paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1,
                margins: { left: 0.25, right: 0.25, top: 0.4, bottom: 0.3, header: 0.2, footer: 0.2 }
            }
        });
        ws.getColumn(1).width = 5;
        ws.getColumn(2).width = 23;
        for (let i = 0; i < model.days; i++) ws.getColumn(3 + i).width = 3.4;
        colDefs.forEach((c, i) => { ws.getColumn(3 + model.days + i).width = c.xl; });
        return ws;
    },

    // หัวตาราง: [ลำดับ][ชื่อ][1..31 + ตัวย่อวัน][คอลัมน์สรุป] — dayGroup/colGroup = แถวหัวคร่อมเพิ่ม (แผ่นเวรสนับสนุน)
    header(ws, model, r0, colDefs, opt) {
        opt = opt || {};
        const D = model.days, dc0 = 3, dcN = 2 + D;
        const rows = opt.dayGroup ? 3 : 2;
        const rDay = r0 + rows - 2, rDow = r0 + rows - 1, rEnd = r0 + rows - 1;
        const H = { bold: true, size: 12, wrap: true };
        const L = (id, def) => ReportForm.label(opt.key, id, def);   // ข้อความหัวตารางที่ผู้ใช้แก้ไว้ในหน้าพรีวิว
        this.box(ws, r0, 1, rEnd, 1, L('idx', opt.indexTitle || 'ลำดับ'), H);
        this.box(ws, r0, 2, rEnd, 2, L('name', 'ชื่อ - สกุล'), H);
        if (opt.dayGroup) this.box(ws, r0, dc0, r0, dcN, L('dayGroup', opt.dayGroup), H);
        for (let i = 0; i < D; i++) {
            const info = model.dayInfo[i], fill = info.holiday ? this.GRAY : null;
            this.put(ws, rDay, dc0 + i, info.day, { bold: true, size: 11, fill });
            this.put(ws, rDow, dc0 + i, info.dowName, { size: 10, fill });
        }
        const grouped = (opt.colGroup && opt.colGroup.cols) || [];
        colDefs.forEach((col, i) => {
            const c = dcN + 1 + i;
            const title = L('col:' + col.key, col.title);
            if (grouped.includes(col.key)) this.box(ws, rDay, c, rDow, c, title, H);   // อยู่ใต้หัวคร่อม
            else this.box(ws, r0, c, rEnd, c, title, H);
        });
        if (grouped.length) {
            const start = dcN + 1 + colDefs.findIndex(x => x.key === grouped[0]);
            this.box(ws, r0, start, r0, start + grouped.length - 1, L('colGroup', opt.colGroup.title), H);
        }
        for (let r = r0; r <= rEnd; r++) ws.getRow(r).height = 16;
        return rEnd + 1;
    },

    dataRow(ws, r, model, no, row, colDefs) {
        this.put(ws, r, 1, no, { size: 12 });
        this.put(ws, r, 2, row.name, { align: 'left', size: 12 });
        for (let i = 0; i < model.days; i++) {
            const info = model.dayInfo[i], v = row.cells[info.day];
            const num = v && /^\d+(\.\d+)?$/.test(v) ? Number(v) : v;
            this.put(ws, r, 3 + i, num, { size: (v && v.length > 3) ? 9 : 11, fill: info.holiday ? this.GRAY : null });
        }
        colDefs.forEach((col, i) => {
            const v = col.value ? col.value(row) : '';
            this.put(ws, r, 3 + model.days + i, v, { size: 12, fmt: col.fmt, align: col.align });
        });
        ws.getRow(r).height = 18;
    },

    // แถวรวมท้ายตาราง: (ตัวอักษร) ชิดขวาคร่อมช่องวัน แล้วตามด้วยยอดรวมของแต่ละคอลัมน์
    totalRow(ws, r, model, colDefs, text, totals) {
        this.box(ws, r, 1, r, 2 + model.days, text, { align: 'right', bold: true, size: 12 });
        colDefs.forEach((col, i) => {
            const t = totals[col.key];
            this.put(ws, r, 3 + model.days + i, t === undefined ? '' : t, { bold: true, size: 12, fmt: col.fmt });
        });
        ws.getRow(r).height = 18;
    },

    formHead(ws, model, lastCol, spec) {
        const lines = ReportForm.headLines(spec.key, model);
        lines.forEach((l, i) => this.titleLine(ws, i + 1, lastCol, l.text, { size: i < 2 ? 14 : 13, bold: i < 2 }));
        ws.getRow(lines.length + 1).height = 6;
        return lines.length + 2;
    },

    // กล่องข้อความใต้ตาราง — 1 บรรทัด = merge เต็มความกว้างตาราง พร้อมขนาด/ตัวหนา/เส้นใต้/การจัดชิดตามที่ตั้งบนกระดาษ
    formNotes(ws, r, lastCol, key) {
        ReportForm.notes(key).forEach((n, i) => {
            const row = r + 1 + i;
            this.box(ws, row, 1, row, lastCol, n.t, {
                noBorder: true, size: n.size, bold: n.bold, underline: n.underline, align: n.align
            });
            ws.getRow(row).height = Math.round(n.size * 1.5);
        });
    },

    // ---- 1 แผ่น = หัวกระดาษ + ตาราง + แถวรวม + กล่องข้อความ (สเปกทั้งหมดมาจาก ReportForm) ----
    sheet(wb, model, spec) {
        const sec = model[spec.sec];
        const cols = ReportForm.cols(spec);
        const ws = this.newSheet(wb, spec.xlName, model, cols);
        const lastCol = 2 + model.days + cols.length;
        let r = this.formHead(ws, model, lastCol, spec);
        r = this.header(ws, model, r, cols, spec);
        sec.rows.forEach((row, i) => this.dataRow(ws, r++, model, i + 1, row, cols));
        if (!spec.noMoney) {
            const tl = spec.totalLeft ? ReportForm.label(spec.key, 'totalLeft', spec.totalLeft) : '';
            const text = (tl ? tl + '                    ' : '') + ReportForm.totalText(sec);
            this.totalRow(ws, r, model, cols, text, ReportForm.totals(spec, sec));
            r++;
        }
        this.formNotes(ws, r, lastCol, spec.key);
        return ws;
    },

    build(model) {
        const wb = new ExcelJS.Workbook();
        wb.creator = 'ShiftScheduler';
        ReportForm.SHEETS.forEach(spec => this.sheet(wb, model, spec));
        return wb;
    },

    async download(model) {
        await this.ensureLib();
        const wb = this.build(model);
        const buf = await wb.xlsx.writeBuffer();
        const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `สรุปเวร_${model.posName}_${model.monthName}${model.year}.xlsx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
};
