export type Language = 'en' | 'hi';

export type UserRole = 'admin' | 'approver' | 'operator' | 'accountant';

export type EntryType = 'receive' | 'return' | 'dispatch';

export type MaterialType = 'polyester' | 'cotton' | 'combined';

export type PolyesterSubType = 'filament' | 'mono';

export type CombinedYarnComposition = 'poly_cotton' | 'poly_poly' | 'cotton_cotton';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type DeleteApprovalStatus = 'none' | 'pending' | 'rejected';

export type PaymentStatus = 'pending' | 'partial' | 'paid';

export type MaterialScope = 'all' | 'polyester' | 'cotton';

export type PackageUnit = 'cartons' | 'bags';

export interface AppErrorModalState {
  title: string;
  message: string;
  details?: string;
}

export interface MillUnit {
  id: string;
  code: string; // e.g. UNIT-1, UNIT-2
  name: string; // e.g. Unit 1 — Main Twisting Plant
  location?: string; // e.g. Pandesara GIDC, Surat
  gstin?: string;
  managerName?: string;
  phone?: string;
  active: boolean;
  createdBy: string;
  createdAtMs: number;
  updatedAtMs: number;
  syncState?: 'synced' | 'queued';
}

export interface UnitSummaryRow {
  unit: MillUnit;
  entriesCount: number;
  inwardKg: number;
  dispatchKg: number;
  netStockKg: number;
  machinesCount: number;
  runningMachinesCount: number;
  dailyCapacityKg: number;
  staffCount: number;
  billsCount: number;
  totalBilledInr: number;
  pendingReceivablesInr: number;
  expendituresCount: number;
  approvedExpenditureInr: number;
  pendingApprovalsCount: number;
}

export interface Party {
  id: string;
  name: string;
  phone: string;
  gstin?: string;
  city?: string;
  openingStockPolyKg: number;
  openingStockCottonKg: number;
  creditDays: number;
  lastActivityMs: number;
  createdBy: string;
  vetoHidden?: boolean;
  vetoHiddenAt?: string; // YYYY-MM-DD
  vetoReason?: string;
  deliveryCompletedDate?: string; // YYYY-MM-DD
}

export interface BilledByParty {
  id: string;
  name: string;
  gstin?: string;
  isDefault?: boolean;
  createdBy: string;
  createdAtMs: number;
  updatedAtMs: number;
  syncState?: 'synced' | 'queued';
}

export interface YarnEntry {
  id: string;
  unitId?: string;
  entryType: EntryType;
  partyId: string;
  partyName: string;
  entryDate: string; // YYYY-MM-DD
  challanNo: string;
  lotNo?: string;
  barcode: string;
  materialType: MaterialType;
  polyesterType?: PolyesterSubType; // 'filament' | 'mono' for Polyester Inwards
  combinedComposition?: CombinedYarnComposition;
  productName: string;
  polyDenier: number;
  polyPlies: number;
  polyDenier2?: number;
  polyPlies2?: number;
  cottonCount: number;
  cottonPlies: number;
  cottonCount2?: number;
  cottonPlies2?: number;
  twistContractionPct: number;
  netWeightKg: number;
  polyWeightKg: number;
  polyWeight2Kg?: number;
  cottonWeightKg: number;
  cottonWeight2Kg?: number;
  bagsCount: number;
  packageUnit?: PackageUnit;
  ratePerKg: number;
  status: ApprovalStatus;
  rejectionReason?: string;
  notes?: string;
  isDuplicate?: boolean;
  duplicateOfId?: string;
  duplicateRemark?: string;
  duplicateConfirmed?: boolean;
  isVetoEntry?: boolean;
  vetoReason?: string;
  createdBy: string;
  createdByName: string;
  approvedBy?: string;
  approvedByName?: string;
  deleteApprovalStatus?: DeleteApprovalStatus;
  deleteRequestedBy?: string;
  deleteRequestedByName?: string;
  deleteReason?: string;
  deleteRejectionReason?: string;
  createdAtMs: number;
  updatedAtMs: number;
  syncState?: 'synced' | 'queued';
}

