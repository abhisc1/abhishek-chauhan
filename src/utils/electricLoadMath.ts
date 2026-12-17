import type {
  ElectricLoadAppliance,
  ElectricLoadCategory,
  ElectricityBillRecord,
  PowerRatingUnit,
} from '../types/textile';

export const HP_TO_KW = 0.7457;
export const DEFAULT_INDUSTRIAL_TARIFF_INR = 8.5;

export interface ElectricLoadCategoryMeta {
  id: ElectricLoadCategory;
  labelEn: string;
  labelHi: string;
  defaultLoadFactorPct: number;
  badgeClass: string;
  chartColor: string;
}

export const ELECTRIC_LOAD_CATEGORY_CATALOG: Record<
  ElectricLoadCategory,
  ElectricLoadCategoryMeta
> = {
  machinery: {
    id: 'machinery',
    labelEn: 'Textile Machinery',
    labelHi: 'टेक्सटाइल मशीनरी',
    defaultLoadFactorPct: 82,
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    chartColor: '#2563EB',
  },
  hvac_humidification: {
    id: 'hvac_humidification',
    labelEn: 'Humidification & HVAC',
    labelHi: 'ह्यूमिडिफिकेशन व HVAC',
    defaultLoadFactorPct: 85,
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    chartColor: '#0891B2',
  },
  compressor_utility: {
    id: 'compressor_utility',
    labelEn: 'Compressor & Utility',
    labelHi: 'कंप्रेसर व यूटिलिटी',
    defaultLoadFactorPct: 75,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    chartColor: '#D97706',
  },
  lighting: {
    id: 'lighting',
    labelEn: 'Shop Floor Lighting',
    labelHi: 'शॉप फ्लोर लाइटिंग',
    defaultLoadFactorPct: 95,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    chartColor: '#059669',
  },
  office_aux: {
    id: 'office_aux',
    labelEn: 'Office & QC Aux',
    labelHi: 'ऑफिस व QC सहायक',
    defaultLoadFactorPct: 65,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    chartColor: '#64748B',
  },
};

export const ELECTRIC_LOAD_CATEGORY_ORDER: ElectricLoadCategory[] = [
  'machinery',
  'hvac_humidification',
  'compressor_utility',
  'lighting',
  'office_aux',
];

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function convertRatingToKw(value: number, unit: PowerRatingUnit): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (unit === 'hp') return round2(value * HP_TO_KW);
  if (unit === 'w') return round2(value / 1000);
  return round2(value);
}

export function convertKwToHp(kw: number): number {
  if (!Number.isFinite(kw) || kw <= 0) return 0;
  return round2(kw / HP_TO_KW);
}

export interface ElectricApplianceDraft {
  name: string;
  category: ElectricLoadCategory;
  powerRatingValue: number;
  powerRatingUnit: PowerRatingUnit;
  quantity: number;
  phase: '3-phase' | '1-phase';
  dailyRunHours: number;
  runningDaysPerMonth: number;
  loadFactorPct: number;
  status: 'active' | 'standby' | 'maintenance';
  notes?: string;
}

export function validateElectricApplianceDraft(
  draft: ElectricApplianceDraft
): { valid: true; connectedKw: number; normalizedName: string } | { valid: false; error: string } {
  const normalizedName = draft.name.replace(/\s+/g, ' ').trim();
  if (normalizedName.length < 2 || normalizedName.length > 120) {
    return { valid: false, error: 'Appliance / load name must be between 2 and 120 characters.' };
  }
  if (!Number.isFinite(draft.powerRatingValue) || draft.powerRatingValue <= 0 || draft.powerRatingValue > 500000) {
    return { valid: false, error: 'Power rating must be a positive number.' };
  }
  const qty = Math.round(draft.quantity);
  if (!Number.isFinite(qty) || qty < 1 || qty > 500) {
    return { valid: false, error: 'Quantity must be between 1 and 500.' };
  }
  if (!Number.isFinite(draft.dailyRunHours) || draft.dailyRunHours < 0 || draft.dailyRunHours > 24) {
    return { valid: false, error: 'Daily running hours must be between 0 and 24.' };
  }
  if (!Number.isFinite(draft.runningDaysPerMonth) || draft.runningDaysPerMonth < 1 || draft.runningDaysPerMonth > 31) {
    return { valid: false, error: 'Running days per month must be between 1 and 31.' };
  }
  if (!Number.isFinite(draft.loadFactorPct) || draft.loadFactorPct < 5 || draft.loadFactorPct > 100) {
    return { valid: false, error: 'Load factor must be between 5% and 100%.' };
  }
  const singleKw = convertRatingToKw(draft.powerRatingValue, draft.powerRatingUnit);
  const connectedKw = round2(singleKw * qty);
  if (connectedKw <= 0) {
    return { valid: false, error: 'Calculated connected kW must be greater than 0.' };
  }
  return { valid: true, connectedKw, normalizedName };
}

export interface ApplianceEnergyEstimate {
  singleUnitKw: number;
  totalConnectedKw: number;
  totalConnectedHp: number;
  effectiveRunningKw: number;
  estimatedDailyKwh: number;
  estimatedMonthlyKwh: number;
  estimatedMonthlyCostInr: number;
}

export function computeApplianceEnergy(
  appliance: ElectricLoadAppliance,
  tariffPerKwh: number = DEFAULT_INDUSTRIAL_TARIFF_INR
): ApplianceEnergyEstimate {
  const singleUnitKw = convertRatingToKw(appliance.powerRatingValue, appliance.powerRatingUnit);
  const totalConnectedKw = round2(
    appliance.connectedKw > 0 ? appliance.connectedKw : singleUnitKw * Math.max(1, appliance.quantity)
  );
  const totalConnectedHp = convertKwToHp(totalConnectedKw);
  const isRunning = appliance.status === 'active';
  const loadFactor = Math.min(100, Math.max(5, appliance.loadFactorPct || 80)) / 100;
  const effectiveRunningKw = isRunning ? round2(totalConnectedKw * loadFactor) : 0;
  const estimatedDailyKwh = isRunning
    ? round2(effectiveRunningKw * Math.max(0, Math.min(24, appliance.dailyRunHours)))
    : 0;
  const estimatedMonthlyKwh = round2(
    estimatedDailyKwh * Math.max(1, Math.min(31, appliance.runningDaysPerMonth))
  );
  const estimatedMonthlyCostInr = round2(
    estimatedMonthlyKwh * (tariffPerKwh > 0 ? tariffPerKwh : DEFAULT_INDUSTRIAL_TARIFF_INR)
  );

  return {
    singleUnitKw,
    totalConnectedKw,
    totalConnectedHp,
    effectiveRunningKw,
    estimatedDailyKwh,
    estimatedMonthlyKwh,
    estimatedMonthlyCostInr,
  };
}

