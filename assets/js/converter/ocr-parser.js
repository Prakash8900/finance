/**
 * OCR Parser for Scanned / Image-based Bank Statements
 * Uses Tesseract.js loaded on-demand inside the browser.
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

  async process(pdfDoc, onProgress = null) {
    if (!window.Tesseract) {
      throw new Error('OCR requires internet once to load Tesseract.js.');
    }
    const numPages = pdfDoc.numPages || 1;
    let fullOcrText = '';
    const ocrLines = [];

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      if (onProgress) onProgress({ stage: 'OCR_PAGE_START', page: pageNum, totalPages: numPages, percent: 0, message: `Scanning page ${pageNum} of ${numPages}...` });
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.height = viewport.height;
      canvas.width = viewport.width;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;

      const ocrResult = await Tesseract.recognize(canvas, 'eng', {
        logger: m => {
          if (m.status === 'recognizing text' && onProgress) {
            const pct = Math.round((m.progress || 0) * 100);
            onProgress({ stage: 'OCR_PROGRESS', page: pageNum, totalPages: numPages, percent: pct, message: `OCR page ${pageNum}/${numPages} (${pct}%)` });
          }
        }
      });

      const pageText = ocrResult.data ? ocrResult.data.text : '';
      fullOcrText += `\n--- PAGE ${pageNum} ---\n` + pageText;
      pageText.split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach(line => ocrLines.push({ pageNum, text: line }));
    }

    const parsed = this.parseOcrLines(ocrLines);
    return {
      success: true, isOCR: true, numPages, rawText: fullOcrText,
      headers: ['Date', 'Description', 'Ref/Cheque No.', 'Debit', 'Credit', 'Balance'],
      extractedRows: parsed.rows, ignoredRowsCount: parsed.ignoredCount,
      totalSourceRows: ocrLines.length, warningCount: parsed.rows.length,
      legendDetected: parsed.legendDetected, legendRowsIgnored: parsed.legendRowsIgnored
    };
  },

  parseOcrLines(ocrLines) {
    const rows = [];
    let ignoredCount = 0, currentTx = null, legendDetected = false, legendRowsIgnored = 0;
    const datePattern = /\b(\d{1,2}[\/\-\.](?:\d{1,2}|[a-zA-Z]{3})[\/\-\.]\d{2,4}|\d{4}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2})\b/;
    const numberPattern = /\b\d{1,3}(?:,\d{2,3})*(?:\.\d{2})\b/g;

    for (let i = 0; i < ocrLines.length; i++) {
      const cleaned = ocrLines[i].text.replace(/[\|\[\]\{\}\_]/g, ' ').replace(/\s{2,}/g, ' ').trim();
      if (!cleaned || cleaned.length < 4) { ignoredCount++; continue; }
      if (this.STOP_SIGNALS.some(pattern => pattern.test(cleaned))) {
        legendDetected = true; legendRowsIgnored = ocrLines.length - i; ignoredCount += legendRowsIgnored; break;
      }
      if (/detailed\s+statement|account\s+number|branch|ifsc|page\s+\d+|customer\s+care/i.test(cleaned)) {
        ignoredCount++; continue;
      }

      const dateMatch = cleaned.match(datePattern);
      if (dateMatch) {
        if (currentTx) rows.push(currentTx);
        const dateStr = dateMatch[1];
        const remainder = cleaned.replace(dateMatch[0], '').trim();
        const numbers = remainder.match(numberPattern) || [];
        let debit = '', credit = '', balance = '', desc = remainder;
        numbers.forEach(num => { desc = desc.replace(num, ''); });
        desc = desc.replace(/[\(\)\-]/g, '').trim();

        if (numbers.length >= 2) {
          balance = numbers[numbers.length - 1];
          const txAmt = numbers[numbers.length - 2];
          if (/\b(dr|debit|out|withdrawal)\b/i.test(cleaned)) debit = txAmt;
          else credit = txAmt;
        } else if (numbers.length === 1) {
          balance = numbers[0];
        }

        currentTx = {
          Date: dateStr, Description: desc || 'OCR Transaction', 'Ref/Cheque No.': '',
          Debit: debit, Credit: credit, Balance: balance, isOcrRow: true
        };
      } else if (currentTx) {
        currentTx.Description = (currentTx.Description + ' ' + cleaned).trim();
      } else {
        ignoredCount++;
      }
    }
    if (currentTx) rows.push(currentTx);
    return { rows, ignoredCount, legendDetected, legendRowsIgnored };
  }
};

if (typeof window !== 'undefined') window.OCRParser = OCRParser;
if (typeof module !== 'undefined' && module.exports) module.exports = OCRParser;
