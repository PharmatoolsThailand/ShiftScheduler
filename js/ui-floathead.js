// หัวคอลัมน์วันที่แบบลอย (ใช้เฉพาะจอแคบ)
// ทำไมต้องโคลน: จอแคบ ตารางกว้างเกินจอ จึงต้องมีกรอบเลื่อนซ้าย-ขวา — กรอบนั้นกลายเป็นพื้นที่เลื่อนของ sticky
// ทำให้ thead เกาะ "หน้าเว็บ" ไม่ได้ · จะล็อกหัวได้ต้องให้กรอบเลื่อนแนวตั้งด้วย ซึ่งทำให้เกิดแถบเลื่อนในตาราง
// → โคลนเฉพาะแถวหัวมาวางลอยใต้แถบเมนู แล้วเลื่อนแนวนอนตามตารางจริง (ตารางยังยาวเต็ม ไม่มีแถบเลื่อนแนวตั้ง)
const FloatHead = {
    MAX_W: 1099,   // ต่ำกว่า 1100 = กรอบตารางเลื่อนซ้าย-ขวาได้ → sticky ใช้ไม่ได้ ต้องโคลน (ตรงกับ media query ของ .table-scroll)
    items: [],

    on() { return window.innerWidth <= this.MAX_W; },

    clear() {
        this.items.forEach(it => it.wrap.remove());
        this.items = [];
    },

    build() {
        this.clear();
        if (!this.on()) return;
        document.querySelectorAll('.pos-block .table-scroll').forEach(box => {
            const table = box.querySelector('table.schedule-table');
            const head = table && table.querySelector('thead');
            if (!head) return;
            const wrap = document.createElement('div');
            wrap.className = 'float-head no-print';
            wrap.hidden = true;
            const clone = table.cloneNode(false);
            clone.appendChild(head.cloneNode(true));
            wrap.appendChild(clone);
            document.body.appendChild(wrap);
            this.items.push({ box, table, head, clone, wrap, w: 0, block: box.closest('.pos-block') });
        });
        this.update();
    },

    // table-layout:fixed แจกพื้นที่ที่เหลือให้ทุกคอลัมน์ ทำให้โคลนได้ความกว้างไม่เท่าตารางจริง
    // (เคยเพี้ยน: คอลัมน์ชื่อจริง 148px โคลนได้ 103px → ทุกคอลัมน์เลื่อนตามกันหมด) → คัดลอกความกว้างจริงมาใส่ตรง ๆ
    syncCols(it) {
        const real = it.head.querySelectorAll('tr:first-child > th');
        const copy = it.clone.querySelectorAll('tr:first-child > th');
        for (let i = 0; i < copy.length && i < real.length; i++) {
            copy[i].style.width = real[i].getBoundingClientRect().width + 'px';
        }
        it.clone.style.width = it.table.offsetWidth + 'px';
        it.w = it.table.offsetWidth;
    },

    place(it) {
        if (!this.on()) { it.wrap.hidden = true; return; }
        const barH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--appbar-h')) || 0;
        // หัวการ์ดเกาะใต้แถบเมนูอยู่ → หัวคอลัมน์วันที่ต้องลอยต่อจากนั้น ไม่ใช่ชิดแถบเมนู
        const ph = it.block && it.block.querySelector('.pos-head');
        const offs = barH + (ph && getComputedStyle(ph).position === 'sticky' ? ph.getBoundingClientRect().height : 0);
        const hr = it.head.getBoundingClientRect(), tr = it.table.getBoundingClientRect();
        // โชว์เฉพาะตอนหัวจริงเลื่อนพ้นหัวการ์ดไปแล้ว และตารางยังไม่หมด
        const show = hr.top < offs && tr.bottom > offs + hr.height;
        it.wrap.hidden = !show;
        if (!show) return;
        if (it.w !== it.table.offsetWidth) this.syncCols(it);
        const br = it.box.getBoundingClientRect();
        it.wrap.style.cssText = `top:${offs}px; left:${br.left}px; width:${br.width}px; height:${hr.height}px;`;
        it.wrap.scrollLeft = it.box.scrollLeft;   // ใช้ scrollLeft ไม่ใช่ transform — คอลัมน์ชื่อ (sticky left) จะได้ยังล็อกอยู่
    },

    update() { this.items.forEach(it => this.place(it)); },

    init() {
        // capture: ดักทั้งการเลื่อนหน้าเว็บ และการเลื่อนซ้าย-ขวาในกรอบตาราง (scroll ไม่ bubble แต่ captured ได้)
        window.addEventListener('scroll', () => this.update(), { passive: true, capture: true });
        window.addEventListener('resize', () => { UI.syncPosHeadHeight(); this.build(); });
    }
};
