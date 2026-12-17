import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  Gauge,
  Plus,
  Search,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import * as XLSX from 'xlsx';
import type {
  ElectricLoadAppliance,
  ElectricLoadCategory,
  ElectricityBillRecord,
  Language,
  MillUnit,
  PowerRatingUnit,
  UserRole,
} from '../types/textile';
import {
  analyzeElectricityBill,
  computeApplianceEnergy,
  convertRatingToKw,
  ELECTRIC_LOAD_CATEGORY_CATALOG,
  ELECTRIC_LOAD_CATEGORY_ORDER,
  sanitizeElectricityBillDraft,
  summarizeUnitElectricLoad,
  validateElectricApplianceDraft,
  validateElectricityBillDraft,
  type ElectricApplianceDraft,
  type ElectricityBillDraft,
} from '../utils/electricLoadMath';
import { formatCurrencyInr, formatIndianNumber } from '../utils/yarnMath';

function downloadSheetsExcel(
  sheets: Array<{ name: string; rows: Record<string, string | number>[] }>,
  fileName: string
) {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws = XLSX.utils.json_to_sheet(sheet.rows);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
  }
  XLSX.writeFile(wb, fileName);
}

interface ElectricLoadViewProps {
  appliances: ElectricLoadAppliance[];
  bills: ElectricityBillRecord[];
  units: MillUnit[];
  selectedUnitId: string;
  effectiveWriteUnitId: string;
  activeRole: UserRole;
  lang: Language;
  todayIso: string;
  onAddAppliance: (
    unitId: string,
    draft: ElectricApplianceDraft
  ) => { ok: boolean; error?: string };
  onToggleApplianceStatus: (
    applianceId: string,
    nextStatus: ElectricLoadAppliance['status']
  ) => void;
  onDeleteAppliance: (applianceId: string) => void;
  onAddBill: (
    unitId: string,
    draft: ElectricityBillDraft
  ) => { ok: boolean; billId?: string; error?: string };
  onDeleteBill: (billId: string) => void;
}

