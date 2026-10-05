// การแลกเวร 2 ฝ่ายในครั้งเดียว (เจ้าหน้าที่) + ประวัติการแลก
//   เลือกเวรที่คนอื่นถืออยู่ → ถามว่าแลกกับใคร → ย้ายเวรจากคนนั้นมาให้เรา
//   เอาเวรของตัวเองออก      → ถามว่ายกให้ใคร (ข้ามได้)
// ทุกแถวที่บันทึกเก็บชื่อคนกด (byName) ใน SWAPS แบบต่อแถวใหม่ → ย้อนดูได้จากปุ่ม 🕘 (ไม่มีชีตเพิ่ม)
const SwapUI = {
    ask: null,       // { kind:'take'|'give', markerId, day, posId, list, sel, run }
    histPos: null,
    justAdded: {},   // 'day:markerId' ที่เพิ่งลงในรอบที่ยังไม่บันทึก → เอาออกเองไม่ต้องถาม

    me() { return App.session.staffId; },
    // เวรที่ 2 กลุ่มใช้ร่วมกัน (บ+ / smc ของจัดยา กับ จพ.เภสัชกรรม) แลกข้ามกลุ่มได้ → คู่แลกมาจากทุกกลุ่มในวงแชร์
    // กลุ่มที่ยังไม่เผยแพร่ตัดออก: ตารางยังไม่นิ่ง + เจ้าหน้าที่มองไม่เห็น แลกไปก็ไม่มีใครรู้
    posPool(posId, markerId) {
        const sp = App.splitForMarker(markerId);
        if (!sp || (sp.posFirst !== posId && sp.posSecond !== posId)) return [posId];
        return [sp.posFirst, sp.posSecond]
            .filter((p, i, a) => p && a.indexOf(p) === i)
            .filter(p => p === posId || App.posPublished(p));
    },
    others(posId, markerId) {
        const pool = this.posPool(posId, markerId);
        return App.data.staff.filter(s => pool.indexOf(s.pos) >= 0 && s.id !== this.me());
    },
    holders(posId, day, markerId) { return this.others(posId, markerId).filter(s => App.getCell(s.id, day).includes(markerId)); },
    // ผู้รับเวร: ยังไม่มีเวรนี้ในวันนั้น · ช่องยังไม่เต็ม (ไม่งั้นยกให้แล้วเวรหายเฉย ๆ) · ไม่ใช่คนที่ตั้งว่าไม่ลงเวร
    receivers(posId, day, markerId) {
        return this.others(posId, markerId).filter(s => !s.inactive
            && !App.getCell(s.id, day).includes(markerId)
            && App.getCell(s.id, day).length < App.MAX_CELL);
    },
    // กลุ่มของคนคนนั้น — แลกข้ามกลุ่มต้องใช้กลุ่มของเจ้าตัว ไม่ใช่กลุ่มของคนที่กด (คนละตาราง/คนละชุดเครื่องหมาย)
    posOf(staffId, fallback) {
        const st = App.data.staff.find(s => s.id === staffId);
        return (st && st.pos) || fallback;
    },

    dayLabel(day) {
        const { year, month } = App.data;
        return `วันที่ ${day} (${Schedule.DOW_NAMES[Schedule.dayOfWeek(year, month, day)]})`;
    },
    chip(id) {
        const m = App.getMarker(id);
        return m ? `<span class="sw-chip" style="background:${m.color}">${UI.markerInner(m)}</span>` : '';
    },
    cellChips(staffId, day) {
        const cat = Schedule.dayCategory(App.data.year, App.data.month, day);
        const ids = UI.sortMarkIds(App.getCell(staffId, day), cat);
        return ids.length ? ids.map(id => this.chip(id)).join('') : '<i class="sw-none">ว่าง</i>';
    },

    // ---- popup ยืนยัน ----------------------------------------------------
    // เวรที่คนอื่นถืออยู่ → ต้องยืนยันก่อนย้ายมา · ไม่มีใครถือ = ลงเองได้เลย ไม่ใช่การแลก
    askTake(markerId, day, posId, run) {
        const list = this.holders(posId, day, markerId);
        if (!list.length) return run('');
        this.open({ kind: 'take', markerId, day, posId, list, sel: list.length === 1 ? list[0].id : '', run });
    },
    // เอาเวรของตัวเองออก → ถามว่ายกให้ใคร (ค่าเริ่มต้น = ไม่ยกให้ใคร)
    askGive(markerId, day, posId, run) {
        if (this.justAdded[day + ':' + markerId]) return run('');   // เพิ่งลงเองแล้วเปลี่ยนใจ = ไม่ใช่การยกเวร
        const list = this.receivers(posId, day, markerId);
        if (!list.length) return run('');
        this.open({ kind: 'give', markerId, day, posId, list, sel: '', run });
    },

    open(o) {
        this.ask = o;
        this.render();
        const box = UI.el('swapAsk');
        if (box) box.hidden = false;
    },
    close() {
        this.ask = null;
        const box = UI.el('swapAsk');
        if (box) box.hidden = true;
    },
    pick(id) { if (this.ask) { this.ask.sel = id; this.render(); } },

    render() {
        const a = this.ask, box = UI.el('swapAsk');
        if (!a || !box) return;
        const take = a.kind === 'take';
        const meName = (App.currentStaff() || {}).name || 'คุณ';
        const other = a.list.find(s => s.id === a.sel);
        const myPos = (App.currentStaff() || {}).pos;
        const opts = a.list.map(s => {
            const grp = s.pos === myPos ? '' : `<small class="sw-grp">${UI.esc((App.getPosition(s.pos) || {}).name || '')}</small>`;
            return `
            <button class="sw-opt${a.sel === s.id ? ' on' : ''}" data-pick="${s.id}" type="button">
                <span class="sw-nm">${UI.esc(s.name)}${grp}</span>
                <span class="sw-has">${this.cellChips(s.id, a.day)}</span>
            </button>`;
        }).join('');
        // เอาเวรมา = ต้องเลือกคนให้ได้ (ไม่มีทางเลือก "ลงเวรเพิ่มเอง" — กันเวรซ้ำกับคนที่ถืออยู่)
        const none = take ? '' : `
            <button class="sw-opt sw-opt-none${a.sel === '' ? ' on' : ''}" data-pick="" type="button">
                <span class="sw-nm">ไม่ยกให้ใคร — เอาออกเฉย ๆ</span>
            </button>`;
        const result = other
            ? (take ? `<b>${UI.esc(meName)}</b> ได้แลกเวร ${this.chip(a.markerId)} กับ <b>${UI.esc(other.name)}</b>`
                : `<b>${UI.esc(meName)}</b> ได้ยกเวร ${this.chip(a.markerId)} ให้ <b>${UI.esc(other.name)}</b>`)
            : (take ? 'เลือกคนที่จะแลกเวรด้วยก่อน'
                : `<b>${UI.esc(meName)}</b> เอาเวร ${this.chip(a.markerId)} ออก โดยไม่มีใครรับไป`);

        box.innerHTML = `
            <div class="sw-card">
                <div class="sw-head">
                    <span>${take ? '🔄 ยืนยันการแลกเวร' : '↗ ยกเวรให้คนอื่น'}</span>
                    <button class="sw-x" type="button" title="ยกเลิก">×</button>
                </div>
                <div class="sw-body">
                    <p class="sw-what">${this.dayLabel(a.day)} · เวร ${this.chip(a.markerId)}</p>
                    <p class="sw-q">${take ? 'เอาเวรนี้มาจากใคร?' : 'ยกเวรนี้ให้ใคร?'}</p>
                    <div class="sw-list">${opts}${none}</div>
                    <p class="sw-result${take && !other ? ' wait' : ''}">${result}</p>
                </div>
                <div class="sw-foot">
                    <button class="sw-cancel btn-secondary" type="button">ยกเลิก</button>
                    <button class="sw-ok btn-primary" type="button"${take && !other ? ' disabled' : ''}>${take ? 'ยืนยันการแลก' : 'ยืนยัน'}</button>
                </div>
            </div>`;
    },

    confirm() {
        const a = this.ask;
        if (!a) return;
        if (a.kind === 'take' && !a.sel) return;   // ต้องเลือกคู่แลกก่อน
        const sel = a.sel, run = a.run;
        this.close();
        run(sel);
    },

    // ---- ย้ายเวรของอีกฝ่าย (เรียกจาก ui-handler หลังยืนยัน) ---------------
    takeFrom(staffId, day, markerId, posId) {
        const pos = this.posOf(staffId, posId);
        const arr = App.getCell(staffId, day).filter(id => id !== markerId);
        App.setCell(staffId, day, arr);
        UI.autoUnlinkNightFor(staffId, pos, day, markerId);   // ด ที่ถูกย้าย → x วันก่อนของคนนั้นต้องหายด้วย
        UI.unpinIfEmpty(App.currentKey(), staffId, day);
        UI.refreshCell(staffId, day, pos);   // อีกฝ่ายอยู่คนละแถว (ข้ามกลุ่ม = คนละตาราง) ต้องสั่งวาดเอง
    },
    giveTo(staffId, day, markerId, posId) {
        const pos = this.posOf(staffId, posId);
        const arr = App.getCell(staffId, day);
        if (arr.includes(markerId) || arr.length >= App.MAX_CELL) return;
        arr.push(markerId);
        App.setCell(staffId, day, arr);
        UI.autoLinkNightFor(staffId, pos, day, markerId);
        UI.stripRedundantX(staffId, day);
        UI.refreshCell(staffId, day, pos);
    },

    // ---- ประวัติการแลก (อ่านจาก data.swapLog ที่ backend สร้างไว้) --------
    openHist(posId) {
        this.histPos = posId;
        this.renderHist();
        const box = UI.el('swapHist');
        if (box) box.hidden = false;
    },
    closeHist() {
        const box = UI.el('swapHist');
        if (box) box.hidden = true;
    },
    fmtAt(ms) {
        const d = new Date(ms);
        if (isNaN(d)) return '';
        return d.toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    },
    // 1 ก้อน = 1 การบันทึก (แลกพร้อมกัน 10 คู่ก็ยังนับเป็นครั้งเดียว) ข้างในไล่เป็นบรรทัด
    histList() {
        const nameOf = {}, inPos = {};
        App.data.staff.forEach(s => {
            nameOf[s.id] = s.name;                      // ทุกกลุ่ม — เวรแชร์แลกข้ามกลุ่มได้
            if (s.pos === this.histPos) inPos[s.id] = 1;
        });
        const log = (App.data.swapLog || {})[App.currentKey()] || [];
        const out = [];
        log.forEach(e => {
            const items = e.items || [];
            if (items.some(it => it.sid in inPos)) out.push({ at: e.at, by: e.by, items, nameOf });
        });
        return out;
    },

    // ข้อมูลที่เก็บเป็น "ช่องไหนเปลี่ยนจากอะไรเป็นอะไร" (รายคน) → แปลงกลับเป็นคู่การแลก
    // เวร+วันเดียวกัน มีคนได้และมีคนเสีย = 1 คู่ · เหลือเดี่ยว = ลงเพิ่ม/เอาออกเฉย ๆ
    histPairs(e) {
        const map = {};
        const slot = (d, m) => map[d + '|' + m] || (map[d + '|' + m] = { d: +d, m, got: [], lost: [] });
        e.items.forEach(it => it.chg.forEach(c => {
            c.a.filter(id => !c.b.includes(id)).forEach(id => slot(c.d, id).got.push(it.sid));
            c.b.filter(id => !c.a.includes(id)).forEach(id => slot(c.d, id).lost.push(it.sid));
        }));
        const out = [];
        Object.keys(map).forEach(k => {
            const s = map[k], got = s.got.slice(), lost = s.lost.slice();
            while (got.length && lost.length) out.push({ d: s.d, m: s.m, g: got.shift(), l: lost.shift() });
            got.forEach(g => out.push({ d: s.d, m: s.m, g, l: null }));
            lost.forEach(l => out.push({ d: s.d, m: s.m, g: null, l }));
        });
        return out.sort((a, b) => a.d - b.d);
    },

    histLine(x, meId, nameOf) {
        const what = `${this.chip(x.m)} <span class="sh-day">${x.d} ${Schedule.DOW_NAMES[Schedule.dayOfWeek(App.data.year, App.data.month, x.d)]}</span>`;
        const nm = id => UI.esc(nameOf[id] || id);
        if (x.g && x.l) {
            if (x.g === meId) return `แลกเปลี่ยนเวร ${what} กับ ${nm(x.l)} <em>ได้รับ</em>`;
            if (x.l === meId) return `แลกเปลี่ยนเวร ${what} กับ ${nm(x.g)} <em>ยกให้</em>`;
            return `แลกเปลี่ยนเวร ${what} · ${nm(x.l)} <em>→</em> ${nm(x.g)}`;
        }
        if (x.g) return `ลงเวร ${what} เพิ่ม${x.g === meId ? '' : ' · ' + nm(x.g)}`;
        return `เอาเวร ${what} ออก${x.l === meId ? '' : ' · ' + nm(x.l)}`;
    },

    histLines(e) {
        const me = App.data.staff.find(s => s.name === e.by);
        const meId = me ? me.id : '';
        return this.histPairs(e).map(x => `<li>${this.histLine(x, meId, e.nameOf)}</li>`).join('');
    },

    renderHist() {
        const box = UI.el('swapHist'), posId = this.histPos;
        if (!box) return;
        const pos = App.getPosition(posId);
        const list = this.histList();

        const body = list.length ? list.map(e => `
            <div class="sh-grp">
                <div class="sh-when">
                    <span class="sh-time">${this.fmtAt(e.at)}</span>
                    <span class="sh-by">${UI.esc(e.by || '—')}</span>
                </div>
                <ul class="sh-lines">${this.histLines(e)}</ul>
            </div>`).join('') : '<p class="sh-empty">ยังไม่มีการแลกเวรในเดือนนี้</p>';

        box.innerHTML = `
            <div class="sw-card sh-card">
                <div class="sw-head">
                    <span class="sh-title">🕘 ประวัติการแลกเวร<small>${UI.esc(pos ? pos.name : '')} · ${Schedule.MONTH_NAMES[App.data.month - 1]} ${App.data.year}</small></span>
                    <button class="sh-x" type="button" title="ปิด">×</button>
                </div>
                <div class="sw-body sh-body">
                    ${list.length ? `<p class="sh-count">บันทึกทั้งหมด ${list.length} ครั้ง</p>` : ''}
                    ${body}
                    <p class="sh-note">เทียบกับตารางที่แอดมินเผยแพร่ล่าสุด · แอดมินเผยแพร่ใหม่ = เริ่มนับใหม่</p>
                </div>
                <div class="sw-foot"><button class="sh-close btn-secondary" type="button">ปิด</button></div>
            </div>`;
    }
};
