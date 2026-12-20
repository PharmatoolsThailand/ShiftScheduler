// App: บุคลากร · วันหยุด · วันลา · เวรแชร์ · ล้างตาราง
Object.assign(App, {
    addStaff(name, role, pos) {
        const id = 's' + Date.now() + Math.floor(Math.random() * 1000);
        this.data.staff.push({ id, name: name.trim(), role: (role || '').trim(), pos: pos || this.firstPosId() });
        this.save();
        return id;
    },

    removeStaff(id) {
        this.data.staff = this.data.staff.filter(s => s.id !== id);
        // also drop this staff's assignments across all months
        Object.values(this.data.schedules).forEach(m => { delete m[id]; });
        this.save();
    },

    renameStaff(id, name, role) {
        const s = this.data.staff.find(x => x.id === id);
        if (!s) return;
        s.name = name.trim();
        if (role !== undefined) s.role = role.trim();
        this.save();
    },

    // per-person capability: which markers they may do (blocked = cannot)
    setBlockedMarker(staffId, markerId, blocked) {
        const s = this.data.staff.find(x => x.id === staffId);
        if (!s) return;
        if (!s.blockedMarkers) s.blockedMarkers = [];
        const i = s.blockedMarkers.indexOf(markerId);
        if (blocked && i < 0) s.blockedMarkers.push(markerId);
        else if (!blocked && i >= 0) s.blockedMarkers.splice(i, 1);
        this.save();
    },

    canDoMarker(s, markerId) {
        return !(s.blockedMarkers && s.blockedMarkers.includes(markerId));
    },

    // per-person day-specific ban: cannot do markerId on this day-of-week (e.g. ห้าม ด / บ วันจันทร์)
    toggleDayBan(staffId, markerId, dow, on) {
        const s = this.data.staff.find(x => x.id === staffId);
        if (!s) return;
        if (!s.dayBans) s.dayBans = {};
        const arr = s.dayBans[markerId] || [];
        const i = arr.indexOf(dow);
        if (on && i < 0) arr.push(dow);
        else if (!on && i >= 0) arr.splice(i, 1);
        if (arr.length) s.dayBans[markerId] = arr; else delete s.dayBans[markerId];
        this.save();
    },

    markerBannedOn(s, markerId, dow) {
        return !!(s.dayBans && s.dayBans[markerId] && s.dayBans[markerId].includes(dow));
    },

    // per-person "must get ≥1 of this marker per month" (e.g. บางคนต้องได้ smc 1 เวร)
    mustHaveMarker(s, markerId) {
        return !!(s.mustHave && s.mustHave.includes(markerId));
    },

    toggleMustHave(staffId, markerId, on) {
        const s = this.data.staff.find(x => x.id === staffId);
        if (!s) return;
        if (!s.mustHave) s.mustHave = [];
        const i = s.mustHave.indexOf(markerId);
        if (on && i < 0) s.mustHave.push(markerId);
        else if (!on && i >= 0) s.mustHave.splice(i, 1);
        this.save();
    },

    // ---- custom holidays (beYear -> { 'MM-DD': name }) ----
    addHoliday(year, month, day, name) {
        year = parseInt(year, 10); month = parseInt(month, 10); day = parseInt(day, 10);
        if (!year || !month || !day) return false;
        const key = String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
        if (!this.data.customHolidays) this.data.customHolidays = {};
        if (!this.data.customHolidays[year]) this.data.customHolidays[year] = {};
        this.data.customHolidays[year][key] = (name || '').trim() || 'วันหยุด';
        this.save();
        return true;
    },

    removeHoliday(year, key) {
        const y = this.data.customHolidays && this.data.customHolidays[year];
        if (!y) return;
        delete y[key];
        if (!Object.keys(y).length) delete this.data.customHolidays[year];
        this.save();
    },

    // ---- leave days per month (with priority order) ----
    getLeave(ymKey, staffId) {
        const m = this.data.leaves && this.data.leaves[ymKey];
        return (m && m[staffId]) ? m[staffId].slice() : [];
    },

    ensureLeaveOrder(ymKey) {
        if (!this.data.leaveOrder) this.data.leaveOrder = {};
        if (!this.data.leaveOrder[ymKey]) this.data.leaveOrder[ymKey] = [];
        return this.data.leaveOrder[ymKey];
    },

    // staff who have leave this month, in priority order (0 = most protected)
    getLeaveOrder(ymKey) {
        const ord = (this.data.leaveOrder && this.data.leaveOrder[ymKey]) || [];
        const lv = (this.data.leaves && this.data.leaves[ymKey]) || {};
        return ord.filter(id => lv[id] && lv[id].length);
    },

    toggleLeave(ymKey, staffId, day) {
        if (!this.data.leaves) this.data.leaves = {};
        if (!this.data.leaves[ymKey]) this.data.leaves[ymKey] = {};
        const arr = this.data.leaves[ymKey][staffId] || [];
        const i = arr.indexOf(day);
        if (i < 0) arr.push(day); else arr.splice(i, 1);
        const ord = this.ensureLeaveOrder(ymKey);
        if (arr.length) {
            this.data.leaves[ymKey][staffId] = arr;
            if (!ord.includes(staffId)) ord.push(staffId);   // new requester → lowest priority
        } else {
            delete this.data.leaves[ymKey][staffId];
            const oi = ord.indexOf(staffId); if (oi >= 0) ord.splice(oi, 1);
        }
        this.save();
    },

    moveLeavePriority(ymKey, staffId, dir) {
        const ord = this.ensureLeaveOrder(ymKey);
        const i = ord.indexOf(staffId), j = i + dir;
        if (i < 0 || j < 0 || j >= ord.length) return;
        [ord[i], ord[j]] = [ord[j], ord[i]];
        this.save();
    },

    clearLeave(ymKey, staffId) {
        if (this.data.leaves && this.data.leaves[ymKey]) delete this.data.leaves[ymKey][staffId];
        const ord = this.ensureLeaveOrder(ymKey);
        const i = ord.indexOf(staffId); if (i >= 0) ord.splice(i, 1);
        this.save();
    },

    // ---- half-month split shifts (shared by 2 positions) ----
    splitForMarker(markerId) { return (this.data.splits || []).find(sp => sp.markerId === markerId) || null; },
    // แชร์อิสระ: ไม่แบ่งครึ่งเดือน ไม่มีสลับเดือน ตัวสุ่มไม่ยุ่ง — ใช้แค่ตอนเช็คว่าเวรครบไหม (นับรวมทั้ง 2 กลุ่ม)
    splitFree(sp) { return !!sp && sp.mode === 'free'; },

    splitFlipped(ymKey, splitId) {
        return !!(this.data.splitFlip && this.data.splitFlip[ymKey] && this.data.splitFlip[ymKey][splitId]);
    },

    // which position covers this split marker on this day (respects the per-month flip)
    splitPosFor(sp, ymKey, day) {
        const flipped = this.splitFlipped(ymKey, sp.id);
        const inFirst = day <= (sp.boundary || 15);
        const first = flipped ? sp.posSecond : sp.posFirst;
        const second = flipped ? sp.posFirst : sp.posSecond;
        return inFirst ? first : second;
    },

    addSplit() {
        const id = 'sp' + Date.now() + Math.floor(Math.random() * 1000);
        if (!this.data.splits) this.data.splits = [];
        const p = this.data.positions;
        this.data.splits.push({
            id, markerId: '',
            posFirst: p[0] ? p[0].id : '',
            posSecond: p[1] ? p[1].id : (p[0] ? p[0].id : ''),
            boundary: 15,
            mode: 'half'
        });
        this.save();
        return id;
    },

    // keep the shared marker assigned to both positions so it appears in both tables
    _syncSplitMarkerPos(sp) {
        const m = this.getMarker(sp.markerId);
        if (!m) return;
        if (!m.positions) m.positions = [];
        [sp.posFirst, sp.posSecond].forEach(pid => { if (pid && !m.positions.includes(pid)) m.positions.push(pid); });
    },

    updateSplit(id, patch) {
        const sp = (this.data.splits || []).find(s => s.id === id);
        if (!sp) return;
        Object.assign(sp, patch);
        this._syncSplitMarkerPos(sp);
        this.save();
    },

    removeSplit(id) {
        this.data.splits = (this.data.splits || []).filter(s => s.id !== id);
        this.save();
    },

    toggleSplitFlip(ymKey, splitId) {
        if (!this.data.splitFlip) this.data.splitFlip = {};
        if (!this.data.splitFlip[ymKey]) this.data.splitFlip[ymKey] = {};
        this.data.splitFlip[ymKey][splitId] = !this.data.splitFlip[ymKey][splitId];
        this.save();
    },

    // remove the night-pair x sitting on the PREVIOUS month's last day (orphaned when this month is cleared/re-randomized)
    clearCrossMonthX(staffIds) {
        const prev = Schedule.shiftDate(this.data.year, this.data.month, 1, -1);
        const prevKey = this.ymKey(prev.year, prev.month);
        const xM = this.data.markers.find(m => (m.text || '').trim().toLowerCase() === 'x');
        if (!xM) return;
        staffIds.forEach(id => {
            if (this.isLockedCell(prevKey, id, prev.day)) return;   // manual pin (คู่ ด วันที่ 1) — คงไว้
            const arr = this.getCellIn(prevKey, id, prev.day);
            if (arr.includes(xM.id)) this.setCellIn(prevKey, id, prev.day, arr.filter(v => v !== xM.id));
        });
    },

    // clear the active-draft random cells for these staff (each in their position's draft store), KEEPING shared pin/pickOwn
    clearActiveDraftCells(ids) {
        const key = this.currentKey();
        ids.forEach(id => {
            const store = this.data.schedules[this.staffDraftKey(key, id)];
            if (!store || !store[id]) return;
            Object.keys(store[id]).forEach(dStr => { if (!this.sharedCell(key, id, +dStr)) delete store[id][+dStr]; });
            if (!Object.keys(store[id]).length) delete store[id];
        });
    },

    // clear this month's shifts for one position's staff only
    clearMonthPos(posId) {
        const ids = this.data.staff.filter(s => s.pos === posId).map(s => s.id);
        this.clearActiveDraftCells(ids);
        this.clearCrossMonthX(ids);
        this.save();
    },

    clearAllStaff() {
        this.data.staff = [];
        this.data.schedules = {};
        this.save();
    },
});
