// คีย์ลัด + เดินในตารางด้วยคีย์บอร์ด + ไฮไลต์คอลัมน์ (แถวใช้ CSS :hover)
const Keys = {
    lastCell: null,

    init() {
        document.addEventListener('keydown', e => this.onKey(e));
        UI.el('scheduleContainer').addEventListener('mouseover', e => this.hoverCol(e));
        UI.el('scheduleContainer').addEventListener('mouseleave', () => this.clearCol());
        UI.el('undoBtn').addEventListener('click', () => Undo.back());
    },

    typing(t) { return t.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName); },

    onKey(e) {
        const mod = e.ctrlKey || e.metaKey;
        if (mod && e.key.toLowerCase() === 's') {
            e.preventDefault();
            if (App.isAdmin()) Auth.pushSave();
            else if (App.isStaff()) Auth.saveMySwap();
            return;
        }
        if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey && !this.typing(e.target)) {
            if (!App.isAdmin()) return;
            e.preventDefault();
            UI.closePopover();
            Undo.back();
            return;
        }
        if (e.key === 'Escape' && this.lastCell && this.lastCell.isConnected) { this.lastCell.focus(); this.lastCell = null; return; }
        const td = e.target.closest && e.target.closest('td.cell');
        if (!td) return;
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this.lastCell = td;
            td.click();
            const first = document.querySelector('#cellPopover button');
            if (first) first.focus();
            return;
        }
        const move = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
        if (!move) return;
        e.preventDefault();
        const next = this.neighbor(td, move[0], move[1]);
        if (next) next.focus();
    },
    neighbor(td, dRow, dDay) {
        const tr = td.closest('tr'), day = parseInt(td.dataset.day, 10) + dDay;
        if (dDay) return tr.querySelector(`td.cell[data-day="${day}"]`);
        let row = dRow > 0 ? tr.nextElementSibling : tr.previousElementSibling;
        while (row && !row.querySelector('td.cell')) row = dRow > 0 ? row.nextElementSibling : row.previousElementSibling;
        return row ? row.querySelector(`td.cell[data-day="${td.dataset.day}"]`) : null;
    },
    // ทุกช่องโฟกัสได้ด้วยโค้ด แต่ Tab เข้าตารางละจุดเดียว ไม่ต้องกด Tab 540 ครั้งเพื่อผ่านตาราง
    armGrid() {
        document.querySelectorAll('#scheduleContainer table').forEach(t => {
            const c = t.querySelector('td.cell');
            if (c) c.tabIndex = 0;
        });
    },

    _col: null,
    hoverCol(e) {
        const cell = e.target.closest('td[data-day], th[data-day]');
        const table = cell && cell.closest('table');
        const key = table ? table.dataset.pos + ':' + cell.dataset.day : null;
        if (key === this._col) return;
        this.clearCol();
        this._col = key;
        if (table) table.querySelectorAll(`[data-day="${cell.dataset.day}"]`).forEach(c => c.classList.add('col-hl'));
    },
    clearCol() {
        this._col = null;
        document.querySelectorAll('.col-hl').forEach(c => c.classList.remove('col-hl'));
    }
};
