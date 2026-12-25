/**
 * Fibble Excel Generator
 * Fibble Bank Statement Converter
 *
 * Generates exact Fibble-compatible XLSX workbook with:
 * Sheet Name: "Fibble Entry"
 * Columns: index, Date, Type, Amount, Description, Ref/Cheque No., Debit, Credit, Balance
 */

const ExcelGenerator = {
  FIBBLE_COLUMNS: [
    'index',
    'Date',
    'Type',
    'Amount',
    'Description',
    'Ref/Cheque No.',
    'Debit',
    'Credit',
    'Balance'
  ],

  /**
   * Build the SheetJS workbook matching Fibble specification
   * @param {Array<Object>} transactions - Normalized transaction list
   * @returns {Object} SheetJS Workbook
   */
  createWorkbook(transactions = []) {
    if (!window.XLSX) {
      throw new Error('SheetJS library is not loaded.');
    }

    // Step 1: Format 2D array of rows
    const dataRows = [this.FIBBLE_COLUMNS];

    transactions.forEach((tx, idx) => {
      dataRows.push([
        idx,                                                     // index (0-based integer)
        tx.date || '',                                           // Date (DD-MM-YYYY)
        tx.type || 'Debit',                                      // Type (Debit / Credit)
        Number(tx.amount || 0),                                  // Amount (positive number)
        String(tx.description || '').trim(),                     // Description (text)
        String(tx.refNo || '').trim(),                           // Ref/Cheque No. (text)
        Number(tx.debit || 0),                                   // Debit (number)
        Number(tx.credit || 0),                                  // Credit (number)
        tx.balance !== null && !isNaN(tx.balance) ? Number(tx.balance) : '' // Balance (number)
      ]);
    });

    // Step 2: Create Sheet
    const ws = XLSX.utils.aoa_to_sheet(dataRows);

    // Set column widths for optimal reading
    ws['!cols'] = [
      { wch: 8 },   // index
      { wch: 14 },  // Date
      { wch: 10 },  // Type
      { wch: 14 },  // Amount
      { wch: 45 },  // Description
      { wch: 20 },  // Ref/Cheque No.
      { wch: 14 },  // Debit
      { wch: 14 },  // Credit
      { wch: 16 }   // Balance
    ];

    // Step 3: Create Workbook and attach "Fibble Entry" sheet
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Fibble Entry');

    return wb;
  },

  /**
   * Generate filename matching: [BankName]_[StatementDate]_Fibble_Data_Entry.xlsx
   * @param {string} bankName - Detected bank name
   * @param {Array<Object>} transactions - Extracted transactions
   * @returns {string} Filename
   */
  generateFilename(bankName = '', transactions = []) {
    let cleanBank = 'BankStatement';
    if (bankName && bankName !== 'Generic Bank Statement' && bankName !== 'GENERIC') {
      cleanBank = bankName.replace(/[\s\(\)\/\\_\-]+/g, '_').replace(/_Bank$/i, '');
    }

    let dateStr = '';
    if (transactions.length > 0 && transactions[0].date) {
      dateStr = transactions[0].date.replace(/[\/\.]/g, '-');
    } else {
      const now = new Date();
      const d = String(now.getDate()).padStart(2, '0');
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const y = now.getFullYear();
      dateStr = `${d}-${m}-${y}`;
    }

    return `${cleanBank}_${dateStr}_Fibble_Data_Entry.xlsx`;
  },

  /**
   * Export transactions directly as downloadable .xlsx file
   * @param {Array<Object>} transactions
   * @param {string} bankName
   */
  downloadExcel(transactions = [], bankName = '') {
    const wb = this.createWorkbook(transactions);
    const filename = this.generateFilename(bankName, transactions);

    // Generate binary XLSX array
    const wbout = XLSX.write(wb, {
      bookType: 'xlsx',
      type: 'array'
    });

    // Create Blob and trigger browser download
    const blob = new Blob([wbout], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();

    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);

    return filename;
  }
};

if (typeof window !== 'undefined') {
  window.ExcelGenerator = ExcelGenerator;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = ExcelGenerator;
}