export interface CategoryLoadSummary {
  category: ElectricLoadCategory;
  labelEn: string;
  labelHi: string;
  appliancesCount: number;
  connectedKw: number;
  estimatedMonthlyKwh: number;
  sharePct: number;
  chartColor: string;
}

export interface UnitElectricLoadSummary {
  totalAppliancesCount: number;
  activeAppliancesCount: number;
  standbyOrMaintCount: number;
  totalConnectedKw: number;
  totalConnectedHp: number;
  activeRunningKw: number;
  estimatedDailyKwh: number;
  estimatedMonthlyKwh: number;
  estimatedMonthlyCostInr: number;
  effectiveTariffInr: number;
  latestSanctionedLoadKw: number;
  sanctionedHeadroomKw: number;
  sanctionedUtilizationPct: number;
  categoryBreakdown: CategoryLoadSummary[];
}

export function summarizeUnitElectricLoad(
  appliances: ElectricLoadAppliance[],
  bills: ElectricityBillRecord[],
  defaultTariffInr: number = DEFAULT_INDUSTRIAL_TARIFF_INR
): UnitElectricLoadSummary {
  const sortedBills = [...bills].sort((a, b) => b.billingMonth.localeCompare(a.billingMonth));
  const latestBill = sortedBills[0];
  const effectiveTariffInr =
    latestBill && latestBill.unitsConsumedKwh > 0 && latestBill.totalBillAmountInr > 0
      ? round2(latestBill.totalBillAmountInr / latestBill.unitsConsumedKwh)
      : defaultTariffInr;

  let activeAppliancesCount = 0;
  let standbyOrMaintCount = 0;
  let totalConnectedKw = 0;
  let activeRunningKw = 0;
  let estimatedDailyKwh = 0;
  let estimatedMonthlyKwh = 0;

  const catTotals = new Map<
    ElectricLoadCategory,
    { count: number; connectedKw: number; monthlyKwh: number }
  >();
  for (const cat of ELECTRIC_LOAD_CATEGORY_ORDER) {
    catTotals.set(cat, { count: 0, connectedKw: 0, monthlyKwh: 0 });
  }

  for (const app of appliances) {
    const est = computeApplianceEnergy(app, effectiveTariffInr);
    totalConnectedKw += est.totalConnectedKw;
    activeRunningKw += est.effectiveRunningKw;
    estimatedDailyKwh += est.estimatedDailyKwh;
    estimatedMonthlyKwh += est.estimatedMonthlyKwh;
    if (app.status === 'active') activeAppliancesCount += 1;
    else standbyOrMaintCount += 1;

    const bucket = catTotals.get(app.category) ?? { count: 0, connectedKw: 0, monthlyKwh: 0 };
    bucket.count += 1;
    bucket.connectedKw += est.totalConnectedKw;
    bucket.monthlyKwh += est.estimatedMonthlyKwh;
    catTotals.set(app.category, bucket);
  }

  totalConnectedKw = round2(totalConnectedKw);
  activeRunningKw = round2(activeRunningKw);
  estimatedDailyKwh = round2(estimatedDailyKwh);
  estimatedMonthlyKwh = round2(estimatedMonthlyKwh);
  const estimatedMonthlyCostInr = round2(estimatedMonthlyKwh * effectiveTariffInr);
  const latestSanctionedLoadKw = latestBill?.sanctionedLoadKw ?? 0;
  const sanctionedHeadroomKw = round2(latestSanctionedLoadKw - totalConnectedKw);
  const sanctionedUtilizationPct =
    latestSanctionedLoadKw > 0 ? round2((totalConnectedKw / latestSanctionedLoadKw) * 100) : 0;

  const categoryBreakdown: CategoryLoadSummary[] = ELECTRIC_LOAD_CATEGORY_ORDER.map((cat) => {
    const meta = ELECTRIC_LOAD_CATEGORY_CATALOG[cat];
    const bucket = catTotals.get(cat) ?? { count: 0, connectedKw: 0, monthlyKwh: 0 };
    return {
      category: cat,
      labelEn: meta.labelEn,
      labelHi: meta.labelHi,
      appliancesCount: bucket.count,
      connectedKw: round2(bucket.connectedKw),
      estimatedMonthlyKwh: round2(bucket.monthlyKwh),
      sharePct:
        estimatedMonthlyKwh > 0 ? round2((bucket.monthlyKwh / estimatedMonthlyKwh) * 100) : 0,
      chartColor: meta.chartColor,
    };
  }).filter((item) => item.appliancesCount > 0 || item.connectedKw > 0);

  return {
    totalAppliancesCount: appliances.length,
    activeAppliancesCount,
    standbyOrMaintCount,
    totalConnectedKw,
    totalConnectedHp: convertKwToHp(totalConnectedKw),
    activeRunningKw,
    estimatedDailyKwh,
    estimatedMonthlyKwh,
    estimatedMonthlyCostInr,
    effectiveTariffInr,
    latestSanctionedLoadKw,
    sanctionedHeadroomKw,
    sanctionedUtilizationPct,
    categoryBreakdown,
  };
}

export interface BillAnalysisFinding {
  severity: 'critical' | 'warning' | 'good';
  title: string;
  detail: string;
}

