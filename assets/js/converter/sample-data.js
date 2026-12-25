/**
 * Sample Bank Statement Data & Test Presets
 * Fibbl Bank Statement Converter
 */
const SampleData = {
  PRESETS: [
    {
      id: 'icici-with-legends',
      name: 'ICICI (With Legends)',
      description: 'Pre-table metadata + footer legend stop test',
      bankName: 'ICICI Bank',
      filename: 'ICICI_Detailed_Statement_June_2026.xlsx',
      rawSheetData: [
        ['ICICI Bank Ltd.'], ['DETAILED STATEMENT'],
        ['Account Number:', '109201928371', 'Currency:', 'INR'],
        ['Transaction Date from:', '01/06/2026', 'To:', '30/06/2026'],
        [],
        ['S No.', 'Value Date', 'Transaction Date', 'Cheque Number', 'Transaction Remarks', 'Withdrawal Amount(INR)', 'Deposit Amount(INR)', 'Balance(INR)'],
        ['1', '01/06/2026', '01/06/2026', '', 'BY TRANSFER/NEFT/N0106260192/TechCorp Salary', '', '85000.00', '85000.00'],
        ['2', '02/06/2026', '02/06/2026', '', 'UPI/6182910291/Zomato Bangalore', '450.00', '', '84550.00'],
        ['3', '03/06/2026', '03/06/2026', 'CHQ00192', 'CLG/CHQ TO MR SHARMA/RENT', '22000.00', '', '62550.00'],
        ['4', '04/06/2026', '04/06/2026', '', 'UPI/6182930192/Amazon India Retail', '3499.00', '', '59051.00'],
        ['5', '05/06/2026', '05/06/2026', '', 'ACH/BESCOM ELECTRICITY BILL', '1850.50', '', '57200.50'],
        ['6', '08/06/2026', '08/06/2026', '', 'UPI/6183920193/Client Inward Payment', '', '15000.00', '72200.50'],
        ['7', '10/06/2026', '10/06/2026', 'ATM9921', 'ATM CASH WDL/MG ROAD BLR', '10000.00', '', '62200.50'],
        ['8', '12/06/2026', '12/06/2026', '', 'UPI/6184920194/Swiggy Super Store', '620.00', '', '61580.50'],
        ['9', '15/06/2026', '15/06/2026', '', 'NEFT/INFT/ICIC0001092/Vendor Settlement', '8400.00', '', '53180.50'],
        ['10', '20/06/2026', '20/06/2026', '', 'POS/SHELL PETROL STATION', '2800.00', '', '50380.50'],
        ['11', '28/06/2026', '28/06/2026', '', 'INTEREST CREDIT SAVINGS ACC', '', '420.00', '50800.50'],
        ['Legends Used in Account Statement'],
        ['1. INFT - Internal Fund Transfer'],
        ['2. BPAY - Bill payment']
      ]
    },
    {
      id: 'csb-sample',
      name: 'CSB Bank (XLSX)',
      description: 'Withdrawal/Deposit + Indian commas',
      bankName: 'CSB Bank',
      filename: 'CSB_Statement_June_2026.xlsx',
      rawSheetData: [
        ['Date', 'Narration', 'Chq No', 'Withdrawal (INR)', 'Deposit (INR)', 'Balance (INR)'],
        ['29-Jun-2026', 'Opening Balance', '', '', '10,000.00', '10,000.00'],
        ['29-Jun-2026', 'UPI/6182910291/Zomato', '6182910291', '450.00', '', '9,550.00'],
        ['30-Jun-2026', 'NEFT/CSBK000123/Salary Credit', 'N3006260192', '', '75,000.00', '84,550.00'],
        ['01-Jul-2026', 'ATM Cash WDL/MG Road', '000492', '5,000.00', '', '79,550.00'],
        ['02-Jul-2026', 'ACH/Electricity Bill/BESCOM', 'ACH92810', '1,820.50', '', '77,729.50'],
        ['03-Jul-2026', 'UPI/6183920193/Received from Rahul', '6183920193', '', '3,500.00', '81,229.50']
      ]
    },
    {
      id: 'hdfc-single-amount',
      name: 'HDFC (Single + Dr/Cr)',
      description: 'Single Amount with Dr/Cr indicator',
      bankName: 'HDFC Bank',
      filename: 'HDFC_Single_Amount.csv',
      rawSheetData: [
        ['Date', 'Narration', 'Reference No', 'Amount', 'Dr/Cr', 'Closing Balance'],
        ['29/06/2026', 'NETBANKING TRANSFER IN', 'HDFC910291', '40000.00', 'CR', '40000.00'],
        ['30/06/2026', 'UPI-DR-SWIGGY-BANGALORE', 'UPI9182736', '540.00', 'DR', '39460.00'],
        ['01/07/2026', 'POS DEBIT SHELL PETROL', 'POS771928', '2500.00', 'DR', '36960.00'],
        ['02/07/2026', 'DIVIDEND CREDIT TATA', 'DIV881920', '1250.00', 'CR', '38210.00']
      ]
    },
    {
      id: 'sbi-sample',
      name: 'SBI Statement',
      description: 'Txn Date, Ref No., Debit & Credit',
      bankName: 'State Bank of India',
      filename: 'SBI_Statement_2026.xlsx',
      rawSheetData: [
        ['Txn Date', 'Value Date', 'Description', 'Ref No./Cheque No.', 'Debit', 'Credit', 'Balance'],
        ['29-Jun-2026', '29-Jun-2026', 'BY TRANSFER-NEFT*SBIN*ABC CORP', 'TRANSFER-101', '', '50,000.00', '65,000.00'],
        ['30-Jun-2026', '30-Jun-2026', 'TO TRANSFER-UPI/DR/AMAZON INDIA', 'UPI6182910', '2,499.00', '', '62,501.00'],
        ['01-Jul-2026', '01-Jul-2026', 'TO TRANSFER-INB/OFFICE RENT', 'INB918273', '20,000.00', '', '42,501.00'],
        ['02-Jul-2026', '02-Jul-2026', 'BY TRANSFER-UPI/CR/CLIENT', 'UPI6183920', '', '8,500.00', '51,001.00']
      ]
    },
    {
      id: 'balance-mismatch-demo',
      name: 'Mismatch Test',
      description: 'Flags balance math error automatically',
      bankName: 'Axis Bank',
      filename: 'Axis_Mismatch_Test.xlsx',
      rawSheetData: [
        ['Date', 'Description', 'Ref/Cheque No.', 'Debit', 'Credit', 'Balance'],
        ['29-06-2026', 'Opening Credit', 'AXIS001', '', '5,000.00', '5,000.00'],
        ['30-06-2026', 'UPI DR Groceries', 'AXIS002', '277.16', '', '4,722.84'],
        ['01-07-2026', 'UPI DR Coffee (Altered)', 'AXIS003', '430.00', '', '4,700.84'],
        ['02-07-2026', 'NEFT Credit Client', 'AXIS004', '', '10,000.00', '14,700.84']
      ]
    },
    {
      id: 'duplicate-test',
      name: 'Duplicate Test',
      description: 'Flags identical rows for review',
      bankName: 'Kotak Mahindra Bank',
      filename: 'Kotak_Duplicates_Test.xlsx',
      rawSheetData: [
        ['Date', 'Particulars', 'Chq/Ref No', 'Debit', 'Credit', 'Balance'],
        ['29-06-2026', 'SALARY CREDIT TECHCORP', 'KKBK99182', '', '60000.00', '60000.00'],
        ['30-06-2026', 'UPI DR / COFFEE HOUSE', 'UPI1029384', '180.00', '', '59820.00'],
        ['30-06-2026', 'UPI DR / COFFEE HOUSE', 'UPI1029384', '180.00', '', '59640.00'],
        ['01-07-2026', 'OFFICE SUPPLIES STORE', 'POS88192', '1250.00', '', '58390.00']
      ]
    }
  ],

  loadPreset(presetId) {
    const preset = this.PRESETS.find(p => p.id === presetId) || this.PRESETS[0];
    const rawRows = preset.rawSheetData;
    const headerResult = ExcelParser.findHeaderRow(rawRows);
    const headerRowIndex = headerResult.headerIndex;
    const headers = headerResult.headers;
    const columnDetection = BankDetector.detectColumns(headers);
    const mapping = columnDetection.mapping;
    const bankInfo = BankDetector.detectBank(rawRows.slice(0, 10).map(r => r.join(' ')).join(' '), preset.filename);

    const extractedRows = [];
    let ignoredRowsCount = headerRowIndex, legendDetected = false, legendRowsIgnored = 0, lastTx = null;

    for (let r = headerRowIndex + 1; r < rawRows.length; r++) {
      const row = rawRows[r];
      if (!row || row.length === 0) { ignoredRowsCount++; continue; }
      const rowStrings = row.map(c => String(c != null ? c : '').trim());
      const fullRowText = rowStrings.join(' ').trim();
      if (ExcelParser.STOP_SIGNALS.some(p => p.test(fullRowText) || rowStrings.some(c => p.test(c)))) {
        legendDetected = true;
        legendRowsIgnored = rawRows.length - r;
        ignoredRowsCount += legendRowsIgnored;
        break;
      }
      const dateVal = mapping.date ? row[mapping.date.index] : (row[1] || row[0]);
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
        const dh = mapping.description ? mapping.description.header : headers[descColIdx];
        lastTx[dh] = ((lastTx[dh] || '') + ' ' + descVal).trim();
        ignoredRowsCount++;
      } else {
        ignoredRowsCount++;
      }
    }

    const normalizedTransactions = extractedRows.map((row, index) => {
      const rawDate = mapping.date ? (row[mapping.date.header] !== undefined ? row[mapping.date.header] : row[mapping.date.index]) : '';
      const normDate = Normalizer.normalizeDate(rawDate);
      const rawDesc = mapping.description ? (row[mapping.description.header] !== undefined ? row[mapping.description.header] : row[mapping.description.index]) : '';
      const normDesc = Normalizer.cleanDescription(rawDesc);
      const rawRef = mapping.refNo ? (row[mapping.refNo.header] !== undefined ? row[mapping.refNo.header] : row[mapping.refNo.index]) : '';
      const dc = Normalizer.classifyDebitCredit(row, mapping);
      const rawBal = mapping.balance ? (row[mapping.balance.header] !== undefined ? row[mapping.balance.header] : row[mapping.balance.index]) : '';
      const pBal = Normalizer.parseAmount(rawBal);
      return {
        index, date: normDate.formatted || String(rawDate || ''), isoDate: normDate.iso || '',
        rawDate, dateObj: normDate.dateObj, type: dc.type, amount: dc.amount,
        description: normDesc, refNo: Normalizer.extractRefNo(rawRef, normDesc),
        debit: dc.debit, credit: dc.credit, balance: !pBal.isBlank ? pBal.value : null, sourceRow: row
      };
    });

    const validationReport = Validator.validateTransactions(normalizedTransactions);
    return {
      preset, bankInfo, headers, columnDetection, extractedRows,
      totalSourceRows: rawRows.length, ignoredRowsCount, legendDetected, legendRowsIgnored,
      validationReport,
      debug: {
        fileType: 'Excel / CSV', pagesDetected: 1, textExtraction: 'Successful',
        headerFound: true, headerPage: 1, transactionRowsDetected: normalizedTransactions.length,
        legendDetected, legendRowsIgnored
      }
    };
  }
};

if (typeof window !== 'undefined') window.SampleData = SampleData;
if (typeof module !== 'undefined' && module.exports) module.exports = SampleData;
