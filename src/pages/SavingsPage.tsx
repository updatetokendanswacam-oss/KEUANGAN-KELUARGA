import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { SAVING_TEMPLATES } from '../constants/categories';
import {
  formatAppError,
  formatDateID,
  formatNumberID,
  formatRupiah,
  parseRupiahInput,
  todayISO,
} from '../lib/format';
import {
  createSavingGoal,
  deleteSavingGoal,
  fetchSavingEntries,
  recordSavingEntryAtomic,
  updateSavingGoalDetails,
} from '../services/financeService';
import type { SavingEntry, SavingEntryType, SavingGoal } from '../types/finance';

export const SavingsPage: React.FC = () => {
  const { user, household, currentMember, accounts, savings, notify } = useFinance();

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingGoal | null>(null);
  const [name, setName] = useState('');
  const [targetText, setTargetText] = useState('');
  const [startDate, setStartDate] = useState(todayISO());
  const [targetDate, setTargetDate] = useState('');
  const [note, setNote] = useState('');

  const [entryModal, setEntryModal] = useState<{
    goal: SavingGoal;
    type: SavingEntryType;
  } | null>(null);
  const [entryAmountText, setEntryAmountText] = useState('');
  const [entryDate, setEntryDate] = useState(todayISO());
  const [entryAccountId, setEntryAccountId] = useState('');
  const [entryNote, setEntryNote] = useState('');

  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [entries, setEntries] = useState<SavingEntry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const selectedGoal = useMemo(
    () => savings.find((s) => s.id === selectedGoalId) || savings[0] || null,
    [savings, selectedGoalId]
  );

  useEffect(() => {
    if (!household || !selectedGoal) {
      setEntries([]);
      return;
    }
    let active = true;
    setLoadingEntries(true);
    fetchSavingEntries(household.id, selectedGoal.id)
      .then((list) => {
        if (active) setEntries(list);
      })
      .catch(() => {
        if (active) setEntries([]);
      })
      .finally(() => {
        if (active) setLoadingEntries(false);
      });
    return () => {
      active = false;
    };
  }, [household, selectedGoal?.id, selectedGoal?.currentAmount]);

  const totals = useMemo(() => {
    const collected = savings.reduce((s, g) => s + g.currentAmount, 0);
    const target = savings.reduce((s, g) => s + g.targetAmount, 0);
    const pct = target > 0 ? Math.round((collected / target) * 100) : 0;
    return { collected, target, pct };
  }, [savings]);

  const canEdit = currentMember?.role === 'owner' || currentMember?.canEditTransactions;
  const canDelete = currentMember?.role === 'owner' || currentMember?.canDeleteTransactions;

  const openCreateGoal = (template?: string) => {
    setEditingGoal(null);
    setName(template || '');
    setTargetText('');
    setStartDate(todayISO());
    const nextYear = new Date();
    nextYear.setFullYear(nextYear.getFullYear() + 1);
    setTargetDate(nextYear.toISOString().slice(0, 10));
    setNote('');
    setGoalModalOpen(true);
  };

  const openEditGoal = (g: SavingGoal) => {
    setEditingGoal(g);
    setName(g.name);
    setTargetText(formatNumberID(g.targetAmount));
    setStartDate(g.startDate);
    setTargetDate(g.targetDate);
    setNote(g.note || '');
    setGoalModalOpen(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !user || !household) return;
    const target = parseRupiahInput(targetText);
    if (!name.trim() || target <= 0) {
      notify('error', 'Isi nama tabungan dan target nominal lebih dari Rp 0.');
      return;
    }
    setSubmitting(true);
    try {
      if (editingGoal) {
        await updateSavingGoalDetails({
          householdId: household.id,
          savingId: editingGoal.id,
          name: name.trim(),
          targetAmount: target,
          startDate,
          targetDate: targetDate || startDate,
          note: note.trim(),
        });
        notify('success', 'Target tabungan diperbarui.');
      } else {
        await createSavingGoal({
          householdId: household.id,
          name: name.trim(),
          targetAmount: target,
          startDate,
          targetDate: targetDate || startDate,
          note: note.trim(),
          userId: user.uid,
          userName: currentMember?.displayName || user.displayName || 'Anggota',
        });
        notify('success', 'Target tabungan baru berhasil dibuat.');
      }
      setGoalModalOpen(false);
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal menyimpan target tabungan.'));
    } finally {
      setSubmitting(false);
    }
  };

  const openEntryModal = (goal: SavingGoal, type: SavingEntryType) => {
    setEntryModal({ goal, type });
    setEntryAmountText('');
    setEntryDate(todayISO());
    setEntryAccountId(accounts[0]?.id || '');
    setEntryNote('');
  };

  const handleRecordEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !user || !household || !entryModal) return;
    const amount = parseRupiahInput(entryAmountText);
    if (amount <= 0) {
      notify('error', 'Masukkan nominal lebih dari Rp 0.');
      return;
    }
    setSubmitting(true);
    try {
      const acc = accounts.find((a) => a.id === entryAccountId);
      await recordSavingEntryAtomic({
        householdId: household.id,
        savingId: entryModal.goal.id,
        type: entryModal.type,
        amount,
        date: entryDate,
        accountId: acc?.id || '',
        accountName: acc?.name || '',
        note: entryNote.trim(),
        userId: user.uid,
        userName: currentMember?.displayName || user.displayName || 'Anggota',
      });
      notify(
        'success',
        entryModal.type === 'deposit'
          ? 'Setoran tabungan berhasil dicatat.'
          : 'Penarikan tabungan berhasil dicatat.'
      );
      setEntryModal(null);
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal mencatat transaksi tabungan.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteGoal = async (goal: SavingGoal) => {
    if (!household) return;
    try {
      await deleteSavingGoal(household.id, goal.id);
      notify('success', `Target "${goal.name}" dihapus.`);
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal menghapus tabungan.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Tabungan & Target Keuangan</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pantau dana darurat, tabungan rumah, pendidikan, liburan, beserta riwayat setoran & penarikan
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreateGoal()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap min-h-[44px]"
        >
          <Plus className="h-4 w-4" />
          Target Tabungan Baru
        </button>
      </div>

      {/* Summary Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <p className="text-xs text-slate-500">Total Saldo Tabungan Terkumpul</p>
          <p className="mt-1 text-2xl font-bold text-teal-800 num-tabular">
            {formatRupiah(totals.collected)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Total Target Gabungan</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 num-tabular">
            {formatRupiah(totals.target)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Pencapaian Keseluruhan</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 num-tabular">{totals.pct}%</p>
        </div>
      </div>

      {/* Quick Templates */}
      {savings.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <p className="text-sm font-semibold text-slate-900">Mulai dari Template Target Populer</p>
          <p className="mt-1 text-xs text-slate-500">
            Pilih salah satu jenis tabungan keluarga di bawah untuk mengisi nama target secara cepat.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {SAVING_TEMPLATES.map((tpl) => (
              <button
                key={tpl}
                type="button"
                onClick={() => openCreateGoal(tpl)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-800 hover:border-teal-600 hover:bg-teal-50 hover:text-teal-900 transition-colors"
              >
                + {tpl}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Savings Grid + History */}
      {savings.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            {savings.map((goal) => {
              const pct = Math.min(100, Math.round((goal.currentAmount / goal.targetAmount) * 100));
              const isSelected = selectedGoal?.id === goal.id;
              return (
                <div
                  key={goal.id}
                  onClick={() => setSelectedGoalId(goal.id)}
                  className={`rounded-2xl border p-5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-teal-700 bg-teal-50/30'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">
                        Mulai {formatDateID(goal.startDate)} · Target {formatDateID(goal.targetDate)}
                        {goal.status === 'completed' ? ' · Tercapai' : ''}
                      </p>
                      <h3 className="mt-0.5 text-base font-bold text-slate-900">{goal.name}</h3>
                    </div>
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      {canEdit && (currentMember?.role === 'owner' || goal.status === 'active') && (
                        <button
                          type="button"
                          onClick={() => openEditGoal(goal)}
                          aria-label={`Edit ${goal.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteGoal(goal)}
                          aria-label={`Hapus ${goal.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex items-baseline justify-between gap-2">
                    <p className="text-lg font-bold text-teal-800 num-tabular">
                      {formatRupiah(goal.currentAmount)}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        / {formatRupiah(goal.targetAmount)}
                      </span>
                    </p>
                    <span className="text-sm font-bold text-slate-900 num-tabular">{pct}%</span>
                  </div>

                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${
                        goal.status === 'completed' ? 'bg-emerald-600' : 'bg-teal-700'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  {goal.note && <p className="mt-2 text-xs text-slate-500">{goal.note}</p>}

                  <div
                    className="mt-4 flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {goal.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => openEntryModal(goal, 'deposit')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        <ArrowDownCircle className="h-3.5 w-3.5" />
                        Setor Tabungan
                      </button>
                    )}
                    {goal.currentAmount > 0 && goal.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => openEntryModal(goal, 'withdraw')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <ArrowUpCircle className="h-3.5 w-3.5" />
                        Tarik Dana
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Savings Transaction History Panel */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white overflow-hidden h-fit">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="text-sm font-bold text-slate-900">
                Riwayat Transaksi · {selectedGoal?.name || '-'}
              </h2>
              <p className="text-xs text-slate-500">Setoran dan penarikan pada target ini</p>
            </div>
            {loadingEntries ? (
              <div className="p-5 space-y-3">
                <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
                <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
              </div>
            ) : entries.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-slate-500">
                Belum ada riwayat setoran atau penarikan pada target ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {entries.map((ent) => (
                  <div key={ent.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {ent.type === 'deposit' ? 'Setoran Tabungan' : 'Penarikan Tabungan'}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {formatDateID(ent.date)}
                        {ent.accountName ? ` · ${ent.accountName}` : ''} · {ent.createdByName}
                      </p>
                      {ent.note && <p className="text-xs text-slate-500 mt-0.5">{ent.note}</p>}
                    </div>
                    <p
                      className={`text-sm font-semibold num-tabular shrink-0 ${
                        ent.type === 'deposit' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {ent.type === 'deposit' ? '+ ' : '- '}
                      {formatRupiah(ent.amount)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Goal Create/Edit Modal */}
      {goalModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h2 className="text-base font-bold text-slate-900">
                {editingGoal ? 'Edit Target Tabungan' : 'Buat Target Tabungan'}
              </h2>
              <button
                type="button"
                onClick={() => setGoalModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveGoal} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Nama Tabungan</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Dana darurat, Tabungan pendidikan anak"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Target Nominal (Rp)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={targetText}
                  onChange={(e) => {
                    const v = parseRupiahInput(e.target.value);
                    setTargetText(v > 0 ? formatNumberID(v) : '');
                  }}
                  placeholder="Contoh: 50.000.000"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm num-tabular font-semibold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Tanggal Mulai</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Target Tercapai</label>
                  <input
                    type="date"
                    required
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Catatan (Opsional)</label>
                <input
                  type="text"
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setGoalModalOpen(false)}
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

      {/* Deposit / Withdraw Modal */}
      {entryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <p className="text-xs text-slate-500">{entryModal.goal.name}</p>
                <h2 className="text-base font-bold text-slate-900">
                  {entryModal.type === 'deposit' ? 'Setor ke Tabungan' : 'Tarik dari Tabungan'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEntryModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleRecordEntry} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Nominal (Rp)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={entryAmountText}
                    onChange={(e) => {
                      const v = parseRupiahInput(e.target.value);
                      setEntryAmountText(v > 0 ? formatNumberID(v) : '');
                    }}
                    placeholder="500.000"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm num-tabular font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Hubungkan dengan Rekening / Dompet (Opsional)
                </label>
                <select
                  value={entryAccountId}
                  onChange={(e) => setEntryAccountId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                >
                  <option value="">Tidak mengubah saldo rekening</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatRupiah(a.currentBalance)})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  {entryModal.type === 'deposit'
                    ? 'Jika dipilih, saldo rekening akan otomatis dikurangi sebesar setoran.'
                    : 'Jika dipilih, saldo rekening akan otomatis bertambah sebesar penarikan.'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Keterangan</label>
                <input
                  type="text"
                  maxLength={300}
                  value={entryNote}
                  onChange={(e) => setEntryNote(e.target.value)}
                  placeholder="Contoh: Sisihan gaji bulan ini"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEntryModal(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {submitting ? 'Memproses...' : 'Konfirmasi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