export interface ElectricityBillAnalysis {
  bill: ElectricityBillRecord;
  effectiveRatePerKwh: number;
  loadFactorPct: number;
  demandRatioPct: number;
  demandStatus: 'over_limit' | 'near_limit' | 'safe';
  pfStatus: 'penalty_risk' | 'suboptimal' | 'optimal';
  estimatedMonthlyKwh: number;
  kwhVariance: number;
  kwhVariancePct: number;
  varianceStatus: 'high_spike' | 'under_utilized' | 'normal';
  momKwhChangePct: number | null;
  momCostChangePct: number | null;
  estimatedPfSavingsInr: number;
  chargeShares: {
    energyPct: number;
    fixedPct: number;
    fuelPct: number;
    dutyPct: number;
  };
  findings: BillAnalysisFinding[];
}

export function analyzeElectricityBill(
  bill: ElectricityBillRecord,
  unitLoadSummary: UnitElectricLoadSummary,
  previousBill?: ElectricityBillRecord
): ElectricityBillAnalysis {
  const effectiveRatePerKwh =
    bill.unitsConsumedKwh > 0 ? round2(bill.totalBillAmountInr / bill.unitsConsumedKwh) : 0;

  // Standard industrial monthly load factor = kWh / (Recorded Max Demand kW * 720 hrs)
  const demandBaseKw =
    bill.recordedMaxDemandKw > 0 ? bill.recordedMaxDemandKw : bill.sanctionedLoadKw;
  const loadFactorPct =
    demandBaseKw > 0 ? round2(Math.min(100, (bill.unitsConsumedKwh / (demandBaseKw * 720)) * 100)) : 0;

  const demandRatioPct =
    bill.sanctionedLoadKw > 0
      ? round2((bill.recordedMaxDemandKw / bill.sanctionedLoadKw) * 100)
      : 0;
  const demandStatus: ElectricityBillAnalysis['demandStatus'] =
    demandRatioPct > 100 ? 'over_limit' : demandRatioPct >= 90 ? 'near_limit' : 'safe';

  const pfStatus: ElectricityBillAnalysis['pfStatus'] =
    bill.powerFactor < 0.9 ? 'penalty_risk' : bill.powerFactor < 0.95 ? 'suboptimal' : 'optimal';

  const estimatedMonthlyKwh = unitLoadSummary.estimatedMonthlyKwh;
  const kwhVariance = round2(bill.unitsConsumedKwh - estimatedMonthlyKwh);
  const kwhVariancePct =
    estimatedMonthlyKwh > 0 ? round2((kwhVariance / estimatedMonthlyKwh) * 100) : 0;
  const varianceStatus: ElectricityBillAnalysis['varianceStatus'] =
    estimatedMonthlyKwh <= 0
      ? 'normal'
      : kwhVariancePct > 15
      ? 'high_spike'
      : kwhVariancePct < -25
      ? 'under_utilized'
      : 'normal';

  const momKwhChangePct =
    previousBill && previousBill.unitsConsumedKwh > 0
      ? round2(((bill.unitsConsumedKwh - previousBill.unitsConsumedKwh) / previousBill.unitsConsumedKwh) * 100)
      : null;
  const momCostChangePct =
    previousBill && previousBill.totalBillAmountInr > 0
      ? round2(((bill.totalBillAmountInr - previousBill.totalBillAmountInr) / previousBill.totalBillAmountInr) * 100)
      : null;

  // Estimate PF improvement opportunity (eliminating PF penalty + typical 2-3% rebate / kVA reduction)
  const estimatedPfSavingsInr =
    bill.powerFactor < 0.95
      ? round2(
          Math.max(0, bill.pfPenaltyOrRebateInr) +
            bill.energyChargesInr * Math.min(0.05, (0.97 - bill.powerFactor) * 0.45)
        )
      : 0;

  const denom = bill.totalBillAmountInr > 0 ? bill.totalBillAmountInr : 1;
  const chargeShares = {
    energyPct: round2((Math.max(0, bill.energyChargesInr) / denom) * 100),
    fixedPct: round2((Math.max(0, bill.fixedDemandChargesInr) / denom) * 100),
    fuelPct: round2((Math.max(0, bill.fuelSurchargeInr) / denom) * 100),
    dutyPct: round2((Math.max(0, bill.electricityDutyInr) / denom) * 100),
  };

  const findings: BillAnalysisFinding[] = [];

  if (demandStatus === 'over_limit') {
    findings.push({
      severity: 'critical',
      title: `Contract Demand Exceeded (${bill.recordedMaxDemandKw} kW vs ${bill.sanctionedLoadKw} kW)`,
      detail: `Peak demand hit ${demandRatioPct}% of sanctioned load. Stagger TFO/Combinator motor starts or apply for sanctioned load enhancement to avoid excess demand penalty.`,
    });
  } else if (demandStatus === 'near_limit') {
    findings.push({
      severity: 'warning',
      title: `Peak Demand Near Sanctioned Limit (${demandRatioPct}%)`,
      detail: `Only ${round2(bill.sanctionedLoadKw - bill.recordedMaxDemandKw)} kW headroom remains before excess demand surcharge triggers.`,
    });
  } else if (bill.sanctionedLoadKw > 0) {
    findings.push({
      severity: 'good',
      title: `Peak Demand Within Sanctioned Load (${demandRatioPct}%)`,
      detail: `Recorded MD (${bill.recordedMaxDemandKw} kW) stays safely below sanctioned ${bill.sanctionedLoadKw} kW.`,
    });
  }

  if (pfStatus === 'penalty_risk') {
    findings.push({
      severity: 'critical',
      title: `Low Power Factor (${bill.powerFactor.toFixed(2)}) — Penalty Zone`,
      detail: `Power factor below 0.90 causes utility penalty and higher kVA billing. Servicing the APFC capacitor bank to reach 0.97 PF can save ~₹${Math.round(estimatedPfSavingsInr).toLocaleString('en-IN')}/month.`,
    });
  } else if (pfStatus === 'suboptimal') {
    findings.push({
      severity: 'warning',
      title: `Power Factor Can Be Optimized (${bill.powerFactor.toFixed(2)})`,
      detail: `Raising PF from ${bill.powerFactor.toFixed(2)} to ≥0.97 via APFC tuning unlocks maximum PF rebate (~₹${Math.round(estimatedPfSavingsInr).toLocaleString('en-IN')}/month).`,
    });
  } else {
    findings.push({
      severity: 'good',
      title: `Healthy Power Factor (${bill.powerFactor.toFixed(2)})`,
      detail: `Optimal PF ≥ 0.95 keeps reactive losses low and qualifies for utility PF rebate.`,
    });
  }

  if (varianceStatus === 'high_spike') {
    findings.push({
      severity: 'critical',
      title: `Billed Units +${kwhVariancePct}% Above Unit Appliance Estimate`,
      detail: `Billed ${bill.unitsConsumedKwh.toLocaleString('en-IN')} kWh vs estimated ${Math.round(estimatedMonthlyKwh).toLocaleString('en-IN')} kWh from registered appliances. Inspect for unlogged motors, air compressor leaks, or overtime shifts.`,
    });
  } else if (varianceStatus === 'under_utilized') {
    findings.push({
      severity: 'warning',
      title: `Actual Consumption ${Math.abs(kwhVariancePct)}% Below Connected Estimate`,
      detail: `Machines likely ran fewer hours or lower load factor than configured. Review fixed demand charges (${chargeShares.fixedPct}% of bill).`,
    });
  } else if (estimatedMonthlyKwh > 0) {
    findings.push({
      severity: 'good',
      title: `Consumption Matches Registered Unit Load (${kwhVariancePct >= 0 ? '+' : ''}${kwhVariancePct}%)`,
      detail: `Billed units closely align with the unit's registered electric appliance schedule.`,
    });
  }

  if (momKwhChangePct !== null && momKwhChangePct >= 12) {
    findings.push({
      severity: 'warning',
      title: `Month-over-Month Energy Jump (+${momKwhChangePct}%)`,
      detail: `Consumption increased from ${previousBill!.unitsConsumedKwh.toLocaleString('en-IN')} kWh (${previousBill!.billingMonth}) to ${bill.unitsConsumedKwh.toLocaleString('en-IN')} kWh.`,
    });
  }

  return {
    bill,
    effectiveRatePerKwh,
    loadFactorPct,
    demandRatioPct,
    demandStatus,
    pfStatus,
    estimatedMonthlyKwh,
    kwhVariance,
    kwhVariancePct,
    varianceStatus,
    momKwhChangePct,
    momCostChangePct,
    estimatedPfSavingsInr,
    chargeShares,
    findings,
  };
}

