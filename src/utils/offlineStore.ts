import type {
  AttendanceRecord,
  BilledByParty,
  ElectricLoadAppliance,
  ElectricityBillRecord,
  Expenditure,
  FactoryLayoutPlan,
  Machine,
  MillUnit,
  MonthlyBill,
  Party,
  QualityCheck,
  SalaryPayment,
  StaffMember,
  SyncMutation,
  TeamMember,
  YarnEntry,
} from '../types/textile';
import {
  SEED_BILLED_BY_PARTIES,
  SEED_TEAM,
  SEED_UNITS,
} from '../data/seedData';
import { clearAllFilePreviews } from './localBillFiles';

const STORAGE_KEYS = {
  units: 'sutradhar_units_v1',
  selectedUnitId: 'sutradhar_selected_unit_v1',
  parties: 'sutradhar_parties_v1',
  billedByParties: 'sutradhar_billed_by_parties_v1',
  entries: 'sutradhar_entries_v1',
  bills: 'sutradhar_bills_v1',
  expenditures: 'sutradhar_expenditures_v1',
  machines: 'sutradhar_machines_v1',
  qualityChecks: 'sutradhar_quality_v1',
  staffMembers: 'sutradhar_staff_v1',
  attendanceRecords: 'sutradhar_attendance_v1',
  salaryPayments: 'sutradhar_salary_v1',
  electricAppliances: 'sutradhar_electric_appliances_v1',
  electricityBills: 'sutradhar_electricity_bills_v1',
  factoryLayouts: 'sutradhar_factory_layouts_v1',
  team: 'sutradhar_team_v1',
  queue: 'sutradhar_sync_queue_v1',
  lang: 'sutradhar_lang_v1',
  migratedAutoStock: 'sutradhar_auto_stock_migrated_v1',
  migratedProductionPay: 'sutradhar_prod_pay_migrated_v1',
  migratedLotPolyType: 'sutradhar_lot_polytype_migrated_v1',
  migratedMultiUnit: 'sutradhar_multi_unit_migrated_v1',
  storeClearedV1: 'sutradhar_store_cleared_v1',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export interface LocalStoreState {
  units: MillUnit[];
  selectedUnitId: string;
  parties: Party[];
  billedByParties: BilledByParty[];
  entries: YarnEntry[];
  bills: MonthlyBill[];
  expenditures: Expenditure[];
  machines: Machine[];
  qualityChecks: QualityCheck[];
  staffMembers: StaffMember[];
  attendanceRecords: AttendanceRecord[];
  salaryPayments: SalaryPayment[];
  electricAppliances: ElectricLoadAppliance[];
  electricityBills: ElectricityBillRecord[];
  factoryLayouts: FactoryLayoutPlan[];
  team: TeamMember[];
  syncQueue: SyncMutation[];
}

/**
 * Returns a completely clean operational store state with all transactional,
 * inventory, billing, machine, HR, electric load, and layout records cleared,
 * while retaining structural unit definitions, team roles, and default billing company.
 */
export function buildEmptyStoreState(existingUnits?: MillUnit[], existingTeam?: TeamMember[]): LocalStoreState {
  const safeUnits = existingUnits && existingUnits.length > 0 ? existingUnits : SEED_UNITS;
  const safeTeam = existingTeam && existingTeam.length > 0 ? existingTeam : SEED_TEAM;
  return {
    units: safeUnits,
    selectedUnitId: 'all',
    parties: [],
    billedByParties: [...SEED_BILLED_BY_PARTIES],
    entries: [],
    bills: [],
    expenditures: [],
    machines: [],
    qualityChecks: [],
    staffMembers: [],
    attendanceRecords: [],
    salaryPayments: [],
    electricAppliances: [],
    electricityBills: [],
    factoryLayouts: [],
    team: safeTeam,
    syncQueue: [],
  };
}

/**
 * Clears all stored operational application data from localStorage & cached file previews
 * and returns the resulting empty state so UI and storage remain synchronized.
 */
export function clearAllLocalStoreData(
  existingUnits?: MillUnit[],
  existingTeam?: TeamMember[]
): LocalStoreState {
  const clean = buildEmptyStoreState(existingUnits, existingTeam);
  safeWrite(STORAGE_KEYS.units, clean.units);
  try {
    window.localStorage.setItem(STORAGE_KEYS.selectedUnitId, clean.selectedUnitId);
  } catch {
    // Ignore storage quota errors
  }
  safeWrite(STORAGE_KEYS.parties, clean.parties);
  safeWrite(STORAGE_KEYS.billedByParties, clean.billedByParties);
  safeWrite(STORAGE_KEYS.entries, clean.entries);
  safeWrite(STORAGE_KEYS.bills, clean.bills);
  safeWrite(STORAGE_KEYS.expenditures, clean.expenditures);
  safeWrite(STORAGE_KEYS.machines, clean.machines);
  safeWrite(STORAGE_KEYS.qualityChecks, clean.qualityChecks);
  safeWrite(STORAGE_KEYS.staffMembers, clean.staffMembers);
  safeWrite(STORAGE_KEYS.attendanceRecords, clean.attendanceRecords);
  safeWrite(STORAGE_KEYS.salaryPayments, clean.salaryPayments);
  safeWrite(STORAGE_KEYS.electricAppliances, clean.electricAppliances);
  safeWrite(STORAGE_KEYS.electricityBills, clean.electricityBills);
  safeWrite(STORAGE_KEYS.factoryLayouts, clean.factoryLayouts);
  safeWrite(STORAGE_KEYS.team, clean.team);
  safeWrite(STORAGE_KEYS.queue, clean.syncQueue);
  try {
    window.localStorage.setItem(STORAGE_KEYS.migratedAutoStock, '1');
    window.localStorage.setItem(STORAGE_KEYS.migratedProductionPay, '1');
    window.localStorage.setItem(STORAGE_KEYS.migratedLotPolyType, '1');
    window.localStorage.setItem(STORAGE_KEYS.migratedMultiUnit, '1');
    window.localStorage.setItem(STORAGE_KEYS.storeClearedV1, '1');
  } catch {
    // Ignore storage access errors
  }
  void clearAllFilePreviews();
  return clean;
}

export function loadLocalState(): LocalStoreState {
  // Ensure any previously seeded/stored local data is cleared once on startup
  try {
    if (window.localStorage.getItem(STORAGE_KEYS.storeClearedV1) !== '1') {
      return clearAllLocalStoreData();
    }
  } catch {
    return buildEmptyStoreState();
  }

  const units = safeRead<MillUnit[]>(STORAGE_KEYS.units, SEED_UNITS);
  const selectedUnitId = (() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEYS.selectedUnitId);
      if (saved && (saved === 'all' || units.some((u) => u.id === saved))) {
        return saved;
      }
      return 'all';
    } catch {
      return 'all';
    }
  })();

  const parties = safeRead<Party[]>(STORAGE_KEYS.parties, []);
  const entries = safeRead<YarnEntry[]>(STORAGE_KEYS.entries, []);
  const bills = safeRead<MonthlyBill[]>(STORAGE_KEYS.bills, []);

  const rawExpenditures = safeRead<Expenditure[]>(STORAGE_KEYS.expenditures, []);
  const expenditures = rawExpenditures.map((ex) => ({
    ...ex,
    status: ex.status ?? 'approved',
  }));

  const rawMachines = safeRead<Machine[]>(STORAGE_KEYS.machines, []);
  const machines = rawMachines.map((m) => ({
    ...m,
    approvalStatus: m.approvalStatus ?? 'approved',
    spindleConfirmed: Boolean(m.spindleConfirmed),
    spindleCount: typeof m.spindleCount === 'number' && m.spindleCount > 0 ? m.spindleCount : null,
  }));

  const rawQualityChecks = safeRead<QualityCheck[]>(STORAGE_KEYS.qualityChecks, []);
  const qualityChecks = rawQualityChecks.map((qc) => ({
    ...qc,
    approvalStatus: qc.approvalStatus ?? 'approved',
  }));

  const staffMembers = safeRead<StaffMember[]>(STORAGE_KEYS.staffMembers, []);
  const attendanceRecords = safeRead<AttendanceRecord[]>(STORAGE_KEYS.attendanceRecords, []);
  const salaryPayments = safeRead<SalaryPayment[]>(STORAGE_KEYS.salaryPayments, []);

  const rawBilledByParties = safeRead<BilledByParty[]>(
    STORAGE_KEYS.billedByParties,
    SEED_BILLED_BY_PARTIES
  );
  const hasDefaultBilledBy = rawBilledByParties.some(
    (item) => item.isDefault || item.name.trim().toLowerCase() === 'neelam textile'
  );
  const billedByParties = hasDefaultBilledBy
    ? rawBilledByParties
    : [...SEED_BILLED_BY_PARTIES, ...rawBilledByParties];

  return {
    units: units.length > 0 ? units : SEED_UNITS,
    selectedUnitId,
    parties,
    billedByParties,
    entries,
    bills,
    expenditures,
    machines,
    qualityChecks,
    staffMembers,
    attendanceRecords,
    salaryPayments,
    electricAppliances: safeRead<ElectricLoadAppliance[]>(STORAGE_KEYS.electricAppliances, []),
    electricityBills: safeRead<ElectricityBillRecord[]>(STORAGE_KEYS.electricityBills, []),
    factoryLayouts: safeRead<FactoryLayoutPlan[]>(STORAGE_KEYS.factoryLayouts, []),
    team: safeRead<TeamMember[]>(STORAGE_KEYS.team, SEED_TEAM),
    syncQueue: safeRead<SyncMutation[]>(STORAGE_KEYS.queue, []),
  };
}

