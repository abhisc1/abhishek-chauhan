import type {
  Expenditure,
  Machine,
  MillUnit,
  MonthlyBill,
  QualityCheck,
  StaffMember,
  UnitSummaryRow,
  YarnEntry,
} from '../types/textile';
import { calculateMachineDailyOutputKg, countPendingApprovals, round2 } from './yarnMath';

export const DEFAULT_UNIT_ID = 'unit-1';
export const ALL_UNITS_ID = 'all';

const PRIMARY_MACHINE_TYPES = new Set(['tfo', 'sz', 'intermingle']);

export interface MillUnitDraft {
  code: string;
  name: string;
  location?: string;
  gstin?: string;
  managerName?: string;
  phone?: string;
  active?: boolean;
}

export function resolveRecordUnitId(
  unitId: string | undefined | null,
  fallbackUnitId: string = DEFAULT_UNIT_ID
): string {
  const trimmed = typeof unitId === 'string' ? unitId.trim() : '';
  return trimmed || fallbackUnitId;
}

export function filterByUnit<T extends { unitId?: string }>(
  items: T[],
  selectedUnitId: string,
  fallbackUnitId: string = DEFAULT_UNIT_ID
): T[] {
  if (!selectedUnitId || selectedUnitId === ALL_UNITS_ID) {
    return items;
  }
  return items.filter(
    (item) => resolveRecordUnitId(item.unitId, fallbackUnitId) === selectedUnitId
  );
}

export function resolveEffectiveWriteUnitId(
  selectedUnitId: string,
  units: MillUnit[]
): string {
  if (selectedUnitId && selectedUnitId !== ALL_UNITS_ID) {
    const match = units.find((u) => u.id === selectedUnitId);
    if (match) return match.id;
  }
  const firstActive = units.find((u) => u.active);
  return firstActive?.id ?? units[0]?.id ?? DEFAULT_UNIT_ID;
}

export function formatUnitCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20);
}

