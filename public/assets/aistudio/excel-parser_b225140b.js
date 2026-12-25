/**
 * Excel Parser (XLS, XLSX, CSV)
 * Fibble Bank Statement Converter
 *
 * Implements:
 * 1. Strict Table Boundary Detection (Header -> Transactions -> Stop Condition)
 * 2. Multi-line wrapped description handling
 * 3. Immediate termination on Legends, Footers, Summaries, Disclaimers
 * 4. Transparent processing details and debug metrics
 */

const ExcelParser = {
  // Keywords indicating header columns
  HEADER_KEYWORDS: [
    'date', 'value date', 'transaction date', 'txn date', 'posting date',
    'narration', 'description', 'particulars', 'transaction remarks', 'remarks', 'details',
    'debit', 'withdrawal', 'withdrawal amount', 'withdrawal amount(inr)', 'dr', 'paid out',
    'credit', 'deposit', 'deposit amount', 'deposit amount(inr)', 'cr', 'paid in',
    'balance', 'balance(inr)', 'closing balance', 'available balance', 'running balance',
    'cheque number', 'cheque no', 'chq no', 'ref no', 'reference number', 's no', 's.no'
  ],

  // Table-ending stop signals - STOP EXTRACTION IMMEDIATELY
  STOP_SIGNALS: [
    /^legends?\s+used\s+in\s+account\s+statement/i,
    /^legends?\s+used/i,
    /^legend\b/i,
    /^notes\b/i,
    /^disclaimer\b/i,
    /^terms\s+(and|&)\s+conditions/i,
    /^important\s+information/i,
    /^statement\s+summary/i,
    /^total\s+debits?/i,
    /^total\s+credits?/i,
    /^total\s+withdrawal/i,
    /^total\s+deposit/i,
    /^grand\s+total/i,
    /^page\s+total/i,
    /^closing\s+balance\s*:/i,
    /^end\s+of\s+statement/i,
    /^registered\s+office/i,
    /^customer\s+care/i,
    /^\s*\d{1,2}\.\s+[A-Z0-9]{2,8}\s*-\s*[A-Za-z]/ // matches "1. INFT - Internal Fund Transfer"
  ],

  /**
   * Parse an Excel or CSV file buffer
   * @param {ArrayBuffer} arrayBuffer
   * @param {string} filename
   * @returns {Promise<Object>}
   */
  async parse(arrayBuffer, filename = '') {
    if (!window.XLSX) {
      throw new Error('SheetJS library is not loaded. Please ensure an internet connection or verify script inclusion.');
    }

    try {
      const data = new Uint8Array(arrayBuffer);
      const workbook = XLSX.read(data, {
        type: 'array',
        cellDates: true,
        cellNF: false,
        cellText: true,
        raw: true
      });

      if (!workbook || !workbook.SheetNames || workbook.SheetNames.length === 0) {
        throw new Error('Workbook contains no sheets.');
      }

      // Step 1: Find best sheet containing transaction data
      const bestSheetInfo = this.findBestSheet(workbook);
      const sheet = workbook.Sheets[bestSheetInfo.sheetName];

      // Step 2: Convert sheet to raw 2D array of cells
      const rawRows = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: '',
        blankrows: false,
        raw: true
      });

      if (!rawRows || rawRows.length === 0) {
        throw new Error(`Sheet "${bestSheetInfo.sheetName}" is empty.`);
      }

      // Step 3: Strictly locate the actual transaction table header
      const headerResult = this.findHeaderRow(rawRows);
      const headerRowIndex = headerResult.headerIndex;
      const headers = headerResult.headers;

      // Extract raw text for bank detection
      const preHeaderText = rawRows.slice(0, headerRowIndex + 5).map(r => r.join(' ')).join(' ');
      const bankInfo = BankDetector.detectBank(preHeaderText, filename);

      // Auto-detect column mapping
      const columnDetection = BankDetector.detectColumns(headers);
      const mapping = columnDetection.mapping;

      // Step 4: Extract transactions strictly within the table boundary
      const extractedRows = [];
      let ignoredRowsCount = headerRowIndex; // Pre-header rows
      let legendFound = false;
      let legendRowsIgnored = 0;
      let lastTransaction = null;

      for (let r = headerRowIndex + 1; r < rawRows.length; r++) {
        const row = rawRows[r];
        if (!row || !Array.isArray(row) || row.length === 0) {
          ignoredRowsCount++;
          continue;
        }

        // Check if all cells in row are blank
        const rowStrings = row.map(c => String(c != null ? c : '').trim());
        const hasContent = rowStrings.some(c => c !== '');
        if (!hasContent) {
          ignoredRowsCount++;
          continue;
        }

        const fullRowText = rowStrings.join(' ').trim();

        // CHECK STRICT STOP CONDITION
        const isStopSignal = this.STOP_SIGNALS.some(pattern => pattern.test(fullRowText) || rowStrings.some(cell => pattern.test(cell)));

        if (isStopSignal) {
          legendFound = true;
          legendRowsIgnored = rawRows.length - r;
          ignoredRowsCount += legendRowsIgnored;
          break; // STOP IMMEDIATELY! Do NOT import any row after this!
        }

        // Check if this row is a valid transaction row
        // Extract candidate date value
        const dateVal = mapping.date ? row[mapping.date.index] : row[1] || row[0];
        const normDate = Normalizer.normalizeDate(dateVal);

        // Extract candidate description
        const descColIdx = mapping.description ? mapping.description.index : 2;
        const descVal = row[descColIdx] !== undefined ? String(row[descColIdx]).trim() : '';

        // Extract amounts / numbers in row
        const hasNumbers = row.some((cell, idx) => {
          if (idx === (mapping.date ? mapping.date.index : -1)) return false;
          if (typeof cell === 'number') return true;
          const p = Normalizer.parseAmount(cell);
          return !p.isBlank && p.value > 0;
        });

        if (normDate.isValid && hasNumbers) {
          // Valid new transaction row
          const rowObj = {};
          headers.forEach((h, hIdx) => {
            rowObj[h] = row[hIdx] !== undefined ? row[hIdx] : '';
            rowObj[hIdx] = row[hIdx] !== undefined ? row[hIdx] : '';
          });

          extractedRows.push(rowObj);
          lastTransaction = rowObj;
        } else if (lastTransaction && descVal && !normDate.isValid && !hasNumbers) {
          // Wrapped multi-line description continuation
          const descHeader = mapping.description ? mapping.description.header : headers[descColIdx];
          const existingDesc = lastTransaction[descHeader] || lastTransaction[descColIdx] || '';
          const updatedDesc = `${existingDesc} ${descVal}`.trim();

          lastTransaction[descHeader] = updatedDesc;
          lastTransaction[descColIdx] = updatedDesc;
          ignoredRowsCount++;
        } else {
          // Non-transaction intermediate or footer line
          ignoredRowsCount++;
        }
      }

      return {
        success: true,
        fileType: 'excel',
        sheetName: bestSheetInfo.sheetName,
        allSheets: workbook.SheetNames,
        headerRowIndex,
        headers,
        extractedRows,
        totalSourceRows: rawRows.length,
        ignoredRowsCount,
        legendFound,
        legendRowsIgnored,
        columnDetection,
        bankInfo,
        rawText: preHeaderText
      };
    } catch (err) {
      if (err.message && (err.message.includes('password') || err.message.includes('encrypted'))) {
        throw new Error('Excel file is password protected. Please remove password protection and try again.');
      }
      throw err;
    }
  },

  /**
   * Find the sheet most likely containing bank transaction data
   * @param {Object} workbook
   * @returns {{ sheetName: string, score: number }}
   */
  findBestSheet(workbook) {
    let bestSheet = workbook.SheetNames[0];
    let maxScore = -1;

    for (const name of workbook.SheetNames) {
      const sheet = workbook.Sheets[name];
      if (!sheet || !sheet['!ref']) continue;

      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: false });
      let score = 0;

      // Score based on row count
      score += Math.min(rows.length, 50);

      // Score based on keyword matches in first 30 rows
      const previewText = rows.slice(0, 30).map(r => r.join(' ').toLowerCase()).join(' ');
      this.HEADER_KEYWORDS.forEach(kw => {
        if (previewText.includes(kw)) score += 10;
      });

      if (score > maxScore) {
        maxScore = score;
        bestSheet = name;
      }
    }

    return { sheetName: bestSheet, score: maxScore };
  },

  /**
   * Strictly locate the transaction table header row in a 2D array of rows
   * @param {Array<Array<any>>} rows
   * @returns {{ headerIndex: number, headers: Array<string> }}
   */
  findHeaderRow(rows) {
    let bestIndex = -1;
    let maxMatches = -1;
    let bestHeaders = [];

    const searchLimit = Math.min(rows.length, 45);

    for (let r = 0; r < searchLimit; r++) {
      const row = rows[r];
      if (!Array.isArray(row) || row.length === 0) continue;

      let matchCount = 0;
      const candidateHeaders = [];

      row.forEach((cell, colIdx) => {
        const text = String(cell != null ? cell : '').trim();
        candidateHeaders.push(text || `Column_${colIdx + 1}`);

        const lower = text.toLowerCase();
        if (this.HEADER_KEYWORDS.some(kw => lower === kw || lower.startsWith(kw) || lower.includes(kw))) {
          matchCount++;
        }
      });

      // Require at least 3 matching bank column keywords (e.g. Date, Remarks, Withdrawal, Deposit, Balance)
      if (matchCount > maxMatches && matchCount >= 3) {
        maxMatches = matchCount;
        bestIndex = r;
        bestHeaders = candidateHeaders;
      }
    }

    // Fallback if no header found with 3+ matches
    if (bestIndex === -1 && rows.length > 0) {
      bestIndex = 0;
      bestHeaders = rows[0].map((cell, i) => String(cell != null ? cell : '').trim() || `Column_${i + 1}`);
    }

    return {
      headerIndex: bestIndex,
      headers: bestHeaders
    };
  }
};

if (typeof window !== 'undefined') {
  window.ExcelParser = ExcelParser;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = ExcelParser;
}
