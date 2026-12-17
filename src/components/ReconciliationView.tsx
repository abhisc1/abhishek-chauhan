import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, FileSpreadsheet, MessageCircle, Printer, RefreshCw, Search, X } from 'lucide-react';
import type { Language, MaterialScope, MonthlyBill, Party, YarnEntry } from '../types/textile';
import { t } from '../i18n/translations';
import {
  buildDailyStockWhatsAppMessage,
  buildPartyChallanLedger,
  buildPartyInwardOutwardSummary,
  buildReconciliation,
  buildWhatsAppUrl,
  choosePrintOrientation,
  formatIndianNumber,
  round2,
  type PrintOrientationPreference,
} from '../utils/yarnMath';
import {
  exportPartyInwardOutwardSummaryPdf,
  exportReconciliationPdf,
  exportWorkbookExcel,
} from '../utils/exportReports';

interface ReconciliationViewProps {
  parties: Party[];
  entries: YarnEntry[];
  bills: MonthlyBill[];
  fromDate: string;
  toDate: string;
  onChangeFromDate: (d: string) => void;
  onChangeToDate: (d: string) => void;
  lang: Language;
}

export const ReconciliationView: React.FC<ReconciliationViewProps> = ({
  parties,
  entries,
  bills,
  fromDate,
  toDate,
  onChangeFromDate,
  onChangeToDate,
  lang,
}) => {
  const [scope, setScope] = useState<MaterialScope>('all');
  const [searchParty, setSearchParty] = useState('');
  const [selectedPartyId, setSelectedPartyId] = useState<string | null>(null);
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [showShareModal, setShowShareModal] = useState(false);

  // Additional Party-wise Inward & Outward Summary controls (auto-synced with Reconciliation window, independently adjustable)
  const [ioFromDate, setIoFromDate] = useState(fromDate);
  const [ioToDate, setIoToDate] = useState(toDate);
  const [ioPartyFilter, setIoPartyFilter] = useState<string>('all');
  const [expandedIoPartyId, setExpandedIoPartyId] = useState<string | null>(null);
  const [challanSearchQuery, setChallanSearchQuery] = useState('');
  const [challanMoveFilter, setChallanMoveFilter] = useState<'all' | 'inward' | 'dispatch'>('all');
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [printOrientationPref, setPrintOrientationPref] = useState<PrintOrientationPreference>('auto');

  useEffect(() => {
    setIoFromDate(fromDate);
    setIoToDate(toDate);
  }, [fromDate, toDate]);

  useEffect(() => {
    const cleanupPrintState = () => {
      document.body.classList.remove('printing-party-recon');
      document.getElementById('party-recon-page-orientation')?.remove();
    };
    window.addEventListener('afterprint', cleanupPrintState);
    return () => {
      window.removeEventListener('afterprint', cleanupPrintState);
      cleanupPrintState();
    };
  }, []);

  const report = useMemo(
    () => buildReconciliation(parties, entries, fromDate, toDate, scope),
    [parties, entries, fromDate, toDate, scope]
  );

  const polyReport = useMemo(
    () => buildReconciliation(parties, entries, fromDate, toDate, 'polyester'),
    [parties, entries, fromDate, toDate]
  );

  const cottonReport = useMemo(
    () => buildReconciliation(parties, entries, fromDate, toDate, 'cotton'),
    [parties, entries, fromDate, toDate]
  );

  const polyBalByParty = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of polyReport.rows) map.set(r.partyId, r.balanceStockKg);
    return map;
  }, [polyReport.rows]);

  const cottonBalByParty = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of cottonReport.rows) map.set(r.partyId, r.balanceStockKg);
    return map;
  }, [cottonReport.rows]);

  const filteredRows = useMemo(() => {
    const q = searchParty.trim().toLowerCase();
    if (!q) return report.rows;
    return report.rows.filter((r) => r.partyName.toLowerCase().includes(q));
  }, [report.rows, searchParty]);

  const monthHeader = useMemo(() => {
    const d = new Date(`${report.toDate}T00:00:00Z`);
    const monthName = d.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
    const yr = String(d.getUTCFullYear()).slice(-2);
    return `Month-${monthName}'${yr}`;
  }, [report.toDate]);

  const selectedPartyEntries = useMemo(() => {
    if (!selectedPartyId) return [];
    return entries.filter(
      (e) =>
        e.partyId === selectedPartyId &&
        e.entryDate >= fromDate &&
        e.entryDate <= toDate
    );
  }, [entries, selectedPartyId, fromDate, toDate]);

  const selectedRow = useMemo(
    () => report.rows.find((r) => r.partyId === selectedPartyId) ?? null,
    [report.rows, selectedPartyId]
  );

  const dailyWhatsAppText = useMemo(
    () =>
      buildDailyStockWhatsAppMessage(
        report,
        polyReport.totals.balanceStockKg,
        cottonReport.totals.balanceStockKg,
        lang
      ),
    [report, polyReport.totals.balanceStockKg, cottonReport.totals.balanceStockKg, lang]
  );

  // Party-wise Inward & Outward Summary (Opening Balance, Inward, Combined Poly+Cotton Dispatch, Closing Balance)
  const ioSummary = useMemo(
    () => buildPartyInwardOutwardSummary(parties, entries, ioFromDate, ioToDate),
    [parties, entries, ioFromDate, ioToDate]
  );

  const visibleIoRows = useMemo(() => {
    if (ioPartyFilter === 'all') return ioSummary.rows;
    return ioSummary.rows.filter((r) => r.partyId === ioPartyFilter);
  }, [ioSummary.rows, ioPartyFilter]);

  const visibleIoTotals = useMemo(() => {
    if (ioPartyFilter === 'all') return ioSummary.totals;
    return visibleIoRows.reduce(
      (acc, row) => ({
        openingBalanceKg: round2(acc.openingBalanceKg + row.openingBalanceKg),
        openingPolyKg: round2(acc.openingPolyKg + row.openingPolyKg),
        openingCottonKg: round2(acc.openingCottonKg + row.openingCottonKg),
        inwardReceiveKg: round2(acc.inwardReceiveKg + row.inwardReceiveKg),
        inwardReturnKg: round2(acc.inwardReturnKg + row.inwardReturnKg),
        inwardNetKg: round2(acc.inwardNetKg + row.inwardNetKg),
        inwardPolyKg: round2(acc.inwardPolyKg + row.inwardPolyKg),
        inwardCottonKg: round2(acc.inwardCottonKg + row.inwardCottonKg),
        dispatchPolyKg: round2(acc.dispatchPolyKg + row.dispatchPolyKg),
        dispatchCottonKg: round2(acc.dispatchCottonKg + row.dispatchCottonKg),
        dispatchCombinedKg: round2(acc.dispatchCombinedKg + row.dispatchCombinedKg),
        closingBalanceKg: round2(acc.closingBalanceKg + row.closingBalanceKg),
        closingPolyKg: round2(acc.closingPolyKg + row.closingPolyKg),
        closingCottonKg: round2(acc.closingCottonKg + row.closingCottonKg),
      }),
      {
        openingBalanceKg: 0,
        openingPolyKg: 0,
        openingCottonKg: 0,
        inwardReceiveKg: 0,
        inwardReturnKg: 0,
        inwardNetKg: 0,
        inwardPolyKg: 0,
        inwardCottonKg: 0,
        dispatchPolyKg: 0,
        dispatchCottonKg: 0,
        dispatchCombinedKg: 0,
        closingBalanceKg: 0,
        closingPolyKg: 0,
        closingCottonKg: 0,
      }
    );
  }, [ioPartyFilter, ioSummary.totals, visibleIoRows]);

  const ioDatesDifferFromMain = ioFromDate !== fromDate || ioToDate !== toDate;

  // Party-wise Challan & Date-wise Entry Ledger (chronological approved challans with running balance)
  const challanLedger = useMemo(
    () =>
      buildPartyChallanLedger(parties, entries, ioFromDate, ioToDate, {
        partyId: ioPartyFilter,
        challanQuery: challanSearchQuery,
        movementFilter: challanMoveFilter,
      }),
    [parties, entries, ioFromDate, ioToDate, ioPartyFilter, challanSearchQuery, challanMoveFilter]
  );

  // Auto-adjust Portrait vs Landscape based on party count, row density, and label width (or user override)
  const resolvedPrintOrientation = useMemo(() => {
    const maxPartyLen = visibleIoRows.reduce((m, r) => Math.max(m, r.partyName.length), 0);
    const maxSpecLen = challanLedger.entries.reduce((m, e) => Math.max(m, e.productName.length), 0);
    return choosePrintOrientation({
      partyCount: visibleIoRows.length,
      challanCount: challanLedger.entries.length,
      columnCount: 9,
      maxLabelLength: Math.max(maxPartyLen, maxSpecLen),
      preference: printOrientationPref,
    });
  }, [visibleIoRows, challanLedger.entries, printOrientationPref]);

  const handleTriggerPrint = () => {
    document.getElementById('party-recon-page-orientation')?.remove();
    const styleEl = document.createElement('style');
    styleEl.id = 'party-recon-page-orientation';
    styleEl.media = 'print';
    styleEl.textContent = `@page { size: A4 ${resolvedPrintOrientation}; margin: 6mm; }`;
    document.head.appendChild(styleEl);

    document.body.classList.add('printing-party-recon');
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove('printing-party-recon');
      document.getElementById('party-recon-page-orientation')?.remove();
    }, 1200);
  };

  return (
    <div className="space-y-5">
      {/* Header & Exports */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900">{t(lang, 'reconciliationTitle')}</h1>
          <p className="text-xs text-slate-600 mt-0.5">{t(lang, 'proportionalNote')}</p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportReconciliationPdf(report, monthHeader)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t(lang, 'exportPdf')}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportWorkbookExcel(
                report,
                entries,
                bills,
                {
                  fromDate: ioSummary.fromDate,
                  toDate: ioSummary.toDate,
                  rows: visibleIoRows,
                  totals: visibleIoTotals,
                },
                challanLedger
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{t(lang, 'exportExcel')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] rounded-md hover:bg-green-800 whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>{t(lang, 'shareDailyWhatsApp')}</span>
          </button>
        </div>
      </div>

      {/* Controls Bar: Material Proportion Scope + Date Range + Search */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-slate-100 rounded-md gap-1 self-start">
          {(['all', 'polyester', 'cotton'] as MaterialScope[]).map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setScope(sc)}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                scope === sc ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {sc === 'all'
                ? t(lang, 'scopeAll')
                : sc === 'polyester'
                ? t(lang, 'scopePoly')
                : t(lang, 'scopeCotton')}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs">
            <label htmlFor="recon-from" className="font-semibold text-slate-600">
              {t(lang, 'fromLabel')}
            </label>
            <input
              id="recon-from"
              type="date"
              value={fromDate}
              onChange={(e) => onChangeFromDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
            />
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <label htmlFor="recon-to" className="font-semibold text-slate-600">
              {t(lang, 'toLabel')}
            </label>
            <input
              id="recon-to"
              type="date"
              value={toDate}
              onChange={(e) => onChangeToDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
            />
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Filter party in reconciliation"
              value={searchParty}
              onChange={(e) => setSearchParty(e.target.value)}
              placeholder={t(lang, 'colPartyName') + '...'}
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
        </div>
      </div>

      {/* Reference-Matched Reconciliation Register Table */}
      <div className="bg-white border border-slate-300 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs sm:text-[13px]">
            <thead>
              {/* Row 1: Sage Green Top Banner matching attached reference sheet */}
              <tr className="bg-[#E2EFDA] text-slate-900 border-b border-slate-400">
                <th colSpan={2} className="py-2.5 px-3 text-left font-bold border-r border-slate-400">
                  {monthHeader}
                </th>
                <th
                  colSpan={scope === 'all' ? 4 : 2}
                  className="py-2.5 px-3 text-center font-semibold border-r border-slate-400"
                >
                  {scope === 'polyester'
                    ? lang === 'hi'
                      ? 'कच्चा माल — पॉलिएस्टर (डेनियर)'
                      : 'Raw Material — Polyester (Denier)'
                    : scope === 'cotton'
                    ? lang === 'hi'
                      ? 'कच्चा माल — कॉटन (काउंट Ne)'
                      : 'Raw Material — Cotton (Count Ne)'
                    : lang === 'hi'
                    ? 'कच्चा माल'
                    : 'Raw Material'}
                </th>
                <th className="py-2.5 px-3 text-center font-bold border-r border-slate-300">
                  {t(lang, 'fromLabel')}
                </th>
                <th className="py-2.5 px-3 text-center font-mono font-bold border-r border-slate-400 whitespace-nowrap">
                  {report.fromDate}
                </th>
                <th className="py-2.5 px-3 text-center font-bold border-r border-slate-300">
                  {t(lang, 'toLabel')}
                </th>
                <th className="py-2.5 px-3 text-center font-mono font-bold whitespace-nowrap">
                  {report.toDate}
                </th>
              </tr>

              {/* Row 2: Column Headers */}
              <tr className="bg-[#EEF5E8] text-slate-900 border-b border-slate-400">
                <th className="py-2 px-2.5 text-center font-semibold border-r border-slate-300 w-14">
                  {t(lang, 'colSrNo')}
                </th>
                <th className="py-2 px-3 text-left font-semibold border-r border-slate-300 min-w-[200px]">
                  {t(lang, 'colPartyName')}
                </th>
                <th className="py-2 px-3 text-right font-semibold border-r border-slate-300 whitespace-nowrap">
                  <div>{t(lang, 'colOpening')}</div>
                  <div className="text-[10px] font-mono font-normal text-slate-500">
                    {lang === 'hi' ? `${report.fromDate} से पूर्व` : `< ${report.fromDate}`}
                  </div>
                </th>
                <th className="py-2 px-3 text-right font-semibold border-r border-slate-300 whitespace-nowrap">
                  {t(lang, 'colReceive')}
                </th>
                <th className="py-2 px-3 text-right font-semibold border-r border-slate-300 whitespace-nowrap">
                  {t(lang, 'colReturn')}
                </th>
                <th className="py-2 px-3 text-right font-semibold border-r border-slate-300 whitespace-nowrap">
                  {t(lang, 'colNetReceived')}
                </th>
                <th className="py-2 px-3 text-right font-semibold border-r border-slate-300 whitespace-nowrap">
                  {t(lang, 'colDispatch')}
                </th>
                {scope === 'all' && (
                  <>
                    <th className="py-2 px-3 text-right font-semibold text-[#1D4ED8] border-r border-slate-300 whitespace-nowrap">
                      {t(lang, 'colPolyStock')}
                    </th>
                    <th className="py-2 px-3 text-right font-semibold text-[#0F766E] border-r border-slate-300 whitespace-nowrap">
                      {t(lang, 'colCottonStock')}
                    </th>
                  </>
                )}
                <th className="py-2 px-3 text-right font-semibold whitespace-nowrap">
                  <div>{t(lang, 'colBalance')}</div>
                  <div className="text-[10px] font-mono font-normal text-slate-500">
                    {lang === 'hi' ? `${report.toDate} तक` : `≤ ${report.toDate}`}
                  </div>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-300">
              {filteredRows.map((row) => {
                const isReceiveZero = row.receiveKg === 0;
                const isDispatchZero = row.dispatchKg === 0;
                const isBalanceNegative = row.balanceStockKg < 0;
                const isSelected = selectedPartyId === row.partyId;

                return (
                  <tr
                    key={row.partyId}
                    onClick={() => setSelectedPartyId(isSelected ? null : row.partyId)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2 px-2.5 text-center font-mono text-slate-700 border-r border-slate-300 tabular-nums">
                      {row.srNo}
                    </td>
                    <td className="py-2 px-3 font-medium text-slate-900 border-r border-slate-300">
                      <div className="flex items-center justify-between gap-2">
                        <span>{row.partyName}</span>
                        {row.pendingEntriesCount > 0 && (
                          <span className="text-[11px] font-medium text-amber-700 whitespace-nowrap">
                            +{row.pendingEntriesCount} {lang === 'hi' ? 'लंबित' : 'pending'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-slate-800 border-r border-slate-300 tabular-nums">
                      {formatIndianNumber(row.openingStockKg, row.openingStockKg % 1 === 0 ? 0 : 2)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono border-r border-slate-300 tabular-nums ${
                        isReceiveZero ? 'bg-[#FBCFD4] text-[#9F1239] font-semibold' : 'text-slate-800'
                      }`}
                    >
                      {formatIndianNumber(row.receiveKg, row.receiveKg % 1 === 0 ? 0 : 2)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-slate-700 border-r border-slate-300 tabular-nums">
                      {row.returnKg === 0 ? '-' : formatIndianNumber(row.returnKg, row.returnKg % 1 === 0 ? 0 : 2)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-medium text-slate-900 border-r border-slate-300 tabular-nums">
                      {formatIndianNumber(row.netReceivedKg, row.netReceivedKg % 1 === 0 ? 0 : 2)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono border-r border-slate-300 tabular-nums ${
                        isDispatchZero ? 'bg-[#FBCFD4] text-[#9F1239] font-semibold' : 'text-slate-800'
                      }`}
                    >
                      {formatIndianNumber(row.dispatchKg, row.dispatchKg % 1 === 0 ? 0 : 2)}
                    </td>
                    {scope === 'all' && (() => {
                      const polyBal = polyBalByParty.get(row.partyId) ?? 0;
                      const cottonBal = cottonBalByParty.get(row.partyId) ?? 0;
                      return (
                        <>
                          <td
                            className={`py-2 px-3 text-right font-mono border-r border-slate-300 tabular-nums ${
                              polyBal < 0
                                ? 'bg-[#FBCFD4] text-[#9F1239] font-bold'
                                : 'text-[#1D4ED8] font-medium'
                            }`}
                          >
                            {formatIndianNumber(polyBal, polyBal % 1 === 0 ? 0 : 2)}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono border-r border-slate-300 tabular-nums ${
                              cottonBal < 0
                                ? 'bg-[#FBCFD4] text-[#9F1239] font-bold'
                                : 'text-[#0F766E] font-medium'
                            }`}
                          >
                            {formatIndianNumber(cottonBal, cottonBal % 1 === 0 ? 0 : 2)}
                          </td>
                        </>
                      );
                    })()}
                    <td
                      className={`py-2 px-3 text-right font-mono tabular-nums ${
                        isBalanceNegative
                          ? 'bg-[#FBCFD4] text-[#9F1239] font-bold'
                          : 'text-slate-900 font-medium'
                      }`}
                    >
                      {formatIndianNumber(row.balanceStockKg, row.balanceStockKg % 1 === 0 ? 0 : 2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>

            {/* Grand Total Row matching attached image */}
            <tfoot>
              <tr className="bg-[#E2EFDA] border-t-2 border-slate-400 text-slate-950 font-bold">
                <td colSpan={2} className="py-2.5 px-3 text-center border-r border-slate-400">
                  {t(lang, 'grandTotal')}
                </td>
                <td className="py-2.5 px-3 text-right font-mono border-r border-slate-300 tabular-nums">
                  {formatIndianNumber(report.totals.openingStockKg, 0)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono border-r border-slate-300 tabular-nums">
                  {formatIndianNumber(report.totals.receiveKg, 0)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono border-r border-slate-300 tabular-nums">
                  {formatIndianNumber(report.totals.returnKg, 0)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono border-r border-slate-300 tabular-nums">
                  {formatIndianNumber(report.totals.netReceivedKg, 0)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono border-r border-slate-300 tabular-nums">
                  {formatIndianNumber(report.totals.dispatchKg, 0)}
                </td>
                {scope === 'all' && (
                  <>
                    <td className="py-2.5 px-3 text-right font-mono text-[#1D4ED8] border-r border-slate-300 tabular-nums">
                      {formatIndianNumber(polyReport.totals.balanceStockKg, 0)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#0F766E] border-r border-slate-300 tabular-nums">
                      {formatIndianNumber(cottonReport.totals.balanceStockKg, 0)}
                    </td>
                  </>
                )}
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  {formatIndianNumber(report.totals.balanceStockKg, 0)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Selected Party Denier/Count Proportional Drilldown */}
      {selectedRow && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {selectedRow.partyName} — Proportional Denier & Count Dispatch Breakdown
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                Opening ({report.fromDate}): {formatIndianNumber(selectedRow.openingStockKg, 2)} kg · Poly Dispatched:{' '}
                {formatIndianNumber(selectedRow.polyDispatchKg, 2)} kg · Cotton Dispatched:{' '}
                {formatIndianNumber(selectedRow.cottonDispatchKg, 2)} kg · Closing ({report.toDate}):{' '}
                {formatIndianNumber(selectedRow.balanceStockKg, 2)} kg
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPartyId(null)}
              aria-label="Close party breakdown"
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {selectedPartyEntries.length === 0 ? (
            <p className="text-xs text-slate-500">No entries recorded in the selected date range.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-200">
                    <th className="py-2 text-left font-semibold">Date / Challan</th>
                    <th className="py-2 text-left font-semibold">Type</th>
                    <th className="py-2 text-left font-semibold">Yarn Spec</th>
                    <th className="py-2 text-right font-semibold">Net (kg)</th>
                    <th className="py-2 text-right font-semibold">Poly Prop. (kg)</th>
                    <th className="py-2 text-right font-semibold">Cotton Prop. (kg)</th>
                    <th className="py-2 text-right font-semibold">Approval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedPartyEntries.map((ent) => (
                    <tr key={ent.id}>
                      <td className="py-2 font-mono text-slate-700">
                        {ent.entryDate} · {ent.challanNo}
                      </td>
                      <td className="py-2 uppercase font-semibold text-slate-700">{ent.entryType}</td>
                      <td className="py-2 text-slate-800">{ent.productName}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{formatIndianNumber(ent.netWeightKg, 2)}</td>
                      <td className="py-2 text-right font-mono text-[#1D4ED8] tabular-nums">
                        {formatIndianNumber(ent.polyWeightKg, 2)}
                      </td>
                      <td className="py-2 text-right font-mono text-[#0F766E] tabular-nums">
                        {formatIndianNumber(ent.cottonWeightKg, 2)}
                      </td>
                      <td className="py-2 text-right font-semibold">
                        <span
                          className={
                            ent.status === 'approved'
                              ? 'text-emerald-700'
                              : ent.status === 'pending'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }
                        >
                          {ent.status.toUpperCase()}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Additional Section: Party-wise Inward & Outward Summary */}
      <section
        aria-label={t(lang, 'ioSummaryTitle')}
        className="bg-white border border-slate-300 rounded-lg overflow-hidden"
      >
        {/* Summary Section Header & Date Window Controls */}
        <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">{t(lang, 'ioSummaryTitle')}</h2>
              <p className="text-xs text-slate-600 mt-0.5">{t(lang, 'ioSummarySubtitle')}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="flex items-center gap-1.5 text-xs">
                <label htmlFor="io-summary-from" className="font-semibold text-slate-600">
                  {t(lang, 'fromLabel')}
                </label>
                <input
                  id="io-summary-from"
                  type="date"
                  value={ioFromDate}
                  onChange={(e) => setIoFromDate(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
                />
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <label htmlFor="io-summary-to" className="font-semibold text-slate-600">
                  {t(lang, 'toLabel')}
                </label>
                <input
                  id="io-summary-to"
                  type="date"
                  value={ioToDate}
                  onChange={(e) => setIoToDate(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
                />
              </div>

              {ioDatesDifferFromMain && (
                <button
                  type="button"
                  onClick={() => {
                    setIoFromDate(fromDate);
                    setIoToDate(toDate);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{t(lang, 'syncMainDates')}</span>
                </button>
              )}

              <select
                id="io-summary-party"
                aria-label="Filter party in inward outward summary"
                value={ioPartyFilter}
                onChange={(e) => {
                  setIoPartyFilter(e.target.value);
                  setExpandedIoPartyId(null);
                }}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
              >
                <option value="all">{t(lang, 'allPartiesFilter')} ({ioSummary.rows.length})</option>
                {ioSummary.rows.map((r) => (
                  <option key={r.partyId} value={r.partyId}>
                    {r.partyName}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowPrintModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] border border-[#1D4ED8] rounded-md hover:bg-blue-800 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t(lang, 'printOnePage')}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  exportPartyInwardOutwardSummaryPdf(
                    {
                      fromDate: ioSummary.fromDate,
                      toDate: ioSummary.toDate,
                      rows: visibleIoRows,
                      totals: visibleIoTotals,
                    },
                    challanLedger
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t(lang, 'exportSummaryPdf')}</span>
              </button>
            </div>
          </div>

          {/* 4-Card KPI Strip (Poly & Cotton shown ONLY in Inward) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="bg-white border border-slate-200 rounded-md p-3">
              <div className="text-[11px] font-semibold text-slate-500">
                {t(lang, 'colOpeningBalance')} <span className="font-mono">(&lt; {ioSummary.fromDate})</span>
              </div>
              <div className="text-base font-bold font-mono text-slate-900 mt-0.5 tabular-nums">
                {formatIndianNumber(visibleIoTotals.openingBalanceKg, 2)} kg
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {lang === 'hi' ? 'चयनित अवधि से पूर्व शेष' : 'Carry-forward stock'}
              </div>
            </div>

            <div className="bg-white border border-emerald-200 rounded-md p-3">
              <div className="text-[11px] font-semibold text-emerald-700">
                {t(lang, 'colInward')} <span className="font-mono">({ioSummary.fromDate} → {ioSummary.toDate})</span>
              </div>
              <div className="text-base font-bold font-mono text-emerald-800 mt-0.5 tabular-nums">
                {formatIndianNumber(visibleIoTotals.inwardNetKg, 2)} kg
              </div>
              <div className="text-[11px] font-mono text-slate-600 mt-0.5 tabular-nums">
                Poly: {formatIndianNumber(visibleIoTotals.inwardPolyKg, 2)} · Cotton: {formatIndianNumber(visibleIoTotals.inwardCottonKg, 2)}
              </div>
            </div>

            <div className="bg-white border border-blue-200 rounded-md p-3">
              <div className="text-[11px] font-semibold text-[#1D4ED8]">
                {t(lang, 'colDispatch')} <span className="font-mono">({ioSummary.fromDate} → {ioSummary.toDate})</span>
              </div>
              <div className="text-base font-bold font-mono text-[#1D4ED8] mt-0.5 tabular-nums">
                {formatIndianNumber(visibleIoTotals.dispatchCombinedKg, 2)} kg
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {lang === 'hi' ? 'कुल डिस्पैच वजन' : 'Combined dispatch weight'}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-md p-3">
              <div className="text-[11px] font-semibold text-slate-500">
                {t(lang, 'colTotalBalance')} <span className="font-mono">(≤ {ioSummary.toDate})</span>
              </div>
              <div
                className={`text-base font-bold font-mono mt-0.5 tabular-nums ${
                  round2(visibleIoTotals.openingBalanceKg + visibleIoTotals.inwardNetKg - visibleIoTotals.dispatchCombinedKg) < 0
                    ? 'text-[#9F1239]'
                    : 'text-slate-900'
                }`}
              >
                {formatIndianNumber(
                  round2(visibleIoTotals.openingBalanceKg + visibleIoTotals.inwardNetKg - visibleIoTotals.dispatchCombinedKg),
                  2
                )}{' '}
                kg
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {lang === 'hi' ? 'ओपनिंग + इनवर्ड − डिस्पैच' : 'Opening + Inward − Dispatch'}
              </div>
            </div>
          </div>
        </div>

        {/* Party-wise Inward & Outward Register Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs sm:text-[13px]" data-testid="party-io-summary-table">
            <thead>
              <tr className="bg-[#DBEAFE] text-slate-900 border-b border-slate-400">
                <th colSpan={2} className="py-2 px-3 text-left font-bold border-r border-slate-400">
                  {t(lang, 'ioSummaryTitle')}
                </th>
                <th colSpan={3} className="py-2 px-3 text-center font-semibold border-r border-slate-400">
                  {t(lang, 'fromLabel')}: <span className="font-mono font-bold">{ioSummary.fromDate}</span>
                </th>
                <th colSpan={3} className="py-2 px-3 text-center font-semibold">
                  {t(lang, 'toLabel')}: <span className="font-mono font-bold">{ioSummary.toDate}</span>
                </th>
              </tr>
              <tr className="bg-[#EFF6FF] text-slate-900 border-b border-slate-400">
                <th className="py-2 px-2.5 text-center font-semibold border-r border-slate-300 w-12">
                  {t(lang, 'colSrNo')}
                </th>
                <th className="py-2 px-3 text-left font-semibold border-r border-slate-300 min-w-[190px]">
                  {t(lang, 'colPartyName')}
                </th>
                <th className="py-2 px-3 text-right font-semibold border-r border-slate-300 whitespace-nowrap">
                  <div>{t(lang, 'colOpeningBalance')}</div>
                  <div className="text-[10px] font-mono font-normal text-slate-500">
                    {lang === 'hi' ? `${ioSummary.fromDate} से पूर्व` : `< ${ioSummary.fromDate}`}
                  </div>
                </th>
                <th className="py-2 px-3 text-right font-semibold text-emerald-800 border-r border-slate-300 whitespace-nowrap">
                  <div>{t(lang, 'colInwardPoly')}</div>
                  <div className="text-[10px] font-mono font-normal text-emerald-700/80">(kg)</div>
                </th>
                <th className="py-2 px-3 text-right font-semibold text-emerald-800 border-r border-slate-300 whitespace-nowrap">
                  <div>{t(lang, 'colInwardCotton')}</div>
                  <div className="text-[10px] font-mono font-normal text-emerald-700/80">(kg)</div>
                </th>
                <th className="py-2 px-3 text-right font-semibold text-emerald-900 border-r border-slate-300 whitespace-nowrap">
                  <div>{t(lang, 'colInward')}</div>
                  <div className="text-[10px] font-mono font-normal text-slate-500">Total (kg)</div>
                </th>
                <th className="py-2 px-3 text-right font-semibold text-[#1D4ED8] border-r border-slate-300 whitespace-nowrap">
                  <div>{t(lang, 'colDispatch')}</div>
                  <div className="text-[10px] font-mono font-normal text-blue-700/80">Total (kg)</div>
                </th>
                <th className="py-2 px-3 text-right font-semibold whitespace-nowrap">
                  <div>{t(lang, 'colTotalBalance')}</div>
                  <div className="text-[10px] font-mono font-normal text-slate-500">
                    {lang === 'hi' ? `${ioSummary.toDate} तक` : `≤ ${ioSummary.toDate}`}
                  </div>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-300">
              {visibleIoRows.map((row, idx) => {
                const isExpanded = expandedIoPartyId === row.partyId;
                const rowTotalBalance = round2(row.openingBalanceKg + row.inwardNetKg - row.dispatchCombinedKg);
                const isClosingNegative = rowTotalBalance < 0;
                const partyLedger = isExpanded
                  ? buildPartyChallanLedger(parties, entries, ioSummary.fromDate, ioSummary.toDate, {
                      partyId: row.partyId,
                    })
                  : null;

                return (
                  <React.Fragment key={row.partyId}>
                    <tr
                      onClick={() => setExpandedIoPartyId(isExpanded ? null : row.partyId)}
                      className={`cursor-pointer transition-colors ${
                        isExpanded ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-2.5 text-center font-mono text-slate-700 border-r border-slate-300 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 border-r border-slate-300">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5">
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <span>{row.partyName}</span>
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 whitespace-nowrap">
                            {row.inwardEntriesCount} in · {row.dispatchEntriesCount} out
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800 border-r border-slate-300 tabular-nums">
                        {formatIndianNumber(row.openingBalanceKg, row.openingBalanceKg % 1 === 0 ? 0 : 2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-800 border-r border-slate-300 tabular-nums">
                        {formatIndianNumber(row.inwardPolyKg, row.inwardPolyKg % 1 === 0 ? 0 : 2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-800 border-r border-slate-300 tabular-nums">
                        {formatIndianNumber(row.inwardCottonKg, row.inwardCottonKg % 1 === 0 ? 0 : 2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-900 border-r border-slate-300 tabular-nums">
                        {formatIndianNumber(row.inwardNetKg, row.inwardNetKg % 1 === 0 ? 0 : 2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[#1D4ED8] border-r border-slate-300 tabular-nums">
                        {formatIndianNumber(row.dispatchCombinedKg, row.dispatchCombinedKg % 1 === 0 ? 0 : 2)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums ${
                          isClosingNegative ? 'bg-[#FBCFD4] text-[#9F1239]' : 'text-slate-900'
                        }`}
                      >
                        {formatIndianNumber(rowTotalBalance, rowTotalBalance % 1 === 0 ? 0 : 2)}
                      </td>
                    </tr>

                    {isExpanded && partyLedger && (
                      <tr className="bg-slate-50/90">
                        <td colSpan={8} className="p-3 border-t border-slate-200">
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <div className="text-xs font-semibold text-slate-800">
                              {row.partyName} — Challan &amp; Date-wise Statement ({ioSummary.fromDate} → {ioSummary.toDate})
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setIoPartyFilter(row.partyId);
                              }}
                              className="text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                            >
                              {lang === 'hi' ? 'केवल यह पार्टी फ़िल्टर करें' : 'Focus this party'}
                            </button>
                          </div>
                          <div className="overflow-x-auto bg-white border border-slate-200 rounded">
                            <table className="w-full text-xs border-collapse">
                              <thead>
                                <tr className="bg-slate-100 text-slate-600 border-b border-slate-200">
                                  <th className="py-1.5 px-2.5 text-left font-semibold">{t(lang, 'colDate')}</th>
                                  <th className="py-1.5 px-2.5 text-left font-semibold">{t(lang, 'colChallanNo')}</th>
                                  <th className="py-1.5 px-2.5 text-left font-semibold">{t(lang, 'colMovement')}</th>
                                  <th className="py-1.5 px-2.5 text-left font-semibold">Yarn Spec</th>
                                  <th className="py-1.5 px-2.5 text-right font-semibold text-emerald-800">{t(lang, 'colInwardPoly')}</th>
                                  <th className="py-1.5 px-2.5 text-right font-semibold text-emerald-800">{t(lang, 'colInwardCotton')}</th>
                                  <th className="py-1.5 px-2.5 text-right font-semibold text-emerald-900">{t(lang, 'colInward')} (kg)</th>
                                  <th className="py-1.5 px-2.5 text-right font-semibold text-[#1D4ED8]">{t(lang, 'colDispatch')} (kg)</th>
                                  <th className="py-1.5 px-2.5 text-right font-semibold">{t(lang, 'colRunningBalance')}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                <tr className="bg-slate-50/80 text-slate-700 font-medium">
                                  <td className="py-1.5 px-2.5 font-mono text-[11px]">&lt; {ioSummary.fromDate}</td>
                                  <td className="py-1.5 px-2.5 font-mono">—</td>
                                  <td className="py-1.5 px-2.5 font-semibold" colSpan={2}>
                                    {t(lang, 'colOpeningBalance')}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-right font-mono">—</td>
                                  <td className="py-1.5 px-2.5 text-right font-mono">—</td>
                                  <td className="py-1.5 px-2.5 text-right font-mono">—</td>
                                  <td className="py-1.5 px-2.5 text-right font-mono">—</td>
                                  <td className="py-1.5 px-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                                    {formatIndianNumber(partyLedger.openingBalanceKg, 2)}
                                  </td>
                                </tr>
                                {partyLedger.entries.length === 0 ? (
                                  <tr>
                                    <td colSpan={9} className="py-2.5 px-2.5 text-center text-slate-500">
                                      No approved challan entries in this date window.
                                    </td>
                                  </tr>
                                ) : (
                                  partyLedger.entries.map((ent) => (
                                    <tr key={ent.entryId}>
                                      <td className="py-1.5 px-2.5 font-mono text-slate-700 whitespace-nowrap">{ent.entryDate}</td>
                                      <td className="py-1.5 px-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">{ent.challanNo}</td>
                                      <td className="py-1.5 px-2.5 uppercase font-semibold whitespace-nowrap">
                                        <span
                                          className={
                                            ent.entryType === 'receive'
                                              ? 'text-emerald-700'
                                              : ent.entryType === 'return'
                                              ? 'text-amber-700'
                                              : 'text-[#1D4ED8]'
                                          }
                                        >
                                          {ent.entryType === 'receive'
                                            ? 'Inward Receive'
                                            : ent.entryType === 'return'
                                            ? 'Inward Return'
                                            : 'Outward Dispatch'}
                                        </span>
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">{ent.productName}</td>
                                      <td className="py-1.5 px-2.5 text-right font-mono text-emerald-800 tabular-nums">
                                        {ent.inwardPolyKg === 0
                                          ? '—'
                                          : `${ent.inwardPolyKg > 0 ? '+' : ''}${formatIndianNumber(ent.inwardPolyKg, 2)}`}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono text-emerald-800 tabular-nums">
                                        {ent.inwardCottonKg === 0
                                          ? '—'
                                          : `${ent.inwardCottonKg > 0 ? '+' : ''}${formatIndianNumber(ent.inwardCottonKg, 2)}`}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono font-semibold text-emerald-900 tabular-nums">
                                        {ent.inwardKg === 0
                                          ? '—'
                                          : `${ent.inwardKg > 0 ? '+' : ''}${formatIndianNumber(ent.inwardKg, 2)}`}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono font-semibold text-[#1D4ED8] tabular-nums">
                                        {ent.dispatchCombinedKg === 0
                                          ? '—'
                                          : formatIndianNumber(ent.dispatchCombinedKg, 2)}
                                      </td>
                                      <td
                                        className={`py-1.5 px-2.5 text-right font-mono font-semibold tabular-nums ${
                                          ent.runningBalanceKg < 0 ? 'text-[#9F1239]' : 'text-slate-900'
                                        }`}
                                      >
                                        {formatIndianNumber(ent.runningBalanceKg, 2)}
                                      </td>
                                    </tr>
                                  ))
                                )}
                                <tr className="bg-blue-50/70 border-t border-slate-300 font-bold text-slate-900">
                                  <td className="py-1.5 px-2.5 font-mono text-[11px]">≤ {ioSummary.toDate}</td>
                                  <td className="py-1.5 px-2.5 font-mono">—</td>
                                  <td className="py-1.5 px-2.5" colSpan={2}>
                                    {t(lang, 'colTotalBalance')}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-right font-mono text-emerald-800 tabular-nums">
                                    {formatIndianNumber(partyLedger.totalInwardPolyKg, 2)}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-right font-mono text-emerald-800 tabular-nums">
                                    {formatIndianNumber(partyLedger.totalInwardCottonKg, 2)}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-right font-mono text-emerald-900 tabular-nums">
                                    {formatIndianNumber(partyLedger.totalInwardKg, 2)}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-right font-mono text-[#1D4ED8] tabular-nums">
                                    {formatIndianNumber(partyLedger.totalDispatchCombinedKg, 2)}
                                  </td>
                                  <td
                                    className={`py-1.5 px-2.5 text-right font-mono tabular-nums ${
                                      round2(partyLedger.openingBalanceKg + partyLedger.totalInwardKg - partyLedger.totalDispatchCombinedKg) < 0
                                        ? 'text-[#9F1239]'
                                        : 'text-slate-950'
                                    }`}
                                  >
                                    {formatIndianNumber(
                                      round2(partyLedger.openingBalanceKg + partyLedger.totalInwardKg - partyLedger.totalDispatchCombinedKg),
                                      2
                                    )}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>

            <tfoot>
              <tr className="bg-[#DBEAFE] border-t-2 border-slate-400 text-slate-950 font-bold">
                <td colSpan={2} className="py-2.5 px-3 text-center border-r border-slate-400">
                  {t(lang, 'grandTotal')}
                </td>
                <td className="py-2.5 px-3 text-right font-mono border-r border-slate-300 tabular-nums">
                  {formatIndianNumber(visibleIoTotals.openingBalanceKg, 2)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-emerald-900 border-r border-slate-300 tabular-nums">
                  {formatIndianNumber(visibleIoTotals.inwardPolyKg, 2)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-emerald-900 border-r border-slate-300 tabular-nums">
                  {formatIndianNumber(visibleIoTotals.inwardCottonKg, 2)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-emerald-950 border-r border-slate-300 tabular-nums">
                  {formatIndianNumber(visibleIoTotals.inwardNetKg, 2)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-[#1D4ED8] border-r border-slate-300 tabular-nums">
                  {formatIndianNumber(visibleIoTotals.dispatchCombinedKg, 2)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  {formatIndianNumber(
                    round2(visibleIoTotals.openingBalanceKg + visibleIoTotals.inwardNetKg - visibleIoTotals.dispatchCombinedKg),
                    2
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Party-wise Challan & Date-wise Entry Register (Always Visible) */}
        <div className="border-t-2 border-slate-300">
          <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900">
                {t(lang, 'challanLedgerTitle')}{' '}
                <span className="font-mono text-xs font-semibold text-slate-500">
                  ({challanLedger.entries.length})
                </span>
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">{t(lang, 'challanLedgerSubtitle')}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex p-0.5 bg-slate-200/80 rounded-md gap-0.5">
                {(['all', 'inward', 'dispatch'] as const).map((mf) => (
                  <button
                    key={mf}
                    type="button"
                    onClick={() => setChallanMoveFilter(mf)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                      challanMoveFilter === mf
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mf === 'all'
                      ? t(lang, 'filterAll')
                      : mf === 'inward'
                      ? t(lang, 'colInward')
                      : t(lang, 'colDispatch')}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  id="io-challan-search"
                  type="text"
                  aria-label="Search challan number, party, or date"
                  value={challanSearchQuery}
                  onChange={(e) => setChallanSearchQuery(e.target.value)}
                  placeholder={t(lang, 'searchChallanDatePlaceholder')}
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#1D4ED8] w-56"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table
              className="w-full border-collapse text-xs"
              data-testid="party-challan-ledger-table"
            >
              <thead>
                <tr className="bg-slate-100 text-slate-900 border-b border-slate-300">
                  <th className="py-2 px-2 text-left font-semibold border-r border-slate-200 whitespace-nowrap">
                    {t(lang, 'colDate')}
                  </th>
                  <th className="py-2 px-2 text-left font-semibold border-r border-slate-200 whitespace-nowrap">
                    {t(lang, 'colChallanNo')}
                  </th>
                  <th className="py-2 px-2 text-left font-semibold border-r border-slate-200 min-w-[115px]">
                    {t(lang, 'colPartyName')}
                  </th>
                  <th className="py-2 px-2 text-left font-semibold border-r border-slate-200 whitespace-nowrap">
                    {t(lang, 'colMovement')}
                  </th>
                  <th className="py-2 px-2 text-left font-semibold border-r border-slate-200 min-w-[100px]">
                    Yarn Spec
                  </th>
                  <th className="py-2 px-2 text-right font-semibold text-emerald-800 border-r border-slate-200 whitespace-nowrap">
                    {t(lang, 'colInwardPoly')}
                  </th>
                  <th className="py-2 px-2 text-right font-semibold text-emerald-800 border-r border-slate-200 whitespace-nowrap">
                    {t(lang, 'colInwardCotton')}
                  </th>
                  <th className="py-2 px-2 text-right font-semibold text-emerald-900 border-r border-slate-200 whitespace-nowrap">
                    {t(lang, 'colInward')} (kg)
                  </th>
                  <th className="py-2 px-2 text-right font-semibold text-[#1D4ED8] border-r border-slate-200 whitespace-nowrap">
                    {t(lang, 'colDispatch')} (kg)
                  </th>
                  <th className="py-2 px-2 text-right font-semibold whitespace-nowrap">
                    {t(lang, 'colRunningBalance')}
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200">
                {/* Opening Balance Reference Row (single total — NO Poly/Cotton split) */}
                <tr className="bg-slate-50/90 text-slate-800 font-medium">
                  <td className="py-2 px-2 font-mono text-[11px] border-r border-slate-200 whitespace-nowrap">
                    &lt; {challanLedger.fromDate}
                  </td>
                  <td className="py-2 px-2 font-mono border-r border-slate-200">—</td>
                  <td className="py-2 px-2 font-semibold border-r border-slate-200" colSpan={3}>
                    {t(lang, 'colOpeningBalance')}{' '}
                    <span className="text-[11px] font-normal text-slate-500">
                      ({ioPartyFilter === 'all' ? t(lang, 'allPartiesFilter') : visibleIoRows[0]?.partyName ?? ''})
                    </span>
                  </td>
                  <td className="py-2 px-2 text-right font-mono border-r border-slate-200">—</td>
                  <td className="py-2 px-2 text-right font-mono border-r border-slate-200">—</td>
                  <td className="py-2 px-2 text-right font-mono border-r border-slate-200">—</td>
                  <td className="py-2 px-2 text-right font-mono border-r border-slate-200">—</td>
                  <td className="py-2 px-2 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    {formatIndianNumber(challanLedger.openingBalanceKg, 2)}
                  </td>
                </tr>

                {challanLedger.entries.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-6 px-3 text-center text-xs text-slate-500">
                      No approved challan entries match this date window and filter.
                    </td>
                  </tr>
                ) : (
                  challanLedger.entries.map((ent) => {
                    const isRunNegative = ent.runningBalanceKg < 0;
                    return (
                      <tr key={ent.entryId} className="hover:bg-slate-50/70">
                        <td className="py-2 px-2 font-mono text-slate-700 border-r border-slate-200 whitespace-nowrap">
                          {ent.entryDate}
                        </td>
                        <td className="py-2 px-2 font-mono font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                          <div>{ent.challanNo}</div>
                          {ent.lotNo && (
                            <div className="text-[10px] font-semibold text-[#1D4ED8]">{ent.lotNo}</div>
                          )}
                        </td>
                        <td className="py-2 px-2 font-medium text-slate-900 border-r border-slate-200">
                          {ent.partyName}
                        </td>
                        <td className="py-2 px-2 text-[11px] uppercase font-semibold border-r border-slate-200 whitespace-nowrap">
                          <span
                            className={
                              ent.entryType === 'receive'
                                ? 'text-emerald-700'
                                : ent.entryType === 'return'
                                ? 'text-amber-700'
                                : 'text-[#1D4ED8]'
                            }
                          >
                            {ent.entryType === 'receive'
                              ? 'Receive'
                              : ent.entryType === 'return'
                              ? 'Return'
                              : 'Dispatch'}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-slate-700 border-r border-slate-200">
                          {ent.productName}
                        </td>
                        <td className="py-2 px-2 text-right font-mono border-r border-slate-200 tabular-nums whitespace-nowrap">
                          {ent.inwardPolyKg === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <span className={ent.inwardPolyKg > 0 ? 'text-emerald-800' : 'text-amber-800'}>
                              {ent.inwardPolyKg > 0 ? '+' : ''}
                              {formatIndianNumber(ent.inwardPolyKg, ent.inwardPolyKg % 1 === 0 ? 0 : 2)}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right font-mono border-r border-slate-200 tabular-nums whitespace-nowrap">
                          {ent.inwardCottonKg === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <span className={ent.inwardCottonKg > 0 ? 'text-emerald-800' : 'text-amber-800'}>
                              {ent.inwardCottonKg > 0 ? '+' : ''}
                              {formatIndianNumber(ent.inwardCottonKg, ent.inwardCottonKg % 1 === 0 ? 0 : 2)}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right font-mono border-r border-slate-200 tabular-nums whitespace-nowrap">
                          {ent.inwardKg === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <span
                              className={`font-semibold ${
                                ent.inwardKg > 0 ? 'text-emerald-900' : 'text-amber-800'
                              }`}
                            >
                              {ent.inwardKg > 0 ? '+' : ''}
                              {formatIndianNumber(ent.inwardKg, ent.inwardKg % 1 === 0 ? 0 : 2)}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right font-mono border-r border-slate-200 tabular-nums whitespace-nowrap">
                          {ent.dispatchCombinedKg === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <span className="font-bold text-[#1D4ED8]">
                              {formatIndianNumber(
                                ent.dispatchCombinedKg,
                                ent.dispatchCombinedKg % 1 === 0 ? 0 : 2
                              )}
                            </span>
                          )}
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            isRunNegative ? 'bg-[#FBCFD4] text-[#9F1239]' : 'text-slate-900'
                          }`}
                        >
                          {formatIndianNumber(
                            ent.runningBalanceKg,
                            ent.runningBalanceKg % 1 === 0 ? 0 : 2
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>

              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 text-slate-950 font-bold">
                  <td className="py-2.5 px-2 font-mono text-[11px] border-r border-slate-200 whitespace-nowrap">
                    ≤ {challanLedger.toDate}
                  </td>
                  <td className="py-2.5 px-2 font-mono border-r border-slate-200">—</td>
                  <td className="py-2.5 px-2 border-r border-slate-200" colSpan={3}>
                    {t(lang, 'colTotalBalance')} ({challanLedger.fromDate} → {challanLedger.toDate})
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-emerald-800 border-r border-slate-200 tabular-nums whitespace-nowrap">
                    {formatIndianNumber(challanLedger.totalInwardPolyKg, 2)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-emerald-800 border-r border-slate-200 tabular-nums whitespace-nowrap">
                    {formatIndianNumber(challanLedger.totalInwardCottonKg, 2)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-emerald-900 border-r border-slate-200 tabular-nums whitespace-nowrap">
                    {formatIndianNumber(challanLedger.totalInwardKg, 2)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-[#1D4ED8] border-r border-slate-200 tabular-nums whitespace-nowrap">
                    {formatIndianNumber(challanLedger.totalDispatchCombinedKg, 2)}
                  </td>
                  <td
                    className={`py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${
                      round2(challanLedger.openingBalanceKg + challanLedger.totalInwardKg - challanLedger.totalDispatchCombinedKg) < 0
                        ? 'bg-[#FBCFD4] text-[#9F1239]'
                        : 'text-slate-950'
                    }`}
                  >
                    {formatIndianNumber(
                      round2(challanLedger.openingBalanceKg + challanLedger.totalInwardKg - challanLedger.totalDispatchCombinedKg),
                      2
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </section>

      {/* WhatsApp Daily Stock Share Modal */}
      {showShareModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t(lang, 'shareDailyWhatsApp')}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">{t(lang, 'shareDailyWhatsApp')}</h3>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                aria-label="Close WhatsApp share modal"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label htmlFor="wa-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'partyPhoneLabel')} (optional)
              </label>
              <input
                id="wa-phone"
                type="tel"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="9825100101"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>

            <pre className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed">
              {dailyWhatsAppText}
            </pre>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(dailyWhatsAppText).catch(() => {});
                  setShowShareModal(false);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Copy Text
              </button>
              <a
                href={buildWhatsAppUrl(whatsappNumber, dailyWhatsAppText)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] rounded-md hover:bg-green-800"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Open WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* 1-Page A4 Printable Format Modal (Auto Portrait / Landscape) */}
      {showPrintModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t(lang, 'printOnePage')}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-5 overflow-y-auto"
        >
          <div
            className={`w-full ${
              resolvedPrintOrientation === 'landscape' ? 'max-w-[1120px]' : 'max-w-[840px]'
            } max-h-[94vh] bg-white rounded-lg shadow-2xl border border-slate-300 flex flex-col overflow-hidden transition-[max-width] duration-200`}
          >
            {/* Modal Toolbar (hidden in @media print) */}
            <div className="no-print flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-100 border-b border-slate-200 shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {t(lang, 'printOnePage')} — A4{' '}
                  {resolvedPrintOrientation === 'landscape' ? 'Landscape' : 'Portrait'}
                  {printOrientationPref === 'auto' && (
                    <span className="ml-1.5 text-[11px] font-medium text-[#1D4ED8]">(Auto)</span>
                  )}
                </h3>
                <p className="text-[11px] text-slate-600">
                  {ioPartyFilter === 'all'
                    ? `${t(lang, 'allPartiesFilter')} (${visibleIoRows.length})`
                    : visibleIoRows[0]?.partyName ?? ''}{' '}
                  · {ioSummary.fromDate} → {ioSummary.toDate}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Print page orientation"
                  className="inline-flex p-0.5 bg-slate-200/80 rounded-md gap-0.5"
                >
                  {(['auto', 'portrait', 'landscape'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPrintOrientationPref(mode)}
                      className={`px-2 py-1 text-[11px] font-semibold rounded transition-colors ${
                        printOrientationPref === mode
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mode === 'auto'
                        ? `Auto (${resolvedPrintOrientation === 'landscape' ? 'Land.' : 'Port.'})`
                        : mode === 'portrait'
                        ? 'Portrait'
                        : 'Landscape'}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    exportPartyInwardOutwardSummaryPdf(
                      {
                        fromDate: ioSummary.fromDate,
                        toDate: ioSummary.toDate,
                        rows: visibleIoRows,
                        totals: visibleIoTotals,
                      },
                      challanLedger,
                      printOrientationPref
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t(lang, 'exportSummaryPdf')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleTriggerPrint}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-blue-800"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Page</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrintModal(false)}
                  aria-label="Close printable preview"
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Single-Page Printable Sheet Container */}
            <div className="overflow-y-auto p-4 sm:p-5 bg-slate-200/60">
              <div
                id="party-recon-print-sheet"
                data-orientation={resolvedPrintOrientation}
                className={`bg-white border border-slate-300 rounded-sm text-slate-900 mx-auto ${
                  resolvedPrintOrientation === 'landscape' ? 'p-4 space-y-2.5' : 'p-5 space-y-3'
                }`}
              >
                {/* Sheet Header */}
                <div className="flex items-start justify-between gap-3 border-b-2 border-slate-800 pb-2.5">
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-slate-950">
                      Neelam Textile — Party-wise Reconciliation Statement
                    </h2>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Party:{' '}
                      <span className="font-semibold text-slate-900">
                        {ioPartyFilter === 'all'
                          ? `All Active Parties (${visibleIoRows.length})`
                          : visibleIoRows[0]?.partyName ?? ''}
                      </span>{' '}
                      | Period:{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {ioSummary.fromDate} to {ioSummary.toDate}
                      </span>
                    </p>
                  </div>
                  <div className="text-right text-[10px] text-slate-500 font-mono">
                    <div>
                      1-Page A4 {resolvedPrintOrientation === 'landscape' ? 'Landscape' : 'Portrait'}
                    </div>
                    <div>Generated: {new Date().toISOString().slice(0, 10)}</div>
                  </div>
                </div>

                {/* 4-Box Compact Summary Strip (Poly/Cotton ONLY in Inward) */}
                <div className="grid grid-cols-4 gap-2">
                  <div className="border border-slate-300 rounded p-2 bg-slate-50/70">
                    <div className="text-[9.5px] font-semibold text-slate-600 uppercase">
                      Opening (&lt; {ioSummary.fromDate})
                    </div>
                    <div className="text-sm font-bold font-mono text-slate-950 mt-0.5 tabular-nums">
                      {formatIndianNumber(visibleIoTotals.openingBalanceKg, 2)} kg
                    </div>
                  </div>

                  <div className="border border-emerald-300 rounded p-2 bg-emerald-50/40">
                    <div className="text-[9.5px] font-semibold text-emerald-800 uppercase">
                      Inward (Poly &amp; Cotton)
                    </div>
                    <div className="text-sm font-bold font-mono text-emerald-900 mt-0.5 tabular-nums">
                      {formatIndianNumber(visibleIoTotals.inwardNetKg, 2)} kg
                    </div>
                    <div className="text-[9px] font-mono text-slate-600 tabular-nums flex flex-wrap gap-x-2">
                      <span className="whitespace-nowrap">Poly: {formatIndianNumber(visibleIoTotals.inwardPolyKg, 2)}</span>
                      <span className="whitespace-nowrap">Cotton: {formatIndianNumber(visibleIoTotals.inwardCottonKg, 2)}</span>
                    </div>
                  </div>

                  <div className="border border-blue-300 rounded p-2 bg-blue-50/40">
                    <div className="text-[9.5px] font-semibold text-[#1D4ED8] uppercase">
                      Dispatch (Combined)
                    </div>
                    <div className="text-sm font-bold font-mono text-[#1D4ED8] mt-0.5 tabular-nums">
                      {formatIndianNumber(visibleIoTotals.dispatchCombinedKg, 2)} kg
                    </div>
                  </div>

                  <div className="border border-slate-400 rounded p-2 bg-slate-100/80">
                    <div className="text-[9.5px] font-semibold text-slate-700 uppercase">
                      Total Balance (≤ {ioSummary.toDate})
                    </div>
                    <div
                      className={`text-sm font-bold font-mono mt-0.5 tabular-nums ${
                        round2(visibleIoTotals.openingBalanceKg + visibleIoTotals.inwardNetKg - visibleIoTotals.dispatchCombinedKg) < 0
                          ? 'text-[#9F1239]'
                          : 'text-slate-950'
                      }`}
                    >
                      {formatIndianNumber(
                        round2(visibleIoTotals.openingBalanceKg + visibleIoTotals.inwardNetKg - visibleIoTotals.dispatchCombinedKg),
                        2
                      )}{' '}
                      kg
                    </div>
                    <div className="text-[9px] text-slate-500">Opening + Inward − Dispatch</div>
                  </div>
                </div>

                {/* Party-wise Summary Table (shown when viewing multiple parties) */}
                {visibleIoRows.length > 1 && (
                  <div>
                    <div className="text-[11px] font-bold text-slate-800 mb-1">
                      Party-wise Summary (kg)
                    </div>
                    <table className="w-full border-collapse text-[10.5px]">
                      <thead>
                        <tr className="bg-[#DBEAFE] text-slate-900 border border-slate-400">
                          <th className="py-1 px-1.5 text-center border-r border-slate-300">Sr</th>
                          <th className="py-1 px-2 text-left border-r border-slate-300">Party Name</th>
                          <th className="py-1 px-2 text-right border-r border-slate-300">Opening</th>
                          <th className="py-1 px-2 text-right border-r border-slate-300">Inward Poly</th>
                          <th className="py-1 px-2 text-right border-r border-slate-300">Inward Cotton</th>
                          <th className="py-1 px-2 text-right border-r border-slate-300">Total Inward</th>
                          <th className="py-1 px-2 text-right border-r border-slate-300">Dispatch</th>
                          <th className="py-1 px-2 text-right">Total Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleIoRows.map((row, i) => {
                          const totalBal = round2(row.openingBalanceKg + row.inwardNetKg - row.dispatchCombinedKg);
                          return (
                            <tr key={row.partyId} className="border-x border-b border-slate-300">
                              <td className="py-1 px-1.5 text-center font-mono border-r border-slate-200">{i + 1}</td>
                              <td className="py-1 px-2 font-medium border-r border-slate-200">{row.partyName}</td>
                              <td className="py-1 px-2 text-right font-mono border-r border-slate-200 tabular-nums">
                                {formatIndianNumber(row.openingBalanceKg, 2)}
                              </td>
                              <td className="py-1 px-2 text-right font-mono border-r border-slate-200 tabular-nums">
                                {formatIndianNumber(row.inwardPolyKg, 2)}
                              </td>
                              <td className="py-1 px-2 text-right font-mono border-r border-slate-200 tabular-nums">
                                {formatIndianNumber(row.inwardCottonKg, 2)}
                              </td>
                              <td className="py-1 px-2 text-right font-mono font-semibold border-r border-slate-200 tabular-nums">
                                {formatIndianNumber(row.inwardNetKg, 2)}
                              </td>
                              <td className="py-1 px-2 text-right font-mono font-semibold text-[#1D4ED8] border-r border-slate-200 tabular-nums">
                                {formatIndianNumber(row.dispatchCombinedKg, 2)}
                              </td>
                              <td
                                className={`py-1 px-2 text-right font-mono font-bold tabular-nums ${
                                  totalBal < 0 ? 'bg-[#FBCFD4] text-[#9F1239]' : 'text-slate-950'
                                }`}
                              >
                                {formatIndianNumber(totalBal, 2)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-[#DBEAFE] border border-slate-400 font-bold">
                          <td colSpan={2} className="py-1 px-2 text-center border-r border-slate-300">
                            Grand Total
                          </td>
                          <td className="py-1 px-2 text-right font-mono border-r border-slate-300 tabular-nums">
                            {formatIndianNumber(visibleIoTotals.openingBalanceKg, 2)}
                          </td>
                          <td className="py-1 px-2 text-right font-mono border-r border-slate-300 tabular-nums">
                            {formatIndianNumber(visibleIoTotals.inwardPolyKg, 2)}
                          </td>
                          <td className="py-1 px-2 text-right font-mono border-r border-slate-300 tabular-nums">
                            {formatIndianNumber(visibleIoTotals.inwardCottonKg, 2)}
                          </td>
                          <td className="py-1 px-2 text-right font-mono border-r border-slate-300 tabular-nums">
                            {formatIndianNumber(visibleIoTotals.inwardNetKg, 2)}
                          </td>
                          <td className="py-1 px-2 text-right font-mono text-[#1D4ED8] border-r border-slate-300 tabular-nums">
                            {formatIndianNumber(visibleIoTotals.dispatchCombinedKg, 2)}
                          </td>
                          <td className="py-1 px-2 text-right font-mono tabular-nums">
                            {formatIndianNumber(
                              round2(visibleIoTotals.openingBalanceKg + visibleIoTotals.inwardNetKg - visibleIoTotals.dispatchCombinedKg),
                              2
                            )}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}

                {/* Challan & Date-wise Entries Table */}
                <div>
                  <div className="text-[11px] font-bold text-slate-800 mb-1">
                    Challan &amp; Date-wise Entries ({challanLedger.fromDate} → {challanLedger.toDate})
                  </div>
                  <table className="w-full border-collapse text-[10px]">
                    <thead>
                      <tr className="bg-slate-100 text-slate-900 border border-slate-400">
                        <th className="py-1 px-1.5 text-left border-r border-slate-300">Date</th>
                        <th className="py-1 px-1.5 text-left border-r border-slate-300">Challan</th>
                        {visibleIoRows.length !== 1 && (
                          <th className="py-1 px-1.5 text-left border-r border-slate-300">Party</th>
                        )}
                        <th className="py-1 px-1.5 text-left border-r border-slate-300">Type</th>
                        {visibleIoRows.length === 1 && (
                          <th className="py-1 px-1.5 text-left border-r border-slate-300">Yarn Spec</th>
                        )}
                        <th className="py-1 px-1.5 text-right border-r border-slate-300">Inward Poly</th>
                        <th className="py-1 px-1.5 text-right border-r border-slate-300">Inward Cotton</th>
                        <th className="py-1 px-1.5 text-right border-r border-slate-300">Inward (kg)</th>
                        <th className="py-1 px-1.5 text-right border-r border-slate-300">Dispatch (kg)</th>
                        <th className="py-1 px-1.5 text-right">Running Bal.</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="bg-slate-50 border-x border-b border-slate-300 font-semibold">
                        <td className="py-1 px-1.5 font-mono border-r border-slate-200">&lt; {challanLedger.fromDate}</td>
                        <td className="py-1 px-1.5 font-mono border-r border-slate-200">—</td>
                        <td colSpan={2} className="py-1 px-1.5 border-r border-slate-200">
                          Opening Balance
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono border-r border-slate-200">—</td>
                        <td className="py-1 px-1.5 text-right font-mono border-r border-slate-200">—</td>
                        <td className="py-1 px-1.5 text-right font-mono border-r border-slate-200">—</td>
                        <td className="py-1 px-1.5 text-right font-mono border-r border-slate-200">—</td>
                        <td className="py-1 px-1.5 text-right font-mono font-bold tabular-nums">
                          {formatIndianNumber(challanLedger.openingBalanceKg, 2)}
                        </td>
                      </tr>
                      {challanLedger.entries.map((ent) => (
                        <tr key={ent.entryId} className="border-x border-b border-slate-200">
                          <td className="py-1 px-1.5 font-mono border-r border-slate-200 whitespace-nowrap">{ent.entryDate}</td>
                          <td className="py-1 px-1.5 font-mono font-semibold border-r border-slate-200 whitespace-nowrap">{ent.challanNo}</td>
                          {visibleIoRows.length !== 1 && (
                            <td className="py-1 px-1.5 border-r border-slate-200">{ent.partyName}</td>
                          )}
                          <td className="py-1 px-1.5 border-r border-slate-200 whitespace-nowrap">
                            {ent.entryType === 'receive' ? 'Receive' : ent.entryType === 'return' ? 'Return' : 'Dispatch'}
                          </td>
                          {visibleIoRows.length === 1 && (
                            <td className="py-1 px-1.5 border-r border-slate-200">{ent.productName}</td>
                          )}
                          <td className="py-1 px-1.5 text-right font-mono border-r border-slate-200 tabular-nums">
                            {ent.inwardPolyKg === 0 ? '—' : formatIndianNumber(ent.inwardPolyKg, 2)}
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono border-r border-slate-200 tabular-nums">
                            {ent.inwardCottonKg === 0 ? '—' : formatIndianNumber(ent.inwardCottonKg, 2)}
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono font-semibold border-r border-slate-200 tabular-nums">
                            {ent.inwardKg === 0 ? '—' : formatIndianNumber(ent.inwardKg, 2)}
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono font-semibold text-[#1D4ED8] border-r border-slate-200 tabular-nums">
                            {ent.dispatchCombinedKg === 0 ? '—' : formatIndianNumber(ent.dispatchCombinedKg, 2)}
                          </td>
                          <td
                            className={`py-1 px-1.5 text-right font-mono font-bold tabular-nums ${
                              ent.runningBalanceKg < 0 ? 'bg-[#FBCFD4] text-[#9F1239]' : 'text-slate-950'
                            }`}
                          >
                            {formatIndianNumber(ent.runningBalanceKg, 2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#DBEAFE] border border-slate-400 font-bold">
                        <td className="py-1 px-1.5 font-mono border-r border-slate-300">≤ {challanLedger.toDate}</td>
                        <td className="py-1 px-1.5 font-mono border-r border-slate-300">—</td>
                        <td colSpan={2} className="py-1 px-1.5 border-r border-slate-300">
                          Total Balance (Opening + Inward − Dispatch)
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono border-r border-slate-300 tabular-nums">
                          {formatIndianNumber(challanLedger.totalInwardPolyKg, 2)}
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono border-r border-slate-300 tabular-nums">
                          {formatIndianNumber(challanLedger.totalInwardCottonKg, 2)}
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono border-r border-slate-300 tabular-nums">
                          {formatIndianNumber(challanLedger.totalInwardKg, 2)}
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono text-[#1D4ED8] border-r border-slate-300 tabular-nums">
                          {formatIndianNumber(challanLedger.totalDispatchCombinedKg, 2)}
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono tabular-nums">
                          {formatIndianNumber(
                            round2(challanLedger.openingBalanceKg + challanLedger.totalInwardKg - challanLedger.totalDispatchCombinedKg),
                            2
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Compact Signature Footer */}
                <div className="pt-8 mt-2 grid grid-cols-3 gap-6 text-[10px] text-slate-600">
                  <div className="pt-1.5 border-t border-slate-400 text-center">Prepared By</div>
                  <div className="pt-1.5 border-t border-slate-400 text-center">Approver / Admin Sign</div>
                  <div className="pt-1.5 border-t border-slate-400 text-center">Party Confirmation</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