export const ElectricLoadView: React.FC<ElectricLoadViewProps> = ({
  appliances,
  bills,
  units,
  selectedUnitId,
  effectiveWriteUnitId,
  activeRole,
  lang,
  todayIso,
  onAddAppliance,
  onToggleApplianceStatus,
  onDeleteAppliance,
  onAddBill,
  onDeleteBill,
}) => {
  const canManage = activeRole === 'admin' || activeRole === 'approver' || activeRole === 'accountant';
  const unitNameMap = useMemo(
    () => new Map(units.map((u) => [u.id, `${u.code} — ${u.name}`])),
    [units]
  );
  const activeUnits = useMemo(() => units.filter((u) => u.active), [units]);

  const [activeTab, setActiveTab] = useState<'appliances' | 'bills'>('appliances');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ElectricLoadCategory>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [confirmDeleteAppId, setConfirmDeleteAppId] = useState<string | null>(null);
  const [confirmDeleteBillId, setConfirmDeleteBillId] = useState<string | null>(null);

  // Add Load Appliance Modal
  const [showAddLoadModal, setShowAddLoadModal] = useState(false);
  const [loadUnitId, setLoadUnitId] = useState(effectiveWriteUnitId);
  const [loadName, setLoadName] = useState('');
  const [loadCategory, setLoadCategory] = useState<ElectricLoadCategory>('machinery');
  const [loadRatingVal, setLoadRatingVal] = useState('10');
  const [loadRatingUnit, setLoadRatingUnit] = useState<PowerRatingUnit>('hp');
  const [loadQty, setLoadQty] = useState('1');
  const [loadPhase, setLoadPhase] = useState<'3-phase' | '1-phase'>('3-phase');
  const [loadDailyHours, setLoadDailyHours] = useState('20');
  const [loadDaysMonth, setLoadDaysMonth] = useState('26');
  const [loadFactorPct, setLoadFactorPct] = useState('82');
  const [loadStatus, setLoadStatus] = useState<'active' | 'standby' | 'maintenance'>('active');
  const [loadNotes, setLoadNotes] = useState('');
  const [loadFormError, setLoadFormError] = useState('');

  // Add & Analyze Electricity Bill Modal
  const [showAddBillModal, setShowAddBillModal] = useState(false);
  const [billUnitId, setBillUnitId] = useState(effectiveWriteUnitId);
  const [billMonth, setBillMonth] = useState(todayIso.slice(0, 7));
  const [billProvider, setBillProvider] = useState('DGVCL');
  const [billConsumerNo, setBillConsumerNo] = useState('');
  const [billNo, setBillNo] = useState('');
  const [billDate, setBillDate] = useState(todayIso);
  const [billDueDate, setBillDueDate] = useState(todayIso);
  const [billUnitsKwh, setBillUnitsKwh] = useState('');
  const [billSanctionedKw, setBillSanctionedKw] = useState('115');
  const [billMaxDemandKw, setBillMaxDemandKw] = useState('');
  const [billPf, setBillPf] = useState('0.95');
  const [billEnergyInr, setBillEnergyInr] = useState('');
  const [billFixedInr, setBillFixedInr] = useState('');
  const [billFuelInr, setBillFuelInr] = useState('');
  const [billDutyInr, setBillDutyInr] = useState('');
  const [billPfAdjInr, setBillPfAdjInr] = useState('0');
  const [billTotalInr, setBillTotalInr] = useState('');
  const [billNotes, setBillNotes] = useState('');
  const [billFormError, setBillFormError] = useState('');
  const billFormTopRef = useRef<HTMLDivElement | null>(null);

  // Selected bill for deep analysis
  const sortedBills = useMemo(
    () =>
      [...bills].sort(
        (a, b) =>
          String(b.billingMonth ?? '').localeCompare(String(a.billingMonth ?? '')) ||
          (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0)
      ),
    [bills]
  );
  const [selectedBillId, setSelectedBillId] = useState<string>('');

  const activeBill = useMemo(() => {
    if (selectedBillId) {
      const found = sortedBills.find((b) => b.id === selectedBillId);
      if (found) return found;
    }
    return sortedBills[0] ?? null;
  }, [selectedBillId, sortedBills]);

  const previousBill = useMemo(() => {
    if (!activeBill) return undefined;
    const sameUnit = sortedBills.filter((b) => b.unitId === activeBill.unitId);
    const idx = sameUnit.findIndex((b) => b.id === activeBill.id);
    return idx >= 0 ? sameUnit[idx + 1] : undefined;
  }, [activeBill, sortedBills]);

  const loadSummary = useMemo(
    () => summarizeUnitElectricLoad(appliances, sortedBills),
    [appliances, sortedBills]
  );

  const activeBillAnalysis = useMemo(() => {
    if (!activeBill) return null;
    const billUnitApps = appliances.filter((a) => a.unitId === activeBill.unitId);
    const billUnitSummary =
      billUnitApps.length > 0
        ? summarizeUnitElectricLoad(billUnitApps, [activeBill])
        : loadSummary;
    return analyzeElectricityBill(activeBill, billUnitSummary, previousBill);
  }, [activeBill, appliances, loadSummary, previousBill]);

  const filteredAppliances = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return appliances.filter((app) => {
      if (categoryFilter !== 'all' && app.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        (app.notes ?? '').toLowerCase().includes(q) ||
        ELECTRIC_LOAD_CATEGORY_CATALOG[app.category].labelEn.toLowerCase().includes(q)
      );
    });
  }, [appliances, categoryFilter, searchTerm]);

  const monthlyTrendData = useMemo(() => {
    const chrono = [...sortedBills].reverse();
    return chrono.map((b) => ({
      month: b.billingMonth,
      billedKwh: b.unitsConsumedKwh,
      estimatedKwh: Math.round(loadSummary.estimatedMonthlyKwh),
      totalInr: b.totalBillAmountInr,
      ratePerKwh: b.unitsConsumedKwh > 0 ? Math.round((b.totalBillAmountInr / b.unitsConsumedKwh) * 100) / 100 : 0,
    }));
  }, [loadSummary.estimatedMonthlyKwh, sortedBills]);

  const openAddLoadModal = () => {
    setLoadUnitId(selectedUnitId === 'all' ? effectiveWriteUnitId : selectedUnitId);
    setLoadName('');
    setLoadCategory('machinery');
    setLoadRatingVal('10');
    setLoadRatingUnit('hp');
    setLoadQty('1');
    setLoadPhase('3-phase');
    setLoadDailyHours('22');
    setLoadDaysMonth('26');
    setLoadFactorPct('82');
    setLoadStatus('active');
    setLoadNotes('');
    setLoadFormError('');
    setShowAddLoadModal(true);
  };

  const handleSubmitAddLoad = (e: React.FormEvent) => {
    e.preventDefault();
    const draft: ElectricApplianceDraft = {
      name: loadName,
      category: loadCategory,
      powerRatingValue: Number(loadRatingVal),
      powerRatingUnit: loadRatingUnit,
      quantity: Math.round(Number(loadQty) || 1),
      phase: loadPhase,
      dailyRunHours: Number(loadDailyHours),
      runningDaysPerMonth: Math.round(Number(loadDaysMonth) || 26),
      loadFactorPct: Number(loadFactorPct),
      status: loadStatus,
      notes: loadNotes.trim() || undefined,
    };
    const check = validateElectricApplianceDraft(draft);
    if (!check.valid) {
      setLoadFormError(check.error);
      return;
    }
    const res = onAddAppliance(loadUnitId || effectiveWriteUnitId, draft);
    if (!res.ok) {
      setLoadFormError(res.error || 'Could not add electric load.');
      return;
    }
    setShowAddLoadModal(false);
  };

  const openAddBillModal = () => {
    const targetUnit = selectedUnitId === 'all' ? effectiveWriteUnitId : selectedUnitId;
    const latestForUnit = sortedBills.find((b) => b.unitId === targetUnit) ?? sortedBills[0];
    setBillUnitId(targetUnit);
    setBillMonth(todayIso.slice(0, 7));
    setBillProvider(latestForUnit?.providerName ?? 'DGVCL');
    setBillConsumerNo(latestForUnit?.consumerNo ?? '');
    setBillNo('');
    setBillDate(todayIso);
    setBillDueDate(todayIso);
    setBillUnitsKwh('');
    setBillSanctionedKw(
      String(latestForUnit?.sanctionedLoadKw ?? Math.max(50, Math.ceil(loadSummary.totalConnectedKw * 1.15)))
    );
    setBillMaxDemandKw('');
    setBillPf('0.95');
    setBillEnergyInr('');
    setBillFixedInr('');
    setBillFuelInr('');
    setBillDutyInr('');
    setBillPfAdjInr('0');
    setBillTotalInr('');
    setBillNotes('');
    setBillFormError('');
    setShowAddBillModal(true);
  };

  const closeAddBillModal = () => {
    setShowAddBillModal(false);
    setBillFormError('');
  };

  const handleAutoSumBillTotal = () => {
    const sum =
      (Number(billEnergyInr) || 0) +
      (Number(billFixedInr) || 0) +
      (Number(billFuelInr) || 0) +
      (Number(billDutyInr) || 0) +
      (Number(billPfAdjInr) || 0);
    if (sum > 0) setBillTotalInr(String(Math.round(sum * 100) / 100));
  };

  const handleSubmitBill = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const energy = Number(billEnergyInr) || 0;
      const fixed = Number(billFixedInr) || 0;
      const fuel = Number(billFuelInr) || 0;
      const duty = Number(billDutyInr) || 0;
      const pfAdj = Number(billPfAdjInr) || 0;
      const rawTotal = Number(billTotalInr);
      const total = Number.isFinite(rawTotal) && rawTotal > 0 ? rawTotal : energy + fixed + fuel + duty + pfAdj;

      const rawDraft: ElectricityBillDraft = {
        billingMonth: billMonth,
        providerName: billProvider.trim(),
        consumerNo: billConsumerNo.trim(),
        billNo: billNo.trim() || `EB-${billMonth.replace('-', '')}-${String(bills.length + 1).padStart(3, '0')}`,
        billDate: billDate || todayIso,
        dueDate: billDueDate || todayIso,
        unitsConsumedKwh: Number(billUnitsKwh),
        sanctionedLoadKw: Number(billSanctionedKw),
        recordedMaxDemandKw: Number(billMaxDemandKw) || 0,
        powerFactor: Number(billPf) || 0.95,
        energyChargesInr: energy,
        fixedDemandChargesInr: fixed,
        fuelSurchargeInr: fuel,
        electricityDutyInr: duty,
        pfPenaltyOrRebateInr: pfAdj,
        totalBillAmountInr: total,
        notes: billNotes.trim() || undefined,
      };

      const draft = sanitizeElectricityBillDraft(rawDraft, todayIso);
      const check = validateElectricityBillDraft(draft);
      if (!check.valid) {
        setBillFormError(check.error);
        billFormTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        return;
      }

      const res = onAddBill(billUnitId || effectiveWriteUnitId, draft);
      if (!res.ok) {
        setBillFormError(res.error || 'Could not save electricity bill.');
        billFormTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        return;
      }
      if (res.billId) {
        setSelectedBillId(res.billId);
      }
      closeAddBillModal();
      setActiveTab('bills');
    } catch {
      setBillFormError('Could not save electricity bill. Please verify the entered values and try again.');
      billFormTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handleExportReport = () => {
    const loadRows = appliances.map((a) => {
      const est = computeApplianceEnergy(a, loadSummary.effectiveTariffInr);
      return {
        Unit: unitNameMap.get(a.unitId) ?? a.unitId,
        Appliance: a.name,
        Category: ELECTRIC_LOAD_CATEGORY_CATALOG[a.category].labelEn,
        Rating: `${a.powerRatingValue} ${a.powerRatingUnit.toUpperCase()}`,
        Qty: a.quantity,
        'Connected kW': est.totalConnectedKw,
        'Connected HP': est.totalConnectedHp,
        Phase: a.phase,
        'Hrs/Day': a.dailyRunHours,
        'Days/Mo': a.runningDaysPerMonth,
        'Load Factor %': a.loadFactorPct,
        'Est Monthly kWh': est.estimatedMonthlyKwh,
        'Est Monthly Cost (INR)': est.estimatedMonthlyCostInr,
        Status: a.status.toUpperCase(),
      };
    });
    const billRows = sortedBills.map((b) => ({
      Unit: unitNameMap.get(b.unitId) ?? b.unitId,
      Month: b.billingMonth,
      Provider: b.providerName,
      'Consumer No': b.consumerNo,
      'Bill No': b.billNo,
      'Units (kWh)': b.unitsConsumedKwh,
      'Sanctioned (kW)': b.sanctionedLoadKw,
      'Max Demand (kW)': b.recordedMaxDemandKw,
      'Power Factor': b.powerFactor,
      'Total Bill (INR)': b.totalBillAmountInr,
      'Effective Rate (INR/kWh)':
        b.unitsConsumedKwh > 0
          ? Math.round((b.totalBillAmountInr / b.unitsConsumedKwh) * 100) / 100
          : 0,
    }));
    downloadSheetsExcel(
      [
        { name: 'Unit_Electric_Load', rows: loadRows },
        { name: 'Electricity_Bills', rows: billRows },
      ],
      `Neelam_Textile_Electric_Load_Analysis_${todayIso}.xlsx`
    );
  };

  const previewNewKw = useMemo(() => {
    const single = convertRatingToKw(Number(loadRatingVal) || 0, loadRatingUnit);
    return Math.round(single * Math.max(1, Math.round(Number(loadQty) || 1)) * 100) / 100;
  }, [loadQty, loadRatingUnit, loadRatingVal]);

  return (
    <div data-testid="electric-load-view" className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">
              {lang === 'hi'
                ? 'इलेक्ट्रिक लोड व बिजली बिल विश्लेषण'
                : 'Electric Load Appliances & Bill Analysis'}
            </h1>
            <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-blue-50 text-blue-800 border border-blue-200">
              {selectedUnitId === 'all'
                ? lang === 'hi'
                  ? 'सभी यूनिट (संयुक्त)'
                  : 'All Units (Consolidated)'
                : unitNameMap.get(selectedUnitId) ?? selectedUnitId}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'hi'
              ? 'यूनिट के सभी मोटर/लोड जोड़ें या हटाएं और मासिक बिजली बिल दर्ज करके पावर फैक्टर, मैक्स डिमांड व खपत विश्लेषण देखें।'
              : 'Manage unit-wise connected load (kW / HP / W), record monthly utility bills, and audit power factor, max demand, and energy variance.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canManage && (
            <button
              type="button"
              data-testid="open-add-load-btn"
              onClick={openAddLoadModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-blue-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'hi' ? 'लोड जोड़ें' : 'Add Load Appliance'}</span>
            </button>
          )}
          {canManage && (
            <button
              type="button"
              data-testid="open-add-bill-btn"
              onClick={openAddBillModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'hi' ? 'बिजली बिल जोड़ें' : 'Add Electricity Bill'}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="export-electric-excel-btn"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'hi' ? 'एक्सेल निर्यात' : 'Export Excel'}</span>
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div
          data-testid="kpi-connected-load"
          className="bg-white border border-slate-200 rounded-xl p-4"
        >
          <div className="text-xs font-medium text-slate-500">
            {lang === 'hi' ? 'कुल कनेक्टेड लोड' : 'Total Connected Load'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatIndianNumber(loadSummary.totalConnectedKw, 2)} kW
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
            {formatIndianNumber(loadSummary.totalConnectedHp, 1)} HP · {loadSummary.activeAppliancesCount}/{loadSummary.totalAppliancesCount} active
          </div>
        </div>

        <div
          data-testid="kpi-est-monthly-kwh"
          className="bg-white border border-slate-200 rounded-xl p-4"
        >
          <div className="text-xs font-medium text-slate-500">
            {lang === 'hi' ? 'अनुमानित मासिक खपत' : 'Est. Monthly Energy'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
            {formatIndianNumber(Math.round(loadSummary.estimatedMonthlyKwh), 0)} kWh
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
            {formatCurrencyInr(loadSummary.estimatedMonthlyCostInr)} @ ₹{loadSummary.effectiveTariffInr.toFixed(2)}/kWh
          </div>
        </div>

        <div
          data-testid="kpi-sanctioned-demand"
          className="bg-white border border-slate-200 rounded-xl p-4"
        >
          <div className="text-xs font-medium text-slate-500">
            {lang === 'hi' ? 'स्वीकृत लोड बनाम मैक्स डिमांड' : 'Sanctioned vs Peak MD'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {activeBill ? `${activeBill.recordedMaxDemandKw} / ${activeBill.sanctionedLoadKw} kW` : '—'}
          </div>
          <div className="text-xs mt-1.5 font-mono tabular-nums">
            {activeBillAnalysis ? (
              <span
                className={
                  activeBillAnalysis.demandStatus === 'over_limit'
                    ? 'text-red-700 font-semibold'
                    : activeBillAnalysis.demandStatus === 'near_limit'
                    ? 'text-amber-700 font-semibold'
                    : 'text-emerald-700 font-medium'
                }
              >
                {activeBillAnalysis.demandRatioPct}% demand · LF {activeBillAnalysis.loadFactorPct}%
              </span>
            ) : (
              <span className="text-slate-500">Add a bill to audit demand</span>
            )}
          </div>
        </div>

        <div
          data-testid="kpi-power-factor"
          className="bg-white border border-slate-200 rounded-xl p-4"
        >
          <div className="text-xs font-medium text-slate-500">
            {lang === 'hi' ? 'पावर फैक्टर व प्रभावी दर' : 'Latest Power Factor & Rate'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {activeBill ? `${Number(activeBill.powerFactor ?? 0).toFixed(2)} PF` : '—'}
          </div>
          <div className="text-xs mt-1.5">
            {activeBillAnalysis ? (
              <span
                className={
                  activeBillAnalysis.pfStatus === 'penalty_risk'
                    ? 'text-red-700 font-semibold'
                    : activeBillAnalysis.pfStatus === 'suboptimal'
                    ? 'text-amber-700 font-semibold'
                    : 'text-emerald-700 font-medium'
                }
              >
                {activeBillAnalysis.pfStatus === 'penalty_risk'
                  ? 'Penalty Risk (< 0.90)'
                  : activeBillAnalysis.pfStatus === 'suboptimal'
                  ? 'Tune APFC (< 0.95)'
                  : 'Optimal Rebate Zone'}
                {' · '}₹{activeBillAnalysis.effectiveRatePerKwh.toFixed(2)}/kWh
              </span>
            ) : (
              <span className="text-slate-500">No bill analyzed yet</span>
            )}
          </div>
        </div>
      </div>

      {/* Workspace Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="inline-flex shrink-0 items-center p-1 bg-slate-100 rounded-lg border border-slate-200 self-start">
          <button
            type="button"
            data-testid="tab-electric-appliances"
            onClick={() => setActiveTab('appliances')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap ${
              activeTab === 'appliances'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>
              {lang === 'hi' ? 'यूनिट लोड उपकरण' : 'Unit Load Appliances'} ({appliances.length})
            </span>
          </button>
          <button
            type="button"
            data-testid="tab-electricity-bills"
            onClick={() => setActiveTab('bills')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap ${
              activeTab === 'bills'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>
              {lang === 'hi' ? 'बिजली बिल विश्लेषण' : 'Electricity Bill Analysis'} ({sortedBills.length})
            </span>
          </button>
        </div>

        <div className="text-xs text-slate-500">
          {activeTab === 'appliances'
            ? lang === 'hi'
              ? '1 HP = 0.7457 kW · लोड जोड़ने या हटाने पर मासिक खपत अनुमान अपने-आप अपडेट होता है।'
              : '1 HP = 0.7457 kW · Monthly kWh & cost estimates update live as unit loads are added or deleted.'
            : lang === 'hi'
            ? 'मासिक बिजली बिल दर्ज करें — पावर फैक्टर, मैक्स डिमांड व लोड अंतर तुरंत जांचें।'
            : 'Enter monthly utility bill readings to audit PF penalties, peak demand, and load variance.'}
        </div>
      </div>

      {/* TAB 1: UNIT ELECTRIC LOAD APPLIANCES */}
      {activeTab === 'appliances' && (
        <div className="space-y-4">
          {/* Category Breakdown Strip */}
          {loadSummary.categoryBreakdown.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {loadSummary.categoryBreakdown.map((cat) => (
                <button
                  key={cat.category}
                  type="button"
                  onClick={() =>
                    setCategoryFilter((prev) => (prev === cat.category ? 'all' : cat.category))
                  }
                  className={`text-left p-3 rounded-xl border transition-colors ${
                    categoryFilter === cat.category
                      ? 'bg-blue-50/70 border-blue-400'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 truncate">
                      {lang === 'hi' ? cat.labelHi : cat.labelEn}
                    </span>
                    <span className="text-[11px] font-mono font-bold text-slate-600">
                      {cat.sharePct}%
                    </span>
                  </div>
                  <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {formatIndianNumber(cat.connectedKw, 2)} kW
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                    {formatIndianNumber(Math.round(cat.estimatedMonthlyKwh), 0)} kWh/mo · {cat.appliancesCount} items
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                    categoryFilter === 'all'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  All ({appliances.length})
                </button>
                {ELECTRIC_LOAD_CATEGORY_ORDER.map((catId) => {
                  const meta = ELECTRIC_LOAD_CATEGORY_CATALOG[catId];
                  const count = appliances.filter((a) => a.category === catId).length;
                  if (count === 0) return null;
                  return (
                    <button
                      key={catId}
                      type="button"
                      onClick={() => setCategoryFilter(catId)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                        categoryFilter === catId
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {lang === 'hi' ? meta.labelHi : meta.labelEn} ({count})
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={lang === 'hi' ? 'मोटर या उपकरण खोजें...' : 'Search motor or appliance...'}
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table data-testid="electric-appliances-table" className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-4 py-2.5 text-left font-semibold">Appliance / Load</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Category</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Rating × Qty</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Connected Load</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Schedule</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Est. Monthly kWh</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Est. Cost (₹)</th>
                    <th className="px-3 py-2.5 text-center font-semibold">Status</th>
                    {canManage && <th className="px-4 py-2.5 text-right font-semibold">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAppliances.length === 0 ? (
                    <tr>
                      <td colSpan={canManage ? 9 : 8} className="px-4 py-10 text-center text-slate-500">
                        No electric load appliances found for this unit. Click <strong>Add Load Appliance</strong> to register motors, compressors, or lighting.
                      </td>
                    </tr>
                  ) : (
                    filteredAppliances.map((app) => {
                      const est = computeApplianceEnergy(app, loadSummary.effectiveTariffInr);
                      const meta = ELECTRIC_LOAD_CATEGORY_CATALOG[app.category];
                      const isConfirming = confirmDeleteAppId === app.id;
                      return (
                        <tr key={app.id} data-testid={`appliance-row-${app.id}`} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{app.name}</div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span>{app.phase}</span>
                              {selectedUnitId === 'all' && (
                                <span className="px-1.5 py-0.2 bg-slate-100 text-slate-600 rounded">
                                  {unitNameMap.get(app.unitId) ?? app.unitId}
                                </span>
                              )}
                              {app.notes && <span>· {app.notes}</span>}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border whitespace-nowrap ${meta.badgeClass}`}
                            >
                              {lang === 'hi' ? meta.labelHi : meta.labelEn}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {app.powerRatingValue} {app.powerRatingUnit.toUpperCase()} × {app.quantity}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="font-bold text-slate-900">{est.totalConnectedKw.toFixed(2)} kW</div>
                            <div className="text-[11px] text-slate-500">{est.totalConnectedHp.toFixed(1)} HP</div>
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            <div>
                              {app.dailyRunHours}h/d × {app.runningDaysPerMonth}d
                            </div>
                            <div className="text-[11px] text-slate-400">LF {app.loadFactorPct}%</div>
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-blue-800 whitespace-nowrap">
                            {formatIndianNumber(Math.round(est.estimatedMonthlyKwh), 0)} kWh
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatCurrencyInr(est.estimatedMonthlyCostInr)}
                          </td>
                          <td className="px-3 py-3 text-center">
                            {canManage ? (
                              <select
                                aria-label={`Status for ${app.name}`}
                                value={app.status}
                                onChange={(e) =>
                                  onToggleApplianceStatus(
                                    app.id,
                                    e.target.value as ElectricLoadAppliance['status']
                                  )
                                }
                                className={`px-2 py-1 text-[11px] font-semibold rounded-md border ${
                                  app.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : app.status === 'standby'
                                    ? 'bg-slate-100 text-slate-700 border-slate-300'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                              >
                                <option value="active">Active</option>
                                <option value="standby">Standby</option>
                                <option value="maintenance">Maint</option>
                              </select>
                            ) : (
                              <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-slate-100 text-slate-700">
                                {app.status}
                              </span>
                            )}
                          </td>
                          {canManage && (
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              {isConfirming ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    data-testid={`confirm-delete-appliance-${app.id}`}
                                    onClick={() => {
                                      onDeleteAppliance(app.id);
                                      setConfirmDeleteAppId(null);
                                    }}
                                    className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded hover:bg-red-700"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteAppId(null)}
                                    className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-slate-100 rounded hover:bg-slate-200"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  data-testid={`delete-appliance-${app.id}`}
                                  aria-label={`Delete ${app.name}`}
                                  onClick={() => setConfirmDeleteAppId(app.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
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
          </div>
        </div>
      )}

      {/* TAB 2: ELECTRICITY BILL ANALYSIS */}
      {activeTab === 'bills' && (
        <div className="space-y-5">
          {/* Selected Bill Selector + Quick Add Bill Action */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">Analyzed Bill:</span>
              {sortedBills.length === 0 ? (
                <span className="text-xs text-slate-500">No electricity bills recorded yet.</span>
              ) : (
                sortedBills.map((b) => {
                  const isSel = activeBill?.id === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      data-testid={`select-ebill-${b.id}`}
                      onClick={() => setSelectedBillId(b.id)}
                      className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-lg border transition-colors ${
                        isSel
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {b.billingMonth} · {b.providerName}
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {canManage && (
                <button
                  type="button"
                  onClick={openAddBillModal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add New Bill</span>
                </button>
              )}
            </div>
          </div>

          {/* Deep Audit Findings + Charts for Active Bill */}
          {activeBill && activeBillAnalysis && (
            <>
              {/* Actionable Audit Findings */}
              <div
                data-testid="bill-analysis-findings"
                className="grid grid-cols-1 md:grid-cols-2 gap-3"
              >
                {activeBillAnalysis.findings.map((finding, idx) => (
                  <div
                    key={idx}
                    className={`p-3.5 rounded-xl border flex items-start gap-2.5 ${
                      finding.severity === 'critical'
                        ? 'bg-red-50/80 border-red-200 text-red-950'
                        : finding.severity === 'warning'
                        ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                        : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                    }`}
                  >
                    {finding.severity === 'good' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          finding.severity === 'critical' ? 'text-red-600' : 'text-amber-600'
                        }`}
                      />
                    )}
                    <div className="text-xs">
                      <div className="font-bold">{finding.title}</div>
                      <div className="mt-0.5 opacity-90">{finding.detail}</div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Charts & Charge Breakdown */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                {/* Left 7 cols: Monthly Billed vs Connected-Load Estimate Chart */}
                <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Billed kWh vs Connected-Load Estimate
                      </h3>
                      <p className="text-xs text-slate-500">
                        Monthly utility consumption compared against registered unit appliances
                      </p>
                    </div>
                    <span className="text-xs font-mono font-semibold text-indigo-800 bg-indigo-50 px-2.5 py-1 rounded border border-indigo-200">
                      Variance: {activeBillAnalysis.kwhVariancePct >= 0 ? '+' : ''}
                      {activeBillAnalysis.kwhVariancePct}%
                    </span>
                  </div>

                  <div className="h-[240px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={monthlyTrendData} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                        <Tooltip
                          formatter={(val: unknown) => `${formatIndianNumber(Number(val) || 0, 0)} kWh`}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="billedKwh" name="Actual Billed kWh" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                        <Bar
                          dataKey="estimatedKwh"
                          name="Connected Load Est. kWh"
                          fill="#94A3B8"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Right 5 cols: Bill Charge Composition & Efficiency Metrics */}
                <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Bill Cost Audit ({activeBill.billingMonth})
                      </h3>
                      <p className="text-xs text-slate-500">
                        {activeBill.providerName} · Consumer #{activeBill.consumerNo}
                      </p>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-base font-bold text-slate-900">
                        {formatCurrencyInr(activeBill.totalBillAmountInr)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        ₹{activeBillAnalysis.effectiveRatePerKwh.toFixed(2)} / kWh
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5 text-xs pt-1">
                    {[
                      {
                        label: 'Energy Charges',
                        amt: activeBill.energyChargesInr,
                        pct: activeBillAnalysis.chargeShares.energyPct,
                        color: 'bg-blue-600',
                      },
                      {
                        label: 'Fixed / Demand Charges',
                        amt: activeBill.fixedDemandChargesInr,
                        pct: activeBillAnalysis.chargeShares.fixedPct,
                        color: 'bg-indigo-500',
                      },
                      {
                        label: 'Fuel / FPPPA Surcharge',
                        amt: activeBill.fuelSurchargeInr,
                        pct: activeBillAnalysis.chargeShares.fuelPct,
                        color: 'bg-amber-500',
                      },
                      {
                        label: 'Electricity Duty',
                        amt: activeBill.electricityDutyInr,
                        pct: activeBillAnalysis.chargeShares.dutyPct,
                        color: 'bg-slate-500',
                      },
                    ].map((row) => (
                      <div key={row.label} className="space-y-1">
                        <div className="flex items-center justify-between font-mono tabular-nums">
                          <span className="font-sans text-slate-700 font-medium">{row.label}</span>
                          <span className="text-slate-900 font-semibold">
                            {formatCurrencyInr(row.amt)} ({row.pct}%)
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${row.color} rounded-full`}
                            style={{ width: `${Math.min(100, Math.max(2, row.pct))}%` }}
                          />
                        </div>
                      </div>
                    ))}

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between font-mono tabular-nums">
                      <span className="font-sans text-slate-700 font-medium">
                        PF Penalty (+) / Rebate (-)
                      </span>
                      <span
                        className={`font-bold ${
                          activeBill.pfPenaltyOrRebateInr > 0
                            ? 'text-red-700'
                            : activeBill.pfPenaltyOrRebateInr < 0
                            ? 'text-emerald-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {activeBill.pfPenaltyOrRebateInr > 0 ? '+' : ''}
                        {formatCurrencyInr(activeBill.pfPenaltyOrRebateInr)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center font-mono tabular-nums">
                    <div className="p-2 bg-slate-50 rounded-lg border border-slate-200">
                      <div className="text-[10px] font-sans text-slate-500">Load Factor</div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">
                        {activeBillAnalysis.loadFactorPct}%
                      </div>
                    </div>
                    <div className="p-2 bg-slate-50 rounded-lg border border-slate-200">
                      <div className="text-[10px] font-sans text-slate-500">Demand Ratio</div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">
                        {activeBillAnalysis.demandRatioPct}%
                      </div>
                    </div>
                    <div className="p-2 bg-slate-50 rounded-lg border border-slate-200">
                      <div className="text-[10px] font-sans text-slate-500">MoM Change</div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">
                        {activeBillAnalysis.momKwhChangePct !== null
                          ? `${activeBillAnalysis.momKwhChangePct >= 0 ? '+' : ''}${activeBillAnalysis.momKwhChangePct}%`
                          : '—'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Electricity Bills Register */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Electricity Bills Register ({sortedBills.length})
              </h3>
              <span className="text-xs text-slate-500">
                Click any bill row to inspect audit breakdown
              </span>
            </div>
            <div className="overflow-x-auto">
              <table data-testid="electricity-bills-table" className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-4 py-2.5 text-left font-semibold">Month &amp; Provider</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Bill / Consumer No</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Units (kWh)</th>
                    <th className="px-3 py-2.5 text-right font-semibold">MD / Sanctioned</th>
                    <th className="px-3 py-2.5 text-center font-semibold">PF</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Total Bill</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedBills.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        No electricity bills recorded yet. Click <strong>Add Electricity Bill</strong> to enter monthly readings and run utility analysis.
                      </td>
                    </tr>
                  ) : (
                    sortedBills.map((b) => {
                      const isSelected = activeBill?.id === b.id;
                      const isConfirming = confirmDeleteBillId === b.id;
                      return (
                        <tr
                          key={b.id}
                          data-testid={`ebill-row-${b.id}`}
                          className={`hover:bg-slate-50 ${isSelected ? 'bg-indigo-50/40' : ''}`}
                        >
                          <td className="px-4 py-3">
                            <div className="font-bold font-mono text-slate-900">{b.billingMonth}</div>
                            <div className="text-[11px] text-slate-500">
                              {b.providerName}
                              {selectedUnitId === 'all' && ` · ${unitNameMap.get(b.unitId) ?? b.unitId}`}
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono text-slate-700">
                            <div>{b.billNo}</div>
                            <div className="text-[11px] text-slate-400">#{b.consumerNo}</div>
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums font-bold text-blue-800">
                            {formatIndianNumber(b.unitsConsumedKwh, 0)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                            {b.recordedMaxDemandKw} / {b.sanctionedLoadKw} kW
                          </td>
                          <td className="px-3 py-3 text-center font-mono tabular-nums">
                            {(() => {
                              const pfVal = Number(b.powerFactor ?? 0);
                              return (
                                <span
                                  className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                                    pfVal < 0.9
                                      ? 'bg-red-100 text-red-800'
                                      : pfVal < 0.95
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {pfVal.toFixed(2)}
                                </span>
                              );
                            })()}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                            {formatCurrencyInr(b.totalBillAmountInr)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedBillId(b.id)}
                                className="px-2 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded hover:bg-indigo-100"
                              >
                                {isSelected ? 'Analyzing' : 'Analyze'}
                              </button>
                              {canManage &&
                                (isConfirming ? (
                                  <>
                                    <button
                                      type="button"
                                      data-testid={`confirm-delete-ebill-${b.id}`}
                                      onClick={() => {
                                        onDeleteBill(b.id);
                                        setConfirmDeleteBillId(null);
                                      }}
                                      className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded hover:bg-red-700"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteBillId(null)}
                                      className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-slate-100 rounded"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    data-testid={`delete-ebill-${b.id}`}
                                    aria-label={`Delete bill ${b.billingMonth}`}
                                    onClick={() => setConfirmDeleteBillId(b.id)}
                                    className="p-1 text-red-600 hover:bg-red-50 rounded"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                ))}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: ADD ELECTRIC LOAD APPLIANCE */}
      {showAddLoadModal && (
        <div
          data-testid="add-load-modal"
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-blue-700" />
                <h2 className="text-sm font-bold text-slate-900">
                  {lang === 'hi' ? 'नया इलेक्ट्रिक लोड जोड़ें' : 'Add Electric Load Appliance to Unit'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close add load modal"
                onClick={() => setShowAddLoadModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitAddLoad} className="p-5 overflow-y-auto space-y-3.5 text-xs">
              {loadFormError && (
                <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-800 font-medium">
                  {loadFormError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="load-unit" className="block font-semibold text-slate-700 mb-1">
                    Manufacturing Unit
                  </label>
                  <select
                    id="load-unit"
                    data-testid="load-unit-select"
                    value={loadUnitId}
                    onChange={(e) => setLoadUnitId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {activeUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.code} — {u.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="load-category" className="block font-semibold text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    id="load-category"
                    data-testid="load-category-select"
                    value={loadCategory}
                    onChange={(e) => {
                      const next = e.target.value as ElectricLoadCategory;
                      setLoadCategory(next);
                      setLoadFactorPct(String(ELECTRIC_LOAD_CATEGORY_CATALOG[next].defaultLoadFactorPct));
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {ELECTRIC_LOAD_CATEGORY_ORDER.map((catId) => (
                      <option key={catId} value={catId}>
                        {ELECTRIC_LOAD_CATEGORY_CATALOG[catId].labelEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="load-name" className="block font-semibold text-slate-700 mb-1">
                  Appliance / Motor Name *
                </label>
                <input
                  id="load-name"
                  data-testid="load-name-input"
                  type="text"
                  required
                  value={loadName}
                  onChange={(e) => setLoadName(e.target.value)}
                  placeholder="e.g. TFO-09 Main Drive Motor, Air Compressor 15 HP, LED Bay Lights"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="load-rating" className="block font-semibold text-slate-700 mb-1">
                    Power Rating *
                  </label>
                  <input
                    id="load-rating"
                    data-testid="load-rating-input"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={loadRatingVal}
                    onChange={(e) => setLoadRatingVal(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="load-unit-type" className="block font-semibold text-slate-700 mb-1">
                    Rating Unit
                  </label>
                  <select
                    id="load-unit-type"
                    data-testid="load-rating-unit-select"
                    value={loadRatingUnit}
                    onChange={(e) => setLoadRatingUnit(e.target.value as PowerRatingUnit)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                  >
                    <option value="hp">HP (Horsepower)</option>
                    <option value="kw">kW (Kilowatt)</option>
                    <option value="w">W (Watt)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="load-qty" className="block font-semibold text-slate-700 mb-1">
                    Quantity *
                  </label>
                  <input
                    id="load-qty"
                    data-testid="load-qty-input"
                    type="number"
                    min="1"
                    max="500"
                    required
                    value={loadQty}
                    onChange={(e) => setLoadQty(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between font-mono tabular-nums">
                <span className="font-sans text-blue-900 font-semibold">Calculated Connected Load:</span>
                <strong className="text-blue-900 text-sm">{previewNewKw.toFixed(2)} kW</strong>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="load-phase" className="block font-semibold text-slate-700 mb-1">
                    Phase
                  </label>
                  <select
                    id="load-phase"
                    value={loadPhase}
                    onChange={(e) => setLoadPhase(e.target.value as '3-phase' | '1-phase')}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="3-phase">3-Phase</option>
                    <option value="1-phase">1-Phase</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="load-hours" className="block font-semibold text-slate-700 mb-1">
                    Hrs / Day
                  </label>
                  <input
                    id="load-hours"
                    data-testid="load-hours-input"
                    type="number"
                    min="0"
                    max="24"
                    step="0.5"
                    value={loadDailyHours}
                    onChange={(e) => setLoadDailyHours(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="load-days" className="block font-semibold text-slate-700 mb-1">
                    Days / Mo
                  </label>
                  <input
                    id="load-days"
                    type="number"
                    min="1"
                    max="31"
                    value={loadDaysMonth}
                    onChange={(e) => setLoadDaysMonth(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="load-lf" className="block font-semibold text-slate-700 mb-1">
                    Load Factor %
                  </label>
                  <input
                    id="load-lf"
                    type="number"
                    min="5"
                    max="100"
                    value={loadFactorPct}
                    onChange={(e) => setLoadFactorPct(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="load-status" className="block font-semibold text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    id="load-status"
                    value={loadStatus}
                    onChange={(e) => setLoadStatus(e.target.value as 'active' | 'standby' | 'maintenance')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="standby">Standby</option>
                    <option value="maintenance">Maintenance</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="load-notes" className="block font-semibold text-slate-700 mb-1">
                    Notes (Optional)
                  </label>
                  <input
                    id="load-notes"
                    type="text"
                    maxLength={240}
                    value={loadNotes}
                    onChange={(e) => setLoadNotes(e.target.value)}
                    placeholder="Panel feeder, VFD drive, location..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddLoadModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="submit-add-load-btn"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-blue-800"
                >
                  Save Electric Load
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADD & ANALYZE ELECTRICITY BILL */}
      {showAddBillModal && (
        <div
          data-testid="add-bill-modal"
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Gauge className="w-4 h-4 text-indigo-700" />
                <h2 className="text-sm font-bold text-slate-900">
                  {lang === 'hi'
                    ? 'बिजली बिल जोड़ें व विश्लेषण'
                    : 'Add Electricity Bill & Run Utility Audit'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close add bill modal"
                onClick={closeAddBillModal}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              noValidate
              onSubmit={handleSubmitBill}
              className="p-5 overflow-y-auto space-y-4 text-xs"
            >
              <div ref={billFormTopRef} />
              {billFormError && (
                <div
                  role="alert"
                  data-testid="ebill-form-error"
                  className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-800 font-medium"
                >
                  {billFormError}
                </div>
              )}

              <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="ebill-unit" className="block font-semibold text-slate-700 mb-1">
                        Unit
                      </label>
                      <select
                        id="ebill-unit"
                        value={billUnitId}
                        onChange={(e) => setBillUnitId(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        {activeUnits.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.code} — {u.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="ebill-month" className="block font-semibold text-slate-700 mb-1">
                        Billing Month *
                      </label>
                      <input
                        id="ebill-month"
                        data-testid="ebill-month-input"
                        type="month"
                        required
                        value={billMonth}
                        onChange={(e) => setBillMonth(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="ebill-provider" className="block font-semibold text-slate-700 mb-1">
                        Utility / DISCOM *
                      </label>
                      <input
                        id="ebill-provider"
                        data-testid="ebill-provider-input"
                        type="text"
                        required
                        value={billProvider}
                        onChange={(e) => setBillProvider(e.target.value)}
                        placeholder="DGVCL / Torrent / UGVCL"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label htmlFor="ebill-consumer" className="block font-semibold text-slate-700 mb-1">
                        Consumer No *
                      </label>
                      <input
                        id="ebill-consumer"
                        data-testid="ebill-consumer-input"
                        type="text"
                        required
                        value={billConsumerNo}
                        onChange={(e) => setBillConsumerNo(e.target.value)}
                        placeholder="e.g. 14802004519"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="ebill-no" className="block font-semibold text-slate-700 mb-1">
                        Bill Number
                      </label>
                      <input
                        id="ebill-no"
                        data-testid="ebill-no-input"
                        type="text"
                        value={billNo}
                        onChange={(e) => setBillNo(e.target.value)}
                        placeholder="Auto-generated if blank"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="ebill-date" className="block font-semibold text-slate-700 mb-1">
                        Bill Date
                      </label>
                      <input
                        id="ebill-date"
                        type="date"
                        value={billDate}
                        onChange={(e) => setBillDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="ebill-due" className="block font-semibold text-slate-700 mb-1">
                        Due Date
                      </label>
                      <input
                        id="ebill-due"
                        type="date"
                        value={billDueDate}
                        onChange={(e) => setBillDueDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label htmlFor="ebill-kwh" className="block font-semibold text-slate-700 mb-1">
                        Units (kWh) *
                      </label>
                      <input
                        id="ebill-kwh"
                        data-testid="ebill-kwh-input"
                        type="number"
                        step="1"
                        min="1"
                        required
                        value={billUnitsKwh}
                        onChange={(e) => setBillUnitsKwh(e.target.value)}
                        placeholder="e.g. 42500"
                        className="w-full px-2.5 py-1.5 border border-blue-300 bg-blue-50/30 rounded-lg font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label htmlFor="ebill-sanctioned" className="block font-semibold text-slate-700 mb-1">
                        Sanctioned (kW) *
                      </label>
                      <input
                        id="ebill-sanctioned"
                        data-testid="ebill-sanctioned-input"
                        type="number"
                        step="0.1"
                        min="1"
                        required
                        value={billSanctionedKw}
                        onChange={(e) => setBillSanctionedKw(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="ebill-md" className="block font-semibold text-slate-700 mb-1">
                        Max Demand (kW)
                      </label>
                      <input
                        id="ebill-md"
                        data-testid="ebill-md-input"
                        type="number"
                        step="0.1"
                        min="0"
                        value={billMaxDemandKw}
                        onChange={(e) => setBillMaxDemandKw(e.target.value)}
                        placeholder="e.g. 108.5"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="ebill-pf" className="block font-semibold text-slate-700 mb-1">
                        Power Factor *
                      </label>
                      <input
                        id="ebill-pf"
                        data-testid="ebill-pf-input"
                        type="number"
                        step="0.01"
                        min="0.30"
                        max="1.00"
                        required
                        value={billPf}
                        onChange={(e) => setBillPf(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="ebill-energy" className="block font-semibold text-slate-700 mb-1">
                        Energy Charges (₹)
                      </label>
                      <input
                        id="ebill-energy"
                        type="number"
                        step="0.01"
                        min="0"
                        value={billEnergyInr}
                        onChange={(e) => setBillEnergyInr(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="ebill-fixed" className="block font-semibold text-slate-700 mb-1">
                        Fixed / Demand (₹)
                      </label>
                      <input
                        id="ebill-fixed"
                        type="number"
                        step="0.01"
                        min="0"
                        value={billFixedInr}
                        onChange={(e) => setBillFixedInr(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="ebill-fuel" className="block font-semibold text-slate-700 mb-1">
                        Fuel / FPPPA (₹)
                      </label>
                      <input
                        id="ebill-fuel"
                        type="number"
                        step="0.01"
                        min="0"
                        value={billFuelInr}
                        onChange={(e) => setBillFuelInr(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="ebill-duty" className="block font-semibold text-slate-700 mb-1">
                        Electricity Duty (₹)
                      </label>
                      <input
                        id="ebill-duty"
                        type="number"
                        step="0.01"
                        min="0"
                        value={billDutyInr}
                        onChange={(e) => setBillDutyInr(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="ebill-pfadj" className="block font-semibold text-slate-700 mb-1">
                        PF Penalty(+) / Rebate(-)
                      </label>
                      <input
                        id="ebill-pfadj"
                        type="number"
                        step="0.01"
                        value={billPfAdjInr}
                        onChange={(e) => setBillPfAdjInr(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="ebill-total" className="font-semibold text-slate-700">
                          Total Bill (₹) *
                        </label>
                        <button
                          type="button"
                          onClick={handleAutoSumBillTotal}
                          className="text-[10px] font-semibold text-blue-600 hover:underline"
                        >
                          Auto-Sum
                        </button>
                      </div>
                      <input
                        id="ebill-total"
                        data-testid="ebill-total-input"
                        type="number"
                        step="0.01"
                        min="1"
                        required
                        value={billTotalInr}
                        onChange={(e) => setBillTotalInr(e.target.value)}
                        placeholder="e.g. 385000"
                        className="w-full px-2.5 py-1.5 border border-indigo-300 bg-indigo-50/30 rounded-lg font-mono font-bold"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="ebill-notes" className="block font-semibold text-slate-700 mb-1">
                      Audit Notes (Optional)
                    </label>
                    <input
                      id="ebill-notes"
                      type="text"
                      maxLength={240}
                      value={billNotes}
                      onChange={(e) => setBillNotes(e.target.value)}
                      placeholder="APFC panel status, holiday shutdown, night shift overtime..."
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                    />
                  </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeAddBillModal}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="submit-ebill-btn"
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800"
                >
                  Save &amp; Analyze Bill
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
