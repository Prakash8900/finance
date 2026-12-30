/**
 * Fibble Excel Generator
 * Exports exact Fibble Entry XLSX format.
 */
const ExcelGenerator = {
  FIBBLE_COLUMNS: [
    'index', 'Date', 'Type', 'Amount', 'Description',
    'Ref/Cheque No.', 'Debit', 'Credit', 'Balance'
  ],

  createWorkbook(transactions = []) {
    if (!window.XLSX) throw new Error('SheetJS library is not loaded.');
    const dataRows = [this.FIBBLE_COLUMNS];
    transactions.forEach((tx, idx) => {
      dataRows.push([
        idx,
        tx.date || '',
        tx.type || 'Debit',
        Number(tx.amount || 0),
        String(tx.description || '').trim(),
        String(tx.refNo || '').trim(),
        Number(tx.debit || 0),
        Number(tx.credit || 0),
        tx.balance !== null && tx.balance !== '' && !isNaN(tx.balance) ? Number(tx.balance) : ''
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(dataRows);
    ws['!cols'] = [
      { wch: 8 }, { wch: 14 }, { wch: 10 }, { wch: 14 },
      { wch: 45 }, { wch: 20 }, { wch: 14 }, { wch: 14 }, { wch: 16 }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Fibble Entry');
    return wb;
  },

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
      dateStr = `${String(now.getDate()).padStart(2, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${now.getFullYear()}`;
    }
    return `${cleanBank}_${dateStr}_Fibble_Data_Entry.xlsx`;
  },

  downloadExcel(transactions = [], bankName = '') {
    const wb = this.createWorkbook(transactions);
    const filename = this.generateFilename(bankName, transactions);
    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    if (typeof NativeBridge !== 'undefined' && NativeBridge.isNative()) {
      NativeBridge.saveOrShareFile({
        filename,
        blob,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        title: 'Export Bank Statement Excel'
      });
      return filename;
    }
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

if (typeof window !== 'undefined') window.ExcelGenerator = ExcelGenerator;
if (typeof module !== 'undefined' && module.exports) module.exports = ExcelGenerator;
