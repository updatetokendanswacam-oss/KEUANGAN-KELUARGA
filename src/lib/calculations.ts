import { Transaction, Account } from '../types/finance';

export interface FinancialSummary {
  totalIncome: number;
  totalExpense: number;
  totalTransfer: number;
  netSavings: number;
  netCashflow: number;
  savingsRate: number;
  transactionCount: number;
  incomeCount: number;
  expenseCount: number;
  transferCount: number;
}

/**
 * Calculates total income, total expense, and savings rate from a list of transactions.
 * Strict Rule: Total Income only sums transactions where type === 'income'.
 * Expenses NEVER reduce or modify Total Income.
 */
export function calculateFinancialSummary(
  transactions: Transaction[],
  startDate?: Date,
  endDate?: Date
): FinancialSummary {
  let filtered = transactions;

  if (startDate || endDate) {
    filtered = transactions.filter(tx => {
      const txDate = new Date(tx.date);
      if (isNaN(txDate.getTime())) return true;
      if (startDate && txDate < startDate) return false;
      if (endDate && txDate > endDate) return false;
      return true;
    });
  }

  let totalIncome = 0;
  let totalExpense = 0;
  let totalTransfer = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  let transferCount = 0;

  for (const tx of filtered) {
    const amount = Number(tx.amount) || 0;
    if (tx.type === 'income') {
      totalIncome += amount;
      incomeCount++;
    } else if (tx.type === 'expense') {
      totalExpense += amount;
      expenseCount++;
    } else if (tx.type === 'transfer') {
      totalTransfer += amount;
      transferCount++;
    }
  }

  const netSavings = totalIncome - totalExpense;
  const netCashflow = netSavings;
  const savingsRate = totalIncome > 0 ? (netSavings / totalIncome) * 100 : 0;

  return {
    totalIncome,
    totalExpense,
    totalTransfer,
    netSavings,
    netCashflow,
    savingsRate: Math.max(0, Math.min(100, savingsRate)),
    transactionCount: filtered.length,
    incomeCount,
    expenseCount,
    transferCount,
  };
}

/**
 * Calculates the current real balance for all accounts taking into account initial balances and transaction history.
 */
export function calculateTotalBalance(accounts: Account[], transactions: Transaction[] = []): number {
  const accountBalances: Record<string, number> = {};
  for (const acc of accounts) {
    accountBalances[acc.id] = Number(acc.currentBalance ?? 0) || 0;
  }

  for (const tx of transactions) {
    const amount = Number(tx.amount) || 0;
    if (tx.type === 'income') {
      if (tx.accountId && accountBalances[tx.accountId] !== undefined) {
        accountBalances[tx.accountId] += amount;
      }
    } else if (tx.type === 'expense') {
      if (tx.accountId && accountBalances[tx.accountId] !== undefined) {
        accountBalances[tx.accountId] -= amount;
      }
    } else if (tx.type === 'transfer') {
      if (tx.accountId && accountBalances[tx.accountId] !== undefined) {
        accountBalances[tx.accountId] -= amount;
      }
      if (tx.toAccountId && accountBalances[tx.toAccountId] !== undefined) {
        accountBalances[tx.toAccountId] += amount;
      }
    }
  }

  return Object.values(accountBalances).reduce((sum, val) => sum + val, 0);
}

/**
 * Applies transaction delta to balance (used in Cloud Firestore atomic transactions)
 */
export function applyTransactionDelta(
  currentBalance: number,
  type: string,
  amount: number,
  direction: 'from' | 'to'
): number {
  const numAmt = Number(amount) || 0;
  const current = Number(currentBalance) || 0;
  if (type === 'income') {
    return direction === 'from' ? current + numAmt : current;
  } else if (type === 'expense') {
    return direction === 'from' ? current - numAmt : current;
  } else if (type === 'transfer') {
    return direction === 'from' ? current - numAmt : current + numAmt;
  }
  return current;
}

/**
 * Reverses transaction delta from balance
 */
export function reverseTransactionDelta(
  currentBalance: number,
  type: string,
  amount: number,
  direction: 'from' | 'to'
): number {
  const numAmt = Number(amount) || 0;
  const current = Number(currentBalance) || 0;
  if (type === 'income') {
    return direction === 'from' ? current - numAmt : current;
  } else if (type === 'expense') {
    return direction === 'from' ? current + numAmt : current;
  } else if (type === 'transfer') {
    return direction === 'from' ? current + numAmt : current - numAmt;
  }
  return current;
}

/**
 * Projects account balances with offline queue applied
 */
export function projectAccountsWithOfflineQueue(
  accounts: Account[],
  offlineQueue: any[],
  serverTxIds?: Set<string>
): Account[] {
  let projected = [...accounts];
  for (const item of offlineQueue) {
    if (serverTxIds && item.id && serverTxIds.has(item.id)) continue;
    if (serverTxIds && item.transaction?.id && serverTxIds.has(item.transaction.id)) continue;

    const tx = item.transaction || item;
    if (!tx || !tx.type || !tx.amount) continue;

    if (item.action === 'add' || item.action === undefined) {
      projected = projected.map(acc => {
        let newBal = Number(acc.currentBalance) || 0;
        if (tx.accountId === acc.id) {
          newBal = applyTransactionDelta(newBal, tx.type, tx.amount, 'from');
        }
        if (tx.toAccountId === acc.id && tx.type === 'transfer') {
          newBal = applyTransactionDelta(newBal, tx.type, tx.amount, 'to');
        }
        return { ...acc, currentBalance: newBal };
      });
    } else if (item.action === 'delete') {
      projected = projected.map(acc => {
        let newBal = Number(acc.currentBalance) || 0;
        if (tx.accountId === acc.id) {
          newBal = reverseTransactionDelta(newBal, tx.type, tx.amount, 'from');
        }
        if (tx.toAccountId === acc.id && tx.type === 'transfer') {
          newBal = reverseTransactionDelta(newBal, tx.type, tx.amount, 'to');
        }
        return { ...acc, currentBalance: newBal };
      });
    }
  }
  return projected;
}