export interface ElectricityBillDraft {
  billingMonth: string;
  providerName: string;
  consumerNo: string;
  billNo: string;
  billDate: string;
  dueDate: string;
  unitsConsumedKwh: number;
  sanctionedLoadKw: number;
  recordedMaxDemandKw: number;
  powerFactor: number;
  energyChargesInr: number;
  fixedDemandChargesInr: number;
  fuelSurchargeInr: number;
  electricityDutyInr: number;
  pfPenaltyOrRebateInr: number;
  totalBillAmountInr: number;
  billFileName?: string;
  billFileType?: string;
  billFileSizeKb?: number;
  notes?: string;
}

export function validateElectricityBillDraft(
  draft: ElectricityBillDraft
): { valid: true } | { valid: false; error: string } {
  if (!/^\d{4}-\d{2}$/.test(draft.billingMonth)) {
    return { valid: false, error: 'Please select a valid billing month (YYYY-MM).' };
  }
  if (draft.providerName.trim().length < 2) {
    return { valid: false, error: 'Utility provider name must be at least 2 characters.' };
  }
  if (draft.consumerNo.trim().length < 3) {
    return { valid: false, error: 'Consumer / Service number must be at least 3 characters.' };
  }
  if (!Number.isFinite(draft.unitsConsumedKwh) || draft.unitsConsumedKwh <= 0) {
    return { valid: false, error: 'Units consumed (kWh) must be greater than 0.' };
  }
  if (!Number.isFinite(draft.totalBillAmountInr) || draft.totalBillAmountInr <= 0) {
    return { valid: false, error: 'Total bill amount (₹) must be greater than 0.' };
  }
  if (!Number.isFinite(draft.sanctionedLoadKw) || draft.sanctionedLoadKw <= 0) {
    return { valid: false, error: 'Sanctioned load (kW) must be greater than 0.' };
  }
  if (!Number.isFinite(draft.recordedMaxDemandKw) || draft.recordedMaxDemandKw < 0) {
    return { valid: false, error: 'Recorded maximum demand (kW) cannot be negative.' };
  }
  if (!Number.isFinite(draft.powerFactor) || draft.powerFactor < 0.3 || draft.powerFactor > 1) {
    return { valid: false, error: 'Power factor must be between 0.30 and 1.00.' };
  }
  return { valid: true };
}

const MONTH_NAME_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

export function normalizeBillDateIso(raw?: string, fallbackIso = '2026-12-08'): string {
  const s = (raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3];
    if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }

  // DD-MMM-YYYY or DD MMM YYYY (e.g. 04-Dec-2026)
  const dMonY = s.match(/^(\d{1,2})[\s/-]([a-zA-Z]{3,9})[\s,/-]+(20\d{2})$/);
  if (dMonY) {
    const mm = MONTH_NAME_MAP[dMonY[2].toLowerCase()];
    const dd = dMonY[1].padStart(2, '0');
    if (mm && Number(dd) >= 1 && Number(dd) <= 31) {
      return `${dMonY[3]}-${mm}-${dd}`;
    }
  }

  return /^\d{4}-\d{2}-\d{2}$/.test(fallbackIso) ? fallbackIso : '2026-12-08';
}

export function normalizeBillingMonth(raw?: string): string | undefined {
  const s = (raw ?? '').replace(/_/g, ' ').trim();
  if (!s) return undefined;

  const iso = s.match(/(20\d{2})[-_/](0[1-9]|1[0-2])\b/);
  if (iso) return `${iso[1]}-${iso[2]}`;

  const mmyyyy = s.match(/\b(0[1-9]|1[0-2])[-_/](20\d{2})\b/);
  if (mmyyyy) return `${mmyyyy[2]}-${mmyyyy[1]}`;

  const monYear = s.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*[-_/,.]?\s*(20\d{2})\b/i
  );
  if (monYear) {
    const mm = MONTH_NAME_MAP[monYear[1].toLowerCase()];
    if (mm) return `${monYear[2]}-${mm}`;
  }

  return undefined;
}

