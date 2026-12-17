import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, Building2, MessageCircle } from 'lucide-react';
import type {
  AppSection,
  Expenditure,
  Language,
  Machine,
  MillUnit,
  MonthlyBill,
  Party,
  UnitSummaryRow,
  YarnEntry,
} from '../types/textile';
import { t } from '../i18n/translations';
import {
  buildTop5WhatsAppMessage,
  buildWhatsAppUrl,
  calculateMachineDailyOutputKg,
  computeDashboardAnalytics,
  computeGrossMarginReport,
  formatCurrencyInr,
  formatCurrencyLakhs,
  formatIndianNumber,
  round2,
} from '../utils/yarnMath';

interface DashboardViewProps {
  parties: Party[];
  entries: YarnEntry[];
  bills: MonthlyBill[];
  expenditures?: Expenditure[];
  machines?: Machine[];
  units?: MillUnit[];
  selectedUnitId?: string;
  unitSummaries?: UnitSummaryRow[];
  totalPendingApprovals?: number;
  fromDate: string;
  toDate: string;
  todayIso: string;
  lang: Language;
  onNavigate: (section: AppSection) => void;
  onSelectUnit?: (unitId: string) => void;
  onOpenManageUnits?: () => void;
}

type TrendChartMode = 'comparison' | 'momentum';
type AlertFilter = 'all' | 'overdue' | 'upcoming';
type LeaderboardTab = 'parties' | 'products';

const PRIMARY_MACHINE_TYPES = new Set(['tfo', 'sz', 'intermingle']);

