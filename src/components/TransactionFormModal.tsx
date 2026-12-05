import React, { useMemo, useState } from 'react';
import { AlertTriangle, Camera, Trash2, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  EXPENSE_CATEGORY_GROUPS,
  findExpenseGroup,
  INCOME_CATEGORIES,
} from '../constants/categories';
import {
  compressReceiptImage,
  formatAppError,
  formatNumberID,
  formatRupiah,
  generateId,
  parseRupiahInput,
  todayISO,
} from '../lib/format';
import {
  createTransactionAtomic,
  updateTransactionAtomic,
} from '../services/financeService';
import type { Transaction, TransactionType } from '../types/finance';

interface TransactionFormModalProps {
  open: boolean;
  onClose: () => void;
  defaultType?: TransactionType;
  editingTx?: Transaction | null;
}

export const TransactionFormModal: React.FC<TransactionFormModalProps> = ({
  open,
  onClose,
  defaultType = 'expense',
  editingTx = null,
}) => {
  const {
    user,
    household,
    currentMember,
    accounts,
    transactions,
    budgets,
    customCategories,
    isOnline,
    notify,
    queueOfflineTx,
  } = useFinance();

  const [type, setType] = useState<TransactionType>(editingTx?.type || defaultType);
  const [date, setDate] = useState<string>(editingTx?.date || todayISO());
  const [title, setTitle] = useState<string>(editingTx?.title || '');
  const [category, setCategory] = useState<string>(
    editingTx?.category ||
      (defaultType === 'income'
        ? INCOME_CATEGORIES[0]
        : EXPENSE_CATEGORY_GROUPS[0].items[0])
  );
  const [amountText, setAmountText] = useState<string>(
    editingTx ? formatNumberID(editingTx.amount) : ''
  );
  const [source, setSource] = useState<string>(editingTx?.source || '');
  const [accountId, setAccountId] = useState<string>(
    editingTx?.accountId || accounts[0]?.id || ''
  );
  const [toAccountId, setToAccountId] = useState<string>(
    editingTx?.toAccountId || accounts[1]?.id || ''
  );
  const [merchant, setMerchant] = useState<string>(editingTx?.merchant || '');
  const [notes, setNotes] = useState<string>(editingTx?.notes || '');
  const [receipt, setReceipt] = useState<{
    fileName: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    dataUrl: string;
  } | null>(null);
  const [removeExistingReceipt, setRemoveExistingReceipt] = useState(false);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const submitLockRef = React.useRef(false);

  const accountsRef = React.useRef(accounts);
  accountsRef.current = accounts;

  React.useEffect(() => {
    if (!open) return;
    const currentAccounts = accountsRef.current;
    const initType = editingTx?.type || defaultType;
    const initAccountId = editingTx?.accountId || currentAccounts[0]?.id || '';
    setType(initType);
    setDate(editingTx?.date || todayISO());
    setTitle(editingTx?.title || '');
    setCategory(
      editingTx?.category ||
        (initType === 'income'
          ? INCOME_CATEGORIES[0]
          : initType === 'expense'
          ? EXPENSE_CATEGORY_GROUPS[0].items[0]
          : 'Transfer Antar Rekening')
    );
    setAmountText(editingTx ? formatNumberID(editingTx.amount) : '');
    setSource(editingTx?.source || '');
    setAccountId(initAccountId);
    setToAccountId(
      editingTx?.toAccountId ||
        currentAccounts.find((a) => a.id !== initAccountId)?.id ||
        ''
    );
    setMerchant(editingTx?.merchant || '');
    setNotes(editingTx?.notes || '');
    setReceipt(null);
    setRemoveExistingReceipt(false);
    setErrorMsg('');
  }, [open, editingTx, defaultType]);

  // Backfill default account selections only when accounts load after modal opens
  React.useEffect(() => {
    if (!open || accounts.length === 0) return;
    setAccountId((prev) => prev || accounts[0].id);
    setToAccountId((prev) => {
      if (prev) return prev;
      const fallbackFrom = accountId || accounts[0].id;
      return accounts.find((a) => a.id !== fallbackFrom)?.id || '';
    });
  }, [open, accounts, accountId]);

  const incomeCategories = useMemo(() => {
    const custom = customCategories
      .filter((c) => c.type === 'income')
      .map((c) => c.name);
    return Array.from(new Set([...INCOME_CATEGORIES, ...custom]));
  }, [customCategories]);

  const expenseGroups = useMemo(() => {
    const customExp = customCategories.filter((c) => c.type === 'expense');
    const grouped = EXPENSE_CATEGORY_GROUPS.map((g) => ({
      ...g,
      items: [
        ...g.items,
        ...customExp.filter((c) => c.group === g.group).map((c) => c.name),
      ],
    }));
    const extraCustom = customExp.filter(
      (c) => !EXPENSE_CATEGORY_GROUPS.some((g) => g.group === c.group)
    );
    if (extraCustom.length > 0) {
      grouped.push({
        code: 'H',
        group: 'Kategori Tambahan',
        items: extraCustom.map((c) => c.name),
      });
    }
    return grouped;
  }, [customCategories]);

  // Real-time budget check for expense transactions
  const amountValue = parseRupiahInput(amountText);
  const budgetWarning = useMemo(() => {
    if (type !== 'expense' || !date || !category) return null;
    const txMonth = date.slice(0, 7);
    const matchedBudget = budgets.find(
      (b) => b.month === txMonth && b.category.toLowerCase() === category.toLowerCase()
    );
    if (!matchedBudget) return null;

    const alreadySpent = transactions
      .filter(
        (t) =>
          t.type === 'expense' &&
          t.date.slice(0, 7) === txMonth &&
          t.category.toLowerCase() === category.toLowerCase() &&
          t.id !== editingTx?.id
      )
      .reduce((sum, t) => sum + t.amount, 0);

    const projected = alreadySpent + amountValue;
    const pct = Math.round((projected / matchedBudget.limitAmount) * 100);
    if (pct < 80) return null;

    return {
      limit: matchedBudget.limitAmount,
      projected,
      pct,
      exceeded: projected > matchedBudget.limitAmount,
    };
  }, [type, date, category, budgets, transactions, amountValue, editingTx?.id]);

  if (!open) return null;

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    if (nextType === 'income') {
      setCategory(incomeCategories[0] || 'Gaji suami');
    } else if (nextType === 'expense') {
      setCategory(EXPENSE_CATEGORY_GROUPS[0].items[0]);
    } else {
      setCategory('Transfer Antar Rekening');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingReceipt(true);
    setErrorMsg('');
    try {
      const compressed = await compressReceiptImage(file);
      setReceipt(compressed);
      setRemoveExistingReceipt(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses foto bukti.');
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting || !user || !household) return;
    setErrorMsg('');

    if (accounts.length === 0) {
      setErrorMsg('Tambahkan minimal satu rekening atau dompet di menu Rekening terlebih dahulu.');
      return;
    }
    if (amountValue <= 0) {
      setErrorMsg('Masukkan nominal lebih dari Rp 0.');
      return;
    }
    if (!title.trim()) {
      setErrorMsg(
        type === 'transfer'
          ? 'Masukkan keterangan pemindahan saldo.'
          : type === 'income'
          ? 'Masukkan nama pemasukan.'
          : 'Masukkan nama pengeluaran.'
      );
      return;
    }
    if (!accountId) {
      setErrorMsg('Pilih rekening atau dompet.');
      return;
    }
    if (type === 'transfer' && (!toAccountId || toAccountId === accountId)) {
      setErrorMsg('Pilih rekening tujuan yang berbeda dari rekening asal.');
      return;
    }

    const fromAcc = accounts.find((a) => a.id === accountId);
    const toAcc = accounts.find((a) => a.id === toAccountId);
    const userName = currentMember?.displayName || user.displayName || 'Anggota';
    const categoryGroup =
      type === 'income'
        ? 'Pemasukan'
        : type === 'transfer'
        ? 'Pemindahan Saldo'
        : customCategories.find((c) => c.type === 'expense' && c.name === category)?.group ||
          findExpenseGroup(category);

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      if (editingTx) {
        if (!isOnline) {
          setErrorMsg('Pengeditan transaksi memerlukan koneksi internet agar saldo tetap sinkron.');
          return;
        }
        await updateTransactionAtomic(editingTx, {
          type,
          date,
          title: title.trim(),
          categoryGroup,
          category: type === 'transfer' ? 'Transfer Antar Rekening' : category,
          amount: amountValue,
          source: source.trim(),
          accountId,
          accountName: fromAcc?.name || '',
          toAccountId: type === 'transfer' ? toAccountId : '',
          toAccountName: type === 'transfer' ? toAcc?.name || '' : '',
          merchant: type === 'expense' ? merchant.trim() : '',
          notes: notes.trim(),
          receipt,
          removeReceipt: removeExistingReceipt,
          userId: user.uid,
          userName,
        });
        notify('success', 'Perubahan transaksi berhasil disimpan dan saldo diperbarui.');
        onClose();
      } else {
        const txId = generateId('tx');
        if (!isOnline) {
          queueOfflineTx({
            id: txId,
            householdId: household.id,
            type,
            date,
            title: title.trim(),
            categoryGroup,
            category: type === 'transfer' ? 'Transfer Antar Rekening' : category,
            amount: amountValue,
            source: source.trim(),
            accountId,
            accountName: fromAcc?.name || '',
            toAccountId: type === 'transfer' ? toAccountId : '',
            toAccountName: type === 'transfer' ? toAcc?.name || '' : '',
            merchant: type === 'expense' ? merchant.trim() : '',
            notes: notes.trim(),
            receipt: receipt ? { id: generateId('rcp'), ...receipt } : null,
            createdBy: user.uid,
            createdByName: userName,
            queuedAt: new Date().toISOString(),
          });
          onClose();
          return;
        }

        await createTransactionAtomic({
          id: txId,
          householdId: household.id,
          type,
          date,
          title: title.trim(),
          categoryGroup,
          category: type === 'transfer' ? 'Transfer Antar Rekening' : category,
          amount: amountValue,
          source: source.trim(),
          accountId,
          accountName: fromAcc?.name || '',
          toAccountId: type === 'transfer' ? toAccountId : '',
          toAccountName: type === 'transfer' ? toAcc?.name || '' : '',
          merchant: type === 'expense' ? merchant.trim() : '',
          notes: notes.trim(),
          receipt,
          userId: user.uid,
          userName,
        });
        notify(
          'success',
          type === 'income'
            ? 'Pemasukan tersimpan permanen di database dan saldo diperbarui.'
            : type === 'expense'
            ? 'Pengeluaran tersimpan permanen di database dan saldo diperbarui.'
            : 'Pemindahan saldo antar rekening berhasil dicatat.'
        );
        onClose();
      }
    } catch (err) {
      setErrorMsg(formatAppError(err, 'Gagal menyimpan transaksi.'));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 sm:p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-bold text-slate-900">
            {editingTx ? 'Edit Transaksi' : 'Catat Transaksi Baru'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-4">
          {/* Type Switcher */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleTypeChange('expense')}
              className={`rounded-lg py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                type === 'expense'
                  ? 'bg-white text-rose-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pengeluaran
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('income')}
              className={`rounded-lg py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                type === 'income'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pemasukan
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('transfer')}
              className={`rounded-lg py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                type === 'transfer'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pindah Saldo
            </button>
          </div>

          {type === 'transfer' && (
            <p className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600">
              Pemindahan saldo hanya mengubah saldo antar-rekening dan tidak dihitung sebagai pemasukan atau pengeluaran keluarga.
            </p>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {errorMsg}
            </div>
          )}

          {budgetWarning && (
            <div
              className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
                budgetWarning.exceeded
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {budgetWarning.exceeded
                    ? `Peringatan: Pengeluaran kategori ${category} melebihi anggaran!`
                    : `Perhatian: Anggaran kategori ${category} mencapai ${budgetWarning.pct}%.`}
                </p>
                <p className="mt-0.5 text-xs opacity-90 num-tabular">
                  Proyeksi terpakai {formatRupiah(budgetWarning.projected)} dari batas{' '}
                  {formatRupiah(budgetWarning.limit)}.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">Tanggal</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Nominal (Rp)</label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={amountText}
                onChange={(e) => {
                  const val = parseRupiahInput(e.target.value);
                  setAmountText(val > 0 ? formatNumberID(val) : '');
                }}
                placeholder="Contoh: 250.000"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm num-tabular font-semibold text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              {type === 'income'
                ? 'Nama Pemasukan'
                : type === 'expense'
                ? 'Nama Pengeluaran'
                : 'Judul Pemindahan Saldo'}
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                type === 'income'
                  ? 'Contoh: Gaji bulanan suami'
                  : type === 'expense'
                  ? 'Contoh: Belanja sayur & lauk mingguan'
                  : 'Contoh: Tarik tunai dari BCA ke Dompet'
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          {type !== 'transfer' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Kategori</label>
                {type === 'income' ? (
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  >
                    {incomeCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  >
                    {expenseGroups.map((grp) => (
                      <optgroup key={grp.group} label={`${grp.code}. ${grp.group}`}>
                        {grp.items.map((item) => (
                          <option key={`${grp.group}-${item}`} value={item}>
                            {item}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {type === 'income' ? 'Sumber Pemasukan' : 'Sumber Dana'}
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  placeholder={
                    type === 'income'
                      ? 'Contoh: PT Maju Bersama / Klien'
                      : 'Contoh: Gaji bulanan / Dana harian'
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {type === 'income'
                  ? 'Rekening / Dompet Penerima'
                  : type === 'expense'
                  ? 'Rekening / Dompet Digunakan'
                  : 'Dari Rekening / Dompet'}
              </label>
              <select
                required
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              >
                {accounts.length === 0 ? (
                  <option value="">Belum ada rekening</option>
                ) : (
                  accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatRupiah(acc.currentBalance)})
                    </option>
                  ))
                )}
              </select>
            </div>

            {type === 'transfer' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Ke Rekening / Dompet Tujuan
                </label>
                <select
                  required
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                >
                  <option value="">Pilih rekening tujuan</option>
                  {accounts
                    .filter((a) => a.id !== accountId)
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({formatRupiah(acc.currentBalance)})
                      </option>
                    ))}
                </select>
              </div>
            ) : type === 'expense' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Nama Toko / Tempat Pembelian
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  placeholder="Contoh: Pasar Baru / Indomaret / PLN"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </div>
            ) : (
              <div className="flex items-end">
                <p className="text-xs text-slate-500 pb-2.5">
                  Dicatat oleh <strong className="text-slate-700">{currentMember?.displayName || user?.displayName}</strong>
                </p>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Keterangan Tambahan
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan tambahan opsional..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          {/* Receipt / Proof Image Upload */}
          <div>
            <label className="block text-xs font-medium text-slate-700">
              {type === 'income'
                ? 'Foto Bukti / Slip Pemasukan (Opsional)'
                : 'Foto Struk / Bukti Pembayaran (Opsional)'}
            </label>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                <Camera className="h-4 w-4 text-slate-500" />
                <span>
                  {uploadingReceipt
                    ? 'Mengompres gambar...'
                    : receipt
                    ? 'Ganti Foto'
                    : editingTx?.receiptId && !removeExistingReceipt
                    ? 'Ganti Foto Tersimpan'
                    : 'Pilih / Ambil Foto'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              {receipt && (
                <div className="flex items-center gap-2 text-xs text-teal-800">
                  <span className="truncate max-w-[180px]">{receipt.fileName}</span>
                  <button
                    type="button"
                    onClick={() => setReceipt(null)}
                    className="text-rose-600 hover:text-rose-800"
                    aria-label="Hapus foto pilihan"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {!receipt && editingTx?.receiptId && !removeExistingReceipt && (
                <button
                  type="button"
                  onClick={() => setRemoveExistingReceipt(true)}
                  className="text-xs text-rose-600 hover:underline"
                >
                  Hapus foto bukti saat ini
                </button>
              )}
            </div>
            {receipt && (
              <img
                src={receipt.dataUrl}
                alt="Pratinjau bukti transaksi"
                className="mt-2.5 h-32 w-auto rounded-lg border border-slate-200 object-cover"
              />
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingReceipt}
              className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors min-h-[44px]"
            >
              {submitting
                ? 'Menyimpan...'
                : editingTx
                ? 'Simpan Perubahan'
                : 'Simpan Transaksi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
