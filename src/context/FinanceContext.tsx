import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  auth,
  authPopupRedirectResolver,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  ensureUserProfile,
  replayOfflineTransaction,
} from '../services/financeService';
import {
  enqueueOfflineTransaction,
  readOfflineQueue,
  removeOfflineTransaction,
} from '../lib/offlineQueue';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type {
  Account,
  Budget,
  CustomCategory,
  DebtRecord,
  Household,
  HouseholdMember,
  OfflineTransactionPayload,
  SavingGoal,
  Transaction,
  UserProfile,
} from '../types/finance';

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning';
  text: string;
}

interface FinanceContextValue {
  user: User | null;
  authLoading: boolean;
  signingIn: boolean;
  authError: string;
  profile: UserProfile | null;
  profileLoaded: boolean;
  household: Household | null;
  members: HouseholdMember[];
  currentMember: HouseholdMember | null;
  accounts: Account[];
  transactions: Transaction[];
  budgets: Budget[];
  savings: SavingGoal[];
  debts: DebtRecord[];
  customCategories: CustomCategory[];
  dataLoading: boolean;
  isOnline: boolean;
  offlineQueue: OfflineTransactionPayload[];
  isSyncingOffline: boolean;
  toasts: ToastMessage[];
  signInWithGoogle: (preferRedirect?: boolean) => Promise<void>;
  clearAuthError: () => void;
  logout: () => Promise<void>;
  notify: (type: 'success' | 'error' | 'warning', text: string) => void;
  dismissToast: (id: string) => void;
  queueOfflineTx: (payload: OfflineTransactionPayload) => void;
  syncOfflineQueueNow: () => Promise<void>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isOnline = useOnlineStatus();
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [household, setHousehold] = useState<Household | null>(null);
  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [rawTransactions, setRawTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [savings, setSavings] = useState<SavingGoal[]>([]);
  const [debts, setDebts] = useState<DebtRecord[]>([]);
  const [customCategories, setCustomCategories] = useState<CustomCategory[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineTransactionPayload[]>([]);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const syncingRef = useRef(false);

  const notify = useCallback((type: 'success' | 'error' | 'warning', text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearAuthError = useCallback(() => setAuthError(''), []);

  // 1. Capture Google redirect result (mobile/PWA flow) + Auth state listener
  useEffect(() => {
    let mounted = true;
    let redirectChecked = false;
    let authStateReceived = false;

    const finishLoadingIfReady = () => {
      if (mounted && redirectChecked && authStateReceived) {
        setAuthLoading(false);
      }
    };

    getRedirectResult(auth, authPopupRedirectResolver)
      .then((result) => {
        if (mounted && result?.user) {
          setAuthError('');
        }
      })
      .catch((error: { code?: string; message?: string }) => {
        if (!mounted) return;
        const code = error?.code || '';
        if (code === 'auth/unauthorized-domain') {
          setAuthError(
            `Domain "${window.location.hostname}" belum diizinkan di Firebase Authentication. Tambahkan domain ini di Firebase Console → Authentication → Settings → Authorized domains.`
          );
        } else if (code && code !== 'auth/popup-closed-by-user') {
          setAuthError(`Gagal menyelesaikan login Google (${code}). Silakan coba masuk kembali.`);
        }
      })
      .finally(() => {
        redirectChecked = true;
        finishLoadingIfReady();
      });

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!mounted) return;
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setProfileLoaded(true);
        setHousehold(null);
        setMembers([]);
        setAccounts([]);
        setRawTransactions([]);
        setBudgets([]);
        setSavings([]);
        setDebts([]);
        setCustomCategories([]);
        authStateReceived = true;
        finishLoadingIfReady();
        return;
      }
      setProfileLoaded(false);
      try {
        const ensured = await ensureUserProfile(firebaseUser);
        if (mounted) {
          setProfile(ensured);
        }
      } catch (err) {
        console.error('Failed ensuring profile:', err);
      } finally {
        if (mounted) {
          setProfileLoaded(true);
          authStateReceived = true;
          finishLoadingIfReady();
        }
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  // 2. Realtime user profile listener
  useEffect(() => {
    if (!user) return;
    const path = `users/${user.uid}`;
    const unsub = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
          setProfileLoaded(true);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
    return () => unsub();
  }, [user]);

  const householdId = profile?.householdId || '';

  // Refresh offline queue list whenever household changes
  useEffect(() => {
    if (!householdId) {
      setOfflineQueue([]);
      return;
    }
    setOfflineQueue(readOfflineQueue(householdId));
  }, [householdId]);

  // 3. Realtime household + subcollections listeners (only when authenticated & joined a household)
  useEffect(() => {
    if (!user || !householdId) {
      setHousehold(null);
      setMembers([]);
      setAccounts([]);
      setRawTransactions([]);
      setBudgets([]);
      setSavings([]);
      setDebts([]);
      setCustomCategories([]);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    let readyCount = 0;
    const markReady = () => {
      readyCount += 1;
      if (readyCount >= 3) setDataLoading(false);
    };

    const unsubHousehold = onSnapshot(
      doc(db, 'households', householdId),
      (snap) => {
        setHousehold(snap.exists() ? (snap.data() as Household) : null);
        markReady();
      },
      (error) => {
        // If user was removed from household, clear gracefully
        if (error.code === 'permission-denied') {
          setHousehold(null);
          setDataLoading(false);
          return;
        }
        handleFirestoreError(error, OperationType.GET, `households/${householdId}`);
      }
    );

    const unsubMembers = onSnapshot(
      query(collection(db, 'households', householdId, 'members'), where('householdId', '==', householdId)),
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as HouseholdMember));
        markReady();
      },
      (error) => {
        if (error.code === 'permission-denied') return;
        handleFirestoreError(error, OperationType.LIST, `households/${householdId}/members`);
      }
    );

    const unsubAccounts = onSnapshot(
      query(collection(db, 'households', householdId, 'accounts'), where('householdId', '==', householdId)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Account)
          .sort((a, b) => a.name.localeCompare(b.name, 'id'));
        setAccounts(list);
        markReady();
      },
      (error) => {
        if (error.code === 'permission-denied') return;
        handleFirestoreError(error, OperationType.LIST, `households/${householdId}/accounts`);
      }
    );

    const unsubTransactions = onSnapshot(
      query(collection(db, 'households', householdId, 'transactions'), where('householdId', '==', householdId)),
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            ...(d.data() as Transaction),
            _pendingSync: d.metadata.hasPendingWrites,
          }))
          .sort((a, b) => {
            const cmp = b.date.localeCompare(a.date);
            if (cmp !== 0) return cmp;
            const aTime = a.createdAt?.toMillis?.() ?? 0;
            const bTime = b.createdAt?.toMillis?.() ?? 0;
            return bTime - aTime;
          });
        setRawTransactions(list);
      },
      (error) => {
        if (error.code === 'permission-denied') return;
        handleFirestoreError(error, OperationType.LIST, `households/${householdId}/transactions`);
      }
    );

