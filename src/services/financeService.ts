import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  FIELD_LIMITS,
  type Account,
  type AccountType,
  type Budget,
  type CustomCategory,
  type DebtPayment,
  type DebtRecord,
  type DebtType,
  type Household,
  type HouseholdInvite,
  type HouseholdMember,
  type MemberRole,
  type OfflineTransactionPayload,
  type ReceiptDoc,
  type RelationType,
  type SavingEntry,
  type SavingEntryType,
  type SavingGoal,
  type Transaction,
  type TransactionHistoryItem,
  type TransactionType,
  type UserProfile,
} from '../types/finance';
import {
  formatRupiah,
  generateId,
  generateInviteCode,
  sanitizeStr,
  todayISO,
} from '../lib/format';
import {
  applyTransactionDelta,
  reverseTransactionDelta,
} from '../lib/calculations';

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  const attempt = async (): Promise<UserProfile> => {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const email = (user.email || '').slice(0, 160);
    const profile: Omit<UserProfile, 'createdAt' | 'updatedAt'> & {
      createdAt: ReturnType<typeof serverTimestamp>;
      updatedAt: ReturnType<typeof serverTimestamp>;
    } = {
      uid: user.uid,
      displayName:
        sanitizeStr(user.displayName || email.split('@')[0] || 'Pengguna', FIELD_LIMITS.DISPLAY_NAME) ||
        'Pengguna',
      email,
      photoURL: sanitizeStr(user.photoURL || '', 500),
      householdId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return {
      uid: profile.uid,
      displayName: profile.displayName,
      email: profile.email,
      photoURL: profile.photoURL,
      householdId: '',
    };
  };

  try {
    await user.getIdToken();
    return await attempt();
  } catch (firstError) {
    try {
      await user.getIdToken(true);
      return await attempt();
    } catch {
      handleFirestoreError(firstError, OperationType.WRITE, path);
    }
  }
}

