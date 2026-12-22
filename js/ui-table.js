// UI: วาดการ์ดกลุ่มงานและตารางเวร
Object.assign(UI, {
    // บรรทัดสถานะใต้ชื่อกลุ่ม — บอกตรง ๆ ว่าเจ้าหน้าที่เห็นตารางนี้แล้วหรือยัง
    // ป้ายสถานะสั้นเหมือนกันทุกบทบาท — วันที่สั้น เวลาเต็มอยู่ใน tooltip (ยาวกว่านี้จะตกไปอีกบรรทัดบนมือถือ)
    posStatus(pos) {
        const at = ((App.data.publishedPos && App.data.publishedPos[App.currentKey()]) || {})[pos.id];
        if (App.posPublished(pos.id)) {
            const day = this.fmtDay(at), when = this.fmtTime(at);
            const dn = App.isStaff() ? 0 : App.publishedDraftNum(pos.id);
            const note = App.isStaff() ? ''
                : (dn ? ` · จากร่าง ${dn}` : '') + ' · เจ้าหน้าที่เห็นตารางนี้และแลกเวรได้';
            return `<span class="pos-state ok" title="เผยแพร่เมื่อ ${this.esc(when)}${note}">${this.ic('check')} เผยแพร่${day ? ' ' + day : ''}</span>`;
        }
        return `<span class="pos-state draft" title="${App.isStaff() ? 'ยังแลกเวรไม่ได้' : 'ยังไม่เผยแพร่ — เจ้าหน้าที่ยังไม่เห็นตารางนี้'}">● ฉบับร่าง</span>`;
    },

    posBlock(pos) {
        const staff = Schedule.staffForPos(pos.id);
        const markers = Schedule.markersForPos(pos.id);
        const orig = App.isStaff() && !!this.origPos[pos.id];   // สลับดูต้นฉบับเฉพาะกลุ่มนี้
        let body;
        if (!staff.length) body = `<p class="pos-empty">ยังไม่มีรายชื่อในกลุ่มงานนี้ — เพิ่มที่แท็บ “บุคลากร”</p>`;
        else if (orig) {                                        // อ่านจาก publishedSchedules แล้วปิดทันที กันหลุดไปโดนส่วนอื่น
            App.viewPublished = true;
            try { body = this.buildScheduleTable(pos.id, staff); }
            finally { App.viewPublished = false; }
        } else body = this.buildScheduleTable(pos.id, staff);
        return `<div class="content-box pos-block${orig ? ' board-orig' : ''}" data-pos="${pos.id}">
            <div class="pos-inner">
                <div class="pos-head">
                    <h2>${this.esc(pos.name)} <span class="pos-sub">${this.monthTitle()}</span></h2>
                    <span class="pos-status pos-status-top no-print">${this.posStatus(pos)}</span>
                    <div class="pos-actions no-print">
                        ${App.isStaff() ? `<button class="pos-orig${orig ? ' active' : ''}" data-pos="${pos.id}" type="button"
                            title="สลับดูตารางที่เผยแพร่ ก่อนมีการแลกเวร"><span class="btn-ic">${this.ic('eye')}</span> ตารางต้นฉบับ</button>
                        <button class="pos-hist menu-btn" data-pos="${pos.id}" type="button" title="ประวัติการแลกเวรเดือนนี้"><span class="btn-ic">${this.ic('clock')}</span> ประวัติการแลกเวร</button>
                        <button class="pos-print menu-btn" data-pos="${pos.id}" type="button" title="พิมพ์ตารางนี้"><span class="btn-ic">${this.ic('print')}</span> พิมพ์ตาราง</button>` : ''}
                        <div class="draft-tabs admin-only" title="สุ่มเปรียบเทียบ 3 ร่างของกลุ่มงานนี้ (วันลา+เวรที่ปักหมุด ใช้ร่วมทุกร่าง)">
                            ${[1, 2, 3].map(n => {
            const isPub = App.publishedDraftNum(pos.id) === n;
            return `<button class="draft-tab${App.activeDraftNum(pos.id) === n ? ' active' : ''}${isPub ? ' is-pub' : ''}" data-pos="${pos.id}" data-draft="${n}" type="button"${isPub ? ' title="ร่างนี้คือตารางที่เผยแพร่อยู่"' : ''}>ร่าง ${n}</button>`;
        }).join('')}
                        </div>
                        <button class="pos-random btn-primary admin-only" data-pos="${pos.id}" type="button">${this.ic('random')} สุ่มเวร</button>
                        <button class="pos-publish admin-only${App.posPublished(pos.id) ? ' is-pub' : ''}" data-pos="${pos.id}" type="button" title="${App.posPublished(pos.id) ? 'กดเพื่อเผยแพร่ซ้ำ (ทับของเดิม)' : 'เผยแพร่กลุ่มนี้ให้เจ้าหน้าที่ดู'}">${App.posPublished(pos.id) ? this.ic('check') + ' เผยแพร่แล้ว' : this.ic('globe') + ' เผยแพร่'}</button>
                        <div class="menu-wrap admin-only">
                            <button class="menu-btn pos-menu-btn" type="button" title="เพิ่มเติม">⋯</button>
                            <div class="menu-pop" hidden>
                                <button class="menu-item pos-summary" data-pos="${pos.id}" type="button">${this.ic('user')} สรุปเวรรายคน</button>
                                <button class="menu-item pos-print" data-pos="${pos.id}" type="button">${this.ic('print')} พิมพ์ตารางนี้</button>
                                ${App.isAdmin() ? `${App.posPublished(pos.id) ? `<button class="menu-item pos-unpublish" data-pos="${pos.id}" type="button">${this.ic('undo')} ยกเลิกเผยแพร่ (เจ้าหน้าที่จะไม่เห็น)</button>` : ''}
                                <button class="menu-item danger pos-clear" data-pos="${pos.id}" type="button">${this.ic('trash')} ล้างเวรทั้งกลุ่มนี้</button>` : ''}
                            </div>
                        </div>
                    </div>
                </div>
                ${body}
                <div class="legend-bar no-print">
                    <span class="legend-label">เครื่องหมาย:</span>
                    <div class="legend">${this.buildLegend(markers)}</div>
                </div>
            </div>
        </div>`;
    },

    buildLegend(markers) {
        if (!markers.length)
            return `<span class="muted-note">ยังไม่มีเครื่องหมายของกลุ่มงานนี้ — เพิ่มที่แท็บ “ตั้งค่าเวร”</span>`;
        return markers.map(m =>
            `<span class="legend-item" title="${this.esc(this.markerDesc(m))}"><span class="mk-chip" style="background:${m.color}">${this.markerInner(m)}</span>${m.label ? `<span class="legend-text">${this.esc(m.label)}</span>` : ''}</span>`
        ).join('');
    },


    buildScheduleTable(posId, staff) {
        const { year, month } = App.data;
        const days = Schedule.daysInMonth(year, month);
        return `<div class="table-scroll"><table class="schedule-table" data-pos="${posId}">
            ${this.buildHead(year, month, days)}
            ${this.buildBody(year, month, days, staff)}
            ${this.buildFoot(posId, year, month, days)}
        </table></div>`;
    },

    buildHead(year, month, days) {
        let dayCols = '';
        for (let d = 1; d <= days; d++) {
            const hol = Holidays.get(year, month, d);
            const we = Schedule.isWeekend(year, month, d) ? ' weekend' : '';
            const hc = hol ? ' holiday' : '';
            const dow = Schedule.DOW_NAMES[Schedule.dayOfWeek(year, month, d)];
            const title = hol ? ` title="${this.esc(hol)}"` : (App.isAdmin() ? ' title="คลิกเพื่อเพิ่มวันหยุด"' : '');
            dayCols += `<th class="day-col${we}${hc}" data-day="${d}"${title}><span class="dnum">${d}</span><span class="dow">${dow}</span></th>`;
        }
        return `<thead><tr>
            <th class="staff-col">บุคลากร</th>
            ${dayCols}
            <th class="sum-col total-col">รวม</th>
        </tr></thead>`;
    },

    buildBody(year, month, days, staff) {
        const rows = staff.map(s => {
            let cells = '';
            for (let d = 1; d <= days; d++) {
                cells += this.cellHtml(s.id, d, year, month);
            }
            const sm = Schedule.staffSummary(s.id);
            const rot = this.rotInfo(s.pos);
            const warn = (rot && rot.set.has(s.id)) ? `<span class="staff-warn" title="${this.esc(this.ROT_TIP)}">${this.ic('alert')}</span>` : '';
            const role = s.role ? `<span class="staff-role">${this.esc(s.role)}</span>` : '';
            const mine = App.isStaff() && s.id === App.session.staffId;
            const rowCls = [s.inactive ? 'staff-off' : '', mine ? 'row-mine' : '', (App.isStaff() && !mine) ? 'row-locked' : '']
                .filter(Boolean).join(' ');
            return `<tr data-staff="${s.id}"${rowCls ? ` class="${rowCls}"` : ''}>
                <td class="staff-col"><span class="staff-name" title="${this.esc(s.name)}">${this.esc(s.name)}</span>${warn}${role}</td>
                ${cells}
                <td class="sum-col total-col"><b>${sm._work || ''}</b></td>
            </tr>`;
        }).join('');
        return `<tbody>${rows}</tbody>`;
    },

    cellHtml(staffId, day, year, month) {
        const we = Schedule.isWeekend(year, month, day) ? ' weekend' : '';
        const hc = Holidays.get(year, month, day) ? ' holiday' : '';
        const lv = App.getLeave(App.currentKey(), staffId).includes(day) ? ' on-leave' : '';
        const lk = (App.isAdmin() && App.isLockedCell(App.currentKey(), staffId, day)) ? ' pinned' : '';
        return `<td class="cell${we}${hc}${lv}${lk}" tabindex="-1" data-staff="${staffId}" data-day="${day}">${this.cellInner(staffId, day)}</td>`;
    },

    // ลำดับเครื่องหมายในช่อง เรียงซ้าย→ขวาตามเวลาขึ้นเวร:
    // ด (00-08 น.) → เช้า/กลางวัน → บ่าย → x (กันเวรของดึกคืนถัดไป) · ใช้ทั้งตารางบนเว็บและใบพิมพ์
    sortMarkIds(ids, cat) {
        const key = id => {
            const m = App.getMarker(id);
            if (!m) return 3;
            if (App.isNoAfternoonMarker(m)) return 5;   // x → ขวาสุด
            const f = App.slotFlags(m, cat);
            if (f.night) return 0;                        // ด → ซ้ายสุด
            if (f.morning) return 1;                      // เช้า/กลางวัน (smc เสาร์-อาทิตย์)
            if (f.afternoon) return 2;                    // บ่าย (smc วันธรรมดา)
            return 3;
        };
        return ids.slice().sort((a, b) => key(a) - key(b));
    },

    // คนที่ได้ ช-ขีดเส้นใต้ ซ้ำจากเดือนก่อน — ต้องสแกนทั้งเดือนรายคน จึงคิดครั้งเดียวต่อการวาด 1 รอบ
    // (หน้าสรุปเวรไม่ได้โหลด randomizer/adminbar · โหมดดูต้นฉบับไม่ใช่ร่างที่กำลังแก้ → ไม่ต้องเตือน)
    _rotMemo: null,
    rotClear() { this._rotMemo = null; },
    rotInfo(posId) {
        if (!posId || !App.isAdmin() || App.viewPublished) return null;
        if (typeof AdminBar === 'undefined' || typeof Randomizer === 'undefined') return null;
        const memo = this._rotMemo || (this._rotMemo = {});
        const key = posId + '|' + App.currentKey();
        if (!memo[key]) memo[key] = { set: new Set(this.rotNames(posId)), u: Randomizer.underlineMorningId(posId) };
        return memo[key];
    },
    rotNames(posId) { return AdminBar.rotRepeats(posId).map(s => s.id); },
    ROT_TIP: 'เดือนก่อนก็ได้ ช ขีดเส้นใต้ — กติกาคือห้ามได้ติดกัน 2 เดือน ควรย้ายให้คนอื่น',

    cellInner(staffId, day) {
        const ids = App.getCell(staffId, day);
        if (!ids.length) return '';
        const staff = App.data.staff.find(s => s.id === staffId);
        const dupBy = {};
        if (staff) Schedule.dupDetail(staff.pos, day).forEach(d => { dupBy[d.m.id] = d; });
        const rot = this.rotInfo(staff ? staff.pos : null);
        const isRot = !!(rot && rot.u && rot.set.has(staffId));
        const cat = Schedule.dayCategory(App.data.year, App.data.month, day);
        const chips = this.sortMarkIds(ids, cat).map(id => {
            const m = App.getMarker(id);
            if (!m) return '';
            const d = dupBy[id], r = !d && isRot && id === rot.u;
            const tip = d ? this.dupTitle(d) : (r ? this.ROT_TIP : '');
            return `<span class="mk-chip${d ? ' dup' : ''}${r ? ' rot' : ''}" style="background:${m.color}"${tip ? ` title="${this.esc(tip)}"` : ''}>${this.markerInner(m)}</span>`;
        }).join('');
        return `<span class="cell-fit">${chips}</span>`;   // wrap เสมอ: ไม่พอดีช่อง → พับ 2 แถว · พอดี → แถวเดียว
    },

    // เวรหลายตัวจะ wrap เป็น 2 แถวเอง (flex-wrap + ช่องสูง auto) — fit นี้ย่อเฉพาะกรณี chip เดียวกว้างเกินช่องจริง ๆ
    fitCells(scope) {
        const root = scope || this.el('scheduleContainer');
        if (!root) return;
        const fits = Array.prototype.slice.call(root.querySelectorAll('.cell-fit'));
        if (!fits.length) return;
        fits.forEach(f => { f.style.transform = ''; });               // reset to natural size
        const scales = fits.map(f => {                                // batch READ (single layout)
            const avail = f.parentElement.clientWidth - 2, w = f.scrollWidth;
            return (w > avail + 3 && avail > 0) ? Math.max(0.4, avail / w) : 1;   // +3 กัน wrap พอดีช่องแล้วโดนย่อจิ๋ว
        });
        fits.forEach((f, i) => { if (scales[i] < 1) f.style.transform = `scale(${scales[i].toFixed(3)})`; });   // batch WRITE
    },

    buildFoot(posId, year, month, days) {
        let covCells = '', reqCells = '';
        for (let d = 1; d <= days; d++) {
            const we = Schedule.isWeekend(year, month, d) ? ' weekend' : '';
            const hc = Holidays.get(year, month, d) ? ' holiday' : '';
            covCells += `<td class="cov${we}${hc}" data-day="${d}">${Schedule.dayShiftsPos(posId, d) || ''}</td>`;
            const st = this.reqState(posId, d);
            reqCells += `<td class="${st.cls}${we}${hc}" data-day="${d}"${st.title ? ` title="${this.esc(st.title)}"` : ''}>${st.txt}</td>`;
        }
        return `<tfoot>
            <tr class="cov-row">
                <td class="staff-col cov-head">รวมเวร/วัน</td>
                ${covCells}
                <td class="sum-col total-col"></td>
            </tr>
            <tr class="req-row no-print">
                <td class="staff-col cov-head">ครบเวรบังคับ</td>
                ${reqCells}
                <td class="sum-col total-col"></td>
            </tr>
        </tfoot>`;
    },

    // ชื่อเวรแบบอ่านออก: text + deco (บ สี่เหลี่ยม / ช วงกลม / ช ขีดเส้นใต้) — กันสับสน deco variant ที่ text ซ้ำกัน
    markerDesc(m) {
        if (!m) return '?';
        const deco = { circle: ' วงกลม', box: ' สี่เหลี่ยม', underline: ' ขีดเส้นใต้' }[m.deco] || '';
        return (m.text || '').trim() + deco;
    },

    // ✓ = ครบ · ขาด = โชว์ "สัญลักษณ์เวรที่ขาด" จริง (chip + deco) · ว่าง = วันนี้ไม่ได้ตั้งบังคับ
    // ชื่อคนที่ถือเวรซ้ำ — ซ้ำข้ามกลุ่มบอกชื่อกลุ่มกำกับ (ไม่งั้นหาไม่เจอว่าอีกคนอยู่กลุ่มไหน)
    dupTitle(d) {
        const who = d.who.map(w => {
            const p = d.cross ? App.getPosition(w.pos) : null;
            return w.name + (p ? ` (${p.name})` : '');
        }).join(' · ');
        return (d.cross ? 'เวรซ้ำข้ามกลุ่ม: ' : 'เวรซ้ำในวันนี้: ') + who;
    },

    reqState(posId, day) {
        const { year, month } = App.data;
        const miss = Schedule.requiredMissing(posId, year, month, day);   // null = วันนี้ไม่มีเวรบังคับ
        const missing = miss || [];
        const dups = Schedule.dupDetail(posId, day);
        if (!missing.length && !dups.length) {
            return miss === null ? { cls: 'req', txt: '', title: '' }
                : { cls: 'req ok', txt: '✓', title: 'ครบเวรบังคับ' };
        }
        const chip = (m, cls) => `<span class="mk-chip ${cls}" style="background:${m.color}">${this.markerInner(m)}</span>`;
        const txt = missing.map(m => chip(m, 'req-mk')).join('') + dups.map(d => chip(d.m, 'req-dup')).join('');
        const title = [
            missing.length ? 'ขาด: ' + missing.map(m => this.markerDesc(m)).join(' · ') : '',
            dups.length ? dups.map(d => this.markerDesc(d.m) + ' → ' + this.dupTitle(d)).join(' · ') : ''
        ].filter(Boolean).join('  ·  ');
        return { cls: 'req ' + (missing.length ? 'bad' : 'warn'), txt: `<span class="req-miss">${txt}</span>`, title };
    },

    setReqCell(table, posId, day) {
        const td = table.querySelector(`.req[data-day="${day}"]`);
        if (!td) return;
        const st = this.reqState(posId, day);
        const keep = td.className.match(/\b(weekend|holiday)\b/g) || [];
        td.className = (st.cls + ' ' + keep.join(' ')).trim();
        td.innerHTML = st.txt;   // st.txt เป็น HTML (chip สัญลักษณ์เวรที่ขาด)
        if (st.title) td.setAttribute('title', st.title); else td.removeAttribute('title');
    },
});
