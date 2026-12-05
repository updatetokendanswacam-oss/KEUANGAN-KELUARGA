import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
  User as UserIcon,
  Users,
  Wallet,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { firebaseAuthDomain, firebaseProjectId } from '../firebase';
import { createHousehold, joinHouseholdByInviteCode } from '../services/financeService';
import { RELATION_LABELS } from '../constants/categories';
import { formatAppError, formatNumberID, parseRupiahInput } from '../lib/format';
import type { RelationType } from '../types/finance';
import { PWAInstallButton } from './PWAInstallButton';

export const AuthOnboarding: React.FC = () => {
  const {
    user,
    profile,
    signingIn,
    authError,
    authErrorCode,
    clearAuthError,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    signInWithGoogle,
    logout,
    notify,
  } = useFinance();
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [registerNameInput, setRegisterNameInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetSentMsg, setResetSentMsg] = useState('');
  const [sendingReset, setSendingReset] = useState(false);

  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [householdName, setHouseholdName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [displayName, setDisplayName] = useState(
    profile?.displayName || user?.displayName || user?.email?.split('@')[0] || ''
  );
  const [relation, setRelation] = useState<RelationType>('suami');
  const [initialAccountName, setInitialAccountName] = useState('Dompet Utama');
  const [initialBalanceText, setInitialBalanceText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedDomain, setCopiedDomain] = useState(false);

  const { isInAppBrowser, isInIframe, currentHostname, preferRedirectByDefault } = useMemo(() => {
    if (typeof window === 'undefined') {
      return {
        isInAppBrowser: false,
        isInIframe: false,
        isMobile: false,
        currentHostname: '',
        preferRedirectByDefault: false,
      };
    }
    const ua = navigator.userAgent || '';
    const webview = /FBAN|FBAV|Instagram|Line\/|TikTok|WhatsApp|wv\)/i.test(ua);
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    let iframe = false;
    try {
      iframe = window.self !== window.top;
    } catch {
      iframe = true;
    }
    const hostname = window.location.hostname;
    const sameOriginAuth = firebaseAuthDomain === hostname;
    return {
      isInAppBrowser: webview,
      isInIframe: iframe,
      isMobile: mobile,
      currentHostname: hostname,
      preferRedirectByDefault: sameOriginAuth && mobile && !iframe,
    };
  }, []);

  const handleCopyHostname = async () => {
    if (!currentHostname) return;
    try {
      await navigator.clipboard.writeText(currentHostname);
      setCopiedDomain(true);
      window.setTimeout(() => setCopiedDomain(false), 2500);
    } catch {
      // Clipboard unavailable
    }
  };

  React.useEffect(() => {
    const fallbackName = profile?.displayName || user?.displayName || user?.email?.split('@')[0] || '';
    if (!displayName && fallbackName) {
      setDisplayName(fallbackName);
    }
  }, [profile?.displayName, user?.displayName, user?.email, displayName]);

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="w-full border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
            <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <img
                src="/assets/aistudio/Keuangan_Rumah_Tangga_App_Icon_af97f48a.png"
                alt="Logo Keuangan Rumah Tangga"
                referrerPolicy="no-referrer"
                className="h-10 w-10 rounded-xl object-contain"
              />
              <span className="text-base font-bold tracking-tight text-slate-900">
                Keuangan Rumah Tangga
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <PWAInstallButton compact />
            </div>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-8 lg:p-10">
              <div>
                <p className="text-xs font-semibold text-teal-700">
                  Buku Kas Keluarga · Sinkronisasi Realtime
                </p>
                <h1 className="mt-3 text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance leading-tight">
                  Kelola pemasukan dan pengeluaran rumah tangga dalam satu ruang bersama.
                </h1>
                <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                  Catat transaksi harian, atur anggaran bulanan, pantau tabungan, kelola utang-piutang,
                  dan cetak laporan keuangan keluarga. Semua perubahan tersimpan permanen di cloud dan
                  langsung tampil di perangkat suami, istri, maupun anggota keluarga lainnya.
                </p>
              </div>

              <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-5 border-t border-slate-100 pt-6">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Users className="h-4 w-4 text-teal-700 shrink-0" />
                    <span>Akun Terpisah</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                    Suami dan istri masuk dengan akun masing-masing dalam satu ruang keluarga.
                  </p>
                </div>
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Wallet className="h-4 w-4 text-teal-700 shrink-0" />
                    <span>Saldo Akurat</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                    Pembaruan saldo rekening dan transfer antar-dompet otomatis tanpa pencatatan ganda.
                  </p>
                </div>
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0" />
                    <span>Siap PWA</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                    Dapat diinstal di HP Android, iPhone, dan komputer dengan antrean offline aman.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-7 sm:p-8">
              <h2 className="text-xl font-bold text-slate-900">Masuk ke Akun Keluarga</h2>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Ketik alamat Gmail dan kata sandi Anda untuk langsung masuk atau membuat akun baru.
              </p>

              <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setResetSentMsg('');
                    clearAuthError();
                  }}
                  className={`rounded-lg py-2 text-xs sm:text-sm font-semibold transition-colors ${
                    authTab === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Masuk
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setResetSentMsg('');
                    clearAuthError();
                  }}
                  className={`rounded-lg py-2 text-xs sm:text-sm font-semibold transition-colors ${
                    authTab === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Daftar Akun
                </button>
              </div>

              {resetSentMsg && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950 leading-relaxed">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
                  <p>{resetSentMsg}</p>
                </div>
              )}

              {authError && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 leading-relaxed">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-700 mt-0.5" />
                  <div className="flex-1 space-y-2">
                    <p>{authError}</p>
                    {authErrorCode === 'auth/operation-not-allowed' && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={signingIn}
                          onClick={() => signInWithGoogle(preferRedirectByDefault, emailInput)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                        >
                          <span>
                            Masuk dengan Google{emailInput.trim() ? ` (${emailInput.trim()})` : ''}
                          </span>
                        </button>
                        {firebaseProjectId && (
                          <a
                            href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-900 hover:bg-rose-100/60"
                          >
                            <span>Aktifkan di Firebase Console</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    )}
                    {authErrorCode === 'auth/unauthorized-domain' && currentHostname && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={handleCopyHostname}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-900 hover:bg-rose-100/60"
                        >
                          {copiedDomain ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-700" />
                              <span>Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Salin {currentHostname}</span>
                            </>
                          )}
                        </button>
                        {firebaseProjectId && (
                          <a
                            href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-800"
                          >
                            <span>Buka Firebase Console</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={clearAuthError}
                      className="block font-semibold underline"
                    >
                      Tutup pesan
                    </button>
                  </div>
                </div>
              )}

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setResetSentMsg('');
                  if (authTab === 'login') {
                    await signInWithEmail(emailInput, passwordInput);
                  } else {
                    await registerWithEmail(emailInput, passwordInput, registerNameInput);
                  }
                }}
                className="mt-4 space-y-3.5"
              >
                {authTab === 'register' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Nama Lengkap
                    </label>
                    <div className="relative mt-1">
                      <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        maxLength={80}
                        autoComplete="name"
                        value={registerNameInput}
                        onChange={(e) => setRegisterNameInput(e.target.value)}
                        placeholder="Contoh: Budi Santoso"
                        className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Alamat Gmail / Email
                  </label>
                  <div className="relative mt-1">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      inputMode="email"
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        if (authError) clearAuthError();
                      }}
                      placeholder="nama@gmail.com"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Kata Sandi
                    </label>
                    {authTab === 'login' && (
                      <button
                        type="button"
                        disabled={sendingReset}
                        onClick={async () => {
                          setSendingReset(true);
                          setResetSentMsg('');
                          const ok = await sendPasswordReset(emailInput);
                          if (ok) {
                            setResetSentMsg(
                              `Tautan atur ulang kata sandi sudah dikirim ke ${emailInput.trim().toLowerCase()}. Periksa kotak masuk atau folder Spam Gmail Anda.`
                            );
                          }
                          setSendingReset(false);
                        }}
                        className="text-[11px] font-medium text-teal-700 hover:underline disabled:opacity-60"
                      >
                        {sendingReset ? 'Mengirim...' : 'Lupa kata sandi?'}
                      </button>
                    )}
                  </div>
                  <div className="relative mt-1">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                      value={passwordInput}
                      onChange={(e) => {
                        setPasswordInput(e.target.value);
                        if (authError) clearAuthError();
                      }}
                      placeholder={authTab === 'register' ? 'Minimal 6 karakter' : 'Masukkan kata sandi'}
                      className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-10 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={signingIn}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-70 transition-colors min-h-[46px]"
                >
                  {signingIn ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                      <span>{authTab === 'login' ? 'Sedang masuk...' : 'Mendaftarkan akun...'}</span>
                    </>
                  ) : (
                    <span>{authTab === 'login' ? 'Masuk ke Akun Keluarga' : 'Daftar & Masuk'}</span>
                  )}
                </button>
              </form>

              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[11px] font-medium text-slate-400">atau</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              {isInAppBrowser && (
                <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 leading-relaxed">
                  Gunakan form Gmail &amp; kata sandi di atas agar langsung masuk tanpa kendala di browser dalam aplikasi.
                </div>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={() => signInWithGoogle(preferRedirectByDefault, emailInput)}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-70 transition-colors min-h-[44px]"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.24-.92 2.29-1.96 2.99v2.48h3.17c1.86-1.71 2.93-4.23 2.93-7.21 0-.42-.04-.83-.23-1.24z"
                  />
                  <path
                    fill="#34A853"
                    d="M12.17 21.5c2.65 0 4.88-.88 6.51-2.38l-3.17-2.48c-.88.59-2 .94-3.34.94-2.57 0-4.74-1.73-5.52-4.06H3.38v2.56c1.62 3.22 4.95 5.42 8.79 5.42z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M6.65 13.52a5.88 5.88 0 0 1 0-3.78V7.18H3.38a9.82 9.82 0 0 0 0 8.9l3.27-2.56z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12.17 5.68c1.44 0 2.74.5 3.76 1.47l2.82-2.82C17.04 2.74 14.81 1.76 12.17 1.76c-3.84 0-7.17 2.2-8.79 5.42l3.27 2.56c.78-2.33 2.95-4.06 5.52-4.06z"
                  />
                </svg>
                <span>Lanjutkan dengan Google</span>
              </button>

              {!isInIframe && (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => signInWithGoogle(!preferRedirectByDefault, emailInput)}
                  className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-medium text-slate-500 hover:text-teal-700 disabled:opacity-60 transition-colors"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>
                    {preferRedirectByDefault
                      ? 'Masuk lewat pop-up Google'
                      : 'Alihkan langsung ke halaman Google'}
                  </span>
                </button>
              )}

              <div className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500 space-y-1">
                <p>Data tersimpan permanen di Cloud Firestore dan terisolasi per keluarga.</p>
                <p>Akun dienkripsi langsung oleh Firebase Authentication.</p>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Signed in, but hasn't created or joined a Household yet
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');
    if (!householdName.trim()) {
      setErrorMsg('Masukkan nama keluarga, misalnya "Keluarga Budi & Sari".');
      return;
    }
    if (!displayName.trim()) {
      setErrorMsg('Masukkan nama Anda agar tercatat pada setiap transaksi.');
      return;
    }
    setSubmitting(true);
    try {
      await createHousehold({
        user,
        householdName,
        displayName,
        relation,
        initialAccountName,
        initialAccountBalance: parseRupiahInput(initialBalanceText),
      });
      notify('success', 'Ruang keuangan keluarga berhasil dibuat.');
    } catch (err) {
      setErrorMsg(formatAppError(err, 'Gagal membuat ruang keluarga.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');
    if (!inviteCode.trim()) {
      setErrorMsg('Masukkan kode undangan keluarga dari suami/istri Anda.');
      return;
    }
    if (!displayName.trim()) {
      setErrorMsg('Masukkan nama tampilan Anda.');
      return;
    }
    setSubmitting(true);
    try {
      await joinHouseholdByInviteCode({
        user,
        inviteCode,
        displayName,
        relation,
      });
      notify('success', 'Berhasil bergabung ke ruang keuangan keluarga.');
    } catch (err) {
      setErrorMsg(formatAppError(err, 'Kode undangan tidak valid atau gagal bergabung.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/aistudio/Keuangan_Rumah_Tangga_App_Icon_af97f48a.png"
              alt="Logo Keuangan Rumah Tangga"
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-xl object-contain"
            />
            <span className="text-base font-bold text-slate-900">Keuangan Rumah Tangga</span>
          </div>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <p className="text-xs text-slate-500">
            Masuk sebagai {user.email}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Siapkan Ruang Keuangan Keluarga
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Buat ruang keluarga baru jika Anda yang pertama mendaftar, atau gabung menggunakan kode undangan pasangan.
          </p>

          <div className="mt-6 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setErrorMsg('');
              }}
              className={`rounded-lg py-2.5 text-sm font-medium transition-colors ${
                mode === 'create'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Buat Keluarga Baru
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('join');
                setErrorMsg('');
              }}
              className={`rounded-lg py-2.5 text-sm font-medium transition-colors ${
                mode === 'join'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Gabung Kode Undangan
            </button>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {errorMsg}
            </div>
          )}

          {mode === 'create' ? (
            <form onSubmit={handleCreate} className="mt-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Nama Keluarga / Rumah Tangga
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={householdName}
                  onChange={(e) => setHouseholdName(e.target.value)}
                  placeholder="Contoh: Keluarga Hendra & Rina"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Nama Anda
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Nama pencatat"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Peran dalam Keluarga
                  </label>
                  <select
                    value={relation}
                    onChange={(e) => setRelation(e.target.value as RelationType)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  >
                    {(Object.keys(RELATION_LABELS) as RelationType[]).map((key) => (
                      <option key={key} value={key}>
                        {RELATION_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <p className="text-xs font-medium text-slate-500 mb-3">
                  Sumber Dana Pertama (Opsional — dapat ditambah lagi nanti)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Nama Dompet / Rekening
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={initialAccountName}
                      onChange={(e) => setInitialAccountName(e.target.value)}
                      placeholder="Dompet Tunai / BCA"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Saldo Awal (Rp)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={initialBalanceText}
                      onChange={(e) => {
                        const num = parseRupiahInput(e.target.value);
                        setInitialBalanceText(num > 0 ? formatNumberID(num) : '');
                      }}
                      placeholder="0"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm num-tabular text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-teal-700 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors min-h-[46px]"
              >
                {submitting ? 'Membuat Ruang Keluarga...' : 'Buat Ruang Keuangan Keluarga'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoin} className="mt-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Kode Undangan Keluarga
                </label>
                <div className="relative mt-1.5">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    maxLength={24}
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="KLRG-XXXX-XXXX"
                    className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 text-sm font-mono uppercase tracking-wider text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Nama Anda
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Nama pencatat"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Peran dalam Keluarga
                  </label>
                  <select
                    value={relation}
                    onChange={(e) => setRelation(e.target.value as RelationType)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  >
                    {(Object.keys(RELATION_LABELS) as RelationType[]).map((key) => (
                      <option key={key} value={key}>
                        {RELATION_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-teal-700 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors min-h-[46px]"
              >
                {submitting ? 'Memverifikasi Kode...' : 'Gabung ke Keluarga'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
