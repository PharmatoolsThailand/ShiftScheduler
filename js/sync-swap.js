// บันทึกการแลกเวรให้ "ไม่ล้มกลางทาง" — ยิงซ้ำได้ปลอดภัย · กู้เองเมื่อชนกับคนอื่น · ไม่ทิ้งงานที่ผู้ใช้ทำไว้
// ลำดับการกู้: ยิง → เน็ตสะดุดยิงใหม่เอง → admin เผยแพร่ใหม่ (stale) ก็วางงานกลับบนตารางใหม่
//              → ชนกับคนอื่น (conflict) ก็เทียบเนื้อหา (อาจบันทึกสำเร็จไปแล้ว) แล้วรวมการแก้ที่อยู่คนละวัน
// ยอมแพ้เฉพาะตอนที่ "แก้วันเดียวกันของคนเดียวกัน" ชนกันจริง — กรณีนั้นงานในเครื่องยังอยู่ ให้ผู้ใช้ตัดสินเอง
const SwapSync = {
    POST_MS: [20000, 32000, 45000],   // Apps Script ปกติตอบ 2-4 วิ — ตัดรอบแรกให้สั้น ยิงใหม่เร็วกว่ารอเส้นที่ค้าง

    // ---- เทียบตารางทั้งเดือนของคน 1 คน (ไม่สนลำดับคีย์/ช่องว่าง) ----
    norm(cells) {
        const out = {};
        Object.keys(cells || {}).forEach(d => {
            const v = cells[d], arr = Array.isArray(v) ? v : (v ? [v] : []);
            if (arr.length && !isNaN(+d)) out[+d] = arr;
        });
        return out;
    },
    key(cells) {
        const n = this.norm(cells);
        return Object.keys(n).map(Number).sort((a, b) => a - b).map(d => d + ':' + n[d].join('+')).join('|');
    },
    same(a, b) { return this.key(a) === this.key(b); },
    changedDays(a, b) {
        const na = this.norm(a), nb = this.norm(b), days = {};
        Object.keys(na).forEach(d => { days[d] = 1; });
        Object.keys(nb).forEach(d => { days[d] = 1; });
        return Object.keys(days).filter(d => (na[d] || []).join('+') !== (nb[d] || []).join('+'))
            .map(Number).sort((x, y) => x - y);
    },

    // ---- ส่ง ----
    rows(ym, includeMe) {
        const me = App.session.staffId;
        const ids = App.swapDirtyIds(ym);
        if (includeMe && ids.indexOf(me) < 0) ids.push(me);
        const board = (App.data.staffBoard || {})[ym] || {};
        const atMap = (App.data.swapAt || {})[ym] || {};
        const pubOf = (App.data.publishedPos || {})[ym] || {};
        return ids.map(id => {
            const st = App.data.staff.find(s => s.id === id);
            // แลกข้ามกลุ่ม: แต่ละแถวเทียบกับรอบเผยแพร่ของกลุ่มตัวเอง (ส่งของเราไปทุกแถว = ติด stale ทั้งชุด)
            return {
                // สำเนา: แก้ต่อระหว่างรอคำตอบได้ ต้องเทียบได้ว่าสิ่งที่ส่งไปต่างจากบนจอไหม
                staffId: id, cells: JSON.parse(JSON.stringify(board[id] || {})), baseAt: atMap[id] || 0,
                name: st ? st.name : '', pubAt: String(pubOf[st && st.pos] || '')
            };
        });
    },
    send(ym, rows) {
        const mine = App.currentStaff();
        const pubAt = String(((App.data.publishedPos || {})[ym] || {})[mine && mine.pos] || '');
        return Auth.postJson({ action: 'swap', ym, rows, byName: mine ? mine.name : '', pubAt },
            { timeouts: this.POST_MS });
    },
    fetch() { return Auth.fetchPublished().then(d => d || null, () => null); },

    // ทุกเดือนที่มีงานค้าง: สลับเดือนก่อนกดบันทึกก็ได้ · x ของดึกวันที่ 1 อยู่บนเดือนก่อน
    async push() {
        const cur = App.currentKey();
        const months = App.swapDirtyMonths().filter(ym => ym !== cur).concat(cur);
        const people = new Set();
        for (const ym of months) {
            const ids = await this.pushMonth(ym, ym === cur);
            if (ids === null) return;
            ids.forEach(id => people.add(id));
        }
        const left = App.swapDirtyMonths().length > 0;
        Auth._unsavedSwap = left || BoSync.hasDirty();
        if (left) { UI.setSwapStatus('● บันทึกแล้ว แต่มีที่แก้เพิ่มระหว่างรอ — กดบันทึกอีกครั้ง', 'warn'); return; }
        SwapUI.justAdded = {};
        UI.setSwapStatus(people.size > 1 ? `บันทึกการแลกเวรของ ${people.size} คนแล้ว ✓` : 'บันทึกการแลกเวรแล้ว ✓', 'ok');
    },

    // คืน id คนที่บันทึก · null = ล้มเหลว (แจ้งสถานะแล้ว)
    async pushMonth(ym, includeMe) {
        const all = this.rows(ym, includeMe);
        const drop = all.filter(r => !r.pubAt);   // กลุ่ม/เดือนที่ยังไม่เผยแพร่ server ปฏิเสธทั้งชุด — ไม่มีตารางให้บันทึกทับ
        if (drop.length) App.swapSettle(ym, drop, []);
        let rows = all.filter(r => r.pubAt);
        if (!rows.length) return [];
        let json = await this.send(ym, rows);

        // เน็ต/ฝั่ง Google สะดุด (ไม่ใช่การปฏิเสธ) → ลองใหม่ให้เลย · ยิงซ้ำไม่ทำข้อมูลเพี้ยน เพราะเนื้อหาเหมือนเดิม
        if (!json.ok && !json.code) {
            UI.setSwapStatus('เน็ตสะดุด — กำลังลองบันทึกใหม่ให้อัตโนมัติ...', 'warn');
            await Auth._delay(1200);
            json = await this.send(ym, rows);
        }
        if (!json.ok && json.code === 'stale') {
            const r = await this.rebase(ym, rows);
            if (r.msg) { this.fail(r.msg, r.lost); return null; }
            if (r.rows) { rows = r.rows; json = await this.send(ym, rows); }
        }
        if (!json.ok && json.code === 'conflict') {
            const r = await this.merge(ym, rows);
            if (r.saved) return this.done(ym, rows, r.at);
            if (r.msg) { this.fail(r.msg); return null; }
            if (r.rows) { rows = r.rows; json = await this.send(ym, rows); }
        }
        if (json.ok) return this.done(ym, rows, Date.parse(json.at || '') || Date.now());
        this.fail('บันทึกไม่สำเร็จ: ' + json.error + (json.code ? '' : ' — กดบันทึกอีกครั้ง') + this.hint(rows, json));
        return null;
    },

    // แลกข้ามกลุ่มแล้วยังติด stale ซ้ำ = backend ยังเป็นเวอร์ชันก่อน (เทียบรอบเผยแพร่ด้วยค่าเดียว)
    hint(rows, json) {
        if (json.code !== 'stale') return '';
        const seen = {};
        rows.forEach(r => { seen[r.pubAt] = 1; });
        return Object.keys(seen).length > 1
            ? ' — การแลกนี้ข้ามกลุ่ม ถ้าขึ้นซ้ำให้แจ้งผู้ดูแลอัปเดตเซิร์ฟเวอร์ (เวรยังไม่ถูกเปลี่ยน)'
            : '';
    },

    fail(msg, lost) {
        Auth._unsavedSwap = !lost;   // งานยังอยู่ในเครื่อง = กดบันทึกซ้ำได้ · lost = โหลดตารางใหม่ทับไปแล้ว
        UI.setSwapStatus(msg, 'err');
    },
    done(ym, rows, wrote) {
        const root = App.data.swapAt || (App.data.swapAt = {});
        const m = root[ym] || (root[ym] = {});
        rows.forEach(r => { m[r.staffId] = wrote; });   // เวลาที่ชีตเขียนจริง = baseAt ครั้งต่อไป
        const board = (App.data.staffBoard || {})[ym] || {};
        const changed = rows.filter(r => !this.same(board[r.staffId], r.cells)).map(r => r.staffId);
        App.swapSettle(ym, rows, changed);
        return rows.map(r => r.staffId);
    },

    // ---- รับข้อมูลใหม่จากชีตโดยไม่ทิ้งงานที่ยังไม่บันทึก ----
    // loadFrom สร้างตารางบุคลากรใหม่และล้างรายการค้างทั้งหมด จึงต้องเก็บก่อนแล้ววางกลับ
    dirtySnapshot() {
        const pub = App.data.publishedSchedules || {}, board = App.data.staffBoard || {};
        const out = [];
        App.swapDirtyMonths().forEach(ym => App.swapDirtyIds(ym).forEach(id => {
            out.push({
                ym, id,
                cells: JSON.parse(JSON.stringify((board[ym] || {})[id] || {})),
                base: JSON.parse(JSON.stringify(App.swapBaseOf(ym, id) || (pub[ym] || {})[id] || {})),
                pub: JSON.parse(JSON.stringify((pub[ym] || {})[id] || {}))
            });
        }));
        return out;
    },
    // วางเฉพาะวันที่เราแก้ลงบนตารางล่าสุด · ต้นฉบับเปลี่ยน (เผยแพร่ใหม่) หรือวันนั้นมีคนแลกไปก่อน = ไม่วางทับ แจ้งจำนวนกลับ
    reapply(list, data) {
        const res = { kept: 0, lost: 0, clash: 0 };
        list.forEach(x => {
            const newPub = ((data.publishedSchedules || {})[x.ym] || {})[x.id] || {};
            if (!this.same(x.pub, newPub)) { res.lost++; return; }
            const ov = (data.swapOverlay || {})[x.ym] || {};
            const srv = (x.id in ov) ? (ov[x.id] || {}) : newPub;
            if (this.same(srv, x.cells)) return;
            const mine = this.changedDays(x.base, x.cells), theirs = this.changedDays(x.base, srv);
            const merged = this.norm(srv), mineN = this.norm(x.cells);
            mine.forEach(d => {
                if (theirs.indexOf(d) >= 0) { res.clash++; return; }
                if (mineN[d]) merged[d] = mineN[d]; else delete merged[d];
            });
            App.putSwapCells(x.ym, x.id, merged);
            res.kept++;
        });
        return res;
    },
    loadKeepingOthers(data, ym) {
        const others = this.dirtySnapshot().filter(x => x.ym !== ym);
        App.loadFrom(data);
        this.reapply(others, data);
    },

    // ---- admin เผยแพร่ใหม่ระหว่างที่เราแก้ ----
    // ต้นฉบับของคนที่เกี่ยวข้องยังเหมือนเดิม = การแลกที่ทำไว้ยังใช้ได้ → วางกลับบนตารางใหม่แล้วส่งอีกครั้ง
    async rebase(ym, rows) {
        const data = await this.fetch();
        if (!data) return {};
        const oldPub = (App.data.publishedSchedules || {})[ym] || {};
        const newPub = (data.publishedSchedules || {})[ym] || {};
        const moved = rows.filter(r => !this.same(oldPub[r.staffId], newPub[r.staffId]));
        const keep = rows.map(r => ({ id: r.staffId, cells: r.cells }));
        this.loadKeepingOthers(data, ym);
        if (moved.length) {
            UI.render();
            return {
                lost: true,
                msg: 'Admin เผยแพร่ตารางใหม่ (เวรของ ' + moved.map(r => r.name).join(', ')
                    + ' เปลี่ยน) — โหลดตารางใหม่ให้แล้ว กรุณาแลกเวรอีกครั้ง'
            };
        }
        keep.forEach(k => App.putSwapCells(ym, k.id, k.cells));
        UI.render();
        return { rows: this.rows(ym) };
    },

    // ---- มีคนบันทึกคนเดียวกันไปก่อนเรา ----
    // เนื้อหาตรงกับชีตแล้ว = ที่จริงบันทึกสำเร็จไปแล้ว (คำตอบหายกลางทาง/ยิงซ้ำ) → ไม่ต้องทำอะไร
    // ไม่ตรง → เอาเฉพาะ "วันที่เราแก้" ไปวางบนตารางล่าสุดของชีต · ชนวันเดียวกันถึงจะยอมแพ้
    async merge(ym, rows) {
        const data = await this.fetch();
        if (!data) return {};
        const ov = (data.swapOverlay || {})[ym] || {};
        const srvPub = (data.publishedSchedules || {})[ym] || {};
        const srvOf = sid => (sid in ov) ? (ov[sid] || {}) : (srvPub[sid] || {});

        if (rows.every(r => this.same(srvOf(r.staffId), r.cells))) {
            const at = (data.swapAt || {})[ym] || {};
            const wrote = rows.reduce((mx, r) => Math.max(mx, at[r.staffId] || 0), 0);
            this.loadKeepingOthers(data, ym);
            UI.render();
            return { saved: true, at: wrote || Date.now() };
        }

        const plan = [];
        for (let i = 0; i < rows.length; i++) {
            const r = rows[i], srv = srvOf(r.staffId);
            if (this.same(srv, r.cells)) { plan.push({ id: r.staffId, cells: srv }); continue; }
            const base = App.swapBaseOf(ym, r.staffId);
            if (!base) return { msg: `มีคนแลกเวรของ "${r.name}" ไปก่อนหน้า — กด ⟳ ดึงล่าสุด แล้วแลกอีกครั้ง` };
            const mine = this.changedDays(base, r.cells);
            const theirs = this.changedDays(base, srv);
            const clash = mine.filter(d => theirs.indexOf(d) >= 0);
            if (clash.length) return {
                msg: `มีคนแลกเวรของ "${r.name}" วันที่ ${clash.join(', ')} ไปก่อนหน้า`
                    + ' — งานที่ทำไว้ยังอยู่ในเครื่อง กด ⟳ ดึงล่าสุดแล้วแลกวันนั้นใหม่'
            };
            const merged = this.norm(srv), mineN = this.norm(r.cells);
            mine.forEach(d => { if (mineN[d]) merged[d] = mineN[d]; else delete merged[d]; });
            plan.push({ id: r.staffId, cells: merged });
        }
        this.loadKeepingOthers(data, ym);
        plan.forEach(p => App.putSwapCells(ym, p.id, p.cells));
        UI.render();
        return { rows: this.rows(ym) };
    }
};