export type PaymentApprovalStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface BillQualityLineItem {
  qualityName: string;
  dispatchKg: number; // Consolidated combined yarn weight (Poly + Cotton)
  ratePerKg: number;
  amountInr: number;
  challanNos?: string[];
}

export interface MonthlyBill {
  id: string;
  unitId?: string;
  billNo: string;
  partyId: string;
  partyName: string;
  billedByPartyName?: string; // Billing entity/party issuing the bill (defaults to 'Neelam Textile')
  billingMonth: string; // YYYY-MM
  linkedDispatchIds?: string[]; // Approved dispatch entry IDs linked to this monthly bill
  linkedChallanNos?: string[]; // Challan numbers linked to this monthly bill
  totalDispatchKg: number; // Consolidated combined yarn weight across all linked challans
  subtotalInr: number;
  gstPct: number; // Fixed 5% GST for all billing
  totalAmountInr: number;
  paidAmountInr: number;
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  paymentStatus: PaymentStatus;
  paymentApprovalStatus?: PaymentApprovalStatus;
  paidRequestedAmountInr?: number;
  paidRequestedBy?: string;
  paidRequestedByName?: string;
  paymentNote?: string;
  paidApprovedBy?: string;
  paidApprovedByName?: string;
  paymentRejectionReason?: string;
  lineItems?: BillQualityLineItem[];
  isVetoBill?: boolean;
  vetoReason?: string;
  createdBy: string;
  syncState?: 'synced' | 'queued';
}

export interface TeamMember {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  active: boolean;
}

export type ExpenditureCostType = 'overhead' | 'fixed';

export type ExpenditurePaymentMode = 'cash' | 'bank' | 'upi' | 'cheque';

export const EXPENSE_OWNER_PRESETS = [
  'Vinod Chauhan',
  'Banto Bhadoria',
  'Abhishek Chauhan',
  'Avinash Chauhan',
] as const;

export const EXPENSE_OWNER_OTHER_VALUE = '__other_custom__';
export const UNASSIGNED_EXPENSE_OWNER = 'Unassigned';

export interface Expenditure {
  id: string;
  unitId?: string;
  expenseDate: string; // YYYY-MM-DD
  expenseMonth: string; // YYYY-MM
  costType: ExpenditureCostType;
  category: string;
  expenseOwner?: string;
  description: string;
  vendorName?: string;
  voucherNo?: string;
  amountInr: number;
  paymentMode: ExpenditurePaymentMode;
  notes?: string;
  status: ApprovalStatus;
  approvedBy?: string;
  approvedByName?: string;
  rejectionReason?: string;
  isVetoEntry?: boolean;
  vetoReason?: string;
  deleteApprovalStatus?: DeleteApprovalStatus;
  deleteRequestedBy?: string;
  deleteRequestedByName?: string;
  deleteReason?: string;
  deleteRejectionReason?: string;
  createdBy: string;
  createdByName: string;
  createdAtMs: number;
  updatedAtMs?: number;
  syncState?: 'synced' | 'queued';
}

export interface ExpenditureCategoryBreakdown {
  category: string;
  costType: ExpenditureCostType;
  totalInr: number;
  count: number;
  sharePct: number;
}

export interface ExpenditureOwnerBreakdown {
  expenseOwner: string;
  overheadInr: number;
  fixedInr: number;
  totalInr: number;
  overheadCount: number;
  fixedCount: number;
  count: number;
  sharePct: number;
}

export interface ExpenditureSummary {
  totalExpenditureInr: number;
  overheadTotalInr: number;
  fixedTotalInr: number;
  overheadPct: number;
  fixedPct: number;
  overheadCount: number;
  fixedCount: number;
  overheadCategories: ExpenditureCategoryBreakdown[];
  fixedCategories: ExpenditureCategoryBreakdown[];
  ownerBreakdown: ExpenditureOwnerBreakdown[];
  filteredItems: Expenditure[];
}

