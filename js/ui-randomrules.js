// UI: แท็บกติกาการสุ่ม — แถวละกติกา คอลัมน์ละกลุ่มงาน
Object.assign(UI, {
    RANDOM_SECTIONS: [
        ['hard', 'ต้องเป็นตามนี้เสมอ', 'ถ้าหาคนที่ตรงเงื่อนไขไม่ได้ ช่องนั้นจะว่าง ให้ Admin จัดเอง'],
        ['soft', 'ระบบจะพยายามทำตาม', 'ถ้าคนไม่พอ อาจไม่เป็นตามนี้ เพื่อให้มีคนลงเวรครบ'],
        ['short', 'ถ้าคนไม่พอจริง ๆ', '']
    ],

    randomCell(pos, rule) {
        const cur = App.randomRules(pos.id)[rule.key];
        if (typeof rule.def === 'boolean') {
            return `<input type="checkbox" class="rr-chk" data-pos="${pos.id}" data-key="${rule.key}"${cur ? ' checked' : ''}>`;
        }
        const own = pos.rand && pos.rand[rule.key] !== undefined;
        return `<input type="number" class="rr-num" data-pos="${pos.id}" data-key="${rule.key}" min="${rule.min}" max="${rule.max}" value="${own ? cur : ''}" placeholder="${rule.def}">`;
    },

    pairCell(pos) {
        const mode = pos.matchPair ? 'match' : pos.noPair ? 'no' : 'auto';
        const opts = [['auto', 'คนเดียวบ้าง แยกคนบ้าง'], ['match', 'คนเดียวทั้งวัน'], ['no', 'แยกคนละคน']];
        return `<select class="rr-pair" data-pos="${pos.id}">${opts.map(([v, l]) => `<option value="${v}"${mode === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
    },

    renderRandomRules() {
        const wrap = this.el('randomRulesList');
        if (!wrap) return;
        const groups = App.data.positions;
        const row = (label, help, cell) => `<tr><td class="rr-label"><span class="rr-name">${label}<button class="rr-help" data-help="${help}" type="button" aria-label="ดูตัวอย่าง: ${label}" title="ดูตัวอย่าง">?</button></span></td>${groups.map(p => `<td class="mk-center">${cell(p)}</td>`).join('')}</tr>`;
        const sections = this.RANDOM_SECTIONS.map(([sec, title, note]) => {
            const rows = App.RANDOM_RULES.filter(r => r.sec === sec).map(r => row(r.label, r.key, p => this.randomCell(p, r))).join('');
            const pair = sec === 'soft' ? row('เวรเช้ากับบ่ายในวันหยุด ให้ลงอย่างไร', 'pair', p => this.pairCell(p)) : '';
            return `<tr class="rr-sec"><td colspan="${groups.length + 1}">${title}${note ? ` <small>${note}</small>` : ''}</td></tr>${rows}${pair}`;
        }).join('');
        wrap.innerHTML = `<table class="marker-table rr-table"><thead><tr><th>กติกา</th>${groups.map(p => `<th class="mk-center">${this.esc(p.name)}</th>`).join('')}</tr></thead><tbody>${sections}</tbody></table>`;
    },

    bindRandomRules() {
        this.el('randomRulesList').addEventListener('click', e => {
            const help = e.target.closest('.rr-help');
            if (help) RandomHelp.open(help.dataset.help);
        });
        this.el('randomRulesList').addEventListener('change', e => {
            const inp = e.target.closest('.rr-num, .rr-chk, .rr-pair');
            if (!inp) return;
            Undo.mark('แก้กติกาการสุ่ม');
            const posId = inp.dataset.pos;
            if (inp.classList.contains('rr-pair')) {
                const p = App.getPosition(posId);
                if (p) { p.matchPair = inp.value === 'match'; p.noPair = inp.value === 'no'; App.save(); }
                return;
            }
            const key = inp.dataset.key;
            App.setRandomRule(posId, key, inp.classList.contains('rr-chk') ? inp.checked : inp.value);
            this.renderRandomRules();
            if (key === 'maxNights') this.renderStaffEditor();   // ช่องดึก/เดือนรายคนใช้ค่านี้เป็นค่าตั้งต้น
        });
    }
});
