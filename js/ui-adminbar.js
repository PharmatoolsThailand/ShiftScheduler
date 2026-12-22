// เครื่องมือบนแถบบนของแอดมิน: งานที่ยังไม่บันทึก · ปัญหาในตาราง · กระโดดไปกลุ่มงาน · กล่องยืนยันเผยแพร่
const AdminBar = {
    _timer: null,

    init() {
        App.onChange = () => this.schedule();
        UI.el('problemPop').addEventListener('click', e => {
            const item = e.target.closest('.prob-item');
            if (item) this.goTo(item.dataset.pos, parseInt(item.dataset.day, 10));
        });
        UI.el('groupJump').addEventListener('click', e => {
            const btn = e.target.closest('.gj-btn');
            if (btn) this.goTo(btn.dataset.pos);
        });
    },

    // สุ่ม 1 ครั้งเรียก App.save หลายร้อยรอบ → รอให้นิ่งก่อนค่อยสแกนทั้งเดือน
    schedule() {
        clearTimeout(this._timer);
        this._timer = setTimeout(() => this.render(), 150);
    },
    render() {
        if (!App.isAdmin()) return;
        this.renderSave();
        this.renderProblems();
    },

    // หลังส่งเสร็จ: คงข้อความผลลัพธ์ไว้ให้อ่าน (โดยเฉพาะตอนล้มเหลว) จนกว่าจะมีการแก้ครั้งถัดไป
    //   ต้องยกเลิกตัวหน่วงที่ App.save ตั้งไว้ก่อนส่งด้วย ไม่งั้นมันมาเขียนสถานะทับข้อความ
    settle() {
        clearTimeout(this._timer);
        this.renderDot();
        this.renderProblems();
    },

    // ---- สถานะการบันทึก ----
    renderDot() {
        const ch = SyncMark.changes(), btn = UI.el('saveSettingsBtn');
        if (btn) btn.classList.toggle('has-unsaved', !!ch && ch.labels.length > 0);
        return ch;
    },
    renderSave() {
        const el = UI.el('publishStatus');
        if (!el) return;
        const ch = this.renderDot();
        const dirty = !!ch && ch.labels.length > 0;
        if (el.classList.contains('busy')) return;   // กำลังส่งอยู่ — ข้อความ "กำลังบันทึก..." ต้องไม่ถูกทับ
        if (!ch) {
            el.textContent = '● ยังไม่ได้บันทึกขึ้นชีตจากเครื่องนี้';
            el.className = 'publish-status warn';
            el.title = 'กด "บันทึกขึ้นชีต" = งานในเครื่องนี้ทับบนชีต · ถ้าอยากได้ของบนชีตมาทำต่อ ให้กด "ดึงล่าสุด"';
        } else if (dirty) {
            el.textContent = '● ยังไม่บันทึก: ' + ch.labels.join(' · ');
            el.className = 'publish-status warn state';
            el.title = 'ยังไม่บันทึก: ' + ch.labels.join(' · ') + ' — งานนี้อยู่ในเครื่องนี้เท่านั้น กด "บันทึกขึ้นชีต" เพื่อส่งขึ้น Google Sheet';
        } else {
            const at = new Date(ch.at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
            el.textContent = `✓ ตรงกับชีต · ${at} น.`;
            el.className = 'publish-status ok state';
            el.title = 'ซิงก์ล่าสุด ' + new Date(ch.at).toLocaleString('th-TH');
        }
    },

    // ---- ปัญหาในตาราง: ใช้ตัวเช็คชุดเดียวกับแถว "ครบเวรบังคับ" ท้ายตาราง ----
    scan(posId) {
        const { year, month } = App.data;
        const list = [];
        let checked = false, missN = 0, dupN = 0;
        const days = Schedule.daysInMonth(year, month);
        for (let d = 1; d <= days; d++) {
            const miss = Schedule.requiredMissing(posId, year, month, d);
            if (miss !== null) checked = true;
            const missing = miss || [], dups = Schedule.dupDetail(posId, d);
            if (missing.length || dups.length) list.push({ day: d, missing, dups });
            missN += missing.length;
            dupN += dups.length;
        }
        return { list, checked, missN, dupN, total: missN + dupN };
    },
    // ---- เช้าขีดเส้นใต้ซ้ำ 2 เดือนติด ----
    // กติกา: เวรนี้ต้องหมุน ห้ามได้ติดกัน 2 เดือน · ตัวสุ่มกันให้แล้ว (uPrev) แต่บางเดือนเลี่ยงไม่ได้จริง ๆ จึงต้องเตือนให้แอดมินเห็น
    // ยกเว้นคนที่ได้ ด เดือนละ 1 — กติกาคู่กันบังคับให้คนกลุ่มนี้ได้เช้าขีดเส้นใต้ทุกเดือนอยู่แล้ว เตือนไปก็แก้ไม่ได้
    rotRepeats(posId) {
        const uId = Randomizer.underlineMorningId(posId);
        if (!uId) return [];
        const dId = (Randomizer.markerByText(posId, 'ด') || {}).id;
        const ym = App.currentKey(), days = Schedule.daysInMonth(App.data.year, App.data.month);
        return Schedule.staffForPos(posId).filter(s => {
            if (s.inactive) return false;
            let u = 0, n = 0;
            for (let d = 1; d <= days; d++) {
                const c = App.getCellIn(ym, s.id, d);
                if (c.includes(uId)) u++;
                if (dId && c.includes(dId)) n++;
            }
            return u > 0 && n >= 2 && App.hadMarkerLastPublished(s.id, uId);
        });
    },
    staffedPositions() {
        return App.data.positions.filter(p => Schedule.staffForPos(p.id).length);
    },
    dayLabel(day) {
        const { year, month } = App.data;
        return `${day} ${Schedule.DOW_NAMES[Schedule.dayOfWeek(year, month, day)]}`;
    },
    chip(m, cls) {
        return `<span class="mk-chip ${cls}" style="background:${m.color}" title="${UI.esc(UI.markerDesc(m))}">${UI.markerInner(m)}</span>`;
    },
    problemChips(p) {
        return p.missing.map(m => this.chip(m, 'req-mk')).join('') + p.dups.map(d => this.chip(d.m, 'req-dup')).join('');
    },

    renderProblems() {
        const wrap = UI.el('problemWrap'), jump = UI.el('groupJump');
        if (!wrap || !jump) return;
        const groups = this.staffedPositions().map(p => ({ pos: p, r: this.scan(p.id), rep: this.rotRepeats(p.id) }));
        const total = groups.reduce((n, g) => n + g.r.total + g.rep.length, 0);
        const anyChecked = groups.some(g => g.r.checked);

        wrap.hidden = !anyChecked;   // ยังไม่ได้ตั้งเวรบังคับเลย = ไม่มีอะไรให้ตรวจ ห้ามขึ้นว่าครบ
        const btn = UI.el('problemBtn');
        btn.classList.toggle('has-problem', total > 0);
        btn.innerHTML = total
            ? `${UI.ic('alert')} ปัญหา ${total} จุด`
            : `${UI.ic('check')} เวรครบ`;
        UI.el('problemPop').innerHTML = total
            ? groups.filter(g => g.r.total || g.rep.length).map(g => `
                <div class="prob-group">${UI.esc(g.pos.name)} <span>${[g.r.total ? `ขาด ${g.r.missN} · ซ้ำ ${g.r.dupN}` : '', g.rep.length ? `ขีดเส้นใต้ซ้ำ ${g.rep.length}` : ''].filter(Boolean).join(' · ')}</span></div>
                <div class="prob-list">${g.r.list.map(p => `<button class="menu-item prob-item" data-pos="${g.pos.id}" data-day="${p.day}" type="button">
                    <span>${this.dayLabel(p.day)}</span><span>${this.problemChips(p)}</span>
                </button>`).join('')}${g.rep.map(s => `<button class="menu-item prob-item" data-pos="${g.pos.id}" type="button"
                    title="เดือนก่อนก็ได้เช้าขีดเส้นใต้ — ย้ายให้คนอื่นแทน"><span>${UI.esc(s.name || '(ไม่มีชื่อ)')}</span><span class="prob-note">ขีดเส้นใต้ซ้ำเดือนก่อน</span></button>`).join('')}</div>`).join('')
            : '<div class="prob-empty">เวรบังคับครบทุกวัน และไม่มีเวรซ้ำ</div>';

        const html = groups.map(g => {
            const n = g.r.total + g.rep.length;
            return `<button class="gj-btn${n ? ' bad' : ''}" data-pos="${g.pos.id}" type="button"
            title="ไปที่ตาราง ${UI.esc(g.pos.name)}">${UI.esc(g.pos.name)}<span class="gj-badge">${n ? n : (g.r.checked ? '✓' : '')}</span></button>`;
        }).join('');
        if (jump.dataset.html !== html) { jump.innerHTML = html; jump.dataset.html = html; }
    },

    // กดจากหน้าไหนก็ได้ · ส่งวันมาด้วย = ไปที่แถวเช็คเวรของวันนั้นแล้วกะพริบทั้งคอลัมน์
    goTo(posId, day) {
        const tab = document.querySelector('.tab-btn[data-tab="schedule"]');
        if (!tab.classList.contains('active')) tab.click();
        if (day && UI.boardMode !== 'shift') UI.setBoardMode('shift');
        const block = document.querySelector(`.pos-block[data-pos="${posId}"]`);
        if (!block) return;
        if (!day) {
            const bar = document.querySelector('.app-bar').getBoundingClientRect().height;
            window.scrollTo({ top: block.getBoundingClientRect().top + window.scrollY - bar - 8, behavior: 'smooth' });
            return;
        }
        const req = block.querySelector(`.req[data-day="${day}"]`);
        if (req) req.scrollIntoView({ block: 'center', behavior: 'smooth' });
        block.querySelectorAll(`[data-day="${day}"]`).forEach(cell => {
            cell.classList.remove('gj-flash');
            void cell.offsetWidth;   // ลบแล้วใส่ใหม่ในรอบเดียวกัน animation ไม่เริ่มซ้ำ ต้องบังคับ reflow
            cell.classList.add('gj-flash');
        });
    },

    // ---- กล่องยืนยันเผยแพร่: บอกผลก่อนกด แทน confirm() ที่บอกไม่ได้ว่าอะไรจะหาย ----
    // ใช้ swapOverlay ชุดที่ดึงมาล่าสุด — เซิร์ฟเวอร์จะล้างตาม staffIds เดียวกับใน _releasePositions
    swapsAtRisk(posId) {
        if (!App.posPublished(posId)) return [];
        const ym = App.currentKey();
        const ov = (App.data.swapOverlay || {})[ym] || {};
        const pub = (App.data.publishedSchedules || {})[ym] || {};
        const norm = cells => JSON.stringify(Object.keys(cells || {}).sort().map(d => [d, (cells[d] || []).slice().sort()]).filter(x => x[1].length));
        return App.data.staff.filter(s => s.pos === posId && ov[s.id] && norm(ov[s.id]) !== norm(pub[s.id]));
    },
    // เผยแพร่ซ้ำล้างแถวแลกเฉพาะกลุ่มนี้ คนกลุ่มอื่นที่ถือเวรแชร์จากการแลกยังถือต่อ
    sharedSwapPartners(posId) {
        if (!App.posPublished(posId)) return [];
        const ym = App.currentKey();
        const ov = (App.data.swapOverlay || {})[ym] || {}, pub = (App.data.publishedSchedules || {})[ym] || {};
        const shared = (App.data.splits || []).filter(sp => sp.posFirst === posId || sp.posSecond === posId);
        const ids = shared.map(sp => sp.markerId);
        const others = shared.map(sp => (sp.posFirst === posId ? sp.posSecond : sp.posFirst));
        const has = (cells, id) => Object.values(cells || {}).filter(v => (Array.isArray(v) ? v : [v]).includes(id)).length;
        return App.data.staff.filter(s => others.includes(s.pos) && ov[s.id]
            && ids.some(id => has(ov[s.id], id) !== has(pub[s.id], id)));
    },
    async openPublish(posId) {
        const pos = App.getPosition(posId);
        if (!pos) return;
        const r = this.scan(posId), swaps = this.swapsAtRisk(posId);
        const isPub = App.posPublished(posId);
        const at = ((App.data.publishedPos || {})[App.currentKey()] || {})[posId];
        const missDays = r.list.filter(p => p.missing.length), dupDays = r.list.filter(p => p.dups.length);
        const rows = list => list.map(p => `<span class="pa-day">${this.dayLabel(p.day)} ${this.problemChips(p)}</span>`).join('');

        const parts = [];
        if (r.missN) parts.push(`<div class="pa-box bad"><b>${UI.ic('alert')} เวรบังคับขาด ${r.missN} ช่อง</b><div class="pa-days">${rows(missDays)}</div></div>`);
        if (r.dupN) parts.push(`<div class="pa-box warn"><b>${UI.ic('alert')} เวรซ้ำ ${r.dupN} จุด</b><div class="pa-days">${rows(dupDays)}</div></div>`);
        const rep = this.rotRepeats(posId);
        if (rep.length) parts.push(`<div class="pa-box warn"><b>${UI.ic('alert')} เช้าขีดเส้นใต้ซ้ำ 2 เดือนติด ${rep.length} คน</b><p>${rep.map(s => UI.esc(s.name)).join(' · ')} — เดือนก่อนก็ได้เวรนี้ (ทุกคนมีดึก 2 เวรเดือนนี้ จึงย้ายให้คนอื่นได้)</p></div>`);
        if (swaps.length) parts.push(`<div class="pa-box bad"><b>${UI.ic('alert')} การแลกเวรของ ${swaps.length} คนจะถูกล้าง</b><p>${swaps.map(s => UI.esc(s.name)).join(' · ')}</p></div>`);
        const partners = this.sharedSwapPartners(posId);
        if (partners.length) parts.push(`<div class="pa-box warn"><b>${UI.ic('alert')} เวรแชร์อาจซ้ำหลังเผยแพร่</b><p>${partners.map(s => UI.esc(s.name)).join(' · ')} อยู่กลุ่มอื่นและเคยแลกเวรแชร์ — การแลกฝั่งนั้นไม่ถูกล้าง ให้ตรวจแถวเช็คเวรหลังเผยแพร่</p></div>`);
        // เดือนที่ปิดรอบแล้ว: publishedSchedules คือ "ตารางจริงหลังแลก" ไม่ใช่ต้นฉบับ — เผยแพร่ซ้ำจะทับทิ้งและกู้จากในเว็บไม่ได้
        const closedAt = App.monthClosed();
        if (closedAt) parts.push(`<div class="pa-box bad"><b>${UI.ic('alert')} เดือนนี้ปิดรอบแล้วเมื่อ ${UI.esc(UI.fmtTime(closedAt))}</b><p>ตารางจริงหลังแลกเวรของเจ้าหน้าที่ ${Schedule.staffForPos(posId).length} คนถูกเก็บไว้แทนต้นฉบับ และประวัติการแลกย้ายเข้าคลังไปแล้ว — เผยแพร่ซ้ำจะแทนที่ด้วยร่าง ${App.activeDraftNum(posId)} ทั้งกลุ่ม และกู้คืนจากในเว็บไม่ได้</p></div>`);
        if (!r.total && r.checked) parts.push(`<div class="pa-box ok"><b>${UI.ic('check')} เวรบังคับครบทุกวัน ไม่มีเวรซ้ำ</b></div>`);

        const risky = r.missN > 0 || swaps.length > 0 || !!closedAt;
        const okLabel = closedAt ? 'ทับตารางจริงของเดือนที่ปิดรอบแล้ว'
            : r.missN ? `เผยแพร่ทั้งที่ขาด ${r.missN} ช่อง`
            : swaps.length ? `เผยแพร่และล้างการแลก ${swaps.length} คน`
            : (isPub ? 'เผยแพร่ซ้ำ' : 'เผยแพร่');

        const args = {
            title: `เผยแพร่ ${UI.esc(pos.name)} · ${UI.monthTitle()}`,
            html: `<p class="pa-what">จากร่าง ${App.activeDraftNum(posId)} · เจ้าหน้าที่ ${Schedule.staffForPos(posId).length} คนจะเห็นตารางนี้และแลกเวรได้</p>
                ${isPub ? `<p class="pa-what">ทับตารางที่เผยแพร่ไว้เมื่อ ${UI.esc(UI.fmtTime(at))}</p>` : ''}
                ${parts.join('')}
                <p class="pa-note">ร่างทั้ง 3 ยังอยู่ แก้ต่อแล้วเผยแพร่ซ้ำได้ · งานที่ยังไม่บันทึกจะถูกส่งขึ้นชีตไปพร้อมกัน</p>`,
            ok: okLabel,
            cancel: 'กลับไปแก้',
            danger: risky
        };
        // ทับของที่เผยแพร่ไปแล้ว = เจ้าหน้าที่เห็นตารางเปลี่ยนทันทีและการแลกถูกล้าง — ต้องพิมพ์ยืนยัน ไม่ใช่กดปุ่มเดียว
        const sure = isPub ? await Dialog.confirmType(args) : await Dialog.confirm(args);
        if (sure) Auth._releasePositions([posId]);
    },

    // ---- ลบบุคลากร: หายทั้งรายชื่อและเวรในร่างทุกเดือน จึงต้องบอกจำนวนก่อน ----
    draftShiftCount(staffId) {
        let n = 0;
        Object.values(App.data.schedules || {}).forEach(month => {
            Object.values((month && month[staffId]) || {}).forEach(cell => { n += Array.isArray(cell) ? cell.length : (cell ? 1 : 0); });
        });
        return n;
    },
    async confirmRemoveStaff(staffId) {
        const s = App.data.staff.find(x => x.id === staffId);
        if (!s) return;
        const n = this.draftShiftCount(staffId);
        if (n || (s.name || '').trim()) {
            const sure = await Dialog.confirm({
                title: 'ลบบุคลากร',
                html: `<p class="pa-what">ลบ <b>${UI.esc(s.name || '(ไม่มีชื่อ)')}</b> ออกจากรายชื่อ</p>
                    ${n ? `<div class="pa-box bad"><b>${UI.ic('alert')} เวรในร่างทุกเดือน ${n} เวรของคนนี้จะหายด้วย</b></div>` : ''}
                    <p class="pa-note">ถ้าแค่ไม่ให้ลงเวรเดือนนี้ ให้ติ๊ก "ไม่มีเวร" แทน — เวรเดิมยังอยู่</p>`,
                ok: n ? `ลบพร้อมเวร ${n} เวร` : 'ลบ',
                cancel: 'ไม่ลบ',
                danger: true
            });
            if (!sure) return;
        }
        Undo.mark('ลบ ' + (s.name || 'แถวเปล่า'));
        App.removeStaff(staffId);
        UI.renderStaffEditor();
        UI.renderScheduleTab();
    },

    // ---- ความยุติธรรมของเวร: ดูรายคนว่าได้เวรแต่ละประเภทกี่ครั้ง ----
    SUM_KINDS: [['morning', 'เช้า'], ['afternoon', 'บ่าย'], ['night', 'ดึก'], ['smc', 'SMC']],
    openStaffSummary(posId) {
        const pos = App.getPosition(posId);
        if (!pos) return;
        const days = Schedule.daysInMonth(App.data.year, App.data.month);
        const rows = Schedule.staffForPos(posId).map(s => {
            const n = {};
            let total = 0;
            for (let d = 1; d <= days; d++) {
                App.getCell(s.id, d).forEach(id => {
                    const m = App.getMarker(id);
                    if (!m || !m.work || App.isNoAfternoonMarker(m)) return;
                    total++;
                    const k = App.markerKind(m);
                    n[k] = (n[k] || 0) + 1;
                });
            }
            return { name: s.name, n, total };
        });
        const spread = key => {
            const v = rows.map(r => (key ? r.n[key] || 0 : r.total));
            return v.length ? Math.max(...v) - Math.min(...v) : 0;
        };
        const cols = this.SUM_KINDS;
        Dialog.ask({
            title: `สรุปเวรรายคน · ${UI.esc(pos.name)} · ${UI.monthTitle()}`,
            html: `<table class="ss-table">
                <thead><tr><th>ชื่อ</th>${cols.map(c => `<th>${c[1]}</th>`).join('')}<th>รวม</th></tr></thead>
                <tbody>${rows.map(r => `<tr><td class="nm">${UI.esc(r.name)}</td>${cols.map(c => `<td>${r.n[c[0]] || ''}</td>`).join('')}<td><b>${r.total || ''}</b></td></tr>`).join('')}</tbody>
                <tfoot><tr><td class="nm">มาก-น้อยต่างกัน</td>${cols.map(c => `<td>${spread(c[0])}</td>`).join('')}<td><b>${spread(null)}</b></td></tr></tfoot>
            </table>`,
            buttons: [{ label: 'ปิด', value: 'ok', cls: 'btn-primary' }]
        });
    }
};
