/**
 * Fibble Bank Statement Converter - Main Application Controller
 * Pure client-side processing, reactive validation, and Excel generation.
 */

// Application State
const AppState = {
  selectedFile: null,
  fileBuffer: null,
  fileType: null, // 'pdf' | 'excel' | 'csv'
  detectedBank: { id: 'GENERIC', name: 'Generic Bank Statement', isRecognized: false },
  rawHeaders: [],
  extractedRows: [],
  columnMapping: {},
  transactions: [],
  validationReport: null,
  deletedRows: [], // For undo
  activeFilter: 'all', // 'all' | 'valid' | 'warning' | 'error' | 'duplicate'
  searchQuery: '',
  sourceRowCount: 0,
  ignoredRowCount: 0,
  isProcessing: false,
  ocrConfidenceNotice: false
};

// DOM Element References
const DOM = {
  // Upload Zone
  dropZone: document.getElementById('dropZone'),
  fileInput: document.getElementById('fileInput'),
  btnBrowse: document.getElementById('btnBrowse'),
  fileInfoBox: document.getElementById('fileInfoBox'),
  fileNameDisplay: document.getElementById('fileNameDisplay'),
  fileSizeDisplay: document.getElementById('fileSizeDisplay'),
  btnRemoveFile: document.getElementById('btnRemoveFile'),
  btnConvert: document.getElementById('btnConvert'),

  // Sample Preset Buttons
  samplePresetsContainer: document.getElementById('samplePresetsContainer'),

  // Processing Progress
  processingCard: document.getElementById('processingCard'),
  progressStatusText: document.getElementById('progressStatusText'),
  progressBarFill: document.getElementById('progressBarFill'),
  progressPercentText: document.getElementById('progressPercentText'),

  // Results & Dashboard Sections
  resultsSection: document.getElementById('resultsSection'),
  bankBadge: document.getElementById('bankBadge'),
  bankNameText: document.getElementById('bankNameText'),
  btnEditMapping: document.getElementById('btnEditMapping'),

  // Summary Metrics
  metricSourceRows: document.getElementById('metricSourceRows'),
  metricDetectedRows: document.getElementById('metricDetectedRows'),
  metricIgnoredRows: document.getElementById('metricIgnoredRows'),
  metricConvertedRows: document.getElementById('metricConvertedRows'),
  metricWarnings: document.getElementById('metricWarnings'),
  metricErrors: document.getElementById('metricErrors'),

  // Validation Card
  validationBadge: document.getElementById('validationBadge'),
  valOpeningBal: document.getElementById('valOpeningBal'),
  valTotalCredit: document.getElementById('valTotalCredit'),
  valTotalDebit: document.getElementById('valTotalDebit'),
  valExpectedClosing: document.getElementById('valExpectedClosing'),
  valActualClosing: document.getElementById('valActualClosing'),
  valSummaryText: document.getElementById('valSummaryText'),
  duplicateAlertBanner: document.getElementById('duplicateAlertBanner'),
  duplicateAlertCount: document.getElementById('duplicateAlertCount'),

  // Filter & Search Controls
  searchInput: document.getElementById('searchInput'),
  filterTabs: document.querySelectorAll('.filter-tab'),
  tableCountLabel: document.getElementById('tableCountLabel'),
  btnAddRow: document.getElementById('btnAddRow'),
  btnUndoDelete: document.getElementById('btnUndoDelete'),

  // Transactions Table
  transactionsTbody: document.getElementById('transactionsTbody'),
  emptyTableMessage: document.getElementById('emptyTableMessage'),

  // Fibble Mapping & Download
  btnCopyMapping: document.getElementById('btnCopyMapping'),
  btnDownloadExcel: document.getElementById('btnDownloadExcel'),
  downloadFilenamePreview: document.getElementById('downloadFilenamePreview'),
  downloadSafetyNote: document.getElementById('downloadSafetyNote'),

  // Modals & Toast
  mappingModal: document.getElementById('mappingModal'),
  mappingModalClose: document.getElementById('mappingModalClose'),
  mappingSelectDate: document.getElementById('mappingSelectDate'),
  mappingSelectDesc: document.getElementById('mappingSelectDesc'),
  mappingSelectRef: document.getElementById('mappingSelectRef'),
  mappingSelectDebit: document.getElementById('mappingSelectDebit'),
  mappingSelectCredit: document.getElementById('mappingSelectCredit'),
  mappingSelectAmount: document.getElementById('mappingSelectAmount'),
  mappingSelectType: document.getElementById('mappingSelectType'),
  mappingSelectBalance: document.getElementById('mappingSelectBalance'),
  btnApplyMapping: document.getElementById('btnApplyMapping'),

  rowDetailModal: document.getElementById('rowDetailModal'),
  rowDetailModalClose: document.getElementById('rowDetailModalClose'),
  rowDetailContent: document.getElementById('rowDetailContent'),

  toastContainer: document.getElementById('toastContainer')
};

