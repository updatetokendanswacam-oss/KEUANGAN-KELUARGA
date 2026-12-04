import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  FileImage,
  Plus,
  Search,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { formatDateID, formatRupiah } from '../lib/format';
import type { Transaction, TransactionType } from '../types/finance';

interface TransactionsPageProps {
  mode: 'income' | 'expense' | 'all';
  onOpenNewTx: (type: TransactionType) => void;
  onSelectTx: (tx: Transaction) => void;
}

const PAGE_SIZE = 20;

export const TransactionsPage: React.FC<TransactionsPageProps> = ({
  mode,
  onOpenNewTx,
  onSelectTx,
}) => {
  const { transactions, members } = useFinance();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [memberFilter, setMemberFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>(
    'date_desc'
  );
  const [page, setPage] = useState(1);

  React.useEffect(() => {
    setPage(1);
    setCategoryFilter('all');
    setTypeFilter('all');
  }, [mode]);

  const baseList = useMemo(() => {
    if (mode === 'income') return transactions.filter((t) => t.type === 'income');
    if (mode === 'expense') return transactions.filter((t) => t.type === 'expense');
    return transactions;
  }, [transactions, mode]);

  const availableCategories = useMemo(() => {
    const set = new Set(baseList.map((t) => t.category));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [baseList]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseList
      .filter((t) => {
        if (mode === 'all' && typeFilter !== 'all' && t.type !== typeFilter) return false;
        if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
        if (memberFilter !== 'all' && t.createdBy !== memberFilter) return false;
        if (dateFrom && t.date < dateFrom) return false;
        if (dateTo && t.date > dateTo) return false;
        if (q) {
          const hay = `${t.title} ${t.category} ${t.merchant} ${t.source} ${t.notes} ${t.accountName} ${t.createdByName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'date_asc':
            return a.date.localeCompare(b.date);
          case 'amount_desc':
            return b.amount - a.amount;
          case 'amount_asc':
            return a.amount - b.amount;
          case 'date_desc':
          default: {
            const cmp = b.date.localeCompare(a.date);
            if (cmp !== 0) return cmp;
            return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
          }
        }
      });
  }, [baseList, mode, typeFilter, categoryFilter, memberFilter, dateFrom, dateTo, search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    let transfer = 0;
    for (const t of filtered) {
      if (t.type === 'income') income += t.amount;
      else if (t.type === 'expense') expense += t.amount;
      else transfer += t.amount;
    }
    return { income, expense, transfer, net: income - expense };
  }, [filtered]);

  const pageTitle =
    mode === 'income'
      ? 'Pemasukan Rumah Tangga'
      : mode === 'expense'
      ? 'Pengeluaran Rumah Tangga'
      : 'Rincian Semua Transaksi';

  const ctaLabel =
    mode === 'income'
      ? 'Tambah Pemasukan'
      : mode === 'expense'
      ? 'Tambah Pengeluaran'
      : 'Catat Transaksi';

  const hasFilters =
    search !== '' ||
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    memberFilter !== 'all' ||
    dateFrom !== '' ||
    dateTo !== '';

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{pageTitle}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {filtered.length} transaksi ditampilkan · klik baris untuk detail, foto struk, edit, atau hapus
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenNewTx(mode === 'income' ? 'income' : 'expense')}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <Plus className="h-4 w-4" />
          {ctaLabel}
        </button>
      </div>

      {/* Automatic Totals Strip */}
      {mode === 'all' ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Total Pemasukan (Terfilter)</p>
            <p className="mt-1 text-lg font-bold text-emerald-700 num-tabular">
              + {formatRupiah(summary.income)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Total Pengeluaran (Terfilter)</p>
            <p className="mt-1 text-lg font-bold text-rose-700 num-tabular">
              - {formatRupiah(summary.expense)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Selisih Bersih</p>
            <p
              className={`mt-1 text-lg font-bold num-tabular ${
                summary.net >= 0 ? 'text-slate-900' : 'text-rose-700'
              }`}
            >
              {summary.net > 0 ? '+ ' : summary.net < 0 ? '- ' : ''}
              {formatRupiah(Math.abs(summary.net))}
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500">
              {mode === 'income' ? 'Total Pemasukan (Otomatis)' : 'Total Pengeluaran (Otomatis)'}
            </p>
            <p
              className={`mt-1 text-2xl font-bold num-tabular ${
                mode === 'income' ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {mode === 'income' ? '+ ' : '- '}
              {formatRupiah(mode === 'income' ? summary.income : summary.expense)}
            </p>
          </div>
          <p className="text-xs text-slate-500">
            Dari {filtered.length} transaksi {hasFilters ? '(hasil filter)' : '(seluruh riwayat)'}
          </p>
        </div>
      )}

      {/* Search & Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nama transaksi, toko, sumber, catatan, atau pencatat..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>

          {mode === 'all' && (
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 shrink-0">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'income', label: 'Pemasukan' },
                  { id: 'expense', label: 'Pengeluaran' },
                  { id: 'transfer', label: 'Transfer' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTypeFilter(t.id);
                    setPage(1);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    typeFilter === t.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <select
            aria-label="Filter kategori"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          >
            <option value="all">Semua Kategori</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter anggota keluarga"
            value={memberFilter}
            onChange={(e) => {
              setMemberFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          >
            <option value="all">Semua Anggota</option>
            {members.map((m) => (
              <option key={m.uid} value={m.uid}>
                {m.displayName}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Tanggal mulai"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          />

          <input
            type="date"
            aria-label="Tanggal akhir"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          />

          <select
            aria-label="Urutkan transaksi"
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc')
            }
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          >
            <option value="date_desc">Tanggal Terbaru</option>
            <option value="date_asc">Tanggal Terlama</option>
            <option value="amount_desc">Nominal Terbesar</option>
            <option value="amount_asc">Nominal Terkecil</option>
          </select>
        </div>

        {hasFilters && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setTypeFilter('all');
                setCategoryFilter('all');
                setMemberFilter('all');
                setDateFrom('');
                setDateTo('');
                setPage(1);
              }}
              className="text-xs font-medium text-teal-700 hover:underline"
            >
              Reset semua filter
            </button>
          </div>
        )}
      </div>

      {/* Transactions Table (Desktop) & Interactive Rows (Mobile) */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        {paginated.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              {hasFilters ? 'Tidak ada transaksi yang cocok dengan filter.' : 'Belum ada transaksi tercatat.'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {hasFilters
                ? 'Ubah kata kunci atau rentang tanggal untuk melihat transaksi lain.'
                : 'Klik tombol tambah di atas untuk mencatat transaksi pertama.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Tanggal</th>
                    <th className="py-3 px-4">Transaksi</th>
                    <th className="py-3 px-4">Kategori</th>
                    <th className="py-3 px-4">Rekening / Dompet</th>
                    <th className="py-3 px-4">Pencatat</th>
                    <th className="py-3 px-4 text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((tx) => (
                    <tr
                      key={tx.id}
                      onClick={() => onSelectTx(tx)}
                      className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap num-tabular">
                        {formatDateID(tx.date)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{tx.title}</span>
                          {tx.receiptId && (
                            <FileImage className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          )}
                          {tx._pendingSync && (
                            <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                          )}
                        </div>
                        {(tx.merchant || tx.source || tx.notes) && (
                          <p className="text-xs text-slate-500 truncate max-w-xs">
                            {[tx.merchant, tx.source, tx.notes].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        <span className="font-medium">{tx.category}</span>
                        {tx.type === 'expense' && tx.categoryGroup && (
                          <span className="block text-[11px] text-slate-400">{tx.categoryGroup}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {tx.type === 'transfer'
                          ? `${tx.accountName} → ${tx.toAccountName}`
                          : tx.accountName}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {tx.createdByName}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-semibold num-tabular whitespace-nowrap ${
                          tx.type === 'income'
                            ? 'text-emerald-700'
                            : tx.type === 'expense'
                            ? 'text-rose-700'
                            : 'text-slate-700'
                        }`}
                      >
                        {tx.type === 'income' ? '+ ' : tx.type === 'expense' ? '- ' : '↔ '}
                        {formatRupiah(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Tap List */}
            <div className="md:hidden divide-y divide-slate-100">
              {paginated.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onSelectTx(tx)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-semibold text-slate-900 truncate">{tx.title}</p>
                      {tx.receiptId && <FileImage className="h-3.5 w-3.5 text-slate-400 shrink-0" />}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 truncate">
                      {formatDateID(tx.date)} · {tx.category} · {tx.accountName}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {tx.createdByName}
                      {tx._pendingSync ? ' · Menunggu sinkronisasi' : ''}
                    </p>
                  </div>
                  <p
                    className={`text-sm font-semibold num-tabular shrink-0 ${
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
                </button>
              ))}
            </div>

            {/* Pagination Footer */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
                <span>
                  Halaman {safePage} dari {totalPages} ({filtered.length} transaksi)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Berikutnya
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