export type GrossMarginBasis = 'calendar' | 'fy';

export interface GrossMarginPeriodMetrics {
  periodKey: 'month' | 'quarter' | 'year';
  label: string;
  rangeLabel: string;
  months: string[];
  revenueInr: number; // Taxable billing revenue (subtotalInr, excluding 5% GST)
  overheadCostInr: number; // Approved overhead expenditures
  fixedCostInr: number; // Approved fixed expenditures
  totalExpenditureInr: number; // overheadCostInr + fixedCostInr
  grossMarginInr: number; // revenueInr - totalExpenditureInr
  grossMarginPct: number; // (grossMarginInr / revenueInr) * 100
  expenseRatioPct: number; // (totalExpenditureInr / revenueInr) * 100
  billCount: number;
  expenditureCount: number;
}

export interface GrossMarginReport {
  anchorMonth: string; // YYYY-MM
  basis: GrossMarginBasis;
  month: GrossMarginPeriodMetrics;
  quarter: GrossMarginPeriodMetrics;
  year: GrossMarginPeriodMetrics;
}

export interface ReconciliationRow {
  srNo: number;
  partyId: string;
  partyName: string;
  phone: string;
  openingStockKg: number;
  receiveKg: number;
  returnKg: number;
  netReceivedKg: number;
  dispatchKg: number;
  balanceStockKg: number;
  polyDispatchKg: number;
  cottonDispatchKg: number;
  pendingEntriesCount: number;
}

export interface ReconciliationReport {
  fromDate: string;
  toDate: string;
  materialScope: MaterialScope;
  rows: ReconciliationRow[];
  totals: {
    openingStockKg: number;
    receiveKg: number;
    returnKg: number;
    netReceivedKg: number;
    dispatchKg: number;
    balanceStockKg: number;
  };
}

export interface PartyInwardOutwardRow {
  srNo: number;
  partyId: string;
  partyName: string;
  phone: string;
  openingBalanceKg: number;
  openingPolyKg: number;
  openingCottonKg: number;
  inwardReceiveKg: number;
  inwardReturnKg: number;
  inwardNetKg: number;
  inwardPolyKg: number;
  inwardCottonKg: number;
  dispatchPolyKg: number;
  dispatchCottonKg: number;
  dispatchCombinedKg: number; // Combined weight of Polyester + Cotton
  closingBalanceKg: number;
  closingPolyKg: number;
  closingCottonKg: number;
  inwardEntriesCount: number;
  dispatchEntriesCount: number;
}

export interface PartyInwardOutwardSummaryReport {
  fromDate: string;
  toDate: string;
  rows: PartyInwardOutwardRow[];
  totals: {
    openingBalanceKg: number;
    openingPolyKg: number;
    openingCottonKg: number;
    inwardReceiveKg: number;
    inwardReturnKg: number;
    inwardNetKg: number;
    inwardPolyKg: number;
    inwardCottonKg: number;
    dispatchPolyKg: number;
    dispatchCottonKg: number;
    dispatchCombinedKg: number;
    closingBalanceKg: number;
    closingPolyKg: number;
    closingCottonKg: number;
  };
}

export interface PartyChallanLedgerEntry {
  entryId: string;
  partyId: string;
  partyName: string;
  entryDate: string;
  challanNo: string;
  lotNo?: string;
  entryType: EntryType;
  materialType: MaterialType;
  polyesterType?: PolyesterSubType;
  productName: string;
  polyWeightKg: number;
  cottonWeightKg: number;
  inwardPolyKg: number; // +poly for receive, -poly for return, 0 for dispatch
  inwardCottonKg: number; // +cotton for receive, -cotton for return, 0 for dispatch
  inwardKg: number; // +weight for receive, -weight for return, 0 for dispatch
  dispatchCombinedKg: number; // combined Poly + Cotton weight for dispatch, 0 for inward
  runningBalanceKg: number;
  runningPolyKg: number;
  runningCottonKg: number;
}

