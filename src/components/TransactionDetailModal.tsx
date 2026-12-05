import React, { useEffect, useState } from 'react';
import { Clock, FileImage, History, Pencil, Trash2, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { deleteTransactionAtomic, fetchReceipt } from '../services/financeService';
import { formatAppError, formatDateLongID, formatDateTimeID, formatRupiah } from '../lib/format';
import type { ReceiptDoc, Transaction } from '../types/finance';

interface TransactionDetailModalProps {
  transaction: Transaction | null;
  onClose: () => void;
  onEdit: (tx: Transaction) => void;
}

export const TransactionDetailModal: React.FC<TransactionDetailModalProps> = ({
  transaction,
  onClose,
  onEdit,
}) => {
  const { currentMember, isOnline, notify } = useFinance();
  const [receipt, setReceipt] = useState<ReceiptDoc | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteLockRef = React.useRef(false);

  useEffect(() => {
    setReceipt(null);
    setConfirmDelete(false);
    if (!transaction?.receiptId || transaction._offlineQueued) return;
    let active = true;
    setLoadingReceipt(true);
    fetchReceipt(transaction.householdId, transaction.receiptId)
      .then((docData) => {
        if (active) setReceipt(docData);
      })
      .catch(() => {
        if (active) setReceipt(null);
      })
      .finally(() => {
        if (active) setLoadingReceipt(false);
      });
    return () => {
      active = false;
    };
  }, [transaction]);

  if (!transaction) return null;

  const canEdit =
    !transaction._offlineQueued &&
    (currentMember?.role === 'owner' || currentMember?.canEditTransactions);
  const canDelete =
    !transaction._offlineQueued &&
    (currentMember?.role === 'owner' || currentMember?.canDeleteTransactions);

  const handleDelete = async () => {
    if (deleteLockRef.current || deleting) return;
    if (!isOnline) {
      notify('warning', 'Penghapusan transaksi memerlukan koneksi internet agar saldo akurat.');
      return;
    }
    deleteLockRef.current = true;
    setDeleting(true);
    try {
      await deleteTransactionAtomic(transaction);
      notify('success', 'Transaksi berhasil dihapus dan saldo rekening telah dikembalikan.');
      onClose();
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal menghapus transaksi.'));
    } finally {
      deleteLockRef.current = false;
      setDeleting(false);
    }
  };

  const amountColor =
    transaction.type === 'income'
      ? 'text-emerald-700'
      : transaction.type === 'expense'
      ? 'text-rose-700'
      : 'text-slate-900';

  const typeLabel =
    transaction.type === 'income'
      ? 'Pemasukan'
      : transaction.type === 'expense'
      ? 'Pengeluaran'
      : 'Pemindahan Saldo';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 sm:p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <p className="text-xs text-slate-500">
              {typeLabel} · {transaction.category}
            </p>
            <h2 className="text-base font-bold text-slate-900">{transaction.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup rincian"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-5">
          <div className="border-b border-slate-100 pb-4">
            <p className="text-xs text-slate-500">Nominal Transaksi</p>
            <p className={`mt-1 text-2xl font-bold num-tabular ${amountColor}`}>
              {transaction.type === 'income' ? '+ ' : transaction.type === 'expense' ? '- ' : ''}
              {formatRupiah(transaction.amount)}
            </p>
            {transaction._pendingSync && (
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                <Clock className="h-3.5 w-3.5" />
                Menunggu sinkronisasi ke server cloud
              </p>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Tanggal</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{formatDateLongID(transaction.date)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Rekening / Dompet</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {transaction.type === 'transfer'
                  ? `${transaction.accountName} → ${transaction.toAccountName}`
                  : transaction.accountName}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Kategori</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {transaction.category}
                {transaction.categoryGroup && transaction.type === 'expense' && (
                  <span className="block text-xs font-normal text-slate-500">
                    {transaction.categoryGroup}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Dicatat Oleh</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {transaction.createdByName}
                <span className="block text-xs font-normal text-slate-500">
                  {formatDateTimeID(transaction.createdAt)}
                </span>
              </dd>
            </div>
            {transaction.source && (
              <div>
                <dt className="text-xs text-slate-500">
                  {transaction.type === 'income' ? 'Sumber Pemasukan' : 'Sumber Dana'}
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900">{transaction.source}</dd>
              </div>
            )}
            {transaction.merchant && (
              <div>
                <dt className="text-xs text-slate-500">Toko / Tempat Pembelian</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{transaction.merchant}</dd>
              </div>
            )}
          </dl>

          {transaction.notes && (
            <div className="rounded-xl bg-slate-50 p-3.5 text-sm text-slate-700">
              <p className="text-xs font-medium text-slate-500 mb-1">Keterangan</p>
              <p className="whitespace-pre-wrap">{transaction.notes}</p>
            </div>
          )}

          {/* Lazy-loaded Receipt Image */}
          {transaction.receiptId && (
            <div>
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-2">
                <FileImage className="h-3.5 w-3.5" />
                Bukti / Struk Pembayaran
              </p>
              {loadingReceipt ? (
                <div className="h-40 rounded-xl bg-slate-100 animate-pulse" />
              ) : receipt ? (
                <div className="space-y-1.5">
                  <img
                    src={receipt.dataUrl}
                    alt={receipt.fileName}
                    loading="lazy"
                    className="max-h-72 w-auto rounded-xl border border-slate-200 object-contain"
                  />
                  <p className="text-xs text-slate-500">{receipt.fileName}</p>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Bukti foto sedang menunggu sinkronisasi atau tidak tersedia.</p>
              )}
            </div>
          )}

          {/* Edit Audit History */}
          {transaction.history && transaction.history.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-2.5">
                <History className="h-3.5 w-3.5 text-slate-500" />
                Riwayat Perubahan Transaksi
              </p>
              <ul className="space-y-2">
                {[...transaction.history].reverse().map((h, idx) => (
                  <li key={`${h.editedAt}-${idx}`} className="text-xs text-slate-600">
                    <span className="font-medium text-slate-800">{h.editedByName}</span> ·{' '}
                    <span className="text-slate-400">{formatDateTimeID(h.editedAt)}</span>
                    <p className="text-slate-600 mt-0.5">{h.summary}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="border-t border-slate-100 px-6 py-4">
          {confirmDelete ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-medium text-rose-700">
                Hapus transaksi ini dan kembalikan saldo rekening?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDelete}
                  className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {deleting ? 'Menghapus...' : 'Ya, Hapus Permanen'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                    Hapus
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEdit(transaction);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors"
                  >
                    <Pencil className="h-4 w-4" />
                    Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 transition-colors"
                >
                  Tutup
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