export async function createHousehold(params: {
  user: User;
  householdName: string;
  displayName: string;
  relation: RelationType;
  initialAccountName?: string;
  initialAccountBalance?: number;
}): Promise<string> {
  const householdId = generateId('hh');
  const inviteCode = generateInviteCode();
  const cleanName = sanitizeStr(params.householdName, FIELD_LIMITS.HOUSEHOLD_NAME);
  const cleanDisplayName = sanitizeStr(params.displayName, FIELD_LIMITS.DISPLAY_NAME);
  if (!cleanName) throw new Error('Nama keluarga wajib diisi.');
  if (!cleanDisplayName) throw new Error('Nama tampilan wajib diisi.');

  // Guarantee users/{uid} document exists before atomic batch.update
  await ensureUserProfile(params.user);

  const batch = writeBatch(db);
  const householdRef = doc(db, 'households', householdId);
  const memberRef = doc(db, 'households', householdId, 'members', params.user.uid);
  const inviteRef = doc(db, 'householdInvites', inviteCode);
  const userRef = doc(db, 'users', params.user.uid);

  batch.set(householdRef, {
    id: householdId,
    name: cleanName,
    inviteCode,
    ownerId: params.user.uid,
    memberIds: [params.user.uid],
    currency: 'IDR',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(memberRef, {
    uid: params.user.uid,
    householdId,
    displayName: cleanDisplayName,
    relation: params.relation,
    role: 'owner' as MemberRole,
    canManageMembers: true,
    canManageCategories: true,
    canManageBudgets: true,
    canEditTransactions: true,
    canDeleteTransactions: true,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(inviteRef, {
    code: inviteCode,
    householdId,
    householdName: cleanName,
    ownerId: params.user.uid,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(userRef, {
    displayName: cleanDisplayName,
    householdId,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `households/${householdId}`);
  }

  // Create initial funding source if provided by user
  if (params.initialAccountName && params.initialAccountName.trim()) {
    await createAccount({
      householdId,
      name: params.initialAccountName.trim(),
      type: 'cash',
      initialBalance: Math.max(0, Math.round(params.initialAccountBalance || 0)),
      note: 'Dompet awal keluarga',
      userId: params.user.uid,
      userName: cleanDisplayName,
    });
  }

  return householdId;
}

export async function joinHouseholdByInviteCode(params: {
  user: User;
  inviteCode: string;
  displayName: string;
  relation: RelationType;
}): Promise<string> {
  const code = params.inviteCode.trim().toUpperCase();
  if (!/^[A-Z0-9-]{6,24}$/.test(code)) {
    throw new Error('Format kode undangan tidak valid.');
  }
  const cleanDisplayName = sanitizeStr(params.displayName, FIELD_LIMITS.DISPLAY_NAME);
  if (!cleanDisplayName) throw new Error('Nama tampilan wajib diisi.');

  const inviteRef = doc(db, 'householdInvites', code);
  let inviteSnap;
  try {
    inviteSnap = await getDoc(inviteRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `householdInvites/${code}`);
  }

  if (!inviteSnap.exists()) {
    throw new Error('Kode undangan tidak ditemukan. Periksa kembali kode dari pemilik keluarga.');
  }
  const invite = inviteSnap.data() as HouseholdInvite;
  if (!invite.active) {
    throw new Error('Kode undangan ini sudah dinonaktifkan.');
  }

  const householdId = invite.householdId;

  // Guarantee users/{uid} document exists before atomic batch.update
  await ensureUserProfile(params.user);

  const batch = writeBatch(db);
  const memberRef = doc(db, 'households', householdId, 'members', params.user.uid);
  const householdRef = doc(db, 'households', householdId);
  const userRef = doc(db, 'users', params.user.uid);

  batch.set(memberRef, {
    uid: params.user.uid,
    householdId,
    displayName: cleanDisplayName,
    relation: params.relation,
    role: 'member' as MemberRole,
    canManageMembers: false,
    canManageCategories: true,
    canManageBudgets: true,
    canEditTransactions: true,
    canDeleteTransactions: false,
    inviteCode: code,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(householdRef, {
    memberIds: arrayUnion(params.user.uid),
    updatedAt: serverTimestamp(),
  });

  batch.update(userRef, {
    displayName: cleanDisplayName,
    householdId,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `households/${householdId}/members/${params.user.uid}`);
  }

  return householdId;
}

export async function updateHouseholdName(householdId: string, newName: string, inviteCode: string): Promise<void> {
  const clean = sanitizeStr(newName, FIELD_LIMITS.HOUSEHOLD_NAME);
  if (!clean) throw new Error('Nama keluarga tidak boleh kosong.');
  const batch = writeBatch(db);
  batch.update(doc(db, 'households', householdId), {
    name: clean,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'householdInvites', inviteCode), {
    householdName: clean,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `households/${householdId}`);
  }
}

export async function rotateHouseholdInviteCode(
  household: Household,
  ownerId: string
): Promise<string> {
  const newCode = generateInviteCode();
  const batch = writeBatch(db);
  batch.delete(doc(db, 'householdInvites', household.inviteCode));
  batch.set(doc(db, 'householdInvites', newCode), {
    code: newCode,
    householdId: household.id,
    householdName: household.name,
    ownerId,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'households', household.id), {
    inviteCode: newCode,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    return newCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `households/${household.id}`);
  }
}

export async function updateMemberPermissions(
  householdId: string,
  memberUid: string,
  updates: Pick<
    HouseholdMember,
    | 'relation'
    | 'role'
    | 'canManageMembers'
    | 'canManageCategories'
    | 'canManageBudgets'
    | 'canEditTransactions'
    | 'canDeleteTransactions'
  >
): Promise<void> {
  const path = `households/${householdId}/members/${memberUid}`;
  try {
    await updateDoc(doc(db, 'households', householdId, 'members', memberUid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOwnMemberProfile(
  householdId: string,
  uid: string,
  displayName: string,
  relation: RelationType
): Promise<void> {
  const cleanName = sanitizeStr(displayName, FIELD_LIMITS.DISPLAY_NAME);
  if (!cleanName) throw new Error('Nama tampilan wajib diisi.');
  const batch = writeBatch(db);
  batch.update(doc(db, 'households', householdId, 'members', uid), {
    displayName: cleanName,
    relation,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', uid), {
    displayName: cleanName,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `households/${householdId}/members/${uid}`);
  }
}

export async function removeMemberFromHousehold(householdId: string, memberUid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'households', householdId, 'members', memberUid));
  batch.update(doc(db, 'households', householdId), {
    memberIds: arrayRemove(memberUid),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `households/${householdId}/members/${memberUid}`);
  }
}

export async function leaveHousehold(householdId: string, uid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'households', householdId, 'members', uid));
  batch.update(doc(db, 'households', householdId), {
    memberIds: arrayRemove(uid),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', uid), {
    householdId: '',
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `households/${householdId}/members/${uid}`);
  }
}

// ============================================================================
// ACCOUNTS / WALLETS
// ============================================================================
export async function createAccount(params: {
  householdId: string;
  name: string;
  type: AccountType;
  initialBalance: number;
  note: string;
  userId: string;
  userName: string;
}): Promise<string> {
  const id = generateId('acc');
  const path = `households/${params.householdId}/accounts/${id}`;
  const cleanName = sanitizeStr(params.name, FIELD_LIMITS.ACCOUNT_NAME);
  if (!cleanName) throw new Error('Nama rekening/dompet wajib diisi.');
  const balance = Math.max(0, Math.round(params.initialBalance));

  try {
    await setDoc(doc(db, 'households', params.householdId, 'accounts', id), {
      id,
      householdId: params.householdId,
      name: cleanName,
      type: params.type,
      initialBalance: balance,
      currentBalance: balance,
      note: sanitizeStr(params.note, FIELD_LIMITS.SHORT_NOTE),
      createdBy: params.userId,
      createdByName: sanitizeStr(params.userName, FIELD_LIMITS.DISPLAY_NAME),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAccount(params: {
  householdId: string;
  account: Account;
  name: string;
  type: AccountType;
  initialBalance: number;
  note: string;
}): Promise<void> {
  const path = `households/${params.householdId}/accounts/${params.account.id}`;
  const cleanName = sanitizeStr(params.name, FIELD_LIMITS.ACCOUNT_NAME);
  if (!cleanName) throw new Error('Nama rekening wajib diisi.');
  const newInitial = Math.max(0, Math.round(params.initialBalance));
  const accRef = doc(db, 'households', params.householdId, 'accounts', params.account.id);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(accRef);
      if (!snap.exists()) {
        throw new Error('Rekening atau dompet tidak ditemukan.');
      }
      const liveAcc = snap.data() as Account;
      const delta = newInitial - Math.round(liveAcc.initialBalance);
      const newCurrent = Math.round(liveAcc.currentBalance + delta);
      tx.update(accRef, {
        name: cleanName,
        type: params.type,
        initialBalance: newInitial,
        currentBalance: newCurrent,
        note: sanitizeStr(params.note, FIELD_LIMITS.SHORT_NOTE),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccount(householdId: string, accountId: string): Promise<void> {
  const path = `households/${householdId}/accounts/${accountId}`;
  try {
    await deleteDoc(doc(db, 'households', householdId, 'accounts', accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// TRANSACTIONS (ATOMIC BALANCE-SAFE CRUD)
// ============================================================================
export interface TransactionInput {
  id?: string;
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
  toAccountId?: string;
  toAccountName?: string;
  merchant?: string;
  notes?: string;
  receipt?: {
    id?: string;
    fileName: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    dataUrl: string;
  } | null;
  userId: string;
  userName: string;
}

export async function createTransactionAtomic(input: TransactionInput): Promise<string> {
  const txId = input.id || generateId('tx');
  const amount = Math.round(input.amount);
  if (amount <= 0) throw new Error('Nominal transaksi harus lebih dari Rp 0.');
  const cleanTitle = sanitizeStr(input.title, FIELD_LIMITS.TX_TITLE);
  if (!cleanTitle) throw new Error('Nama transaksi wajib diisi.');
  if (!input.accountId) throw new Error('Pilih rekening atau dompet terlebih dahulu.');
  if (input.type === 'transfer') {
    if (!input.toAccountId) throw new Error('Pilih rekening tujuan pemindahan saldo.');
    if (input.toAccountId === input.accountId) {
      throw new Error('Rekening asal dan rekening tujuan tidak boleh sama.');
    }
  }

  const path = `households/${input.householdId}/transactions/${txId}`;
  const txRef = doc(db, 'households', input.householdId, 'transactions', txId);
  const fromAccRef = doc(db, 'households', input.householdId, 'accounts', input.accountId);
  const toAccRef =
    input.type === 'transfer' && input.toAccountId
      ? doc(db, 'households', input.householdId, 'accounts', input.toAccountId)
      : null;

  const receiptId = input.receipt ? input.receipt.id || generateId('rcp') : '';

  try {
    await runTransaction(db, async (transaction) => {
      const existingTx = await transaction.get(txRef);
      if (existingTx.exists()) {
        // Idempotent guard: already synced previously, never duplicate!
        return;
      }

      const fromAccSnap = await transaction.get(fromAccRef);
      if (!fromAccSnap.exists()) {
        throw new Error('Rekening atau dompet yang dipilih tidak ditemukan.');
      }
      const fromAcc = fromAccSnap.data() as Account;

      let toAcc: Account | null = null;
      if (toAccRef) {
        const toAccSnap = await transaction.get(toAccRef);
        if (!toAccSnap.exists()) {
          throw new Error('Rekening tujuan tidak ditemukan.');
        }
        toAcc = toAccSnap.data() as Account;
      }

      if (input.type === 'income' || input.type === 'expense') {
        transaction.update(fromAccRef, {
          currentBalance: applyTransactionDelta(fromAcc.currentBalance, input.type, amount, 'from'),
          updatedAt: serverTimestamp(),
        });
      } else if (input.type === 'transfer' && toAccRef && toAcc) {
        transaction.update(fromAccRef, {
          currentBalance: applyTransactionDelta(fromAcc.currentBalance, 'transfer', amount, 'from'),
          updatedAt: serverTimestamp(),
        });
        transaction.update(toAccRef, {
          currentBalance: applyTransactionDelta(toAcc.currentBalance, 'transfer', amount, 'to'),
          updatedAt: serverTimestamp(),
        });
      }

      if (input.receipt && receiptId) {
        const receiptRef = doc(db, 'households', input.householdId, 'receipts', receiptId);
        transaction.set(receiptRef, {
          id: receiptId,
          householdId: input.householdId,
          transactionId: txId,
          fileName: sanitizeStr(input.receipt.fileName, 160),
          mimeType: input.receipt.mimeType,
          dataUrl: input.receipt.dataUrl,
          uploadedBy: input.userId,
          createdAt: serverTimestamp(),
        });
      }

      const cleanUserName = sanitizeStr(input.userName, FIELD_LIMITS.DISPLAY_NAME);
      transaction.set(txRef, {
        id: txId,
        householdId: input.householdId,
        type: input.type,
        date: input.date,
        title: cleanTitle,
        categoryGroup: sanitizeStr(
          input.type === 'transfer' ? 'Pemindahan Saldo' : input.categoryGroup,
          FIELD_LIMITS.CATEGORY
        ),
        category: sanitizeStr(
          input.type === 'transfer' ? 'Transfer Antar Rekening' : input.category,
          FIELD_LIMITS.CATEGORY
        ),
        amount,
        source: sanitizeStr(input.source, FIELD_LIMITS.SOURCE),
        accountId: input.accountId,
        accountName: sanitizeStr(fromAcc.name, FIELD_LIMITS.ACCOUNT_NAME),
        toAccountId: input.type === 'transfer' && toAcc ? toAcc.id : '',
        toAccountName: input.type === 'transfer' && toAcc ? sanitizeStr(toAcc.name, FIELD_LIMITS.ACCOUNT_NAME) : '',
        merchant: sanitizeStr(input.merchant, FIELD_LIMITS.MERCHANT),
        notes: sanitizeStr(input.notes, FIELD_LIMITS.NOTES),
        receiptId,
        createdBy: input.userId,
        createdByName: cleanUserName,
        updatedBy: input.userId,
        updatedByName: cleanUserName,
        history: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    return txId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function replayOfflineTransaction(payload: OfflineTransactionPayload): Promise<void> {
  await createTransactionAtomic({
    id: payload.id,
    householdId: payload.householdId,
    type: payload.type,
    date: payload.date,
    title: payload.title,
    categoryGroup: payload.categoryGroup,
    category: payload.category,
    amount: payload.amount,
    source: payload.source,
    accountId: payload.accountId,
    accountName: payload.accountName,
    toAccountId: payload.toAccountId,
    toAccountName: payload.toAccountName,
    merchant: payload.merchant,
    notes: payload.notes,
    receipt: payload.receipt || null,
    userId: payload.createdBy,
    userName: payload.createdByName,
  });
}

export async function updateTransactionAtomic(
  existingTx: Transaction,
  input: Omit<TransactionInput, 'id' | 'householdId'> & { removeReceipt?: boolean }
): Promise<void> {
  const householdId = existingTx.householdId;
  const amount = Math.round(input.amount);
  if (amount <= 0) throw new Error('Nominal transaksi harus lebih dari Rp 0.');
  const cleanTitle = sanitizeStr(input.title, FIELD_LIMITS.TX_TITLE);
  if (!cleanTitle) throw new Error('Nama transaksi wajib diisi.');
  if (input.type === 'transfer' && input.accountId === input.toAccountId) {
    throw new Error('Rekening asal dan tujuan tidak boleh sama.');
  }

  const path = `households/${householdId}/transactions/${existingTx.id}`;
  const txRef = doc(db, 'households', householdId, 'transactions', existingTx.id);

  try {
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(txRef);
      if (!snap.exists()) {
        throw new Error('Transaksi tidak ditemukan atau sudah dihapus.');
      }
      const oldTx = snap.data() as Transaction;

      // Gather all unique account IDs involved in old & new transaction
      const accountIds = new Set<string>([oldTx.accountId, input.accountId]);
      if (oldTx.type === 'transfer' && oldTx.toAccountId) accountIds.add(oldTx.toAccountId);
      if (input.type === 'transfer' && input.toAccountId) accountIds.add(input.toAccountId);

      const balances = new Map<string, { acc: Account; balance: number }>();
      for (const accId of accountIds) {
        if (!accId) continue;
        const accSnap = await transaction.get(doc(db, 'households', householdId, 'accounts', accId));
        if (accSnap.exists()) {
          const accData = accSnap.data() as Account;
          balances.set(accId, { acc: accData, balance: accData.currentBalance });
        }
      }

      if (!balances.has(input.accountId)) {
        throw new Error('Rekening yang dipilih tidak ditemukan.');
      }
      if (input.type === 'transfer' && (!input.toAccountId || !balances.has(input.toAccountId))) {
        throw new Error('Rekening tujuan tidak ditemukan.');
      }

      // 1. Reverse OLD transaction effect
      const oldFrom = balances.get(oldTx.accountId);
      if (oldFrom) {
        oldFrom.balance = reverseTransactionDelta(oldFrom.balance, oldTx.type, oldTx.amount, 'from');
        if (oldTx.type === 'transfer' && oldTx.toAccountId) {
          const oldTo = balances.get(oldTx.toAccountId);
          if (oldTo) {
            oldTo.balance = reverseTransactionDelta(oldTo.balance, 'transfer', oldTx.amount, 'to');
          }
        }
      }

      // 2. Apply NEW transaction effect
      const newFrom = balances.get(input.accountId)!;
      newFrom.balance = applyTransactionDelta(newFrom.balance, input.type, amount, 'from');
      if (input.type === 'transfer' && input.toAccountId) {
        const newTo = balances.get(input.toAccountId)!;
        newTo.balance = applyTransactionDelta(newTo.balance, 'transfer', amount, 'to');
      }

      // 3. Persist updated account balances
      for (const [accId, entry] of balances.entries()) {
        if (entry.balance !== entry.acc.currentBalance) {
          transaction.update(doc(db, 'households', householdId, 'accounts', accId), {
            currentBalance: Math.round(entry.balance),
            updatedAt: serverTimestamp(),
          });
        }
      }

      // 4. Receipt updates
      let nextReceiptId = oldTx.receiptId || '';
      if (input.removeReceipt && oldTx.receiptId) {
        transaction.delete(doc(db, 'households', householdId, 'receipts', oldTx.receiptId));
        nextReceiptId = '';
      }
      if (input.receipt) {
        if (oldTx.receiptId) {
          transaction.delete(doc(db, 'households', householdId, 'receipts', oldTx.receiptId));
        }
        nextReceiptId = generateId('rcp');
        transaction.set(doc(db, 'households', householdId, 'receipts', nextReceiptId), {
          id: nextReceiptId,
          householdId,
          transactionId: oldTx.id,
          fileName: sanitizeStr(input.receipt.fileName, 160),
          mimeType: input.receipt.mimeType,
          dataUrl: input.receipt.dataUrl,
          uploadedBy: input.userId,
          createdAt: serverTimestamp(),
        });
      }

      // 5. Build audit history entry
      const changes: string[] = [];
      if (oldTx.amount !== amount) {
        changes.push(`Nominal ${formatRupiah(oldTx.amount)} -> ${formatRupiah(amount)}`);
      }
      if (oldTx.title !== cleanTitle) changes.push(`Judul diubah`);
      if (oldTx.category !== input.category) changes.push(`Kategori -> ${input.category}`);
      if (oldTx.date !== input.date) changes.push(`Tanggal -> ${input.date}`);
      if (oldTx.accountId !== input.accountId) changes.push(`Rekening -> ${newFrom.acc.name}`);
      const summary = changes.length > 0 ? changes.join(', ') : 'Rincian transaksi diperbarui';

      const cleanUserName = sanitizeStr(input.userName, FIELD_LIMITS.DISPLAY_NAME);
      const nextHistory: TransactionHistoryItem[] = [
        ...(oldTx.history || []),
        {
          editedAt: new Date().toISOString(),
          editedByName: cleanUserName,
          summary: summary.slice(0, 200),
        },
      ].slice(-25);

      const toAccObj =
        input.type === 'transfer' && input.toAccountId ? balances.get(input.toAccountId)?.acc : null;

      transaction.update(txRef, {
        type: input.type,
        date: input.date,
        title: cleanTitle,
        categoryGroup: sanitizeStr(
          input.type === 'transfer' ? 'Pemindahan Saldo' : input.categoryGroup,
          FIELD_LIMITS.CATEGORY
        ),
        category: sanitizeStr(
          input.type === 'transfer' ? 'Transfer Antar Rekening' : input.category,
          FIELD_LIMITS.CATEGORY
        ),
        amount,
        source: sanitizeStr(input.source, FIELD_LIMITS.SOURCE),
        accountId: input.accountId,
        accountName: sanitizeStr(newFrom.acc.name, FIELD_LIMITS.ACCOUNT_NAME),
        toAccountId: toAccObj ? toAccObj.id : '',
        toAccountName: toAccObj ? sanitizeStr(toAccObj.name, FIELD_LIMITS.ACCOUNT_NAME) : '',
        merchant: sanitizeStr(input.merchant, FIELD_LIMITS.MERCHANT),
        notes: sanitizeStr(input.notes, FIELD_LIMITS.NOTES),
        receiptId: nextReceiptId,
        updatedBy: input.userId,
        updatedByName: cleanUserName,
        history: nextHistory,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransactionAtomic(tx: Transaction): Promise<void> {
  const householdId = tx.householdId;
  const path = `households/${householdId}/transactions/${tx.id}`;
  const txRef = doc(db, 'households', householdId, 'transactions', tx.id);

  try {
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(txRef);
      if (!snap.exists()) return;
      const oldTx = snap.data() as Transaction;

      const fromAccRef = doc(db, 'households', householdId, 'accounts', oldTx.accountId);
      const fromSnap = await transaction.get(fromAccRef);

      let toAccRef = null;
      let toSnap = null;
      if (oldTx.type === 'transfer' && oldTx.toAccountId) {
        toAccRef = doc(db, 'households', householdId, 'accounts', oldTx.toAccountId);
        toSnap = await transaction.get(toAccRef);
      }

      if (fromSnap.exists()) {
        const fromAcc = fromSnap.data() as Account;
        transaction.update(fromAccRef, {
          currentBalance: reverseTransactionDelta(
            fromAcc.currentBalance,
            oldTx.type,
            oldTx.amount,
            'from'
          ),
          updatedAt: serverTimestamp(),
        });
      }

      if (oldTx.type === 'transfer' && toAccRef && toSnap && toSnap.exists()) {
        const toAcc = toSnap.data() as Account;
        transaction.update(toAccRef, {
          currentBalance: reverseTransactionDelta(
            toAcc.currentBalance,
            'transfer',
            oldTx.amount,
            'to'
          ),
          updatedAt: serverTimestamp(),
        });
      }

      if (oldTx.receiptId) {
        transaction.delete(doc(db, 'households', householdId, 'receipts', oldTx.receiptId));
      }

      transaction.delete(txRef);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchReceipt(householdId: string, receiptId: string): Promise<ReceiptDoc | null> {
  const path = `households/${householdId}/receipts/${receiptId}`;
  try {
    const snap = await getDoc(doc(db, 'households', householdId, 'receipts', receiptId));
    return snap.exists() ? (snap.data() as ReceiptDoc) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// ============================================================================
// MONTHLY BUDGETS
// ============================================================================
export async function saveBudget(params: {
  id?: string;
  householdId: string;
  month: string;
  categoryGroup: string;
  category: string;
  limitAmount: number;
  note: string;
  userId: string;
}): Promise<string> {
  const limit = Math.round(params.limitAmount);
  if (limit <= 0) throw new Error('Batas anggaran harus lebih dari Rp 0.');
  const id = params.id || generateId('bdg');
  const path = `households/${params.householdId}/budgets/${id}`;

  try {
    if (params.id) {
      await updateDoc(doc(db, 'households', params.householdId, 'budgets', id), {
        categoryGroup: sanitizeStr(params.categoryGroup, FIELD_LIMITS.CATEGORY),
        category: sanitizeStr(params.category, FIELD_LIMITS.CATEGORY),
        limitAmount: limit,
        note: sanitizeStr(params.note, FIELD_LIMITS.BUDGET_NOTE),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'households', params.householdId, 'budgets', id), {
        id,
        householdId: params.householdId,
        month: params.month,
        categoryGroup: sanitizeStr(params.categoryGroup, FIELD_LIMITS.CATEGORY),
        category: sanitizeStr(params.category, FIELD_LIMITS.CATEGORY),
        limitAmount: limit,
        note: sanitizeStr(params.note, FIELD_LIMITS.BUDGET_NOTE),
        createdBy: params.userId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, params.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteBudget(householdId: string, budgetId: string): Promise<void> {
  const path = `households/${householdId}/budgets/${budgetId}`;
  try {
    await deleteDoc(doc(db, 'households', householdId, 'budgets', budgetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function copyBudgetsFromMonth(params: {
  householdId: string;
  sourceBudgets: Budget[];
  targetMonth: string;
  existingTargetCategories: Set<string>;
  userId: string;
}): Promise<number> {
  const toCopy = params.sourceBudgets.filter(
    (b) => !params.existingTargetCategories.has(b.category)
  );
  if (toCopy.length === 0) return 0;

  const batch = writeBatch(db);
  for (const b of toCopy) {
    const id = generateId('bdg');
    batch.set(doc(db, 'households', params.householdId, 'budgets', id), {
      id,
      householdId: params.householdId,
      month: params.targetMonth,
      categoryGroup: b.categoryGroup,
      category: b.category,
      limitAmount: b.limitAmount,
      note: b.note || '',
      createdBy: params.userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    return toCopy.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `households/${params.householdId}/budgets`);
  }
}

// ============================================================================
// SAVINGS GOALS & ENTRIES
// ============================================================================
export async function createSavingGoal(params: {
  householdId: string;
  name: string;
  targetAmount: number;
  startDate: string;
  targetDate: string;
  note: string;
  userId: string;
  userName: string;
}): Promise<string> {
  const id = generateId('sav');
  const path = `households/${params.householdId}/savings/${id}`;
  const target = Math.round(params.targetAmount);
  if (target <= 0) throw new Error('Target nominal tabungan harus lebih dari Rp 0.');

  try {
    await setDoc(doc(db, 'households', params.householdId, 'savings', id), {
      id,
      householdId: params.householdId,
      name: sanitizeStr(params.name, FIELD_LIMITS.SAVING_NAME),
      targetAmount: target,
      currentAmount: 0,
      startDate: params.startDate || todayISO(),
      targetDate: params.targetDate || todayISO(),
      status: 'active',
      note: sanitizeStr(params.note, FIELD_LIMITS.SHORT_NOTE),
      createdBy: params.userId,
      createdByName: sanitizeStr(params.userName, FIELD_LIMITS.DISPLAY_NAME),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSavingGoalDetails(params: {
  householdId: string;
  savingId: string;
  name: string;
  targetAmount: number;
  startDate: string;
  targetDate: string;
  note: string;
}): Promise<void> {
  const path = `households/${params.householdId}/savings/${params.savingId}`;
  try {
    await updateDoc(doc(db, 'households', params.householdId, 'savings', params.savingId), {
      name: sanitizeStr(params.name, FIELD_LIMITS.SAVING_NAME),
      targetAmount: Math.max(1, Math.round(params.targetAmount)),
      startDate: params.startDate,
      targetDate: params.targetDate,
      note: sanitizeStr(params.note, FIELD_LIMITS.SHORT_NOTE),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordSavingEntryAtomic(params: {
  householdId: string;
  savingId: string;
  type: SavingEntryType;
  amount: number;
  date: string;
  accountId: string;
  accountName: string;
  note: string;
  userId: string;
  userName: string;
}): Promise<void> {
  const amount = Math.round(params.amount);
  if (amount <= 0) throw new Error('Nominal harus lebih dari Rp 0.');
  const entryId = generateId('sen');
  const savingRef = doc(db, 'households', params.householdId, 'savings', params.savingId);
  const entryRef = doc(db, 'households', params.householdId, 'savings', params.savingId, 'entries', entryId);
  const accRef = params.accountId
    ? doc(db, 'households', params.householdId, 'accounts', params.accountId)
    : null;

  try {
    await runTransaction(db, async (tx) => {
      const savSnap = await tx.get(savingRef);
      if (!savSnap.exists()) throw new Error('Target tabungan tidak ditemukan.');
      const saving = savSnap.data() as SavingGoal;

      let accData: Account | null = null;
      if (accRef) {
        const accSnap = await tx.get(accRef);
        if (accSnap.exists()) accData = accSnap.data() as Account;
      }

      if (params.type === 'withdraw' && amount > saving.currentAmount) {
        throw new Error('Nominal penarikan melebihi saldo tabungan terkumpul.');
      }

      const nextAmount =
        params.type === 'deposit'
          ? Math.round(saving.currentAmount + amount)
          : Math.round(saving.currentAmount - amount);
      const nextStatus = nextAmount >= saving.targetAmount ? 'completed' : 'active';

      if (accRef && accData) {
        const nextAccBalance =
          params.type === 'deposit'
            ? Math.round(accData.currentBalance - amount)
            : Math.round(accData.currentBalance + amount);
        tx.update(accRef, {
          currentBalance: nextAccBalance,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(savingRef, {
        currentAmount: nextAmount,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      tx.set(entryRef, {
        id: entryId,
        householdId: params.householdId,
        savingId: params.savingId,
        type: params.type,
        amount,
        date: params.date || todayISO(),
        accountId: accData ? accData.id : '',
        accountName: accData ? sanitizeStr(accData.name, FIELD_LIMITS.ACCOUNT_NAME) : '',
        note: sanitizeStr(params.note, FIELD_LIMITS.SHORT_NOTE),
        createdBy: params.userId,
        createdByName: sanitizeStr(params.userName, FIELD_LIMITS.DISPLAY_NAME),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `households/${params.householdId}/savings/${params.savingId}`);
  }
}

export async function fetchSavingEntries(householdId: string, savingId: string): Promise<SavingEntry[]> {
  const path = `households/${householdId}/savings/${savingId}/entries`;
  try {
    const q = query(
      collection(db, 'households', householdId, 'savings', savingId, 'entries'),
      where('householdId', '==', householdId),
      where('savingId', '==', savingId)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as SavingEntry)
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteSavingGoal(householdId: string, savingId: string): Promise<void> {
  const path = `households/${householdId}/savings/${savingId}`;
  try {
    await deleteDoc(doc(db, 'households', householdId, 'savings', savingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// DEBTS & RECEIVABLES (UTANG & PIUTANG)
// ============================================================================
export async function createDebtRecord(params: {
  householdId: string;
  type: DebtType;
  personName: string;
  monthlyInstallment?: number;
  tenorMonths?: number;
  initialAmount: number;
  date: string;
  dueDate: string;
  note: string;
  userId: string;
  userName: string;
}): Promise<string> {
  const id = generateId('dbt');
  const path = `households/${params.householdId}/debts/${id}`;
  const amount = Math.round(params.initialAmount);
  if (amount <= 0) throw new Error('Total pinjaman harus lebih dari Rp 0.');

  try {
    await setDoc(doc(db, 'households', params.householdId, 'debts', id), {
      id,
      householdId: params.householdId,
      type: params.type,
      personName: sanitizeStr(params.personName, FIELD_LIMITS.PERSON_NAME),
      monthlyInstallment: params.monthlyInstallment ? Math.round(params.monthlyInstallment) : 0,
      tenorMonths: params.tenorMonths ? Number(params.tenorMonths) : 0,
      initialAmount: amount,
      paidAmount: 0,
      remainingAmount: amount,
      date: params.date || todayISO(),
      dueDate: params.dueDate || todayISO(),
      status: 'unpaid',
      note: sanitizeStr(params.note, FIELD_LIMITS.DEBT_NOTE),
      createdBy: params.userId,
      createdByName: sanitizeStr(params.userName, FIELD_LIMITS.DISPLAY_NAME),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function recordDebtPaymentAtomic(params: {
  householdId: string;
  debtId: string;
  amount: number;
  date: string;
  accountId: string;
  note: string;
  userId: string;
  userName: string;
}): Promise<void> {
  const amount = Math.round(params.amount);
  if (amount <= 0) throw new Error('Nominal pembayaran harus lebih dari Rp 0.');
  const paymentId = generateId('pay');
  const debtRef = doc(db, 'households', params.householdId, 'debts', params.debtId);
  const paymentRef = doc(db, 'households', params.householdId, 'debts', params.debtId, 'payments', paymentId);
  const accRef = params.accountId
    ? doc(db, 'households', params.householdId, 'accounts', params.accountId)
    : null;

  try {
    await runTransaction(db, async (tx) => {
      const debtSnap = await tx.get(debtRef);
      if (!debtSnap.exists()) throw new Error('Catatan utang/piutang tidak ditemukan.');
      const debt = debtSnap.data() as DebtRecord;
      if (debt.status === 'paid') throw new Error('Catatan ini sudah lunas.');
      if (amount > debt.remainingAmount) {
        throw new Error(`Pembayaran melebihi sisa (${formatRupiah(debt.remainingAmount)}).`);
      }

      let accData: Account | null = null;
      if (accRef) {
        const accSnap = await tx.get(accRef);
        if (accSnap.exists()) accData = accSnap.data() as Account;
      }

      const nextPaid = Math.round(debt.paidAmount + amount);
      const nextRemaining = Math.round(debt.initialAmount - nextPaid);
      const nextStatus = nextRemaining === 0 ? 'paid' : 'unpaid';

      if (accRef && accData) {
        const nextAccBalance =
          debt.type === 'debt'
            ? Math.round(accData.currentBalance - amount)
            : Math.round(accData.currentBalance + amount);
        tx.update(accRef, {
          currentBalance: nextAccBalance,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(debtRef, {
        paidAmount: nextPaid,
        remainingAmount: nextRemaining,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      tx.set(paymentRef, {
        id: paymentId,
        householdId: params.householdId,
        debtId: params.debtId,
        amount,
        date: params.date || todayISO(),
        accountId: accData ? accData.id : '',
        accountName: accData ? sanitizeStr(accData.name, FIELD_LIMITS.ACCOUNT_NAME) : '',
        note: sanitizeStr(params.note, FIELD_LIMITS.SHORT_NOTE),
        createdBy: params.userId,
        createdByName: sanitizeStr(params.userName, FIELD_LIMITS.DISPLAY_NAME),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `households/${params.householdId}/debts/${params.debtId}`);
  }
}

export async function fetchDebtPayments(householdId: string, debtId: string): Promise<DebtPayment[]> {
  const path = `households/${householdId}/debts/${debtId}/payments`;
  try {
    const q = query(
      collection(db, 'households', householdId, 'debts', debtId, 'payments'),
      where('householdId', '==', householdId),
      where('debtId', '==', debtId)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as DebtPayment)
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteDebtRecord(householdId: string, debtId: string): Promise<void> {
  const path = `households/${householdId}/debts/${debtId}`;
  try {
    await deleteDoc(doc(db, 'households', householdId, 'debts', debtId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// CUSTOM CATEGORIES
// ============================================================================
export async function createCustomCategory(params: {
  householdId: string;
  type: 'income' | 'expense';
  group: string;
  name: string;
  userId: string;
}): Promise<string> {
  const id = generateId('cat');
  const path = `households/${params.householdId}/categories/${id}`;
  const cleanName = sanitizeStr(params.name, FIELD_LIMITS.CATEGORY);
  if (!cleanName) throw new Error('Nama kategori wajib diisi.');

  try {
    await setDoc(doc(db, 'households', params.householdId, 'categories', id), {
      id,
      householdId: params.householdId,
      type: params.type,
      group: sanitizeStr(params.group || (params.type === 'income' ? 'Pemasukan' : 'Lain-lain'), FIELD_LIMITS.CATEGORY),
      name: cleanName,
      createdBy: params.userId,
      createdAt: serverTimestamp(),
    } satisfies Omit<CustomCategory, 'createdAt'> & { createdAt: ReturnType<typeof serverTimestamp> });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCustomCategory(householdId: string, categoryId: string): Promise<void> {
  const path = `households/${householdId}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'households', householdId, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