export function generateNextUnitCode(existingUnits: MillUnit[]): string {
  let maxNum = 0;
  for (const unit of existingUnits) {
    const m = unit.code.match(/(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  const next = Math.max(existingUnits.length + 1, maxNum + 1);
  return `UNIT-${next}`;
}

export function validateUnitDraft(
  draft: MillUnitDraft,
  existingUnits: MillUnit[],
  editingUnitId?: string
): {
  valid: boolean;
  normalizedCode: string;
  errorEn?: string;
  errorHi?: string;
} {
  const name = draft.name.trim();
  const normalizedCode = formatUnitCode(draft.code);

  if (name.length < 2 || name.length > 80) {
    return {
      valid: false,
      normalizedCode,
      errorEn: 'Unit name must be between 2 and 80 characters.',
      errorHi: 'यूनिट का नाम 2 से 80 अक्षरों के बीच होना चाहिए।',
    };
  }

  if (normalizedCode.length < 2 || normalizedCode.length > 20) {
    return {
      valid: false,
      normalizedCode,
      errorEn: 'Unit code must be 2–20 alphanumeric characters (e.g. UNIT-4).',
      errorHi: 'यूनिट कोड 2–20 अक्षरों/अंकों का होना चाहिए (जैसे UNIT-4)।',
    };
  }

  const duplicateCode = existingUnits.find(
    (u) => u.id !== editingUnitId && u.code.toUpperCase() === normalizedCode
  );
  if (duplicateCode) {
    return {
      valid: false,
      normalizedCode,
      errorEn: `Unit code "${normalizedCode}" already exists (${duplicateCode.name}).`,
      errorHi: `यूनिट कोड "${normalizedCode}" पहले से मौजूद है (${duplicateCode.name})।`,
    };
  }

  const duplicateName = existingUnits.find(
    (u) => u.id !== editingUnitId && u.name.trim().toLowerCase() === name.toLowerCase()
  );
  if (duplicateName) {
    return {
      valid: false,
      normalizedCode,
      errorEn: `A unit named "${name}" already exists.`,
      errorHi: `"${name}" नाम की यूनिट पहले से मौजूद है।`,
    };
  }

  return { valid: true, normalizedCode };
}

export function checkUnitCanBeDeactivated(
  unitId: string,
  existingUnits: MillUnit[]
): { allowed: boolean; reasonEn?: string; reasonHi?: string } {
  const otherActive = existingUnits.filter((u) => u.id !== unitId && u.active);
  if (otherActive.length === 0) {
    return {
      allowed: false,
      reasonEn: 'At least one active unit is required under Neelam Textile.',
      reasonHi: 'नीलम टेक्सटाइल के अंतर्गत कम से कम एक सक्रिय यूनिट आवश्यक है।',
    };
  }
  return { allowed: true };
}

export function checkUnitCanBeDeleted(
  unitId: string,
  existingUnits: MillUnit[],
  linkedRecordsCount: number
): { allowed: boolean; reasonEn?: string; reasonHi?: string } {
  if (existingUnits.length <= 1) {
    return {
      allowed: false,
      reasonEn: 'Cannot delete the last remaining unit.',
      reasonHi: 'अंतिम शेष यूनिट को हटाया नहीं जा सकता।',
    };
  }
  const target = existingUnits.find((u) => u.id === unitId);
  if (target?.active && existingUnits.filter((u) => u.id !== unitId && u.active).length === 0) {
    return {
      allowed: false,
      reasonEn: 'At least one active unit must remain. Activate another unit first.',
      reasonHi: 'कम से कम एक सक्रिय यूनिट रहनी चाहिए। पहले दूसरी यूनिट सक्रिय करें।',
    };
  }
  if (linkedRecordsCount > 0) {
    return {
      allowed: false,
      reasonEn: `Unit still has ${linkedRecordsCount} linked records. Deactivate it instead of deleting.`,
      reasonHi: `इस यूनिट में ${linkedRecordsCount} रिकॉर्ड जुड़े हैं। हटाने के बजाय इसे निष्क्रिय करें।`,
    };
  }
  return { allowed: true };
}

export function buildUnitSummaries(params: {
  units: MillUnit[];
  entries: YarnEntry[];
  bills: MonthlyBill[];
  expenditures: Expenditure[];
  machines: Machine[];
  qualityChecks: QualityCheck[];
  staffMembers: StaffMember[];
  fromDate?: string;
  toDate?: string;
}): UnitSummaryRow[] {
  const {
    units,
    entries,
    bills,
    expenditures,
    machines,
    qualityChecks,
    staffMembers,
    fromDate,
    toDate,
  } = params;
  const fallbackUnitId = units[0]?.id ?? DEFAULT_UNIT_ID;

  return units.map((unit) => {
    const unitEntries = filterByUnit(entries, unit.id, fallbackUnitId);
    const unitBills = filterByUnit(bills, unit.id, fallbackUnitId);
    const unitExpenditures = filterByUnit(expenditures, unit.id, fallbackUnitId);
    const unitMachines = filterByUnit(machines, unit.id, fallbackUnitId);
    const unitQualityChecks = filterByUnit(qualityChecks, unit.id, fallbackUnitId);
    const unitStaff = filterByUnit(staffMembers, unit.id, fallbackUnitId);

    let inwardKg = 0;
    let dispatchKg = 0;
    let netStockKg = 0;

    for (const e of unitEntries) {
      if (e.status !== 'approved') continue;
      if (e.entryType === 'receive') {
        netStockKg += e.netWeightKg;
        if ((!fromDate || e.entryDate >= fromDate) && (!toDate || e.entryDate <= toDate)) {
          inwardKg += e.netWeightKg;
        }
      } else if (e.entryType === 'return') {
        netStockKg -= e.netWeightKg;
        if ((!fromDate || e.entryDate >= fromDate) && (!toDate || e.entryDate <= toDate)) {
          inwardKg -= e.netWeightKg;
        }
      } else if (e.entryType === 'dispatch') {
        netStockKg -= e.netWeightKg;
        if ((!fromDate || e.entryDate >= fromDate) && (!toDate || e.entryDate <= toDate)) {
          dispatchKg += e.netWeightKg;
        }
      }
    }

    const approvedMachines = unitMachines.filter((m) => m.approvalStatus === 'approved');
    const runningMachines = approvedMachines.filter((m) => m.runStatus === 'running');
    const dailyCapacityKg = round2(
      runningMachines
        .filter((m) => PRIMARY_MACHINE_TYPES.has(m.machineType))
        .reduce((sum, m) => sum + calculateMachineDailyOutputKg(m), 0)
    );

    const activeStaff = unitStaff.filter((s) => s.status === 'active');

    let totalBilledInr = 0;
    let pendingReceivablesInr = 0;
    for (const b of unitBills) {
      totalBilledInr += b.totalAmountInr;
      pendingReceivablesInr += Math.max(0, b.totalAmountInr - b.paidAmountInr);
    }

    const approvedExpenditureInr = round2(
      unitExpenditures
        .filter((ex) => ex.status === 'approved')
        .reduce((sum, ex) => sum + ex.amountInr, 0)
    );

    const pendingApprovalsCount = countPendingApprovals(
      unitEntries,
      unitBills,
      unitExpenditures,
      unitMachines,
      unitQualityChecks
    ).total;

    return {
      unit,
      entriesCount: unitEntries.length,
      inwardKg: round2(inwardKg),
      dispatchKg: round2(dispatchKg),
      netStockKg: round2(netStockKg),
      machinesCount: approvedMachines.length,
      runningMachinesCount: runningMachines.length,
      dailyCapacityKg,
      staffCount: activeStaff.length,
      billsCount: unitBills.length,
      totalBilledInr: round2(totalBilledInr),
      pendingReceivablesInr: round2(pendingReceivablesInr),
      expendituresCount: unitExpenditures.length,
      approvedExpenditureInr,
      pendingApprovalsCount,
    };
  });
}