// ==========================================
// Initialization & Event Listeners
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  initSamplePresets();
  initDragAndDrop();
  initFileUpload();
  initTableInteractions();
  initModals();
  initDownloadActions();
});

/**
 * Toast Notification Helper
 */
function showToast(message, type = 'info', duration = 3500) {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type} animate-fade-in`;
  
  const icon = type === 'success' ? '✓' : type === 'error' ? '✕' : type === 'warning' ? '⚠️' : 'ℹ';
  toast.innerHTML = `
    <span class="toast-icon">${icon}</span>
    <span class="toast-msg">${escapeHtml(message)}</span>
  `;

  DOM.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('toast-fade-out');
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ==========================================
// Sample Presets Setup
// ==========================================
function initSamplePresets() {
  if (!DOM.samplePresetsContainer) return;

  DOM.samplePresetsContainer.innerHTML = '';
  SampleData.PRESETS.forEach(preset => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-preset';
    btn.innerHTML = `
      <span class="preset-name">${escapeHtml(preset.name)}</span>
      <span class="preset-desc">${escapeHtml(preset.description)}</span>
    `;
    btn.addEventListener('click', () => loadSamplePreset(preset.id));
    DOM.samplePresetsContainer.appendChild(btn);
  });
}

/**
 * Load a sample preset directly
 */
function loadSamplePreset(presetId) {
  const result = SampleData.loadPreset(presetId);

  AppState.selectedFile = { name: result.preset.filename, size: 45000 };
  AppState.fileType = 'excel';
  AppState.detectedBank = result.bankInfo;
  AppState.rawHeaders = result.headers;
  AppState.columnMapping = result.columnDetection.mapping;
  AppState.sourceRowCount = result.totalSourceRows;
  AppState.ignoredRowCount = result.ignoredRowsCount;
  AppState.transactions = result.validationReport.transactions;
  AppState.validationReport = result.validationReport;
  AppState.deletedRows = [];
  AppState.ocrConfidenceNotice = false;

  // Update UI
  displayFileInfo(AppState.selectedFile);
  renderResults();

  showToast(`Loaded sample: ${result.preset.name}`, 'success');
}

// ==========================================
// Drag & Drop and File Upload Handling
// ==========================================
function initDragAndDrop() {
  const dropZone = DOM.dropZone;
  if (!dropZone) return;

  ['dragenter', 'dragover'].forEach(eventName => {
    dropZone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.remove('drag-over');
    });
  });

  dropZone.addEventListener('drop', (e) => {
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      handleFileSelected(files[0]);
    }
  });

  dropZone.addEventListener('click', (e) => {
    if (e.target.closest('#btnRemoveFile') || e.target.closest('#btnConvert')) return;
    DOM.fileInput.click();
  });
}

function initFileUpload() {
  if (DOM.btnBrowse) {
    DOM.btnBrowse.addEventListener('click', () => DOM.fileInput.click());
  }

  if (DOM.fileInput) {
    DOM.fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length > 0) {
        handleFileSelected(e.target.files[0]);
      }
    });
  }

  if (DOM.btnRemoveFile) {
    DOM.btnRemoveFile.addEventListener('click', (e) => {
      e.stopPropagation();
      resetUploadedFile();
    });
  }

  if (DOM.btnConvert) {
    DOM.btnConvert.addEventListener('click', (e) => {
      e.stopPropagation();
      if (AppState.selectedFile) {
        processUploadedFile();
      }
    });
  }
}

function handleFileSelected(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  const validExtensions = ['pdf', 'xls', 'xlsx', 'csv'];

  if (!validExtensions.includes(ext)) {
    showToast('Unsupported format! Please upload a PDF, XLS, XLSX, or CSV file.', 'error');
    return;
  }

  AppState.selectedFile = file;
  AppState.fileType = ext === 'pdf' ? 'pdf' : ext === 'csv' ? 'csv' : 'excel';

  displayFileInfo(file);
}

function displayFileInfo(file) {
  DOM.fileNameDisplay.textContent = file.name;
  DOM.fileSizeDisplay.textContent = formatBytes(file.size);
  DOM.fileInfoBox.classList.remove('hidden');
  DOM.btnConvert.disabled = false;
}

function resetUploadedFile() {
  AppState.selectedFile = null;
  AppState.fileBuffer = null;
  DOM.fileInput.value = '';
  DOM.fileInfoBox.classList.add('hidden');
  DOM.btnConvert.disabled = true;
  DOM.resultsSection.classList.add('hidden');
  DOM.processingCard.classList.add('hidden');
}

function formatBytes(bytes, decimals = 2) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

// ==========================================
// Core File Processing Pipeline
// ==========================================
async function processUploadedFile() {
  if (!AppState.selectedFile) return;

  AppState.isProcessing = true;
  DOM.processingCard.classList.remove('hidden');
  DOM.resultsSection.classList.add('hidden');
  updateProgress(10, 'Reading file locally in browser...');

  try {
    const arrayBuffer = await readFileAsArrayBuffer(AppState.selectedFile);
    AppState.fileBuffer = arrayBuffer;

    if (AppState.fileType === 'pdf') {
      await processPdf(arrayBuffer, AppState.selectedFile.name);
    } else {
      await processExcelOrCsv(arrayBuffer, AppState.selectedFile.name);
    }
  } catch (err) {
    console.error('Processing error:', err);
    DOM.processingCard.classList.add('hidden');
    showToast(err.message || 'An error occurred while processing the file.', 'error', 6000);
  } finally {
    AppState.isProcessing = false;
  }
}

function readFileAsArrayBuffer(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read file from local disk.'));
    reader.readAsArrayBuffer(file);
  });
}

function updateProgress(percent, message) {
  DOM.progressBarFill.style.width = `${percent}%`;
  DOM.progressPercentText.textContent = `${percent}%`;
  DOM.progressStatusText.textContent = message;
}

/**
 * Process Excel / CSV files
 */
async function processExcelOrCsv(arrayBuffer, filename) {
  updateProgress(30, 'Inspecting sheets and table headers...');
  const parseResult = await ExcelParser.parse(arrayBuffer, filename);

  updateProgress(60, `Bank format detected: ${parseResult.bankInfo.name}`);

  AppState.detectedBank = parseResult.bankInfo;
  AppState.rawHeaders = parseResult.headers;
  AppState.extractedRows = parseResult.extractedRows;
  AppState.columnMapping = parseResult.columnDetection.mapping;
  AppState.sourceRowCount = parseResult.totalSourceRows;
  AppState.ignoredRowCount = parseResult.ignoredRowsCount;
  AppState.ocrConfidenceNotice = false;

  updateProgress(80, 'Normalizing transactions & running mathematical validation...');

  // Normalize extracted rows into Fibble transactions
  normalizeAndValidateTransactions();

  updateProgress(100, 'Processing complete!');
  setTimeout(() => {
    DOM.processingCard.classList.add('hidden');
    renderResults();
    showToast(`Successfully converted ${AppState.transactions.length} transactions!`, 'success');
  }, 400);
}

/**
 * Process PDF files (with Scanned OCR fallback)
 */
async function processPdf(arrayBuffer, filename) {
  updateProgress(20, 'Reading PDF document structure...');

  const pdfResult = await PDFParser.parse(arrayBuffer, filename, (prog) => {
    if (prog.stage === 'EXTRACTING_PAGE') {
      const pct = Math.round((prog.page / prog.totalPages) * 40) + 20;
      updateProgress(pct, `Extracting page ${prog.page} of ${prog.totalPages}...`);
    } else {
      updateProgress(45, prog.message);
    }
  });

  if (pdfResult.isScanned) {
    // Trigger OCR Fallback
    updateProgress(50, 'Scanned PDF detected. Initiating local Tesseract OCR...');
    AppState.ocrConfidenceNotice = true;

    const ocrResult = await OCRParser.process(pdfResult.pdfDoc, (ocrProg) => {
      const basePct = 50;
      const ocrSlice = 40;
      const currentPct = basePct + Math.round(((ocrProg.page - 1 + (ocrProg.percent || 0) / 100) / ocrProg.totalPages) * ocrSlice);
      updateProgress(currentPct, ocrProg.message);
    });

    AppState.detectedBank = pdfResult.bankInfo;
    AppState.rawHeaders = ocrResult.headers;
    AppState.extractedRows = ocrResult.extractedRows;
    AppState.columnMapping = BankDetector.detectColumns(ocrResult.headers).mapping;
    AppState.sourceRowCount = ocrResult.totalSourceRows;
    AppState.ignoredRowCount = ocrResult.ignoredRowsCount;

    normalizeAndValidateTransactions();
  } else {
    // Normal text PDF
    AppState.detectedBank = pdfResult.bankInfo;
    AppState.rawHeaders = pdfResult.headers;
    AppState.extractedRows = pdfResult.extractedRows;
    AppState.columnMapping = pdfResult.columnDetection.mapping;
    AppState.sourceRowCount = pdfResult.totalSourceRows;
    AppState.ignoredRowCount = pdfResult.ignoredRowsCount;
    AppState.ocrConfidenceNotice = false;

    normalizeAndValidateTransactions();
  }

  updateProgress(100, 'Processing complete!');
  setTimeout(() => {
    DOM.processingCard.classList.add('hidden');
    renderResults();
    showToast(`Processed ${AppState.transactions.length} transactions from PDF!`, 'success');
  }, 400);
}

/**
 * Normalization & Classification of Raw Extracted Rows
 */
function normalizeAndValidateTransactions() {
  const rows = AppState.extractedRows;
  const mapping = AppState.columnMapping;
  const normalizedList = [];

  rows.forEach((row, index) => {
    // 1. Date
    const rawDate = mapping.date ? (row[mapping.date.header] !== undefined ? row[mapping.date.header] : row[mapping.date.index]) : (row.Date || '');
    const normDate = Normalizer.normalizeDate(rawDate);

    // 2. Description
    const rawDesc = mapping.description ? (row[mapping.description.header] !== undefined ? row[mapping.description.header] : row[mapping.description.index]) : (row.Description || row.Narration || '');
    const normDesc = Normalizer.cleanDescription(rawDesc);

    // 3. Ref/Cheque No.
    const rawRef = mapping.refNo ? (row[mapping.refNo.header] !== undefined ? row[mapping.refNo.header] : row[mapping.refNo.index]) : (row['Ref/Cheque No.'] || '');
    const normRef = Normalizer.extractRefNo(rawRef, normDesc);

    // 4. Debit / Credit / Amount / Type
    const dc = Normalizer.classifyDebitCredit(row, mapping);

    // 5. Balance
    const rawBal = mapping.balance ? (row[mapping.balance.header] !== undefined ? row[mapping.balance.header] : row[mapping.balance.index]) : (row.Balance || '');
    const pBal = Normalizer.parseAmount(rawBal);
    const normBal = !pBal.isBlank ? pBal.value : null;

    normalizedList.push({
      index,
      date: normDate.formatted || String(rawDate || ''),
      rawDate: rawDate,
      dateObj: normDate.dateObj,
      type: dc.type,
      amount: dc.amount,
      description: normDesc,
      refNo: normRef,
      debit: dc.debit,
      credit: dc.credit,
      balance: normBal,
      sourceRow: row,
      isOcrRow: Boolean(row.isOcrRow)
    });
  });

  AppState.transactions = normalizedList;
  AppState.validationReport = Validator.validateTransactions(AppState.transactions);
}

// ==========================================
// UI Rendering & Dashboard Update
// ==========================================
function renderResults() {
  DOM.resultsSection.classList.remove('hidden');

  // 1. Bank Badge
  const bank = AppState.detectedBank;
  DOM.bankBadge.className = `bank-badge ${bank.isRecognized ? 'bank-recognized' : 'bank-generic'}`;
  DOM.bankNameText.textContent = bank.isRecognized ? `Bank format detected: ${bank.name}` : `Bank format: Generic Bank Statement`;

  // 2. Summary Counters
  const val = AppState.validationReport;
  DOM.metricSourceRows.textContent = AppState.sourceRowCount || val.totalCount;
  DOM.metricDetectedRows.textContent = val.totalCount;
  DOM.metricIgnoredRows.textContent = AppState.ignoredRowCount || 0;
  DOM.metricConvertedRows.textContent = val.totalCount;
  DOM.metricWarnings.textContent = val.warningCount;
  DOM.metricErrors.textContent = val.errorCount;

  // 3. Validation Card
  DOM.valOpeningBal.textContent = `₹${formatNumber(val.openingBalance)}`;
  DOM.valTotalCredit.textContent = `₹${formatNumber(val.totalCredit)}`;
  DOM.valTotalDebit.textContent = `₹${formatNumber(val.totalDebit)}`;
  DOM.valExpectedClosing.textContent = `₹${formatNumber(val.expectedClosingBalance)}`;
  DOM.valActualClosing.textContent = `₹${formatNumber(val.actualClosingBalance)}`;

  if (val.isBalanceVerified && val.errorCount === 0) {
    DOM.validationBadge.className = 'status-badge status-valid';
    DOM.validationBadge.innerHTML = '✓ BALANCE VERIFIED';
    DOM.valSummaryText.textContent = AppState.ocrConfidenceNotice
      ? '✓ Data extracted and validated — please review OCR warnings.'
      : '✓ Data validation passed. All transactions and mathematical balances reconcile.';
  } else if (val.errorCount > 0) {
    DOM.validationBadge.className = 'status-badge status-error';
    DOM.validationBadge.innerHTML = '⚠️ ERRORS DETECTED';
    DOM.valSummaryText.textContent = 'Critical errors found (missing dates, invalid types, or zero amounts). Please review and correct.';
  } else {
    DOM.validationBadge.className = 'status-badge status-warning';
    DOM.validationBadge.innerHTML = '⚠️ REVIEW REQUIRED';
    DOM.valSummaryText.textContent = `Balance progression mismatch detected (Expected: ₹${formatNumber(val.expectedClosingBalance)}, Actual: ₹${formatNumber(val.actualClosingBalance)}). Please inspect flagged rows.`;
  }

  // 4. Duplicate Banner
  if (val.duplicateCount > 0) {
    DOM.duplicateAlertBanner.classList.remove('hidden');
    DOM.duplicateAlertCount.textContent = val.duplicateCount;
  } else {
    DOM.duplicateAlertBanner.classList.add('hidden');
  }

  // 5. Download Safety State & Filename Preview
  updateDownloadButtonState();

  // 6. Render Table
  renderTransactionsTable();
}

function formatNumber(num) {
  if (num === null || num === undefined || isNaN(num)) return '0.00';
  return Number(num).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function updateDownloadButtonState() {
  const val = AppState.validationReport;
  const filename = ExcelGenerator.generateFilename(AppState.detectedBank.name, AppState.transactions);
  DOM.downloadFilenamePreview.textContent = filename;

  if (val.errorCount > 0) {
    DOM.btnDownloadExcel.className = 'btn btn-error';
    DOM.btnDownloadExcel.innerHTML = `<span>Fix Errors Before Download (${val.errorCount} errors)</span>`;
    DOM.downloadSafetyNote.textContent = '⚠️ Resolve all red errors before downloading the Fibble Excel file.';
  } else if (val.warningCount > 0 || !val.isBalanceVerified) {
    DOM.btnDownloadExcel.className = 'btn btn-warning';
    DOM.btnDownloadExcel.innerHTML = `<span>Download with Warnings (${val.warningCount} warnings)</span>`;
    DOM.downloadSafetyNote.textContent = 'Data has warnings but is usable for Fibble. You may inspect flagged rows above.';
  } else {
    DOM.btnDownloadExcel.className = 'btn btn-success';
    DOM.btnDownloadExcel.innerHTML = `<span>✓ Ready for Fibble — Download Excel (.xlsx)</span>`;
    DOM.downloadSafetyNote.textContent = '✓ Fully validated and 100% compatible with Fibble Bank Statement Import.';
  }
}

// ==========================================
// Interactive Preview & Inline Table Editing
// ==========================================
function initTableInteractions() {
  // Search Input
  DOM.searchInput.addEventListener('input', (e) => {
    AppState.searchQuery = e.target.value.toLowerCase().trim();
    renderTransactionsTable();
  });

  // Filter Tabs
  DOM.filterTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      DOM.filterTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      AppState.activeFilter = tab.dataset.filter;
      renderTransactionsTable();
    });
  });

  // Add Row Button
  DOM.btnAddRow.addEventListener('click', () => {
    addNewTransactionRow();
  });

  // Undo Delete Button
  DOM.btnUndoDelete.addEventListener('click', () => {
    undoLastDelete();
  });
}

function getFilteredTransactions() {
  let list = AppState.transactions || [];

  // Status Filter
  if (AppState.activeFilter === 'valid') {
    list = list.filter(t => t.status === 'valid');
  } else if (AppState.activeFilter === 'warning') {
    list = list.filter(t => t.status === 'warning' || (t.warnings && t.warnings.length > 0));
  } else if (AppState.activeFilter === 'error') {
    list = list.filter(t => t.status === 'error' || (t.errors && t.errors.length > 0));
  } else if (AppState.activeFilter === 'duplicate') {
    list = list.filter(t => t.warnings && t.warnings.some(w => w.code === 'DUPLICATE_TX'));
  }

  // Search Filter
  if (AppState.searchQuery) {
    const q = AppState.searchQuery;
    list = list.filter(t =>
      (t.date && t.date.toLowerCase().includes(q)) ||
      (t.description && t.description.toLowerCase().includes(q)) ||
      (t.refNo && t.refNo.toLowerCase().includes(q)) ||
      (t.amount && String(t.amount).includes(q)) ||
      (t.type && t.type.toLowerCase().includes(q)) ||
      (t.balance !== null && String(t.balance).includes(q))
    );
  }

  return list;
}

function renderTransactionsTable() {
  const filtered = getFilteredTransactions();
  DOM.tableCountLabel.textContent = `Showing ${filtered.length} of ${AppState.transactions.length} transactions`;

  // Update filter tab counter badges
  const val = AppState.validationReport;
  const tabAll = document.querySelector('.filter-tab[data-filter="all"]');
  const tabValid = document.querySelector('.filter-tab[data-filter="valid"]');
  const tabWarning = document.querySelector('.filter-tab[data-filter="warning"]');
  const tabError = document.querySelector('.filter-tab[data-filter="error"]');
  const tabDup = document.querySelector('.filter-tab[data-filter="duplicate"]');

  if (tabAll) tabAll.textContent = `All (${val.totalCount})`;
  if (tabValid) tabValid.textContent = `Valid (${val.validCount})`;
  if (tabWarning) tabWarning.textContent = `Warnings (${val.warningCount})`;
  if (tabError) tabError.textContent = `Errors (${val.errorCount})`;
  if (tabDup) tabDup.textContent = `Duplicates (${val.duplicateCount})`;

  if (AppState.deletedRows.length > 0) {
    DOM.btnUndoDelete.classList.remove('hidden');
    DOM.btnUndoDelete.textContent = `Undo Delete (${AppState.deletedRows.length})`;
  } else {
    DOM.btnUndoDelete.classList.add('hidden');
  }

  if (filtered.length === 0) {
    DOM.transactionsTbody.innerHTML = '';
    DOM.emptyTableMessage.classList.remove('hidden');
    return;
  }

  DOM.emptyTableMessage.classList.add('hidden');

  let html = '';
  filtered.forEach(tx => {
    const isError = tx.status === 'error';
    const isWarning = tx.status === 'warning';
    const rowClass = isError ? 'row-error' : isWarning ? 'row-warning' : '';

    const statusBadge = isError
      ? `<span class="badge badge-error" title="${escapeHtml(tx.errors.map(e => e.message).join('; '))}">❌ Error</span>`
      : isWarning
      ? `<span class="badge badge-warning" title="${escapeHtml(tx.warnings.map(w => w.message).join('; '))}">⚠️ Warning</span>`
      : `<span class="badge badge-valid">✓ Valid</span>`;

    html += `
      <tr class="${rowClass}" data-index="${tx.index}">
        <td class="cell-index">${tx.index}</td>
        
        <!-- Date -->
        <td>
          <input type="text" class="cell-input cell-date ${tx.errors && tx.errors.some(e => e.code === 'MISSING_DATE') ? 'input-error' : ''}" 
            value="${escapeHtml(tx.date)}" data-field="date" placeholder="DD-MM-YYYY">
        </td>

        <!-- Type -->
        <td>
          <select class="cell-select cell-type" data-field="type">
            <option value="Debit" ${tx.type === 'Debit' ? 'selected' : ''}>Debit</option>
            <option value="Credit" ${tx.type === 'Credit' ? 'selected' : ''}>Credit</option>
            ${tx.type !== 'Debit' && tx.type !== 'Credit' ? `<option value="${escapeHtml(tx.type)}" selected>${escapeHtml(tx.type)}</option>` : ''}
          </select>
        </td>

        <!-- Amount -->
        <td>
          <input type="number" step="0.01" class="cell-input cell-amount cell-num" 
            value="${tx.amount || ''}" data-field="amount">
        </td>

        <!-- Description -->
        <td class="cell-desc-container">
          <input type="text" class="cell-input cell-desc ${tx.errors && tx.errors.some(e => e.code === 'MISSING_DESC') ? 'input-error' : ''}" 
            value="${escapeHtml(tx.description)}" data-field="description" placeholder="Transaction description">
        </td>

        <!-- Ref/Cheque No. -->
        <td>
          <input type="text" class="cell-input cell-ref" 
            value="${escapeHtml(tx.refNo)}" data-field="refNo" placeholder="Ref / Cheque">
        </td>

        <!-- Debit -->
        <td>
          <input type="number" step="0.01" class="cell-input cell-debit cell-num" 
            value="${tx.debit || 0}" data-field="debit">
        </td>

        <!-- Credit -->
        <td>
          <input type="number" step="0.01" class="cell-input cell-credit cell-num" 
            value="${tx.credit || 0}" data-field="credit">
        </td>

        <!-- Balance -->
        <td>
          <input type="number" step="0.01" class="cell-input cell-balance cell-num ${tx.balanceMismatch ? 'input-warning' : ''}" 
            value="${tx.balance !== null && !isNaN(tx.balance) ? tx.balance : ''}" data-field="balance">
        </td>

        <!-- Status -->
        <td class="cell-status">
          ${statusBadge}
        </td>

        <!-- Actions -->
        <td class="cell-actions">
          <button type="button" class="btn-icon btn-inspect" title="Inspect / View Details" data-index="${tx.index}">🔍</button>
          <button type="button" class="btn-icon btn-delete" title="Delete Row" data-index="${tx.index}">🗑️</button>
        </td>
      </tr>
    `;
  });

  DOM.transactionsTbody.innerHTML = html;
  attachCellEventListeners();
}

/**
 * Attach Reactive Event Listeners to Inline Table Cells
 */
function attachCellEventListeners() {
  const tbody = DOM.transactionsTbody;

  // Inline Inputs & Selects
  tbody.querySelectorAll('.cell-input, .cell-select').forEach(el => {
    el.addEventListener('change', (e) => {
      const tr = e.target.closest('tr');
      const index = parseInt(tr.dataset.index, 10);
      const field = e.target.dataset.field;
      const value = e.target.value;

      handleCellEdit(index, field, value);
    });
  });

  // Action Buttons
  tbody.querySelectorAll('.btn-inspect').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const index = parseInt(e.target.dataset.index, 10);
      openRowDetailModal(index);
    });
  });

  tbody.querySelectorAll('.btn-delete').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const index = parseInt(e.target.dataset.index, 10);
      deleteTransactionRow(index);
    });
  });
}

/**
 * Reactive Cell Edit Handler
 */
function handleCellEdit(index, field, value) {
  const tx = AppState.transactions.find(t => t.index === index);
  if (!tx) return;

  if (field === 'type') {
    tx.type = value;
    // REACTIVE RULE: If Type changed from Debit to Credit or vice versa, swap Debit and Credit amounts!
    if (value === 'Debit') {
      tx.debit = tx.amount;
      tx.credit = 0;
    } else if (value === 'Credit') {
      tx.debit = 0;
      tx.credit = tx.amount;
    }
  } else if (field === 'amount') {
    const num = parseFloat(value) || 0;
    tx.amount = Math.abs(num);
    if (tx.type === 'Debit') {
      tx.debit = tx.amount;
      tx.credit = 0;
    } else if (tx.type === 'Credit') {
      tx.debit = 0;
      tx.credit = tx.amount;
    }
  } else if (field === 'debit') {
    const num = parseFloat(value) || 0;
    tx.debit = Math.abs(num);
    if (tx.debit > 0) {
      tx.amount = tx.debit;
      tx.credit = 0;
      tx.type = 'Debit';
    }
  } else if (field === 'credit') {
    const num = parseFloat(value) || 0;
    tx.credit = Math.abs(num);
    if (tx.credit > 0) {
      tx.amount = tx.credit;
      tx.debit = 0;
      tx.type = 'Credit';
    }
  } else if (field === 'balance') {
    tx.balance = value !== '' ? parseFloat(value) : null;
  } else if (field === 'date') {
    const norm = Normalizer.normalizeDate(value);
    tx.date = norm.formatted || value;
  } else if (field === 'description') {
    tx.description = value;
  } else if (field === 'refNo') {
    tx.refNo = value;
  }

  // Re-run critical validation engine dynamically
  revalidateAndRefresh();
}

function deleteTransactionRow(index) {
  const idx = AppState.transactions.findIndex(t => t.index === index);
  if (idx === -1) return;

  const deleted = AppState.transactions.splice(idx, 1)[0];
  AppState.deletedRows.push({ tx: deleted, originalIndex: idx });

  // Re-index remaining transactions
  AppState.transactions.forEach((t, i) => { t.index = i; });

  revalidateAndRefresh();
  showToast(`Deleted row #${index}. You can click "Undo Delete" to restore.`, 'info');
}

