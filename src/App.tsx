import React, { lazy, Suspense, useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  HandCoins,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  PiggyBank,
  Plus,
  Target,
  Users,
  Wallet,
  X,
  AlertCircle,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import { AuthOnboarding } from './components/AuthOnboarding';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PWABanners } from './components/PWABanners';
import { TransactionFormModal } from './components/TransactionFormModal';
import { TransactionDetailModal } from './components/TransactionDetailModal';
import { DashboardPage } from './pages/DashboardPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { RELATION_LABELS } from './constants/categories';
import type { AppRoute, Transaction, TransactionType } from './types/finance';

const AccountsPage = lazy(() =>
  import('./pages/AccountsPage').then((m) => ({ default: m.AccountsPage }))
);
const BudgetsPage = lazy(() =>
  import('./pages/BudgetsPage').then((m) => ({ default: m.BudgetsPage }))
);
const SavingsPage = lazy(() =>
  import('./pages/SavingsPage').then((m) => ({ default: m.SavingsPage }))
);
const DebtsPage = lazy(() =>
  import('./pages/DebtsPage').then((m) => ({ default: m.DebtsPage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const FamilyPage = lazy(() =>
  import('./pages/FamilyPage').then((m) => ({ default: m.FamilyPage }))
);

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'pemasukan', label: 'Pemasukan', icon: ArrowDownLeft },
  { id: 'pengeluaran', label: 'Pengeluaran', icon: ArrowUpRight },
  { id: 'transaksi', label: 'Rincian Transaksi', icon: ListOrdered },
  { id: 'anggaran', label: 'Anggaran Bulanan', icon: Target },
  { id: 'tabungan', label: 'Tabungan', icon: PiggyBank },
  { id: 'utang-piutang', label: 'Utang & Piutang', icon: HandCoins },
  { id: 'rekening', label: 'Rekening & Dompet', icon: Wallet },
  { id: 'laporan', label: 'Laporan Keuangan', icon: BarChart3 },
  { id: 'keluarga', label: 'Anggota Keluarga', icon: Users },
];

const VALID_ROUTES = new Set<AppRoute>(NAV_ITEMS.map((n) => n.id));

function parseRouteFromPath(pathname: string): AppRoute {
  const clean = pathname.replace(/^\/+|\/+$/g, '') as AppRoute;
  if (!clean) return 'dashboard';
  return VALID_ROUTES.has(clean) ? clean : 'dashboard';
}

const PageSkeleton: React.FC = () => (
  <div className="space-y-4">
    <div className="h-8 w-52 rounded-lg bg-slate-200/70 animate-pulse" />
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      <div className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      <div className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
    </div>
    <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
  </div>
);

const AppWorkspace: React.FC = () => {
  const {
    user,
    authLoading,
    profile,
    profileLoaded,
    household,
    householdResolved,
    currentMember,
    dataLoading,
    offlineQueue,
    isSyncingOffline,
    toasts,
    logout,
    dismissToast,
    syncOfflineQueueNow,
  } = useFinance();

  const [route, setRoute] = useState<AppRoute>(() =>
    parseRouteFromPath(typeof window !== 'undefined' ? window.location.pathname : '/')
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txDefaultType, setTxDefaultType] = useState<TransactionType>('expense');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);

  useEffect(() => {
    const onPop = () => setRoute(parseRouteFromPath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (next: AppRoute) => {
    setRoute(next);
    setMobileMenuOpen(false);
    const targetPath = next === 'dashboard' ? '/' : `/${next}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openNewTx = (type: TransactionType = 'expense') => {
    setEditingTx(null);
    setTxDefaultType(type);
    setTxModalOpen(true);
  };

  const openEditTx = (tx: Transaction) => {
    setEditingTx(tx);
    setTxDefaultType(tx.type);
    setTxModalOpen(true);
  };

  const resolvingExistingHousehold = Boolean(
    user && (!profileLoaded || (profile?.householdId && !household && !householdResolved))
  );

  if (authLoading || resolvingExistingHousehold) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center space-y-3">
          <img
            src="/assets/aistudio/Keuangan_Rumah_Tangga_App_Icon_af97f48a.png"
            alt="Logo Keuangan Rumah Tangga"
            referrerPolicy="no-referrer"
            className="mx-auto h-16 w-16 rounded-2xl object-contain shadow-xs"
          />
          <p className="text-sm font-medium text-slate-600">Memuat Keuangan Rumah Tangga...</p>
        </div>
      </div>
    );
  }

  if (!user || !household) {
    return <AuthOnboarding />;
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === route) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Left Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 bg-white">
        <div className="flex h-16 items-center gap-3 border-b border-slate-100 px-5">
          <img
            src="/assets/aistudio/Keuangan_Rumah_Tangga_App_Icon_af97f48a.png"
            alt="Logo Keuangan Rumah Tangga"
            referrerPolicy="no-referrer"
            className="h-10 w-10 shrink-0 rounded-xl object-contain"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate leading-tight">
              Keuangan Keluarga
            </p>
            <p className="text-xs text-slate-500 truncate">{household.name}</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-teal-700' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4 space-y-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {currentMember?.displayName || user.displayName}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {currentMember ? RELATION_LABELS[currentMember.relation] : 'Anggota'} · {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar Akun
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 h-14 lg:h-16 border-b border-slate-200 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex h-full max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/assets/aistudio/Keuangan_Rumah_Tangga_App_Icon_af97f48a.png"
                alt="Logo Keuangan Rumah Tangga"
                referrerPolicy="no-referrer"
                className="lg:hidden h-9 w-9 shrink-0 rounded-lg object-contain"
              />
              <div className="min-w-0">
                <p className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  {activeNav.label}
                </p>
                <p className="lg:hidden text-[11px] text-slate-500 truncate">{household.name}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={() => openNewTx('expense')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Catat Transaksi</span>
                <span className="sm:hidden">Catat</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 mx-auto w-full max-w-[1400px] px-4 sm:px-6 py-5 pb-24 lg:pb-10">
          <PWABanners
            pendingOfflineCount={offlineQueue.length}
            isSyncingOffline={isSyncingOffline}
            onRetrySync={syncOfflineQueueNow}
          />

          {dataLoading ? (
            <PageSkeleton />
          ) : (
            <Suspense fallback={<PageSkeleton />}>
              {route === 'dashboard' && (
                <DashboardPage
                  onNavigate={navigate}
                  onOpenNewTx={openNewTx}
                  onSelectTx={setSelectedTx}
                />
              )}
              {route === 'pemasukan' && (
                <TransactionsPage
                  mode="income"
                  onOpenNewTx={openNewTx}
                  onSelectTx={setSelectedTx}
                />
              )}
              {route === 'pengeluaran' && (
                <TransactionsPage
                  mode="expense"
                  onOpenNewTx={openNewTx}
                  onSelectTx={setSelectedTx}
                />
              )}
              {route === 'transaksi' && (
                <TransactionsPage
                  mode="all"
                  onOpenNewTx={openNewTx}
                  onSelectTx={setSelectedTx}
                />
              )}
              {route === 'anggaran' && <BudgetsPage />}
              {route === 'tabungan' && <SavingsPage />}
              {route === 'utang-piutang' && <DebtsPage />}
              {route === 'rekening' && (
                <AccountsPage
                  onOpenTransfer={() => openNewTx('transfer')}
                  onSelectTx={setSelectedTx}
                />
              )}
              {route === 'laporan' && <ReportsPage />}
              {route === 'keluarga' && <FamilyPage />}
            </Suspense>
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (Thumb-Reachable, Compact <= 56px) */}
      <nav
        aria-label="Navigasi Utama Mobile"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-14 items-center">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className={`flex flex-col items-center justify-center min-h-[44px] ${
              route === 'dashboard' ? 'text-teal-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <LayoutDashboard className="h-5 w-5" />
            <span className="text-[10px] mt-0.5">Dashboard</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('transaksi')}
            className={`flex flex-col items-center justify-center min-h-[44px] ${
              route === 'transaksi' || route === 'pemasukan' || route === 'pengeluaran'
                ? 'text-teal-700 font-semibold'
                : 'text-slate-500'
            }`}
          >
            <ListOrdered className="h-5 w-5" />
            <span className="text-[10px] mt-0.5">Transaksi</span>
          </button>

          <button
            type="button"
            onClick={() => openNewTx('expense')}
            aria-label="Catat Transaksi Baru"
            className="flex flex-col items-center justify-center min-h-[44px]"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm">
              <Plus className="h-5 w-5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('anggaran')}
            className={`flex flex-col items-center justify-center min-h-[44px] ${
              route === 'anggaran' ? 'text-teal-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <Target className="h-5 w-5" />
            <span className="text-[10px] mt-0.5">Anggaran</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`flex flex-col items-center justify-center min-h-[44px] ${
              mobileMenuOpen ? 'text-teal-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <Menu className="h-5 w-5" />
            <span className="text-[10px] mt-0.5">Menu</span>
          </button>
        </div>
      </nav>

      {/* Mobile Full Menu Bottom Sheet */}
      {mobileMenuOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 flex items-end bg-slate-900/50 backdrop-blur-xs"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full max-h-[82vh] overflow-y-auto rounded-t-3xl bg-white p-5 pb-safe shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300" />
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <p className="text-sm font-bold text-slate-900">{household.name}</p>
                <p className="text-xs text-slate-500">
                  {currentMember?.displayName} · {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left text-xs font-medium min-h-[48px] ${
                      active
                        ? 'border-teal-700 bg-teal-50 text-teal-900 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-teal-700' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 min-h-[40px]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar Akun
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Modals */}
      <TransactionFormModal
        open={txModalOpen}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
        }}
        defaultType={txDefaultType}
        editingTx={editingTx}
      />

      <TransactionDetailModal
        transaction={selectedTx}
        onClose={() => setSelectedTx(null)}
        onEdit={openEditTx}
      />

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="no-print fixed bottom-20 lg:bottom-6 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)]">
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium shadow-lg ${
                t.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : t.type === 'warning'
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-rose-200 bg-rose-50 text-rose-950'
              }`}
            >
              <div className="flex items-start gap-2">
                {t.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
                ) : (
                  <AlertCircle
                    className={`h-4 w-4 shrink-0 mt-0.5 ${
                      t.type === 'warning' ? 'text-amber-700' : 'text-rose-700'
                    }`}
                  />
                )}
                <span>{t.text}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Tutup notifikasi"
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <FinanceProvider>
        <AppWorkspace />
      </FinanceProvider>
    </ErrorBoundary>
  );
}