export interface PartyChallanLedgerReport {
  fromDate: string;
  toDate: string;
  partyId: string | 'all';
  openingBalanceKg: number;
  openingPolyKg: number;
  openingCottonKg: number;
  totalInwardPolyKg: number;
  totalInwardCottonKg: number;
  totalInwardKg: number;
  totalDispatchPolyKg: number;
  totalDispatchCottonKg: number;
  totalDispatchCombinedKg: number;
  closingBalanceKg: number;
  closingPolyKg: number;
  closingCottonKg: number;
  entries: PartyChallanLedgerEntry[];
}

export interface PaymentAlert {
  billId: string;
  billNo: string;
  partyId: string;
  partyName: string;
  phone: string;
  dueDate: string;
  outstandingInr: number;
  daysDelta: number; // negative = overdue, 0..5 = due soon
  severity: 'overdue' | 'upcoming';
}

export type MachineType =
  | 'tfo'
  | 'combinator'
  | 'sz'
  | 'sz_bobbin_filler'
  | 'intermingle'
  | 'rewinder';

export type MachineStage = 'primary' | 'preparatory' | 'finishing';

export type MachineRunStatus = 'running' | 'idle' | 'maintenance';

export type TfoDeck = 'upper' | 'lower';

export interface MachinePartyAllocation {
  id: string;
  partyId: string;
  partyName: string;
  qualityName: string; // e.g. 40s / 150D
  allottedSpindles: number; // Spindles allotted on this machine to this party & quality
  deck?: TfoDeck; // Upper Deck or Lower Deck — applicable when machineType === 'tfo'
  pulleySize?: string; // Pulley size spec (e.g. "120 mm", "4.5\"") — applicable when machineType === 'tfo'
  tpi?: number; // Twists Per Inch — applicable when machineType === 'tfo'
}

export interface Machine {
  id: string;
  unitId?: string;
  code: string; // e.g. TFO-01, COMB-01, SZ-01
  name: string; // e.g. TFO Machine 01
  machineType: MachineType;
  spindleCount: number | null; // null when spindle count is not confirmed yet
  spindleConfirmed: boolean; // false initially ("Spindle not confirm yet")
  kgPerSpindlePerDay: number; // 24h rated kg per spindle once spindleCount is set
  estimatedDailyKg: number; // 24h rated machine output used while spindle count is TBD
  efficiencyPct: number; // 10..100
  workingHoursPerDay: number; // 1..24
  runStatus: MachineRunStatus;
  tpi?: number; // Machine default Twists Per Inch (TPI) for TFO machines
  allocations?: MachinePartyAllocation[]; // Multi-party + quality + allotted spindle splits (all machine types)
  assignedPartyId?: string;
  assignedPartyName?: string;
  assignedYarnSpec?: string; // e.g. 40s / 150D
  notes?: string;
  approvalStatus: ApprovalStatus;
  approvedBy?: string;
  approvedByName?: string;
  rejectionReason?: string;
  isVetoEntry?: boolean;
  vetoReason?: string;
  deleteApprovalStatus?: DeleteApprovalStatus;
  deleteRequestedBy?: string;
  deleteRequestedByName?: string;
  deleteReason?: string;
  deleteRejectionReason?: string;
  createdBy: string;
  createdByName: string;
  createdAtMs: number;
  updatedAtMs: number;
  syncState?: 'synced' | 'queued';
}

export interface MachineFleetTypeSummary {
  machineType: MachineType;
  label: string;
  shortLabel: string;
  stage: MachineStage;
  totalCount: number;
  runningCount: number;
  idleCount: number;
  maintenanceCount: number;
  confirmedSpindlesCount: number;
  totalSpindles: number;
  effectiveDailyKg: number;
}

export interface PartyMachineAllocationDetail {
  machineId: string;
  machineCode: string;
  machineType: MachineType;
  qualityName: string;
  allottedSpindles: number;
  deck?: TfoDeck;
  pulleySize?: string;
  tpi?: number;
  dailyOutputKg: number;
  isPrimaryStage: boolean;
}