function undoLastDelete() {
  if (AppState.deletedRows.length === 0) return;

  const last = AppState.deletedRows.pop();
  AppState.transactions.splice(last.originalIndex, 0, last.tx);

  // Re-index
  AppState.transactions.forEach((t, i) => { t.index = i; });

  revalidateAndRefresh();
  showToast('Restored deleted row!', 'success');
}

function addNewTransactionRow() {
  const newIndex = AppState.transactions.length;
  const today = new Date();
  const d = String(today.getDate()).padStart(2, '0');
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const y = today.getFullYear();

  const prevTx = AppState.transactions[AppState.transactions.length - 1];
  const prevBal = prevTx && prevTx.balance !== null ? prevTx.balance : 0;

  const newTx = {
    index: newIndex,
    date: `${d}-${m}-${y}`,
    rawDate: `${d}-${m}-${y}`,
    type: 'Debit',
    amount: 100,
    description: 'New Transaction',
    refNo: '',
    debit: 100,
    credit: 0,
    balance: Math.round((prevBal - 100) * 100) / 100,
    sourceRow: {}
  };

  AppState.transactions.push(newTx);
  revalidateAndRefresh();
  showToast(`Added new transaction row #${newIndex}`, 'success');
}

function revalidateAndRefresh() {
  AppState.validationReport = Validator.validateTransactions(AppState.transactions);
  renderResults();
}