export const DashboardView: React.FC<DashboardViewProps> = ({
  parties,
  entries,
  bills,
  expenditures = [],
  machines = [],
  units = [],
  selectedUnitId = 'all',
  unitSummaries = [],
  totalPendingApprovals,
  fromDate,
  toDate,
  todayIso,
  lang,
  onNavigate,
  onSelectUnit,
  onOpenManageUnits,
}) => {
  const [trendMode, setTrendMode] = useState<TrendChartMode>('comparison');
  const [alertFilter, setAlertFilter] = useState<AlertFilter>('all');
  const [leaderboardTab, setLeaderboardTab] = useState<LeaderboardTab>('parties');

  const analytics = useMemo(
    () => computeDashboardAnalytics(parties, entries, bills, fromDate, toDate, todayIso),
    [parties, entries, bills, fromDate, toDate, todayIso]
  );

  const grossMargin = useMemo(
    () => computeGrossMarginReport(bills, expenditures, todayIso.slice(0, 7), 'calendar'),
    [bills, expenditures, todayIso]
  );

  const fleetSummary = useMemo(() => {
    const approved = machines.filter((m) => m.approvalStatus === 'approved');
    const running = approved.filter((m) => m.runStatus === 'running');
    const maintenance = approved.filter((m) => m.runStatus === 'maintenance');
    const primaryDailyOutputKg = round2(
      running
        .filter((m) => PRIMARY_MACHINE_TYPES.has(m.machineType))
        .reduce((sum, m) => sum + calculateMachineDailyOutputKg(m), 0)
    );
    return {
      totalCount: approved.length,
      runningCount: running.length,
      maintenanceCount: maintenance.length,
      idleCount: Math.max(0, approved.length - running.length - maintenance.length),
      primaryDailyOutputKg,
    };
  }, [machines]);

  const trendSummary = useMemo(() => {
    const rows = analytics.inventoryTrends;
    let totalInwardKg = 0;
    let totalDispatchKg = 0;
    for (const r of rows) {
      totalInwardKg += r.inwardKg;
      totalDispatchKg += r.dispatchKg;
    }
    const activeDays = Math.max(1, rows.length);
    return {
      totalInwardKg: round2(totalInwardKg),
      totalDispatchKg: round2(totalDispatchKg),
      netDeltaKg: round2(totalInwardKg - totalDispatchKg),
      avgDailyDispatchKg: round2(totalDispatchKg / activeDays),
    };
  }, [analytics.inventoryTrends]);

  const paymentTotals = useMemo(() => {
    const totalBilled = round2(
      analytics.paymentBreakdown.reduce((sum, seg) => sum + seg.value, 0)
    );
    const paidValue = analytics.paymentBreakdown[0]?.value ?? 0;
    const collectionPct = totalBilled > 0 ? round2((paidValue / totalBilled) * 100) : 0;
    return { totalBilled, paidValue, collectionPct };
  }, [analytics.paymentBreakdown]);

  const filteredAlerts = useMemo(() => {
    if (alertFilter === 'all') return analytics.paymentAlerts;
    return analytics.paymentAlerts.filter((a) => a.severity === alertFilter);
  }, [analytics.paymentAlerts, alertFilter]);

  const overdueAlertsCount = useMemo(
    () => analytics.paymentAlerts.filter((a) => a.severity === 'overdue').length,
    [analytics.paymentAlerts]
  );

  const upcomingAlertsCount = useMemo(
    () => analytics.paymentAlerts.filter((a) => a.severity === 'upcoming').length,
    [analytics.paymentAlerts]
  );

  const top5Message = useMemo(
    () => buildTop5WhatsAppMessage(analytics.top5Parties, analytics.top5Products, lang),
    [analytics.top5Parties, analytics.top5Products, lang]
  );

  const effectivePendingApprovals = totalPendingApprovals ?? analytics.pendingApprovalsCount;

  const stockSplitPct = useMemo(() => {
    const poly = Math.max(0, analytics.polyBalanceStockKg);
    const cotton = Math.max(0, analytics.cottonBalanceStockKg);
    const total = poly + cotton;
    if (total <= 0) return { polyPct: 50, cottonPct: 50 };
    return {
      polyPct: Math.round((poly / total) * 100),
      cottonPct: Math.round((cotton / total) * 100),
    };
  }, [analytics.polyBalanceStockKg, analytics.cottonBalanceStockKg]);

  const maxPartyKg = Math.max(1, analytics.top5Parties[0]?.totalDispatchKg ?? 1);
  const maxProductKg = Math.max(1, analytics.top5Products[0]?.totalWeightKg ?? 1);

  const formatAxisKg = (val: number): string => {
    if (val >= 1000) return `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k`;
    return String(val);
  };

  const activeUnit = useMemo(
    () => (selectedUnitId !== 'all' ? units.find((u) => u.id === selectedUnitId) ?? null : null),
    [selectedUnitId, units]
  );

  const activeUnitsCount = useMemo(() => units.filter((u) => u.active).length, [units]);

  return (
    <div className="space-y-5" data-testid="dashboard-view">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            {activeUnit ? (
              <div
                data-testid="dashboard-active-unit-highlight"
                className="inline-flex flex-wrap items-center gap-2.5 px-3.5 py-1.5 rounded-xl bg-blue-50 border-2 border-blue-300 shadow-xs"
              >
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#1D4ED8] text-white font-mono text-xs font-extrabold tracking-wide">
                  <Building2 className="w-3.5 h-3.5" />
                  {activeUnit.code}
                </span>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-blue-950 text-balance">
                  {activeUnit.name}
                </h1>
              </div>
            ) : (
              <>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 text-balance">
                  {t(lang, 'dashboardTitle')}
                </h1>
                {activeUnitsCount > 0 && (
                  <span
                    data-testid="dashboard-active-unit-highlight"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-50 border border-blue-300 text-xs font-extrabold text-blue-900 shadow-2xs"
                  >
                    <Building2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    <span>
                      {t(lang, 'allUnitsOption')} · {activeUnitsCount}{' '}
                      {lang === 'hi' ? 'यूनिट्स' : 'Units'}
                    </span>
                  </span>
                )}
              </>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
            {activeUnit && (
              <>
                {activeUnit.location && (
                  <>
                    <span className="font-sans font-semibold text-slate-700">
                      {activeUnit.location}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                  </>
                )}
                {onSelectUnit && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelectUnit('all')}
                      className="font-sans font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      {lang === 'hi' ? 'सभी यूनिट देखें' : 'View All Units'}
                    </button>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                  </>
                )}
              </>
            )}
            <span>
              {fromDate} → {toDate}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>
              {parties.length} {lang === 'hi' ? 'पार्टियां' : 'Parties'}
            </span>
            {fleetSummary.totalCount > 0 && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span>
                  {fleetSummary.runningCount}/{fleetSummary.totalCount}{' '}
                  {lang === 'hi' ? 'मशीनें चालू' : 'Machines Active'}
                </span>
              </>
            )}
          </div>
        </div>

        <a
          href={buildWhatsAppUrl('', top5Message)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] rounded-lg hover:bg-green-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>{t(lang, 'shareTop5')}</span>
        </a>
      </div>

      {/* Section 1: Unified 4-Column Executive KPI Ledger Bar */}
      <section
        aria-label="Primary Mill KPIs"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden"
      >
        {/* KPI 1: Net Raw Material Stock */}
        <button
          type="button"
          onClick={() => onNavigate('reconciliation')}
          className="text-left p-5 hover:bg-slate-50/70 transition-colors flex flex-col justify-between group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              {t(lang, 'kpiBalanceStock')}
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 transition-colors shrink-0" />
          </div>
          <div className="mt-2.5 text-[26px] leading-none font-bold font-mono text-slate-900 tabular-nums">
            {formatIndianNumber(analytics.totalBalanceStockKg, 0)}{' '}
            <span className="text-sm font-medium text-slate-500">kg</span>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="w-full h-1.5 bg-slate-100 rounded-sm overflow-hidden flex">
              <div
                className="h-full bg-[#1D4ED8]"
                style={{ width: `${stockSplitPct.polyPct}%` }}
              />
              <div
                className="h-full bg-[#0F766E]"
                style={{ width: `${stockSplitPct.cottonPct}%` }}
              />
            </div>
            <div className="text-[11px] font-mono text-slate-600 tabular-nums flex items-center justify-between gap-2 whitespace-nowrap">
              <span>
                {lang === 'hi' ? 'पॉली' : 'Poly'}: {formatIndianNumber(analytics.polyBalanceStockKg, 0)} kg
              </span>
              <span>
                {lang === 'hi' ? 'कॉटन' : 'Cotton'}: {formatIndianNumber(analytics.cottonBalanceStockKg, 0)} kg
              </span>
            </div>
          </div>
        </button>

        {/* KPI 2: Month Dispatch & Pending Bill */}
        <button
          type="button"
          onClick={() => onNavigate('billing')}
          data-testid="kpi-pending-billing-dispatch"
          className="text-left p-5 hover:bg-slate-50/70 transition-colors flex flex-col justify-between group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              {t(lang, 'kpiDispatched')}
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 transition-colors shrink-0" />
          </div>
          <div
            data-testid="kpi-month-dispatch-value"
            className="mt-2.5 text-[26px] leading-none font-bold font-mono text-slate-900 tabular-nums"
          >
            {formatIndianNumber(analytics.monthDispatchKg, 0)}{' '}
            <span className="text-sm font-medium text-slate-500">kg</span>
          </div>
          <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] font-mono tabular-nums flex items-center justify-between gap-2 whitespace-nowrap">
            <span
              data-testid="kpi-pending-bill-value"
              className={`font-semibold ${
                analytics.pendingBillingDispatchKg > 0 ? 'text-[#1D4ED8]' : 'text-emerald-700'
              }`}
            >
              {lang === 'hi' ? 'लंबित बिल (1 वर्ष)' : 'Pending (1Y)'}:{' '}
              {formatIndianNumber(analytics.pendingBillingDispatchKg, 0)} kg
            </span>
            <span className="text-slate-500">
              {analytics.pendingBillingPartyCount > 0
                ? `${analytics.pendingBillingPartyCount} ${
                    lang === 'hi'
                      ? 'पार्टी'
                      : analytics.pendingBillingPartyCount === 1
                      ? 'party'
                      : 'parties'
                  }`
                : lang === 'hi'
                ? 'सभी पूर्ण'
                : 'All billed'}
            </span>
          </div>
        </button>

        {/* KPI 3: Pending Receivables */}
        <button
          type="button"
          onClick={() => onNavigate('billing')}
          className="text-left p-5 hover:bg-slate-50/70 transition-colors flex flex-col justify-between group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              {t(lang, 'kpiReceivables')}
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 transition-colors shrink-0" />
          </div>
          <div className="mt-2.5 text-[26px] leading-none font-bold font-mono text-slate-900 tabular-nums">
            {formatCurrencyInr(analytics.totalReceivablesInr)}
          </div>
          <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] font-mono tabular-nums flex items-center justify-between gap-2 whitespace-nowrap">
            <span className={analytics.overdueInr > 0 ? 'text-rose-700 font-semibold' : 'text-emerald-700 font-semibold'}>
              {t(lang, 'overdueAmount')}: {formatCurrencyInr(analytics.overdueInr)}
            </span>
            <span className="text-slate-500">
              {paymentTotals.collectionPct.toFixed(0)}% {lang === 'hi' ? 'वसूल' : 'collected'}
            </span>
          </div>
        </button>

        {/* KPI 4: Awaiting Approval Queue */}
        <button
          type="button"
          onClick={() => onNavigate('approvals')}
          className="text-left p-5 hover:bg-slate-50/70 transition-colors flex flex-col justify-between group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              {t(lang, 'kpiPendingApprovals')}
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 transition-colors shrink-0" />
          </div>
          <div
            className={`mt-2.5 text-[26px] leading-none font-bold font-mono tabular-nums ${
              effectivePendingApprovals > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {effectivePendingApprovals}
          </div>
          <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-600 truncate">
            {effectivePendingApprovals > 0
              ? lang === 'hi'
                ? 'स्वीकृति लंबित · स्टॉक और भुगतान कतार'
                : 'Awaiting review across entries & approvals'
              : t(lang, 'noPendingApprovals')}
          </div>
        </button>
      </section>

      {/* Section 2: Mill Floor & Financial Pulse Strip (Machines · Monthly Gross Margin) */}
      <section
        aria-label="Mill Floor Operations Pulse"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 overflow-hidden"
      >
        {/* Machine Fleet Pulse */}
        <button
          type="button"
          onClick={() => onNavigate('machines')}
          className="text-left px-5 py-4 hover:bg-slate-50/70 transition-colors flex items-center justify-between gap-4 group"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-500">
              {lang === 'hi' ? 'मशीन क्षमता और स्थिति' : 'Machine Fleet Capacity'}
            </div>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-lg font-bold text-slate-900">
                {formatIndianNumber(fleetSummary.primaryDailyOutputKg, 0)} kg/day
              </span>
              <span className="text-xs text-slate-500">
                {fleetSummary.runningCount}/{fleetSummary.totalCount}{' '}
                {lang === 'hi' ? 'चालू' : 'running'}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 flex items-center gap-1.5 whitespace-nowrap">
              <span>
                {fleetSummary.idleCount} {lang === 'hi' ? 'निष्क्रिय' : 'idle'}
              </span>
              <span aria-hidden="true">·</span>
              <span className={fleetSummary.maintenanceCount > 0 ? 'text-amber-700 font-medium' : ''}>
                {fleetSummary.maintenanceCount} {lang === 'hi' ? 'रखरखाव' : 'maintenance'}
              </span>
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 shrink-0" />
        </button>

        {/* Monthly Gross Margin (Strictly Lakhs & Percentage Only) */}
        <button
          type="button"
          onClick={() => onNavigate('expenditures')}
          className="text-left px-5 py-4 hover:bg-slate-50/70 transition-colors flex items-center justify-between gap-4 group"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-500">
              {lang === 'hi' ? 'मासिक सकल मार्जिन' : 'Monthly Gross Margin'}
            </div>
            <div className="mt-1 flex items-baseline gap-2.5 font-mono tabular-nums">
              <span
                className={`text-lg font-bold ${
                  grossMargin.month.grossMarginInr >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatCurrencyLakhs(grossMargin.month.grossMarginInr)}
              </span>
              <span
                className={`text-sm font-semibold ${
                  grossMargin.month.grossMarginPct >= 0 ? 'text-slate-700' : 'text-rose-700'
                }`}
              >
                {grossMargin.month.grossMarginPct.toFixed(1)}%
              </span>
            </div>
            <div className="mt-1 text-[11px] font-mono text-slate-500">
              {grossMargin.month.rangeLabel}
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 shrink-0" />
        </button>
      </section>

      {/* Multi-Unit Breakdown Table (Shown in All Units Consolidated View) */}
      {selectedUnitId === 'all' && unitSummaries.length > 0 && (
        <section
          aria-label={t(lang, 'unitsOverviewTitle')}
          data-testid="dashboard-units-overview"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {t(lang, 'unitsOverviewTitle')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t(lang, 'unitsOverviewSubtitle')}
              </p>
            </div>
            {onOpenManageUnits && (
              <button
                type="button"
                onClick={onOpenManageUnits}
                data-testid="dashboard-manage-units-btn"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap self-start sm:self-auto"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>{t(lang, 'manageUnitsBtn')}</span>
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-5">{lang === 'hi' ? 'यूनिट' : 'Unit'}</th>
                  <th className="py-2.5 px-3 text-right">{lang === 'hi' ? 'नेट स्टॉक' : 'Net Stock'}</th>
                  <th className="py-2.5 px-3 text-right">{lang === 'hi' ? 'अवधि डिस्पैच' : 'Period Dispatch'}</th>
                  <th className="py-2.5 px-3 text-right">{lang === 'hi' ? 'मशीनें' : 'Machines'}</th>
                  <th className="py-2.5 px-3 text-right">{lang === 'hi' ? 'क्षमता / दिन' : 'Daily Capacity'}</th>
                  <th className="py-2.5 px-3 text-right">{lang === 'hi' ? 'स्टाफ' : 'Staff'}</th>
                  <th className="py-2.5 px-5 text-right">{lang === 'hi' ? 'बकाया राशि' : 'Receivables'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {unitSummaries.map((row) => (
                  <tr
                    key={row.unit.id}
                    data-testid={`dashboard-unit-row-${row.unit.id}`}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 px-5">
                      <button
                        type="button"
                        onClick={() => onSelectUnit?.(row.unit.id)}
                        className="text-left group inline-flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg bg-blue-50/90 border border-blue-200/90 hover:bg-blue-100/90 hover:border-blue-300 transition-colors min-w-0 cursor-pointer"
                      >
                        <span className="px-2 py-0.5 rounded-md bg-[#1D4ED8] text-white font-mono text-[11px] font-extrabold whitespace-nowrap">
                          {row.unit.code}
                        </span>
                        <span className="font-extrabold text-blue-950 group-hover:text-[#1D4ED8] text-[13px] truncate">
                          {row.unit.name}
                        </span>
                        {row.unit.location && (
                          <span className="hidden md:inline text-[11px] font-medium text-blue-800/70 truncate">
                            · {row.unit.location}
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatIndianNumber(row.netStockKg, 0)} kg
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatIndianNumber(row.dispatchKg, 0)} kg
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {row.runningMachinesCount}/{row.machinesCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatIndianNumber(row.dailyCapacityKg, 0)} kg
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {row.staffCount}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatCurrencyInr(row.pendingReceivablesInr)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Section 3: Primary Analytics Split (8 / 4 Columns) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left 8 Cols: Inventory & Dispatch Flow Chart */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">{t(lang, 'inventoryTrends')}</h2>
              <div className="mt-1 flex items-center gap-4 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#1D4ED8]" aria-hidden="true" />
                  <span>{lang === 'hi' ? 'इनवर्ड प्राप्ति (kg)' : 'Inward Receive (kg)'}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#0F766E]" aria-hidden="true" />
                  <span>{lang === 'hi' ? 'ट्विस्टेड डिस्पैच (kg)' : 'Twisted Dispatch (kg)'}</span>
                </span>
              </div>
            </div>

            <div
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg self-start sm:self-auto"
              role="tablist"
              aria-label="Chart view mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={trendMode === 'comparison'}
                data-testid="dashboard-chart-bars"
                onClick={() => setTrendMode('comparison')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  trendMode === 'comparison'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'hi' ? 'तुलना (Bar)' : 'Comparison'}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={trendMode === 'momentum'}
                data-testid="dashboard-chart-trend"
                onClick={() => setTrendMode('momentum')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  trendMode === 'momentum'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'hi' ? 'दैनिक प्रवाह (Area)' : 'Flow Trend'}
              </button>
            </div>
          </div>

          <div className="h-64 w-full mt-4">
            <ResponsiveContainer width="100%" height="100%">
              {trendMode === 'comparison' ? (
                <BarChart
                  data={analytics.inventoryTrends}
                  margin={{ top: 6, right: 16, left: -8, bottom: 0 }}
                  barGap={4}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatAxisKg}
                    tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}
                  />
                  <Tooltip
                    formatter={(value) => `${formatIndianNumber(Number(value ?? 0), 0)} kg`}
                    contentStyle={{
                      borderRadius: '8px',
                      borderColor: '#E2E8F0',
                      boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                      fontSize: '12px',
                      fontFamily: 'IBM Plex Mono, monospace',
                    }}
                  />
                  <Bar
                    dataKey="inwardKg"
                    name={lang === 'hi' ? 'इनवर्ड (kg)' : 'Inward (kg)'}
                    fill="#1D4ED8"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={26}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="dispatchKg"
                    name={lang === 'hi' ? 'डिस्पैच (kg)' : 'Dispatch (kg)'}
                    fill="#0F766E"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={26}
                    isAnimationActive={false}
                  />
                </BarChart>
              ) : (
                <AreaChart
                  data={analytics.inventoryTrends}
                  margin={{ top: 6, right: 16, left: -8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatAxisKg}
                    tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}
                  />
                  <Tooltip
                    formatter={(value) => `${formatIndianNumber(Number(value ?? 0), 0)} kg`}
                    contentStyle={{
                      borderRadius: '8px',
                      borderColor: '#E2E8F0',
                      boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                      fontSize: '12px',
                      fontFamily: 'IBM Plex Mono, monospace',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="inwardKg"
                    name={lang === 'hi' ? 'इनवर्ड (kg)' : 'Inward (kg)'}
                    stroke="#1D4ED8"
                    strokeWidth={2}
                    fill="#DBEAFE"
                    fillOpacity={0.55}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="dispatchKg"
                    name={lang === 'hi' ? 'डिस्पैच (kg)' : 'Dispatch (kg)'}
                    stroke="#0F766E"
                    strokeWidth={2}
                    fill="#CCFBF1"
                    fillOpacity={0.55}
                    isAnimationActive={false}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>

          {/* Period Totals Footer */}
          <div className="mt-4 pt-3.5 border-t border-slate-100 grid grid-cols-3 gap-4 text-xs">
            <div>
              <div className="text-[11px] text-slate-500">
                {lang === 'hi' ? 'कुल इनवर्ड' : 'Period Inward'}
              </div>
              <div className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums">
                {formatIndianNumber(trendSummary.totalInwardKg, 0)} kg
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">
                {lang === 'hi' ? 'कुल डिस्पैच' : 'Period Dispatch'}
              </div>
              <div className="mt-0.5 font-mono font-bold text-[#0F766E] tabular-nums">
                {formatIndianNumber(trendSummary.totalDispatchKg, 0)} kg
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">
                {lang === 'hi' ? 'औसत दैनिक डिस्पैच' : 'Avg Daily Dispatch'}
              </div>
              <div className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums">
                {formatIndianNumber(trendSummary.avgDailyDispatchKg, 0)} kg
              </div>
            </div>
          </div>
        </div>

        {/* Right 4 Cols: Receivables & Collection Health */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">{t(lang, 'paymentHealth')}</h2>
            <span className="text-xs font-mono font-semibold text-slate-500 tabular-nums">
              {paymentTotals.collectionPct.toFixed(0)}% {lang === 'hi' ? 'प्राप्त' : 'paid'}
            </span>
          </div>

          <div className="relative h-52 w-full my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={analytics.paymentBreakdown}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={80}
                  paddingAngle={2}
                  strokeWidth={0}
                  isAnimationActive={false}
                >
                  {analytics.paymentBreakdown.map((item) => (
                    <Cell key={item.name} fill={item.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val) => formatCurrencyInr(Number(val ?? 0))}
                  contentStyle={{
                    borderRadius: '8px',
                    borderColor: '#E2E8F0',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono, monospace',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-medium text-slate-500">
                {lang === 'hi' ? 'कुल बिलिंग' : 'Total Billed'}
              </span>
              <span className="mt-0.5 text-sm font-bold font-mono text-slate-900 tabular-nums">
                {formatCurrencyInr(paymentTotals.totalBilled)}
              </span>
            </div>
          </div>

          <div className="mt-auto divide-y divide-slate-100 border-t border-slate-100 text-xs">
            {analytics.paymentBreakdown.map((seg) => {
              const pct =
                paymentTotals.totalBilled > 0
                  ? round2((seg.value / paymentTotals.totalBilled) * 100)
                  : 0;
              return (
                <div key={seg.name} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                      style={{ backgroundColor: seg.color }}
                      aria-hidden="true"
                    />
                    <span className="text-slate-700 font-medium truncate">{seg.name}</span>
                  </div>
                  <div className="flex items-center gap-2.5 font-mono tabular-nums shrink-0">
                    <span className="text-[11px] text-slate-400">{pct.toFixed(0)}%</span>
                    <span className="font-semibold text-slate-900">
                      {formatCurrencyInr(seg.value)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Section 4: Action & Ranking Split (Payment Alerts + Interactive Top 5 Leaderboard) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left 6 Cols: Payment Deadlines & Overdue Action Queue */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3.5 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">{t(lang, 'paymentAlertsTitle')}</h2>
              <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                {overdueAlertsCount} {lang === 'hi' ? 'अतिदेय' : 'overdue'} · {upcomingAlertsCount}{' '}
                {lang === 'hi' ? 'आगामी' : 'upcoming'}
              </p>
            </div>

            <div
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg self-start sm:self-auto"
              role="tablist"
              aria-label="Filter payment alerts"
            >
              {(
                [
                  { id: 'all', label: lang === 'hi' ? 'सभी' : 'All', count: analytics.paymentAlerts.length },
                  { id: 'overdue', label: lang === 'hi' ? 'अतिदेय' : 'Overdue', count: overdueAlertsCount },
                  { id: 'upcoming', label: lang === 'hi' ? 'आगामी' : 'Upcoming', count: upcomingAlertsCount },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={alertFilter === tab.id}
                  data-testid={`dashboard-alert-filter-${tab.id}`}
                  onClick={() => setAlertFilter(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    alertFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>
          </div>

          {filteredAlerts.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 my-auto">
              {t(lang, 'noAlerts')}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 mt-1 flex-1">
              {filteredAlerts.map((alert) => {
                const reminderMsg =
                  lang === 'hi'
                    ? `नमस्ते ${alert.partyName}, आपका बिल ${alert.billNo} (${formatCurrencyInr(alert.outstandingInr)}) की अंतिम तिथि ${alert.dueDate} है। कृपया भुगतान करें।`
                    : `Hello ${alert.partyName}, payment reminder for Invoice ${alert.billNo} (${formatCurrencyInr(alert.outstandingInr)}) due on ${alert.dueDate}.`;

                return (
                  <div
                    key={alert.billId}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-slate-900 truncate">
                          {alert.partyName}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span
                          className={`font-semibold whitespace-nowrap ${
                            alert.severity === 'overdue' ? 'text-rose-700' : 'text-amber-700'
                          }`}
                        >
                          {alert.severity === 'overdue'
                            ? `${Math.abs(alert.daysDelta)} ${t(lang, 'daysOverdue')}`
                            : alert.daysDelta === 0
                            ? t(lang, 'dueToday')
                            : `${t(lang, 'dueInDays')} ${alert.daysDelta} ${t(lang, 'daysUnit')}`}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                        {alert.billNo} · {lang === 'hi' ? 'अंतिम तिथि' : 'Due'} {alert.dueDate}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {formatCurrencyInr(alert.outstandingInr)}
                      </span>
                      <a
                        href={buildWhatsAppUrl(alert.phone, reminderMsg)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#15803D] border border-emerald-200 bg-emerald-50/50 rounded-md hover:bg-emerald-50 transition-colors whitespace-nowrap"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>{lang === 'hi' ? 'रिमाइंडर' : 'Remind'}</span>
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              {lang === 'hi' ? 'कुल बकाया राशि' : 'Total outstanding receivables'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
            >
              <span>{lang === 'hi' ? 'बिलिंग खोलें' : 'Open Billing'}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right 6 Cols: Unified Top 5 Leaderboard (Parties | Twisted Products) */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3.5 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {leaderboardTab === 'parties' ? t(lang, 'top5Parties') : t(lang, 'top5Products')}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {leaderboardTab === 'parties'
                  ? lang === 'hi'
                    ? 'चयनित अवधि में डिस्पैच वजन व बिलिंग के अनुसार'
                    : 'Ranked by approved twisted yarn dispatch volume'
                  : lang === 'hi'
                  ? 'अंतिम ट्विस्टेड यार्न क्वालिटी व पॉली/कॉटन विभाजन'
                  : 'Final twisted yarn qualities with Poly / Cotton split'}
              </p>
            </div>

            <div
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg self-start sm:self-auto"
              role="tablist"
              aria-label="Leaderboard view"
            >
              <button
                type="button"
                role="tab"
                aria-selected={leaderboardTab === 'parties'}
                data-testid="dashboard-leaderboard-parties"
                onClick={() => setLeaderboardTab('parties')}
                className={`px-3 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  leaderboardTab === 'parties'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'hi' ? 'शीर्ष 5 पार्टियां' : 'Top Parties'}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={leaderboardTab === 'products'}
                data-testid="dashboard-leaderboard-products"
                onClick={() => setLeaderboardTab('products')}
                className={`px-3 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  leaderboardTab === 'products'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'hi' ? 'शीर्ष 5 उत्पाद' : 'Top Products'}
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100 mt-1 flex-1">
            {leaderboardTab === 'parties' ? (
              analytics.top5Parties.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  {lang === 'hi' ? 'कोई डिस्पैच डेटा उपलब्ध नहीं है।' : 'No party dispatch data yet.'}
                </div>
              ) : (
                analytics.top5Parties.map((party, idx) => (
                  <div key={party.partyId} className="py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-[11px] font-semibold text-slate-400 tabular-nums w-5">
                          0{idx + 1}
                        </span>
                        <span className="font-semibold text-slate-900 truncate">
                          {party.partyName}
                        </span>
                      </div>
                      <div className="font-mono tabular-nums text-right shrink-0 flex items-center gap-2">
                        <span className="font-bold text-slate-900">
                          {formatIndianNumber(party.totalDispatchKg, 0)} kg
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-slate-600">{formatCurrencyInr(party.billingInr)}</span>
                      </div>
                    </div>
                    <div className="pl-7">
                      <div className="w-full h-1.5 bg-slate-100 rounded-sm overflow-hidden">
                        <div
                          className="h-full bg-[#1D4ED8]"
                          style={{
                            width: `${Math.max(4, (party.totalDispatchKg / maxPartyKg) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))
              )
            ) : analytics.top5Products.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                {lang === 'hi' ? 'कोई उत्पाद डेटा उपलब्ध नहीं है।' : 'No twisted product data yet.'}
              </div>
            ) : (
              analytics.top5Products.map((prod, idx) => (
                <div key={prod.productName} className="py-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[11px] font-semibold text-slate-400 tabular-nums w-5">
                        0{idx + 1}
                      </span>
                      <span className="font-semibold text-slate-900 truncate">
                        {prod.productName}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-slate-900 tabular-nums shrink-0">
                      {formatIndianNumber(prod.totalWeightKg, 0)} kg
                    </span>
                  </div>
                  <div className="pl-7 space-y-1">
                    <div className="w-full h-1.5 bg-slate-100 rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-[#0F766E]"
                        style={{
                          width: `${Math.max(4, (prod.totalWeightKg / maxProductKg) * 100)}%`,
                        }}
                      />
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {lang === 'hi' ? 'पॉली' : 'Poly'}: {formatIndianNumber(prod.polyWeightKg, 0)} kg ·{' '}
                      {lang === 'hi' ? 'कॉटन' : 'Cotton'}: {formatIndianNumber(prod.cottonWeightKg, 0)} kg ·{' '}
                      {prod.dispatchCount} {lang === 'hi' ? 'लॉट' : 'lots'}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              {lang === 'hi' ? 'सभी पार्टियों का विस्तृत मिलान देखें' : 'Full party-wise stock & challan ledger'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('reconciliation')}
              className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
            >
              <span>{t(lang, 'navReconciliation')}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
