/**
 * Critical Validation Engine
 * Fibbl Bank Statement Converter
 */
const Validator = {
  TOLERANCE: 0.0101,

  validateTransactions(transactions = [], userOpeningBalance = null) {
    if (!Array.isArray(transactions) || transactions.length === 0) {
      return {
        isValid: false, totalCount: 0, validCount: 0, warningCount: 0,
        errorCount: 0, duplicateCount: 0, openingBalance: 0,
        totalDebit: 0, totalCredit: 0, expectedClosingBalance: 0,
        actualClosingBalance: 0, globalBalanceDiff: 0,
        isBalanceVerified: false, transactions: []
      };
    }

    let totalDebit = 0, totalCredit = 0, validCount = 0, warningCount = 0, errorCount = 0;

    const duplicateTracker = new Map();
    transactions.forEach((tx, idx) => {
      const dKey = `${tx.date}|${tx.amount}|${(tx.description || '').toLowerCase()}|${tx.refNo || ''}`;
      if (!duplicateTracker.has(dKey)) duplicateTracker.set(dKey, [idx]);
      else duplicateTracker.get(dKey).push(idx);
    });

    let duplicateCount = 0;
    duplicateTracker.forEach(indices => {
      if (indices.length > 1) duplicateCount += indices.length;
    });

    const validatedTxList = [];
    let inferredOpeningBal = 0;
    const firstTxWithBalance = transactions.find(t => t.balance !== null && t.balance !== '' && !isNaN(t.balance));

    if (userOpeningBalance !== null && !isNaN(userOpeningBalance)) {
      inferredOpeningBal = Number(userOpeningBalance);
    } else if (firstTxWithBalance) {
      inferredOpeningBal = firstTxWithBalance.type === 'Credit'
        ? Number(firstTxWithBalance.balance) - Number(firstTxWithBalance.credit || 0)
        : Number(firstTxWithBalance.balance) + Number(firstTxWithBalance.debit || 0);
      inferredOpeningBal = Math.round(inferredOpeningBal * 100) / 100;
    }

    let prevBalance = inferredOpeningBal;

    for (let i = 0; i < transactions.length; i++) {
      const tx = { ...transactions[i], index: i };
      const rowErrors = [];
      const rowWarnings = [];

      if (tx.type === 'Debit') totalDebit += Number(tx.debit || 0);
      else if (tx.type === 'Credit') totalCredit += Number(tx.credit || 0);

      if (!tx.date || !String(tx.date).trim()) {
        rowErrors.push({ code: 'MISSING_DATE', message: 'Date is required' });
      }
      if (!tx.description || !String(tx.description).trim()) {
        rowErrors.push({ code: 'MISSING_DESC', message: 'Description is required' });
      }
      if (tx.type !== 'Debit' && tx.type !== 'Credit') {
        rowErrors.push({ code: 'INVALID_TYPE', message: 'Type must be Debit or Credit' });
      }
      if (!tx.amount || Number(tx.amount) <= 0 || isNaN(tx.amount)) {
        rowErrors.push({ code: 'INVALID_AMOUNT', message: 'Amount must be greater than 0' });
      }

      const dKey = `${tx.date}|${tx.amount}|${(tx.description || '').toLowerCase()}|${tx.refNo || ''}`;
      const dupIndices = duplicateTracker.get(dKey);
      if (dupIndices && dupIndices.length > 1) {
        rowWarnings.push({
          code: 'DUPLICATE_TX',
          message: `Possible duplicate (${dupIndices.length} occurrences at rows ${dupIndices.join(', ')})`
        });
      }

      let expectedBalance = null;
      let balanceMismatch = false;
      if (prevBalance !== null && !isNaN(prevBalance)) {
        if (tx.type === 'Debit') expectedBalance = Math.round((prevBalance - Number(tx.debit || 0)) * 100) / 100;
        else if (tx.type === 'Credit') expectedBalance = Math.round((prevBalance + Number(tx.credit || 0)) * 100) / 100;
      }

      if (tx.balance !== null && tx.balance !== '' && !isNaN(tx.balance) && expectedBalance !== null) {
        const diff = Math.abs(Number(tx.balance) - expectedBalance);
        if (diff > this.TOLERANCE) {
          balanceMismatch = true;
          rowWarnings.push({
            code: 'BALANCE_MISMATCH',
            message: `Balance mismatch: Expected ₹${expectedBalance.toFixed(2)}, Actual ₹${Number(tx.balance).toFixed(2)} (Diff: ₹${(Number(tx.balance) - expectedBalance).toFixed(2)})`
          });
        }
        prevBalance = Number(tx.balance);
      } else if (tx.balance !== null && tx.balance !== '' && !isNaN(tx.balance)) {
        prevBalance = Number(tx.balance);
      } else if (expectedBalance !== null) {
        rowWarnings.push({
          code: 'BALANCE_MISSING',
          message: `Balance missing in source. Inferred: ₹${expectedBalance.toFixed(2)}`
        });
        tx.balance = expectedBalance;
        prevBalance = expectedBalance;
      }

      if (tx.isOcrRow) {
        rowWarnings.push({ code: 'OCR_ROW', message: 'OCR extracted row — verify numbers.' });
      }

      let status = 'valid';
      if (rowErrors.length > 0) { status = 'error'; errorCount++; }
      else if (rowWarnings.length > 0) { status = 'warning'; warningCount++; }
      else validCount++;

      tx.status = status;
      tx.errors = rowErrors;
      tx.warnings = rowWarnings;
      tx.expectedBalance = expectedBalance;
      tx.balanceMismatch = balanceMismatch;
      validatedTxList.push(tx);
    }

    totalDebit = Math.round(totalDebit * 100) / 100;
    totalCredit = Math.round(totalCredit * 100) / 100;
    const expectedClosingBalance = Math.round((inferredOpeningBal + totalCredit - totalDebit) * 100) / 100;
    const lastTx = validatedTxList[validatedTxList.length - 1];
    const actualClosingBalance = lastTx && lastTx.balance !== null && lastTx.balance !== '' && !isNaN(lastTx.balance)
      ? Number(lastTx.balance) : expectedClosingBalance;
    const globalBalanceDiff = Math.abs(expectedClosingBalance - actualClosingBalance);
    const isBalanceVerified = globalBalanceDiff <= this.TOLERANCE;

    return {
      isValid: errorCount === 0,
      totalCount: validatedTxList.length,
      validCount, warningCount, errorCount, duplicateCount,
      openingBalance: inferredOpeningBal,
      totalDebit, totalCredit,
      expectedClosingBalance, actualClosingBalance,
      globalBalanceDiff, isBalanceVerified,
      transactions: validatedTxList
    };
  }
};

if (typeof window !== 'undefined') window.Validator = Validator;
if (typeof module !== 'undefined' && module.exports) module.exports = Validator;
