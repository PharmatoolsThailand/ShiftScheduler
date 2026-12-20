// App: กติกาการสุ่มรายกลุ่มงาน — เก็บเฉพาะค่าที่ต่างจากค่าเริ่มต้นใน position.rand
//   กลุ่มที่ไม่เคยตั้งใช้ค่าเริ่มต้นชุดเดิมของระบบ และข้อมูลอยู่ในหมวด settings เดิม จึงไม่ต้องแก้ apps-script
Object.assign(App, {
    RANDOM_RULES: [
        { key: 'maxNights', sec: 'hard', label: '1 คนขึ้นเวรดึกได้กี่ครั้งต่อเดือน', def: 2, min: 1, max: 31 },
        { key: 'minNightGap', sec: 'hard', label: 'เวรดึกครั้งถัดไปต้องห่างจากครั้งก่อนกี่วัน', def: 5, min: 1, max: 14 },
        { key: 'noFullWeekend', sec: 'hard', label: 'เสาร์-อาทิตย์เดียวกัน ขึ้นเวรเช้า/บ่ายได้แค่วันเดียว', def: true },
        { key: 'maxConsec', sec: 'soft', label: 'ขึ้นเวรติดกันได้กี่วัน', def: 4, min: 1, max: 14 },
        { key: 'aftGap', sec: 'soft', label: 'เวรบ่ายวันธรรมดาครั้งถัดไปต้องห่างจากครั้งก่อนกี่วัน', def: 2, min: 1, max: 14 },
        { key: 'restAfterNight', sec: 'soft', label: 'วันถัดจากเวรดึกไม่ต้องขึ้นเวร', def: true },
        { key: 'pullLeave', sec: 'short', label: 'ให้คนที่ลาอยู่มาลงเวรได้', def: true }
    ],

    randomRules(posId) {
        const saved = (this.getPosition(posId) || {}).rand || {};
        const out = {};
        this.RANDOM_RULES.forEach(r => { out[r.key] = saved[r.key] !== undefined ? saved[r.key] : r.def; });
        return out;
    },

    // ค่าว่างหรือเท่าค่าเริ่มต้น = ลบออก เพื่อให้กลุ่มที่ไม่ได้ตั้งจริงไม่ถูกนับว่ายังไม่บันทึก
    setRandomRule(posId, key, value) {
        const p = this.getPosition(posId), rule = this.RANDOM_RULES.find(r => r.key === key);
        if (!p || !rule) return;
        let v = value;
        if (typeof rule.def === 'number') {
            v = parseInt(value, 10);
            if (Number.isNaN(v)) v = rule.def;
            v = Math.min(rule.max, Math.max(rule.min, v));
        }
        const rand = p.rand || {};
        if (v === rule.def) delete rand[key]; else rand[key] = v;
        if (Object.keys(rand).length) p.rand = rand; else delete p.rand;
        this.save();
    }
});
