import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { ACCOUNT_TYPE_LABELS } from '../constants/categories';
import {
  formatAppError,
  formatDateID,
  formatNumberID,
  formatRupiah,
  parseRupiahInput,
} from '../lib/format';
import { calculateTotalBalance } from '../lib/calculations';
import {
  createAccount,
  deleteAccount,
  updateAccount,
} from '../services/financeService';
import type { Account, AccountType, Transaction } from '../types/finance';

interface AccountsPageProps {
  onOpenTransfer: () => void;
  onSelectTx: (tx: Transaction) => void;
}

export const AccountsPage: React.FC<AccountsPageProps> = ({
  onOpenTransfer,
  onSelectTx,
}) => {
  const { user, household, currentMember, accounts, transactions, notify } = useFinance();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [initialText, setInitialText] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const totalBalance = useMemo(() => calculateTotalBalance(accounts), [accounts]);

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) || accounts[0] || null,
    [accounts, selectedAccountId]
  );

  const accountTransactions = useMemo(() => {
    if (!selectedAccount) return [];
    return transactions
      .filter(
        (t) =>
          t.accountId === selectedAccount.id ||
          (t.type === 'transfer' && t.toAccountId === selectedAccount.id)
      )
      .slice(0, 30);
  }, [transactions, selectedAccount]);

  const canEdit = currentMember?.role === 'owner' || currentMember?.canEditTransactions;
  const canDelete = currentMember?.role === 'owner' || currentMember?.canDeleteTransactions;

  const openCreate = () => {
    setEditing(null);
    setName('');
    setType('bank');
    setInitialText('');
    setNote('');
    setErrorMsg('');
    setModalOpen(true);
  };

  const openEdit = (acc: Account) => {
    setEditing(acc);
    setName(acc.name);
    setType(acc.type);
    setInitialText(acc.initialBalance > 0 ? formatNumberID(acc.initialBalance) : '');
    setNote(acc.note || '');
    setErrorMsg('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !user || !household) return;
    setErrorMsg('');
    if (!name.trim()) {
      setErrorMsg('Nama rekening atau dompet wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const initialBalance = parseRupiahInput(initialText);
      if (editing) {
        await updateAccount({
          householdId: household.id,
          account: editing,
          name: name.trim(),
          type,
          initialBalance,
          note: note.trim(),
        });
        notify('success', 'Data rekening berhasil diperbarui.');
      } else {
        await createAccount({
          householdId: household.id,
          name: name.trim(),
          type,
          initialBalance,
          note: note.trim(),
          userId: user.uid,
          userName: currentMember?.displayName || user.displayName || 'Anggota',
        });
        notify('success', 'Rekening baru berhasil ditambahkan.');
      }
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(formatAppError(err, 'Gagal menyimpan rekening.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (acc: Account) => {
    if (!household) return;
    const hasTx = transactions.some(
      (t) => t.accountId === acc.id || t.toAccountId === acc.id
    );
    if (hasTx) {
      notify(
        'warning',
        'Rekening ini memiliki riwayat transaksi. Hapus atau pindahkan transaksinya terlebih dahulu.'
      );
      return;
    }
    try {
      await deleteAccount(household.id, acc.id);
      notify('success', `Rekening "${acc.name}" telah dihapus.`);
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal menghapus rekening.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Rekening & Dompet</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola uang tunai, rekening bank, e-wallet, dan pemindahan saldo antar-rekening
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {accounts.length >= 2 && (
            <button
              type="button"
              onClick={onOpenTransfer}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap min-h-[44px]"
            >
              <ArrowLeftRight className="h-4 w-4 text-teal-700" />
              Pindahkan Saldo
            </button>
          )}
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap min-h-[44px]"
          >
            <Plus className="h-4 w-4" />
            Tambah Rekening
          </button>
        </div>
      </div>

      {/* Total Balance Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Total Saldo Gabungan Seluruh Sumber Dana</p>
          <p className="mt-1 text-2xl sm:text-3xl font-bold text-slate-900 num-tabular">
            {formatRupiah(totalBalance)}
          </p>
        </div>
        <div className="flex flex-wrap gap-6 text-xs">
          {(['cash', 'bank', 'ewallet', 'other'] as AccountType[]).map((t) => {
            const sub = accounts
              .filter((a) => a.type === t)
              .reduce((s, a) => s + a.currentBalance, 0);
            return (
              <div key={t}>
                <p className="text-slate-500">{ACCOUNT_TYPE_LABELS[t]}</p>
                <p className="mt-0.5 font-semibold text-slate-900 num-tabular">{formatRupiah(sub)}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Accounts Grid */}
      {accounts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-700">Belum ada rekening atau dompet.</p>
          <p className="mt-1 text-xs text-slate-500">
            Tambahkan Uang Tunai, Rekening Bank, atau E-Wallet agar saldo tercatat otomatis.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            Tambah Rekening Pertama
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-3">
            {accounts.map((acc) => {
              const isSelected = selectedAccount?.id === acc.id;
              return (
                <div
                  key={acc.id}
                  onClick={() => setSelectedAccountId(acc.id)}
                  className={`rounded-2xl border p-4 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-teal-700 bg-teal-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">{ACCOUNT_TYPE_LABELS[acc.type]}</p>
                      <h3 className="text-base font-bold text-slate-900">{acc.name}</h3>
                    </div>
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEdit(acc)}
                          aria-label={`Edit ${acc.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDelete(acc)}
                          aria-label={`Hapus ${acc.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-3 text-xl font-bold text-slate-900 num-tabular">
                    {formatRupiah(acc.currentBalance)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 num-tabular">
                    Saldo awal: {formatRupiah(acc.initialBalance)}
                    {acc.note ? ` · ${acc.note}` : ''}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Selected Account History */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="text-sm font-bold text-slate-900">
                Riwayat Mutasi · {selectedAccount?.name || '-'}
              </h2>
              <p className="text-xs text-slate-500">
                Menampilkan 30 transaksi terakhir termasuk pemindahan saldo
              </p>
            </div>
            {accountTransactions.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-slate-500">
                Belum ada riwayat transaksi pada rekening ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {accountTransactions.map((tx) => {
                  const isIncomingTransfer =
                    tx.type === 'transfer' && tx.toAccountId === selectedAccount?.id;
                  const isPositive = tx.type === 'income' || isIncomingTransfer;
                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => onSelectTx(tx)}
                      className="w-full flex items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{tx.title}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {formatDateID(tx.date)} ·{' '}
                          {tx.type === 'transfer'
                            ? isIncomingTransfer
                              ? `Transfer masuk dari ${tx.accountName}`
                              : `Transfer keluar ke ${tx.toAccountName}`
                            : tx.category}{' '}
                          · {tx.createdByName}
                        </p>
                      </div>
                      <p
                        className={`text-sm font-semibold num-tabular shrink-0 ${
                          isPositive ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isPositive ? '+ ' : '- '}
                        {formatRupiah(tx.amount)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Account Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h2 className="text-base font-bold text-slate-900">
                {editing ? 'Edit Rekening / Dompet' : 'Tambah Rekening / Dompet'}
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
              {errorMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700">Nama Rekening / Dompet</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: BCA Utama, GoPay, Dompet Tunai"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Jenis Rekening</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as AccountType)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                >
                  {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map((k) => (
                    <option key={k} value={k}>
                      {ACCOUNT_TYPE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Saldo Awal (Rp)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={initialText}
                  onChange={(e) => {
                    const num = parseRupiahInput(e.target.value);
                    setInitialText(num > 0 ? formatNumberID(num) : '');
                  }}
                  placeholder="0"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm num-tabular"
                />
                {editing && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Mengubah saldo awal akan otomatis menyesuaikan selisih pada saldo saat ini.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Keterangan (Opsional)</label>
                <input
                  type="text"
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Contoh: Rekening gaji bulanan"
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
                  {submitting ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