export type CombinatorDependencyStatus =
  | 'no_combinator'
  | 'idle'
  | 'no_raw_material'
  | 'low_raw_material'
  | 'active';

export type TfoDependencyStatus =
  | 'no_tfo'
  | 'blocked_no_combinator'
  | 'blocked_no_raw'
  | 'combinator_bottleneck'
  | 'synced';

export interface MachineDependencyPipelineSummary {
  totalRawMaterialKg: number;
  rawStockBackingCombinatorsKg: number;
  combinatorRatedDailyKg: number;
  combinatorEffectiveDailyKg: number;
  combinatorHorizonOutputKg: number;
  tfoRatedDailyKg: number;
  tfoEffectiveDailyKg: number;
  tfoHorizonOutputKg: number;
  tfoShortfallDailyKg: number;
  combinatorStarvedPartiesCount: number;
  combinatorLowRawPartiesCount: number;
  tfoBlockedPartiesCount: number;
  tfoBottleneckPartiesCount: number;
  tfoSyncedPartiesCount: number;
}

export interface MachineFloorDependencyInfo {
  dependencyType: 'raw_material' | 'combinator';
  ratedDailyKg: number;
  effectiveDailyKg: number;
  status:
    | 'idle'
    | 'unassigned'
    | 'active'
    | 'low_raw_material'
    | 'no_raw_material'
    | 'synced'
    | 'combinator_bottleneck'
    | 'blocked_no_combinator'
    | 'blocked_no_raw';
  rawMaterialAvailableKg: number;
  rawDaysRemaining: number | null;
  feedingCombinatorCodes: string[];
  combinatorFeedDailyKg: number;
  affectedPartyNames: string[];
}

export interface PartyProductionForecastRow {
  partyId: string;
  partyName: string;
  phone: string;
  balancePolyKg: number;
  balanceCottonKg: number;
  balanceTotalKg: number;
  assignedMachines: Machine[];
  primaryMachinesCount: number;
  auxiliaryMachinesCount: number;
  allottedSpindlesTotal: number;
  allocationDetails: PartyMachineAllocationDetail[];
  primaryDailyOutputKg: number; // TFO + S&Z + Intermingle running rated output
  auxiliaryDailyCapacityKg: number; // Combinator + S&Z Bobbin Filler + Rewinder capacity
  feederBottleneck: boolean; // true when assigned feeder capacity < primary twisting demand
  horizonOutputKg: number; // primaryDailyOutputKg * horizonDays
  daysToClearStock: number | null; // null if no running primary output or 0 stock
  projectedCompletionDate: string | null; // YYYY-MM-DD
  spindleBasis: 'confirmed' | 'mixed' | 'estimated_tbd' | 'unassigned';
  yarnSpecs: string[];
  // Stage 1: Raw Material -> Combinator Production
  rawMaterialAvailableKg: number;
  combinatorCodes: string[];
  runningCombinatorCodes: string[];
  combinatorRatedDailyKg: number;
  combinatorEffectiveDailyKg: number;
  combinatorHorizonOutputKg: number;
  combinatorRawDaysRemaining: number | null;
  combinatorStatus: CombinatorDependencyStatus;
  // Stage 2: Combinator Production -> TFO Production
  tfoRatedDailyKg: number;
  tfoEffectiveDailyKg: number;
  tfoHorizonOutputKg: number;
  tfoShortfallDailyKg: number;
  tfoDependencyStatus: TfoDependencyStatus;
  effectivePrimaryDailyOutputKg: number;
}

export interface PartyProductionForecastReport {
  horizonDays: number;
  asOfDate: string;
  fleetByType: MachineFleetTypeSummary[];
  totalApprovedMachines: number;
  runningMachines: number;
  idleMachines: number;
  maintenanceMachines: number;
  spindleConfirmedMachines: number;
  spindleUnconfirmedMachines: number;
  totalConfirmedSpindles: number;
  totalPrimaryDailyKg: number;
  totalAuxiliaryDailyKg: number;
  totalHorizonForecastKg: number;
  assignedPartiesCount: number;
  dependencyPipeline: MachineDependencyPipelineSummary;
  rows: PartyProductionForecastRow[];
}

