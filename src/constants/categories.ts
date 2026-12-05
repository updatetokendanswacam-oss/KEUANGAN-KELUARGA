import type { AccountType, RelationType } from '../types/finance';

export const INCOME_CATEGORIES: string[] = [
  'Gaji suami',
  'Gaji istri',
  'Bonus',
  'Tunjangan',
  'THR',
  'Usaha sampingan',
  'Hasil bisnis',
  'Penjualan barang',
  'Pendapatan investasi',
  'Hadiah',
  'Pemasukan tambahan',
  'Pemasukan lainnya',
];

export interface ExpenseCategoryGroup {
  code: string;
  group: string;
  items: string[];
}

export const EXPENSE_CATEGORY_GROUPS: ExpenseCategoryGroup[] = [
  {
    code: 'A',
    group: 'Kebutuhan rumah tangga',
    items: [
      'Belanja bulanan',
      'Belanja mingguan',
      'Belanja harian',
      'Beras dan sembako',
      'Sayuran',
      'Lauk-pauk',
      'Gas LPG',
      'Perlengkapan rumah',
      'Perawatan rumah',
    ],
  },
  {
    code: 'B',
    group: 'Tagihan bulanan',
    items: [
      'Listrik',
      'Air',
      'Internet',
      'Telepon',
      'Iuran lingkungan',
      'Pajak',
      'Tagihan lainnya',
    ],
  },
  {
    code: 'C',
    group: 'Transportasi',
    items: [
      'Bensin',
      'Parkir',
      'Tol',
      'Servis kendaraan',
      'Pajak kendaraan',
      'Transportasi umum',
    ],
  },
  {
    code: 'D',
    group: 'Keluarga',
    items: [
      'Pendidikan',
      'Uang sekolah',
      'Kebutuhan anak',
      'Kesehatan',
      'Obat-obatan',
      'Pemeriksaan kesehatan',
      'Kebutuhan keluarga lainnya',
    ],
  },
  {
    code: 'E',
    group: 'Kebutuhan pribadi',
    items: [
      'Kebutuhan suami',
      'Kebutuhan istri',
      'Pakaian',
      'Perawatan diri',
      'Hiburan',
      'Rekreasi',
    ],
  },
  {
    code: 'F',
    group: 'Keuangan',
    items: [
      'Cicilan rumah',
      'Cicilan kendaraan',
      'Pembayaran utang',
      'Tabungan',
      'Dana darurat',
      'Biaya administrasi bank',
    ],
  },
  {
    code: 'G',
    group: 'Lain-lain',
    items: [
      'Sosial',
      'Donasi',
      'Hadiah',
      'Keperluan mendadak',
      'Pengeluaran lainnya',
    ],
  },
];

export const ALL_EXPENSE_CATEGORIES: { group: string; name: string }[] =
  EXPENSE_CATEGORY_GROUPS.flatMap((g) =>
    g.items.map((name) => ({ group: g.group, name }))
  );

export function findExpenseGroup(categoryName: string): string {
  const found = ALL_EXPENSE_CATEGORIES.find(
    (c) => c.name.toLowerCase() === categoryName.toLowerCase()
  );
  return found ? found.group : 'Lain-lain';
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: 'Uang Tunai',
  bank: 'Rekening Bank',
  ewallet: 'E-Wallet',
  other: 'Rekening Lainnya',
};

export const RELATION_LABELS: Record<RelationType, string> = {
  suami: 'Suami',
  istri: 'Istri',
  anak: 'Anak',
  orang_tua: 'Orang Tua',
  anggota_lain: 'Anggota Keluarga',
};

export const SAVING_TEMPLATES: string[] = [
  'Dana darurat',
  'Tabungan rumah',
  'Tabungan kendaraan',
  'Tabungan pendidikan',
  'Tabungan liburan',
  'Tabungan kebutuhan lainnya',
];

export const CHART_COLORS: string[] = [
  '#0f766e',
  '#0369a1',
  '#b45309',
  '#be123c',
  '#4f46e5',
  '#15803d',
  '#7c2d12',
  '#334155',
  '#0e7490',
  '#a16207',
];
