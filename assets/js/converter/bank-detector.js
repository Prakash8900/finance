/**
 * Bank Detector & Flexible Column Detection Engine
 * Fibbl Bank Statement Converter
 */
const BankDetector = {
  BANK_SIGNATURES: [
    { id: 'CSB', name: 'CSB Bank', keywords: ['csb', 'catholic syrian bank', 'csbk', 'csb bank ltd'], ifscPrefix: 'CSBK' },
    { id: 'SBI', name: 'State Bank of India', keywords: ['state bank of india', 'sbi', 'sbin', 'state bank of'], ifscPrefix: 'SBIN' },
    { id: 'ICICI', name: 'ICICI Bank', keywords: ['icici', 'icici bank', 'icic'], ifscPrefix: 'ICIC' },
    { id: 'HDFC', name: 'HDFC Bank', keywords: ['hdfc', 'hdfc bank', 'hdfcbank'], ifscPrefix: 'HDFC' },
    { id: 'AXIS', name: 'Axis Bank', keywords: ['axis', 'axis bank', 'utib'], ifscPrefix: 'UTIB' },
    { id: 'PNB', name: 'Punjab National Bank', keywords: ['punjab national bank', 'pnb', 'punb'], ifscPrefix: 'PUNB' },
    { id: 'BOB', name: 'Bank of Baroda', keywords: ['bank of baroda', 'bob', 'barb'], ifscPrefix: 'BARB' },
    { id: 'CANARA', name: 'Canara Bank', keywords: ['canara bank', 'canara', 'cnrb'], ifscPrefix: 'CNRB' },
    { id: 'UNION', name: 'Union Bank of India', keywords: ['union bank', 'union bank of india', 'uboi'], ifscPrefix: 'UBIN' },
    { id: 'KOTAK', name: 'Kotak Mahindra Bank', keywords: ['kotak', 'kotak mahindra', 'kkbk'], ifscPrefix: 'KKBK' },
    { id: 'INDUSIND', name: 'IndusInd Bank', keywords: ['indusind', 'indusind bank', 'indb'], ifscPrefix: 'INDB' },
    { id: 'YES', name: 'Yes Bank', keywords: ['yes bank', 'yesb'], ifscPrefix: 'YESB' },
    { id: 'IDFC', name: 'IDFC FIRST Bank', keywords: ['idfc', 'idfc first', 'idfb'], ifscPrefix: 'IDFB' }
  ],

  COLUMN_PATTERNS: {
    date: [
      /^date$/i, /^txn[\s._-]?date$/i, /^transaction[\s._-]?date$/i, /^value[\s._-]?date$/i,
      /^posting[\s._-]?date$/i, /^post[\s._-]?date$/i, /^booking[\s._-]?date$/i,
      /^trans[\s._-]?date$/i, /^tran[\s._-]?date$/i
    ],
    description: [
      /^description$/i, /^narration$/i, /^particulars$/i, /^transaction[\s._-]?details$/i,
      /^transaction[\s._-]?reference$/i, /^txn[\s._-]?ref(erence)?$/i,
      /^transaction[\s._-]?remarks$/i, /^remarks$/i, /^details$/i, /^memo$/i,
      /^narrative$/i, /^desc$/i, /^transaction[\s._-]?description$/i, /^reference$/i
    ],
    refNo: [
      /^ref\.?[\s._-]?no\.?[\s._-]?(\/|\\)[\s._-]?chq\.?[\s._-]?no\.?$/i,
      /^ref\.?[\s._-]?(\/|\\)[\s._-]?chq\.?[\s._-]?no\.?$/i,
      /^chq\.?[\s._-]?(\/|\\)[\s._-]?ref\.?[\s._-]?no\.?$/i,
      /^ref[\s._-]?(\/|\\)?[\s._-]?cheque[\s._-]?no\.?$/i, /^cheque[\s._-]?(\/|\\)?[\s._-]?ref[\s._-]?no\.?$/i,
      /^cheque[\s._-]?no\.?$/i, /^cheque[\s._-]?number$/i, /^chq\.?[\s._-]?no\.?$/i,
      /^ref\.?[\s._-]?no\.?$/i, /^reference[\s._-]?no\.?$/i, /^reference[\s._-]?number$/i,
      /^ref[\s._-]?num$/i, /^utr$/i, /^rrn$/i, /^trans(action)?[\s._-]?id$/i,
      /^txn[\s._-]?id$/i, /^upi[\s._-]?ref(erence)?$/i, /^bank[\s._-]?ref(erence)?$/i,
      /^inst(rument)?[\s._-]?no\.?$/i
    ],
    debit: [
      /^debit$/i, /^withdrawal$/i, /^withdrawal[\s._-]?amount$/i, /^withdrawal[\s._-]?amount\s*\(inr\)$/i,
      /^withdrawal\s*\(inr\)$/i, /^debit[\s._-]?amount$/i, /^debit[\s._-]?amount\s*\(inr\)$/i,
      /^debit\s*\(inr\)$/i, /^dr$/i, /^dr[\s._-]?amount$/i, /^dr\.?$/i, /^paid[\s._-]?out$/i,
      /^debits$/i, /^withdrawals$/i
    ],
    credit: [
      /^credit$/i, /^deposit$/i, /^deposit[\s._-]?amount$/i, /^deposit[\s._-]?amount\s*\(inr\)$/i,
      /^deposit\s*\(inr\)$/i, /^credit[\s._-]?amount$/i, /^credit[\s._-]?amount\s*\(inr\)$/i,
      /^credit\s*\(inr\)$/i, /^cr$/i, /^cr[\s._-]?amount$/i, /^cr\.?$/i, /^paid[\s._-]?in$/i,
      /^credits$/i, /^deposits$/i
    ],
    amount: [
      /^amount$/i, /^txn[\s._-]?amount$/i, /^transaction[\s._-]?amount$/i,
      /^amount\s*\(inr\)$/i, /^tran[\s._-]?amount$/i, /^net[\s._-]?amount$/i
    ],
    type: [
      /^type$/i, /^dr[\s._-]?(cr|\/cr|\\cr)$/i, /^cr[\s._-]?(dr|\/dr|\\dr)$/i,
      /^dr[\s._-]?\/[\s._-]?cr$/i, /^cr[\s._-]?\/[\s._-]?dr$/i,
      /^txn[\s._-]?type$/i, /^transaction[\s._-]?type$/i, /^indicator$/i,
      /^cr[\s._-]?dr[\s._-]?indicator$/i, /^dr[\s._-]?cr[\s._-]?indicator$/i
    ],
    balance: [
      /^balance$/i, /^closing[\s._-]?balance$/i, /^available[\s._-]?balance$/i,
      /^balance\s*\(inr\)$/i, /^closing[\s._-]?bal$/i, /^avail[\s._-]?bal$/i,
      /^running[\s._-]?balance$/i, /^net[\s._-]?balance$/i, /^account[\s._-]?balance$/i, /^bal$/i
    ]
  },

  detectBank(fullText = '', filename = '') {
    const combined = `${filename} ${fullText}`.toLowerCase();
    for (const bank of this.BANK_SIGNATURES) {
      for (const kw of bank.keywords) {
        if (combined.includes(kw)) {
          return { id: bank.id, name: bank.name, isRecognized: true };
        }
      }
      if (bank.ifscPrefix && combined.includes(bank.ifscPrefix.toLowerCase())) {
        return { id: bank.id, name: bank.name, isRecognized: true };
      }
    }
    return { id: 'GENERIC', name: 'Generic Bank Statement', isRecognized: false };
  },

  detectColumns(headers = []) {
    const mapping = {
      date: null, description: null, refNo: null, debit: null,
      credit: null, amount: null, type: null, balance: null
    };
    const cleanHeaders = headers.map(h => (h != null ? String(h).trim() : ''));
    const usedIndices = new Set();
    const fields = ['date', 'balance', 'debit', 'credit', 'type', 'amount', 'refNo', 'description'];

    for (const field of fields) {
      const patterns = this.COLUMN_PATTERNS[field] || [];
      for (let i = 0; i < cleanHeaders.length; i++) {
        if (usedIndices.has(i)) continue;
        const header = cleanHeaders[i];
        if (!header) continue;
        if (patterns.some(pattern => pattern.test(header))) {
          mapping[field] = { index: i, header: header };
          usedIndices.add(i);
          break;
        }
      }
    }

    if (!mapping.description) {
      for (let i = 0; i < cleanHeaders.length; i++) {
        if (usedIndices.has(i)) continue;
        const h = cleanHeaders[i].toLowerCase();
        if (h.includes('desc') || h.includes('narr') || h.includes('partic') || h.includes('remark') || h.includes('detail')) {
          mapping.description = { index: i, header: cleanHeaders[i] };
          usedIndices.add(i);
          break;
        }
      }
    }

    const hasSeparateDrCr = Boolean(mapping.debit && mapping.credit);
    const hasSingleAmount = Boolean(mapping.amount || (mapping.debit && !mapping.credit) || (!mapping.debit && mapping.credit));

    return {
      mapping,
      hasSeparateDrCr,
      hasSingleAmount,
      isFullyMapped: Boolean(mapping.date && mapping.description && (hasSeparateDrCr || (mapping.amount && mapping.type)))
    };
  }
};

if (typeof window !== 'undefined') window.BankDetector = BankDetector;
if (typeof module !== 'undefined' && module.exports) module.exports = BankDetector;
