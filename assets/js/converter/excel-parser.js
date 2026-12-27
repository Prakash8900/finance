/**
 * Excel Parser (XLS, XLSX, CSV)
 * Fibbl Bank Statement Converter
 * Strict Table Boundary Detection + Legend/Footer termination + multi-line wrapping.
 */
const ExcelParser = {
  HEADER_KEYWORDS: [
    'date', 'value date', 'transaction date', 'txn date', 'posting date',
    'narration', 'description', 'particulars', 'transaction remarks', 'remarks', 'details',
    'debit', 'withdrawal', 'withdrawal amount', 'withdrawal amount(inr)', 'dr', 'paid out',
    'credit', 'deposit', 'deposit amount', 'deposit amount(inr)', 'cr', 'paid in',
    'balance', 'balance(inr)', 'closing balance', 'available balance', 'running balance',
    'cheque number', 'cheque no', 'chq no', 'ref no', 'reference number', 's no', 's.no'
  ],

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
    /^your\s+closing\s+balance/i,
    /^closing\s+balance\s*[:\s]/i,
    /^\*?\s*all\s+dates\s+are\s+in/i,
    /^contents\s+of\s+this\s+statement/i,
    /^end\s+of\s+statement/i,
    /^registered\s+office/i,
    /^customer\s+care/i,
    /^\s*\d{1,2}\.\s+[A-Z0-9]{2,8}\s*-\s*[A-Za-z]/
  ],

  async parse(arrayBuffer, filename = '') {
    if (!window.XLSX) throw new Error('SheetJS library is not loaded.');
    try {
      const data = new Uint8Array(arrayBuffer);
      const workbook = XLSX.read(data, {
        type: 'array', cellDates: true, cellNF: false, cellText: true, raw: true
      });
      if (!workbook || !workbook.SheetNames || workbook.SheetNames.length === 0) {
        throw new Error('Workbook contains no sheets.');
      }

      const bestSheetInfo = this.findBestSheet(workbook);
      const sheet = workbook.Sheets[bestSheetInfo.sheetName];
      const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: false, raw: true });
      if (!rawRows || rawRows.length === 0) {
        throw new Error(`Sheet "${bestSheetInfo.sheetName}" is empty.`);
      }

      const headerResult = this.findHeaderRow(rawRows);
      const headerRowIndex = headerResult.headerIndex;
      const headers = headerResult.headers;
      const preHeaderText = rawRows.slice(0, headerRowIndex + 5).map(r => r.join(' ')).join(' ');
      const bankInfo = BankDetector.detectBank(preHeaderText, filename);
      const columnDetection = BankDetector.detectColumns(headers);
      const mapping = columnDetection.mapping;

      const extractedRows = [];
      let ignoredRowsCount = headerRowIndex;
      let legendFound = false;
      let legendRowsIgnored = 0;
      let lastTransaction = null;

      for (let r = headerRowIndex + 1; r < rawRows.length; r++) {
        const row = rawRows[r];
        if (!row || !Array.isArray(row) || row.length === 0) { ignoredRowsCount++; continue; }
        const rowStrings = row.map(c => String(c != null ? c : '').trim());
        if (!rowStrings.some(c => c !== '')) { ignoredRowsCount++; continue; }

        const fullRowText = rowStrings.join(' ').trim();
        const isStopSignal = this.STOP_SIGNALS.some(pattern => pattern.test(fullRowText) || rowStrings.some(cell => pattern.test(cell)));
        if (isStopSignal) {
          legendFound = true;
          legendRowsIgnored = rawRows.length - r;
          ignoredRowsCount += legendRowsIgnored;
          break;
        }

        const dateVal = mapping.date ? row[mapping.date.index] : (row[1] !== undefined ? row[1] : row[0]);
        const normDate = Normalizer.normalizeDate(dateVal);
        const descColIdx = mapping.description ? mapping.description.index : 2;
        const descVal = row[descColIdx] !== undefined ? String(row[descColIdx]).trim() : '';

        const hasNumbers = row.some((cell, idx) => {
          if (idx === (mapping.date ? mapping.date.index : -1)) return false;
          if (typeof cell === 'number') return true;
          const p = Normalizer.parseAmount(cell);
          return !p.isBlank && p.value > 0;
        });

        if (normDate.isValid && hasNumbers) {
          const rowObj = {};
          headers.forEach((h, hIdx) => {
            rowObj[h] = row[hIdx] !== undefined ? row[hIdx] : '';
            rowObj[hIdx] = row[hIdx] !== undefined ? row[hIdx] : '';
          });
          extractedRows.push(rowObj);
          lastTransaction = rowObj;
        } else if (lastTransaction && descVal && !normDate.isValid && !hasNumbers) {
          const descHeader = mapping.description ? mapping.description.header : headers[descColIdx];
          const existingDesc = lastTransaction[descHeader] || lastTransaction[descColIdx] || '';
          const updatedDesc = `${existingDesc} ${descVal}`.trim();
          lastTransaction[descHeader] = updatedDesc;
          lastTransaction[descColIdx] = updatedDesc;
          ignoredRowsCount++;
        } else {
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
        throw new Error('Excel file is password protected. Please unlock it first.');
      }
      throw err;
    }
  },

  findBestSheet(workbook) {
    let bestSheet = workbook.SheetNames[0];
    let maxScore = -1;
    for (const name of workbook.SheetNames) {
      const sheet = workbook.Sheets[name];
      if (!sheet || !sheet['!ref']) continue;
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: false });
      let score = Math.min(rows.length, 50);
      const previewText = rows.slice(0, 30).map(r => r.join(' ').toLowerCase()).join(' ');
      this.HEADER_KEYWORDS.forEach(kw => {
        if (previewText.includes(kw)) score += 10;
      });
      if (score > maxScore) { maxScore = score; bestSheet = name; }
    }
    return { sheetName: bestSheet, score: maxScore };
  },

  findHeaderRow(rows) {
    let bestIndex = -1, maxMatches = -1, bestHeaders = [];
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
      if (matchCount > maxMatches && matchCount >= 3) {
        maxMatches = matchCount;
        bestIndex = r;
        bestHeaders = candidateHeaders;
      }
    }
    if (bestIndex === -1 && rows.length > 0) {
      bestIndex = 0;
      bestHeaders = rows[0].map((cell, i) => String(cell != null ? cell : '').trim() || `Column_${i + 1}`);
    }
    return { headerIndex: bestIndex, headers: bestHeaders };
  }
};

if (typeof window !== 'undefined') window.ExcelParser = ExcelParser;
if (typeof module !== 'undefined' && module.exports) module.exports = ExcelParser;
