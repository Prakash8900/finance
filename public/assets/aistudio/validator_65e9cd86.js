/**
 * Critical Validation Engine
 * Fibble Bank Statement Converter
 *
 * Performs:
 * 1. Transaction-level balance progression checks (prev balance ± amount ≈ curr balance, tolerance 0.01)
 * 2. Total statement reconciliation (Opening + Total Cr - Total Dr ≈ Closing)
 * 3. Duplicate transaction detection
 * 4. Required field completeness audit
 */

const Validator = {
  TOLERANCE: 0.0101, // 0.01 INR tolerance

  /**
   * Validate full list of normalized transactions
   * @param {Array<Object>} transactions
   * @param {number|null} userOpeningBalance - Optional explicit opening balance
   * @returns {Object} Comprehensive validation report
   */
  validateTransactions(transactions = [], userOpeningBalance = null) {
    if (!Array.isArray(transactions) || transactions.length === 0) {
      return {
        isValid: false,
        totalCount: 0,
        validCount: 0,
        warningCount: 0,
        errorCount: 0,
        duplicateCount: 0,
        openingBalance: 0,
        totalDebit: 0,
        totalCredit: 0,
        expectedClosingBalance: 0,
        actualClosingBalance: 0,
        isBalanceVerified: false,
        issues: [],
        transactions: []
      };
    }

    let totalDebit = 0;
    let totalCredit = 0;
    let validCount = 0;
    let warningCount = 0;
    let errorCount = 0;
    const issues = [];

    // 1. Duplicate Detection Map: key = Date|Amount|Description|Ref
    const duplicateTracker = new Map();

    transactions.forEach((tx, idx) => {
      const dKey = `${tx.date}|${tx.amount}|${(tx.description || '').toLowerCase()}|${tx.refNo || ''}`;
      if (!duplicateTracker.has(dKey)) {
        duplicateTracker.set(dKey, [idx]);
      } else {
        duplicateTracker.get(dKey).push(idx);
      }
    });

    let duplicateCount = 0;
    duplicateTracker.forEach(indices => {
      if (indices.length > 1) {
        duplicateCount += indices.length;
      }
    });

    // 2. Validate Row-by-Row
    const validatedTxList = [];
    let prevBalance = null;
    let inferredOpeningBal = 0;

    // Find the first valid balance to infer opening balance if not explicitly provided
    const firstTxWithBalance = transactions.find(t => t.balance !== null && !isNaN(t.balance));
    if (userOpeningBalance !== null && !isNaN(userOpeningBalance)) {
      inferredOpeningBal = Number(userOpeningBalance);
    } else if (firstTxWithBalance) {
      // Invert first transaction: Opening = FirstBalance - Credit + Debit
      inferredOpeningBal = firstTxWithBalance.type === 'Credit'
        ? firstTxWithBalance.balance - firstTxWithBalance.credit
        : firstTxWithBalance.balance + firstTxWithBalance.debit;
      inferredOpeningBal = Math.round(inferredOpeningBal * 100) / 100;
    }

    prevBalance = inferredOpeningBal;

    for (let i = 0; i < transactions.length; i++) {
      const tx = { ...transactions[i], index: i };
      const rowErrors = [];
      const rowWarnings = [];

      // Accumulate totals
      if (tx.type === 'Debit') {
        totalDebit += tx.debit;
      } else if (tx.type === 'Credit') {
        totalCredit += tx.credit;
      }

      // Check required Date
      if (!tx.date || !String(tx.date).trim()) {
        rowErrors.push({ code: 'MISSING_DATE', message: 'Date is required' });
      }

      // Check required Description
      if (!tx.description || !String(tx.description).trim()) {
        rowErrors.push({ code: 'MISSING_DESC', message: 'Description is required' });
      }

      // Check Type
      if (tx.type !== 'Debit' && tx.type !== 'Credit') {
        rowErrors.push({ code: 'INVALID_TYPE', message: 'Type must be Debit or Credit' });
      }

      // Check Amount
      if (tx.amount <= 0 || isNaN(tx.amount)) {
        rowErrors.push({ code: 'INVALID_AMOUNT', message: 'Amount must be greater than 0' });
      }

      // Check Duplicate
      const dKey = `${tx.date}|${tx.amount}|${(tx.description || '').toLowerCase()}|${tx.refNo || ''}`;
      const dupIndices = duplicateTracker.get(dKey);
      if (dupIndices && dupIndices.length > 1) {
        rowWarnings.push({
          code: 'DUPLICATE_TX',
          message: `Possible duplicate transaction (${dupIndices.length} occurrences at rows ${dupIndices.map(x => x).join(', ')})`
        });
      }

      // Row Balance Progression Check
      let expectedBalance = null;
      let balanceMismatch = false;

      if (prevBalance !== null && !isNaN(prevBalance)) {
        if (tx.type === 'Debit') {
          expectedBalance = Math.round((prevBalance - tx.debit) * 100) / 100;
        } else if (tx.type === 'Credit') {
          expectedBalance = Math.round((prevBalance + tx.credit) * 100) / 100;
        }
      }

      if (tx.balance !== null && !isNaN(tx.balance) && expectedBalance !== null) {
        const diff = Math.abs(tx.balance - expectedBalance);
        if (diff > this.TOLERANCE) {
          balanceMismatch = true;
          rowWarnings.push({
            code: 'BALANCE_MISMATCH',
            message: `Balance mismatch: Expected ₹${expectedBalance.toFixed(2)}, Actual ₹${tx.balance.toFixed(2)} (Diff: ₹${(tx.balance - expectedBalance).toFixed(2)})`
          });
        }
        prevBalance = tx.balance;
      } else if (tx.balance !== null && !isNaN(tx.balance)) {
        prevBalance = tx.balance;
      } else if (expectedBalance !== null) {
        // Balance was missing from source
        rowWarnings.push({
          code: 'BALANCE_MISSING',
          message: `Balance missing in source. Inferred: ₹${expectedBalance.toFixed(2)}`
        });
        tx.balance = expectedBalance;
        prevBalance = expectedBalance;
      }

      // Status determination
      let status = 'valid';
      if (rowErrors.length > 0) {
        status = 'error';
        errorCount++;
      } else if (rowWarnings.length > 0) {
        status = 'warning';
        warningCount++;
      } else {
        validCount++;
      }

      tx.status = status;
      tx.errors = rowErrors;
      tx.warnings = rowWarnings;
      tx.expectedBalance = expectedBalance;
      tx.balanceMismatch = balanceMismatch;

      validatedTxList.push(tx);
    }

    // 3. Global Total Validation
    totalDebit = Math.round(totalDebit * 100) / 100;
    totalCredit = Math.round(totalCredit * 100) / 100;

    const expectedClosingBalance = Math.round((inferredOpeningBal + totalCredit - totalDebit) * 100) / 100;
    const lastTx = validatedTxList[validatedTxList.length - 1];
    const actualClosingBalance = lastTx && lastTx.balance !== null ? Number(lastTx.balance) : expectedClosingBalance;

    const globalBalanceDiff = Math.abs(expectedClosingBalance - actualClosingBalance);
    const isBalanceVerified = globalBalanceDiff <= this.TOLERANCE;

    return {
      isValid: errorCount === 0,
      totalCount: validatedTxList.length,
      validCount,
      warningCount,
      errorCount,
      duplicateCount,
      openingBalance: inferredOpeningBal,
      totalDebit,
      totalCredit,
      expectedClosingBalance,
      actualClosingBalance,
      globalBalanceDiff,
      isBalanceVerified,
      transactions: validatedTxList
    };
  }
};

if (typeof window !== 'undefined') {
  window.Validator = Validator;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = Validator;
}
