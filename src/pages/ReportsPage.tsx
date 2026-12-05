import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useFinance } from '../context/FinanceContext';
import {
  currentMonthISO,
  formatDateID,
  formatMonthID,
  formatRupiah,
  formatRupiahCompact,
  todayISO,
} from '../lib/format';

type ReportMode = 'daily' | 'weekly' | 'monthly' | 'yearly';

export const ReportsPage: React.FC = () => {
  const { household, accounts, transactions, budgets, notify } = useFinance();

  const [mode, setMode] = useState<ReportMode>('monthly');
  const [selectedDate, setSelectedDate] = useState<string>(todayISO());
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthISO());
  const [selectedYear, setSelectedYear] = useState<string>(String(new Date().getFullYear()));

  const dateRange = useMemo(() => {
    if (mode === 'daily') {
      return {
        start: selectedDate,
        end: selectedDate,
        label: `Harian · ${formatDateID(selectedDate)}`,
      };
    }
    if (mode === 'weekly') {
      const [y, m, d] = selectedDate.split('-').map(Number);
      const base = new Date(y, m - 1, d);
      const dow = base.getDay();
      const diff = dow === 0 ? 6 : dow - 1;
      const mon = new Date(y, m - 1, d - diff);
      const sun = new Date(y, m - 1, d - diff + 6);
      const fmt = (dt: Date) =>
        `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const s = fmt(mon);
      const e = fmt(sun);
      return { start: s, end: e, label: `Mingguan · ${formatDateID(s)} – ${formatDateID(e)}` };
    }
    if (mode === 'monthly') {
      const [y, m] = selectedMonth.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      return {
        start: `${selectedMonth}-01`,
        end: `${selectedMonth}-${String(lastDay).padStart(2, '0')}`,
        label: `Bulanan · ${formatMonthID(selectedMonth)}`,
      };
    }
    return {
      start: `${selectedYear}-01-01`,
      end: `${selectedYear}-12-31`,
      label: `Tahunan · ${selectedYear}`,
    };
  }, [mode, selectedDate, selectedMonth, selectedYear]);

  const periodTx = useMemo(
    () =>
      transactions.filter(
        (t) => t.type !== 'transfer' && t.date >= dateRange.start && t.date <= dateRange.end
      ),
    [transactions, dateRange]
  );

  const totalIncome = useMemo(
    () => periodTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0),
    [periodTx]
  );

  const totalExpense = useMemo(
    () => periodTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0),
    [periodTx]
  );

  const netDiff = totalIncome - totalExpense;
  const endingBalance = useMemo(
    () => accounts.reduce((s, a) => s + a.currentBalance, 0),
    [accounts]
  );

  const expenseByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of periodTx) {
      if (tx.type === 'expense') map.set(tx.category, (map.get(tx.category) || 0) + tx.amount);
    }
    return Array.from(map.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        pct: totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [periodTx, totalExpense]);

  const incomeByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of periodTx) {
      if (tx.type === 'income') map.set(tx.category, (map.get(tx.category) || 0) + tx.amount);
    }
    return Array.from(map.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        pct: totalIncome > 0 ? Math.round((amount / totalIncome) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [periodTx, totalIncome]);

  const expenseByMember = useMemo(() => {
    const map = new Map<string, { uid: string; name: string; amount: number; count: number }>();
    for (const tx of periodTx) {
      if (tx.type !== 'expense') continue;
      const curr = map.get(tx.createdBy) || {
        uid: tx.createdBy,
        name: tx.createdByName,
        amount: 0,
        count: 0,
      };
      curr.amount += tx.amount;
      curr.count += 1;
      map.set(tx.createdBy, curr);
    }
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        pct: totalExpense > 0 ? Math.round((item.amount / totalExpense) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [periodTx, totalExpense]);

  // Last 6 months comparison
  const monthlyComparison = useMemo(() => {
    const refMonth = mode === 'monthly' ? selectedMonth : currentMonthISO();
    const [y, m] = refMonth.split('-').map(Number);
    const months: string[] = [];
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(y, m - 1 - i, 1);
      months.push(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
    }
    return months.map((mo) => {
      const list = transactions.filter((t) => t.type !== 'transfer' && t.date.slice(0, 7) === mo);
      const pemasukan = list.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
      const pengeluaran = list.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
      return {
        month: mo,
        label: formatMonthID(mo).slice(0, 3) + ' ' + mo.slice(2, 4),
        pemasukan,
        pengeluaran,
        selisih: pemasukan - pengeluaran,
      };
    });
  }, [transactions, mode, selectedMonth]);

  // Budget vs Actual for selected month
  const activeBudgetMonth = mode === 'monthly' ? selectedMonth : dateRange.end.slice(0, 7);
  const budgetVsActual = useMemo(() => {
    const mb = budgets.filter((b) => b.month === activeBudgetMonth);
    const actualMap = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type === 'expense' && tx.date.slice(0, 7) === activeBudgetMonth) {
        actualMap.set(tx.category, (actualMap.get(tx.category) || 0) + tx.amount);
      }
    }
    return mb.map((b) => {
      const actual = actualMap.get(b.category) || 0;
      const diff = b.limitAmount - actual;
      const pct = Math.round((actual / b.limitAmount) * 100);
      return { category: b.category, budget: b.limitAmount, actual, diff, pct };
    });
  }, [budgets, transactions, activeBudgetMonth]);

  const handleExportPDF = () => {
    try {
      const docPdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      docPdf.setFontSize(15);
      docPdf.text(`Laporan Keuangan — ${household?.name || 'Keluarga'}`, 14, 16);
      docPdf.setFontSize(10);
      docPdf.setTextColor(90);
      docPdf.text(`Periode: ${dateRange.label} | Dicetak: ${formatDateID(todayISO())}`, 14, 22);

      autoTable(docPdf, {
        startY: 28,
        head: [['Ringkasan Keuangan', 'Nominal']],
        body: [
          ['Total Pemasukan', formatRupiah(totalIncome)],
          ['Total Pengeluaran', formatRupiah(totalExpense)],
          ['Selisih Pemasukan & Pengeluaran', formatRupiah(netDiff)],
          ['Saldo Akhir Seluruh Rekening', formatRupiah(endingBalance)],
        ],
        theme: 'grid',
        headStyles: { fillColor: [15, 118, 110] },
      });

      const afterSummaryY = (docPdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 68;

      if (expenseByCategory.length > 0) {
        autoTable(docPdf, {
          startY: afterSummaryY + 8,
          head: [['Kategori Pengeluaran', 'Nominal', 'Porsi']],
          body: expenseByCategory.map((r) => [r.category, formatRupiah(r.amount), `${r.pct}%`]),
          theme: 'striped',
          headStyles: { fillColor: [190, 18, 60] },
        });
      }

      const afterExpY = (docPdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 110;

      if (periodTx.length > 0) {
        autoTable(docPdf, {
          startY: afterExpY + 8,
          head: [['Tanggal', 'Transaksi', 'Jenis', 'Kategori', 'Rekening', 'Pencatat', 'Nominal']],
          body: periodTx.map((t) => [
            t.date,
            t.title,
            t.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
            t.category,
            t.accountName,
            t.createdByName,
            formatRupiah(t.amount),
          ]),
          styles: { fontSize: 8 },
          headStyles: { fillColor: [15, 23, 42] },
        });
      }

      docPdf.save(`laporan-keuangan-${dateRange.start}-${dateRange.end}.pdf`);
      notify('success', 'Laporan PDF berhasil diunduh.');
    } catch {
      notify('error', 'Gagal membuat file PDF.');
    }
  };

  const handleExportExcel = () => {
    try {
      const wb = XLSX.utils.book_new();
      const summarySheet = XLSX.utils.json_to_sheet([
        { Keterangan: 'Nama Keluarga', Nilai: household?.name || '-' },
        { Keterangan: 'Periode Laporan', Nilai: dateRange.label },
        { Keterangan: 'Total Pemasukan', Nilai: totalIncome },
        { Keterangan: 'Total Pengeluaran', Nilai: totalExpense },
        { Keterangan: 'Selisih Bersih', Nilai: netDiff },
        { Keterangan: 'Saldo Akhir Rekening', Nilai: endingBalance },
      ]);
      XLSX.utils.book_append_sheet(wb, summarySheet, 'Ringkasan');

      const txSheet = XLSX.utils.json_to_sheet(
        periodTx.map((t) => ({
          Tanggal: t.date,
          Judul: t.title,
          Jenis: t.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
          GrupKategori: t.categoryGroup,
          Kategori: t.category,
          Nominal: t.amount,
          Rekening: t.accountName,
          Sumber: t.source,
          Toko: t.merchant,
          Pencatat: t.createdByName,
          Keterangan: t.notes,
        }))
      );
      XLSX.utils.book_append_sheet(wb, txSheet, 'Transaksi');

      const expCatSheet = XLSX.utils.json_to_sheet(
        expenseByCategory.map((e) => ({
          Kategori: e.category,
          Nominal: e.amount,
          Persentase: `${e.pct}%`,
        }))
      );
      XLSX.utils.book_append_sheet(wb, expCatSheet, 'Pengeluaran Kategori');

      const incCatSheet = XLSX.utils.json_to_sheet(
        incomeByCategory.map((i) => ({
          Kategori: i.category,
          Nominal: i.amount,
          Persentase: `${i.pct}%`,
        }))
      );
      XLSX.utils.book_append_sheet(wb, incCatSheet, 'Pemasukan Kategori');

      const budgetSheet = XLSX.utils.json_to_sheet(
        budgetVsActual.map((b) => ({
          Kategori: b.category,
          Anggaran: b.budget,
          Aktual: b.actual,
          Selisih: b.diff,
          Persentase: `${b.pct}%`,
        }))
      );
      XLSX.utils.book_append_sheet(wb, budgetSheet, 'Anggaran vs Aktual');

      XLSX.writeFile(wb, `laporan-keuangan-${dateRange.start}-${dateRange.end}.xlsx`);
      notify('success', 'Laporan Excel (.xlsx) berhasil diunduh.');
    } catch {
      notify('error', 'Gagal mengekspor file Excel.');
    }
  };

  const handleExportCSV = () => {
    const header = [
      'Tanggal',
      'Nama Transaksi',
      'Jenis',
      'Kategori',
      'Nominal',
      'Rekening',
      'Pencatat',
      'Keterangan',
    ];
    const escapeCell = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = periodTx.map((t) =>
      [
        t.date,
        t.title,
        t.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
        t.category,
        t.amount,
        t.accountName,
        t.createdByName,
        t.notes,
      ]
        .map(escapeCell)
        .join(',')
    );
    const csv = '\uFEFF' + [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-keuangan-${dateRange.start}-${dateRange.end}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('success', 'Laporan CSV berhasil diunduh.');
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 no-print">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Laporan Keuangan</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Perhitungan akurat berdasarkan data transaksi realtime · {dateRange.label}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 min-h-[40px]"
          >
            <Printer className="h-4 w-4" />
            Cetak
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 min-h-[40px]"
          >
            <FileText className="h-4 w-4" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-50 min-h-[40px]"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 min-h-[40px]"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Period Filter Bar */}
      <div className="no-print flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          {(
            [
              { id: 'daily', label: 'Harian' },
              { id: 'weekly', label: 'Mingguan' },
              { id: 'monthly', label: 'Bulanan' },
              { id: 'yearly', label: 'Tahunan' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                mode === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {(mode === 'daily' || mode === 'weekly') && (
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-800"
          />
        )}
        {mode === 'monthly' && (
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-800"
          />
        )}
        {mode === 'yearly' && (
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800"
          >
            {[0, 1, 2, 3, 4].map((offset) => {
              const y = String(new Date().getFullYear() - offset);
              return (
                <option key={y} value={y}>
                  Tahun {y}
                </option>
              );
            })}
          </select>
        )}
      </div>

      {/* Print Header */}
      <div className="hidden print:block border-b border-slate-300 pb-4">
        <h1 className="text-xl font-bold text-slate-900">
          Laporan Keuangan — {household?.name}
        </h1>
        <p className="text-xs text-slate-600">
          Periode: {dateRange.label} · Dicetak {formatDateID(todayISO())}
        </p>
      </div>

      {/* Summary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print-break-inside-avoid">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Pemasukan</p>
          <p className="mt-1 text-xl font-bold text-emerald-700 num-tabular">
            + {formatRupiah(totalIncome)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Pengeluaran</p>
          <p className="mt-1 text-xl font-bold text-rose-700 num-tabular">
            - {formatRupiah(totalExpense)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Selisih Pemasukan & Pengeluaran</p>
          <p
            className={`mt-1 text-xl font-bold num-tabular ${
              netDiff >= 0 ? 'text-slate-900' : 'text-rose-700'
            }`}
          >
            {netDiff > 0 ? '+ ' : netDiff < 0 ? '- ' : ''}
            {formatRupiah(Math.abs(netDiff))}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Saldo Akhir Seluruh Rekening</p>
          <p className="mt-1 text-xl font-bold text-teal-800 num-tabular">
            {formatRupiah(endingBalance)}
          </p>
        </div>
      </div>

      {/* 6-Month Comparison Chart */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 print-break-inside-avoid">
        <h2 className="text-sm font-bold text-slate-900">Perbandingan Antarbulan (6 Bulan Terakhir)</h2>
        <p className="text-xs text-slate-500 mb-4">Perkembangan total pemasukan dibandingkan pengeluaran</p>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlyComparison} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis
                tickFormatter={(v) => formatRupiahCompact(Number(v))}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                width={72}
              />
              <Tooltip formatter={(val: unknown) => formatRupiah(Number(val))} />
              <Bar dataKey="pemasukan" name="Pemasukan" fill="#0f766e" radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="pengeluaran" name="Pengeluaran" fill="#e11d48" radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category & Family Member Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 print-break-inside-avoid">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Pengeluaran per Kategori</h2>
          {expenseByCategory.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada pengeluaran pada periode ini.</p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {expenseByCategory.map((item) => (
                <li key={item.category} className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 truncate">{item.category}</span>
                  <span className="num-tabular font-semibold text-slate-900 shrink-0">
                    {formatRupiah(item.amount)} <span className="text-slate-400">({item.pct}%)</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Pemasukan per Kategori</h2>
          {incomeByCategory.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada pemasukan pada periode ini.</p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {incomeByCategory.map((item) => (
                <li key={item.category} className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 truncate">{item.category}</span>
                  <span className="num-tabular font-semibold text-emerald-700 shrink-0">
                    {formatRupiah(item.amount)} <span className="text-slate-400">({item.pct}%)</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Pengeluaran per Anggota Keluarga</h2>
          {expenseByMember.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada pengeluaran tercatat.</p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {expenseByMember.map((m) => (
                <li key={m.uid} className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 truncate">
                    {m.name} <span className="text-slate-400">({m.count}x)</span>
                  </span>
                  <span className="num-tabular font-semibold text-slate-900 shrink-0">
                    {formatRupiah(m.amount)} <span className="text-slate-400">({m.pct}%)</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Budget vs Actual Table */}
      {budgetVsActual.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden print-break-inside-avoid">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-bold text-slate-900">
              Anggaran Dibandingkan Pengeluaran Aktual · {formatMonthID(activeBudgetMonth)}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4">Kategori</th>
                  <th className="py-2.5 px-4 text-right">Anggaran</th>
                  <th className="py-2.5 px-4 text-right">Aktual</th>
                  <th className="py-2.5 px-4 text-right">Selisih</th>
                  <th className="py-2.5 px-4 text-right">Realisasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {budgetVsActual.map((row) => (
                  <tr key={row.category}>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{row.category}</td>
                    <td className="py-2.5 px-4 text-right num-tabular">{formatRupiah(row.budget)}</td>
                    <td className="py-2.5 px-4 text-right num-tabular">{formatRupiah(row.actual)}</td>
                    <td
                      className={`py-2.5 px-4 text-right num-tabular font-semibold ${
                        row.diff >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {row.diff < 0 ? '- ' : ''}
                      {formatRupiah(Math.abs(row.diff))}
                    </td>
                    <td className="py-2.5 px-4 text-right num-tabular font-semibold">{row.pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Transaction History Table for Report Period */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-bold text-slate-900">
            Riwayat Transaksi Periode ({periodTx.length})
          </h2>
        </div>
        {periodTx.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            Tidak ada transaksi pemasukan atau pengeluaran pada periode ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4">Tanggal</th>
                  <th className="py-2.5 px-4">Transaksi</th>
                  <th className="py-2.5 px-4">Kategori</th>
                  <th className="py-2.5 px-4">Rekening</th>
                  <th className="py-2.5 px-4">Pencatat</th>
                  <th className="py-2.5 px-4 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {periodTx.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 px-4 num-tabular whitespace-nowrap">{formatDateID(t.date)}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{t.title}</td>
                    <td className="py-2.5 px-4 text-slate-600">{t.category}</td>
                    <td className="py-2.5 px-4 text-slate-600">{t.accountName}</td>
                    <td className="py-2.5 px-4 text-slate-600">{t.createdByName}</td>
                    <td
                      className={`py-2.5 px-4 text-right num-tabular font-semibold whitespace-nowrap ${
                        t.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {t.type === 'income' ? '+ ' : '- '}
                      {formatRupiah(t.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
