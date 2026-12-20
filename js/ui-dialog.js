// กล่องถามในหน้าเว็บ แทน confirm/alert/prompt ของเบราว์เซอร์ (ปุ่มได้แค่ OK/Cancel บอกผลลัพธ์ไม่ได้)
// ปิดได้ด้วยปุ่ม × หรือ Esc เท่านั้น — คลิกพื้นหลังไม่ปิด กันข้อมูลที่กรอกค้างหาย
const Dialog = {
    _done: null,

    host() {
        let box = document.getElementById('dialogHost');
        if (box) return box;
        box = document.createElement('div');
        box.id = 'dialogHost';
        box.className = 'sw-wrap no-print';
        box.hidden = true;
        document.body.appendChild(box);
        box.addEventListener('click', e => {
            const btn = e.target.closest('[data-ask]');
            if (btn) this.close(btn.dataset.ask);
            else if (e.target.closest('.sw-x')) this.close(null);
        });
        box.addEventListener('keydown', e => {
            if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
            const ok = box.querySelector('[data-ask="ok"]');
            if (ok) ok.click();
        });
        // กล่องที่ต้องพิมพ์คำยืนยัน — ปุ่มลงมือเปิดเมื่อพิมพ์ตรงคำเท่านั้น (กันกดผิดจากการกดรัว)
        box.addEventListener('input', e => {
            const inp = e.target.closest('[data-confirm-word]');
            if (!inp) return;
            const ok = box.querySelector('[data-ask="ok"]');
            if (ok) ok.disabled = inp.value.trim() !== inp.dataset.confirmWord;
        });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') this.close(null); });
        return box;
    },

    // คืนค่า value ของปุ่มที่กด หรือ null ถ้าปิดทิ้ง
    ask({ title, html, buttons, wide }) {
        const box = this.host();
        this.close(null);
        box.innerHTML = `<div class="sw-card pa-card${wide ? ' pa-wide' : ''}" role="dialog" aria-modal="true">
            <div class="sw-head"><span>${title}</span><button class="sw-x" type="button" title="ปิด">×</button></div>
            <div class="sw-body">${html}</div>
            <div class="sw-foot">${buttons.map(b => `<button class="${b.cls}" data-ask="${b.value}" type="button"${b.disabled ? ' disabled' : ''}>${b.label}</button>`).join('')}</div>
        </div>`;
        box.hidden = false;
        const first = box.querySelector('input') || box.querySelector('[data-ask="cancel"]') || box.querySelector('[data-ask]');
        if (first) first.focus();
        return new Promise(resolve => { this._done = resolve; });
    },
    close(value) {
        const box = document.getElementById('dialogHost');
        if (!box || box.hidden) return;
        const inputs = [...box.querySelectorAll('input')].map(i => i.value);
        box.hidden = true;
        box.innerHTML = '';
        const done = this._done;
        this._done = null;
        if (done) done(value === null ? null : { value, inputs });
    },

    // ถามแล้วลงมือ: label บนปุ่มต้องบอกผลลัพธ์ ("ลบรายชื่อทั้งหมด") ไม่ใช่ "ตกลง"
    async confirm({ title, html, ok, cancel, danger }) {
        const r = await this.ask({
            title,
            html,
            buttons: [
                { label: cancel || 'ยกเลิก', value: 'cancel', cls: 'btn-secondary' },
                { label: ok, value: 'ok', cls: danger ? 'btn-danger' : 'btn-primary' }
            ]
        });
        return !!r && r.value === 'ok';
    },
    // ยืนยันด้วยการพิมพ์คำ — สำหรับงานที่กดผิดแล้วกู้ไม่ได้ (เผยแพร่ทับตารางที่เผยแพร่ไปแล้ว)
    async confirmType({ title, html, ok, cancel, word, danger }) {
        const w = word || 'ยืนยัน';
        const r = await this.ask({
            title,
            html: `${html}<label class="pa-field pa-type">พิมพ์ <b>${UI.esc(w)}</b> เพื่อยืนยันว่าตั้งใจทับจริง
                <input type="text" data-confirm-word="${UI.esc(w)}" autocomplete="off" placeholder="${UI.esc(w)}"></label>`,
            buttons: [
                { label: cancel || 'ยกเลิก', value: 'cancel', cls: 'btn-secondary' },
                { label: ok, value: 'ok', cls: danger ? 'btn-danger' : 'btn-primary', disabled: true }
            ]
        });
        return !!r && r.value === 'ok' && (r.inputs || []).some(v => String(v).trim() === w);
    },
    async notice(title, text) {
        await this.ask({ title, html: `<p class="pa-what">${text}</p>`, buttons: [{ label: 'รับทราบ', value: 'ok', cls: 'btn-primary' }] });
    },
    // คืน array ค่าที่กรอก หรือ null ถ้ายกเลิก
    async prompt({ title, fields, ok }) {
        const r = await this.ask({
            title,
            html: fields.map(f => `<label class="pa-field">${f.label}<input type="${f.type || 'text'}" value="${UI.esc(f.value || '')}"></label>`).join(''),
            buttons: [
                { label: 'ยกเลิก', value: 'cancel', cls: 'btn-secondary' },
                { label: ok, value: 'ok', cls: 'btn-primary' }
            ]
        });
        return r && r.value === 'ok' ? r.inputs : null;
    }
};
