/**
 * PDF Parser for Fibble Bank Statement Converter
 *
 * Implements:
 * 1. Multi-Page Coordinate-Based Table Reconstruction (PDF.js)
 * 2. Relative X-coordinate column boundary detection based on table header
 * 3. Strict table boundary detection with immediate stop on Legends / Footers
 * 4. Multi-line wrapped transaction description aggregator
 * 5. Automatic scanned PDF detection and detailed diagnostic telemetry
 */

const PDFParser = {
  // Table header matching patterns
  HEADER_KEYWORDS: [
    'value date', 'transaction date', 'txn date', 'date', 'posting date',
    'transaction remarks', 'narration', 'description', 'particulars', 'remarks', 'details',
    'cheque number', 'cheque no', 'chq no', 'ref no', 'reference number', 's no', 's.no',
    'withdrawal amount(inr)', 'withdrawal amount', 'withdrawal', 'debit amount', 'debit', 'dr', 'paid out',
    'deposit amount(inr)', 'deposit amount', 'deposit', 'credit amount', 'credit', 'cr', 'paid in',
    'balance(inr)', 'balance', 'closing balance', 'available balance', 'running balance'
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

  // Date regex matching standard Indian and international formats
  DATE_REGEX: /^(?:\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{1,2}[\/\-\.][a-zA-Z]{3}[\/\-\.]\d{2,4}|\d{4}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2})/,

  /**
   * Parse a PDF ArrayBuffer
   * @param {ArrayBuffer} arrayBuffer
   * @param {string} filename
   * @param {Function} onProgress - Callback for progress updates
   * @returns {Promise<Object>}
   */
  async parse(arrayBuffer, filename = '', onProgress = null) {
    if (!window.pdfjsLib) {
      throw new Error('PDF.js library is not loaded. Please ensure an internet connection or verify script inclusion.');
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
        throw new Error('PDF is password protected. Please unlock the PDF and try again.');
      }
      throw new Error(`Failed to read PDF: ${err.message || 'Corrupted or unsupported file'}`);
    }

    const numPages = pdfDoc.numPages;
    if (onProgress) onProgress({ stage: 'EXTRACTING', message: `Extracting text from ${numPages} page${numPages > 1 ? 's' : ''}...` });

    let fullTextAccumulator = '';
    const allPagesData = [];
    let totalTextChars = 0;

    // STEP 2 & 3: Process EVERY page and extract text with spatial coordinates (x, y, width, height)
    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      if (onProgress) {
        onProgress({
          stage: 'EXTRACTING_PAGE',
          page: pageNum,
          totalPages: numPages,
          message: `Extracting page ${pageNum} of ${numPages}...`
        });
      }

      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.0 });
      const textContent = await page.getTextContent({ normalizeWhitespace: true });
      const items = textContent.items;

      // Group items into horizontal lines based on Y proximity
      const lines = this.groupItemsIntoLines(items);
      allPagesData.push({ pageNum, lines, width: viewport.width, height: viewport.height });

      const pageText = items.map(i => i.str).join(' ');
      totalTextChars += pageText.trim().length;
      fullTextAccumulator += ` ${pageText}`;
    }

    // Detect Bank from accumulated text & filename
    const bankInfo = BankDetector.detectBank(fullTextAccumulator, filename);

    // Scanned PDF detection heuristic: if average chars per page < 50
    const avgCharsPerPage = totalTextChars / (numPages || 1);
    const isScanned = avgCharsPerPage < 50 || allPagesData.every(p => p.lines.length < 2);

    if (isScanned) {
      return {
        success: false,
        isScanned: true,
        tableFound: false,
        numPages,
        bankInfo,
        pdfDoc,
        rawText: fullTextAccumulator,
        extractedRows: [],
        headers: [],
        debug: {
          fileType: 'PDF',
          pagesDetected: numPages,
          textExtraction: 'OCR needed (Scanned PDF detected)',
          headerFound: false,
          headerPage: null,
          transactionRowsDetected: 0,
          legendDetected: false,
          legendRowsIgnored: 0
        }
      };
    }

    // STEP 4 to 9: Reconstruct Table using Relative X-Coordinates & Boundary Detection
    if (onProgress) onProgress({ stage: 'DETECTING', message: 'Locating transaction table & columns...' });

    const reconstruction = this.reconstructTableTransactions(allPagesData, bankInfo);

    if (!reconstruction.tableFound || reconstruction.extractedRows.length === 0) {
      return {
        success: false,
        isScanned: false,
        tableFound: false,
        numPages,
        bankInfo,
        pdfDoc,
        rawText: fullTextAccumulator,
        extractedRows: [],
        headers: reconstruction.headers || [],
        debug: {
          fileType: 'PDF',
          pagesDetected: numPages,
          textExtraction: 'Successful (Table text unformatted)',
          headerFound: reconstruction.tableFound,
          headerPage: reconstruction.headerPage,
          transactionRowsDetected: 0,
          legendDetected: false,
          legendRowsIgnored: 0
        }
      };
    }

    return {
      success: true,
      isScanned: false,
      tableFound: true,
      numPages,
      bankInfo,
      headers: reconstruction.headers,
      extractedRows: reconstruction.extractedRows,
      ignoredRowsCount: reconstruction.ignoredRowsCount,
      totalSourceRows: reconstruction.totalLinesCount,
      columnDetection: reconstruction.columnDetection,
      rawText: fullTextAccumulator,
      debug: {
        fileType: 'PDF',
        pagesDetected: numPages,
        textExtraction: 'Successful',
        headerFound: true,
        headerPage: reconstruction.headerPage,
        transactionRowsDetected: reconstruction.extractedRows.length,
        legendDetected: reconstruction.legendDetected,
        legendRowsIgnored: reconstruction.legendRowsIgnored
      }
    };
  },

  /**
   * Group PDF text items by vertical coordinate into sorted horizontal lines
   * @param {Array<Object>} items
   * @returns {Array<Array<Object>>}
   */
  groupItemsIntoLines(items) {
    if (!items || items.length === 0) return [];

    const validItems = items.filter(it => it.str && it.str.trim().length > 0);

    // Sort by Y descending (top of page first), then X ascending (left to right)
    validItems.sort((a, b) => {
      const yA = a.transform[5];
      const yB = b.transform[5];
      if (Math.abs(yA - yB) > 3.5) {
        return yB - yA;
      }
      return a.transform[4] - b.transform[4];
    });

    const lines = [];
    let currentLine = [];
    let currentY = null;

    validItems.forEach(item => {
      const x = item.transform[4];
      const y = item.transform[5];
      const width = item.width || (item.str.length * 6);

      if (currentY === null || Math.abs(y - currentY) <= 3.5) {
        currentLine.push({ x, y, width, str: item.str });
        if (currentY === null) currentY = y;
      } else {
        if (currentLine.length > 0) {
          currentLine.sort((a, b) => a.x - b.x);
          lines.push(currentLine);
        }
        currentLine = [{ x, y, width, str: item.str }];
        currentY = y;
      }
    });

    if (currentLine.length > 0) {
      currentLine.sort((a, b) => a.x - b.x);
      lines.push(currentLine);
    }

    return lines;
  },

  /**
   * Reconstruct table rows from grouped multi-page lines using relative X-coordinates
   * @param {Array<Object>} allPagesData
   * @param {Object} bankInfo
   * @returns {Object}
   */
  reconstructTableTransactions(allPagesData, bankInfo) {
    let tableFound = false;
    let headerPage = null;
    let headerColumns = [];
    let headerTokens = [];

    // STEP 5: Detect the transaction table header on earliest page
    for (const pageData of allPagesData) {
      for (let lineIdx = 0; lineIdx < pageData.lines.length; lineIdx++) {
        const lineItems = pageData.lines[lineIdx];
        const lineStr = lineItems.map(it => it.str.trim()).join(' ').toLowerCase();

        let matchCount = 0;
        const matchedHeaders = [];

        // Check against known bank table header keywords
        for (const kw of this.HEADER_KEYWORDS) {
          if (lineStr.includes(kw)) {
            matchCount++;
            matchedHeaders.push(kw);
          }
        }

        if (matchCount >= 3) {
          tableFound = true;
          headerPage = pageData.pageNum;

          // Build column boundaries from header line items
          headerColumns = this.extractColumnBoundsFromHeaderLine(lineItems, pageData.width || 800);
          headerTokens = headerColumns.map(c => c.name);
          break;
        }
      }
      if (tableFound) break;
    }

    // If no header found, fallback to standard column layout
    if (!tableFound || headerColumns.length < 3) {
      return {
        tableFound: false,
        headers: [],
        extractedRows: [],
        ignoredRowsCount: 0,
        totalLinesCount: 0,
        legendDetected: false,
        legendRowsIgnored: 0
      };
    }

    const columnDetection = BankDetector.detectColumns(headerTokens);

    // STEP 6 to 9: Extract transaction rows strictly within table boundary across all pages
    const extractedRows = [];
    let ignoredRowsCount = 0;
    let legendDetected = false;
    let legendRowsIgnored = 0;
    let lastTransaction = null;
    let totalLinesCount = 0;

    let startExtracting = false;

    for (const pageData of allPagesData) {
      if (legendDetected) break; // STOPPED by legend / footer

      for (let lineIdx = 0; lineIdx < pageData.lines.length; lineIdx++) {
        totalLinesCount++;
        const lineItems = pageData.lines[lineIdx];
        const fullLineStr = lineItems.map(it => it.str.trim()).join(' ').trim();

        if (!fullLineStr) {
          ignoredRowsCount++;
          continue;
        }

        // Before header on page 1, skip pre-table metadata (logo, account search, etc.)
        if (!startExtracting) {
          if (pageData.pageNum === headerPage && lineItems.some(it => headerTokens.includes(it.str.trim()))) {
            startExtracting = true;
          }
          ignoredRowsCount++;
          continue;
        }

        // Check if repeating page header on subsequent pages
        const isHeaderRepeat = lineItems.filter(it => headerTokens.includes(it.str.trim())).length >= 3;
        if (isHeaderRepeat) {
          ignoredRowsCount++;
          continue;
        }

        // Check STOP CONDITION (Legends, Notes, Disclaimers, Summaries)
        const isStopSignal = this.STOP_SIGNALS.some(pattern => pattern.test(fullLineStr));
        if (isStopSignal) {
          legendDetected = true;
          legendRowsIgnored++;
          break; // STOP IMMEDIATELY!
        }

        // Map line tokens to column slots using relative X-coordinates
        const rowCells = this.mapTokensToColumns(lineItems, headerColumns);

        // Check if row begins with a valid date in Date column (or first token)
        const dateCell = rowCells['Transaction Date'] || rowCells['Value Date'] || rowCells['Date'] || rowCells['Txn Date'] || rowCells[headerTokens[0]] || '';
        const firstToken = lineItems[0] ? lineItems[0].str.trim() : '';
        const dateMatch = this.DATE_REGEX.test(dateCell) || this.DATE_REGEX.test(firstToken) || this.DATE_REGEX.test(fullLineStr.substring(0, 15));

        // Check for numeric values (Withdrawal, Deposit, Balance, Amount)
        const hasNumericValues = Object.keys(rowCells).some(colName => {
          if (/date|s\.?no/i.test(colName)) return false;
          const val = rowCells[colName];
          const p = Normalizer.parseAmount(val);
          return !p.isBlank && p.value > 0;
        });

        if (dateMatch && hasNumericValues) {
          // Valid new transaction row
          const rowObj = {};
          headerTokens.forEach(h => {
            rowObj[h] = rowCells[h] !== undefined ? rowCells[h] : '';
          });

          // Ensure Date field is populated
          if (!rowObj.Date && !rowObj['Transaction Date'] && !rowObj['Value Date']) {
            rowObj.Date = firstToken;
          }

          extractedRows.push(rowObj);
          lastTransaction = rowObj;
        } else if (lastTransaction && !dateMatch && !hasNumericValues) {
          // Wrapped multi-line transaction description
          const descCol = headerTokens.find(h => /remark|narration|desc|particular/i.test(h)) || headerTokens[1];
          const currentDesc = lastTransaction[descCol] || '';
          const appendedText = (currentDesc + ' ' + fullLineStr).trim();

          lastTransaction[descCol] = appendedText;
          ignoredRowsCount++;
        } else {
          // Intermediate non-transaction line
          ignoredRowsCount++;
        }
      }
    }

    return {
      tableFound: true,
      headerPage,
      headers: headerTokens,
      extractedRows,
      ignoredRowsCount,
      totalLinesCount,
      columnDetection,
      legendDetected,
      legendRowsIgnored
    };
  },

  /**
   * Extract X-coordinate boundary ranges for each column based on header line items
   * @param {Array<Object>} headerItems
   * @param {number} pageWidth
   * @returns {Array<Object>}
   */
  extractColumnBoundsFromHeaderLine(headerItems, pageWidth = 800) {
    if (!headerItems || headerItems.length === 0) return [];

    // Filter and sort items left to right
    const sorted = [...headerItems].sort((a, b) => a.x - b.x);

    // Merge adjacent text items that form a multi-word header (e.g. "Value" and "Date", or "Withdrawal" and "Amount(INR)")
    const mergedHeaders = [];
    let curHeader = null;

    sorted.forEach(item => {
      if (!curHeader) {
        curHeader = {
          name: item.str.trim(),
          minX: item.x,
          maxX: item.x + item.width
        };
      } else {
        const gap = item.x - curHeader.maxX;
        if (gap < 25) {
          // Combine multi-word header
          curHeader.name = `${curHeader.name} ${item.str.trim()}`.trim();
          curHeader.maxX = Math.max(curHeader.maxX, item.x + item.width);
        } else {
          mergedHeaders.push(curHeader);
          curHeader = {
            name: item.str.trim(),
            minX: item.x,
            maxX: item.x + item.width
          };
        }
      }
    });

    if (curHeader) mergedHeaders.push(curHeader);

    // Calculate mid-points for column intervals
    const columns = [];
    for (let i = 0; i < mergedHeaders.length; i++) {
      const cur = mergedHeaders[i];
      const prev = i > 0 ? mergedHeaders[i - 1] : null;
      const next = i < mergedHeaders.length - 1 ? mergedHeaders[i + 1] : null;

      const leftX = prev ? (prev.maxX + cur.minX) / 2 : 0;
      const rightX = next ? (cur.maxX + next.minX) / 2 : pageWidth;

      columns.push({
        name: cur.name,
        minX: leftX,
        maxX: rightX,
        center: (cur.minX + cur.maxX) / 2
      });
    }

    return columns;
  },

  /**
   * Assign line tokens to appropriate columns based on X coordinates
   * @param {Array<Object>} lineItems
   * @param {Array<Object>} headerColumns
   * @returns {Object}
   */
  mapTokensToColumns(lineItems, headerColumns) {
    const cells = {};
    headerColumns.forEach(col => {
      cells[col.name] = '';
    });

    lineItems.forEach(item => {
      const tokenX = item.x + (item.width / 2);
      const str = item.str.trim();
      if (!str) return;

      // Find the matching column by X range
      let matchedCol = headerColumns.find(col => tokenX >= col.minX && tokenX <= col.maxX);

      if (!matchedCol) {
        // Find closest column center
        let minDiff = Infinity;
        headerColumns.forEach(col => {
          const diff = Math.abs(tokenX - col.center);
          if (diff < minDiff) {
            minDiff = diff;
            matchedCol = col;
          }
        });
      }

      if (matchedCol) {
        const existing = cells[matchedCol.name] || '';
        cells[matchedCol.name] = existing ? `${existing} ${str}` : str;
      }
    });

    return cells;
  }
};

if (typeof window !== 'undefined') {
  window.PDFParser = PDFParser;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = PDFParser;
}
