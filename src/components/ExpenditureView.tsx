import React, { useMemo, useState } from 'react';
import {
  Download,
  FileDown,
  Lock,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import {
  EXPENSE_OWNER_PRESETS,
  type Expenditure,
  type ExpenditureCostType,
  type ExpenditurePaymentMode,
  type GrossMarginBasis,
  type Language,
  type MonthlyBill,
  type UserRole,
} from '../types/textile';
import { t } from '../i18n/translations';
import {
  computeExpenditureSummary,
  computeGrossMarginReport,
  formatCurrencyInr as formatInr,
  formatCurrencyLakhs,
  normalizeExpenseOwner,
} from '../utils/yarnMath';
import { exportExpendituresExcel, exportExpendituresPdf } from '../utils/exportReports';
import { ExpenditureModal } from './ExpenditureModal';

export interface NewExpenditureDraft {
  expenseDate: string;
  costType: ExpenditureCostType;
  category: string;
  expenseOwner?: string;
  description: string;
  vendorName?: string;
  voucherNo?: string;
  amountInr: number;
  paymentMode: ExpenditurePaymentMode;
  notes?: string;
}

interface ExpenditureViewProps {
  expenditures: Expenditure[];
  bills: MonthlyBill[];
  todayIso: string;
  activeRole: UserRole;
  lang: Language;
  onShowError: (title: string, message: string) => void;
  onAddExpenditure: (draft: NewExpenditureDraft, isVeto?: boolean) => boolean;
  onRequestDeleteExpenditure: (expenditureId: string, reason: string) => void;
}

const PAYMENT_MODE_LABELS: Record<ExpenditurePaymentMode, string> = {
  bank: 'Bank',
  upi: 'UPI',
  cash: 'Cash',
  cheque: 'Cheque',
};

export const ExpenditureView: React.FC<ExpenditureViewProps> = ({
  expenditures,
  bills,
  todayIso,
  activeRole,
  lang,
  onShowError,
  onAddExpenditure,
  onRequestDeleteExpenditure,
}) => {
  const defaultMonth = todayIso.slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState<string>(defaultMonth);
  const [selectedOwner, setSelectedOwner] = useState<string>('all');
  const [grossMarginBasis, setGrossMarginBasis] = useState<GrossMarginBasis>('calendar');
  const [breakdownTab, setBreakdownTab] = useState<'all' | ExpenditureCostType>('all');
  const [registerFilter, setRegisterFilter] = useState<'all' | ExpenditureCostType>('all');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);

  // Inline delete-request prompt state (Veto Delete stays exclusively in Control Bar)
  const [requestDeleteId, setRequestDeleteId] = useState<string | null>(null);
  const [requestDeleteReason, setRequestDeleteReason] = useState<string>('');

  const canCreate = activeRole === 'admin' || activeRole === 'accountant';
  const isAdminRole = activeRole === 'admin';

  const availableMonths = useMemo(() => {
    const set = new Set<string>([defaultMonth]);
    for (const item of expenditures) {
      if (item.expenseMonth) set.add(item.expenseMonth);
    }
    for (const bill of bills) {
      if (bill.billingMonth) set.add(bill.billingMonth);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [bills, defaultMonth, expenditures]);

  const availableOwners = useMemo(() => {
    const set = new Set<string>(EXPENSE_OWNER_PRESETS);
    for (const item of expenditures) {
      set.add(normalizeExpenseOwner(item.expenseOwner));
    }
    const presetOrder = new Map<string, number>(
      EXPENSE_OWNER_PRESETS.map((name, idx) => [name, idx])
    );
    return Array.from(set).sort((a, b) => {
      const idxA = presetOrder.get(a);
      const idxB = presetOrder.get(b);
      if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
      if (idxA !== undefined) return -1;
      if (idxB !== undefined) return 1;
      return a.localeCompare(b);
    });
  }, [expenditures]);

  const grossMarginAnchorMonth = selectedMonth === 'all' ? defaultMonth : selectedMonth;

  const grossMarginReport = useMemo(
    () => computeGrossMarginReport(bills, expenditures, grossMarginAnchorMonth, grossMarginBasis),
    [bills, expenditures, grossMarginAnchorMonth, grossMarginBasis]
  );

  const summary = useMemo(
    () =>
      computeExpenditureSummary(expenditures, {
        month: selectedMonth,
        costType: registerFilter,
        expenseOwner: selectedOwner,
        search: searchQuery,
      }),
    [expenditures, registerFilter, searchQuery, selectedMonth, selectedOwner]
  );

  const registerCounts = useMemo(() => {
    const allInScope = computeExpenditureSummary(expenditures, {
      month: selectedMonth,
      costType: 'all',
      expenseOwner: selectedOwner,
      search: searchQuery,
    }).filteredItems;
    const overhead = allInScope.filter((e) => e.costType === 'overhead').length;
    const fixed = allInScope.filter((e) => e.costType === 'fixed').length;
    const pendingAddCount = allInScope.filter((e) => e.status === 'pending').length;
    return { all: allInScope.length, overhead, fixed, pendingAddCount };
  }, [expenditures, searchQuery, selectedMonth, selectedOwner]);

  // Unified category breakdown list with costType metadata and share of total / bucket
  const categoryBreakdownRows = useMemo(() => {
    const overheadRows = summary.overheadCategories.map((c) => ({
      ...c,
      costType: 'overhead' as const,
      globalSharePct:
        summary.totalExpenditureInr > 0
          ? Math.round((c.totalInr / summary.totalExpenditureInr) * 1000) / 10
          : 0,
    }));
    const fixedRows = summary.fixedCategories.map((c) => ({
      ...c,
      costType: 'fixed' as const,
      globalSharePct:
        summary.totalExpenditureInr > 0
          ? Math.round((c.totalInr / summary.totalExpenditureInr) * 1000) / 10
          : 0,
    }));

    if (breakdownTab === 'overhead') return overheadRows;
    if (breakdownTab === 'fixed') return fixedRows;
    return [...overheadRows, ...fixedRows].sort((a, b) => b.totalInr - a.totalInr);
  }, [breakdownTab, summary]);

  const visibleRegisterItems = useMemo(() => {
    if (!selectedCategory) return summary.filteredItems;
    return summary.filteredItems.filter((item) => item.category === selectedCategory);
  }, [selectedCategory, summary.filteredItems]);

  const donutData = useMemo(() => {
    const data = [
      {
        name: t(lang, 'overheadCost'),
        value: summary.overheadTotalInr,
        color: '#d97706',
      },
      {
        name: t(lang, 'fixedCost'),
        value: summary.fixedTotalInr,
        color: '#4f46e5',
      },
    ];
    return data.filter((d) => d.value > 0);
  }, [lang, summary.fixedTotalInr, summary.overheadTotalInr]);

  const handleCategoryClick = (categoryName: string, type: ExpenditureCostType) => {
    if (selectedCategory === categoryName) {
      setSelectedCategory(null);
      return;
    }
    setSelectedCategory(categoryName);
    if (registerFilter !== 'all' && registerFilter !== type) {
      setRegisterFilter('all');
    }
  };

  const handleModalSubmit = (draft: NewExpenditureDraft, isVeto?: boolean): boolean => {
    const saved = onAddExpenditure(draft, isVeto);
    if (saved) {
      const savedMonth = draft.expenseDate.slice(0, 7);
      if (selectedMonth !== 'all' && selectedMonth !== savedMonth) {
        setSelectedMonth(savedMonth);
      }
      setSelectedCategory(null);
    }
    return saved;
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {t(lang, 'expenditureTitle')}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">{t(lang, 'expenditureSubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="exp-month-filter" className="sr-only">
            {t(lang, 'billingMonthLabel')}
          </label>
          <select
            id="exp-month-filter"
            data-testid="exp-month-filter"
            value={selectedMonth}
            onChange={(e) => {
              setSelectedMonth(e.target.value);
              setSelectedCategory(null);
            }}
            className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">{t(lang, 'allMonthsOption')}</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <label htmlFor="exp-owner-filter" className="sr-only">
            {t(lang, 'expenseOwnerLabel')}
          </label>
          <select
            id="exp-owner-filter"
            data-testid="exp-owner-filter"
            value={selectedOwner}
            onChange={(e) => {
              setSelectedOwner(e.target.value);
              setSelectedCategory(null);
            }}
            className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">{t(lang, 'allExpenseOwnersOption')}</option>
            {availableOwners.map((owner) => (
              <option key={owner} value={owner}>
                {owner}
              </option>
            ))}
          </select>

          <button
            type="button"
            data-testid="download-expense-pdf-btn"
            onClick={() =>
              exportExpendituresPdf(expenditures, {
                month: selectedMonth,
                costType: registerFilter,
                expenseOwner: selectedOwner,
                search: searchQuery,
                category: selectedCategory,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5 text-blue-700" />
            <span>{t(lang, 'exportExpensePdfBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              exportExpendituresExcel(
                expenditures,
                selectedMonth,
                bills,
                grossMarginReport,
                selectedOwner
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            <span>{t(lang, 'exportExcel')}</span>
          </button>

          {canCreate ? (
            <button
              type="button"
              data-testid="open-add-expenditure-btn"
              onClick={() => setIsAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t(lang, 'addExpenditure')}</span>
            </button>
          ) : (
            <span
              data-testid="expenditure-readonly-notice"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500"
            >
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{t(lang, 'expenditureReadOnlyNotice')}</span>
            </span>
          )}
        </div>
      </div>

      {/* Section 1 (Focal Anchor): Unified Gross Margin Strip — Month, Quarter & Year (Lakhs & % Only) */}
      <section
        data-testid="gross-margin-section"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <h2 className="text-sm font-bold text-slate-900 tracking-tight">
            {t(lang, 'grossMarginSectionTitle')}
          </h2>

          <div
            className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200 self-start sm:self-auto shrink-0"
            role="group"
            aria-label="Gross margin year basis"
          >
            <button
              type="button"
              data-testid="gross-margin-basis-calendar"
              onClick={() => setGrossMarginBasis('calendar')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                grossMarginBasis === 'calendar'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(lang, 'grossMarginCalendarBasis')}
            </button>
            <button
              type="button"
              data-testid="gross-margin-basis-fy"
              onClick={() => setGrossMarginBasis('fy')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                grossMarginBasis === 'fy'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(lang, 'grossMarginFyBasis')}
            </button>
          </div>
        </div>

        {/* 3-Column Hairline-Divided Margin Strip (Lakhs + Percentage Only) */}
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          {(
            [
              {
                key: 'month' as const,
                title: t(lang, 'grossMarginMonthLabel'),
                metrics: grossMarginReport.month,
              },
              {
                key: 'quarter' as const,
                title: t(lang, 'grossMarginQuarterLabel'),
                metrics: grossMarginReport.quarter,
              },
              {
                key: 'year' as const,
                title: t(lang, 'grossMarginYearLabel'),
                metrics: grossMarginReport.year,
              },
            ]
          ).map(({ key, title, metrics }) => {
            const isPositive = metrics.grossMarginInr >= 0;

            return (
              <div
                key={key}
                data-testid={`gross-margin-card-${key}`}
                className={`px-5 py-4 ${!isPositive ? 'bg-rose-50/25' : ''}`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {title}
                  </span>
                  <span
                    data-testid={`gm-period-label-${key}`}
                    className="text-xs font-mono font-semibold text-slate-500 whitespace-nowrap"
                  >
                    {metrics.label}
                  </span>
                </div>

                {/* Margin in Lakhs & Percentage Only */}
                <div className="mt-2.5 flex items-baseline justify-between gap-3">
                  <div
                    data-testid={`gm-amount-${key}`}
                    className={`font-mono text-2xl sm:text-[26px] font-bold tabular-nums tracking-tight ${
                      isPositive ? 'text-slate-900' : 'text-rose-700'
                    }`}
                  >
                    {formatCurrencyLakhs(metrics.grossMarginInr)}
                  </div>
                  <span
                    data-testid={`gm-pct-${key}`}
                    className={`font-mono text-base font-bold tabular-nums whitespace-nowrap ${
                      isPositive ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {metrics.grossMarginPct > 0 ? '+' : ''}
                    {metrics.grossMarginPct.toFixed(2)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Cost Bifurcation & Interactive Category Breakdown (Asymmetric 5 / 7 Split) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left (5 cols): Cost Composition Donut + Overhead vs Fixed Bifurcation */}
        <section
          data-testid="kpi-cost-split"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col justify-between overflow-hidden"
        >
          <div className="p-5 flex-1 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-3">
              <div data-testid="kpi-total-expenditure">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {t(lang, 'totalExpenditure')}
                </span>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {formatInr(summary.totalExpenditureInr)}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {summary.overheadCount + summary.fixedCount}{' '}
                  {lang === 'hi' ? 'स्वीकृत एंट्री' : 'approved entries'}
                  {registerCounts.pendingAddCount > 0
                    ? ` · ${registerCounts.pendingAddCount} ${lang === 'hi' ? 'लंबित' : 'pending'}`
                    : ''}
                  {selectedMonth !== 'all' ? ` · ${selectedMonth}` : ''}
                </p>
              </div>
              <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap">
                {t(lang, 'costSplitLabel')}
              </span>
            </div>

            {/* Centered Donut Visualization */}
            <div className="my-4 h-48 w-full relative flex items-center justify-center">
              {donutData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  {lang === 'hi'
                    ? 'इस अवधि में कोई स्वीकृत व्यय नहीं है।'
                    : 'No approved expenditure in this period.'}
                </div>
              ) : (
                <>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={donutData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={58}
                        outerRadius={82}
                        paddingAngle={2}
                        stroke="none"
                        isAnimationActive={false}
                      >
                        {donutData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value) => [formatInr(Number(value ?? 0)), '']}
                        contentStyle={{
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                          fontSize: '12px',
                          fontFamily: 'ui-monospace, SFMono-Regular, monospace',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {t(lang, 'overheadShort')}
                    </span>
                    <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                      {summary.overheadPct}%
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                      {t(lang, 'fixedShort')} {summary.fixedPct}%
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Key Cost Drivers Summary */}
            <dl className="pt-3 border-t border-slate-100 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500 truncate">
                  {lang === 'hi' ? 'प्रमुख ओवरहेड मद' : 'Top Overhead Driver'}
                </dt>
                <dd className="font-medium text-slate-800 truncate text-right">
                  {summary.overheadCategories[0] ? (
                    <>
                      <span>{summary.overheadCategories[0].category}</span>
                      <span className="ml-1.5 font-mono text-slate-500 tabular-nums">
                        {formatInr(summary.overheadCategories[0].totalInr)}
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500 truncate">
                  {lang === 'hi' ? 'प्रमुख फिक्स्ड मद' : 'Top Fixed Driver'}
                </dt>
                <dd className="font-medium text-slate-800 truncate text-right">
                  {summary.fixedCategories[0] ? (
                    <>
                      <span>{summary.fixedCategories[0].category}</span>
                      <span className="ml-1.5 font-mono text-slate-500 tabular-nums">
                        {formatInr(summary.fixedCategories[0].totalInr)}
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500 truncate">
                  {lang === 'hi' ? 'मासिक राजस्व पर व्यय अनुपात' : 'Expense Ratio vs Month Revenue'}
                </dt>
                <dd className="font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                  {grossMarginReport.month.expenseRatioPct.toFixed(2)}%
                </dd>
              </div>
            </dl>
          </div>

          {/* Hairline-Divided Overhead vs Fixed Figures */}
          <div className="grid grid-cols-2 divide-x divide-slate-200 border-t border-slate-200 bg-slate-50/40">
            <div data-testid="kpi-overhead-cost" className="p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0" />
                <span className="truncate">{t(lang, 'overheadCost')}</span>
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-slate-900 tabular-nums">
                {formatInr(summary.overheadTotalInr)}
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                {summary.overheadPct}% · {summary.overheadCount}{' '}
                {lang === 'hi' ? 'एंट्री' : 'entries'}
              </div>
            </div>

            <div data-testid="kpi-fixed-cost" className="p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                <span className="truncate">{t(lang, 'fixedCost')}</span>
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-slate-900 tabular-nums">
                {formatInr(summary.fixedTotalInr)}
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                {summary.fixedPct}% · {summary.fixedCount}{' '}
                {lang === 'hi' ? 'एंट्री' : 'entries'}
              </div>
            </div>
          </div>
        </section>

        {/* Right (7 cols): Interactive Category Cost Breakdown */}
        <section
          data-testid="category-breakdown-card"
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 tracking-tight">
                {lang === 'hi' ? 'श्रेणी-वार व्यय विवरण' : 'Category Cost Breakdown'}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {lang === 'hi'
                  ? 'रजिस्टर फ़िल्टर करने के लिए किसी भी श्रेणी पर क्लिक करें'
                  : 'Select any category row to filter the register below'}
              </p>
            </div>

            <div
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200"
              role="group"
              aria-label="Category breakdown filter"
            >
              {(
                [
                  { id: 'all', label: t(lang, 'filterAll') },
                  { id: 'overhead', label: t(lang, 'overheadShort') },
                  { id: 'fixed', label: t(lang, 'fixedShort') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`breakdown-tab-${tab.id}`}
                  onClick={() => setBreakdownTab(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                    breakdownTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5 flex-1">
            {categoryBreakdownRows.length === 0 ? (
              <div className="h-full min-h-[180px] flex items-center justify-center text-xs text-slate-400">
                {lang === 'hi'
                  ? 'इस चयन में कोई स्वीकृत व्यय श्रेणी नहीं है।'
                  : 'No approved expense categories in this selection.'}
              </div>
            ) : (
              <div className="space-y-2">
                {categoryBreakdownRows.map((cat) => {
                  const isOverhead = cat.costType === 'overhead';
                  const isActive = selectedCategory === cat.category;
                  const barPct =
                    breakdownTab === 'all' ? cat.globalSharePct : cat.sharePct;

                  return (
                    <button
                      key={`${cat.costType}-${cat.category}`}
                      type="button"
                      data-testid={`category-row-${cat.category}`}
                      onClick={() => handleCategoryClick(cat.category, cat.costType)}
                      aria-pressed={isActive}
                      className={`w-full text-left px-3 py-2 rounded-lg border transition-colors ${
                        isActive
                          ? 'bg-blue-50/70 border-blue-300'
                          : 'bg-transparent border-transparent hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isOverhead ? 'bg-amber-600' : 'bg-indigo-600'
                            }`}
                          />
                          <span className="font-semibold text-slate-800 truncate">
                            {cat.category}
                          </span>
                          <span className="hidden sm:inline text-[11px] text-slate-400 shrink-0">
                            {isOverhead ? t(lang, 'overheadShort') : t(lang, 'fixedShort')} ·{' '}
                            {cat.count}
                          </span>
                        </div>
                        <div className="font-mono font-semibold text-slate-900 tabular-nums shrink-0 whitespace-nowrap">
                          {formatInr(cat.totalInr)}{' '}
                          <span className="text-[11px] font-normal text-slate-500">
                            {barPct.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          style={{ width: `${Math.min(100, Math.max(barPct, 2))}%` }}
                          className={`h-full rounded-full transition-all ${
                            isOverhead ? 'bg-amber-500' : 'bg-indigo-600'
                          }`}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Section 2B: Expense Owner Summary */}
      <section
        data-testid="expense-owner-summary-card"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-blue-700 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 tracking-tight">
                {t(lang, 'expenseOwnerSummaryTitle')}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {lang === 'hi'
                  ? 'स्वामी के अनुसार व्यय फ़िल्टर करने के लिए किसी भी पंक्ति पर क्लिक करें'
                  : 'Select an expense owner row to filter summaries and the register'}
              </p>
            </div>
          </div>

          {selectedOwner !== 'all' && (
            <button
              type="button"
              data-testid="clear-owner-filter-btn"
              onClick={() => setSelectedOwner('all')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900"
            >
              <span>
                {lang === 'hi' ? 'स्वामी:' : 'Owner:'} {selectedOwner}
              </span>
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          {summary.ownerBreakdown.length === 0 ? (
            <div className="py-8 px-5 text-center text-xs text-slate-400">
              {lang === 'hi'
                ? 'इस चयन में किसी भी व्यय स्वामी का स्वीकृत खर्च नहीं है।'
                : 'No approved expenditures recorded for any owner in this period.'}
            </div>
          ) : (
            <table
              data-testid="expense-owner-summary-table"
              className="w-full text-xs text-left border-collapse"
            >
              <thead className="bg-slate-50/80 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                <tr>
                  <th className="py-2.5 px-5">{t(lang, 'expenseOwnerLabel')}</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    {t(lang, 'overheadShort')}
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    {t(lang, 'fixedShort')}
                  </th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">
                    {lang === 'hi' ? 'एंट्री' : 'Entries'}
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    {t(lang, 'totalExpenditure')}
                  </th>
                  <th className="py-2.5 px-5 text-right whitespace-nowrap">
                    {lang === 'hi' ? 'हिस्सा %' : 'Share %'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.ownerBreakdown.map((row) => {
                  const isActiveOwner = selectedOwner === row.expenseOwner;
                  return (
                    <tr
                      key={row.expenseOwner}
                      data-testid={`owner-summary-row-${row.expenseOwner}`}
                      className={`transition-colors ${
                        isActiveOwner ? 'bg-blue-50/70' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-2.5 px-5 font-semibold text-slate-900">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedOwner((prev) =>
                              prev === row.expenseOwner ? 'all' : row.expenseOwner
                            )
                          }
                          aria-pressed={isActiveOwner}
                          className="text-left font-semibold text-slate-900 hover:text-blue-700"
                        >
                          {row.expenseOwner}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-800 whitespace-nowrap">
                        {formatInr(row.overheadInr)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-indigo-800 whitespace-nowrap">
                        {formatInr(row.fixedInr)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-600">
                        {row.count}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatInr(row.totalInr)}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {row.sharePct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Section 3: High-Density Expenditure Register */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-bold text-slate-900 tracking-tight">
              {t(lang, 'expenditureRegisterTitle')}
            </h2>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                data-testid="filter-exp-all"
                onClick={() => setRegisterFilter('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  registerFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t(lang, 'filterAll')} ({registerCounts.all})
              </button>
              <button
                type="button"
                data-testid="filter-exp-overhead"
                onClick={() => setRegisterFilter('overhead')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  registerFilter === 'overhead'
                    ? 'bg-white text-amber-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t(lang, 'overheadShort')} ({registerCounts.overhead})
              </button>
              <button
                type="button"
                data-testid="filter-exp-fixed"
                onClick={() => setRegisterFilter('fixed')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  registerFilter === 'fixed'
                    ? 'bg-white text-indigo-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t(lang, 'fixedShort')} ({registerCounts.fixed})
              </button>
            </div>

            {selectedCategory && (
              <button
                type="button"
                data-testid="clear-category-filter-btn"
                onClick={() => setSelectedCategory(null)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-900"
              >
                <span>
                  {lang === 'hi' ? 'श्रेणी:' : 'Category:'} {selectedCategory}
                </span>
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              data-testid="exp-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(lang, 'searchExpenditurePlaceholder')}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table
            data-testid="expenditure-register-table"
            className="w-full text-xs text-left border-collapse"
          >
            <thead className="bg-slate-50/80 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              <tr>
                <th className="py-2.5 px-4 whitespace-nowrap">{t(lang, 'colDate')}</th>
                <th className="py-2.5 px-3 whitespace-nowrap">{t(lang, 'expenseOwnerLabel')}</th>
                <th className="py-2.5 px-3 whitespace-nowrap">{t(lang, 'costTypeLabel')}</th>
                <th className="py-2.5 px-3">{t(lang, 'expenseCategoryLabel')}</th>
                <th className="py-2.5 px-3">{t(lang, 'expenseDescriptionLabel')}</th>
                <th className="py-2.5 px-3 whitespace-nowrap">{t(lang, 'paymentModeLabel')}</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  {t(lang, 'amountInrLabel')}
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  {t(lang, 'statusLabel')}
                </th>
                {canCreate && (
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">
                    {lang === 'hi' ? 'क्रिया' : 'Action'}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRegisterItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={canCreate ? 9 : 8}
                    className="py-10 px-4 text-center text-slate-400"
                  >
                    {t(lang, 'noExpendituresFound')}
                  </td>
                </tr>
              ) : (
                visibleRegisterItems.map((item) => {
                  const isOverhead = item.costType === 'overhead';
                  const itemStatus = item.status ?? 'approved';
                  const isDeletePending = item.deleteApprovalStatus === 'pending';
                  const isDeleteRejected = item.deleteApprovalStatus === 'rejected';
                  const isPrompting = requestDeleteId === item.id;
                  const resolvedOwner = normalizeExpenseOwner(item.expenseOwner);

                  return (
                    <tr
                      key={item.id}
                      data-testid={`exp-row-${item.id}`}
                      data-cost-type={item.costType}
                      data-status={itemStatus}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        itemStatus === 'pending'
                          ? 'bg-amber-50/30'
                          : itemStatus === 'rejected'
                          ? 'bg-rose-50/20 opacity-75'
                          : ''
                      }`}
                    >
                      <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                        {item.expenseDate}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-semibold text-slate-800">
                        {resolvedOwner}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isOverhead ? 'bg-amber-600' : 'bg-indigo-600'
                            }`}
                          />
                          <span className={isOverhead ? 'text-amber-800' : 'text-indigo-800'}>
                            {isOverhead ? t(lang, 'overheadShort') : t(lang, 'fixedShort')}
                          </span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-800 whitespace-nowrap">
                        {item.category}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 min-w-[200px]">
                        <div className="font-medium text-slate-900">{item.description}</div>
                        {(item.vendorName || item.voucherNo) && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {item.vendorName ? item.vendorName : ''}
                            {item.vendorName && item.voucherNo ? ' · ' : ''}
                            {item.voucherNo ? (
                              <span className="font-mono">{item.voucherNo}</span>
                            ) : (
                              ''
                            )}
                          </div>
                        )}
                        {item.rejectionReason && itemStatus === 'rejected' && (
                          <div className="text-[11px] text-rose-700 mt-0.5">
                            {item.rejectionReason}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-600 font-medium">
                        {PAYMENT_MODE_LABELS[item.paymentMode] ?? item.paymentMode}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatInr(item.amountInr)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex flex-col items-end">
                          <span
                            data-testid={`exp-status-${item.id}`}
                            className={`text-[11px] font-semibold ${
                              itemStatus === 'approved'
                                ? 'text-emerald-700'
                                : itemStatus === 'pending'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                            }`}
                          >
                            {itemStatus === 'approved'
                              ? t(lang, 'filterApproved')
                              : itemStatus === 'pending'
                              ? t(lang, 'filterPending')
                              : t(lang, 'filterRejected')}
                            {item.isVetoEntry ? ' · Veto' : ''}
                          </span>
                          {isDeletePending && (
                            <span
                              data-testid={`exp-delete-pending-${item.id}`}
                              className="text-[10px] font-semibold text-rose-700"
                            >
                              {t(lang, 'deletePendingBadge')}
                            </span>
                          )}
                          {isDeleteRejected && (
                            <span className="text-[10px] text-slate-400">
                              {t(lang, 'deleteRejectedBadge')}
                            </span>
                          )}
                        </div>
                      </td>
                      {canCreate && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {isDeletePending ? (
                            <span className="text-[11px] font-medium text-amber-700">
                              {lang === 'hi' ? 'स्वीकृति लंबित' : 'Awaiting Approval'}
                            </span>
                          ) : isPrompting ? (
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="text"
                                data-testid={`exp-delete-reason-${item.id}`}
                                value={requestDeleteReason}
                                onChange={(e) => setRequestDeleteReason(e.target.value)}
                                placeholder={t(lang, 'deleteReasonPlaceholder')}
                                className="px-2 py-1 text-[11px] border border-slate-300 rounded w-36 focus:outline-none focus:border-rose-500"
                              />
                              <button
                                type="button"
                                data-testid={`confirm-request-delete-exp-${item.id}`}
                                onClick={() => {
                                  onRequestDeleteExpenditure(
                                    item.id,
                                    requestDeleteReason.trim() || 'Requested expenditure deletion'
                                  );
                                  setRequestDeleteId(null);
                                  setRequestDeleteReason('');
                                }}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded"
                              >
                                {t(lang, 'sendDeleteRequestBtn')}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRequestDeleteId(null);
                                  setRequestDeleteReason('');
                                }}
                                className="px-1.5 py-1 text-[11px] text-slate-500 hover:text-slate-900"
                              >
                                {t(lang, 'cancel')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              data-testid={`request-delete-exp-${item.id}`}
                              onClick={() => {
                                setRequestDeleteId(item.id);
                                setRequestDeleteReason('');
                              }}
                              aria-label={`${t(lang, 'deleteExpenditureBtn')} ${item.description}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{t(lang, 'deleteExpenditureBtn')}</span>
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Portal Modal for Recording New Expenditure */}
      <ExpenditureModal
        isOpen={isAddModalOpen}
        todayIso={todayIso}
        defaultCostType={registerFilter === 'fixed' ? 'fixed' : 'overhead'}
        isAdminRole={isAdminRole}
        canCreate={canCreate}
        lang={lang}
        onClose={() => setIsAddModalOpen(false)}
        onShowError={onShowError}
        onSubmitDraft={handleModalSubmit}
      />
    </div>
  );
};
