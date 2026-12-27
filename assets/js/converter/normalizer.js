/**
 * Normalizer Module for Fibbl Bank Statement Converter
 * Handles Dates, Numbers, Debit/Credit Classification, Descriptions, and References.
 */
const Normalizer = {
  MONTH_MAP: {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
    january: '01', february: '02', march: '03', april: '04',
    june: '06', july: '07', august: '08', september: '09',
    october: '10', november: '11', december: '12'
  },

  normalizeDate(rawDate) {
    if (!rawDate && rawDate !== 0) {
      return { formatted: '', iso: '', dateObj: null, isValid: false };
    }

    const toOut = (day, month, year, dObj) => {
      const dd = String(day).padStart(2, '0');
      const mm = String(month).padStart(2, '0');
      const yyyy = String(year);
      const valid = dObj && !isNaN(dObj.getTime());
      return {
        formatted: `${dd}-${mm}-${yyyy}`,
        iso: `${yyyy}-${mm}-${dd}`,
        dateObj: valid ? dObj : null,
        isValid: Boolean(valid)
      };
    };

    if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
      return toOut(rawDate.getDate(), rawDate.getMonth() + 1, rawDate.getFullYear(), rawDate);
    }

    if (typeof rawDate === 'number' && rawDate > 20000 && rawDate < 80000) {
      const excelEpoch = new Date(Date.UTC(1899, 11, 30));
      const jsDate = new Date(excelEpoch.getTime() + rawDate * 86400000);
      if (!isNaN(jsDate.getTime())) {
        return toOut(jsDate.getUTCDate(), jsDate.getUTCMonth() + 1, jsDate.getUTCFullYear(), jsDate);
      }
    }

    let str = String(rawDate).trim();
    if (!str) return { formatted: '', iso: '', dateObj: null, isValid: false };
    str = str.replace(/T|\s+\d{1,2}:\d{2}(:\d{2})?.*/i, '').trim();

    const mmmMatch = str.match(/^(\d{1,2})[\s\-\/\.]([a-zA-Z]{3,9})[\s\-\/\.](\d{2,4})$/);
    if (mmmMatch) {
      const day = mmmMatch[1].padStart(2, '0');
      const month = this.MONTH_MAP[mmmMatch[2].toLowerCase()] || '01';
      let year = mmmMatch[3];
      if (year.length === 2) year = (parseInt(year, 10) > 50 ? '19' : '20') + year;
      return toOut(day, month, year, new Date(`${year}-${month}-${day}T00:00:00`));
    }

    const isoMatch = str.match(/^(\d{4})[\-\/\.](\d{1,2})[\-\/\.](\d{1,2})$/);
    if (isoMatch) {
      const year = isoMatch[1];
      const month = isoMatch[2].padStart(2, '0');
      const day = isoMatch[3].padStart(2, '0');
      return toOut(day, month, year, new Date(`${year}-${month}-${day}T00:00:00`));
    }

    const dmyMatch = str.match(/^(\d{1,2})[\-\/\.](\d{1,2})[\-\/\.](\d{2,4})$/);
    if (dmyMatch) {
      const p1 = parseInt(dmyMatch[1], 10);
      const p2 = parseInt(dmyMatch[2], 10);
      let year = dmyMatch[3];
      if (year.length === 2) year = (parseInt(year, 10) > 50 ? '19' : '20') + year;
      let day, month;
      if (p2 > 12 && p1 <= 12) {
        month = String(p1).padStart(2, '0');
        day = String(p2).padStart(2, '0');
      } else {
        day = String(p1).padStart(2, '0');
        month = String(p2).padStart(2, '0');
      }
      return toOut(day, month, year, new Date(`${year}-${month}-${day}T00:00:00`));
    }

    const fallbackDate = new Date(str);
    if (!isNaN(fallbackDate.getTime())) {
      return toOut(fallbackDate.getDate(), fallbackDate.getMonth() + 1, fallbackDate.getFullYear(), fallbackDate);
    }

    return { formatted: str, iso: '', dateObj: null, isValid: false };
  },

  parseAmount(rawValue) {
    if (rawValue === null || rawValue === undefined || rawValue === '') {
      return { value: 0, isDr: false, isCr: false, isNegative: false, isBlank: true };
    }
    if (typeof rawValue === 'number') {
      if (isNaN(rawValue)) return { value: 0, isDr: false, isCr: false, isNegative: false, isBlank: true };
      return {
        value: Math.abs(rawValue),
        isDr: rawValue < 0,
        isCr: rawValue > 0,
        isNegative: rawValue < 0,
        isBlank: false
      };
    }

    const str = String(rawValue).trim();
    if (!str || str === '-' || str === '--' || str === 'NA' || str === 'N/A') {
      return { value: 0, isDr: false, isCr: false, isNegative: false, isBlank: true };
    }

    let isDr = /\b(dr|debit)\b/i.test(str) || /\(dr\)/i.test(str);
    const isCr = /\b(cr|credit)\b/i.test(str) || /\(cr\)/i.test(str);
    const isNegative = str.startsWith('-') || /^\(.*\)$/.test(str);
    if (isNegative) isDr = true;

    const cleanStr = str
      .replace(/₹|\$|€|£/g, '')
      .replace(/\b(inr|rs\.?|dr|cr|debit|credit)\b/gi, '')
      .replace(/[\(\)]/g, '')
      .replace(/,/g, '')
      .trim();

    const num = parseFloat(cleanStr);
    if (isNaN(num)) return { value: 0, isDr: false, isCr: false, isNegative: false, isBlank: true };

    return {
      value: Math.round(Math.abs(num) * 100) / 100,
      isDr: isDr || num < 0,
      isCr: isCr && num >= 0,
      isNegative: isNegative || num < 0,
      isBlank: false
    };
  },

  classifyDebitCredit(raw, mapping = {}) {
    let type = 'Unknown', amount = 0, debit = 0, credit = 0, warning = null;
    const getVal = (m) => {
      if (!m) return undefined;
      if (m.header && raw[m.header] !== undefined) return raw[m.header];
      if (m.index !== undefined && raw[m.index] !== undefined) return raw[m.index];
      return undefined;
    };

    if (mapping.debit && mapping.credit) {
      const pDebit = this.parseAmount(getVal(mapping.debit));
      const pCredit = this.parseAmount(getVal(mapping.credit));

      if (!pDebit.isBlank && pDebit.value > 0 && (pCredit.isBlank || pCredit.value === 0)) {
        type = 'Debit'; amount = pDebit.value; debit = pDebit.value; credit = 0;
      } else if (!pCredit.isBlank && pCredit.value > 0 && (pDebit.isBlank || pDebit.value === 0)) {
        type = 'Credit'; amount = pCredit.value; debit = 0; credit = pCredit.value;
      } else if (!pDebit.isBlank && pDebit.value > 0 && !pCredit.isBlank && pCredit.value > 0) {
        type = 'Debit'; amount = pDebit.value; debit = pDebit.value; credit = 0;
        warning = 'Both Debit and Credit contain values. Classified as Debit.';
      } else {
        warning = 'Amount is zero or missing.';
      }
    } else {
      const amtKey = getVal(mapping.amount) !== undefined ? getVal(mapping.amount) :
                     getVal(mapping.debit) !== undefined ? getVal(mapping.debit) :
                     getVal(mapping.credit) !== undefined ? getVal(mapping.credit) : null;
      const pAmt = this.parseAmount(amtKey);
      amount = pAmt.value;
      const rawType = mapping.type ? String(getVal(mapping.type) !== undefined ? getVal(mapping.type) : '').trim().toLowerCase() : '';

      if (/^(dr|debit|withdrawal|out)$/i.test(rawType) || pAmt.isDr || pAmt.isNegative) {
        type = 'Debit'; debit = amount; credit = 0;
      } else if (/^(cr|credit|deposit|in)$/i.test(rawType) || pAmt.isCr) {
        type = 'Credit'; debit = 0; credit = amount;
      } else {
        type = 'Unknown'; debit = amount; credit = 0;
        warning = 'Debit/Credit information could not be reliably determined.';
      }
    }

    return { type, amount, debit, credit, warning };
  },

  cleanDescription(desc) {
    if (!desc) return '';
    return String(desc).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  },

  extractRefNo(rawRef = '', description = '') {
    if (rawRef && String(rawRef).trim()) {
      const clean = String(rawRef).trim().replace(/^['"`]+|['"`]+$/g, '');
      if (clean && clean !== '-' && clean !== 'NA' && clean !== 'N/A') return clean;
    }
    if (description) {
      const chqMatch = description.match(/(?:chq|cheque|chk)[\s.:#-]*(\d{6,10})\b/i);
      if (chqMatch) return chqMatch[1];
      const upiMatch = description.match(/UPI[\/\-_:]+(?:(?:CR|DR)[\/\-_:]+)?(\d{10,14})\b/i);
      if (upiMatch) return upiMatch[1];
      const utrMatch = description.match(/(?:utr|rrn|txn\s*id)[\s.:#-]*([A-Z0-9]{8,22})\b/i);
      if (utrMatch) return utrMatch[1];
    }
    return '';
  }
};

if (typeof window !== 'undefined') window.Normalizer = Normalizer;
if (typeof module !== 'undefined' && module.exports) module.exports = Normalizer;
