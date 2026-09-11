// จำนวนเงิน → คำอ่านภาษาไทย (ใช้ในบรรทัด "(…บาทถ้วน)" ท้ายแบบฟอร์มเบิกเงิน)
const BahtText = {
    NUM: ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'],
    UNIT: ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'],

    // กลุ่มไม่เกิน 6 หลัก — หลักหน่วยที่เป็น 1 อ่าน "เอ็ด" · หลักสิบ 1/2 อ่าน "สิบ"/"ยี่สิบ"
    group(n) {
        const s = String(n);
        let out = '';
        for (let i = 0; i < s.length; i++) {
            const d = +s[i], pos = s.length - i - 1;
            if (!d) continue;
            if (pos === 0 && d === 1 && s.length > 1) out += 'เอ็ด';
            else if (pos === 1 && d === 1) out += 'สิบ';
            else if (pos === 1 && d === 2) out += 'ยี่สิบ';
            else out += this.NUM[d] + this.UNIT[pos];
        }
        return out;
    },

    integer(n) {
        n = Math.floor(Math.abs(n));
        if (!n) return 'ศูนย์';
        let out = '';
        if (n >= 1e6) {
            out += this.integer(Math.floor(n / 1e6)) + 'ล้าน';
            n = n % 1e6;
            if (!n) return out;
        }
        return out + this.group(n);
    },

    convert(amount) {
        const v = Math.abs(Math.round((Number(amount) || 0) * 100) / 100);
        const baht = Math.floor(v), satang = Math.round((v - baht) * 100);
        const sign = Number(amount) < 0 ? 'ลบ' : '';
        return sign + this.integer(baht) + 'บาท' + (satang ? this.integer(satang) + 'สตางค์' : 'ถ้วน');
    }
};