// ==========================================
// Column Mapping Fallback Modal
// ==========================================
function initModals() {
  // Mapping Modal
  if (DOM.btnEditMapping) {
    DOM.btnEditMapping.addEventListener('click', openColumnMappingModal);
  }
  if (DOM.mappingModalClose) {
    DOM.mappingModalClose.addEventListener('click', closeColumnMappingModal);
  }
  if (DOM.btnApplyMapping) {
    DOM.btnApplyMapping.addEventListener('click', applyManualColumnMapping);
  }

  // Row Detail Modal
  if (DOM.rowDetailModalClose) {
    DOM.rowDetailModalClose.addEventListener('click', closeRowDetailModal);
  }

  // Close modals on clicking backdrop
  window.addEventListener('click', (e) => {
    if (e.target === DOM.mappingModal) closeColumnMappingModal();
    if (e.target === DOM.rowDetailModal) closeRowDetailModal();
  });
}

function openColumnMappingModal() {
  const headers = AppState.rawHeaders || [];
  const selects = [
    { el: DOM.mappingSelectDate, key: 'date' },
    { el: DOM.mappingSelectDesc, key: 'description' },
    { el: DOM.mappingSelectRef, key: 'refNo' },
    { el: DOM.mappingSelectDebit, key: 'debit' },
    { el: DOM.mappingSelectCredit, key: 'credit' },
    { el: DOM.mappingSelectAmount, key: 'amount' },
    { el: DOM.mappingSelectType, key: 'type' },
    { el: DOM.mappingSelectBalance, key: 'balance' }
  ];

  selects.forEach(({ el, key }) => {
    el.innerHTML = '<option value="">— Not Mapped —</option>';
    headers.forEach((h, idx) => {
      const opt = document.createElement('option');
      opt.value = h;
      opt.textContent = `${h} (Col ${idx + 1})`;
      el.appendChild(opt);
    });

    // Set currently detected mapped value
    const cur = AppState.columnMapping[key];
    if (cur && cur.header) {
      el.value = cur.header;
    }
  });

  DOM.mappingModal.classList.remove('hidden');
}