/**
 * Sanitizes an ElectricityBillDraft so every field conforms strictly to Firestore rules & UI bounds.
 */
export function sanitizeElectricityBillDraft(
  draft: ElectricityBillDraft,
  fallbackDateIso: string
): ElectricityBillDraft {
  const billingMonth = normalizeBillingMonth(draft.billingMonth) ?? fallbackDateIso.slice(0, 7);
  const billDate = normalizeBillDateIso(draft.billDate, fallbackDateIso);
  const dueDate = normalizeBillDateIso(draft.dueDate, billDate);
  const providerName = draft.providerName.replace(/\s+/g, ' ').trim().slice(0, 80);
  const consumerNo = draft.consumerNo.replace(/\s+/g, ' ').trim().slice(0, 40);
  const billNo = (draft.billNo.replace(/\s+/g, ' ').trim() || `EB-${billingMonth.replace('-', '')}`).slice(0, 40);
  const energy = Math.max(0, round2(Number(draft.energyChargesInr) || 0));
  const fixed = Math.max(0, round2(Number(draft.fixedDemandChargesInr) || 0));
  const fuel = Math.max(0, round2(Number(draft.fuelSurchargeInr) || 0));
  const duty = Math.max(0, round2(Number(draft.electricityDutyInr) || 0));
  const pfAdj = round2(Number(draft.pfPenaltyOrRebateInr) || 0);
  const sumParts = round2(energy + fixed + fuel + duty + pfAdj);
  const rawTotal = round2(Number(draft.totalBillAmountInr) || 0);
  const totalBillAmountInr = rawTotal > 0 ? rawTotal : Math.max(0, sumParts);

  return {
    billingMonth,
    providerName,
    consumerNo,
    billNo,
    billDate,
    dueDate,
    unitsConsumedKwh: Math.max(0, round2(Number(draft.unitsConsumedKwh) || 0)),
    sanctionedLoadKw: Math.max(0, round2(Number(draft.sanctionedLoadKw) || 0)),
    recordedMaxDemandKw: Math.max(0, round2(Number(draft.recordedMaxDemandKw) || 0)),
    powerFactor: round2(Number(draft.powerFactor) || 0),
    energyChargesInr: energy,
    fixedDemandChargesInr: fixed,
    fuelSurchargeInr: fuel,
    electricityDutyInr: duty,
    pfPenaltyOrRebateInr: pfAdj,
    totalBillAmountInr,
    ...(draft.billFileName ? { billFileName: draft.billFileName.trim().slice(0, 155) } : {}),
    ...(draft.billFileType ? { billFileType: draft.billFileType.trim().slice(0, 75) } : {}),
    ...(draft.billFileSizeKb !== undefined
      ? { billFileSizeKb: Math.min(50000, Math.max(0, Math.round(draft.billFileSizeKb))) }
      : {}),
    ...(draft.notes?.trim() ? { notes: draft.notes.trim().slice(0, 235) } : {}),
  };
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

/**
 * If a CSV/Excel export is tabular (Row 1 = headers, Row 2 = values), convert it into
 * `Header: Value` lines so the key-value extractor parses it seamlessly.
 */
function expandTabularCsvToKeyValue(rawText: string): string {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return rawText;

  const headerCells = splitCsvLine(lines[0]);
  if (headerCells.length < 3) return rawText;

  const headerJoined = headerCells.join(' ').toLowerCase();
  const looksLikeBillHeader =
    /(unit|kwh|bill|consumer|provider|discom|month|demand|power\s*factor|pf|total|energy)/i.test(
      headerJoined
    );
  if (!looksLikeBillHeader) return rawText;

  // Use the last non-empty data row (or row 2) with values matching header count
  const dataCells = splitCsvLine(lines[1]);
  const kvLines: string[] = [];
  for (let i = 0; i < headerCells.length; i++) {
    const h = headerCells[i];
    const v = dataCells[i] ?? '';
    if (h && v) kvLines.push(`${h}: ${v}`);
  }
  return kvLines.length > 0 ? kvLines.join('\n') : rawText;
}

/**
 * Parses key-value, tabular CSV/Excel, or extracted PDF text from an uploaded electricity bill file
 * to pre-fill structured bill fields automatically. Also extracts DISCOM/month hints from fileName
 * even for scanned PDFs or bill photos with no embedded text.
 */
export function parseUploadedBillText(
  rawText: string,
  fileName = ''
): Partial<ElectricityBillDraft> {
  const result: Partial<ElectricityBillDraft> = {};
  const normalizedInput = expandTabularCsvToKeyValue(rawText.replace(/\r\n/g, '\n').trim());
  const text = normalizedInput.trim();

  if (text) {
    const extractNum = (patterns: RegExp[]): number | undefined => {
      for (const re of patterns) {
        const m = text.match(re);
        if (m && m[1]) {
          const cleaned = m[1].replace(/,/g, '').trim();
          const num = Number(cleaned);
          if (Number.isFinite(num)) return num;
        }
      }
      return undefined;
    };

    const extractStr = (patterns: RegExp[]): string | undefined => {
      for (const re of patterns) {
        const m = text.match(re);
        if (m && m[1] && m[1].trim()) return m[1].replace(/^["']|["']$/g, '').trim();
      }
      return undefined;
    };

    const provider = extractStr([
      /\b(?:provider(?:\s*name)?|utility(?:\s*name)?|discom|electricity\s*board|company)\s*[:,\t-]\s*([^\n,]+)/i,
      /\b(DGVCL|UGVCL|MGVCL|PGVCL|Torrent\s*Power|Torrent|MSEDCL|BEST|TATA\s*Power|Adani\s*Electricity|GESCOM|BESCOM|PSEB|PSPCL|UPPCL)\b/i,
    ]);
    if (provider) result.providerName = provider.slice(0, 80);

    const consumerNo = extractStr([
      /\b(?:consumer\s*(?:no\.?|number|id)|service\s*(?:no\.?|number)|ca\s*no\.?|k\s*no\.?)\s*[:,\t#-]\s*([A-Z0-9\-/]{3,40})/i,
    ]);
    if (consumerNo) result.consumerNo = consumerNo.slice(0, 40);

    const billNo = extractStr([
      /\b(?:bill\s*(?:no\.?|number)|invoice\s*(?:no\.?|number))\s*[:,\t#-]\s*([A-Z0-9\-/]{2,40})/i,
    ]);
    if (billNo) result.billNo = billNo.slice(0, 40);

    const billingMonthRaw = extractStr([
      /\b(?:billing\s*month|bill\s*month|month)\s*[:,\t-]\s*([^\n,]+)/i,
    ]);
    const parsedMonth = normalizeBillingMonth(billingMonthRaw);
    if (parsedMonth) result.billingMonth = parsedMonth;

    const billDateRaw = extractStr([
      /\b(?:bill\s*date|issue\s*date|date\s*of\s*bill)\s*[:,\t-]\s*([0-9]{1,4}[/.-][0-9a-zA-Z]{1,9}[/.-][0-9]{2,4})/i,
    ]);
    if (billDateRaw) {
      const iso = normalizeBillDateIso(billDateRaw, '');
      if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) result.billDate = iso;
    }

    const dueDateRaw = extractStr([
      /\b(?:due\s*date|last\s*date(?:\s*for\s*payment)?|pay\s*by\s*date)\s*[:,\t-]\s*([0-9]{1,4}[/.-][0-9a-zA-Z]{1,9}[/.-][0-9]{2,4})/i,
    ]);
    if (dueDateRaw) {
      const iso = normalizeBillDateIso(dueDateRaw, '');
      if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) result.dueDate = iso;
    }

    const units = extractNum([
      /\b(?:units?\s*consumed|total\s*(?:units?|consumption|kwh)|kwh\s*consumed|billed\s*units?|net\s*units?|active\s*energy|units?\s*\(kwh\))\s*(?:\(kwh\))?\s*[:,\t-]\s*([0-9,]+(?:\.\d+)?)/i,
      /\b([0-9,]{2,}(?:\.\d+)?)\s*kwh\b/i,
    ]);
    if (units !== undefined && units > 0) result.unitsConsumedKwh = round2(units);

    const sanctioned = extractNum([
      /\b(?:sanctioned\s*load|contract\s*demand|connected\s*load|sanctioned)\s*(?:\(kw\)|\(kva\)|\(hp\))?\s*[:,\t-]\s*([0-9,]+(?:\.\d+)?)/i,
    ]);
    if (sanctioned !== undefined && sanctioned > 0) result.sanctionedLoadKw = round2(sanctioned);

    const maxDemand = extractNum([
      /\b(?:max(?:imum)?\s*demand|recorded\s*(?:md|max(?:imum)?\s*demand)|billed\s*demand|md\s*kw|peak\s*md)\s*(?:\(kw\)|\(kva\))?\s*[:,\t-]\s*([0-9,]+(?:\.\d+)?)/i,
    ]);
    if (maxDemand !== undefined && maxDemand >= 0) result.recordedMaxDemandKw = round2(maxDemand);

    const pfPct = extractNum([
      /\b(?:power\s*factor|avg\.?\s*pf|pf)\s*(?:\(%\))?\s*[:,\t-]\s*([3-9]\d(?:\.\d+)?|100(?:\.0+)?)\s*%/i,
    ]);
    const pfRaw = extractNum([
      /\b(?:power\s*factor|avg\.?\s*pf|pf)\s*[:,\t-]\s*(0?\.\d+|1(?:\.0+)?)/i,
    ]);
    const pf = pfRaw !== undefined ? pfRaw : pfPct !== undefined ? pfPct / 100 : undefined;
    if (pf !== undefined && pf >= 0.3 && pf <= 1) result.powerFactor = round2(pf);

    const energyCharges = extractNum([
      /\b(?:energy\s*charges?)\s*(?:\(inr\)|\(₹\))?\s*[:,\t-]\s*(?:₹|rs\.?|inr)?\s*([0-9,]+(?:\.\d+)?)/i,
    ]);
    if (energyCharges !== undefined) result.energyChargesInr = round2(energyCharges);

    const fixedCharges = extractNum([
      /\b(?:fixed\s*(?:\/|&)?\s*demand\s*charges?|demand\s*charges?|fixed\s*charges?)\s*(?:\(inr\)|\(₹\))?\s*[:,\t-]\s*(?:₹|rs\.?|inr)?\s*([0-9,]+(?:\.\d+)?)/i,
    ]);
    if (fixedCharges !== undefined) result.fixedDemandChargesInr = round2(fixedCharges);

    const fuelCharges = extractNum([
      /\b(?:fuel\s*(?:surcharge|adjustment|charges?)|fpppa(?:\s*charges?)?|fac\s*charges?|fac)\s*(?:\(inr\)|\(₹\))?\s*[:,\t-]\s*(?:₹|rs\.?|inr)?\s*([0-9,]+(?:\.\d+)?)/i,
    ]);
    if (fuelCharges !== undefined) result.fuelSurchargeInr = round2(fuelCharges);

    const duty = extractNum([
      /\b(?:electricity\s*duty|govt\.?\s*duty|ed\s*charges?)\s*(?:\(inr\)|\(₹\))?\s*[:,\t-]\s*(?:₹|rs\.?|inr)?\s*([0-9,]+(?:\.\d+)?)/i,
    ]);
    if (duty !== undefined) result.electricityDutyInr = round2(duty);

    const pfRebate = extractNum([
      /\b(?:pf\s*rebate|power\s*factor\s*rebate)\s*(?:\(inr\)|\(₹\))?\s*[:,\t-]\s*(?:₹|rs\.?|inr)?\s*(-?[0-9,]+(?:\.\d+)?)/i,
    ]);
    const pfPenalty = extractNum([
      /\b(?:pf\s*(?:penalty|surcharge|adjustment)[^\n:,\t-]*)\s*(?:\(inr\)|\(₹\))?\s*[:,\t-]\s*(?:₹|rs\.?|inr)?\s*(-?[0-9,]+(?:\.\d+)?)/i,
    ]);
    if (pfRebate !== undefined) {
      result.pfPenaltyOrRebateInr = round2(pfRebate > 0 ? -pfRebate : pfRebate);
    } else if (pfPenalty !== undefined) {
      result.pfPenaltyOrRebateInr = round2(pfPenalty);
    }

    const total = extractNum([
      /\b(?:total\s*bill(?:\s*amount|\s*payable)?|total\s*(?:payable|amount|current\s*bill)|net\s*(?:bill\s*)?payable(?:\s*amount)?|amount\s*payable|grand\s*total)\s*(?:\(inr\)|\(₹\))?\s*[:,\t-]\s*(?:₹|rs\.?|inr)?\s*([0-9,]+(?:\.\d+)?)/i,
    ]);
    if (total !== undefined && total > 0) {
      result.totalBillAmountInr = round2(total);
    } else {
      const componentSum =
        (result.energyChargesInr ?? 0) +
        (result.fixedDemandChargesInr ?? 0) +
        (result.fuelSurchargeInr ?? 0) +
        (result.electricityDutyInr ?? 0) +
        (result.pfPenaltyOrRebateInr ?? 0);
      if (componentSum > 0) {
        result.totalBillAmountInr = round2(componentSum);
      }
    }

    if (!result.billingMonth && result.billDate) {
      result.billingMonth = result.billDate.slice(0, 7);
    }
  }

  // Always inspect filename for billing month and provider hints (works for PDFs & bill photos too)
  if (fileName) {
    const cleanFileName = fileName.replace(/_/g, ' ');
    if (!result.billingMonth) {
      const fnMonth = normalizeBillingMonth(cleanFileName);
      if (fnMonth) result.billingMonth = fnMonth;
    }
    if (!result.providerName) {
      const fnProv = cleanFileName.match(
        /\b(DGVCL|UGVCL|MGVCL|PGVCL|Torrent|MSEDCL|BEST|Adani|TATA)\b/i
      );
      if (fnProv) {
        const rawP = fnProv[1].toUpperCase();
        result.providerName = rawP === 'TORRENT' ? 'Torrent Power' : rawP;
      }
    }
  }

  return result;
}

export const SEED_ELECTRIC_APPLIANCES: ElectricLoadAppliance[] = [
  {
    id: 'eload-u1-1',
    unitId: 'unit-1',
    name: 'TFO Twisting Machines (TFO-01 to TFO-06)',
    category: 'machinery',
    powerRatingValue: 10,
    powerRatingUnit: 'hp',
    connectedKw: 44.74,
    quantity: 6,
    phase: '3-phase',
    dailyRunHours: 22,
    runningDaysPerMonth: 26,
    loadFactorPct: 82,
    status: 'active',
    notes: '6 primary TFO frames @ 10 HP each (JC & PR Tex)',
    createdBy: 'seed',
    createdAtMs: 1733000001000,
    updatedAtMs: 1733000001000,
    syncState: 'synced',
  },
  {
    id: 'eload-u1-2',
    unitId: 'unit-1',
    name: 'Combinator & S&Z Twisting Line',
    category: 'machinery',
    powerRatingValue: 7.5,
    powerRatingUnit: 'hp',
    connectedKw: 22.37,
    quantity: 4,
    phase: '3-phase',
    dailyRunHours: 20,
    runningDaysPerMonth: 26,
    loadFactorPct: 78,
    status: 'active',
    notes: 'Preparatory combinator + S&Z twisting frames',
    createdBy: 'seed',
    createdAtMs: 1733000002000,
    updatedAtMs: 1733000002000,
    syncState: 'synced',
  },
  {
    id: 'eload-u1-3',
    unitId: 'unit-1',
    name: 'Screw Air Compressor (20 HP)',
    category: 'compressor_utility',
    powerRatingValue: 20,
    powerRatingUnit: 'hp',
    connectedKw: 14.91,
    quantity: 1,
    phase: '3-phase',
    dailyRunHours: 18,
    runningDaysPerMonth: 26,
    loadFactorPct: 72,
    status: 'active',
    notes: 'Pneumatic air supply for Intermingle & cleaning',
    createdBy: 'seed',
    createdAtMs: 1733000003000,
    updatedAtMs: 1733000003000,
    syncState: 'synced',
  },
  {
    id: 'eload-u1-4',
    unitId: 'unit-1',
    name: 'Humidification Air Washer Plant',
    category: 'hvac_humidification',
    powerRatingValue: 11,
    powerRatingUnit: 'kw',
    connectedKw: 11,
    quantity: 1,
    phase: '3-phase',
    dailyRunHours: 20,
    runningDaysPerMonth: 26,
    loadFactorPct: 85,
    status: 'active',
    notes: 'Maintains 62% RH across twisting hall',
    createdBy: 'seed',
    createdAtMs: 1733000004000,
    updatedAtMs: 1733000004000,
    syncState: 'synced',
  },
  {
    id: 'eload-u1-5',
    unitId: 'unit-1',
    name: 'Shop Floor High-Bay LED Lights (150W)',
    category: 'lighting',
    powerRatingValue: 150,
    powerRatingUnit: 'w',
    connectedKw: 3.6,
    quantity: 24,
    phase: '1-phase',
    dailyRunHours: 18,
    runningDaysPerMonth: 26,
    loadFactorPct: 95,
    status: 'active',
    notes: '24 LED fixtures across main shed & godown',
    createdBy: 'seed',
    createdAtMs: 1733000005000,
    updatedAtMs: 1733000005000,
    syncState: 'synced',
  },
  {
    id: 'eload-u1-6',
    unitId: 'unit-1',
    name: 'Office, QC Lab AC & Auxillary Load',
    category: 'office_aux',
    powerRatingValue: 2.2,
    powerRatingUnit: 'kw',
    connectedKw: 4.4,
    quantity: 2,
    phase: '1-phase',
    dailyRunHours: 10,
    runningDaysPerMonth: 26,
    loadFactorPct: 65,
    status: 'active',
    notes: '2 split ACs + QC scale + computers',
    createdBy: 'seed',
    createdAtMs: 1733000006000,
    updatedAtMs: 1733000006000,
    syncState: 'synced',
  },
  {
    id: 'eload-u2-1',
    unitId: 'unit-2',
    name: 'Unit 2 TFO Twisting Frames (TFO-07 to TFO-08)',
    category: 'machinery',
    powerRatingValue: 10,
    powerRatingUnit: 'hp',
    connectedKw: 14.91,
    quantity: 2,
    phase: '3-phase',
    dailyRunHours: 22,
    runningDaysPerMonth: 26,
    loadFactorPct: 82,
    status: 'active',
    notes: 'Expansion shed TFO frames',
    createdBy: 'seed',
    createdAtMs: 1733000007000,
    updatedAtMs: 1733000007000,
    syncState: 'synced',
  },
  {
    id: 'eload-u2-2',
    unitId: 'unit-2',
    name: 'Unit 2 Rewinder & S&Z Frames',
    category: 'machinery',
    powerRatingValue: 5,
    powerRatingUnit: 'hp',
    connectedKw: 11.19,
    quantity: 3,
    phase: '3-phase',
    dailyRunHours: 18,
    runningDaysPerMonth: 26,
    loadFactorPct: 75,
    status: 'active',
    createdBy: 'seed',
    createdAtMs: 1733000008000,
    updatedAtMs: 1733000008000,
    syncState: 'synced',
  },
  {
    id: 'eload-u2-3',
    unitId: 'unit-2',
    name: 'Unit 2 Shed LED Lighting & Exhaust',
    category: 'lighting',
    powerRatingValue: 120,
    powerRatingUnit: 'w',
    connectedKw: 1.92,
    quantity: 16,
    phase: '1-phase',
    dailyRunHours: 16,
    runningDaysPerMonth: 26,
    loadFactorPct: 90,
    status: 'active',
    createdBy: 'seed',
    createdAtMs: 1733000009000,
    updatedAtMs: 1733000009000,
    syncState: 'synced',
  },
];

export const SEED_ELECTRICITY_BILLS: ElectricityBillRecord[] = [
  {
    id: 'ebill-u1-2026-09',
    unitId: 'unit-1',
    billingMonth: '2026-09',
    providerName: 'DGVCL',
    consumerNo: '14802004519',
    billNo: 'DGV-202609-4519',
    billDate: '2026-10-03',
    dueDate: '2026-10-18',
    unitsConsumedKwh: 38900,
    sanctionedLoadKw: 115,
    recordedMaxDemandKw: 98.4,
    powerFactor: 0.96,
    energyChargesInr: 233400,
    fixedDemandChargesInr: 36800,
    fuelSurchargeInr: 42790,
    electricityDutyInr: 23100,
    pfPenaltyOrRebateInr: -4200,
    totalBillAmountInr: 331890,
    billFileName: 'DGVCL_Unit1_Sep2026.pdf',
    billFileType: 'application/pdf',
    billFileSizeKb: 248,
    notes: 'Healthy PF rebate earned via APFC panel',
    uploadedBy: 'seed',
    createdAtMs: 1733000010000,
    updatedAtMs: 1733000010000,
    syncState: 'synced',
  },
  {
    id: 'ebill-u1-2026-10',
    unitId: 'unit-1',
    billingMonth: '2026-10',
    providerName: 'DGVCL',
    consumerNo: '14802004519',
    billNo: 'DGV-202610-4519',
    billDate: '2026-11-04',
    dueDate: '2026-11-19',
    unitsConsumedKwh: 41650,
    sanctionedLoadKw: 115,
    recordedMaxDemandKw: 106.8,
    powerFactor: 0.93,
    energyChargesInr: 249900,
    fixedDemandChargesInr: 39200,
    fuelSurchargeInr: 47898,
    electricityDutyInr: 24980,
    pfPenaltyOrRebateInr: 0,
    totalBillAmountInr: 361978,
    billFileName: 'DGVCL_Unit1_Oct2026.pdf',
    billFileType: 'application/pdf',
    billFileSizeKb: 262,
    notes: 'Festival overtime run; PF dropped slightly to 0.93',
    uploadedBy: 'seed',
    createdAtMs: 1733000011000,
    updatedAtMs: 1733000011000,
    syncState: 'synced',
  },
  {
    id: 'ebill-u1-2026-11',
    unitId: 'unit-1',
    billingMonth: '2026-11',
    providerName: 'DGVCL',
    consumerNo: '14802004519',
    billNo: 'DGV-202611-4519',
    billDate: '2026-12-03',
    dueDate: '2026-12-18',
    unitsConsumedKwh: 43800,
    sanctionedLoadKw: 115,
    recordedMaxDemandKw: 112.5,
    powerFactor: 0.89,
    energyChargesInr: 262800,
    fixedDemandChargesInr: 41400,
    fuelSurchargeInr: 50370,
    electricityDutyInr: 26100,
    pfPenaltyOrRebateInr: 6850,
    totalBillAmountInr: 387520,
    billFileName: 'DGVCL_Unit1_Nov2026.pdf',
    billFileType: 'application/pdf',
    billFileSizeKb: 274,
    notes: 'APFC capacitor stage 3 trip caused PF penalty',
    uploadedBy: 'seed',
    createdAtMs: 1733000012000,
    updatedAtMs: 1733000012000,
    syncState: 'synced',
  },
  {
    id: 'ebill-u2-2026-11',
    unitId: 'unit-2',
    billingMonth: '2026-11',
    providerName: 'DGVCL',
    consumerNo: '14802007892',
    billNo: 'DGV-202611-7892',
    billDate: '2026-12-04',
    dueDate: '2026-12-19',
    unitsConsumedKwh: 12150,
    sanctionedLoadKw: 40,
    recordedMaxDemandKw: 31.2,
    powerFactor: 0.96,
    energyChargesInr: 72900,
    fixedDemandChargesInr: 12800,
    fuelSurchargeInr: 13972,
    electricityDutyInr: 7410,
    pfPenaltyOrRebateInr: -1250,
    totalBillAmountInr: 105832,
    billFileName: 'DGVCL_Unit2_Nov2026.pdf',
    billFileType: 'application/pdf',
    billFileSizeKb: 215,
    notes: 'Unit 2 expansion shed regular billing',
    uploadedBy: 'seed',
    createdAtMs: 1733000013000,
    updatedAtMs: 1733000013000,
    syncState: 'synced',
  },
];