    const unsubBudgets = onSnapshot(
      query(collection(db, 'households', householdId, 'budgets'), where('householdId', '==', householdId)),
      (snap) => {
        setBudgets(snap.docs.map((d) => d.data() as Budget));
      },
      (error) => {
        if (error.code === 'permission-denied') return;
        handleFirestoreError(error, OperationType.LIST, `households/${householdId}/budgets`);
      }
    );

    const unsubSavings = onSnapshot(
      query(collection(db, 'households', householdId, 'savings'), where('householdId', '==', householdId)),
      (snap) => {
        setSavings(
          snap.docs
            .map((d) => d.data() as SavingGoal)
            .sort((a, b) => a.targetDate.localeCompare(b.targetDate))
        );
      },
      (error) => {
        if (error.code === 'permission-denied') return;
        handleFirestoreError(error, OperationType.LIST, `households/${householdId}/savings`);
      }
    );

    const unsubDebts = onSnapshot(
      query(collection(db, 'households', householdId, 'debts'), where('householdId', '==', householdId)),
      (snap) => {
        setDebts(
          snap.docs
            .map((d) => d.data() as DebtRecord)
            .sort((a, b) => {
              if (a.status !== b.status) return a.status === 'unpaid' ? -1 : 1;
              return a.dueDate.localeCompare(b.dueDate);
            })
        );
      },
      (error) => {
        if (error.code === 'permission-denied') return;
        handleFirestoreError(error, OperationType.LIST, `households/${householdId}/debts`);
      }
    );

