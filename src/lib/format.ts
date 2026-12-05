import type { PeriodPreset } from '../types/finance';

const idrFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const numberFormatter = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return idrFormatter.format(safe).replace(/\u00A0/g, ' ');
}

export function formatRupiahCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace('.', ',')} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace('.', ',')} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${Math.round(abs / 1_000)} rb`;
  }
  return formatRupiah(amount);
}

export function formatNumberID(value: number): string {
  return numberFormatter.format(Number.isFinite(value) ? Math.round(value) : 0);
}

export function parseRupiahInput(raw: string): number {
  const cleaned = raw.replace(/[^\d]/g, '');
  if (!cleaned) return 0;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentMonthISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function previousMonthISO(monthStr: string): string {
  const [yStr, mStr] = monthStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return currentMonthISO();
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatDateID(isoDate: string): string {
  if (!isoDate || isoDate.length < 10) return '-';
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateLongID(isoDate: string): string {
  if (!isoDate || isoDate.length < 10) return '-';
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatMonthID(monthStr: string): string {
  if (!monthStr || monthStr.length < 7) return monthStr;
  const [y, m] = monthStr.split('-').map(Number);
  if (!y || !m) return monthStr;
  const date = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeID(dateObj: Date | { toDate: () => Date } | string | undefined): string {
  if (!dateObj) return '-';
  const d =
    typeof dateObj === 'string'
      ? new Date(dateObj)
      : 'toDate' in dateObj
      ? dateObj.toDate()
      : dateObj;
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function getPeriodRange(
  preset: PeriodPreset,
  customStart: string,
  customEnd: string
): { start: string; end: string; label: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();

  const fmt = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;

  switch (preset) {
    case 'today': {
      const t = fmt(now);
      return { start: t, end: t, label: 'Hari ini' };
    }
    case 'this_week': {
      const dayOfWeek = now.getDay(); // 0 = Sun
      const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const mon = new Date(y, m, d - diffToMonday);
      const sun = new Date(y, m, d - diffToMonday + 6);
      return { start: fmt(mon), end: fmt(sun), label: 'Minggu ini' };
    }
    case 'this_month': {
      const start = new Date(y, m, 1);
      const end = new Date(y, m + 1, 0);
      return { start: fmt(start), end: fmt(end), label: 'Bulan ini' };
    }
    case 'last_month': {
      const start = new Date(y, m - 1, 1);
      const end = new Date(y, m, 0);
      return { start: fmt(start), end: fmt(end), label: 'Bulan sebelumnya' };
    }
    case 'this_year': {
      const start = new Date(y, 0, 1);
      const end = new Date(y, 11, 31);
      return { start: fmt(start), end: fmt(end), label: 'Tahun ini' };
    }
    case 'custom': {
      const s = customStart || fmt(new Date(y, m, 1));
      const e = customEnd || fmt(now);
      return {
        start: s <= e ? s : e,
        end: e >= s ? e : s,
        label: `${formatDateID(s)} – ${formatDateID(e)}`,
      };
    }
  }
}

export function generateId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i++) {
    part1 += chars[Math.floor(Math.random() * chars.length)];
    part2 += chars[Math.floor(Math.random() * chars.length)];
  }
  return `KLRG-${part1}-${part2}`;
}

export function sanitizeStr(val: string | undefined | null, maxLength: number): string {
  return (val ?? '').trim().slice(0, maxLength);
}

export function daysUntil(isoDate: string): number {
  if (!isoDate || isoDate.length < 10) return 999;
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export async function compressReceiptImage(
  file: File
): Promise<{ fileName: string; mimeType: 'image/jpeg'; dataUrl: string }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File harus berupa gambar (JPG, PNG, atau WebP).');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak dapat diproses.'));
      img.onload = () => {
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser tidak mendukung kompresi gambar.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.72;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 310000 && quality > 0.3) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > 340000) {
          reject(new Error('Ukuran foto terlalu besar setelah dikompres. Pilih foto lain.'));
          return;
        }

        resolve({
          fileName: sanitizeStr(file.name, 160) || 'struk.jpg',
          mimeType: 'image/jpeg',
          dataUrl,
        });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export function formatAppError(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) return fallback;
  try {
    const parsed = JSON.parse(err.message) as { error?: string; operationType?: string };
    if (parsed && typeof parsed.error === 'string') {
      const lower = parsed.error.toLowerCase();
      if (lower.includes('permission') || lower.includes('permission_denied')) {
        return 'Akses ditolak oleh server. Pastikan hak akses akun Anda sesuai atau muat ulang halaman.';
      }
      if (lower.includes('quota exceeded') || lower.includes('resource-exhausted')) {
        return 'Kuota layanan database harian tercapai. Silakan coba kembali beberapa saat lagi.';
      }
      if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
        return 'Koneksi ke server cloud terganggu. Periksa jaringan internet Anda lalu coba lagi.';
      }
      if (lower.includes('not-found') || lower.includes('not found')) {
        return 'Data yang diminta sudah tidak ditemukan di server. Muat ulang halaman untuk memperbarui tampilan.';
      }
      return fallback;
    }
  } catch {
    // Not a serialized FirestoreErrorInfo JSON payload
  }
  return err.message;
}
