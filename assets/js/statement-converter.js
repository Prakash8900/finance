/**
 * Fibbl – Smart Bank Statement Converter & Direct Importer
 * Mobile-first controller linking BankDetector, Normalizer, Validator,
 * ExcelParser, PDFParser, OCRParser, ExcelGenerator & SampleData directly
 * into Fibbl's IndexedDB Cash Book.
 */
const StatementConverter = (() => {
    const state = {
        mode: 'converter', // 'converter' | 'classic'
        selectedFile: null,
        fileBuffer: null,
        fileType: null,
        pdfDocForOcr: null,
        detectedBank: { id: 'GENERIC', name: 'Generic Bank Statement', isRecognized: false },
        rawHeaders: [],
        extractedRows: [],
        columnMapping: {},
        transactions: [],
        validationReport: null,
        deletedRows: [],
        activeFilter: 'all',
        searchQuery: '',
        sourceRowCount: 0,
        ignoredRowCount: 0,
        debugInfo: null,
        ocrConfidenceNotice: false,
        openingBalance: null,
        pdfPassword: null,
        isPreset: false,
        activePresetId: null
    };

    const PDFJS_LOCAL = './assets/vendor/pdfjs/pdf.min.js';
    const PDFJS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';

    function esc(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function fmtNum(num) {
        if (num === null || num === undefined || isNaN(num)) return '0.00';
        return Number(num).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtBytes(bytes) {
        if (!bytes) return '0 B';
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
    }

    function loadScriptOnce(src, globalCheck) {
        return new Promise((resolve, reject) => {
            if (globalCheck()) return resolve();
            const existing = document.querySelector('script[data-lazy-src="' + src + '"]');
            if (existing) {
                existing.addEventListener('load', () => resolve());
                existing.addEventListener('error', () => reject(new Error('Could not load library. Check internet connection.')));
                return;
            }
            const s = document.createElement('script');
            s.src = src;
            s.async = true;
            s.dataset.lazySrc = src;
            s.onload = () => resolve();
            s.onerror = () => reject(new Error('Internet connection required to load PDF/OCR reader.'));
            document.head.appendChild(s);
        });
    }

    function setProgress(show, pct, msg) {
        const card = document.getElementById('conv-processing');
        if (!card) return;
        card.classList.toggle('hidden', !show);
        if (show) {
            const bar = document.getElementById('conv-progress-bar');
            const pctEl = document.getElementById('conv-progress-pct');
            const txtEl = document.getElementById('conv-progress-text');
            if (bar) bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
            if (pctEl) pctEl.textContent = Math.round(pct) + '%';
            if (txtEl) txtEl.textContent = msg || 'Processing...';
        }
    }

    function switchMode(mode) {
        state.mode = mode;
        document.querySelectorAll('.import-mode-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mode === mode);
        });
        const convPanel = document.getElementById('import-mode-converter');
        const classicPanel = document.getElementById('import-mode-classic');
        if (convPanel) convPanel.classList.toggle('hidden', mode !== 'converter');
        if (classicPanel) classicPanel.classList.toggle('hidden', mode !== 'classic');
    }

    async function populateTargetAccounts() {
        const sel = document.getElementById('conv-target-account');
        if (!sel) return;
        const accounts = await Repository.accounts.getActive();
        const curId = App.getCurrentAccountId();
        sel.innerHTML = '';
        accounts.forEach(acc => {
            const opt = document.createElement('option');
            opt.value = acc.id;
            opt.textContent = acc.name;
            if (acc.id === curId) opt.selected = true;
            sel.appendChild(opt);
        });
    }

    function renderPresets() {
        const wrap = document.getElementById('conv-presets-grid');
        if (!wrap || typeof SampleData === 'undefined') return;
        wrap.innerHTML = SampleData.PRESETS.map(p =>
            `<button type="button" class="conv-preset-chip" data-preset="${esc(p.id)}">
                <span class="conv-preset-name">${esc(p.name)}</span>
                <span class="conv-preset-desc">${esc(p.description)}</span>
            </button>`
        ).join('');
        wrap.querySelectorAll('[data-preset]').forEach(btn => {
            btn.addEventListener('click', () => loadPreset(btn.dataset.preset));
        });
    }

    function loadPreset(presetId) {
        try {
            const res = SampleData.loadPreset(presetId);
            state.selectedFile = { name: res.preset.filename, size: 42000 };
            state.isPreset = true;
            state.activePresetId = res.preset.id;
            state.fileType = 'excel';
            state.pdfDocForOcr = null;
            state.detectedBank = res.bankInfo;
            state.rawHeaders = res.headers;
            state.extractedRows = res.extractedRows;
            state.columnMapping = res.columnDetection.mapping;
            state.sourceRowCount = res.totalSourceRows;
            state.ignoredRowCount = res.ignoredRowsCount;
            state.transactions = res.validationReport.transactions;
            state.validationReport = res.validationReport;
            state.debugInfo = res.debug;
            state.deletedRows = [];
            state.ocrConfidenceNotice = false;
            state.openingBalance = null;
            state.activeFilter = 'all';
            state.searchQuery = '';
            const searchEl = document.getElementById('conv-search-input');
            if (searchEl) searchEl.value = '';

            hideRecovery();
            showFileInfo(state.selectedFile);
            const btnConvert = document.getElementById('conv-btn-convert');
            if (btnConvert) btnConvert.textContent = 'Reload Sample';
            renderResults();
            const resEl = document.getElementById('conv-results');
            if (resEl) {
                setTimeout(() => resEl.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
            }
            App.showToast('Loaded sample: ' + res.preset.name);
        } catch (err) {
            console.error('Sample preset error:', err);
            App.showToast('Could not load sample: ' + ((err && err.message) || 'error'));
        }
    }

    function showFileInfo(file) {
        const box = document.getElementById('conv-file-info');
        const nameEl = document.getElementById('conv-file-name');
        const sizeEl = document.getElementById('conv-file-size');
        if (nameEl) nameEl.textContent = file.name;
        if (sizeEl) sizeEl.textContent = fmtBytes(file.size);
        if (box) box.classList.remove('hidden');
    }

    function resetConverter() {
        state.selectedFile = null;
        state.isPreset = false;
        state.activePresetId = null;
        state.fileBuffer = null;
        state.pdfDocForOcr = null;
        state.transactions = [];
        state.validationReport = null;
        state.deletedRows = [];
        state.openingBalance = null;
        state.pdfPassword = null;
        const btnConvert = document.getElementById('conv-btn-convert');
        if (btnConvert) btnConvert.textContent = 'Convert Statement';
        hidePasswordSheet();
        const fileIn = document.getElementById('conv-file-input');
        if (fileIn) fileIn.value = '';
        const box = document.getElementById('conv-file-info');
        if (box) box.classList.add('hidden');
        const res = document.getElementById('conv-results');
        if (res) res.classList.add('hidden');
        hideRecovery();
        setProgress(false);
    }

    function showRecovery() {
        const card = document.getElementById('conv-recovery');
        if (card) card.classList.remove('hidden');
    }

    function hideRecovery() {
        const card = document.getElementById('conv-recovery');
        if (card) card.classList.add('hidden');
    }

    function handleFileSelected(file) {
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        const mime = String(file.type || '').toLowerCase();
        let detected = null;
        if (ext === 'pdf' || mime === 'application/pdf') detected = 'pdf';
        else if (ext === 'csv' || mime.includes('csv')) detected = 'csv';
        else if (ext === 'xls' || ext === 'xlsx' || mime.includes('excel') || mime.includes('spreadsheet')) detected = 'excel';

        if (!detected) {
            App.showToast('Upload a PDF, XLS, XLSX, or CSV statement.');
            return;
        }
        state.selectedFile = file;
        state.isPreset = false;
        state.activePresetId = null;
        state.fileType = detected;
        state.pdfPassword = null;
        const btnConvert = document.getElementById('conv-btn-convert');
        if (btnConvert) btnConvert.textContent = 'Convert Statement';
        hideRecovery();
        showFileInfo(file);
    }

    function readAsArrayBuffer(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error('Could not read file.'));
            reader.readAsArrayBuffer(file);
        });
    }

    async function processFile() {
        if (state.isPreset && state.activePresetId) {
            loadPreset(state.activePresetId);
            return;
        }
        if (!state.selectedFile) return;
        if (typeof MonetizationManager !== 'undefined' && !MonetizationManager.canImportStatement()) {
            MonetizationManager.showProSheet();
            App.showToast('Free monthly import limit reached — upgrade to Fibbl Pro');
            return;
        }
        const resSection = document.getElementById('conv-results');
        if (resSection) resSection.classList.add('hidden');
        hideRecovery();
        setProgress(true, 10, 'Reading statement locally...');

        try {
            const buffer = await readAsArrayBuffer(state.selectedFile);
            state.fileBuffer = buffer;
            if (state.fileType === 'pdf') {
                await processPdf(buffer, state.selectedFile.name, state.pdfPassword);
            } else {
                await processExcel(buffer, state.selectedFile.name);
            }
        } catch (err) {
            if (err && (err.code === 'PASSWORD_REQUIRED' || err.code === 'PASSWORD_INCORRECT')) {
                setProgress(false);
                openPasswordSheet(err.code === 'PASSWORD_INCORRECT' ? err.message : '');
                return;
            }
            console.error('Converter error:', err);
            setProgress(false);
            App.showToast(err.message || 'Failed to read statement.');
        }
    }

    async function processExcel(buffer, filename) {
        setProgress(true, 35, 'Detecting bank header & stopping at legends...');
        const parseResult = await ExcelParser.parse(buffer, filename);
        state.detectedBank = parseResult.bankInfo;
        state.rawHeaders = parseResult.headers;
        state.extractedRows = parseResult.extractedRows;
        state.columnMapping = parseResult.columnDetection.mapping;
        state.sourceRowCount = parseResult.totalSourceRows;
        state.ignoredRowCount = parseResult.ignoredRowsCount;
        state.ocrConfidenceNotice = false;
        state.openingBalance = null;
        state.pdfDocForOcr = null;
        state.debugInfo = {
            fileType: state.fileType === 'csv' ? 'CSV' : 'Excel',
            pagesDetected: parseResult.allSheets ? parseResult.allSheets.length : 1,
            textExtraction: 'Successful',
            headerFound: true,
            transactionRowsDetected: parseResult.extractedRows.length,
            legendDetected: Boolean(parseResult.legendFound),
            legendRowsIgnored: parseResult.legendRowsIgnored || 0
        };

        setProgress(true, 80, 'Validating balance math...');
        normalizeAndValidate();
        setProgress(true, 100, 'Done!');
        setTimeout(() => {
            setProgress(false);
            if (state.transactions.length === 0) {
                showRecovery();
            } else {
                if (typeof MonetizationManager !== 'undefined') MonetizationManager.recordPdfImport();
                renderResults();
                App.showToast(`Extracted ${state.transactions.length} transactions`);
            }
        }, 250);
    }

    function openPasswordSheet(errorMsg) {
        const dlg = document.getElementById('dialog-conv-password');
        const input = document.getElementById('conv-pdf-password');
        const errEl = document.getElementById('conv-pwd-error');
        const fileEl = document.getElementById('conv-pwd-filename');
        if (!dlg) return;
        if (fileEl && state.selectedFile) {
            fileEl.textContent = `Enter password for "${state.selectedFile.name}"`;
        }
        if (errEl) {
            errEl.textContent = errorMsg || '';
            errEl.classList.toggle('hidden', !errorMsg);
        }
        if (input) {
            input.type = 'password';
            if (!errorMsg) input.value = '';
        }
        dlg.classList.remove('hidden');
        setTimeout(() => { if (input) input.focus(); }, 120);
    }

    function hidePasswordSheet() {
        const dlg = document.getElementById('dialog-conv-password');
        const input = document.getElementById('conv-pdf-password');
        const errEl = document.getElementById('conv-pwd-error');
        if (dlg) dlg.classList.add('hidden');
        if (errEl) { errEl.textContent = ''; errEl.classList.add('hidden'); }
        if (input) input.value = '';
    }

    async function submitPasswordUnlock() {
        const input = document.getElementById('conv-pdf-password');
        const errEl = document.getElementById('conv-pwd-error');
        const pwd = input ? input.value : '';
        if (!pwd) {
            if (errEl) {
                errEl.textContent = 'Please enter the PDF password.';
                errEl.classList.remove('hidden');
            }
            if (input) input.focus();
            return;
        }
        if (!state.fileBuffer || !state.selectedFile) {
            hidePasswordSheet();
            return;
        }
        state.pdfPassword = pwd;
        const dlg = document.getElementById('dialog-conv-password');
        if (dlg) dlg.classList.add('hidden');
        setProgress(true, 15, 'Unlocking protected PDF...');
        try {
            await processPdf(state.fileBuffer, state.selectedFile.name, pwd);
        } catch (err) {
            if (err && (err.code === 'PASSWORD_REQUIRED' || err.code === 'PASSWORD_INCORRECT')) {
                setProgress(false);
                state.pdfPassword = null;
                openPasswordSheet('Incorrect password. Please check and try again.');
                return;
            }
            setProgress(false);
            App.showToast(err.message || 'Could not unlock PDF.');
        }
    }

    async function processPdf(buffer, filename, password = null) {
        setProgress(true, 18, password ? 'Unlocking PDF...' : 'Loading offline PDF reader...');
        try {
            await loadScriptOnce(PDFJS_LOCAL, () => Boolean(window.pdfjsLib));
        } catch (_localErr) {
            await loadScriptOnce(PDFJS_CDN, () => Boolean(window.pdfjsLib));
        }
        const pdfResult = await PDFParser.parse(buffer, filename, (p) => {
            if (p.stage === 'EXTRACTING_PAGE') {
                setProgress(true, 22 + Math.round((p.page / p.totalPages) * 38), p.message);
            } else {
                setProgress(true, 40, p.message);
            }
        }, password);

        // Clear password from memory as soon as PDF is unlocked successfully
        state.pdfPassword = null;
        hidePasswordSheet();

        state.detectedBank = pdfResult.bankInfo;
        state.debugInfo = pdfResult.debug;
        state.pdfDocForOcr = pdfResult.pdfDoc || null;

        if (pdfResult.isScanned) {
            setProgress(false);
            showRecovery();
            App.showToast('Scanned PDF detected — tap Run OCR');
            return;
        }
        if (!pdfResult.tableFound || pdfResult.extractedRows.length === 0) {
            setProgress(false);
            showRecovery();
            App.showToast('Table not detected — try OCR or Manual Mapping');
            return;
        }

        state.rawHeaders = pdfResult.headers;
        state.extractedRows = pdfResult.extractedRows;
        state.columnMapping = pdfResult.columnDetection.mapping;
        state.sourceRowCount = pdfResult.totalSourceRows;
        state.ignoredRowCount = pdfResult.ignoredRowsCount;
        state.openingBalance = (pdfResult.openingBalance !== undefined) ? pdfResult.openingBalance : null;
        state.ocrConfidenceNotice = false;

        normalizeAndValidate();
        if (typeof MonetizationManager !== 'undefined' && state.transactions.length > 0) {
            MonetizationManager.recordPdfImport();
        }
        setProgress(false);
        renderResults();
        App.showToast(`Extracted ${state.transactions.length} rows from PDF`);
    }

    async function runOcrFallback() {
        if (!state.pdfDocForOcr) {
            App.showToast('Upload a scanned PDF first.');
            return;
        }
        hideRecovery();
        setProgress(true, 10, 'Loading OCR engine (Tesseract)...');
        try {
            await loadScriptOnce(TESSERACT_CDN, () => Boolean(window.Tesseract));
            const ocrResult = await OCRParser.process(state.pdfDocForOcr, (p) => {
                if (p.totalPages) {
                    const pct = 15 + Math.round(((p.page - 1 + (p.percent || 0) / 100) / p.totalPages) * 80);
                    setProgress(true, pct, p.message);
                } else {
                    setProgress(true, 85, p.message);
                }
            });
            state.rawHeaders = ocrResult.headers;
            state.extractedRows = ocrResult.extractedRows;
            state.columnMapping = BankDetector.detectColumns(ocrResult.headers).mapping;
            state.sourceRowCount = ocrResult.totalSourceRows;
            state.ignoredRowCount = ocrResult.ignoredRowsCount;
            state.ocrConfidenceNotice = true;
            state.debugInfo = {
                fileType: 'Scanned PDF (OCR)',
                pagesDetected: ocrResult.numPages,
                textExtraction: 'Tesseract OCR',
                headerFound: true,
                transactionRowsDetected: ocrResult.extractedRows.length,
                legendDetected: Boolean(ocrResult.legendDetected),
                legendRowsIgnored: ocrResult.legendRowsIgnored || 0
            };
            normalizeAndValidate();
            setProgress(false);
            renderResults();
            App.showToast('OCR complete — please verify numbers');
        } catch (err) {
            setProgress(false);
            showRecovery();
            App.showToast(err.message || 'OCR failed.');
        }
    }

    function normalizeAndValidate() {
        const m = state.columnMapping;
        const list = state.extractedRows.map((row, index) => {
            const rawDate = m.date ? (row[m.date.header] !== undefined ? row[m.date.header] : row[m.date.index]) : (row.Date || '');
            const normDate = Normalizer.normalizeDate(rawDate);
            const rawDesc = m.description ? (row[m.description.header] !== undefined ? row[m.description.header] : row[m.description.index]) : (row.Description || row.Narration || '');
            const normDesc = Normalizer.cleanDescription(rawDesc);
            const rawRef = m.refNo ? (row[m.refNo.header] !== undefined ? row[m.refNo.header] : row[m.refNo.index]) : (row['Ref/Cheque No.'] || '');
            const dc = Normalizer.classifyDebitCredit(row, m);
            const rawBal = m.balance ? (row[m.balance.header] !== undefined ? row[m.balance.header] : row[m.balance.index]) : (row.Balance || '');
            const pBal = Normalizer.parseAmount(rawBal);
            return {
                index,
                date: normDate.formatted || String(rawDate || ''),
                isoDate: normDate.iso || '',
                rawDate,
                dateObj: normDate.dateObj,
                type: dc.type,
                amount: dc.amount,
                description: normDesc,
                refNo: Normalizer.extractRefNo(rawRef, normDesc),
                debit: dc.debit,
                credit: dc.credit,
                balance: !pBal.isBlank ? pBal.value : null,
                sourceRow: row,
                isOcrRow: Boolean(row.isOcrRow)
            };
        });
        state.transactions = list;
        state.validationReport = Validator.validateTransactions(state.transactions, state.openingBalance);
    }

    function renderResults() {
        const resSection = document.getElementById('conv-results');
        if (!resSection) return;
        resSection.classList.remove('hidden');

        const bank = state.detectedBank;
        const badgeEl = document.getElementById('conv-bank-badge');
        if (badgeEl) {
            badgeEl.textContent = bank.isRecognized ? bank.name : 'Generic Bank Statement';
            badgeEl.classList.toggle('recognized', bank.isRecognized);
        }

        const val = state.validationReport;
        document.getElementById('conv-m-source').textContent = state.sourceRowCount || val.totalCount;
        document.getElementById('conv-m-detected').textContent = val.totalCount;
        document.getElementById('conv-m-ignored').textContent = state.ignoredRowCount || 0;
        document.getElementById('conv-m-warnings').textContent = val.warningCount;
        document.getElementById('conv-m-errors').textContent = val.errorCount;

        // Debug info
        if (state.debugInfo) {
            document.getElementById('conv-dbg-type').textContent = state.debugInfo.fileType || '—';
            document.getElementById('conv-dbg-pages').textContent = state.debugInfo.pagesDetected || 1;
            document.getElementById('conv-dbg-legend').textContent = state.debugInfo.legendDetected ? `Yes (${state.debugInfo.legendRowsIgnored} skipped)` : 'None';
        }

        // Mathematical validation summary
        document.getElementById('conv-v-open').textContent = '₹' + fmtNum(val.openingBalance);
        document.getElementById('conv-v-credit').textContent = '₹' + fmtNum(val.totalCredit);
        document.getElementById('conv-v-debit').textContent = '₹' + fmtNum(val.totalDebit);
        document.getElementById('conv-v-exp').textContent = '₹' + fmtNum(val.expectedClosingBalance);
        document.getElementById('conv-v-act').textContent = '₹' + fmtNum(val.actualClosingBalance);

        const vStatus = document.getElementById('conv-v-status');
        const vNote = document.getElementById('conv-v-note');
        if (val.isBalanceVerified && val.errorCount === 0) {
            vStatus.className = 'conv-status valid';
            vStatus.textContent = 'VERIFIED';
            vNote.textContent = state.ocrConfidenceNotice
                ? 'Balances reconcile — review OCR rows before importing.'
                : 'Opening + Credits − Debits matches Closing Balance.';
        } else if (val.errorCount > 0) {
            vStatus.className = 'conv-status error';
            vStatus.textContent = val.errorCount + ' ERRORS';
            vNote.textContent = 'Fix missing dates, types, or zero amounts below before importing.';
        } else {
            vStatus.className = 'conv-status warning';
            vStatus.textContent = 'REVIEW';
            vNote.textContent = `Diff ₹${fmtNum(val.globalBalanceDiff)} between expected and actual closing balance.`;
        }

        const dupBanner = document.getElementById('conv-dup-banner');
        if (dupBanner) {
            dupBanner.classList.toggle('hidden', val.duplicateCount === 0);
            const cnt = document.getElementById('conv-dup-count');
            if (cnt) cnt.textContent = val.duplicateCount;
        }

        const fnEl = document.getElementById('conv-filename-preview');
        if (fnEl) fnEl.textContent = ExcelGenerator.generateFilename(bank.name, state.transactions);

        const undoBtn = document.getElementById('conv-btn-undo');
        if (undoBtn) {
            undoBtn.classList.toggle('hidden', state.deletedRows.length === 0);
            undoBtn.textContent = `Undo (${state.deletedRows.length})`;
        }

        populateTargetAccounts();
        renderFilterCounts();
        renderCards();
    }

    function renderFilterCounts() {
        const val = state.validationReport;
        if (!val) return;
        const labels = {
            all: `All (${val.totalCount})`,
            valid: `Valid (${val.validCount})`,
            warning: `Warn (${val.warningCount})`,
            error: `Err (${val.errorCount})`,
            duplicate: `Dup (${val.duplicateCount})`
        };
        document.querySelectorAll('.conv-filter-btn').forEach(btn => {
            const k = btn.dataset.cfilter;
            if (labels[k]) btn.textContent = labels[k];
            btn.classList.toggle('active', k === state.activeFilter);
        });
    }

    function getFiltered() {
        let list = state.transactions || [];
        if (state.activeFilter === 'valid') list = list.filter(t => t.status === 'valid');
        else if (state.activeFilter === 'warning') list = list.filter(t => t.status === 'warning' || (t.warnings && t.warnings.length));
        else if (state.activeFilter === 'error') list = list.filter(t => t.status === 'error' || (t.errors && t.errors.length));
        else if (state.activeFilter === 'duplicate') list = list.filter(t => t.warnings && t.warnings.some(w => w.code === 'DUPLICATE_TX'));

        if (state.searchQuery) {
            const q = state.searchQuery;
            list = list.filter(t =>
                (t.date && t.date.toLowerCase().includes(q)) ||
                (t.description && t.description.toLowerCase().includes(q)) ||
                (t.refNo && t.refNo.toLowerCase().includes(q)) ||
                String(t.amount || '').includes(q)
            );
        }
        return list;
    }

    function renderCards() {
        const wrap = document.getElementById('conv-cards-list');
        if (!wrap) return;
        const filtered = getFiltered();
        const countEl = document.getElementById('conv-showing-count');
        if (countEl) countEl.textContent = `${filtered.length} / ${state.transactions.length} rows`;

        if (filtered.length === 0) {
            wrap.innerHTML = '<div class="empty-state-compact"><div class="empty-sub">No matching transactions.</div></div>';
            return;
        }

        wrap.innerHTML = filtered.map(tx => {
            const cls = tx.status === 'error' ? 'is-error' : (tx.status === 'warning' ? 'is-warning' : 'is-valid');
            const badgeText = tx.status === 'error' ? 'Error' : (tx.status === 'warning' ? 'Review' : 'Valid');
            const balVal = tx.balance !== null && tx.balance !== '' && !isNaN(tx.balance) ? tx.balance : '';
            return `
            <div class="conv-tx-card ${cls}" data-idx="${tx.index}">
                <div class="conv-tx-head">
                    <span class="conv-tx-meta tabular">#${tx.index + 1} · ${badgeText}</span>
                    <div class="conv-tx-head-actions">
                        <button type="button" class="icon-btn-sm conv-act-inspect" data-idx="${tx.index}" aria-label="Inspect row">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
                        </button>
                        <button type="button" class="icon-btn-sm conv-act-del danger-text" data-idx="${tx.index}" aria-label="Delete row">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6"/></svg>
                        </button>
                    </div>
                </div>
                <div class="conv-tx-grid-3">
                    <input type="text" class="conv-in tabular" data-field="date" value="${esc(tx.date)}" placeholder="DD-MM-YYYY" aria-label="Date">
                    <select class="conv-in conv-type ${tx.type === 'Credit' ? 'is-cr' : 'is-dr'}" data-field="type" aria-label="Type">
                        <option value="Debit" ${tx.type === 'Debit' ? 'selected' : ''}>Debit</option>
                        <option value="Credit" ${tx.type === 'Credit' ? 'selected' : ''}>Credit</option>
                    </select>
                    <input type="number" step="0.01" class="conv-in tabular text-right" data-field="amount" value="${tx.amount || ''}" placeholder="0" aria-label="Amount">
                </div>
                <input type="text" class="conv-in conv-desc" data-field="description" value="${esc(tx.description)}" placeholder="Description / Narration" aria-label="Description">
                <div class="conv-tx-grid-2">
                    <input type="text" class="conv-in" data-field="refNo" value="${esc(tx.refNo)}" placeholder="Ref / Cheque No." aria-label="Reference">
                    <div class="conv-bal-wrap">
                        <span class="conv-bal-lbl">Bal</span>
                        <input type="number" step="0.01" class="conv-in tabular text-right" data-field="balance" value="${balVal}" placeholder="—" aria-label="Balance">
                    </div>
                </div>
            </div>`;
        }).join('');

        wrap.querySelectorAll('.conv-in').forEach(el => {
            el.addEventListener('change', (e) => {
                const card = e.target.closest('.conv-tx-card');
                if (!card) return;
                handleEdit(parseInt(card.dataset.idx, 10), e.target.dataset.field, e.target.value);
            });
        });
        wrap.querySelectorAll('.conv-act-inspect').forEach(btn => {
            btn.addEventListener('click', () => openDetailSheet(parseInt(btn.dataset.idx, 10)));
        });
        wrap.querySelectorAll('.conv-act-del').forEach(btn => {
            btn.addEventListener('click', () => deleteRow(parseInt(btn.dataset.idx, 10)));
        });
    }

    function handleEdit(index, field, value) {
        const tx = state.transactions.find(t => t.index === index);
        if (!tx) return;
        if (field === 'type') {
            tx.type = value;
            if (value === 'Debit') { tx.debit = tx.amount; tx.credit = 0; }
            else { tx.debit = 0; tx.credit = tx.amount; }
        } else if (field === 'amount') {
            tx.amount = Math.abs(parseFloat(value) || 0);
            if (tx.type === 'Debit') { tx.debit = tx.amount; tx.credit = 0; }
            else { tx.debit = 0; tx.credit = tx.amount; }
        } else if (field === 'balance') {
            tx.balance = value !== '' ? parseFloat(value) : null;
        } else if (field === 'date') {
            const norm = Normalizer.normalizeDate(value);
            tx.date = norm.formatted || value;
            tx.isoDate = norm.iso || '';
        } else if (field === 'description') {
            tx.description = value;
        } else if (field === 'refNo') {
            tx.refNo = value;
        }
        state.validationReport = Validator.validateTransactions(state.transactions, state.openingBalance);
        renderResults();
    }

    function deleteRow(index) {
        const pos = state.transactions.findIndex(t => t.index === index);
        if (pos === -1) return;
        const removed = state.transactions.splice(pos, 1)[0];
        state.deletedRows.push({ tx: removed, pos });
        state.transactions.forEach((t, i) => { t.index = i; });
        state.validationReport = Validator.validateTransactions(state.transactions, state.openingBalance);
        renderResults();
        App.showToast('Row removed', 'Undo', undoDelete);
    }

    function undoDelete() {
        if (state.deletedRows.length === 0) return;
        const last = state.deletedRows.pop();
        state.transactions.splice(last.pos, 0, last.tx);
        state.transactions.forEach((t, i) => { t.index = i; });
        state.validationReport = Validator.validateTransactions(state.transactions, state.openingBalance);
        renderResults();
        App.showToast('Row restored');
    }

    function addRow() {
        const now = new Date();
        const dd = String(now.getDate()).padStart(2, '0');
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const yyyy = now.getFullYear();
        const prev = state.transactions[state.transactions.length - 1];
        const prevBal = prev && prev.balance !== null && !isNaN(prev.balance) ? Number(prev.balance) : 0;
        state.transactions.push({
            index: state.transactions.length,
            date: `${dd}-${mm}-${yyyy}`,
            isoDate: `${yyyy}-${mm}-${dd}`,
            type: 'Debit',
            amount: 100,
            description: 'Manual Entry',
            refNo: '',
            debit: 100,
            credit: 0,
            balance: Math.round((prevBal - 100) * 100) / 100
        });
        state.validationReport = Validator.validateTransactions(state.transactions, state.openingBalance);
        renderResults();
    }

    function openMappingSheet() {
        const headers = state.rawHeaders || [];
        const fields = [
            ['conv-map-date', 'date'], ['conv-map-desc', 'description'],
            ['conv-map-ref', 'refNo'], ['conv-map-debit', 'debit'],
            ['conv-map-credit', 'credit'], ['conv-map-amount', 'amount'],
            ['conv-map-type', 'type'], ['conv-map-balance', 'balance']
        ];
        fields.forEach(([id, key]) => {
            const sel = document.getElementById(id);
            if (!sel) return;
            sel.innerHTML = '<option value="">— Not Mapped —</option>';
            headers.forEach((h, idx) => {
                const opt = document.createElement('option');
                opt.value = h;
                opt.textContent = `${h} (Col ${idx + 1})`;
                sel.appendChild(opt);
            });
            const cur = state.columnMapping[key];
            if (cur && cur.header) sel.value = cur.header;
        });
        document.getElementById('dialog-conv-mapping').classList.remove('hidden');
    }

    function applyMapping() {
        const val = (id) => {
            const el = document.getElementById(id);
            return el && el.value ? { header: el.value } : null;
        };
        state.columnMapping = {
            date: val('conv-map-date'), description: val('conv-map-desc'),
            refNo: val('conv-map-ref'), debit: val('conv-map-debit'),
            credit: val('conv-map-credit'), amount: val('conv-map-amount'),
            type: val('conv-map-type'), balance: val('conv-map-balance')
        };
        normalizeAndValidate();
        document.getElementById('dialog-conv-mapping').classList.add('hidden');
        renderResults();
        App.showToast('Column mapping updated');
    }

    function openDetailSheet(index) {
        const tx = state.transactions.find(t => t.index === index);
        if (!tx) return;
        const body = document.getElementById('conv-detail-body');
        const issues = [];
        if (tx.errors && tx.errors.length) {
            issues.push(`<div class="conv-issue error">${tx.errors.map(e => `<div>• ${esc(e.message)}</div>`).join('')}</div>`);
        }
        if (tx.warnings && tx.warnings.length) {
            issues.push(`<div class="conv-issue warning">${tx.warnings.map(w => `<div>• ${esc(w.message)}</div>`).join('')}</div>`);
        }
        if (!issues.length) {
            issues.push('<div class="conv-issue valid">All mathematical &amp; field checks passed.</div>');
        }
        body.innerHTML = `
            <div class="conv-detail-grid">
                <div><span class="stat-micro-label">Row</span><div class="tabular"><strong>#${tx.index + 1}</strong></div></div>
                <div><span class="stat-micro-label">Date</span><div class="tabular"><strong>${esc(tx.date)}</strong></div></div>
                <div><span class="stat-micro-label">Type</span><div><strong>${esc(tx.type)}</strong></div></div>
                <div><span class="stat-micro-label">Amount</span><div class="tabular"><strong>₹${fmtNum(tx.amount)}</strong></div></div>
                <div><span class="stat-micro-label">Balance</span><div class="tabular"><strong>₹${fmtNum(tx.balance)}</strong></div></div>
                <div><span class="stat-micro-label">Expected Bal</span><div class="tabular"><strong>${tx.expectedBalance !== null ? '₹' + fmtNum(tx.expectedBalance) : '—'}</strong></div></div>
            </div>
            <div class="conv-detail-desc">${esc(tx.description)}</div>
            ${tx.refNo ? `<div class="muted-meta mt-3">Ref/Cheque: ${esc(tx.refNo)}</div>` : ''}
            <div class="mt-3">${issues.join('')}</div>
        `;
        document.getElementById('dialog-conv-detail').classList.remove('hidden');
    }

    async function importDirectlyToFibbl() {
        if (!state.transactions.length) {
            App.showToast('No transactions to import.');
            return;
        }
        const accSel = document.getElementById('conv-target-account');
        const targetAccountId = accSel ? parseInt(accSel.value, 10) : App.getCurrentAccountId();
        if (!targetAccountId) {
            App.showToast('Create or select a Cash Book account first.');
            return;
        }

        const val = state.validationReport;
        if (val.errorCount > 0) {
            App.showConfirm(
                `${val.errorCount} row(s) have errors and will be skipped. Import the remaining valid transactions into Fibbl?`,
                () => executeDirectImport(targetAccountId)
            );
            return;
        }
        await executeDirectImport(targetAccountId);
    }

    async function executeDirectImport(targetAccountId) {
        setProgress(true, 40, 'Checking duplicates in Cash Book...');
        const existing = await Repository.transactions.getByAccount(targetAccountId);
        const existingKeys = new Set(existing.map(t =>
            `${t.date}|${Number(t.amount).toFixed(2)}|${t.type}|${(t.description || '').toLowerCase().trim()}`
        ));

        let imported = 0, skippedDup = 0, skippedErr = 0;
        for (let i = 0; i < state.transactions.length; i++) {
            const tx = state.transactions[i];
            if (tx.status === 'error' || (tx.type !== 'Debit' && tx.type !== 'Credit') || !tx.amount || tx.amount <= 0) {
                skippedErr++;
                continue;
            }
            const norm = Normalizer.normalizeDate(tx.date);
            const isoDate = tx.isoDate || norm.iso;
            if (!isoDate) { skippedErr++; continue; }

            const fibblType = tx.type === 'Credit' ? 'cashIn' : 'cashOut';
            const fullDesc = tx.refNo ? `${tx.description} (Ref: ${tx.refNo})` : tx.description;
            const fp = `${isoDate}|${Number(tx.amount).toFixed(2)}|${fibblType}|${fullDesc.toLowerCase().trim()}`;
            if (existingKeys.has(fp)) {
                skippedDup++;
                continue;
            }
            existingKeys.add(fp);

            const cat = (typeof ExcelImporter !== 'undefined' && ExcelImporter.autoCategory)
                ? ExcelImporter.autoCategory(tx.description)
                : (fibblType === 'cashIn' ? 'Income' : 'Other Expense');

            await Repository.transactions.create({
                accountId: targetAccountId,
                type: fibblType,
                amount: Number(tx.amount),
                description: fullDesc,
                category: cat,
                date: isoDate,
                time: '12:00'
            });
            imported++;
        }

        setProgress(false);
        await App.setCurrentAccountId(targetAccountId);
        if (typeof NotificationCenter !== 'undefined') NotificationCenter.runChecks();

        let msg = `Imported ${imported} transactions`;
        if (skippedDup > 0) msg += ` · ${skippedDup} duplicates skipped`;
        if (skippedErr > 0) msg += ` · ${skippedErr} invalid skipped`;

        App.showToast(msg);
        if (imported > 0) {
            App.showTransactionView();
        }
    }

    function downloadExcel() {
        if (!state.transactions.length) {
            App.showToast('No transactions to download.');
            return;
        }
        const doDl = () => {
            const name = ExcelGenerator.downloadExcel(state.transactions, state.detectedBank.name);
            App.showToast('Downloaded ' + name);
        };
        if (state.validationReport && state.validationReport.errorCount > 0) {
            App.showConfirm(`There are ${state.validationReport.errorCount} error row(s). Download Excel anyway?`, doDl);
            return;
        }
        doDl();
    }

    function bindEvents() {
        // Mode switcher
        document.querySelectorAll('.import-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => switchMode(btn.dataset.mode));
        });

        // Drop zone
        const dz = document.getElementById('conv-drop-zone');
        const fi = document.getElementById('conv-file-input');
        if (dz && fi) {
            dz.addEventListener('click', () => fi.click());
            dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragging'); });
            dz.addEventListener('dragleave', () => dz.classList.remove('dragging'));
            dz.addEventListener('drop', e => {
                e.preventDefault();
                dz.classList.remove('dragging');
                if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFileSelected(e.dataTransfer.files[0]);
            });
            fi.addEventListener('change', e => {
                if (e.target.files && e.target.files[0]) handleFileSelected(e.target.files[0]);
            });
        }

        const btnRemove = document.getElementById('conv-btn-remove');
        if (btnRemove) btnRemove.addEventListener('click', resetConverter);
        const btnConvert = document.getElementById('conv-btn-convert');
        if (btnConvert) btnConvert.addEventListener('click', processFile);
        const btnOcr = document.getElementById('conv-btn-ocr');
        if (btnOcr) btnOcr.addEventListener('click', runOcrFallback);
        const btnManualMap = document.getElementById('conv-btn-manual-map');
        if (btnManualMap) btnManualMap.addEventListener('click', openMappingSheet);
        const btnEditMap = document.getElementById('conv-btn-edit-mapping');
        if (btnEditMap) btnEditMap.addEventListener('click', openMappingSheet);
        const btnApplyMap = document.getElementById('conv-map-apply');
        if (btnApplyMap) btnApplyMap.addEventListener('click', applyMapping);
        const btnCancelMap = document.getElementById('conv-map-cancel');
        if (btnCancelMap) btnCancelMap.addEventListener('click', () => document.getElementById('dialog-conv-mapping').classList.add('hidden'));
        const mapOverlay = document.getElementById('dialog-conv-mapping');
        if (mapOverlay) mapOverlay.addEventListener('click', e => { if (e.target === mapOverlay) mapOverlay.classList.add('hidden'); });

        const btnDetailClose = document.getElementById('conv-detail-close');
        if (btnDetailClose) btnDetailClose.addEventListener('click', () => document.getElementById('dialog-conv-detail').classList.add('hidden'));
        const detOverlay = document.getElementById('dialog-conv-detail');
        if (detOverlay) detOverlay.addEventListener('click', e => { if (e.target === detOverlay) detOverlay.classList.add('hidden'); });

        // Password unlock dialog
        const btnPwdSubmit = document.getElementById('conv-pwd-submit');
        if (btnPwdSubmit) btnPwdSubmit.addEventListener('click', submitPasswordUnlock);
        const btnPwdCancel = document.getElementById('conv-pwd-cancel');
        if (btnPwdCancel) btnPwdCancel.addEventListener('click', hidePasswordSheet);
        const btnPwdClose = document.getElementById('conv-pwd-close');
        if (btnPwdClose) btnPwdClose.addEventListener('click', hidePasswordSheet);
        const pwdOverlay = document.getElementById('dialog-conv-password');
        if (pwdOverlay) pwdOverlay.addEventListener('click', e => { if (e.target === pwdOverlay) hidePasswordSheet(); });
        const pwdInput = document.getElementById('conv-pdf-password');
        if (pwdInput) {
            pwdInput.addEventListener('keydown', e => {
                if (e.key === 'Enter') { e.preventDefault(); submitPasswordUnlock(); }
            });
        }
        const pwdToggle = document.getElementById('conv-pwd-toggle');
        if (pwdToggle && pwdInput) {
            pwdToggle.addEventListener('click', () => {
                const isPwd = pwdInput.type === 'password';
                pwdInput.type = isPwd ? 'text' : 'password';
                pwdToggle.setAttribute('aria-label', isPwd ? 'Hide password' : 'Show password');
            });
        }

        // Filters & search
        document.querySelectorAll('.conv-filter-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                state.activeFilter = btn.dataset.cfilter;
                renderFilterCounts();
                renderCards();
            });
        });
        const searchIn = document.getElementById('conv-search-input');
        if (searchIn) {
            searchIn.addEventListener('input', e => {
                state.searchQuery = e.target.value.toLowerCase().trim();
                renderCards();
            });
        }
        const btnAddRow = document.getElementById('conv-btn-add-row');
        if (btnAddRow) btnAddRow.addEventListener('click', addRow);
        const btnUndo = document.getElementById('conv-btn-undo');
        if (btnUndo) btnUndo.addEventListener('click', undoDelete);

        // Final actions
        const btnImportDirect = document.getElementById('conv-btn-import-direct');
        if (btnImportDirect) btnImportDirect.addEventListener('click', importDirectlyToFibbl);
        const btnDownload = document.getElementById('conv-btn-download-xlsx');
        if (btnDownload) btnDownload.addEventListener('click', downloadExcel);
    }

    function init() {
        renderPresets();
        bindEvents();
        populateTargetAccounts();
    }

    return {
        init,
        populateTargetAccounts,
        resetConverter
    };
})();
