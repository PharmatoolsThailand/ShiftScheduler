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
    rows(ym) {
        const me = App.session.staffId;
        const ids = App.swapDirtyIds(ym);
        if (ids.indexOf(me) < 0) ids.push(me);
        const board = (App.data.staffBoard || {})[ym] || {};
        const atMap = (App.data.swapAt || {})[ym] || {};
        const pubOf = (App.data.publishedPos || {})[ym] || {};
        return ids.map(id => {
            const st = App.data.staff.find(s => s.id === id);
            // แลกข้ามกลุ่ม: แต่ละแถวเทียบกับรอบเผยแพร่ของกลุ่มตัวเอง (ส่งของเราไปทุกแถว = ติด stale ทั้งชุด)
            return {
                staffId: id, cells: board[id] || {}, baseAt: atMap[id] || 0,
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

    async push() {
        const ym = App.currentKey();
        let rows = this.rows(ym);
        if (!rows.length) return;
        let json = await this.send(ym, rows);

        // เน็ต/ฝั่ง Google สะดุด (ไม่ใช่การปฏิเสธ) → ลองใหม่ให้เลย · ยิงซ้ำไม่ทำข้อมูลเพี้ยน เพราะเนื้อหาเหมือนเดิม
        if (!json.ok && !json.code) {
            UI.setSwapStatus('เน็ตสะดุด — กำลังลองบันทึกใหม่ให้อัตโนมัติ...', 'warn');
            await Auth._delay(1200);
            json = await this.send(ym, rows);
        }
        if (!json.ok && json.code === 'stale') {
            const r = await this.rebase(ym, rows);
            if (r.msg) return this.fail(r.msg, r.lost);
            if (r.rows) { rows = r.rows; json = await this.send(ym, rows); }
        }
        if (!json.ok && json.code === 'conflict') {
            const r = await this.merge(ym, rows);
            if (r.saved) return this.done(ym, rows, r.at);
            if (r.msg) return this.fail(r.msg);
            if (r.rows) { rows = r.rows; json = await this.send(ym, rows); }
        }
        if (json.ok) return this.done(ym, rows, Date.parse(json.at || '') || Date.now());
        this.fail('บันทึกไม่สำเร็จ: ' + json.error + (json.code ? '' : ' — กดบันทึกอีกครั้ง') + this.hint(rows, json));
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
        Auth._unsavedSwap = false;
        App.swapDirtyClear(ym);
        App.swapBaseClear(ym);
        SwapUI.justAdded = {};
        UI.setSwapStatus(rows.length > 1 ? `บันทึกการแลกเวรของ ${rows.length} คนแล้ว ✓` : 'บันทึกการแลกเวรแล้ว ✓', 'ok');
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
        App.loadFrom(data);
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
            App.loadFrom(data);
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
        App.loadFrom(data);
        plan.forEach(p => App.putSwapCells(ym, p.id, p.cells));
        UI.render();
        return { rows: this.rows(ym) };
    }
};
