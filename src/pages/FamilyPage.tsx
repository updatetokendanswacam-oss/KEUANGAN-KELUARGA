import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  LogOut,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  UserMinus,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { EXPENSE_CATEGORY_GROUPS, RELATION_LABELS } from '../constants/categories';
import {
  createCustomCategory,
  createHousehold,
  deleteCustomCategory,
  leaveHousehold,
  removeMemberFromHousehold,
  rotateHouseholdInviteCode,
  updateHouseholdName,
  updateMemberPermissions,
  updateOwnMemberProfile,
} from '../services/financeService';
import { formatAppError, todayISO } from '../lib/format';
import type { HouseholdMember, RelationType } from '../types/finance';

export const FamilyPage: React.FC = () => {
  const {
    user,
    household,
    members,
    currentMember,
    accounts,
    transactions,
    budgets,
    savings,
    debts,
    customCategories,
    notify,
  } = useFinance();

  const [copied, setCopied] = useState(false);
  const [hhName, setHhName] = useState(household?.name || '');
  const [myName, setMyName] = useState(currentMember?.displayName || '');
  const [myRelation, setMyRelation] = useState<RelationType>(currentMember?.relation || 'suami');
  const [savingHh, setSavingHh] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [rotating, setRotating] = useState(false);

  const [newCatType, setNewCatType] = useState<'income' | 'expense'>('expense');
  const [newCatGroup, setNewCatGroup] = useState(EXPENSE_CATEGORY_GROUPS[0].group);
  const [newCatName, setNewCatName] = useState('');
  const [addingCat, setAddingCat] = useState(false);
  const [newHhName, setNewHhName] = useState('');
  const [creatingHh, setCreatingHh] = useState(false);

  const handleCreateNewHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingHh || !newHhName.trim() || !user) return;
    setCreatingHh(true);
    try {
      await createHousehold({
        user,
        householdName: newHhName.trim(),
        displayName: currentMember?.displayName || user.displayName || 'Anggota',
        relation: currentMember?.relation || 'suami',
        initialAccountName: 'Dompet Utama',
        initialAccountBalance: 0,
      });
      notify('success', 'Ruang keuangan keluarga baru berhasil dibuat.');
      setNewHhName('');
      window.location.reload();
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal membuat ruang keluarga baru.'));
    } finally {
      setCreatingHh(false);
    }
  };

  React.useEffect(() => {
    if (household?.name) setHhName(household.name);
  }, [household?.name]);

  React.useEffect(() => {
    if (currentMember) {
      setMyName(currentMember.displayName);
      setMyRelation(currentMember.relation);
    }
  }, [currentMember]);

  if (!user || !household || !currentMember) return null;

  const isOwner = household.ownerId === user.uid;
  const canManageMembers = isOwner || currentMember.canManageMembers;
  const canManageCategories = isOwner || currentMember.canManageCategories;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(household.inviteCode);
      setCopied(true);
      notify('success', 'Kode undangan keluarga berhasil disalin.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      notify('warning', `Salin manual kode undangan: ${household.inviteCode}`);
    }
  };

  const handleSaveHouseholdName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || savingHh || !hhName.trim()) return;
    setSavingHh(true);
    try {
      await updateHouseholdName(household.id, hhName.trim(), household.inviteCode);
      notify('success', 'Nama keluarga berhasil diperbarui.');
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal memperbarui nama keluarga.'));
    } finally {
      setSavingHh(false);
    }
  };

  const handleRotateCode = async () => {
    if (!isOwner || rotating) return;
    setRotating(true);
    try {
      await rotateHouseholdInviteCode(household, user.uid);
      notify('success', 'Kode undangan baru dibuat. Kode lama sudah dinonaktifkan.');
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal memperbarui kode undangan.'));
    } finally {
      setRotating(false);
    }
  };

  const handleSaveOwnProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile || !myName.trim()) return;
    setSavingProfile(true);
    try {
      await updateOwnMemberProfile(household.id, user.uid, myName.trim(), myRelation);
      notify('success', 'Profil anggota Anda berhasil diperbarui.');
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal memperbarui profil.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleTogglePerm = async (
    member: HouseholdMember,
    field:
      | 'canManageMembers'
      | 'canManageCategories'
      | 'canManageBudgets'
      | 'canEditTransactions'
      | 'canDeleteTransactions'
  ) => {
    if (!canManageMembers || member.role === 'owner') return;
    try {
      await updateMemberPermissions(household.id, member.uid, {
        relation: member.relation,
        role: member.role,
        canManageMembers: member.canManageMembers,
        canManageCategories: member.canManageCategories,
        canManageBudgets: member.canManageBudgets,
        canEditTransactions: member.canEditTransactions,
        canDeleteTransactions: member.canDeleteTransactions,
        [field]: !member[field],
      });
      notify('success', `Hak akses ${member.displayName} diperbarui.`);
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal memperbarui hak akses.'));
    }
  };

  const handleRemoveMember = async (member: HouseholdMember) => {
    if (!canManageMembers || member.role === 'owner') return;
    try {
      await removeMemberFromHousehold(household.id, member.uid);
      notify('success', `${member.displayName} dikeluarkan dari ruang keluarga.`);
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal mengeluarkan anggota.'));
    }
  };

  const handleLeave = async () => {
    if (isOwner) return;
    try {
      await leaveHousehold(household.id, user.uid);
      notify('success', 'Anda telah keluar dari ruang keluarga.');
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal keluar dari keluarga.'));
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageCategories || addingCat || !newCatName.trim()) return;
    setAddingCat(true);
    try {
      await createCustomCategory({
        householdId: household.id,
        type: newCatType,
        group: newCatType === 'income' ? 'Pemasukan' : newCatGroup,
        name: newCatName.trim(),
        userId: user.uid,
      });
      setNewCatName('');
      notify('success', 'Kategori tambahan berhasil disimpan.');
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal menambah kategori.'));
    } finally {
      setAddingCat(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      await deleteCustomCategory(household.id, id);
      notify('success', 'Kategori tambahan dihapus.');
    } catch (err) {
      notify('error', formatAppError(err, 'Gagal menghapus kategori.'));
    }
  };

  const handleDownloadBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      household: { id: household.id, name: household.name, currency: household.currency },
      members: members.map((m) => ({
        displayName: m.displayName,
        relation: m.relation,
        role: m.role,
      })),
      accounts,
      transactions: transactions.filter((t) => !t._offlineQueued),
      budgets,
      savings,
      debts,
      customCategories,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup-keuangan-${household.name.toLowerCase().replace(/\s+/g, '-')}-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('success', 'Cadangan (backup) data JSON berhasil diunduh.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Anggota Keluarga & Pengaturan</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Kelola akses akun suami, istri, anggota keluarga tambahan, kategori kustom, dan backup data
        </p>
      </div>

      {/* Household Identity & Invite Code */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Ruang Keuangan Keluarga</h2>
            <p className="text-xs text-slate-500">
              Bagikan kode undangan ke suami/istri agar mereka dapat masuk dengan akun Google atau email masing-masing ke ruang data yang sama.
            </p>
          </div>

          <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4">
            <p className="text-xs font-medium text-teal-900">Kode Undangan Keluarga</p>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-lg font-bold font-mono tracking-wider text-teal-950">
                {household.inviteCode}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Disalin' : 'Salin Kode'}
                </button>
                {isOwner && (
                  <button
                    type="button"
                    disabled={rotating}
                    onClick={handleRotateCode}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700/20 bg-white px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${rotating ? 'animate-spin' : ''}`} />
                    Ganti Kode
                  </button>
                )}
              </div>
            </div>
          </div>

          {isOwner && (
            <form onSubmit={handleSaveHouseholdName} className="flex gap-2">
              <input
                type="text"
                maxLength={100}
                value={hhName}
                onChange={(e) => setHhName(e.target.value)}
                className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={savingHh}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                {savingHh ? 'Menyimpan...' : 'Simpan Nama'}
              </button>
            </form>
          )}
        </div>

        {/* Own Profile */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Profil Pencatat Anda</h2>
            <p className="text-xs text-slate-500">
              Nama ini akan muncul pada setiap transaksi yang Anda catat atau ubah.
            </p>
          </div>
          <form onSubmit={handleSaveOwnProfile} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Nama Tampilan</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={myName}
                  onChange={(e) => setMyName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Peran Keluarga</label>
                <select
                  value={myRelation}
                  onChange={(e) => setMyRelation(e.target.value as RelationType)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                >
                  {(Object.keys(RELATION_LABELS) as RelationType[]).map((k) => (
                    <option key={k} value={k}>
                      {RELATION_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-center justify-between pt-1">
              <p className="text-xs text-slate-500">{user.email}</p>
              <button
                type="submit"
                disabled={savingProfile}
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                {savingProfile ? 'Menyimpan...' : 'Perbarui Profil'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Ruang Keuangan Keluarga Baru */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Ruang Keuangan Keluarga Baru</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Buat ruang keuangan keluarga baru yang terpisah dengan rekening dan catatan tersendiri.
          </p>
        </div>
        <form onSubmit={handleCreateNewHousehold} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            required
            maxLength={100}
            value={newHhName}
            onChange={(e) => setNewHhName(e.target.value)}
            placeholder="Nama keluarga baru (contoh: Keluarga Besar Budi)..."
            className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs"
          />
          <button
            type="submit"
            disabled={creatingHh}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            {creatingHh ? 'Membuat...' : 'Buat Ruang Keluarga Baru'}
          </button>
        </form>
      </div>

      {/* Members & RBAC Permissions Matrix */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-teal-700" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Daftar Anggota & Pengaturan Hak Akses ({members.length})
              </h2>
              <p className="text-xs text-slate-500">
                Pemilik keluarga dapat mengatur hak kelola anggota, kategori, anggaran, edit, dan hapus transaksi
              </p>
            </div>
          </div>
          {!isOwner && (
            <button
              type="button"
              onClick={handleLeave}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar Keluarga
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100">
          {members.map((m) => {
            const isMemberOwner = m.role === 'owner';
            return (
              <div key={m.uid} className="p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {m.displayName} {m.uid === user.uid ? '(Anda)' : ''}
                  </p>
                  <p className="text-xs text-slate-500">
                    {RELATION_LABELS[m.relation]} · {isMemberOwner ? 'Pemilik Keluarga (Akses Penuh)' : 'Anggota Keluarga'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {(
                    [
                      { key: 'canEditTransactions', label: 'Edit Transaksi' },
                      { key: 'canDeleteTransactions', label: 'Hapus Transaksi' },
                      { key: 'canManageBudgets', label: 'Kelola Anggaran' },
                      { key: 'canManageCategories', label: 'Kelola Kategori' },
                      { key: 'canManageMembers', label: 'Kelola Anggota' },
                    ] as const
                  ).map((perm) => (
                    <label
                      key={perm.key}
                      className={`inline-flex items-center gap-1.5 text-xs ${
                        canManageMembers && !isMemberOwner
                          ? 'text-slate-800 cursor-pointer'
                          : 'text-slate-500'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isMemberOwner || m[perm.key]}
                        disabled={!canManageMembers || isMemberOwner}
                        onChange={() => handleTogglePerm(m, perm.key)}
                        className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                      <span>{perm.label}</span>
                    </label>
                  ))}

                  {canManageMembers && !isMemberOwner && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      Hapus
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Custom Categories & Backup */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Kategori Kustom Keluarga</h2>
            <p className="text-xs text-slate-500">
              Seluruh kategori standar pemasukan & pengeluaran sudah tersedia otomatis. Tambahkan kategori khusus di sini bila diperlukan.
            </p>
          </div>

          {canManageCategories && (
            <form onSubmit={handleAddCategory} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <select
                value={newCatType}
                onChange={(e) => setNewCatType(e.target.value as 'income' | 'expense')}
                className="sm:col-span-3 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="expense">Pengeluaran</option>
                <option value="income">Pemasukan</option>
              </select>
              {newCatType === 'expense' && (
                <select
                  value={newCatGroup}
                  onChange={(e) => setNewCatGroup(e.target.value)}
                  className="sm:col-span-4 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {EXPENSE_CATEGORY_GROUPS.map((g) => (
                    <option key={g.group} value={g.group}>
                      {g.group}
                    </option>
                  ))}
                </select>
              )}
              <input
                type="text"
                maxLength={60}
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Nama kategori baru..."
                className={`${
                  newCatType === 'expense' ? 'sm:col-span-3' : 'sm:col-span-7'
                } rounded-xl border border-slate-300 px-3 py-2 text-xs`}
              />
              <button
                type="submit"
                disabled={addingCat}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah
              </button>
            </form>
          )}

          {customCategories.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada kategori tambahan.</p>
          ) : (
            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {customCategories.map((c) => (
                <div key={c.id} className="flex items-center justify-between py-2.5 text-xs">
                  <span>
                    <strong className="text-slate-900">{c.name}</strong> ·{' '}
                    <span className="text-slate-500">
                      {c.type === 'income' ? 'Pemasukan' : `Pengeluaran (${c.group})`}
                    </span>
                  </span>
                  {canManageCategories && (
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(c.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Cadangan Data Keluarga (Backup)</h2>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Unduh seluruh data rekening, transaksi, anggaran, tabungan, dan utang-piutang dalam format JSON sebagai arsip pribadi di perangkat Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 min-h-[44px]"
          >
            <Download className="h-4 w-4 text-teal-700" />
            Unduh Backup JSON ({transactions.length} Transaksi)
          </button>
        </div>
      </div>
    </div>
  );
};