export type QualityVerdict = 'passed' | 'hold' | 'rejected';

export type QualityGrade = 'A+' | 'A' | 'B' | 'C';

export type QualityStage = 'inward_raw' | 'pre_dispatch';

export interface QualityCheck {
  id: string;
  unitId?: string;
  entryId: string; // Linked Inward Receive YarnEntry ID
  challanNo: string;
  partyId: string;
  partyName: string;
  inspectionDate: string; // YYYY-MM-DD
  stage: QualityStage;
  materialType: MaterialType;
  productName: string;
  specDenierOrCount: number;
  actualDenierOrCount: number;
  variancePct: number;
  moisturePct: number;
  twistTpm?: number;
  inspectedWeightKg: number;
  passedWeightKg: number;
  rejectedWeightKg: number;
  grade: QualityGrade;
  defectType: string;
  verdict: QualityVerdict;
  inspectorName: string;
  remarks?: string;
  approvalStatus: ApprovalStatus;
  approvedBy?: string;
  approvedByName?: string;
  rejectionReason?: string;
  isVetoEntry?: boolean;
  vetoReason?: string;
  deleteApprovalStatus?: DeleteApprovalStatus;
  deleteRequestedBy?: string;
  deleteRequestedByName?: string;
  deleteReason?: string;
  deleteRejectionReason?: string;
  createdBy: string;
  createdByName: string;
  createdAtMs: number;
  updatedAtMs: number;
  syncState?: 'synced' | 'queued';
}

export interface QualityLotQueueItem {
  entry: YarnEntry;
  latestApprovedCheck: QualityCheck | null;
  latestAnyCheck: QualityCheck | null;
  queueStatus: 'awaiting_qc' | 'pending_approval' | 'passed' | 'hold' | 'rejected';
}

export interface PartyQualityStatus {
  partyId: string;
  partyName: string;
  totalLots: number;
  awaitingQcLots: number;
  passedLots: number;
  holdLots: number;
  rejectedLots: number;
  passedWeightKg: number;
  rejectedWeightKg: number;
}

export interface QualitySummaryReport {
  totalInwardLots: number;
  awaitingQcCount: number;
  passedLotsCount: number;
  holdLotsCount: number;
  rejectedLotsCount: number;
  pendingApprovalCount: number;
  passRatePct: number;
  totalInspectedKg: number;
  totalPassedKg: number;
  totalRejectedKg: number;
  queue: QualityLotQueueItem[];
  byPartyId: Record<string, PartyQualityStatus>;
}

export type StaffDepartment =
  | 'tfo_floor'
  | 'combinator_sz'
  | 'winding_packing'
  | 'quality_lab'
  | 'maintenance'
  | 'accounts_admin';

export type StaffShift = 'day' | 'night' | 'general';

export type SalaryType = 'production' | 'monthly' | 'daily';

export type StaffStatus = 'active' | 'inactive';

export type AttendanceStatus = 'present' | 'half_day' | 'absent' | 'paid_leave' | 'week_off';

export interface StaffMember {
  id: string;
  unitId?: string;
  empCode: string; // e.g. EMP-101
  fullName: string;
  phone: string;
  department: StaffDepartment;
  designation: string;
  shift: StaffShift;
  joiningDate: string; // YYYY-MM-DD
  salaryType: SalaryType; // 'production' for machine staff (₹/kg), 'monthly' fixed pay for non-machine staff
  baseSalaryInr: number; // Production rate ₹/kg if 'production', monthly fixed pay if 'monthly', per-day wage if 'daily'
  overtimeRatePerHrInr: number; // ₹ per OT hour
  status: StaffStatus;
  aadhaarLast4?: string;
  bankAccountLast4?: string;
  notes?: string;
  createdBy: string;
  createdByName: string;
  createdAtMs: number;
  updatedAtMs: number;
  syncState?: 'synced' | 'queued';
}

