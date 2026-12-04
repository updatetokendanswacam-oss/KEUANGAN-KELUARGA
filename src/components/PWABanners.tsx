import React from 'react';
import { RefreshCw, WifiOff, CloudUpload, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface PWABannersProps {
  pendingOfflineCount: number;
  isSyncingOffline: boolean;
  onRetrySync: () => void;
}

export const PWABanners: React.FC<PWABannersProps> = ({
  pendingOfflineCount,
  isSyncingOffline,
  onRetrySync,
}) => {
  const isOnline = useOnlineStatus();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.error('SW registration error:', error);
    },
  });

  if (!needRefresh && isOnline && pendingOfflineCount === 0) {
    return null;
  }

  return (
    <div className="no-print space-y-2 mb-4">
      {!isOnline && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <div className="flex items-center gap-2.5">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong>Mode Offline</strong> — Menampilkan data tersimpan terakhir. Transaksi baru
              akan masuk antrean dan disinkronkan otomatis saat internet kembali.
            </span>
          </div>
        </div>
      )}

      {isOnline && pendingOfflineCount > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-950"
        >
          <div className="flex items-center gap-2.5">
            <CloudUpload className="h-4 w-4 shrink-0 text-teal-700" />
            <span>
              {isSyncingOffline
                ? `Menyinkronkan ${pendingOfflineCount} transaksi tertunda ke server...`
                : `${pendingOfflineCount} transaksi menunggu sinkronisasi ke database cloud.`}
            </span>
          </div>
          {!isSyncingOffline && (
            <button
              type="button"
              onClick={onRetrySync}
              className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
            >
              Sinkronkan Sekarang
            </button>
          )}
        </div>
      )}

      {needRefresh && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-300 bg-slate-900 px-4 py-3 text-sm text-white"
        >
          <div className="flex items-center gap-2.5">
            <RefreshCw className="h-4 w-4 shrink-0 text-teal-300" />
            <span>
              Versi aplikasi terbaru tersedia. Pembaruan aman dan tidak menghapus data keuangan Anda.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => updateServiceWorker(true)}
              className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-500 whitespace-nowrap"
            >
              Perbarui Aplikasi
            </button>
            <button
              type="button"
              onClick={() => setNeedRefresh(false)}
              aria-label="Tutup pemberitahuan"
              className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
