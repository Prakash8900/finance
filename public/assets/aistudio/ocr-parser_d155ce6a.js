/**
 * OCR Parser for Scanned / Image-based Bank Statements
 * Fibble Bank Statement Converter
 * Uses Tesseract.js running 100% client-side in the browser.
 */

const OCRParser = {
  STOP_SIGNALS: [
    /^legends?\s+used\s+in\s+account\s+statement/i,
    /^legends?\s+used/i,
    /^legend\b/i,
    /^notes\b/i,
    /^disclaimer\b/i,
    /^terms\s+(and|&)\s+conditions/i,
    /^important\s+information/i,
    /^statement\s+summary/i,
    /^\s*\d{1,2}\.\s+[A-Z0-9]{2,8}\s*-\s*[A-Za-z]/
  ],

  /**
   * Process a scanned PDF or image with Tesseract.js OCR
   * @param {Object} pdfDoc - PDF.js Document object or image blob
   * @param {Function} onProgress - Callback for OCR progress
   * @returns {Promise<Object>}
   */
  async process(pdfDoc, onProgress = null) {
    if (!window.Tesseract) {
      throw new Error('Tesseract.js library is not loaded. Please ensure an internet connection or verify script inclusion.');
    }

    const numPages = pdfDoc.numPages || 1;
    let fullOcrText = '';
    const ocrLines = [];

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      if (onProgress) {
        onProgress({
          stage: 'OCR_PAGE_START',
          page: pageNum,
          totalPages: numPages,
          percent: 0,
          message: `OCR processing page ${pageNum} of ${numPages}...`
        });
      }

      // Render PDF page to canvas at 2x scale for sharp OCR
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 2.0 });

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      canvas.height = viewport.height;
      canvas.width = viewport.width;

      await page.render({
        canvasContext: ctx,
        viewport: viewport
      }).promise;

      // Run Tesseract OCR on rendered canvas
      const ocrResult = await Tesseract.recognize(
        canvas,
        'eng',
        {
          logger: m => {
            if (m.status === 'recognizing text' && onProgress) {
              const progressPct = Math.round((m.progress || 0) * 100);
              onProgress({
                stage: 'OCR_PROGRESS',
                page: pageNum,
                totalPages: numPages,
                percent: progressPct,
                message: `OCR processing page ${pageNum} of ${numPages} (${progressPct}%)...`
              });
            }
          }
        }
      );

      const pageText = ocrResult.data ? ocrResult.data.text : '';
      fullOcrText += `\n--- PAGE ${pageNum} ---\n` + pageText;

      // Split into lines
      const lines = pageText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      lines.forEach(line => {
        ocrLines.push({ pageNum, text: line });
      });
    }

    if (onProgress) onProgress({ stage: 'OCR_DONE', message: 'OCR completed. Detecting transactions...' });

    // Parse extracted OCR text into transactions
    const parsedTransactions = this.parseOcrLines(ocrLines);

    return {
      success: true,
      isOCR: true,
      numPages,
      rawText: fullOcrText,
      headers: ['Date', 'Description', 'Ref/Cheque No.', 'Debit', 'Credit', 'Balance'],
      extractedRows: parsedTransactions.rows,
      ignoredRowsCount: parsedTransactions.ignoredCount,
      totalSourceRows: ocrLines.length,
      warningCount: parsedTransactions.rows.length,
      legendDetected: parsedTransactions.legendDetected,
      legendRowsIgnored: parsedTransactions.legendRowsIgnored
    };
  },

  /**
   * Parse extracted OCR lines into structured transaction objects
   * @param {Array<Object>} ocrLines
   * @returns {Object}
   */
  parseOcrLines(ocrLines) {
    const rows = [];
    let ignoredCount = 0;
    let currentTx = null;
    let legendDetected = false;
    let legendRowsIgnored = 0;

    // Date regex (DD-MM-YYYY, DD/MM/YYYY, DD-MMM-YYYY, YYYY-MM-DD)
    const datePattern = /\b(\d{1,2}[\/\-\.](?:\d{1,2}|[a-zA-Z]{3})[\/\-\.]\d{2,4}|\d{4}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2})\b/;

    // Number extraction regex
    const numberPattern = /\b\d{1,3}(?:,\d{2,3})*(?:\.\d{2})\b/g;

    for (let i = 0; i < ocrLines.length; i++) {
      const { text, pageNum } = ocrLines[i];
      const cleaned = text.replace(/[\|\[\]\{\}\_]/g, ' ').replace(/\s{2,}/g, ' ').trim();
      if (!cleaned || cleaned.length < 4) {
        ignoredCount++;
        continue;
      }

      // Check STOP SIGNALS
      if (this.STOP_SIGNALS.some(pattern => pattern.test(cleaned))) {
        legendDetected = true;
        legendRowsIgnored = ocrLines.length - i;
        ignoredCount += legendRowsIgnored;
        break; // STOP IMMEDIATELY!
      }

      // Check header / footer garbage
      if (/detailed\s+statement|account\s+number|branch|ifsc|page\s+\d+|customer\s+care/i.test(cleaned)) {
        ignoredCount++;
        continue;
      }

      const dateMatch = cleaned.match(datePattern);

      if (dateMatch) {
        if (currentTx) {
          rows.push(currentTx);
        }

        const dateStr = dateMatch[1];
        let remainder = cleaned.replace(dateMatch[0], '').trim();

        // Extract numbers from the line
        const numbers = remainder.match(numberPattern) || [];

        let debit = '';
        let credit = '';
        let balance = '';
        let desc = remainder;

        // Strip numbers from description
        numbers.forEach(num => {
          desc = desc.replace(num, '');
        });
        desc = desc.replace(/[\(\)\-]/g, '').trim();

        if (numbers.length >= 2) {
          balance = numbers[numbers.length - 1];
          const txAmt = numbers[numbers.length - 2];

          // Check if Dr or Cr
          if (/\b(dr|debit|out|withdrawal)\b/i.test(cleaned)) {
            debit = txAmt;
          } else {
            credit = txAmt;
          }
        } else if (numbers.length === 1) {
          balance = numbers[0];
        }

        currentTx = {
          Date: dateStr,
          Description: desc || 'OCR Extracted Transaction',
          'Ref/Cheque No.': '',
          Debit: debit,
          Credit: credit,
          Balance: balance,
          isOcrRow: true,
          ocrConfidenceWarning: 'OCR extracted row — please review values for accuracy.'
        };
      } else {
        // Line continuation
        if (currentTx) {
          currentTx.Description = (currentTx.Description + ' ' + cleaned).trim();
        } else {
          ignoredCount++;
        }
      }
    }

    if (currentTx) {
      rows.push(currentTx);
    }

    return { rows, ignoredCount, legendDetected, legendRowsIgnored };
  }
};

if (typeof window !== 'undefined') {
  window.OCRParser = OCRParser;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = OCRParser;
}