    const unsubCategories = onSnapshot(
      query(collection(db, 'households', householdId, 'categories'), where('householdId', '==', householdId)),
      (snap) => {
        setCustomCategories(snap.docs.map((d) => d.data() as CustomCategory));
      },
      (error) => {
        if (error.code === 'permission-denied') return;
        handleFirestoreError(error, OperationType.LIST, `households/${householdId}/categories`);
      }
    );

    return () => {
      unsubHousehold();
      unsubMembers();
      unsubAccounts();
      unsubTransactions();
      unsubBudgets();
      unsubSavings();
      unsubDebts();
      unsubCategories();
    };
  }, [user, householdId]);

  // 4. Sync offline transaction queue automatically when online
  const syncOfflineQueueNow = useCallback(async () => {
    if (!householdId || !navigator.onLine || syncingRef.current) return;
    const queued = readOfflineQueue(householdId);
    if (queued.length === 0) return;

    syncingRef.current = true;
    setIsSyncingOffline(true);
    let syncedCount = 0;

    for (const item of queued) {
      try {
        await replayOfflineTransaction(item);
        removeOfflineTransaction(item.id);
        syncedCount += 1;
      } catch (err) {
        console.error('Failed syncing offline item:', item.id, err);
        break;
      }
    }

    setOfflineQueue(readOfflineQueue(householdId));
    setIsSyncingOffline(false);
    syncingRef.current = false;

    if (syncedCount > 0) {
      notify('success', `${syncedCount} transaksi offline berhasil disinkronkan permanen ke server.`);
    }
  }, [householdId, notify]);

  useEffect(() => {
    if (isOnline && householdId && offlineQueue.length > 0) {
      syncOfflineQueueNow();
    }
  }, [isOnline, householdId, offlineQueue.length, syncOfflineQueueNow]);

  const queueOfflineTx = useCallback(
    (payload: OfflineTransactionPayload) => {
      enqueueOfflineTransaction(payload);
      setOfflineQueue(readOfflineQueue(payload.householdId));
      notify(
        'warning',
        'Sedang offline: transaksi masuk antrean (menunggu sinkronisasi ke server).'
      );
    },
    [notify]
  );

  // Merge confirmed server transactions with queued offline transactions (deduplicated by unique ID)
  const transactions = useMemo(() => {
    if (offlineQueue.length === 0) return rawTransactions;
    const serverIds = new Set(rawTransactions.map((t) => t.id));
    const pendingItems: Transaction[] = offlineQueue
      .filter((q) => !serverIds.has(q.id))
      .map((q) => ({
        id: q.id,
        householdId: q.householdId,
        type: q.type,
        date: q.date,
        title: q.title,
        categoryGroup: q.categoryGroup,
        category: q.category,
        amount: q.amount,
        source: q.source,
        accountId: q.accountId,
        accountName: q.accountName,
        toAccountId: q.toAccountId,
        toAccountName: q.toAccountName,
        merchant: q.merchant,
        notes: q.notes,
        receiptId: q.receipt?.id || '',
        createdBy: q.createdBy,
        createdByName: q.createdByName,
        updatedBy: q.createdBy,
        updatedByName: q.createdByName,
        history: [],
        _pendingSync: true,
        _offlineQueued: true,
      }));
    return [...pendingItems, ...rawTransactions].sort((a, b) => b.date.localeCompare(a.date));
  }, [rawTransactions, offlineQueue]);

  const currentMember = useMemo(
    () => (user ? members.find((m) => m.uid === user.uid) || null : null),
    [members, user]
  );

  const signInWithGoogle = useCallback(
    async (preferRedirect = false) => {
      if (signingIn) return;
      setAuthError('');
      setSigningIn(true);

      const isInIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();

      const isStandalonePWA =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;

      // Explicit redirect or installed standalone PWA on top-level window goes directly to Google
      if (!isInIframe && (preferRedirect || isStandalonePWA)) {
        try {
          await signInWithRedirect(auth, googleProvider, authPopupRedirectResolver);
          return;
        } catch (error) {
          const code = (error as { code?: string })?.code || '';
          if (code === 'auth/unauthorized-domain') {
            setAuthError(
              `Domain "${window.location.hostname}" belum terdaftar di Firebase Console → Authentication → Settings → Authorized domains.`
            );
          } else {
            setAuthError('Gagal mengarahkan ke halaman login Google. Coba lagi atau buka di Chrome/Safari.');
          }
          setSigningIn(false);
          return;
        }
      }

      // Synchronous popup call directly inside user gesture (works on Android Chrome, iOS Safari, Desktop & AI Studio iframe)
      try {
        await signInWithPopup(auth, googleProvider, authPopupRedirectResolver);
        setSigningIn(false);
      } catch (error) {
        const code = (error as { code?: string })?.code || '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          setSigningIn(false);
          return;
        }

        // If mobile/desktop browser blocked the popup and we are top-level, seamlessly redirect to Google
        if (
          !isInIframe &&
          (code === 'auth/popup-blocked' ||
            code === 'auth/operation-not-supported-in-this-environment' ||
            code === 'auth/internal-error')
        ) {
          try {
            await signInWithRedirect(auth, googleProvider, authPopupRedirectResolver);
            return;
          } catch {
            setAuthError(
              'Pop-up diblokir dan pengalihan gagal. Izinkan pop-up atau buka aplikasi di browser Chrome/Safari.'
            );
          }
        } else if (code === 'auth/unauthorized-domain') {
          setAuthError(
            `Domain "${window.location.hostname}" belum diizinkan di Firebase Authentication. Tambahkan domain ini di Firebase Console → Authentication → Settings → Authorized domains.`
          );
        } else if (code === 'auth/network-request-failed') {
          setAuthError('Koneksi internet bermasalah. Periksa jaringan Anda lalu coba lagi.');
        } else {
          const msg = 'Gagal masuk dengan Google. Pastikan pop-up browser diizinkan atau gunakan tombol pengalihan langsung.';
          setAuthError(msg);
          notify('error', msg);
        }
        setSigningIn(false);
      }
    },
    [signingIn, notify]
  );

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const value = useMemo<FinanceContextValue>(
    () => ({
      user,
      authLoading,
      signingIn,
      authError,
      profile,
      profileLoaded,
      household,
      members,
      currentMember,
      accounts,
      transactions,
      budgets,
      savings,
      debts,
      customCategories,
      dataLoading,
      isOnline,
      offlineQueue,
      isSyncingOffline,
      toasts,
      signInWithGoogle,
      clearAuthError,
      logout,
      notify,
      dismissToast,
      queueOfflineTx,
      syncOfflineQueueNow,
    }),
    [
      user,
      authLoading,
      signingIn,
      authError,
      profile,
      profileLoaded,
      household,
      members,
      currentMember,
      accounts,
      transactions,
      budgets,
      savings,
      debts,
      customCategories,
      dataLoading,
      isOnline,
      offlineQueue,
      isSyncingOffline,
      toasts,
      signInWithGoogle,
      clearAuthError,
      logout,
      notify,
      dismissToast,
      queueOfflineTx,
      syncOfflineQueueNow,
    ]
  );

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
};

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