export interface AttendanceRecord {
  id: string; // Deterministic: att-${staffId}-${attendanceDate}
  unitId?: string;
  staffId: string;
  staffName: string;
  empCode: string;
  department: StaffDepartment;
  attendanceDate: string; // YYYY-MM-DD
  attendanceMonth: string; // YYYY-MM
  shift: StaffShift;
  status: AttendanceStatus;
  overtimeHours: number; // 0..12
  remarks?: string;
  markedBy: string;
  markedByName: string;
  createdAtMs: number;
  updatedAtMs: number;
  syncState?: 'synced' | 'queued';
}

export interface SalaryPayment {
  id: string; // Deterministic: sal-${staffId}-${salaryMonth}
  unitId?: string;
  staffId: string;
  staffName: string;
  empCode: string;
  department: StaffDepartment;
  salaryMonth: string; // YYYY-MM
  daysInMonth: number;
  presentDays: number;
  halfDays: number;
  paidLeaveDays: number;
  weekOffDays: number;
  absentDays: number;
  payableDays: number;
  overtimeHours: number;
  productionKg?: number; // Monthly production output in kg for machine staff
  productionRatePerKgInr?: number; // ₹/kg production rate applied for the month
  grossEarnedInr: number;
  overtimePayInr: number;
  bonusInr: number;
  advanceDeductionInr: number;
  otherDeductionInr: number;
  netPayableInr: number;
  paidAmountInr: number;
  paymentStatus: PaymentStatus;
  paymentMode?: ExpenditurePaymentMode;
  paidDate?: string; // YYYY-MM-DD
  notes?: string;
  updatedBy: string;
  updatedByName: string;
  createdAtMs: number;
  updatedAtMs: number;
  syncState?: 'synced' | 'queued';
}

export interface StaffMonthlyPayrollRow {
  staff: StaffMember;
  salaryMonth: string;
  isMachineStaff: boolean;
  daysInMonth: number;
  eligibleDays: number;
  presentDays: number;
  halfDays: number;
  paidLeaveDays: number;
  weekOffDays: number;
  absentDays: number;
  unmarkedDays: number;
  payableDays: number;
  overtimeHours: number;
  productionKg: number;
  productionRatePerKgInr: number;
  perDayRateInr: number;
  grossEarnedInr: number;
  overtimePayInr: number;
  bonusInr: number;
  advanceDeductionInr: number;
  otherDeductionInr: number;
  netPayableInr: number;
  paidAmountInr: number;
  balanceDueInr: number;
  paymentStatus: PaymentStatus;
  paymentMode?: ExpenditurePaymentMode;
  paidDate?: string;
  notes?: string;
  isNewJoiner: boolean;
  savedRecordId?: string;
}

export interface StaffDailyAttendanceSummary {
  date: string;
  totalActiveStaff: number;
  presentCount: number;
  halfDayCount: number;
  absentCount: number;
  paidLeaveCount: number;
  weekOffCount: number;
  unmarkedCount: number;
  totalOvertimeHours: number;
  attendanceRatePct: number;
}

export interface MonthlyPayrollSummary {
  salaryMonth: string;
  staffCount: number;
  machineStaffCount: number;
  fixedPayStaffCount: number;
  newJoinersCount: number;
  totalProductionKg: number;
  totalGrossEarnedInr: number;
  totalOvertimePayInr: number;
  totalBonusInr: number;
  totalDeductionsInr: number;
  totalNetPayableInr: number;
  totalPaidInr: number;
  totalPendingInr: number;
  paidStaffCount: number;
  partialStaffCount: number;
  pendingStaffCount: number;
  rows: StaffMonthlyPayrollRow[];
}

export type ElectricLoadCategory =
  | 'machinery'
  | 'hvac_humidification'
  | 'compressor_utility'
  | 'lighting'
  | 'office_aux';

export type PowerRatingUnit = 'kw' | 'hp' | 'w';

