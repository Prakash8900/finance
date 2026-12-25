/**
 * Normalizer Module for Fibble Bank Statement Converter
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

  /**
   * Parse arbitrary date into normalized string (DD-MM-YYYY) and standard Date object
   * @param {string|number|Date} rawDate
   * @returns {{ formatted: string, dateObj: Date|null, isValid: boolean }}
   */
  normalizeDate(rawDate) {
    if (!rawDate && rawDate !== 0) {
      return { formatted: '', dateObj: null, isValid: false };
    }

    // If already a JS Date object
    if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
      const d = String(rawDate.getDate()).padStart(2, '0');
      const m = String(rawDate.getMonth() + 1).padStart(2, '0');
      const y = rawDate.getFullYear();
      return { formatted: `${d}-${m}-${y}`, dateObj: rawDate, isValid: true };
    }

    // Handle Excel Serial Number (e.g. 45472 for 2024-06-29)
    if (typeof rawDate === 'number' && rawDate > 20000 && rawDate < 80000) {
      // Excel epoch starts 1899-12-30 (due to 1900 leap year bug)
      const excelEpoch = new Date(Date.UTC(1899, 11, 30));
      const jsDate = new Date(excelEpoch.getTime() + rawDate * 86400000);
      if (!isNaN(jsDate.getTime())) {
        const d = String(jsDate.getUTCDate()).padStart(2, '0');
        const m = String(jsDate.getUTCMonth() + 1).padStart(2, '0');
        const y = jsDate.getUTCFullYear();
        return { formatted: `${d}-${m}-${y}`, dateObj: jsDate, isValid: true };
      }
    }

    let str = String(rawDate).trim();
    if (!str) return { formatted: '', dateObj: null, isValid: false };

    // Clean common time suffixes (e.g. "29-06-2026 00:00:00" or "2026-06-29T10:30:00")
    str = str.replace(/T|\s+\d{1,2}:\d{2}(:\d{2})?.*/i, '').trim();

    // Pattern 1: DD-MMM-YYYY or DD/MMM/YYYY or DD MMM YYYY (e.g. 29-Jun-2026, 29 Jun 26)
    const mmmMatch = str.match(/^(\d{1,2})[\s\-\/\.]([a-zA-Z]{3,9})[\s\-\/\.](\d{2,4})$/);
    if (mmmMatch) {
      let day = mmmMatch[1].padStart(2, '0');
      let monKey = mmmMatch[2].toLowerCase();
      let month = this.MONTH_MAP[monKey] || '01';
      let year = mmmMatch[3];
      if (year.length === 2) {
        year = (parseInt(year, 10) > 50 ? '19' : '20') + year;
      }
      const dateObj = new Date(`${year}-${month}-${day}T00:00:00`);
      return {
        formatted: `${day}-${month}-${year}`,
        dateObj: isNaN(dateObj.getTime()) ? null : dateObj,
        isValid: !isNaN(dateObj.getTime())
      };
    }

    // Pattern 2: YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
    const isoMatch = str.match(/^(\d{4})[\-\/\.](\d{1,2})[\-\/\.](\d{1,2})$/);
    if (isoMatch) {
      const year = isoMatch[1];
      const month = isoMatch[2].padStart(2, '0');
      const day = isoMatch[3].padStart(2, '0');
      const dateObj = new Date(`${year}-${month}-${day}T00:00:00`);
      return {
        formatted: `${day}-${month}-${year}`,
        dateObj: isNaN(dateObj.getTime()) ? null : dateObj,
        isValid: !isNaN(dateObj.getTime())
      };
    }

    // Pattern 3: DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY (Default standard in Indian Banks)
    const dmyMatch = str.match(/^(\d{1,2})[\-\/\.](\d{1,2})[\-\/\.](\d{2,4})$/);
    if (dmyMatch) {
      let p1 = parseInt(dmyMatch[1], 10);
      let p2 = parseInt(dmyMatch[2], 10);
      let year = dmyMatch[3];
      if (year.length === 2) {
        year = (parseInt(year, 10) > 50 ? '19' : '20') + year;
      }

      let day, month;
      // If p2 > 12, it MUST be MM/DD/YYYY format
      if (p2 > 12 && p1 <= 12) {
        month = String(p1).padStart(2, '0');
        day = String(p2).padStart(2, '0');
      } else {
        // Standard Indian / UK format DD/MM/YYYY
        day = String(p1).padStart(2, '0');
        month = String(p2).padStart(2, '0');
      }

      const dateObj = new Date(`${year}-${month}-${day}T00:00:00`);
      return {
        formatted: `${day}-${month}-${year}`,
        dateObj: isNaN(dateObj.getTime()) ? null : dateObj,
        isValid: !isNaN(dateObj.getTime())
      };
    }

    // Fallback: Try native Date.parse
    const fallbackDate = new Date(str);
    if (!isNaN(fallbackDate.getTime())) {
      const d = String(fallbackDate.getDate()).padStart(2, '0');
      const m = String(fallbackDate.getMonth() + 1).padStart(2, '0');
      const y = fallbackDate.getFullYear();
      return { formatted: `${d}-${m}-${y}`, dateObj: fallbackDate, isValid: true };
    }

    return { formatted: str, dateObj: null, isValid: false };
  },

  /**
   * Parse numeric amount string supporting Indian formatting (e.g. 1,50,000.50), Dr/Cr suffixes, and currency symbols
   * @param {string|number} rawValue
   * @returns {{ value: number, isDr: boolean, isCr: boolean, isNegative: boolean, isBlank: boolean }}
   */
  parseAmount(rawValue) {
    if (rawValue === null || rawValue === undefined || rawValue === '') {
      return { value: 0, isDr: false, isCr: false, isNegative: false, isBlank: true };
    }

    if (typeof rawValue === 'number') {
      if (isNaN(rawValue)) {
        return { value: 0, isDr: false, isCr: false, isNegative: false, isBlank: true };
      }
      return {
        value: Math.abs(rawValue),
        isDr: rawValue < 0,
        isCr: rawValue > 0,
        isNegative: rawValue < 0,
        isBlank: false
      };
    }

    let str = String(rawValue).trim();
    if (!str || str === '-' || str === '--' || str === 'NA' || str === 'N/A') {
      return { value: 0, isDr: false, isCr: false, isNegative: false, isBlank: true };
    }

    // Check for Dr / Cr / CR / DR flags
    let isDr = /\b(dr|debit)\b/i.test(str) || /\(dr\)/i.test(str);
    let isCr = /\b(cr|credit)\b/i.test(str) || /\(cr\)/i.test(str);
    let isNegative = str.startsWith('-') || /^\(.*\)$/.test(str);

    if (isNegative) isDr = true;

    // Clean currency symbols and words without stripping the decimal point
    let cleanStr = str
      .replace(/₹|\$|€|£/g, '')
      .replace(/\b(inr|rs\.?|dr|cr|debit|credit)\b/gi, '')
      .replace(/[\(\)]/g, '')
      .replace(/,/g, '')
      .trim();

    let num = parseFloat(cleanStr);
    if (isNaN(num)) {
      return { value: 0, isDr: false, isCr: false, isNegative: false, isBlank: true };
    }

    const absVal = Math.abs(num);
    return {
      value: Math.round(absVal * 100) / 100,
      isDr: isDr || num < 0,
      isCr: isCr && num >= 0,
      isNegative: isNegative || num < 0,
      isBlank: false
    };
  },

  /**
   * Determine transaction debit/credit fields and classification
   * @param {Object} raw - Source row values
   * @param {Object} mapping - Column indices/keys
   * @returns {{ type: 'Debit'|'Credit'|'Unknown', amount: number, debit: number, credit: number, warning: string|null }}
   */
  classifyDebitCredit(raw, mapping = {}) {
    let type = 'Unknown';
    let amount = 0;
    let debit = 0;
    let credit = 0;
    let warning = null;

    const hasSeparate = mapping.debit && mapping.credit;

    if (hasSeparate) {
      const getVal = (m) => {
        if (!m) return undefined;
        if (m.header && raw[m.header] !== undefined) return raw[m.header];
        if (m.index !== undefined && raw[m.index] !== undefined) return raw[m.index];
        return undefined;
      };

      const rawDebit = getVal(mapping.debit);
      const rawCredit = getVal(mapping.credit);

      const pDebit = this.parseAmount(rawDebit);
      const pCredit = this.parseAmount(rawCredit);

      if (!pDebit.isBlank && pDebit.value > 0 && (pCredit.isBlank || pCredit.value === 0)) {
        type = 'Debit';
        amount = pDebit.value;
        debit = pDebit.value;
        credit = 0;
      } else if (!pCredit.isBlank && pCredit.value > 0 && (pDebit.isBlank || pDebit.value === 0)) {
        type = 'Credit';
        amount = pCredit.value;
        debit = 0;
        credit = pCredit.value;
      } else if (!pDebit.isBlank && pDebit.value > 0 && !pCredit.isBlank && pCredit.value > 0) {
        // Both columns have numbers - choose non-zero or larger, but flag warning
        type = 'Debit';
        amount = pDebit.value;
        debit = pDebit.value;
        credit = 0;
        warning = 'Both Debit and Credit contain values. Classified as Debit.';
      } else {
        // Both zero or blank
        amount = 0;
        debit = 0;
        credit = 0;
        warning = 'Amount is zero or missing.';
      }
    } else {
      // Single amount column
      const getVal = (m) => {
        if (!m) return undefined;
        if (m.header && raw[m.header] !== undefined) return raw[m.header];
        if (m.index !== undefined && raw[m.index] !== undefined) return raw[m.index];
        return undefined;
      };

      const amtKey = getVal(mapping.amount) !== undefined ? getVal(mapping.amount) :
                     getVal(mapping.debit) !== undefined ? getVal(mapping.debit) :
                     getVal(mapping.credit) !== undefined ? getVal(mapping.credit) : null;

      const pAmt = this.parseAmount(amtKey);
      amount = pAmt.value;

      // Check Type / Dr-Cr column if available
      let rawType = '';
      if (mapping.type) {
        const tVal = getVal(mapping.type);
        rawType = String(tVal !== undefined ? tVal : '').trim().toLowerCase();
      }

      if (/^(dr|debit|withdrawal|out)$/i.test(rawType) || pAmt.isDr || pAmt.isNegative) {
        type = 'Debit';
        debit = amount;
        credit = 0;
      } else if (/^(cr|credit|deposit|in)$/i.test(rawType) || pAmt.isCr) {
        type = 'Credit';
        debit = 0;
        credit = amount;
      } else {
        // Cannot reliably determine
        type = 'Unknown';
        debit = amount; // default candidate
        credit = 0;
        warning = 'Debit/Credit information could not be reliably determined.';
      }
    }

    return { type, amount, debit, credit, warning };
  },

  /**
   * Clean description string without stripping names or IDs
   * @param {string} desc
   * @returns {string}
   */
  cleanDescription(desc) {
    if (!desc) return '';
    return String(desc)
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  },

  /**
   * Detect and extract reference or cheque number
   * @param {string} rawRef - Explicit ref column
   * @param {string} description - Transaction description
   * @returns {string}
   */
  extractRefNo(rawRef = '', description = '') {
    if (rawRef && String(rawRef).trim()) {
      const clean = String(rawRef).trim().replace(/^['"`]+|['"`]+$/g, '');
      if (clean && clean !== '-' && clean !== 'NA' && clean !== 'N/A') {
        return clean;
      }
    }

    // Try to detect Cheque No or UTR/UPI from description if present
    if (description) {
      // Cheque: CHQ NO: 123456 or CHEQUE NO 123456
      const chqMatch = description.match(/(?:chq|cheque|chk)[\s.:#-]*(\d{6,10})\b/i);
      if (chqMatch) return chqMatch[1];

      // UPI Ref: UPI/123456789012 or UPI-123456789012
      const upiMatch = description.match(/UPI[\/\-_:]+(\d{10,14})\b/i);
      if (upiMatch) return upiMatch[1];

      // UTR No: UTR: UTIB1234567890 or CMS123456789
      const utrMatch = description.match(/(?:utr|rrn|txn\s*id)[\s.:#-]*([A-Z0-9]{8,22})\b/i);
      if (utrMatch) return utrMatch[1];
    }

    return '';
  }
};

if (typeof window !== 'undefined') {
  window.Normalizer = Normalizer;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = Normalizer;
}
