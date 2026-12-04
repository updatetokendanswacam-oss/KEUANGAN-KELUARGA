import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Clock,
  FileImage,
  Plus,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinance } from '../context/FinanceContext';
import { CHART_COLORS } from '../constants/categories';
import {
  currentMonthISO,
  daysUntil,
  formatDateID,
  formatMonthID,
  formatRupiah,
  formatRupiahCompact,
  getPeriodRange,
  todayISO,
} from '../lib/format';
import type { AppRoute, PeriodPreset, Transaction } from '../types/finance';

interface DashboardPageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenNewTx: (type: 'income' | 'expense' | 'transfer') => void;
  onSelectTx: (tx: Transaction) => void;
}

const PERIOD_OPTIONS: { id: PeriodPreset; label: string }[] = [
  { id: 'today', label: 'Hari ini' },
  { id: 'this_week', label: 'Minggu ini' },
  { id: 'this_month', label: 'Bulan ini' },
  { id: 'last_month', label: 'Bulan lalu' },
  { id: 'this_year', label: 'Tahun ini' },
  { id: 'custom', label: 'Pilih tanggal' },
];

export const DashboardPage: React.FC<DashboardPageProps> = ({
  onNavigate,
  onOpenNewTx,
  onSelectTx,
}) => {
  const { accounts, transactions, budgets, savings, debts } = useFinance();
  const [period, setPeriod] = useState<PeriodPreset>('this_month');
  const [customStart, setCustomStart] = useState<string>(`${currentMonthISO()}-01`);
  const [customEnd, setCustomEnd] = useState<string>(todayISO());

  const range = useMemo(
    () => getPeriodRange(period, customStart, customEnd),
    [period, customStart, customEnd]
  );

  // Filter non-transfer transactions within selected period
  const periodTx = useMemo(
    () =>
      transactions.filter(
        (t) => t.date >= range.start && t.date <= range.end && t.type !== 'transfer'
      ),
    [transactions, range]
  );

  const totalBalance = useMemo(
    () => accounts.reduce((sum, a) => sum + a.currentBalance, 0),
    [accounts]
  );

  const totalIncome = useMemo(
    () => periodTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0),
    [periodTx]
  );

  const totalExpense = useMemo(
    () => periodTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0),
    [periodTx]
  );

  const netCashflow = totalIncome - totalExpense;

  const totalSavings = useMemo(
    () => savings.reduce((s, g) => s + g.currentAmount, 0),
    [savings]
  );

  const totalDebts = useMemo(
    () =>
      debts
        .filter((d) => d.type === 'debt' && d.status === 'unpaid')
        .reduce((s, d) => s + d.remainingAmount, 0),
    [debts]
  );

  const totalReceivables = useMemo(
    () =>
      debts
        .filter((d) => d.type === 'receivable' && d.status === 'unpaid')
        .reduce((s, d) => s + d.remainingAmount, 0),
    [debts]
  );

  // Monthly budget summary for active month (derived from range.end)
  const activeBudgetMonth = range.end.slice(0, 7);
  const monthBudgets = useMemo(
    () => budgets.filter((b) => b.month === activeBudgetMonth),
    [budgets, activeBudgetMonth]
  );

  const totalMonthlyBudget = useMemo(
    () => monthBudgets.reduce((s, b) => s + b.limitAmount, 0),
    [monthBudgets]
  );

  const monthExpensesByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type === 'expense' && tx.date.slice(0, 7) === activeBudgetMonth) {
        map.set(tx.category, (map.get(tx.category) || 0) + tx.amount);
      }
    }
    return map;
  }, [transactions, activeBudgetMonth]);

  const budgetUsedInMonth = useMemo(() => {
    if (monthBudgets.length === 0) return 0;
    return monthBudgets.reduce(
      (sum, b) => sum + (monthExpensesByCategory.get(b.category) || 0),
      0
    );
  }, [monthBudgets, monthExpensesByCategory]);

  const remainingBudget = totalMonthlyBudget - budgetUsedInMonth;
  const budgetPct =
    totalMonthlyBudget > 0 ? Math.round((budgetUsedInMonth / totalMonthlyBudget) * 100) : 0;

  // Alerts: Budgets >= 80% & unpaid debts due within 7 days or overdue
  const budgetAlerts = useMemo(() => {
    return monthBudgets
      .map((b) => {
        const used = monthExpensesByCategory.get(b.category) || 0;
        const pct = b.limitAmount > 0 ? Math.round((used / b.limitAmount) * 100) : 0;
        return { category: b.category, used, limit: b.limitAmount, pct };
      })
      .filter((item) => item.pct >= 80)
      .sort((a, b) => b.pct - a.pct);
  }, [monthBudgets, monthExpensesByCategory]);

  const dueAlerts = useMemo(() => {
    return debts
      .filter((d) => d.status === 'unpaid' && daysUntil(d.dueDate) <= 7)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [debts]);

  // Chart 1: Income vs Expense trend
  const trendData = useMemo(() => {
    const isYearly = period === 'this_year' || range.start.slice(0, 7) !== range.end.slice(0, 7);
    const map = new Map<string, { label: string; pemasukan: number; pengeluaran: number }>();

    for (const tx of periodTx) {
      const key = isYearly ? tx.date.slice(0, 7) : tx.date;
      const label = isYearly
        ? formatMonthID(key).slice(0, 3) + ' ' + key.slice(2, 4)
        : tx.date.slice(8, 10) + '/' + tx.date.slice(5, 7);
      const curr = map.get(key) || { label, pemasukan: 0, pengeluaran: 0 };
      if (tx.type === 'income') curr.pemasukan += tx.amount;
      if (tx.type === 'expense') curr.pengeluaran += tx.amount;
      map.set(key, curr);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, val]) => val);
  }, [periodTx, period, range]);

  // Chart 2: Expense by category
  const categoryChartData = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of periodTx) {
      if (tx.type === 'expense') {
        map.set(tx.category, (map.get(tx.category) || 0) + tx.amount);
      }
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({
        name,
        value,
        pct: totalExpense > 0 ? Math.round((value / totalExpense) * 100) : 0,
      }))
      .sort((a, b) => b.value - a.value);
  }, [periodTx, totalExpense]);

  // Financial condition summary for active period
  const condition = useMemo(() => {
    if (totalIncome === 0 && totalExpense === 0) {
      return {
        title: 'Belum ada transaksi pada periode ini',
        detail: 'Mulai catat pemasukan atau pengeluaran untuk memantau kondisi arus kas keluarga.',
        tone: 'text-slate-700',
      };
    }
    const savingRatio = totalIncome > 0 ? Math.round((netCashflow / totalIncome) * 100) : 0;
    if (netCashflow > 0 && savingRatio >= 20) {
      return {
        title: 'Arus kas sehat (Surplus)',
        detail: `Sisa dana ${formatRupiah(netCashflow)} (${savingRatio}% dari pemasukan). Anda dapat mengalokasikan sebagian ke tabungan atau dana darurat.`,
        tone: 'text-emerald-800',
      };
    }
    if (netCashflow >= 0) {
      return {
        title: 'Arus kas seimbang',
        detail: `Sisa dana ${formatRupiah(netCashflow)} (${savingRatio}% dari pemasukan). Pantau kategori pengeluaran terbesar agar tetap terkendali.`,
        tone: 'text-teal-800',
      };
    }
    return {
      title: 'Pengeluaran melebihi pemasukan (Defisit)',
      detail: `Selisih defisit sebesar ${formatRupiah(Math.abs(netCashflow))}. Evaluasi pos pengeluaran dan batas anggaran bulanan keluarga.`,
      tone: 'text-rose-800',
    };
  }, [totalIncome, totalExpense, netCashflow]);

  const recentTransactions = useMemo(() => transactions.slice(0, 8), [transactions]);

  return (
    <div className="space-y-6">
      {/* Period Selector Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 w-fit">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPeriod(opt.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                period === opt.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {period === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Calendar className="h-4 w-4 text-slate-400" />
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-800"
            />
            <span className="text-slate-400">s/d</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-800"
            />
          </div>
        )}
      </div>

      {/* Empty Accounts Prompt */}
      {accounts.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-teal-200 bg-teal-50/70 p-5">
          <div>
            <h2 className="text-sm font-semibold text-teal-950">
              Tambahkan Rekening atau Dompet Pertama Anda
            </h2>
            <p className="mt-0.5 text-xs text-teal-900/80">
              Sebelum mencatat pemasukan atau pengeluaran, buat minimal satu rekening bank, e-wallet, atau dompet tunai.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('rekening')}
            className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
          >
            Kelola Rekening
          </button>
        </div>
      )}

      {/* Primary KPI Strip (4 Columns) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Saldo Seluruh Rekening</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 num-tabular">
            {formatRupiah(totalBalance)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {accounts.length} rekening aktif ·{' '}
            <button
              type="button"
              onClick={() => onNavigate('rekening')}
              className="font-medium text-teal-700 hover:underline"
            >
              Rincian saldo
            </button>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Pemasukan · {range.label}</p>
            <ArrowDownLeft className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700 num-tabular">
            + {formatRupiah(totalIncome)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {periodTx.filter((t) => t.type === 'income').length} transaksi tercatat
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Pengeluaran · {range.label}</p>
            <ArrowUpRight className="h-4 w-4 text-rose-700" />
          </div>
          <p className="mt-2 text-2xl font-bold text-rose-700 num-tabular">
            - {formatRupiah(totalExpense)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {periodTx.filter((t) => t.type === 'expense').length} transaksi tercatat
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Sisa Arus Kas · {range.label}</p>
          <p
            className={`mt-2 text-2xl font-bold num-tabular ${
              netCashflow >= 0 ? 'text-slate-900' : 'text-rose-700'
            }`}
          >
            {netCashflow > 0 ? '+ ' : netCashflow < 0 ? '- ' : ''}
            {formatRupiah(Math.abs(netCashflow))}
          </p>
          <p className={`mt-2 text-xs font-medium ${condition.tone}`}>{condition.title}</p>
        </div>
      </div>

      {/* Secondary KPI Strip: Savings, Debts, Receivables, Monthly Budget */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('tabungan')}
          className="text-left rounded-2xl border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
        >
          <p className="text-xs text-slate-500">Total Tabungan</p>
          <p className="mt-1 text-lg font-bold text-slate-900 num-tabular">
            {formatRupiah(totalSavings)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{savings.length} target tabungan</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('utang-piutang')}
          className="text-left rounded-2xl border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
        >
          <p className="text-xs text-slate-500">Total Utang Belum Lunas</p>
          <p className="mt-1 text-lg font-bold text-rose-700 num-tabular">
            {formatRupiah(totalDebts)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {debts.filter((d) => d.type === 'debt' && d.status === 'unpaid').length} catatan aktif
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('utang-piutang')}
          className="text-left rounded-2xl border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
        >
          <p className="text-xs text-slate-500">Total Piutang Belum Lunas</p>
          <p className="mt-1 text-lg font-bold text-teal-800 num-tabular">
            {formatRupiah(totalReceivables)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {debts.filter((d) => d.type === 'receivable' && d.status === 'unpaid').length} catatan aktif
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('anggaran')}
          className="text-left rounded-2xl border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-slate-500 truncate">
              Anggaran {formatMonthID(activeBudgetMonth)}
            </p>
            <span
              className={`text-xs font-semibold num-tabular ${
                budgetPct > 100
                  ? 'text-rose-700'
                  : budgetPct >= 80
                  ? 'text-amber-700'
                  : 'text-teal-700'
              }`}
            >
              {budgetPct}%
            </span>
          </div>
          <p className="mt-1 text-lg font-bold text-slate-900 num-tabular">
            {totalMonthlyBudget > 0 ? formatRupiah(remainingBudget) : 'Belum diatur'}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full ${
                budgetPct > 100
                  ? 'bg-rose-600'
                  : budgetPct >= 80
                  ? 'bg-amber-500'
                  : 'bg-teal-700'
              }`}
              style={{ width: `${Math.min(100, budgetPct)}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500 num-tabular">
            {totalMonthlyBudget > 0
              ? `Terpakai ${formatRupiah(budgetUsedInMonth)} / ${formatRupiah(totalMonthlyBudget)}`
              : 'Klik untuk atur batas anggaran bulanan'}
          </p>
        </button>
      </div>

      {/* Real Alerts (Budget Warnings & Due Date Reminders) */}
      {(budgetAlerts.length > 0 || dueAlerts.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {budgetAlerts.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  <span>Peringatan Anggaran Bulan Ini</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('anggaran')}
                  className="text-xs font-medium text-amber-900 hover:underline"
                >
                  Atur anggaran
                </button>
              </div>
              <ul className="mt-2.5 space-y-1.5 text-xs text-amber-950">
                {budgetAlerts.slice(0, 3).map((item) => (
                  <li key={item.category} className="flex items-center justify-between gap-2">
                    <span>
                      <strong>{item.category}</strong> ({item.pct >= 100 ? 'Melebihi batas' : 'Mendekati batas'})
                    </span>
                    <span className="num-tabular font-medium">
                      {formatRupiah(item.used)} / {formatRupiah(item.limit)} ({item.pct}%)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {dueAlerts.length > 0 && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-rose-950">
                  <Clock className="h-4 w-4 text-rose-700" />
                  <span>Pengingat Jatuh Tempo Utang / Piutang</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('utang-piutang')}
                  className="text-xs font-medium text-rose-900 hover:underline"
                >
                  Lihat daftar
                </button>
              </div>
              <ul className="mt-2.5 space-y-1.5 text-xs text-rose-950">
                {dueAlerts.slice(0, 3).map((d) => {
                  const diff = daysUntil(d.dueDate);
                  return (
                    <li key={d.id} className="flex items-center justify-between gap-2">
                      <span>
                        <strong>{d.personName}</strong> ({d.type === 'debt' ? 'Utang' : 'Piutang'}) ·{' '}
                        {diff < 0
                          ? `Terlambat ${Math.abs(diff)} hari`
                          : diff === 0
                          ? 'Jatuh tempo hari ini'
                          : `${diff} hari lagi`}
                      </span>
                      <span className="num-tabular font-medium">{formatRupiah(d.remainingAmount)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Financial Condition Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">Ringkasan Kondisi Keuangan · {range.label}</p>
          <p className={`mt-0.5 text-sm font-semibold ${condition.tone}`}>{condition.title}</p>
          <p className="mt-0.5 text-xs text-slate-600">{condition.detail}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenNewTx('income')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-50 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Pemasukan
          </button>
          <button
            type="button"
            onClick={() => onOpenNewTx('expense')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Pengeluaran
          </button>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Income vs Expense Chart */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Grafik Pemasukan & Pengeluaran</h2>
              <p className="text-xs text-slate-500">{range.label} (tidak termasuk transfer internal)</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-teal-700" />
                Pemasukan
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-600" />
                Pengeluaran
              </span>
            </div>
          </div>

          {trendData.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center text-center text-sm text-slate-500">
              <p>Belum ada data grafik untuk periode ini.</p>
              <button
                type="button"
                onClick={() => onOpenNewTx('expense')}
                className="mt-3 text-xs font-semibold text-teal-700 hover:underline"
              >
                Catat transaksi pertama
              </button>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tickFormatter={(v) => formatRupiahCompact(Number(v))}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={72}
                  />
                  <Tooltip
                    formatter={(value: unknown) => formatRupiah(Number(value))}
                    contentStyle={{
                      borderRadius: 12,
                      border: '1px solid #e2e8f0',
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="pemasukan" name="Pemasukan" fill="#0f766e" radius={[4, 4, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="pengeluaran" name="Pengeluaran" fill="#e11d48" radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Expense Breakdown by Category */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 flex flex-col">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Pengeluaran per Kategori</h2>
            <p className="text-xs text-slate-500">{range.label}</p>
          </div>

          {categoryChartData.length === 0 ? (
            <div className="flex flex-1 min-h-[240px] flex-col items-center justify-center text-center text-sm text-slate-500">
              <p>Belum ada pengeluaran pada periode ini.</p>
            </div>
          ) : (
            <div className="mt-4 flex-1 flex flex-col justify-between gap-4">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryChartData.slice(0, 8)}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={2}
                    >
                      {categoryChartData.slice(0, 8).map((entry, idx) => (
                        <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: unknown) => formatRupiah(Number(value))}
                      contentStyle={{
                        borderRadius: 12,
                        border: '1px solid #e2e8f0',
                        fontSize: 12,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <ul className="space-y-2 border-t border-slate-100 pt-3">
                {categoryChartData.slice(0, 5).map((item, idx) => (
                  <li key={item.name} className="flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      <span className="truncate text-slate-700 font-medium">{item.name}</span>
                    </div>
                    <div className="shrink-0 num-tabular text-slate-900">
                      {formatRupiah(item.value)}{' '}
                      <span className="text-slate-400">({item.pct}%)</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Recent Transactions List */}
      <div className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Ringkasan Transaksi Terbaru</h2>
            <p className="text-xs text-slate-500">Klik baris transaksi untuk melihat rincian & bukti struk</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('transaksi')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
          >
            Semua Transaksi
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">Belum ada transaksi keluarga tercatat.</p>
            <p className="mt-1 text-xs text-slate-500">
              Catat pemasukan atau pengeluaran pertama Anda — seluruh angka dashboard akan terhitung otomatis.
            </p>
            <button
              type="button"
              onClick={() => onOpenNewTx('expense')}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Plus className="h-4 w-4" />
              Catat Transaksi Pertama
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentTransactions.map((tx) => (
              <button
                key={tx.id}
                type="button"
                onClick={() => onSelectTx(tx)}
                className="w-full flex items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-slate-50/80 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900 truncate">{tx.title}</p>
                    {tx.receiptId && (
                      <FileImage className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-label="Ada bukti foto" />
                    )}
                    {tx._pendingSync && (
                      <span className="text-[11px] font-medium text-amber-700 whitespace-nowrap">
                        · Menunggu sinkronisasi
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 truncate">
                    {formatDateID(tx.date)} · {tx.category} ·{' '}
                    {tx.type === 'transfer'
                      ? `${tx.accountName} → ${tx.toAccountName}`
                      : tx.accountName}{' '}
                    · {tx.createdByName}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p
                    className={`text-sm font-semibold num-tabular ${
                      tx.type === 'income'
                        ? 'text-emerald-700'
                        : tx.type === 'expense'
                        ? 'text-rose-700'
                        : 'text-slate-700'
                    }`}
                  >
                    {tx.type === 'income' ? '+ ' : tx.type === 'expense' ? '- ' : '↔ '}
                    {formatRupiah(tx.amount)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
