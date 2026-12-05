import type { Timestamp } from 'firebase/firestore';

export type RelationType = 'suami' | 'istri' | 'anak' | 'orang_tua' | 'anggota_lain';
export type MemberRole = 'owner' | 'admin' | 'member';
export type AccountType = 'cash' | 'bank' | 'ewallet' | 'other';
export type TransactionType = 'income' | 'expense' | 'transfer';
export type SavingStatus = 'active' | 'completed';
export type SavingEntryType = 'deposit' | 'withdraw';
export type DebtType = 'debt' | 'receivable';
export type DebtStatus = 'unpaid' | 'paid';

export type PeriodPreset =
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export type AppRoute =
  | 'dashboard'
  | 'pemasukan'
  | 'pengeluaran'
  | 'transaksi'
  | 'anggaran'
  | 'tabungan'
  | 'utang-piutang'
  | 'rekening'
  | 'laporan'
  | 'keluarga';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  householdId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Household {
  id: string;
  name: string;
  inviteCode: string;
  ownerId: string;
  memberIds: string[];
  currency: 'IDR';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface HouseholdInvite {
  code: string;
  householdId: string;
  householdName: string;
  ownerId: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface HouseholdMember {
  uid: string;
  householdId: string;
  displayName: string;
  relation: RelationType;
  role: MemberRole;
  canManageMembers: boolean;
  canManageCategories: boolean;
  canManageBudgets: boolean;
  canEditTransactions: boolean;
  canDeleteTransactions: boolean;
  inviteCode?: string;
  joinedAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Account {
  id: string;
  householdId: string;
  name: string;
  type: AccountType;
  initialBalance: number;
  currentBalance: number;
  note: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TransactionHistoryItem {
  editedAt: string;
  editedByName: string;
  summary: string;
}

export interface Transaction {
  id: string;
  householdId: string;
  type: TransactionType;
  date: string; // YYYY-MM-DD
  title: string;
  categoryGroup: string;
  category: string;
  amount: number;
  source: string;
  accountId: string;
  accountName: string;
  toAccountId: string;
  toAccountName: string;
  merchant: string;
  notes: string;
  receiptId: string;
  createdBy: string;
  createdByName: string;
  updatedBy: string;
  updatedByName: string;
  history: TransactionHistoryItem[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  // Client-only sync status flags (never persisted to Firestore)
  _pendingSync?: boolean;
  _offlineQueued?: boolean;
}

export interface ReceiptDoc {
  id: string;
  householdId: string;
  transactionId: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataUrl: string;
  uploadedBy: string;
  createdAt?: Timestamp;
}

export interface Budget {
  id: string;
  householdId: string;
  month: string; // YYYY-MM
  categoryGroup: string;
  category: string;
  limitAmount: number;
  note: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SavingGoal {
  id: string;
  householdId: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  startDate: string;
  targetDate: string;
  status: SavingStatus;
  note: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SavingEntry {
  id: string;
  householdId: string;
  savingId: string;
  type: SavingEntryType;
  amount: number;
  date: string;
  accountId: string;
  accountName: string;
  note: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
}

export interface DebtRecord {
  id: string;
  householdId: string;
  type: DebtType;
  personName: string;
  monthlyInstallment?: number;
  tenorMonths?: number;
  initialAmount: number;
  paidAmount: number;
  remainingAmount: number;
  date: string;
  dueDate: string;
  status: DebtStatus;
  note: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DebtPayment {
  id: string;
  householdId: string;
  debtId: string;
  amount: number;
  date: string;
  accountId: string;
  accountName: string;
  note: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
}

export interface CustomCategory {
  id: string;
  householdId: string;
  type: 'income' | 'expense';
  group: string;
  name: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface OfflineTransactionPayload {
  id: string;
  householdId: string;
  type: TransactionType;
  date: string;
  title: string;
  categoryGroup: string;
  category: string;
  amount: number;
  source: string;
  accountId: string;
  accountName: string;
  toAccountId: string;
  toAccountName: string;
  merchant: string;
  notes: string;
  receipt?: {
    id: string;
    fileName: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    dataUrl: string;
  } | null;
  createdBy: string;
  createdByName: string;
  queuedAt: string;
}

// Blueprint-synchronized volumetric limits
export const FIELD_LIMITS = {
  DISPLAY_NAME: 80,
  HOUSEHOLD_NAME: 100,
  ACCOUNT_NAME: 80,
  TX_TITLE: 120,
  CATEGORY: 60,
  SOURCE: 100,
  MERCHANT: 100,
  NOTES: 500,
  SHORT_NOTE: 300,
  BUDGET_NOTE: 250,
  DEBT_NOTE: 400,
  PERSON_NAME: 100,
  SAVING_NAME: 100,
  MAX_RECEIPT_CHARS: 340000,
} as const;
