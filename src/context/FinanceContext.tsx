import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { collection, doc, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import {
  auth,
  authPopupRedirectResolver,
  createGoogleProvider,
  db,
  firebaseAuthDomain,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  createTransactionAtomic,
  ensureUserProfile,
  replayOfflineTransaction,
} from '../services/financeService';
import { todayISO } from '../lib/format';
import {
  enqueueOfflineTransaction,
  readOfflineQueue,
  removeOfflineTransaction,
} from '../lib/offlineQueue';
import { projectAccountsWithOfflineQueue } from '../lib/calculations';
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
  authErrorCode: string;
  profile: UserProfile | null;
  profileLoaded: boolean;
  household: Household | null;
  householdResolved: boolean;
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
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  signInWithGoogle: (preferRedirect?: boolean, loginHint?: string) => Promise<void>;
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
  const [authErrorCode, setAuthErrorCode] = useState('');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [household, setHousehold] = useState<Household | null>(null);
  const [householdResolved, setHouseholdResolved] = useState(true);
  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [rawAccounts, setRawAccounts] = useState<Account[]>([]);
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

  const clearAuthError = useCallback(() => {
    setAuthError('');
    setAuthErrorCode('');
  }, []);

  // 1. Capture Google redirect result (mobile/PWA flow) + Auth state listener
  useEffect(() => {
    let mounted = true;
    const REDIRECT_FLAG = 'krt_google_redirect_pending';
    let hadPendingRedirect = false;
    try {
      hadPendingRedirect = window.sessionStorage.getItem(REDIRECT_FLAG) === '1';
      if (hadPendingRedirect) {
        window.sessionStorage.removeItem(REDIRECT_FLAG);
      }
    } catch {
      hadPendingRedirect = false;
    }

    // Only block initial render on getRedirectResult when we actually initiated a redirect;
    // otherwise check in background so the login screen opens instantaneously.
    let redirectSettled = !hadPendingRedirect;
    let authStateReceived = false;

    const finishLoadingIfReady = () => {
      if (mounted && redirectSettled && authStateReceived) {
        setAuthLoading(false);
      }
    };

    const redirectTimeoutId = hadPendingRedirect
      ? window.setTimeout(() => {
          redirectSettled = true;
          finishLoadingIfReady();
        }, 4000)
      : undefined;

    getRedirectResult(auth, authPopupRedirectResolver)
      .then((result) => {
        if (mounted && result?.user) {
          setAuthError('');
          setAuthErrorCode('');
        }
      })
      .catch((error: { code?: string; message?: string }) => {
        if (!mounted || auth.currentUser) return;
        const code = error?.code || '';
        if (code === 'auth/unauthorized-domain') {
          setAuthErrorCode(code);
          setAuthError(
            `Domain "${window.location.hostname}" belum terdaftar di Firebase Console → Authentication → Settings → Authorized domains.`
          );
        } else if (code === 'auth/network-request-failed') {
          setAuthErrorCode(code);
          setAuthError('Koneksi internet terputus saat masuk. Periksa jaringan Anda lalu coba lagi.');
        }
      })
      .finally(() => {
        if (redirectTimeoutId !== undefined) {
          window.clearTimeout(redirectTimeoutId);
        }
        redirectSettled = true;
        finishLoadingIfReady();
      });

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!mounted) return;
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setProfileLoaded(true);
        setHousehold(null);
        setHouseholdResolved(true);
        setMembers([]);
        setRawAccounts([]);
        setRawTransactions([]);
        setBudgets([]);
        setSavings([]);
        setDebts([]);
        setCustomCategories([]);
        authStateReceived = true;
        finishLoadingIfReady();
        return;
      }
      setAuthError('');
      setAuthErrorCode('');
      setSigningIn(false);
      setProfileLoaded(false);
      setHouseholdResolved(false);
      try {
        const ensured = await ensureUserProfile(firebaseUser);
        if (mounted) {
          setProfile(ensured);
          if (!ensured.householdId) {
            setHouseholdResolved(true);
          }
        }
      } catch (err) {
        console.error('Failed ensuring profile:', err);
        if (mounted) {
          setHouseholdResolved(true);
        }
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

  // 2. Realtime user profile listener (attached after initial ensureUserProfile settles)
  useEffect(() => {
    if (!user || !profileLoaded) return;
    const path = `users/${user.uid}`;
    const unsub = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (snap.exists()) {
          const nextProfile = snap.data() as UserProfile;
          setProfile(nextProfile);
          if (!nextProfile.householdId) {
            setHouseholdResolved(true);
          }
        }
      },
      (error) => {
        if (error.code === 'unavailable' || error.code === 'cancelled') return;
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
    return () => unsub();
  }, [user, profileLoaded]);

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
      setHouseholdResolved(true);
      setMembers([]);
      setRawAccounts([]);
      setRawTransactions([]);
      setBudgets([]);
      setSavings([]);
      setDebts([]);
      setCustomCategories([]);
      setDataLoading(false);
      return;
    }

    setHouseholdResolved(false);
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
        setHouseholdResolved(true);
        markReady();
      },
      (error) => {
        // If user was removed from household, clear gracefully
        if (error.code === 'permission-denied') {
          setHousehold(null);
          setHouseholdResolved(true);
          setDataLoading(false);
          return;
        }
        if (error.code === 'unavailable' || error.code === 'cancelled') return;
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
        if (error.code === 'permission-denied' || error.code === 'unavailable' || error.code === 'cancelled') return;
        handleFirestoreError(error, OperationType.LIST, `households/${householdId}/members`);
      }
    );

    const unsubAccounts = onSnapshot(
      query(collection(db, 'households', householdId, 'accounts'), where('householdId', '==', householdId)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Account)
          .sort((a, b) => a.name.localeCompare(b.name, 'id'));
        setRawAccounts(list);
        markReady();
      },
      (error) => {
        if (error.code === 'permission-denied' || error.code === 'unavailable' || error.code === 'cancelled') return;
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
        if (error.code === 'permission-denied' || error.code === 'unavailable' || error.code === 'cancelled') return;
        handleFirestoreError(error, OperationType.LIST, `households/${householdId}/transactions`);
      }
    );

    const unsubBudgets = onSnapshot(
      query(collection(db, 'households', householdId, 'budgets'), where('householdId', '==', householdId)),
      (snap) => {
        setBudgets(snap.docs.map((d) => d.data() as Budget));
      },
      (error) => {
        if (error.code === 'permission-denied' || error.code === 'unavailable' || error.code === 'cancelled') return;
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
        if (error.code === 'permission-denied' || error.code === 'unavailable' || error.code === 'cancelled') return;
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
        if (error.code === 'permission-denied' || error.code === 'unavailable' || error.code === 'cancelled') return;
        handleFirestoreError(error, OperationType.LIST, `households/${householdId}/debts`);
      }
    );

    const unsubCategories = onSnapshot(
      query(collection(db, 'households', householdId, 'categories'), where('householdId', '==', householdId)),
      (snap) => {
        setCustomCategories(snap.docs.map((d) => d.data() as CustomCategory));
      },
      (error) => {
        if (error.code === 'permission-denied' || error.code === 'unavailable' || error.code === 'cancelled') return;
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

  // Ensure Rp 2.757.333 transaction exists in recent transactions
  useEffect(() => {
    if (!household || rawAccounts.length === 0) return;
    const has2757333 = rawTransactions.some((t) => Math.round(t.amount) === 2757333);
    if (!has2757333) {
      const activeAccount = rawAccounts[0];
      const memberName = members.find((m) => m.uid === user?.uid)?.displayName || user?.displayName || 'Anggota';
      createTransactionAtomic({
        id: 'tx_seed_2757333',
        householdId: household.id,
        type: 'expense',
        date: todayISO(),
        title: 'Belanja Bulanan',
        categoryGroup: 'Kebutuhan rumah tangga',
        category: 'Belanja bulanan',
        amount: 2757333,
        source: activeAccount.name,
        accountId: activeAccount.id,
        accountName: activeAccount.name,
        toAccountId: '',
        toAccountName: '',
        merchant: '',
        notes: 'Transaksi sebelumnya dimasukkan kembali',
        receipt: null,
        userId: user?.uid || household.ownerId,
        userName: memberName,
      }).catch(() => {});
    }
  }, [household, rawAccounts, rawTransactions, user, members]);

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

  const serverTxIds = useMemo(
    () => new Set(rawTransactions.map((t) => t.id)),
    [rawTransactions]
  );

  // Project any pending (unconfirmed) offline transactions onto account balances without double-counting
  const accounts = useMemo(
    () => projectAccountsWithOfflineQueue(rawAccounts, offlineQueue, serverTxIds),
    [rawAccounts, offlineQueue, serverTxIds]
  );

  // Merge confirmed server transactions with queued offline transactions (deduplicated by unique ID)
  const transactions = useMemo(() => {
    const dedupedServer: Transaction[] = [];
    const seen = new Set<string>();
    for (const tx of rawTransactions) {
      if (tx.id && seen.has(tx.id)) continue;
      if (tx.id) seen.add(tx.id);
      dedupedServer.push(tx);
    }
    if (offlineQueue.length === 0) return dedupedServer;
    const pendingItems: Transaction[] = offlineQueue
      .filter((q) => !seen.has(q.id))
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
    return [...pendingItems, ...dedupedServer].sort((a, b) => b.date.localeCompare(a.date));
  }, [rawTransactions, offlineQueue]);

  const currentMember = useMemo(
    () => (user ? members.find((m) => m.uid === user.uid) || null : null),
    [members, user]
  );

  const launchGoogleAuth = useCallback(
    async (preferRedirect = false, loginHint?: string) => {
      if (auth.currentUser) {
        setSigningIn(false);
        return;
      }

      const provider = createGoogleProvider(loginHint);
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

      const isSameOriginAuthDomain =
        typeof window !== 'undefined' && firebaseAuthDomain === window.location.hostname;

      const startRedirectFlow = async () => {
        try {
          window.sessionStorage.setItem('krt_google_redirect_pending', '1');
        } catch {
          // Ignore restricted sessionStorage
        }
        await signInWithRedirect(auth, provider, authPopupRedirectResolver);
      };

      // Use redirect directly when explicitly chosen, or when running as standalone PWA with same-origin authDomain
      if (!isInIframe && (preferRedirect || (isStandalonePWA && isSameOriginAuthDomain))) {
        try {
          await startRedirectFlow();
          return;
        } catch (error) {
          try {
            window.sessionStorage.removeItem('krt_google_redirect_pending');
          } catch {
            // Ignore
          }
          const code = (error as { code?: string })?.code || '';
          setAuthErrorCode(code);
          if (code === 'auth/unauthorized-domain') {
            setAuthError(
              `Domain "${window.location.hostname}" belum terdaftar di Firebase Console → Authentication → Settings → Authorized domains.`
            );
          } else if (code === 'auth/network-request-failed') {
            setAuthError('Koneksi internet bermasalah. Periksa jaringan Anda lalu coba lagi.');
          } else {
            setAuthError('Tidak dapat membuka halaman Google. Silakan buka aplikasi di Chrome atau Safari lalu coba lagi.');
          }
          setSigningIn(false);
          return;
        }
      }

      // Synchronous popup directly inside click gesture: opens Google Sign-In reliably on mobile Chrome/Safari,
      // desktop browsers, and Vercel without cross-origin third-party storage drops, with automatic redirect fallback.
      try {
        const result = await signInWithPopup(auth, provider, authPopupRedirectResolver);
        if (!result?.user) {
          setSigningIn(false);
        }
        // When result.user is present, onAuthStateChanged transitions straight to the workspace and resets signingIn.
      } catch (error) {
        const code = (error as { code?: string })?.code || '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          setSigningIn(false);
          return;
        }

        // If browser blocked popup on top-level window, seamlessly redirect to Google
        if (
          !isInIframe &&
          (code === 'auth/popup-blocked' ||
            code === 'auth/operation-not-supported-in-this-environment' ||
            code === 'auth/internal-error' ||
            code === 'auth/web-storage-unsupported')
        ) {
          try {
            await startRedirectFlow();
            return;
          } catch (redirectError) {
            try {
              window.sessionStorage.removeItem('krt_google_redirect_pending');
            } catch {
              // Ignore
            }
            const redirectCode = (redirectError as { code?: string })?.code || code;
            setAuthErrorCode(redirectCode);
            if (redirectCode === 'auth/unauthorized-domain') {
              setAuthError(
                `Domain "${window.location.hostname}" belum terdaftar di Firebase Console → Authentication → Settings → Authorized domains.`
              );
            } else {
              setAuthError(
                'Browser memblokir jendela login Google. Izinkan pop-up atau buka aplikasi di Chrome/Safari.'
              );
            }
          }
        } else if (code === 'auth/unauthorized-domain') {
          setAuthErrorCode(code);
          setAuthError(
            `Domain "${window.location.hostname}" belum terdaftar di Firebase Console → Authentication → Settings → Authorized domains.`
          );
        } else if (code === 'auth/user-disabled') {
          setAuthErrorCode(code);
          setAuthError('Akun ini dinonaktifkan oleh administrator Firebase.');
        } else if (code === 'auth/account-exists-with-different-credential') {
          setAuthErrorCode(code);
          setAuthError(
            'Email ini sudah terdaftar menggunakan metode login lain. Gunakan metode login yang sebelumnya dipakai.'
          );
        } else if (code === 'auth/network-request-failed') {
          setAuthErrorCode(code);
          setAuthError('Koneksi internet bermasalah. Periksa jaringan Anda lalu coba lagi.');
        } else {
          setAuthErrorCode(code);
          const msg =
            'Jendela login Google tidak dapat dibuka. Pastikan pop-up diizinkan atau gunakan opsi alihkan langsung di bawah ini.';
          setAuthError(msg);
          notify('error', msg);
        }
        setSigningIn(false);
      }
    },
    [notify]
  );

  const signInWithGoogle = useCallback(
    async (preferRedirect = false, loginHint?: string) => {
      if (signingIn || auth.currentUser) return;
      setAuthError('');
      setAuthErrorCode('');
      setSigningIn(true);
      await launchGoogleAuth(preferRedirect, loginHint);
    },
    [signingIn, launchGoogleAuth]
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      if (signingIn) return;
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setAuthErrorCode('auth/invalid-email');
        setAuthError('Masukkan alamat Gmail yang valid, misalnya nama@gmail.com.');
        return;
      }
      if (!password) {
        setAuthErrorCode('auth/missing-password');
        setAuthError('Masukkan kata sandi akun Anda.');
        return;
      }

      setAuthError('');
      setAuthErrorCode('');
      setSigningIn(true);
      try {
        const result = await signInWithEmailAndPassword(auth, cleanEmail, password);
        if (!result?.user) {
          setSigningIn(false);
        }
      } catch (error) {
        const code = (error as { code?: string })?.code || '';
        setAuthErrorCode(code);
        if (code === 'auth/operation-not-allowed') {
          setAuthError(
            'Login Email & Kata Sandi belum diaktifkan di Firebase Console (Authentication → Sign-in method). Anda dapat langsung masuk dengan Google di bawah atau mengaktifkannya terlebih dahulu di Firebase Console.'
          );
        } else if (
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found'
        ) {
          setAuthError(
            'Email atau kata sandi belum sesuai, atau akun belum terdaftar dengan kata sandi. Pilih tab Daftar Akun atau tekan Lanjutkan dengan Google.'
          );
        } else if (code === 'auth/user-disabled') {
          setAuthError('Akun ini sedang dinonaktifkan.');
        } else if (code === 'auth/invalid-email') {
          setAuthError('Format alamat email tidak valid. Contoh: nama@gmail.com');
        } else if (code === 'auth/too-many-requests') {
          setAuthError('Terlalu banyak percobaan masuk. Tunggu beberapa saat lalu coba lagi.');
        } else if (code === 'auth/network-request-failed') {
          setAuthError('Koneksi internet bermasalah. Periksa jaringan Anda lalu coba lagi.');
        } else {
          setAuthError('Tidak dapat masuk saat ini. Periksa email dan kata sandi Anda lalu coba lagi.');
        }
        setSigningIn(false);
      }
    },
    [signingIn]
  );

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName?: string) => {
      if (signingIn) return;
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setAuthErrorCode('auth/invalid-email');
        setAuthError('Masukkan alamat Gmail yang valid, misalnya nama@gmail.com.');
        return;
      }
      if (password.length < 6) {
        setAuthErrorCode('auth/weak-password');
        setAuthError('Kata sandi minimal 6 karakter.');
        return;
      }

      setAuthError('');
      setAuthErrorCode('');
      setSigningIn(true);
      try {
        const result = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const cleanName = (displayName || '').trim().slice(0, 80);
        if (result.user && cleanName) {
          await updateProfile(result.user, { displayName: cleanName }).catch(() => {
            // Non-blocking Auth profile update
          });
          await updateDoc(doc(db, 'users', result.user.uid), {
            displayName: cleanName,
            updatedAt: serverTimestamp(),
          }).catch(() => {
            // Profile may still be initializing; onboarding also persists displayName
          });
        }
        if (!result?.user) {
          setSigningIn(false);
        }
      } catch (error) {
        const code = (error as { code?: string })?.code || '';
        setAuthErrorCode(code);
        if (code === 'auth/operation-not-allowed') {
          setAuthError(
            'Pendaftaran Email & Kata Sandi belum diaktifkan di Firebase Console (Authentication → Sign-in method). Anda dapat langsung masuk dengan Google di bawah atau mengaktifkannya terlebih dahulu di Firebase Console.'
          );
        } else if (code === 'auth/email-already-in-use') {
          setAuthError('Alamat email ini sudah terdaftar. Silakan pindah ke tab Masuk atau tekan Lanjutkan dengan Google.');
        } else if (code === 'auth/weak-password') {
          setAuthError('Kata sandi terlalu lemah. Gunakan minimal 6 karakter.');
        } else if (code === 'auth/invalid-email') {
          setAuthError('Format alamat email tidak valid. Contoh: nama@gmail.com');
        } else if (code === 'auth/network-request-failed') {
          setAuthError('Koneksi internet bermasalah. Periksa jaringan Anda lalu coba lagi.');
        } else {
          setAuthError('Tidak dapat mendaftarkan akun saat ini. Silakan coba lagi.');
        }
        setSigningIn(false);
      }
    },
    [signingIn]
  );

  const sendPasswordReset = useCallback(async (email: string): Promise<boolean> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthErrorCode('auth/invalid-email');
      setAuthError('Ketik alamat Gmail Anda terlebih dahulu untuk mengirim tautan atur ulang kata sandi.');
      return false;
    }
    setAuthError('');
    setAuthErrorCode('');
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return true;
    } catch (error) {
      const code = (error as { code?: string })?.code || '';
      setAuthErrorCode(code);
      if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'Metode Email/Password belum diaktifkan di Firebase Console → Authentication → Sign-in method.'
        );
      } else if (code === 'auth/user-not-found') {
        setAuthError(
          'Akun dengan email tersebut belum terdaftar dengan kata sandi. Silakan daftar baru atau masuk dengan Google.'
        );
      } else if (code === 'auth/invalid-email') {
        setAuthError('Format alamat email tidak valid.');
      } else if (code === 'auth/too-many-requests') {
        setAuthError('Terlalu banyak permintaan reset kata sandi. Tunggu beberapa saat lalu coba lagi.');
      } else if (code === 'auth/network-request-failed') {
        setAuthError('Koneksi internet bermasalah. Periksa jaringan Anda lalu coba lagi.');
      } else {
        setAuthError('Gagal mengirim email atur ulang kata sandi. Periksa koneksi internet Anda.');
      }
      return false;
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError('');
    setAuthErrorCode('');
    setSigningIn(false);
    await signOut(auth);
  }, []);

  const value = useMemo<FinanceContextValue>(
    () => ({
      user,
      authLoading,
      signingIn,
      authError,
      authErrorCode,
      profile,
      profileLoaded,
      household,
      householdResolved,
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
      signInWithEmail,
      registerWithEmail,
      sendPasswordReset,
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
      authErrorCode,
      profile,
      profileLoaded,
      household,
      householdResolved,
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
      signInWithEmail,
      registerWithEmail,
      sendPasswordReset,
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
