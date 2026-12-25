/**
 * PDF Parser for Fibbl Bank Statement Converter
 * Coordinate-based multi-page table reconstruction using PDF.js.
 */
const PDFParser = {
  HEADER_KEYWORDS: [
    'value date', 'transaction date', 'txn date', 'date', 'posting date',
    'transaction remarks', 'narration', 'description', 'particulars', 'remarks', 'details',
    'cheque number', 'cheque no', 'chq no', 'ref no', 'reference number', 's no', 's.no',
    'withdrawal amount(inr)', 'withdrawal amount', 'withdrawal', 'debit amount', 'debit', 'dr', 'paid out',
    'deposit amount(inr)', 'deposit amount', 'deposit', 'credit amount', 'credit', 'cr', 'paid in',
    'balance(inr)', 'balance', 'closing balance', 'available balance', 'running balance'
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
    /^closing\s+balance\s*:/i,
    /^end\s+of\s+statement/i,
    /^registered\s+office/i,
    /^customer\s+care/i,
    /^\s*\d{1,2}\.\s+[A-Z0-9]{2,8}\s*-\s*[A-Za-z]/
  ],

  DATE_REGEX: /^(?:\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{1,2}[\/\-\.][a-zA-Z]{3}[\/\-\.]\d{2,4}|\d{4}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2})/,

  async parse(arrayBuffer, filename = '', onProgress = null) {
    if (!window.pdfjsLib) {
      throw new Error('PDF reader needs internet once to load PDF.js.');
    }
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    if (onProgress) onProgress({ stage: 'READING', message: 'Reading PDF document...' });

    let pdfDoc;
    try {
      const loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(arrayBuffer),
        cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
        cMapPacked: true
      });
      pdfDoc = await loadingTask.promise;
    } catch (err) {
      if (err.name === 'PasswordException' || (err.message && err.message.toLowerCase().includes('password'))) {
        throw new Error('PDF is password protected. Please unlock the PDF first.');
      }
      throw new Error(`Failed to read PDF: ${err.message || 'Unsupported file'}`);
    }

    const numPages = pdfDoc.numPages;
    let fullTextAccumulator = '';
    const allPagesData = [];
    let totalTextChars = 0;

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      if (onProgress) {
        onProgress({ stage: 'EXTRACTING_PAGE', page: pageNum, totalPages: numPages, message: `Reading page ${pageNum} of ${numPages}...` });
      }
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.0 });
      const textContent = await page.getTextContent({ normalizeWhitespace: true });
      const items = textContent.items;
      const lines = this.groupItemsIntoLines(items);
      allPagesData.push({ pageNum, lines, width: viewport.width, height: viewport.height });
      const pageText = items.map(i => i.str).join(' ');
      totalTextChars += pageText.trim().length;
      fullTextAccumulator += ` ${pageText}`;
    }

    const bankInfo = BankDetector.detectBank(fullTextAccumulator, filename);
    const avgCharsPerPage = totalTextChars / (numPages || 1);
    const isScanned = avgCharsPerPage < 50 || allPagesData.every(p => p.lines.length < 2);

    if (isScanned) {
      return {
        success: false, isScanned: true, tableFound: false, numPages, bankInfo, pdfDoc,
        rawText: fullTextAccumulator, extractedRows: [], headers: [],
        debug: { fileType: 'PDF', pagesDetected: numPages, textExtraction: 'OCR needed', headerFound: false, transactionRowsDetected: 0, legendDetected: false, legendRowsIgnored: 0 }
      };
    }

    if (onProgress) onProgress({ stage: 'DETECTING', message: 'Detecting transaction table...' });
    const reconstruction = this.reconstructTableTransactions(allPagesData);

    if (!reconstruction.tableFound || reconstruction.extractedRows.length === 0) {
      return {
        success: false, isScanned: false, tableFound: false, numPages, bankInfo, pdfDoc,
        rawText: fullTextAccumulator, extractedRows: [], headers: reconstruction.headers || [],
        debug: { fileType: 'PDF', pagesDetected: numPages, textExtraction: 'Unformatted layout', headerFound: reconstruction.tableFound, transactionRowsDetected: 0, legendDetected: false, legendRowsIgnored: 0 }
      };
    }

    return {
      success: true, isScanned: false, tableFound: true, numPages, bankInfo,
      headers: reconstruction.headers, extractedRows: reconstruction.extractedRows,
      ignoredRowsCount: reconstruction.ignoredRowsCount, totalSourceRows: reconstruction.totalLinesCount,
      columnDetection: reconstruction.columnDetection, rawText: fullTextAccumulator,
      legendFound: reconstruction.legendDetected, legendRowsIgnored: reconstruction.legendRowsIgnored,
      debug: {
        fileType: 'PDF', pagesDetected: numPages, textExtraction: 'Successful',
        headerFound: true, headerPage: reconstruction.headerPage,
        transactionRowsDetected: reconstruction.extractedRows.length,
        legendDetected: reconstruction.legendDetected, legendRowsIgnored: reconstruction.legendRowsIgnored
      }
    };
  },

  groupItemsIntoLines(items) {
    if (!items || items.length === 0) return [];
    const validItems = items.filter(it => it.str && it.str.trim().length > 0);
    validItems.sort((a, b) => {
      const yA = a.transform[5], yB = b.transform[5];
      return Math.abs(yA - yB) > 3.5 ? yB - yA : a.transform[4] - b.transform[4];
    });
    const lines = [];
    let currentLine = [], currentY = null;
    validItems.forEach(item => {
      const x = item.transform[4], y = item.transform[5], width = item.width || item.str.length * 6;
      if (currentY === null || Math.abs(y - currentY) <= 3.5) {
        currentLine.push({ x, y, width, str: item.str });
        if (currentY === null) currentY = y;
      } else {
        if (currentLine.length > 0) { currentLine.sort((a, b) => a.x - b.x); lines.push(currentLine); }
        currentLine = [{ x, y, width, str: item.str }];
        currentY = y;
      }
    });
    if (currentLine.length > 0) { currentLine.sort((a, b) => a.x - b.x); lines.push(currentLine); }
    return lines;
  },

  reconstructTableTransactions(allPagesData) {
    let tableFound = false, headerPage = null, headerColumns = [], headerTokens = [];
    for (const pageData of allPagesData) {
      for (let lineIdx = 0; lineIdx < pageData.lines.length; lineIdx++) {
        const lineItems = pageData.lines[lineIdx];
        const lineStr = lineItems.map(it => it.str.trim()).join(' ').toLowerCase();
        let matchCount = 0;
        for (const kw of this.HEADER_KEYWORDS) { if (lineStr.includes(kw)) matchCount++; }
        if (matchCount >= 3) {
          tableFound = true;
          headerPage = pageData.pageNum;
          headerColumns = this.extractColumnBoundsFromHeaderLine(lineItems, pageData.width || 800);
          headerTokens = headerColumns.map(c => c.name);
          break;
        }
      }
      if (tableFound) break;
    }

    if (!tableFound || headerColumns.length < 3) {
      return { tableFound: false, headers: [], extractedRows: [], ignoredRowsCount: 0, totalLinesCount: 0, legendDetected: false, legendRowsIgnored: 0 };
    }

    const columnDetection = BankDetector.detectColumns(headerTokens);
    const extractedRows = [];
    let ignoredRowsCount = 0, legendDetected = false, legendRowsIgnored = 0, lastTransaction = null, totalLinesCount = 0, startExtracting = false;

    for (const pageData of allPagesData) {
      if (legendDetected) break;
      for (let lineIdx = 0; lineIdx < pageData.lines.length; lineIdx++) {
        totalLinesCount++;
        const lineItems = pageData.lines[lineIdx];
        const fullLineStr = lineItems.map(it => it.str.trim()).join(' ').trim();
        if (!fullLineStr) { ignoredRowsCount++; continue; }

        if (!startExtracting) {
          if (pageData.pageNum === headerPage && lineItems.some(it => headerTokens.some(ht => ht.includes(it.str.trim())))) {
            startExtracting = true;
          }
          ignoredRowsCount++;
          continue;
        }

        const isHeaderRepeat = lineItems.filter(it => headerTokens.some(ht => ht === it.str.trim())).length >= 3;
        if (isHeaderRepeat) { ignoredRowsCount++; continue; }

        if (this.STOP_SIGNALS.some(pattern => pattern.test(fullLineStr))) {
          legendDetected = true;
          legendRowsIgnored++;
          break;
        }

        const rowCells = this.mapTokensToColumns(lineItems, headerColumns);
        const dateCell = rowCells['Transaction Date'] || rowCells['Value Date'] || rowCells['Date'] || rowCells['Txn Date'] || rowCells[headerTokens[0]] || '';
        const firstToken = lineItems[0] ? lineItems[0].str.trim() : '';
        const dateMatch = this.DATE_REGEX.test(dateCell) || this.DATE_REGEX.test(firstToken) || this.DATE_REGEX.test(fullLineStr.substring(0, 15));

        const hasNumericValues = Object.keys(rowCells).some(colName => {
          if (/date|s\.?no/i.test(colName)) return false;
          const p = Normalizer.parseAmount(rowCells[colName]);
          return !p.isBlank && p.value > 0;
        });

        if (dateMatch && hasNumericValues) {
          const rowObj = {};
          headerTokens.forEach(h => { rowObj[h] = rowCells[h] !== undefined ? rowCells[h] : ''; });
          if (!rowObj.Date && !rowObj['Transaction Date'] && !rowObj['Value Date']) rowObj.Date = firstToken;
          extractedRows.push(rowObj);
          lastTransaction = rowObj;
        } else if (lastTransaction && !dateMatch && !hasNumericValues) {
          const descCol = headerTokens.find(h => /remark|narration|desc|particular/i.test(h)) || headerTokens[1];
          lastTransaction[descCol] = ((lastTransaction[descCol] || '') + ' ' + fullLineStr).trim();
          ignoredRowsCount++;
        } else {
          ignoredRowsCount++;
        }
      }
    }

    return { tableFound: true, headerPage, headers: headerTokens, extractedRows, ignoredRowsCount, totalLinesCount, columnDetection, legendDetected, legendRowsIgnored };
  },

  extractColumnBoundsFromHeaderLine(headerItems, pageWidth = 800) {
    if (!headerItems || headerItems.length === 0) return [];
    const sorted = [...headerItems].sort((a, b) => a.x - b.x);
    const mergedHeaders = [];
    let curHeader = null;
    sorted.forEach(item => {
      if (!curHeader) curHeader = { name: item.str.trim(), minX: item.x, maxX: item.x + item.width };
      else if (item.x - curHeader.maxX < 25) {
        curHeader.name = `${curHeader.name} ${item.str.trim()}`.trim();
        curHeader.maxX = Math.max(curHeader.maxX, item.x + item.width);
      } else {
        mergedHeaders.push(curHeader);
        curHeader = { name: item.str.trim(), minX: item.x, maxX: item.x + item.width };
      }
    });
    if (curHeader) mergedHeaders.push(curHeader);

    return mergedHeaders.map((cur, i) => {
      const prev = i > 0 ? mergedHeaders[i - 1] : null;
      const next = i < mergedHeaders.length - 1 ? mergedHeaders[i + 1] : null;
      return {
        name: cur.name,
        minX: prev ? (prev.maxX + cur.minX) / 2 : 0,
        maxX: next ? (cur.maxX + next.minX) / 2 : pageWidth,
        center: (cur.minX + cur.maxX) / 2
      };
    });
  },

  mapTokensToColumns(lineItems, headerColumns) {
    const cells = {};
    headerColumns.forEach(col => { cells[col.name] = ''; });
    lineItems.forEach(item => {
      const tokenX = item.x + item.width / 2;
      const str = item.str.trim();
      if (!str) return;
      let matchedCol = headerColumns.find(col => tokenX >= col.minX && tokenX <= col.maxX);
      if (!matchedCol) {
        let minDiff = Infinity;
        headerColumns.forEach(col => {
          const diff = Math.abs(tokenX - col.center);
          if (diff < minDiff) { minDiff = diff; matchedCol = col; }
        });
      }
      if (matchedCol) cells[matchedCol.name] = cells[matchedCol.name] ? `${cells[matchedCol.name]} ${str}` : str;
    });
    return cells;
  }
};

if (typeof window !== 'undefined') window.PDFParser = PDFParser;
if (typeof module !== 'undefined' && module.exports) module.exports = PDFParser;
