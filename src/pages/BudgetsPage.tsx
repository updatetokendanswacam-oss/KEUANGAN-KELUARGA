import React, { useMemo, useState } from 'react';
import { AlertTriangle, Copy, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { EXPENSE_CATEGORY_GROUPS, findExpenseGroup } from '../constants/categories';
import {
  currentMonthISO,
  formatMonthID,
  formatNumberID,
  formatRupiah,
  parseRupiahInput,
  previousMonthISO,
} from '../lib/format';
import {
  copyBudgetsFromMonth,
  deleteBudget,
  saveBudget,
} from '../services/financeService';
import type { Budget } from '../types/finance';

export const BudgetsPage: React.FC = () => {
  const { user, household, currentMember, budgets, transactions, customCategories, notify } =
    useFinance();

  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthISO());
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORY_GROUPS[0].items[0]);
  const [limitText, setLimitText] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copying, setCopying] = useState(false);

  const canManage = currentMember?.role === 'owner' || currentMember?.canManageBudgets;

  const monthBudgets = useMemo(
    () =>
      budgets
        .filter((b) => b.month === selectedMonth)
        .sort((a, b) => a.category.localeCompare(b.category, 'id')),
    [budgets, selectedMonth]
  );

  const prevMonth = previousMonthISO(selectedMonth);
  const prevMonthBudgets = useMemo(
    () => budgets.filter((b) => b.month === prevMonth),
    [budgets, prevMonth]
  );

  const spentByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type === 'expense' && tx.date.slice(0, 7) === selectedMonth) {
        map.set(tx.category, (map.get(tx.category) || 0) + tx.amount);
      }
    }
    return map;
  }, [transactions, selectedMonth]);

  const totals = useMemo(() => {
    const totalBudget = monthBudgets.reduce((s, b) => s + b.limitAmount, 0);
    const totalUsed = monthBudgets.reduce(
      (s, b) => s + (spentByCategory.get(b.category) || 0),
      0
    );
    const remaining = totalBudget - totalUsed;
    const pct = totalBudget > 0 ? Math.round((totalUsed / totalBudget) * 100) : 0;
    return { totalBudget, totalUsed, remaining, pct };
  }, [monthBudgets, spentByCategory]);

  const expenseGroups = useMemo(() => {
    const customExp = customCategories.filter((c) => c.type === 'expense');
    const grouped = EXPENSE_CATEGORY_GROUPS.map((g) => ({
      ...g,
      items: [
        ...g.items,
        ...customExp.filter((c) => c.group === g.group).map((c) => c.name),
      ],
    }));
    const extras = customExp.filter(
      (c) => !EXPENSE_CATEGORY_GROUPS.some((g) => g.group === c.group)
    );
    if (extras.length > 0) {
      grouped.push({
        code: 'H',
        group: 'Kategori Tambahan',
        items: extras.map((c) => c.name),
      });
    }
    return grouped;
  }, [customCategories]);

  const openAdd = () => {
    const usedCats = new Set(monthBudgets.map((b) => b.category));
    const firstUnused =
      EXPENSE_CATEGORY_GROUPS.flatMap((g) => g.items).find((c) => !usedCats.has(c)) ||
      EXPENSE_CATEGORY_GROUPS[0].items[0];
    setEditing(null);
    setCategory(firstUnused);
    setLimitText('');
    setNote('');
    setModalOpen(true);
  };

  const openEdit = (b: Budget) => {
    setEditing(b);
    setCategory(b.category);
    setLimitText(formatNumberID(b.limitAmount));
    setNote(b.note || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !user || !household) return;
    const limit = parseRupiahInput(limitText);
    if (limit <= 0) {
      notify('error', 'Nominal batas anggaran harus lebih dari Rp 0.');
      return;
    }
    const dup = monthBudgets.find(
      (b) => b.category === category && b.id !== editing?.id
    );
    if (dup) {
      notify('warning', `Kategori "${category}" sudah memiliki anggaran pada ${formatMonthID(selectedMonth)}.`);
      return;
    }

    setSubmitting(true);
    try {
      const group =
        customCategories.find((c) => c.type === 'expense' && c.name === category)?.group ||
        findExpenseGroup(category);
      await saveBudget({
        id: editing?.id,
        householdId: household.id,
        month: selectedMonth,
        categoryGroup: group,
        category,
        limitAmount: limit,
        note: note.trim(),
        userId: user.uid,
      });
      notify('success', editing ? 'Anggaran kategori diperbarui.' : 'Anggaran kategori berhasil ditambahkan.');
      setModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan anggaran.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyPrevMonth = async () => {
    if (!user || !household || copying || prevMonthBudgets.length === 0) return;
    setCopying(true);
    try {
      const count = await copyBudgetsFromMonth({
        householdId: household.id,
        sourceBudgets: prevMonthBudgets,
        targetMonth: selectedMonth,
        existingTargetCategories: new Set(monthBudgets.map((b) => b.category)),
        userId: user.uid,
      });
      if (count > 0) {
        notify('success', `${count} pos anggaran berhasil disalin dari ${formatMonthID(prevMonth)}.`);
      } else {
        notify('warning', 'Semua pos anggaran dari bulan sebelumnya sudah ada pada bulan ini.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyalin anggaran.');
    } finally {
      setCopying(false);
    }
  };

  const handleDelete = async (b: Budget) => {
    if (!household) return;
    try {
      await deleteBudget(household.id, b.id);
      notify('success', `Anggaran "${b.category}" dihapus.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus anggaran.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Anggaran Bulanan</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Atur batas pengeluaran per kategori tiap bulan tanpa menghapus riwayat bulan sebelumnya
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            aria-label="Pilih bulan anggaran"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 min-h-[44px]"
          />
          {canManage && prevMonthBudgets.length > 0 && (
            <button
              type="button"
              disabled={copying}
              onClick={handleCopyPrevMonth}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap min-h-[44px]"
            >
              <Copy className="h-4 w-4 text-teal-700" />
              Salin dari {formatMonthID(prevMonth)}
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap min-h-[44px]"
            >
              <Plus className="h-4 w-4" />
              Tambah Anggaran
            </button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Anggaran · {formatMonthID(selectedMonth)}</p>
          <p className="mt-1 text-xl font-bold text-slate-900 num-tabular">
            {formatRupiah(totals.totalBudget)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Sudah Digunakan</p>
          <p className="mt-1 text-xl font-bold text-rose-700 num-tabular">
            {formatRupiah(totals.totalUsed)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Sisa Anggaran</p>
          <p
            className={`mt-1 text-xl font-bold num-tabular ${
              totals.remaining >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {totals.remaining < 0 ? '- ' : ''}
            {formatRupiah(Math.abs(totals.remaining))}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Persentase Pemakaian</p>
          <p
            className={`mt-1 text-xl font-bold num-tabular ${
              totals.pct > 100
                ? 'text-rose-700'
                : totals.pct >= 80
                ? 'text-amber-700'
                : 'text-teal-700'
            }`}
          >
            {totals.pct}%
          </p>
        </div>
      </div>

      {/* Category Budgets List */}
      {monthBudgets.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            Belum ada anggaran kategori untuk {formatMonthID(selectedMonth)}.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Tetapkan batas belanja bulanan, listrik, transportasi, atau pos lainnya agar sistem dapat memberi peringatan otomatis.
          </p>
          {canManage && (
            <button
              type="button"
              onClick={openAdd}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Plus className="h-4 w-4" />
              Atur Anggaran Pertama
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {monthBudgets.map((b) => {
            const used = spentByCategory.get(b.category) || 0;
            const remaining = b.limitAmount - used;
            const pct = Math.round((used / b.limitAmount) * 100);
            const exceeded = used > b.limitAmount;
            const nearLimit = !exceeded && pct >= 80;

            return (
              <div
                key={b.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500">{b.categoryGroup}</p>
                    <h3 className="text-base font-bold text-slate-900">{b.category}</h3>
                  </div>
                  <div className="flex items-center gap-1">
                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(b)}
                          aria-label={`Edit anggaran ${b.category}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(b)}
                          aria-label={`Hapus anggaran ${b.category}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all ${
                      exceeded ? 'bg-rose-600' : nearLimit ? 'bg-amber-500' : 'bg-teal-700'
                    }`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="num-tabular text-slate-700">
                    Terpakai <strong>{formatRupiah(used)}</strong> / {formatRupiah(b.limitAmount)}
                  </span>
                  <span
                    className={`font-semibold num-tabular ${
                      exceeded
                        ? 'text-rose-700'
                        : nearLimit
                        ? 'text-amber-700'
                        : 'text-teal-700'
                    }`}
                  >
                    {pct}%
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-slate-100">
                  <span className={remaining >= 0 ? 'text-slate-600' : 'text-rose-700 font-medium'}>
                    {remaining >= 0
                      ? `Sisa anggaran: ${formatRupiah(remaining)}`
                      : `Melebihi batas: ${formatRupiah(Math.abs(remaining))}`}
                  </span>
                  {(exceeded || nearLimit) && (
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        exceeded ? 'text-rose-700' : 'text-amber-700'
                      }`}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {exceeded ? 'Anggaran terlampaui' : 'Mendekati batas'}
                    </span>
                  )}
                </div>

                {b.note && <p className="text-xs text-slate-500">{b.note}</p>}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h2 className="text-base font-bold text-slate-900">
                {editing ? 'Edit Anggaran Kategori' : `Atur Anggaran · ${formatMonthID(selectedMonth)}`}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Kategori Pengeluaran</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                >
                  {expenseGroups.map((g) => (
                    <optgroup key={g.group} label={`${g.code}. ${g.group}`}>
                      {g.items.map((item) => (
                        <option key={`${g.group}-${item}`} value={item}>
                          {item}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Batas Anggaran (Rp)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={limitText}
                  onChange={(e) => {
                    const v = parseRupiahInput(e.target.value);
                    setLimitText(v > 0 ? formatNumberID(v) : '');
                  }}
                  placeholder="Contoh: 2.000.000"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm num-tabular font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Catatan (Opsional)</label>
                <input
                  type="text"
                  maxLength={250}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Catatan pos anggaran..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Anggaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