function closeColumnMappingModal() {
  DOM.mappingModal.classList.add('hidden');
}

function applyManualColumnMapping() {
  const newMapping = {
    date: DOM.mappingSelectDate.value ? { header: DOM.mappingSelectDate.value } : null,
    description: DOM.mappingSelectDesc.value ? { header: DOM.mappingSelectDesc.value } : null,
    refNo: DOM.mappingSelectRef.value ? { header: DOM.mappingSelectRef.value } : null,
    debit: DOM.mappingSelectDebit.value ? { header: DOM.mappingSelectDebit.value } : null,
    credit: DOM.mappingSelectCredit.value ? { header: DOM.mappingSelectCredit.value } : null,
    amount: DOM.mappingSelectAmount.value ? { header: DOM.mappingSelectAmount.value } : null,
    type: DOM.mappingSelectType.value ? { header: DOM.mappingSelectType.value } : null,
    balance: DOM.mappingSelectBalance.value ? { header: DOM.mappingSelectBalance.value } : null
  };

  AppState.columnMapping = newMapping;
  normalizeAndValidateTransactions();
  renderResults();
  closeColumnMappingModal();
  showToast('Column mapping updated successfully!', 'success');
}

function openRowDetailModal(index) {
  const tx = AppState.transactions.find(t => t.index === index);
  if (!tx) return;

  let issuesHtml = '';
  if (tx.errors && tx.errors.length > 0) {
    issuesHtml += `
      <div class="modal-issue-box issue-error">
        <h4>Critical Errors:</h4>
        <ul>${tx.errors.map(e => `<li>❌ ${escapeHtml(e.message)}</li>`).join('')}</ul>
      </div>
    `;
  }
  if (tx.warnings && tx.warnings.length > 0) {
    issuesHtml += `
      <div class="modal-issue-box issue-warning">
        <h4>Validation Warnings:</h4>
        <ul>${tx.warnings.map(w => `<li>⚠️ ${escapeHtml(w.message)}</li>`).join('')}</ul>
      </div>
    `;
  }
  if (!issuesHtml) {
    issuesHtml = `<div class="modal-issue-box issue-valid"><p>✓ All mathematical and field checks passed for this transaction.</p></div>`;
  }

  DOM.rowDetailContent.innerHTML = `
    <div class="row-detail-grid">
      <div><strong>Row Index:</strong> ${tx.index}</div>
      <div><strong>Date:</strong> ${escapeHtml(tx.date)}</div>
      <div><strong>Type:</strong> ${escapeHtml(tx.type)}</div>
      <div><strong>Amount:</strong> ₹${formatNumber(tx.amount)}</div>
      <div><strong>Debit:</strong> ₹${formatNumber(tx.debit)}</div>
      <div><strong>Credit:</strong> ₹${formatNumber(tx.credit)}</div>
      <div><strong>Balance:</strong> ₹${formatNumber(tx.balance)}</div>
      <div><strong>Ref / Cheque No.:</strong> ${escapeHtml(tx.refNo) || '<em>None</em>'}</div>
    </div>
    <div style="margin-top:12px;"><strong>Description:</strong></div>
    <div class="modal-desc-box">${escapeHtml(tx.description)}</div>
    ${tx.expectedBalance !== null ? `<div style="margin-top:8px;"><strong>Calculated Expected Balance:</strong> ₹${formatNumber(tx.expectedBalance)}</div>` : ''}
    <div style="margin-top:16px;">${issuesHtml}</div>
  `;

  DOM.rowDetailModal.classList.remove('hidden');
}

