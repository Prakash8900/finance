/**
 * PDF Parser for Fibbl Bank Statement Converter
 * Coordinate-based multi-page table reconstruction using PDF.js.
 * Scores ALL candidate transaction headers across ALL pages (never fooled by
 * summary tables or "DEBIT/CREDIT CARD" disclaimers), handles SBI Relationship
 * Summary, ICICI, HDFC, Axis, Kotak, CSB & generic Indian bank statements.
 */
const PDFParser = {
  HEADER_KEYWORDS: [
    'value date', 'transaction date', 'txn date', 'post date', 'posting date', 'date',
    'transaction reference', 'transaction remarks', 'transaction details', 'transaction description',
    'narration', 'description', 'particulars', 'remarks', 'details',
    'ref.no./chq.no.', 'ref/chq', 'ref no', 'chq no', 'cheque number', 'cheque no', 's no', 's.no',
    'withdrawal amount(inr)', 'withdrawal amount', 'withdrawal', 'debit amount', 'debit', 'paid out',
    'deposit amount(inr)', 'deposit amount', 'deposit', 'credit amount', 'credit', 'paid in',
    'available balance', 'closing balance', 'running balance', 'balance(inr)', 'balance'
  ],

  STOP_SIGNALS: [
    /^legends?\s+used\s+in\s+account\s+statement/i,
    /^legends?\s+used/i,
    /^legend\b/i,
    /^notes?\s*[:\-]/i,
    /^disclaimer\b/i,
    /^terms\s+(and|&)\s+conditions/i,
    /^important\s+information/i,
    /^statement\s+summary/i,
    /^transaction\s+summary/i,
    /^account\s+summary/i,
    /^total\s+debits?/i,
    /^total\s+credits?/i,
    /^total\s+withdrawal/i,
    /^total\s+deposit/i,
    /^grand\s+total/i,
    /^page\s+total/i,
    /^your\s+closing\s+balance/i,
    /^closing\s+balance\b/i,
    /^\*?\s*all\s+dates\s+are\s+in/i,
    /^contents\s+of\s+this\s+statement/i,
    /^this\s+is\s+a\s+computer\s+generated/i,
    /^end\s+of\s+statement/i,
    /^registered\s+office/i,
    /^visit\s+https?:/i,
    /^customer\s+care/i,
    /^\s*\d{1,2}\.\s+[A-Z0-9]{2,8}\s*-\s*[A-Za-z]/
  ],

  PAGE_CHROME_SIGNALS: [
    /^visit\s+https?:/i,
    /^customer\s+care\s+(number|email)/i,
    /^page\s+\d+\s+of\s+\d+/i,
    /^\d+\s+of\s+\d+$/i,
    /^welcome\s+/i,
    /^as\s+on\s+\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}/i,
    /^please\s+do\s+not\s+share/i,
    /^each\s+depositor\s+is\s+insured/i
  ],

  OPENING_BAL_REGEX: /(?:your\s+)?(?:opening|brought\s+forward|b\/f)\s+balance\b/i,
  DATE_REGEX: /^(?:\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{1,2}[\s\/\-\.][a-zA-Z]{3}[\s\/\-\.]\d{2,4}|\d{4}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2})/,

  async parse(arrayBuffer, filename = '', onProgress = null, password = null) {
    if (!window.pdfjsLib) {
      throw new Error('PDF reader needs internet once to load PDF.js.');
    }
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    if (onProgress) onProgress({ stage: 'READING', message: password ? 'Unlocking PDF...' : 'Reading PDF document...' });

    const isPasswordErr = (e) => {
      if (!e) return false;
      return e.name === 'PasswordException' ||
        e.code === 1 || e.code === 2 ||
        (e.message && e.message.toLowerCase().includes('password'));
    };

    const makePasswordError = (e) => {
      const isWrong = (e && e.code === 2) || (password && password.length > 0);
      const pwErr = new Error(
        isWrong
          ? 'Incorrect password. Please try again.'
          : 'This PDF is password protected. Enter the password to unlock.'
      );
      pwErr.code = isWrong ? 'PASSWORD_INCORRECT' : 'PASSWORD_REQUIRED';
      return pwErr;
    };

    let pdfDoc;
    const rawBytes = new Uint8Array(arrayBuffer);
    const baseOpts = {
      data: rawBytes.slice(),
      cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
      cMapPacked: true
    };
    if (password) baseOpts.password = password;

    try {
      const loadingTask = pdfjsLib.getDocument(baseOpts);
      pdfDoc = await loadingTask.promise;
    } catch (err) {
      if (isPasswordErr(err)) {
        throw makePasswordError(err);
      }
      // Retry without web worker in case worker CDN is blocked in strict webviews/iframes
      try {
        const fallbackOpts = {
          data: rawBytes.slice(),
          disableWorker: true,
          cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
          cMapPacked: true
        };
        if (password) fallbackOpts.password = password;
        const fallbackTask = pdfjsLib.getDocument(fallbackOpts);
        pdfDoc = await fallbackTask.promise;
      } catch (err2) {
        if (isPasswordErr(err2)) {
          throw makePasswordError(err2);
        }
        throw new Error(`Failed to read PDF: ${(err2 && err2.message) || (err && err.message) || 'Unsupported file'}`);
      }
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
      const items = textContent.items || [];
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
        rawText: fullTextAccumulator, extractedRows: [], headers: [], openingBalance: null,
        debug: { fileType: 'PDF', pagesDetected: numPages, textExtraction: 'OCR needed', headerFound: false, transactionRowsDetected: 0, legendDetected: false, legendRowsIgnored: 0 }
      };
    }

    if (onProgress) onProgress({ stage: 'DETECTING', message: 'Detecting transaction table...' });
    const reconstruction = this.reconstructTableTransactions(allPagesData);

    if (!reconstruction.tableFound || reconstruction.extractedRows.length === 0) {
      return {
        success: false, isScanned: false, tableFound: false, numPages, bankInfo, pdfDoc,
        rawText: fullTextAccumulator, extractedRows: [], headers: reconstruction.headers || [],
        openingBalance: reconstruction.openingBalance,
        debug: { fileType: 'PDF', pagesDetected: numPages, textExtraction: 'Unformatted layout', headerFound: reconstruction.tableFound, transactionRowsDetected: 0, legendDetected: false, legendRowsIgnored: 0 }
      };
    }

    return {
      success: true, isScanned: false, tableFound: true, numPages, bankInfo,
      headers: reconstruction.headers, extractedRows: reconstruction.extractedRows,
      openingBalance: reconstruction.openingBalance,
      ignoredRowsCount: reconstruction.ignoredRowsCount, totalSourceRows: reconstruction.totalLinesCount,
      columnDetection: reconstruction.columnDetection, rawText: fullTextAccumulator,
      legendFound: reconstruction.legendDetected, legendRowsIgnored: reconstruction.legendRowsIgnored,
      debug: {
        fileType: 'PDF', pagesDetected: numPages, textExtraction: 'Successful',
        headerFound: true, headerPage: reconstruction.headerPage,
        transactionRowsDetected: reconstruction.extractedRows.length,
        legendDetected: reconstruction.legendDetected, legendRowsIgnored: reconstruction.legendRowsIgnored,
        openingBalance: reconstruction.openingBalance
      }
    };
  },

  cleanToken(str) {
    if (str === null || str === undefined) return '';
    const trimmed = String(str).replace(/\u00a0/g, ' ').trim();
    if (!trimmed || trimmed.toLowerCase() === 'null') return '';
    return trimmed;
  },

  groupItemsIntoLines(items) {
    if (!items || items.length === 0) return [];
    const validItems = items.filter(it => {
      const s = this.cleanToken(it && it.str);
      return s.length > 0;
    });
    validItems.sort((a, b) => {
      const yA = a.transform[5], yB = b.transform[5];
      return Math.abs(yA - yB) > 3.5 ? yB - yA : a.transform[4] - b.transform[4];
    });
    const lines = [];
    let currentLine = [], currentY = null;
    validItems.forEach(item => {
      const x = item.transform[4];
      const y = item.transform[5];
      const str = this.cleanToken(item.str);
      const width = item.width && item.width > 0 ? item.width : str.length * 4.8;
      if (currentY === null || Math.abs(y - currentY) <= 3.5) {
        currentLine.push({ x, y, width, str });
        if (currentY === null) currentY = y;
      } else {
        if (currentLine.length > 0) { currentLine.sort((a, b) => a.x - b.x); lines.push(currentLine); }
        currentLine = [{ x, y, width, str }];
        currentY = y;
      }
    });
    if (currentLine.length > 0) { currentLine.sort((a, b) => a.x - b.x); lines.push(currentLine); }
    return lines;
  },

  findCandidateHeaders(allPagesData) {
    const candidates = [];
    for (const pageData of allPagesData) {
      const pageWidth = pageData.width || 600;
      for (let lineIdx = 0; lineIdx < pageData.lines.length; lineIdx++) {
        const lineItems = pageData.lines[lineIdx];
        const fullLine = lineItems.map(it => it.str).join(' ').trim();
        const lower = fullLine.toLowerCase();

        // Skip disclaimers/sentences that are clearly not table headers
        if (fullLine.length > 180 || lineItems.length < 3) continue;
        if (/do not share|insured by|considered correct|terms and conditions|customer care|registered office/i.test(lower)) continue;

        const cols = this.extractColumnBoundsFromHeaderLine(lineItems, pageWidth);
        if (cols.length < 3) continue;

        const names = cols.map(c => c.name);
        const detection = BankDetector.detectColumns(names);
        const m = detection.mapping;

        // Require at least Date + (Debit/Credit/Amount OR (Description + Balance))
        const hasAmountCol = Boolean(m.debit || m.credit || m.amount);
        if (!m.date || (!hasAmountCol && !(m.description && m.balance))) continue;

        // Compute header quality score
        let score = 0;
        if (m.date) score += 20;
        if (m.description) score += 15;
        if (m.debit && m.credit) score += 25;
        else if (m.amount) score += 15;
        if (m.balance) score += 15;
        if (m.refNo) score += 10;
        score += Math.min(cols.length, 8) * 2;

        // Also handle rare case where header cell is split vertically across 2 lines
        candidates.push({
          pageNum: pageData.pageNum,
          lineIdx,
          headerColumns: cols,
          headerTokens: names,
          columnDetection: detection,
          headerScore: score
        });
      }
    }
    return candidates;
  },

  extractOpeningBalanceFromLine(fullLineStr) {
    if (!this.OPENING_BAL_REGEX.test(fullLineStr)) return null;
    // Strip the date part (e.g. "on 01-11-26:") before picking the numeric balance
    const withoutDate = fullLineStr.replace(/\b\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}\b/g, ' ');
    const matches = withoutDate.match(/-?\d[\d,]*\.\d{1,2}|-?\d{1,3}(?:,\d{2,3})+|\b\d+\b/g);
    if (!matches || matches.length === 0) return null;
    const raw = matches[matches.length - 1];
    const parsed = Normalizer.parseAmount(raw);
    if (parsed.isBlank) return null;
    const isDr = /\bdr\b/i.test(withoutDate.slice(-15));
    return isDr ? -Math.abs(parsed.value) : parsed.value;
  },

  extractWithHeader(allPagesData, candidate) {
    const { pageNum: headerPage, lineIdx: headerLineIdx, headerColumns, headerTokens, columnDetection } = candidate;
    const m = columnDetection.mapping;
    const extractedRows = [];
    let ignoredRowsCount = 0;
    let legendDetected = false;
    let legendRowsIgnored = 0;
    let lastTransaction = null;
    let totalLinesCount = 0;
    let openingBalance = null;
    let started = false;

    const headerSet = new Set(headerTokens.map(h => h.toLowerCase()));

    for (const pageData of allPagesData) {
      if (legendDetected) break;
      for (let lineIdx = 0; lineIdx < pageData.lines.length; lineIdx++) {
        totalLinesCount++;
        const lineItems = pageData.lines[lineIdx];
        const fullLineStr = lineItems.map(it => it.str).join(' ').trim();
        if (!fullLineStr) { ignoredRowsCount++; continue; }

        if (!started) {
          if (pageData.pageNum === headerPage && lineIdx === headerLineIdx) {
            started = true;
          }
          ignoredRowsCount++;
          continue;
        }

        // Skip repeated page chrome (footer/header URLs, page X of Y)
        if (this.PAGE_CHROME_SIGNALS.some(p => p.test(fullLineStr))) {
          ignoredRowsCount++;
          continue;
        }

        // Skip repeated column header lines on subsequent pages
        const exactHeaderHits = lineItems.filter(it => headerSet.has(it.str.toLowerCase())).length;
        if (exactHeaderHits >= Math.min(3, headerTokens.length)) {
          ignoredRowsCount++;
          continue;
        }

        // Capture statement opening balance row if present
        if (openingBalance === null && this.OPENING_BAL_REGEX.test(fullLineStr)) {
          const ob = this.extractOpeningBalanceFromLine(fullLineStr);
          if (ob !== null) openingBalance = ob;
          ignoredRowsCount++;
          continue;
        }

        // Stop on legends / closing balance / footer disclaimers
        if (this.STOP_SIGNALS.some(pattern => pattern.test(fullLineStr))) {
          legendDetected = true;
          legendRowsIgnored++;
          break;
        }

        const rowCells = this.mapTokensToColumns(lineItems, headerColumns, m);
        const dateHeader = m.date ? m.date.header : headerTokens[0];
        const dateCell = rowCells[dateHeader] || '';
        const firstToken = lineItems[0] ? lineItems[0].str : '';
        const dateMatch = this.DATE_REGEX.test(dateCell) || this.DATE_REGEX.test(firstToken) || this.DATE_REGEX.test(fullLineStr.substring(0, 15));

        const hasNumericValues = Object.keys(rowCells).some(colName => {
          if (/date|s\.?no|ref|chq|cheque/i.test(colName)) return false;
          const p = Normalizer.parseAmount(rowCells[colName]);
          return !p.isBlank && p.value > 0;
        });

        if (dateMatch && hasNumericValues) {
          const rowObj = {};
          headerTokens.forEach(h => { rowObj[h] = rowCells[h] !== undefined ? rowCells[h] : ''; });
          if (!rowObj[dateHeader]) rowObj[dateHeader] = firstToken;
          extractedRows.push(rowObj);
          lastTransaction = rowObj;
        } else if (lastTransaction && !dateMatch && !hasNumericValues) {
          // Ignore obvious single-token noise or footer remnants
          if (fullLineStr.length > 2 && !/^[\-\*\•\|]+$/.test(fullLineStr)) {
            const descCol = (m.description && m.description.header)
              || headerTokens.find(h => /remark|narration|desc|particular|reference/i.test(h))
              || headerTokens[1];
            lastTransaction[descCol] = ((lastTransaction[descCol] || '') + ' ' + fullLineStr).trim();
          }
          ignoredRowsCount++;
        } else {
          ignoredRowsCount++;
        }
      }
    }

    return {
      tableFound: true,
      headerPage,
      headers: headerTokens,
      extractedRows,
      openingBalance,
      ignoredRowsCount,
      totalLinesCount,
      columnDetection,
      legendDetected,
      legendRowsIgnored
    };
  },

  reconstructTableTransactions(allPagesData) {
    const candidates = this.findCandidateHeaders(allPagesData);
    if (candidates.length === 0) {
      return {
        tableFound: false, headerPage: null, headers: [], extractedRows: [],
        openingBalance: null, ignoredRowsCount: 0, totalLinesCount: 0,
        legendDetected: false, legendRowsIgnored: 0
      };
    }

    let bestResult = null;
    let bestScore = -1;

    for (const candidate of candidates) {
      const result = this.extractWithHeader(allPagesData, candidate);
      // Strongly prefer the table that actually yields valid transaction rows
      const totalScore = result.extractedRows.length * 100 + candidate.headerScore;
      if (result.extractedRows.length > 0 && totalScore > bestScore) {
        bestScore = totalScore;
        bestResult = result;
      } else if (!bestResult && candidate.headerScore > bestScore) {
        bestScore = candidate.headerScore;
        bestResult = result;
      }
    }

    return bestResult;
  },

  extractColumnBoundsFromHeaderLine(headerItems, pageWidth = 800) {
    if (!headerItems || headerItems.length === 0) return [];
    const sorted = [...headerItems].sort((a, b) => a.x - b.x);
    const mergedHeaders = [];
    let curHeader = null;
    sorted.forEach(item => {
      if (!curHeader) {
        curHeader = { name: item.str, minX: item.x, maxX: item.x + item.width };
      } else if (item.x - curHeader.maxX < 20) {
        curHeader.name = `${curHeader.name} ${item.str}`.trim();
        curHeader.maxX = Math.max(curHeader.maxX, item.x + item.width);
      } else {
        mergedHeaders.push(curHeader);
        curHeader = { name: item.str, minX: item.x, maxX: item.x + item.width };
      }
    });
    if (curHeader) mergedHeaders.push(curHeader);

    return mergedHeaders.map((cur, i) => {
      const prev = i > 0 ? mergedHeaders[i - 1] : null;
      const next = i < mergedHeaders.length - 1 ? mergedHeaders[i + 1] : null;
      return {
        name: cur.name,
        rawMinX: cur.minX,
        rawMaxX: cur.maxX,
        minX: prev ? (prev.maxX + cur.minX) / 2 : 0,
        maxX: next ? (cur.maxX + next.minX) / 2 : pageWidth,
        center: (cur.minX + cur.maxX) / 2
      };
    });
  },

  isNumericToken(str) {
    if (!str) return false;
    const s = str.replace(/₹|\$|€|£|\b(inr|rs\.?|dr|cr)\b/gi, '').replace(/[(),]/g, '').trim();
    return /^-?\d+(?:\.\d{1,2})?$/.test(s);
  },

  mapTokensToColumns(lineItems, headerColumns, mapping = {}) {
    const cells = {};
    headerColumns.forEach(col => { cells[col.name] = ''; });

    const numericColNames = new Set(
      [mapping.debit, mapping.credit, mapping.amount, mapping.balance]
        .filter(Boolean)
        .map(m => m.header)
    );
    const refColName = mapping.refNo ? mapping.refNo.header : null;
    const descColName = mapping.description ? mapping.description.header : null;
    const dateColName = mapping.date ? mapping.date.header : null;

    lineItems.forEach(item => {
      const str = this.cleanToken(item.str);
      if (!str) return;
      const tokenLeft = item.x;
      const tokenRight = item.x + item.width;
      const tokenCenter = item.x + item.width / 2;

      let matchedCol = null;

      // Special case: date token at the far left matches Date column directly
      if (dateColName && this.DATE_REGEX.test(str) && tokenLeft < (headerColumns[0].maxX + 15)) {
        matchedCol = headerColumns.find(c => c.name === dateColName);
      }

      // Special case: numeric tokens right-align under Credit/Debit/Balance headers!
      if (!matchedCol && this.isNumericToken(str) && numericColNames.size > 0) {
        const numCols = headerColumns.filter(c => numericColNames.has(c.name));
        if (numCols.length > 0 && tokenRight >= numCols[0].rawMinX - 18) {
          let bestDiff = Infinity;
          numCols.forEach(col => {
            // Distance between token right edge and header right edge (or slightly padded)
            const diffRight = Math.abs(tokenRight - (col.rawMaxX + 10));
            const diffCenter = Math.abs(tokenCenter - col.center);
            const inBand = tokenRight >= col.minX && tokenLeft <= col.maxX + 12;
            const d = inBand ? Math.min(diffRight, diffCenter) : Math.min(diffRight, diffCenter) + 100;
            if (d < bestDiff) { bestDiff = d; matchedCol = col; }
          });
        }
      }

      // Special case: standalone '-' placeholder under Ref.No./Chq.No.
      if (!matchedCol && str === '-' && refColName) {
        const rCol = headerColumns.find(c => c.name === refColName);
        if (rCol && tokenCenter >= rCol.rawMinX - 10 && tokenCenter <= rCol.rawMaxX + 18) {
          matchedCol = rCol;
        }
      }

      // Default: left-to-right band matching with fallback to nearest center
      if (!matchedCol) {
        matchedCol = headerColumns.find(col => tokenCenter >= col.minX && tokenCenter <= col.maxX);
      }
      if (!matchedCol && descColName) {
        const dCol = headerColumns.find(c => c.name === descColName);
        if (dCol && tokenLeft >= headerColumns[0].rawMaxX && tokenLeft < dCol.maxX) {
          matchedCol = dCol;
        }
      }
      if (!matchedCol) {
        let minDiff = Infinity;
        headerColumns.forEach(col => {
          const diff = Math.abs(tokenCenter - col.center);
          if (diff < minDiff) { minDiff = diff; matchedCol = col; }
        });
      }

      if (matchedCol) {
        cells[matchedCol.name] = cells[matchedCol.name] ? `${cells[matchedCol.name]} ${str}` : str;
      }
    });

    return cells;
  }
};

if (typeof window !== 'undefined') window.PDFParser = PDFParser;
if (typeof module !== 'undefined' && module.exports) module.exports = PDFParser;
