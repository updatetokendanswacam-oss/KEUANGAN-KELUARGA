import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Plus, Trash2, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  daysUntil,
  formatAppError,
  formatDateID,
  formatNumberID,
  formatRupiah,
  parseRupiahInput,
  todayISO,
} from '../lib/format';
import {
  createDebtRecord,
  deleteDebtRecord,
  fetchDebtPayments,
  recordDebtPaymentAtomic,
} from '../services/financeService';
import type { DebtPayment, DebtRecord, DebtType } from '../types/finance';

export const DebtsPage: React.FC = () => {
  const { user, household, currentMember, accounts, debts, notify } = useFinance();

  const [tab, setTab] = useState<DebtType>('debt');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'paid'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [payments, setPayments] = useState<DebtPayment[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [formType, setFormType] = useState<DebtType>('debt');
  const [personName, setPersonName] = useState('');
  const [monthlyInstallmentText, setMonthlyInstallmentText] = useState('');
  const [tenorMonths, setTenorMonths] = useState<number>(12);
  const [amountText, setAmountText] = useState(''); // Total Pinjaman / Nominal Awal
  const [date, setDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState('');
  const [note, setNote] = useState('');

  const [payModal, setPayModal] = useState<DebtRecord | null>(null);
  const [payAmountText, setPayAmountText] = useState('');
  const [payDate, setPayDate] = useState(todayISO());
  const [payAccountId, setPayAccountId] = useState('');
  const [payNote, setPayNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canDelete = currentMember?.role === 'owner' || currentMember?.canDeleteTransactions;

  const summary = useMemo(() => {
    const unpaidDebts = debts
      .filter((d) => d.type === 'debt' && d.status === 'unpaid')
      .reduce((s, d) => s + d.remainingAmount, 0);
    const unpaidReceivables = debts
      .filter((d) => d.type === 'receivable' && d.status === 'unpaid')
      .reduce((s, d) => s + d.remainingAmount, 0);
    const dueSoonCount = debts.filter(
      (d) => d.status === 'unpaid' && daysUntil(d.dueDate) <= 7
    ).length;
    return { unpaidDebts, unpaidReceivables, dueSoonCount };
  }, [debts]);

  const filtered = useMemo(
    () =>
      debts.filter((d) => {
        if (d.type !== tab) return false;
        if (statusFilter !== 'all' && d.status !== statusFilter) return false;
        return true;
      }),
    [debts, tab, statusFilter]
  );

  const selectedDebt = useMemo(
    () => filtered.find((d) => d.id === selectedId) || filtered[0] || null,
    [filtered, selectedId]
  );

  useEffect(() => {
    if (!household || !selectedDebt) {
      setPayments([]);
      return;
    }
    let active = true;
    setLoadingPayments(true);
    fetchDebtPayments(household.id, selectedDebt.id)
      .then((list) => {
        if (active) setPayments(list);
      })
      .catch(() => {
        if (active) setPayments([]);
      })
      .finally(() => {
        if (active) setLoadingPayments(false);
      });
    return () => {
      active = false;
    };
  }, [household, selectedDebt?.id, selectedDebt?.paidAmount]);

  const openCreate = (type: DebtType) => {
    setFormType(type);
    setPersonName('');
    setMonthlyInstallmentText('');
    setTenorMonths(12);
    setAmountText('');
    setDate(todayISO());
    const nextMonth = new Date();
    nextMonth.setDate(nextMonth.getDate() + 30);
    setDueDate(nextMonth.toISOString().slice(0, 10));
    setNote('');
    setCreateOpen(true);
  };

  const handleInstallmentChange = (val: string) => {
    const num = parseRupiahInput(val);
    setMonthlyInstallmentText(num > 0 ? formatNumberID(num) : '');
    const total = num * tenorMonths;
    setAmountText(total > 0 ? formatNumberID(total) : '');
  };

  const handleTenorChange = (months: number) => {
    setTenorMonths(months);
    const numInst = parseRupiahInput(monthlyInstallmentText);
    if (numInst > 0) {
      const total = numInst * months;
      setAmountText(formatNumberID(total));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !user || !household) return;
    const amount = parseRupiahInput(amountText);
    const monthlyInst = parseRupiahInput(monthlyInstallmentText);

    if (!personName.trim() || amount <= 0) {
      notify(
        'error',
        formType === 'debt'
          ? 'Isi jenis pinjaman dan total pinjaman lebih dari Rp 0.'
          : 'Isi nama pihak terkait dan nominal awal lebih dari Rp 0.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await createDebtRecord({
        householdId: household.id,
        type: formType,
        personName: personName.trim(),
        monthlyInstallment: formType === 'debt' ? monthlyInst : 0,
        tenorMonths: formType === 'debt' ? tenorMonths : 0,
        initialAmount: amount,
        date,
        dueDate: dueDate || date,
        note: note.trim(),
        userId: user.uid,
        userName: currentMember?.displayName || user.displayName || 'Anggota',
      });
      setTab(formType);
      setCreateOpen(false);
      notify(
        'success',
        formType === 'debt' ? 'Catatan utang berhasil disimpan.' : 'Catatan piutang berhasil disimpan.'
      );
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal menyimpan catatan.'));
    } finally {
      setSubmitting(false);
    }
  };

  const openPayModal = (record: DebtRecord) => {
    setPayModal(record);
    setPayAmountText(formatNumberID(record.remainingAmount));
    setPayDate(todayISO());
    setPayAccountId(accounts[0]?.id || '');
    setPayNote('');
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !user || !household || !payModal) return;
    const amount = parseRupiahInput(payAmountText);
    if (amount <= 0) {
      notify('error', 'Nominal pembayaran harus lebih dari Rp 0.');
      return;
    }
    setSubmitting(true);
    try {
      await recordDebtPaymentAtomic({
        householdId: household.id,
        debtId: payModal.id,
        amount,
        date: payDate,
        accountId: payAccountId,
        note: payNote.trim(),
        userId: user.uid,
        userName: currentMember?.displayName || user.displayName || 'Anggota',
      });
      setPayModal(null);
      notify('success', 'Pembayaran berhasil dicatat dan sisa diperbarui.');
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal mencatat pembayaran.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (record: DebtRecord) => {
    if (!household) return;
    try {
      await deleteDebtRecord(household.id, record.id);
      notify('success', `Catatan ${record.personName} dihapus.`);
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal menghapus catatan.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Utang & Piutang</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pencatatan utang dan piutang terpisah dengan pengingat jatuh tempo dan riwayat cicilan
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openCreate('debt')}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Catat Utang
          </button>
          <button
            type="button"
            onClick={() => openCreate('receivable')}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Catat Piutang
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Sisa Utang (Kewajiban)</p>
          <p className="mt-2 text-2xl font-bold text-rose-700 num-tabular">
            {formatRupiah(summary.unpaidDebts)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {debts.filter((d) => d.type === 'debt' && d.status === 'unpaid').length} catatan aktif
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Sisa Piutang (Tagihan)</p>
          <p className="mt-2 text-2xl font-bold text-teal-700 num-tabular">
            {formatRupiah(summary.unpaidReceivables)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {debts.filter((d) => d.type === 'receivable' && d.status === 'unpaid').length} catatan aktif
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Jatuh Tempo (7 Hari ke Depan)</p>
          <p className="mt-2 text-2xl font-bold text-amber-700 num-tabular">
            {summary.dueSoonCount}
          </p>
          <p className="mt-2 text-xs text-slate-500">Perlu segera diselesaikan</p>
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 w-fit">
          <button
            type="button"
            onClick={() => setTab('debt')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'debt' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daftar Utang ({debts.filter((d) => d.type === 'debt').length})
          </button>
          <button
            type="button"
            onClick={() => setTab('receivable')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'receivable' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daftar Piutang ({debts.filter((d) => d.type === 'receivable').length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {(['all', 'unpaid', 'paid'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === s
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {s === 'all' ? 'Semua Status' : s === 'unpaid' ? 'Belum Lunas' : 'Lunas'}
            </button>
          ))}
        </div>
      </div>

      {/* Content Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* List */}
        <div className="lg:col-span-7 space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
              <p className="text-sm font-semibold text-slate-800">
                Belum ada catatan {tab === 'debt' ? 'utang' : 'piutang'} pada tampilan ini.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Klik tombol "Catat {tab === 'debt' ? 'Utang' : 'Piutang'}" di atas untuk menambahkan.
              </p>
            </div>
          ) : (
            filtered.map((rec) => {
              const isSelected = selectedDebt?.id === rec.id;
              const pct = rec.initialAmount > 0 ? Math.round((rec.paidAmount / rec.initialAmount) * 100) : 0;
              const diff = daysUntil(rec.dueDate);
              const isOverdue = rec.status === 'unpaid' && diff < 0;
              const isDueSoon = rec.status === 'unpaid' && diff >= 0 && diff <= 7;

              return (
                <div
                  key={rec.id}
                  onClick={() => setSelectedId(rec.id)}
                  className={`rounded-2xl border p-5 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-teal-600 bg-teal-50/20 shadow-md ring-1 ring-teal-600'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">
                        Tanggal {formatDateID(rec.date)} · Jatuh tempo {formatDateID(rec.dueDate)}
                      </p>
                      <h3 className="mt-0.5 text-base font-bold text-slate-900">{rec.personName}</h3>
                    </div>
                    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      <span
                        className={`text-xs font-semibold ${
                          rec.status === 'paid'
                            ? 'text-emerald-700'
                            : isOverdue
                            ? 'text-rose-700'
                            : isDueSoon
                            ? 'text-amber-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {rec.status === 'paid'
                          ? 'Lunas'
                          : isOverdue
                          ? `Terlambat ${Math.abs(diff)} hari`
                          : isDueSoon
                          ? diff === 0
                            ? 'Jatuh tempo hari ini'
                            : `${diff} hari lagi`
                          : 'Belum lunas'}
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDelete(rec)}
                          aria-label={`Hapus ${rec.personName}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className={`mt-3 grid ${rec.type === 'debt' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-2 text-xs`}>
                    {rec.type === 'debt' && (
                      <>
                        <div>
                          <p className="text-slate-500">Nominal Cicilan</p>
                          <p className="font-semibold text-slate-900 num-tabular">
                            {formatRupiah(rec.monthlyInstallment || 0)}{' '}
                            <span className="text-[10px] text-slate-400 font-normal">
                              ({rec.tenorMonths || 12} bln)
                            </span>
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Total Pinjaman</p>
                          <p className="font-semibold text-slate-900 num-tabular">
                            {formatRupiah(rec.initialAmount)}
                          </p>
                        </div>
                      </>
                    )}
                    {rec.type === 'receivable' && (
                      <div>
                        <p className="text-slate-500">Nominal Awal</p>
                        <p className="font-semibold text-slate-900 num-tabular">
                          {formatRupiah(rec.initialAmount)}
                        </p>
                      </div>
                    )}
                    <div>
                      <p className="text-slate-500">Sudah Dibayar</p>
                      <p className="font-semibold text-emerald-700 num-tabular">
                        {formatRupiah(rec.paidAmount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">
                        {rec.type === 'debt' ? 'Sisa Pinjaman' : 'Sisa'}
                      </p>
                      <p className="font-bold text-rose-700 num-tabular">
                        {formatRupiah(rec.remainingAmount)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${
                        rec.status === 'paid' ? 'bg-emerald-600' : 'bg-teal-700'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  {rec.note && <p className="mt-2.5 text-xs text-slate-500">{rec.note}</p>}

                  {rec.status === 'unpaid' && (
                    <div className="mt-3.5 pt-3 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openPayModal(rec)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {rec.type === 'debt' ? 'Bayar Cicilan / Utang' : 'Catat Pelunasan Piutang'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Payment History */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white overflow-hidden h-fit">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-bold text-slate-900">
              Riwayat Pembayaran · {selectedDebt?.personName || '-'}
            </h2>
            <p className="text-xs text-slate-500">Semua cicilan dan pelunasan tercatat</p>
          </div>
          {loadingPayments ? (
            <div className="p-5 space-y-3">
              <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
            </div>
          ) : payments.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-500">
              <Clock className="mx-auto h-5 w-5 text-slate-300 mb-2" />
              Belum ada riwayat pembayaran untuk catatan ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {payments.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {formatRupiah(p.amount)}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatDateID(p.date)} · Rekening: {p.accountName}
                    </p>
                    {p.note && <p className="text-xs text-slate-500 mt-0.5">{p.note}</p>}
                  </div>
                  <span className="text-xs font-medium text-emerald-700">Dibayar</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Create Debt/Receivable Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h2 className="text-base font-bold text-slate-900">
                {formType === 'debt' ? 'Catat Utang (Kewajiban)' : 'Catat Piutang (Tagihan)'}
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setFormType('debt')}
                  className={`rounded-lg py-2 text-xs font-semibold ${
                    formType === 'debt' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Utang (Kewajiban)
                </button>
                <button
                  type="button"
                  onClick={() => setFormType('receivable')}
                  className={`rounded-lg py-2 text-xs font-semibold ${
                    formType === 'receivable' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Piutang (Tagihan)
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {formType === 'debt' ? 'Jenis Pinjaman' : 'Nama Orang / Pihak Terkait'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder={
                    formType === 'debt'
                      ? 'Contoh: KPR Rumah, Kredit Kendaraan, Pinjol'
                      : 'Contoh: Pak Ahmad / Koperasi'
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              {formType === 'debt' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tenor Pinjaman
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {[12, 18, 24].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => handleTenorChange(m)}
                          className={`rounded-xl py-2 text-xs font-semibold border transition-colors ${
                            tenorMonths === m
                              ? 'border-rose-700 bg-rose-50 text-rose-700'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          {m} Bulan
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Nominal Cicilan (Rp)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={monthlyInstallmentText}
                      onChange={(e) => handleInstallmentChange(e.target.value)}
                      placeholder="1.500.000"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm num-tabular font-semibold"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {formType === 'debt' ? 'Total Pinjaman (Rp)' : 'Nominal Awal (Rp)'}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={amountText}
                  onChange={(e) => {
                    const v = parseRupiahInput(e.target.value);
                    setAmountText(v > 0 ? formatNumberID(v) : '');
                  }}
                  placeholder="18.000.000"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm num-tabular font-semibold"
                />
                {formType === 'debt' && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Sisa pinjaman yang harus dibayar akan otomatis dihitung berdasarkan total pinjaman dan cicilan terbayar.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Tanggal Transaksi</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Jatuh Tempo</label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Keterangan</label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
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

      {/* Payment Modal */}
      {payModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <p className="text-xs text-slate-500">
                  {payModal.personName} · Sisa {formatRupiah(payModal.remainingAmount)}
                </p>
                <h2 className="text-base font-bold text-slate-900">
                  {payModal.type === 'debt' ? 'Catat Pembayaran Cicilan' : 'Catat Penerimaan Piutang'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPayModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handlePay} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Nominal Pembayaran (Rp)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={payAmountText}
                  onChange={(e) => {
                    const v = parseRupiahInput(e.target.value);
                    setPayAmountText(v > 0 ? formatNumberID(v) : '');
                  }}
                  placeholder="500.000"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm num-tabular font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Sumber Rekening / Dompet</label>
                <select
                  required
                  value={payAccountId}
                  onChange={(e) => setPayAccountId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatRupiah(acc.currentBalance)})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  Pembayaran akan otomatis mengurangi saldo rekening dan mengurangi sisa pinjaman.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Tanggal Pembayaran</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Catatan / Keterangan</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Contoh: Cicilan bulan ke-1"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayModal(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Pembayaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