function closeRowDetailModal() {
  DOM.rowDetailModal.classList.add('hidden');
}

// ==========================================
// Fibble Mapping & Download Actions
// ==========================================
function initDownloadActions() {
  // Copy Fibble Mapping Instructions
  if (DOM.btnCopyMapping) {
    DOM.btnCopyMapping.addEventListener('click', () => {
      const mappingText = `FIBBLE BANK STATEMENT MAPPING:
Date -> Date
Description -> Description
Debit / Cash Out -> Amount
Credit / Cash In -> Credit
Amount (single col) -> Not mapped
Type (Dr/Cr col) -> Type
Balance -> Balance
Import Into -> Cash Book`;

      navigator.clipboard.writeText(mappingText).then(() => {
        showToast('Fibble Mapping copied to clipboard!', 'success');
      }).catch(() => {
        showToast('Failed to copy to clipboard automatically.', 'warning');
      });
    });
  }

  // Download Fibble Excel Button
  if (DOM.btnDownloadExcel) {
    DOM.btnDownloadExcel.addEventListener('click', () => {
      if (AppState.transactions.length === 0) {
        showToast('No transactions to export.', 'warning');
        return;
      }

      const val = AppState.validationReport;
      if (val.errorCount > 0) {
        const proceed = confirm(`There are ${val.errorCount} critical errors. Are you sure you want to download?`);
        if (!proceed) return;
      }

      const downloadedName = ExcelGenerator.downloadExcel(AppState.transactions, AppState.detectedBank.name);
      showToast(`Downloaded "${downloadedName}" successfully!`, 'success');
    });
  }
}
