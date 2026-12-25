/**
 * Sample Bank Statement Data & Test Presets
 * Fibble Bank Statement Converter
 */

const SampleData = {
  PRESETS: [
    {
      id: 'icici-with-legends',
      name: 'ICICI Bank (With Legends & Metadata)',
      description: 'ICICI statement with pre-table metadata & "Legends Used in Account Statement" footer',
      bankName: 'ICICI Bank',
      filename: 'ICICI_Detailed_Statement_June_2026.xlsx',
      headers: ['S No.', 'Value Date', 'Transaction Date', 'Cheque Number', 'Transaction Remarks', 'Withdrawal Amount(INR)', 'Deposit Amount(INR)', 'Balance(INR)'],
      rawSheetData: [
        // Pre-table metadata
        ['ICICI Bank Ltd.'],
        ['DETAILED STATEMENT'],
        ['Account Number:', '109201928371', 'Currency:', 'INR'],
        ['Transaction Date from:', '01/06/2026', 'To:', '30/06/2026'],
        ['Search Option:', 'All Transactions'],
        ['Advanced Search:', 'None'],
        [],
        // Table Header (Row index 7)
        ['S No.', 'Value Date', 'Transaction Date', 'Cheque Number', 'Transaction Remarks', 'Withdrawal Amount(INR)', 'Deposit Amount(INR)', 'Balance(INR)'],
        // 15 Actual Transactions
        ['1', '01/06/2026', '01/06/2026', '', 'BY TRANSFER/NEFT/N0106260192/TechCorp Salary', '', '85000.00', '85000.00'],
        ['2', '02/06/2026', '02/06/2026', '', 'UPI/6182910291/Zomato Bangalore', '450.00', '', '84550.00'],
        ['3', '03/06/2026', '03/06/2026', 'CHQ00192', 'CLG/CHQ TO MR SHARMA/RENT', '22000.00', '', '62550.00'],
        ['4', '04/06/2026', '04/06/2026', '', 'UPI/6182930192/Amazon India Retail', '3499.00', '', '59051.00'],
        ['5', '05/06/2026', '05/06/2026', '', 'ACH/BESCOM ELECTRICITY BILL', '1850.50', '', '57200.50'],
        ['6', '08/06/2026', '08/06/2026', '', 'UPI/6183920193/Client Inward Payment', '', '15000.00', '72200.50'],
        ['7', '10/06/2026', '10/06/2026', 'ATM9921', 'ATM CASH WDL/MG ROAD BLR', '10000.00', '', '62200.50'],
        ['8', '12/06/2026', '12/06/2026', '', 'UPI/6184920194/Swiggy Super Store', '620.00', '', '61580.50'],
        ['9', '15/06/2026', '15/06/2026', '', 'NEFT/INFT/ICIC0001092/Vendor Settlement', '8400.00', '', '53180.50'],
        ['10', '18/06/2026', '18/06/2026', '', 'UPI/6185920195/Received from Rahul', '', '2500.00', '55680.50'],
        ['11', '20/06/2026', '20/06/2026', '', 'POS/SHELL PETROL STATION', '2800.00', '', '52880.50'],
        ['12', '22/06/2026', '22/06/2026', '', 'UPI/6186920196/Uber Trip Rides', '420.00', '', '52460.50'],
        ['13', '25/06/2026', '25/06/2026', '', 'DIVIDEND CREDIT/TATA MOTORS', '', '1450.00', '53910.50'],
        ['14', '28/06/2026', '28/06/2026', '', 'SMS ALERT CHARGES Q1', '17.70', '', '53892.80'],
        ['15', '30/06/2026', '30/06/2026', '', 'INTEREST CREDIT SAVINGS ACC', '', '420.00', '54312.80'],
        // Table Ending Section: Legends
        ['Legends Used in Account Statement'],
        ['1. INFT - Internal Fund Transfer'],
        ['2. BPAY - Bill payment'],
        ['3. BBPS - Bharat Bill Payment Service'],
        ['4. NEFT - National Electronics Funds Transfer System'],
        ['5. RCHG - Recharge'],
        ['6. ONL - Online Shopping transaction'],
        ['7. SMO - Smart Money order'],
        ['8. DTAX - Direct Tax'],
        ['9. IDTX - Indirect Tax'],
        ['10. PAVC - Pay any Visa credit card'],
        ['11. PAC - Personal Accident cover'],
        ['12. LNPY - Linked loan payment'],
        ['13. CCWD - Cardless Cash Withdrawal'],
        ['14. PAYC - Pay to Contact'],
        ['15. IMPS - Immediate Payment Service'],
        ['16. VAT / MAT / NFS'],
        ['17. INF'],
        ['18. EBA'],
        ['19. BIL'],
        ['20. VPS / IPS'],
        ['21. TOP'],
        ['22. BCTT'],
        ['23. UCCBRN CMS'],
        ['24. LCCBRN CMS']
      ]
    },
    {
      id: 'csb-sample',
      name: 'CSB Bank Statement (XLSX)',
      description: 'Catholic Syrian Bank format with separate Withdrawal/Deposit columns & Indian numbering',
      bankName: 'CSB Bank',
      filename: 'CSB_Statement_June_2026.xlsx',
      headers: ['Date', 'Narration', 'Chq No', 'Withdrawal (INR)', 'Deposit (INR)', 'Balance (INR)'],
      rawSheetData: [
        ['Date', 'Narration', 'Chq No', 'Withdrawal (INR)', 'Deposit (INR)', 'Balance (INR)'],
        ['29-Jun-2026', 'Opening Balance', '', '', '10,000.00', '10,000.00'],
        ['29-Jun-2026', 'UPI/6182910291/Merchant Payment/Zomato', '6182910291', '450.00', '', '9,550.00'],
        ['30-Jun-2026', 'NEFT/CSBK000123/Salary Credit/TechCorp', 'N3006260192', '', '75,000.00', '84,550.00'],
        ['01-Jul-2026', 'ATM Cash WDL/ATM-MG-ROAD-01', '000492', '5,000.00', '', '79,550.00'],
        ['02-Jul-2026', 'ACH/Electricity Bill/BESCOM', 'ACH92810', '1,820.50', '', '77,729.50'],
        ['03-Jul-2026', 'UPI/6183920193/Received from Rahul', '6183920193', '', '3,500.00', '81,229.50'],
        ['04-Jul-2026', 'POS/Swiggy Store Bangalore', 'POS8192', '620.00', '', '80,609.50'],
        ['05-Jul-2026', 'Interest Credit for Q1', '', '', '420.00', '81,029.50']
      ]
    },
    {
      id: 'prompt-test',
      name: 'User Prompt Test Specification',
      description: 'Opening Balance 0, Credit 1000, Debit 500, Credit 250, Debit 100',
      bankName: 'Generic Bank Statement',
      filename: 'Sample_Bank_Statement.xlsx',
      headers: ['Date', 'Description', 'Ref/Cheque No.', 'Debit', 'Credit', 'Balance'],
      rawSheetData: [
        ['Date', 'Description', 'Ref/Cheque No.', 'Debit', 'Credit', 'Balance'],
        ['29-06-2026', 'Opening Credit', 'REF1001', '', '1000.00', '1000.00'],
        ['29-06-2026', 'UPI Debit Outflow', 'REF1002', '500.00', '', '500.00'],
        ['30-06-2026', 'Customer Payment Inward', 'REF1003', '', '250.00', '750.00'],
        ['01-07-2026', 'Subscription Fee', 'REF1004', '100.00', '', '650.00']
      ]
    },
    {
      id: 'sbi-sample',
      name: 'State Bank of India (SBI)',
      description: 'SBI format with Txn Date, Narration, Ref No./Cheque No., Debit, Credit, Balance',
      bankName: 'State Bank of India',
      filename: 'SBI_Statement_2026.xlsx',
      headers: ['Txn Date', 'Value Date', 'Description', 'Ref No./Cheque No.', 'Debit', 'Credit', 'Balance'],
      rawSheetData: [
        ['Txn Date', 'Value Date', 'Description', 'Ref No./Cheque No.', 'Debit', 'Credit', 'Balance'],
        ['29-Jun-2026', '29-Jun-2026', 'BY TRANSFER-INB NEFT*SBIN002910*ABC CORP', 'TRANSFER-101', '', '50,000.00', '65,000.00'],
        ['30-Jun-2026', '30-Jun-2026', 'TO TRANSFER-UPI/DR/6182910/AMAZON INDIA', 'UPI6182910', '2,499.00', '', '62,501.00'],
        ['01-Jul-2026', '01-Jul-2026', 'TO TRANSFER-INB/OFFICE RENT/MR SHARMA', 'INB918273', '20,000.00', '', '42,501.00'],
        ['02-Jul-2026', '02-Jul-2026', 'BY TRANSFER-UPI/CR/6183920/CLIENT PAYMENT', 'UPI6183920', '', '8,500.00', '51,001.00']
      ]
    },
    {
      id: 'hdfc-single-amount',
      name: 'HDFC Bank (Single Amount + Dr/Cr)',
      description: 'Single Amount column with separate Dr/Cr indicator type column',
      bankName: 'HDFC Bank',
      filename: 'HDFC_Single_Amount_Statement.csv',
      headers: ['Date', 'Narration', 'Reference No', 'Amount', 'Dr/Cr', 'Closing Balance'],
      rawSheetData: [
        ['Date', 'Narration', 'Reference No', 'Amount', 'Dr/Cr', 'Closing Balance'],
        ['29/06/2026', 'NETBANKING TRANSFER FROM ACC 1092', 'HDFC910291', '40000.00', 'CR', '40000.00'],
        ['30/06/2026', 'UPI-DR-SWIGGY-BANGALORE-9182', 'UPI9182736', '540.00', 'DR', '39460.00'],
        ['01/07/2026', 'POS DEBIT SHELL PETROL PUMP', 'POS771928', '2500.00', 'DR', '36960.00'],
        ['02/07/2026', 'DIVIDEND CREDIT TATA MOTORS', 'DIV881920', '1250.00', 'CR', '38210.00'],
        ['03/07/2026', 'UPI-DR-UBER-TRIP-BANGALORE', 'UPI881921', '380.00', 'DR', '37830.00']
      ]
    },
    {
      id: 'balance-mismatch-demo',
      name: '⚠️ Balance Mismatch Edge-Case Test',
      description: 'Simulates a statement with a mathematical discrepancy to test real-time validation flagging',
      bankName: 'Axis Bank',
      filename: 'Axis_Statement_Mismatch_Test.xlsx',
      headers: ['Date', 'Description', 'Ref/Cheque No.', 'Debit', 'Credit', 'Balance'],
      rawSheetData: [
        ['Date', 'Description', 'Ref/Cheque No.', 'Debit', 'Credit', 'Balance'],
        ['29-06-2026', 'Opening Balance Inflow', 'AXIS001', '', '5,000.00', '5,000.00'],
        ['30-06-2026', 'UPI DR - Groceries', 'AXIS002', '277.16', '', '4,722.84'],
        ['01-07-2026', 'UPI DR - Coffee Shop (Altered Amount)', 'AXIS003', '430.00', '', '4,700.84'],
        ['02-07-2026', 'NEFT Credit from Client', 'AXIS004', '', '10,000.00', '14,700.84']
      ]
    },
    {
      id: 'duplicate-test',
      name: '⚠️ Duplicate Transactions Edge-Case Test',
      description: 'Contains identical transactions to test duplicate detection and user review options',
      bankName: 'Kotak Mahindra Bank',
      filename: 'Kotak_Statement_Duplicates_Test.xlsx',
      headers: ['Date', 'Particulars', 'Chq/Ref No', 'Debit', 'Credit', 'Balance'],
      rawSheetData: [
        ['Date', 'Particulars', 'Chq/Ref No', 'Debit', 'Credit', 'Balance'],
        ['29-06-2026', 'SALARY CREDIT TECHCORP', 'KKBK99182', '', '60000.00', '60000.00'],
        ['30-06-2026', 'UPI DR / COFFEE HOUSE', 'UPI1029384', '180.00', '', '59820.00'],
        ['30-06-2026', 'UPI DR / COFFEE HOUSE', 'UPI1029384', '180.00', '', '59640.00'],
        ['01-07-2026', 'OFFICE SUPPLIES STORE', 'POS88192', '1250.00', '', '58390.00']
      ]
    }
  ],

  /**
   * Load preset by parsing raw 2D array through ExcelParser logic
   * @param {string} presetId
   * @returns {Object}
   */
  loadPreset(presetId) {
    const preset = this.PRESETS.find(p => p.id === presetId) || this.PRESETS[0];

    // Create a virtual workbook using SheetJS from rawSheetData
    const ws = XLSX.utils.aoa_to_sheet(preset.rawSheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Statement');

    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });

    // Step through ExcelParser with the generated buffer
    const rawRows = preset.rawSheetData;
    const headerResult = ExcelParser.findHeaderRow(rawRows);
    const headerRowIndex = headerResult.headerIndex;
    const headers = headerResult.headers;

    const columnDetection = BankDetector.detectColumns(headers);
    const mapping = columnDetection.mapping;
    const bankInfo = BankDetector.detectBank(preset.rawSheetData.slice(0, 10).map(r => r.join(' ')).join(' '), preset.filename);

    const extractedRows = [];
    let ignoredRowsCount = headerRowIndex;
    let legendDetected = false;
    let legendRowsIgnored = 0;
    let lastTx = null;

    for (let r = headerRowIndex + 1; r < rawRows.length; r++) {
      const row = rawRows[r];
      if (!row || row.length === 0) {
        ignoredRowsCount++;
        continue;
      }

      const rowStrings = row.map(c => String(c != null ? c : '').trim());
      const fullRowText = rowStrings.join(' ').trim();

      // Check STOP Condition
      const isStopSignal = ExcelParser.STOP_SIGNALS.some(pattern => pattern.test(fullRowText) || rowStrings.some(cell => pattern.test(cell)));
      if (isStopSignal) {
        legendDetected = true;
        legendRowsIgnored = rawRows.length - r;
        ignoredRowsCount += legendRowsIgnored;
        break;
      }

      const dateVal = mapping.date ? row[mapping.date.index] : row[1] || row[0];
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
        lastTx = rowObj;
      } else if (lastTx && descVal && !normDate.isValid && !hasNumbers) {
        const descHeader = mapping.description ? mapping.description.header : headers[descColIdx];
        const existingDesc = lastTx[descHeader] || lastTx[descColIdx] || '';
        const updatedDesc = `${existingDesc} ${descVal}`.trim();
        lastTx[descHeader] = updatedDesc;
        lastTx[descColIdx] = updatedDesc;
        ignoredRowsCount++;
      } else {
        ignoredRowsCount++;
      }
    }

    // Normalize extracted rows into Fibble transactions
    const normalizedTransactions = [];
    extractedRows.forEach((row, index) => {
      const rawDate = mapping.date ? (row[mapping.date.header] !== undefined ? row[mapping.date.header] : row[mapping.date.index]) : (row.Date || '');
      const normDate = Normalizer.normalizeDate(rawDate);

      const rawDesc = mapping.description ? (row[mapping.description.header] !== undefined ? row[mapping.description.header] : row[mapping.description.index]) : (row.Description || row.Narration || '');
      const normDesc = Normalizer.cleanDescription(rawDesc);

      const rawRef = mapping.refNo ? (row[mapping.refNo.header] !== undefined ? row[mapping.refNo.header] : row[mapping.refNo.index]) : (row['Ref/Cheque No.'] || '');
      const normRef = Normalizer.extractRefNo(rawRef, normDesc);

      const dc = Normalizer.classifyDebitCredit(row, mapping);

      const rawBal = mapping.balance ? (row[mapping.balance.header] !== undefined ? row[mapping.balance.header] : row[mapping.balance.index]) : (row.Balance || '');
      const pBal = Normalizer.parseAmount(rawBal);
      const normBal = !pBal.isBlank ? pBal.value : null;

      normalizedTransactions.push({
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
        sourceRow: row
      });
    });

    const validationReport = Validator.validateTransactions(normalizedTransactions);

    return {
      preset,
      bankInfo,
      headers,
      columnDetection,
      extractedRows,
      totalSourceRows: rawRows.length,
      ignoredRowsCount,
      legendDetected,
      legendRowsIgnored,
      validationReport,
      debug: {
        fileType: 'Excel / CSV',
        pagesDetected: 1,
        textExtraction: 'Successful',
        headerFound: true,
        headerPage: 1,
        headerRow: headerRowIndex + 1,
        transactionRowsDetected: normalizedTransactions.length,
        legendDetected,
        legendRowsIgnored
      }
    };
  }
};

if (typeof window !== 'undefined') {
  window.SampleData = SampleData;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = SampleData;
}