export interface ElectricLoadAppliance {
  id: string;
  unitId: string;
  name: string;
  category: ElectricLoadCategory;
  powerRatingValue: number;
  powerRatingUnit: PowerRatingUnit;
  connectedKw: number; // Normalized total kW (singleUnitKw * quantity)
  quantity: number;
  phase: '3-phase' | '1-phase';
  dailyRunHours: number;
  runningDaysPerMonth: number;
  loadFactorPct: number;
  status: 'active' | 'standby' | 'maintenance';
  notes?: string;
  createdBy: string;
  createdAtMs: number;
  updatedAtMs: number;
  syncState?: 'synced' | 'queued';
}

export interface ElectricityBillRecord {
  id: string;
  unitId: string;
  billingMonth: string; // YYYY-MM
  providerName: string;
  consumerNo: string;
  billNo: string;
  billDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  unitsConsumedKwh: number;
  sanctionedLoadKw: number;
  recordedMaxDemandKw: number;
  powerFactor: number; // 0.50 - 1.00
  energyChargesInr: number;
  fixedDemandChargesInr: number;
  fuelSurchargeInr: number;
  electricityDutyInr: number;
  pfPenaltyOrRebateInr: number; // Positive = penalty, negative = rebate
  totalBillAmountInr: number;
  billFileName?: string;
  billFileType?: string;
  billFileSizeKb?: number;
  notes?: string;
  uploadedBy: string;
  createdAtMs: number;
  updatedAtMs: number;
  syncState?: 'synced' | 'queued';
}

export type FactoryLayoutZoneType =
  | 'tfo'
  | 'combinator'
  | 'sz'
  | 'intermingle'
  | 'rewinder'
  | 'godown_raw'
  | 'dispatch_bay'
  | 'electric_panel'
  | 'utility_compressor'
  | 'qc_lab'
  | 'office_gate'
  | 'aisle_passage';

export interface FactoryLayoutItem {
  id: string;
  label: string;
  zoneType: FactoryLayoutZoneType;
  x: number; // ft from left wall
  y: number; // ft from top wall
  width: number; // ft
  height: number; // ft
  rotation: 0 | 90;
  linkedMachineId?: string;
  powerKw?: number;
  notes?: string;
}

export interface FactoryLayoutPlan {
  id: string; // deterministic: layout-{unitId}
  unitId: string;
  title: string;
  floorWidthFt: number;
  floorLengthFt: number;
  gridStepFt: number;
  blueprintFileName?: string;
  items: FactoryLayoutItem[];
  updatedBy: string;
  updatedAtMs: number;
  syncState?: 'synced' | 'queued';
}

export interface SyncMutation {
  id: string;
  collection:
    | 'units'
    | 'parties'
    | 'billedByParties'
    | 'entries'
    | 'bills'
    | 'teamRoles'
    | 'expenditures'
    | 'machines'
    | 'qualityChecks'
    | 'staffMembers'
    | 'attendanceRecords'
    | 'salaryPayments'
    | 'electricAppliances'
    | 'electricityBills'
    | 'factoryLayouts';
  docId: string;
  operation: 'set' | 'update' | 'delete';
  payload: Record<string, unknown>;
  createdAtMs: number;
  label: string;
}

export interface InwardMaterialSectionStats {
  approvedReceiveKg: number;
  approvedReturnKg: number;
  netApprovedKg: number;
  pendingKg: number;
  lotsCount: number;
  pendingCount: number;
  packagesCount: number;
  specs: string[];
}

export interface InwardMaterialBreakdown {
  polyesterFilament: InwardMaterialSectionStats;
  polyesterMono: InwardMaterialSectionStats;
  cotton: InwardMaterialSectionStats;
  totalInwardNetKg: number;
  totalLotsCount: number;
}

export type AppSection =
  | 'dashboard'
  | 'entries'
  | 'machines'
  | 'electricLoad'
  | 'factoryLayout'
  | 'reconciliation'
  | 'approvals'
  | 'scanner'
  | 'billing'
  | 'expenditures'
  | 'staffHr'
  | 'clientControl'
  | 'team';