export function saveUnitsLocal(units: MillUnit[]) {
  safeWrite(STORAGE_KEYS.units, units);
}

export function saveSelectedUnitLocal(unitId: string) {
  try {
    window.localStorage.setItem(STORAGE_KEYS.selectedUnitId, unitId);
  } catch {
    // Ignore storage quota errors
  }
}

export function savePartiesLocal(parties: Party[]) {
  safeWrite(STORAGE_KEYS.parties, parties);
}

export function saveBilledByPartiesLocal(billedByParties: BilledByParty[]) {
  safeWrite(STORAGE_KEYS.billedByParties, billedByParties);
}

export function saveEntriesLocal(entries: YarnEntry[]) {
  safeWrite(STORAGE_KEYS.entries, entries);
}

export function saveBillsLocal(bills: MonthlyBill[]) {
  safeWrite(STORAGE_KEYS.bills, bills);
}

export function saveExpendituresLocal(expenditures: Expenditure[]) {
  safeWrite(STORAGE_KEYS.expenditures, expenditures);
}

export function saveMachinesLocal(machines: Machine[]) {
  safeWrite(STORAGE_KEYS.machines, machines);
}

export function saveQualityChecksLocal(qualityChecks: QualityCheck[]) {
  safeWrite(STORAGE_KEYS.qualityChecks, qualityChecks);
}

export function saveStaffMembersLocal(staffMembers: StaffMember[]) {
  safeWrite(STORAGE_KEYS.staffMembers, staffMembers);
}

export function saveAttendanceRecordsLocal(records: AttendanceRecord[]) {
  safeWrite(STORAGE_KEYS.attendanceRecords, records);
}

export function saveSalaryPaymentsLocal(payments: SalaryPayment[]) {
  safeWrite(STORAGE_KEYS.salaryPayments, payments);
}

export function saveTeamLocal(team: TeamMember[]) {
  safeWrite(STORAGE_KEYS.team, team);
}

export function saveSyncQueueLocal(queue: SyncMutation[]) {
  safeWrite(STORAGE_KEYS.queue, queue);
}

export function saveElectricAppliancesLocal(appliances: ElectricLoadAppliance[]) {
  safeWrite(STORAGE_KEYS.electricAppliances, appliances);
}

export function saveElectricityBillsLocal(bills: ElectricityBillRecord[]) {
  safeWrite(STORAGE_KEYS.electricityBills, bills);
}

export function saveFactoryLayoutsLocal(layouts: FactoryLayoutPlan[]) {
  safeWrite(STORAGE_KEYS.factoryLayouts, layouts);
}


