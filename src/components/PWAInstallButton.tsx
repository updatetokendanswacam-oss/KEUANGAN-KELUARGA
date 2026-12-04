import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-lg border border-teal-700/20 bg-teal-50 text-teal-800 hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 font-medium ${
          compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'px-3.5 py-2 text-sm min-h-[40px]'
        }`}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>Instal Aplikasi</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 font-medium ${
            compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'px-3.5 py-2 text-sm min-h-[40px]'
          }`}
        >
          <Download className="h-4 w-4 shrink-0" />
          <span>Instal di iPhone</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-base font-semibold text-slate-900">
                  Tambahkan ke Layar Utama iPhone
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup panduan"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm text-slate-600">
                <li className="flex items-start gap-2.5">
                  <span className="font-semibold text-teal-700">1.</span>
                  <span>
                    Ketuk ikon <Share className="inline h-4 w-4 text-slate-800 mx-0.5" />{' '}
                    <strong>Bagikan (Share)</strong> di bilah bawah Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-semibold text-teal-700">2.</span>
                  <span>
                    Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong> (Add to Home Screen).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-semibold text-teal-700">3.</span>
                  <span>
                    Ketuk <strong>Tambah</strong>. Aplikasi akan terbuka seperti aplikasi biasa tanpa address bar.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full rounded-lg bg-teal-700 py-2.5 text-sm font-medium text-white hover:bg-teal-800 transition-colors"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
