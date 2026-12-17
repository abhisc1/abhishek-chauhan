import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyVetoBillEdit,
  applyVetoBillPaymentOverride,
  buildBilledByPartyOptions,
  buildBillWhatsAppMessage,
  buildMonthlyBillDrafts,
  buildPartyChallanLedger,
  buildPartyInwardOutwardSummary,
  buildPartyProductionForecast,
  buildQualitySummary,
  buildReconciliation,
  buildSinglePartyConsolidatedBill,
  buildVetoBillDraft,
  calculateAllocationDailyOutputKg,
  calculateCombinedYarnConversion,
  calculateMachineDailyOutputKg,
  calculateMonthlyBillTotals,
  calculateSpecVariancePct,
  checkBilledByPartyCanBeDeleted,
  checkPartyCanBeHidden,
  DEFAULT_BILLED_BY_PARTY_ID,
  DEFAULT_BILLED_BY_PARTY_NAME,
  choosePrintOrientation,
  computeDashboardAnalytics,
  computeEntryWeights,
  computeExpenditureSummary,
  computeGrossMarginReport,
  computePaymentAlerts,
  computePendingBillingDispatches,
  consolidateSelectedChallansByQuality,
  countPendingApprovals,
  countToDenier,
  denierToCount,
  findDuplicateEntry,
  FIXED_BILLING_GST_PCT,
  formatCurrencyLakhs,
  formatFinalYarnRemark,
  formatInwardProductName,
  formatPackageLabel,
  generateNextLotNo,
  generateNextMonthlyBillNo,
  getCombinedPolyCottonWeight,
  getEffectiveMachineAllocations,
  normalizeExpenseOwner,
  prepareExpenditurePdfReport,
  getMachineAllottedSpindles,
  getMachineFloorDependencyInfo,
  getMachineFreeSpindles,
  getMonthlyBillableQualities,
  getPackageUnit,
  getPartyAvailableInwardStock,
  resolveBilledByPartyName,
  getPartyDeliveryCompletionStatus,
  getPartyMonthlyBillingSummary,
  getPartyStockByDenierAndCount,
  getPendingBillParties,
  getReconciliationParties,
  getUnbilledDispatchChallans,
  getVisibleBills,
  getVisibleEntries,
  getVisibleParties,
  machineHasParty,
  machineMatchesSearch,
  resolvePolyesterSubType,
  searchEntriesByChallan,
  sortPartiesByRecency,
  summarizeInwardByMaterial,
  syncPrimaryAssignmentFromAllocations,
  validateBilledByPartyDraft,
  validateDispatchAgainstInward,
  validateMachineAllocations,
} from './yarnMath';
import { SEED_BILLS, SEED_ENTRIES, SEED_MACHINES } from '../data/seedData';
import {
  EXPENSE_OWNER_PRESETS,
  UNASSIGNED_EXPENSE_OWNER,
  type Expenditure,
  type Machine,
  type MonthlyBill,
  type Party,
  type QualityCheck,
  type YarnEntry,
} from '../types/textile';

test('denier <-> cotton count Ne conversion uses exact 5315 constant', () => {
  // 40s cotton count ≈ 132.88 denier
  assert.equal(countToDenier(40), 132.88);
  // 150 denier polyester ≈ 35.43 Ne
  assert.equal(denierToCount(150), 35.43);
  assert.equal(countToDenier(0), 0);
  assert.equal(denierToCount(-10), 0);
});

test('combined twisted yarn calculates resultant denier, count, and proportional raw material weights', () => {
  // 1 ply 150D Polyester + 1 ply 40s Cotton (132.875D), 0% contraction, 1000 kg final weight
  const result = calculateCombinedYarnConversion({
    polyDenier: 150,
    polyPlies: 1,
    cottonCount: 40,
    cottonPlies: 1,
    twistContractionPct: 0,
    netWeightKg: 1000,
  });

  assert.equal(result.polyEffectiveDenier, 150);
  assert.equal(result.cottonEquivalentDenier, 132.88);
  assert.equal(result.resultantDenier, 282.88);
  assert.equal(result.resultantCount, 18.79);
  // Poly share: 150 / 282.875 = 53.03% -> 530.27 kg; Cotton share: 46.97% -> 469.73 kg
  assert.equal(result.polySharePct, 53.03);
  assert.equal(result.cottonSharePct, 46.97);
  assert.equal(result.polyWeightKg + result.cottonWeightKg, 1000);
  assert.equal(result.polyWeightKg, 530.27);
  assert.equal(result.cottonWeightKg, 469.73);
});

test('twist contraction increases resultant denier and lowers resultant cotton count', () => {
  const withoutTwist = calculateCombinedYarnConversion({
    polyDenier: 150,
    polyPlies: 1,
    cottonCount: 40,
    cottonPlies: 1,
    twistContractionPct: 0,
    netWeightKg: 500,
  });
  const withTwist = calculateCombinedYarnConversion({
    polyDenier: 150,
    polyPlies: 1,
    cottonCount: 40,
    cottonPlies: 1,
    twistContractionPct: 4,
    netWeightKg: 500,
  });

  assert.ok(withTwist.resultantDenier > withoutTwist.resultantDenier);
  assert.ok(withTwist.resultantCount < withoutTwist.resultantCount);
  assert.equal(withTwist.rawConsumptionTotalKg, 520);
});

test('computeEntryWeights attributes 100% weight for single raw yarn and splits combined yarn', () => {
  const polyRaw = computeEntryWeights({
    materialType: 'polyester',
    polyDenier: 150,
    polyPlies: 1,
    cottonCount: 0,
    cottonPlies: 0,
    twistContractionPct: 0,
    netWeightKg: 250,
  });
  assert.equal(polyRaw.polyWeightKg, 250);
  assert.equal(polyRaw.cottonWeightKg, 0);

  const cottonRaw = computeEntryWeights({
    materialType: 'cotton',
    polyDenier: 0,
    polyPlies: 0,
    cottonCount: 40,
    cottonPlies: 1,
    twistContractionPct: 0,
    netWeightKg: 320,
  });
  assert.equal(cottonRaw.polyWeightKg, 0);
  assert.equal(cottonRaw.cottonWeightKg, 320);
});

test('reconciliation strictly excludes pending/rejected entries and calculates Net Received & Balance Stock', () => {
  const parties: Party[] = [
    {
      id: 'p1',
      name: 'Global Fabrics',
      phone: '9825011111',
      openingStockPolyKg: 0,
      openingStockCottonKg: 0,
      creditDays: 30,
      lastActivityMs: 1000,
      createdBy: 'u1',
    },
  ];

  const entries: YarnEntry[] = [
    // Prior-period approved entries (before 2026-12-01) -> automatically form Opening Stock = 400 Poly + 333 Cotton = 733 kg
    {
      id: 'e0-poly',
      entryType: 'receive',
      partyId: 'p1',
      partyName: 'Global Fabrics',
      entryDate: '2026-11-25',
      challanNo: 'IN-NOV-1',
      barcode: 'TEX-NOV-001',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 0,
      cottonPlies: 0,
      twistContractionPct: 0,
      netWeightKg: 400,
      polyWeightKg: 400,
      cottonWeightKg: 0,
      bagsCount: 13,
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Operator',
      createdAtMs: 1000,
      updatedAtMs: 1000,
    },
    {
      id: 'e0-cotton',
      entryType: 'receive',
      partyId: 'p1',
      partyName: 'Global Fabrics',
      entryDate: '2026-11-25',
      challanNo: 'IN-NOV-2',
      barcode: 'TEX-NOV-002',
      materialType: 'cotton',
      productName: '40s Cotton Raw',
      polyDenier: 0,
      polyPlies: 0,
      cottonCount: 40,
      cottonPlies: 1,
      twistContractionPct: 0,
      netWeightKg: 333,
      polyWeightKg: 0,
      cottonWeightKg: 333,
      bagsCount: 7,
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Operator',
      createdAtMs: 1050,
      updatedAtMs: 1050,
    },
    {
      id: 'e1',
      entryType: 'receive',
      partyId: 'p1',
      partyName: 'Global Fabrics',
      entryDate: '2026-12-02',
      challanNo: 'CH-1',
      barcode: 'TEX-001',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 0,
      cottonPlies: 0,
      twistContractionPct: 0,
      netWeightKg: 2976,
      polyWeightKg: 2976,
      cottonWeightKg: 0,
      bagsCount: 60,
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Operator',
      createdAtMs: 2000,
      updatedAtMs: 2000,
    },
    {
      id: 'e2',
      entryType: 'return',
      partyId: 'p1',
      partyName: 'Global Fabrics',
      entryDate: '2026-12-04',
      challanNo: 'RT-1',
      barcode: 'TEX-002',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 0,
      cottonPlies: 0,
      twistContractionPct: 0,
      netWeightKg: 275,
      polyWeightKg: 275,
      cottonWeightKg: 0,
      bagsCount: 5,
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Operator',
      createdAtMs: 3000,
      updatedAtMs: 3000,
    },
    {
      id: 'e3',
      entryType: 'dispatch',
      partyId: 'p1',
      partyName: 'Global Fabrics',
      entryDate: '2026-12-06',
      challanNo: 'DS-1',
      barcode: 'TEX-003',
      materialType: 'combined',
      productName: '150D Poly + 40s Cotton Twisted',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 40,
      cottonPlies: 1,
      twistContractionPct: 0,
      netWeightKg: 3454,
      polyWeightKg: 1831.55,
      cottonWeightKg: 1622.45,
      bagsCount: 70,
      ratePerKg: 65,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Operator',
      createdAtMs: 4000,
      updatedAtMs: 4000,
    },
    // Pending entry must NOT impact reconciliation!
    {
      id: 'e4',
      entryType: 'receive',
      partyId: 'p1',
      partyName: 'Global Fabrics',
      entryDate: '2026-12-07',
      challanNo: 'CH-2',
      barcode: 'TEX-004',
      materialType: 'cotton',
      productName: '40s Cotton Raw',
      polyDenier: 0,
      polyPlies: 0,
      cottonCount: 40,
      cottonPlies: 1,
      twistContractionPct: 0,
      netWeightKg: 999,
      polyWeightKg: 0,
      cottonWeightKg: 999,
      bagsCount: 20,
      ratePerKg: 0,
      status: 'pending',
      createdBy: 'u1',
      createdByName: 'Operator',
      createdAtMs: 5000,
      updatedAtMs: 5000,
    },
  ];

  const report = buildReconciliation(parties, entries, '2026-12-01', '2026-12-08', 'all');
  assert.equal(report.rows.length, 1);
  const row = report.rows[0];
  assert.equal(row.openingStockKg, 733);
  assert.equal(row.receiveKg, 2976);
  assert.equal(row.returnKg, 275);
  assert.equal(row.netReceivedKg, 3434);
  assert.equal(row.dispatchKg, 3454);
  assert.equal(row.balanceStockKg, -20);
  assert.equal(row.pendingEntriesCount, 1);

  // Check Polyester proportion scope
  const polyReport = buildReconciliation(parties, entries, '2026-12-01', '2026-12-08', 'polyester');
  assert.equal(polyReport.rows[0].dispatchKg, 1831.55);
  assert.equal(polyReport.rows[0].balanceStockKg, 1269.45);
});

test('sortPartiesByRecency puts the most recently active party at index 0', () => {
  const parties: Party[] = [
    { id: 'p1', name: 'Alpha', phone: '1', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 15, lastActivityMs: 100, createdBy: 'u1' },
    { id: 'p2', name: 'Beta', phone: '2', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 15, lastActivityMs: 50, createdBy: 'u1' },
  ];
  const entries: YarnEntry[] = [
    {
      id: 'e1', entryType: 'receive', partyId: 'p2', partyName: 'Beta', entryDate: '2026-12-08',
      challanNo: 'C1', barcode: 'B1', materialType: 'polyester', productName: 'Poly',
      polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0, twistContractionPct: 0,
      netWeightKg: 100, polyWeightKg: 100, cottonWeightKg: 0, bagsCount: 2, ratePerKg: 0,
      status: 'pending', createdBy: 'u1', createdByName: 'Op', createdAtMs: 500, updatedAtMs: 500,
    },
  ];

  const sorted = sortPartiesByRecency(parties, entries);
  assert.equal(sorted[0].id, 'p2');
  assert.equal(sorted[1].id, 'p1');
});

test('payment alerts detect overdue and upcoming deadlines within 5 days', () => {
  const parties: Party[] = [
    { id: 'p1', name: 'Amoba Textile', phone: '9825000001', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: 1, createdBy: 'u1' },
  ];
  const bills: MonthlyBill[] = [
    {
      id: 'b1', billNo: 'INV-1', partyId: 'p1', partyName: 'Amoba Textile', billingMonth: '2026-11',
      totalDispatchKg: 1000, subtotalInr: 65000, gstPct: 5, totalAmountInr: 68250, paidAmountInr: 0,
      issueDate: '2026-11-01', dueDate: '2026-12-03', paymentStatus: 'pending', createdBy: 'u1',
    },
    {
      id: 'b2', billNo: 'INV-2', partyId: 'p1', partyName: 'Amoba Textile', billingMonth: '2026-12',
      totalDispatchKg: 500, subtotalInr: 30000, gstPct: 5, totalAmountInr: 31500, paidAmountInr: 0,
      issueDate: '2026-12-01', dueDate: '2026-12-11', paymentStatus: 'pending', createdBy: 'u1',
    },
    {
      id: 'b3', billNo: 'INV-3', partyId: 'p1', partyName: 'Amoba Textile', billingMonth: '2026-10',
      totalDispatchKg: 500, subtotalInr: 30000, gstPct: 5, totalAmountInr: 31500, paidAmountInr: 31500,
      issueDate: '2026-10-01', dueDate: '2026-11-01', paymentStatus: 'paid', createdBy: 'u1',
    },
  ];

  const alerts = computePaymentAlerts(bills, parties, '2026-12-08');
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].billNo, 'INV-1');
  assert.equal(alerts[0].severity, 'overdue');
  assert.equal(alerts[1].billNo, 'INV-2');
  assert.equal(alerts[1].severity, 'upcoming');

  const analytics = computeDashboardAnalytics(parties, [], bills, '2026-12-01', '2026-12-08', '2026-12-08');
  assert.equal(analytics.overdueInr, 68250);
  assert.equal(analytics.totalReceivablesInr, 99750);
});

test('getPackageUnit maps polyester to cartons and cotton to bags', () => {
  assert.equal(getPackageUnit('polyester'), 'cartons');
  assert.equal(getPackageUnit('cotton'), 'bags');
  assert.equal(getPackageUnit('combined'), 'bags');
  assert.equal(formatPackageLabel(12, 'polyester'), '12 cartons');
  assert.equal(formatPackageLabel(1, 'polyester'), '1 carton');
  assert.equal(formatPackageLabel(8, 'cotton'), '8 bags');
  assert.equal(formatPackageLabel(1, 'cotton'), '1 bag');
});

test('findDuplicateEntry identifies challan, barcode, and exact-data duplicates while ignoring empty barcodes and rejected entries', () => {
  const existing: YarnEntry[] = [
    {
      id: 'e-1',
      entryType: 'receive',
      partyId: 'p1',
      partyName: 'Amoba Textile',
      entryDate: '2026-12-01',
      challanNo: 'IN-2601',
      barcode: 'TEX-IN-2601',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 0,
      cottonPlies: 0,
      twistContractionPct: 0,
      netWeightKg: 650,
      polyWeightKg: 650,
      cottonWeightKg: 0,
      bagsCount: 22,
      packageUnit: 'cartons',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 1000,
      updatedAtMs: 1000,
    },
    {
      id: 'e-2',
      entryType: 'receive',
      partyId: 'p1',
      partyName: 'Amoba Textile',
      entryDate: '2026-12-02',
      challanNo: 'IN-2602',
      barcode: '',
      materialType: 'cotton',
      productName: '40s Cotton Raw',
      polyDenier: 0,
      polyPlies: 0,
      cottonCount: 40,
      cottonPlies: 1,
      twistContractionPct: 0,
      netWeightKg: 500,
      polyWeightKg: 0,
      cottonWeightKg: 500,
      bagsCount: 10,
      packageUnit: 'bags',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 2000,
      updatedAtMs: 2000,
    },
    {
      id: 'e-rej',
      entryType: 'receive',
      partyId: 'p1',
      partyName: 'Amoba Textile',
      entryDate: '2026-12-05',
      challanNo: 'IN-REJ',
      barcode: 'TEX-REJ',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 0,
      cottonPlies: 0,
      twistContractionPct: 0,
      netWeightKg: 300,
      polyWeightKg: 300,
      cottonWeightKg: 0,
      bagsCount: 10,
      packageUnit: 'cartons',
      ratePerKg: 0,
      status: 'rejected',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 3000,
      updatedAtMs: 3000,
    },
  ];

  // 1. Challan match (case-insensitive)
  const challanDup = findDuplicateEntry(
    {
      partyId: 'p1',
      entryType: 'receive',
      entryDate: '2026-12-08',
      challanNo: 'in-2601',
      barcode: '',
      materialType: 'polyester',
      polyDenier: 150,
      cottonCount: 0,
      netWeightKg: 900,
    },
    existing
  );
  assert.equal(challanDup?.matchReason, 'challan');
  assert.equal(challanDup?.matchedEntryId, 'e-1');

  // 2. Exact data match even with a new challan and empty barcode
  const dataDup = findDuplicateEntry(
    {
      partyId: 'p1',
      entryType: 'receive',
      entryDate: '2026-12-02',
      challanNo: 'IN-NEW-99',
      barcode: '',
      materialType: 'cotton',
      polyDenier: 0,
      cottonCount: 40,
      netWeightKg: 500,
    },
    existing
  );
  assert.equal(dataDup?.matchReason, 'exact_data');
  assert.equal(dataDup?.matchedEntryId, 'e-2');

  // 3. Barcode match when non-empty
  const barcodeDup = findDuplicateEntry(
    {
      partyId: 'p2',
      entryType: 'dispatch',
      entryDate: '2026-12-08',
      challanNo: 'DS-999',
      barcode: 'tex-in-2601',
      materialType: 'combined',
      polyDenier: 150,
      cottonCount: 40,
      netWeightKg: 400,
    },
    existing
  );
  assert.equal(barcodeDup?.matchReason, 'barcode');
  assert.equal(barcodeDup?.matchedEntryId, 'e-1');

  // 4. Empty barcode does NOT collide with another empty barcode when data differs
  const cleanEntry = findDuplicateEntry(
    {
      partyId: 'p1',
      entryType: 'receive',
      entryDate: '2026-12-08',
      challanNo: 'IN-2699',
      barcode: '',
      materialType: 'cotton',
      polyDenier: 0,
      cottonCount: 40,
      netWeightKg: 750,
    },
    existing
  );
  assert.equal(cleanEntry, null);

  // 5. Rejected entries do not trigger duplicates
  const afterRejected = findDuplicateEntry(
    {
      partyId: 'p1',
      entryType: 'receive',
      entryDate: '2026-12-05',
      challanNo: 'IN-REJ',
      barcode: 'TEX-REJ',
      materialType: 'polyester',
      polyDenier: 150,
      cottonCount: 0,
      netWeightKg: 300,
    },
    existing
  );
  assert.equal(afterRejected, null);

  // 6. Cross-type duplicate (DISPATCH matching existing RECEIVE with same party + challan)
  const crossTypeDup = findDuplicateEntry(
    {
      partyId: 'p1',
      entryType: 'dispatch',
      entryDate: '2026-12-01',
      challanNo: 'IN-2601',
      barcode: '',
      materialType: 'polyester',
      polyDenier: 150,
      cottonCount: 0,
      netWeightKg: 650,
    },
    existing
  );
  assert.equal(crossTypeDup?.matchReason, 'challan');
  assert.equal(crossTypeDup?.matchedEntryId, 'e-1');

  // 7. excludeEntryId prevents an entry from matching itself
  const selfExcluded = findDuplicateEntry(
    {
      partyId: 'p1',
      entryType: 'receive',
      entryDate: '2026-12-01',
      challanNo: 'IN-2601',
      barcode: 'TEX-IN-2601',
      materialType: 'polyester',
      polyDenier: 150,
      cottonCount: 0,
      netWeightKg: 650,
    },
    existing,
    'e-1'
  );
  assert.equal(selfExcluded, null);
});

test('formatFinalYarnRemark formats final yarn as Count / Denier', () => {
  assert.equal(formatFinalYarnRemark(40, 150), '40s / 150D');
  assert.equal(formatFinalYarnRemark(30, 100, 1, 1), '30s / 100D');
  assert.equal(formatFinalYarnRemark(40, 75, 1, 2), '40s / 2×75D');
  assert.equal(formatFinalYarnRemark(60, 75, 2, 1), '2×60s / 75D');
});

test('validateDispatchAgainstInward blocks dispatches exceeding available inward stock (including pending dispatches)', () => {
  const party: Party = {
    id: 'p-test',
    name: 'Amoba Textile',
    phone: '9825100101',
    openingStockPolyKg: 0,
    openingStockCottonKg: 0,
    creditDays: 30,
    lastActivityMs: 1000,
    createdBy: 'u1',
  };

  const entries: YarnEntry[] = [
    {
      id: 'in-nov-poly',
      entryType: 'receive',
      partyId: 'p-test',
      partyName: 'Amoba Textile',
      entryDate: '2026-11-25',
      challanNo: 'IN-NOV-P',
      barcode: '',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 0,
      cottonPlies: 0,
      twistContractionPct: 0,
      netWeightKg: 100,
      polyWeightKg: 100,
      cottonWeightKg: 0,
      bagsCount: 3,
      packageUnit: 'cartons',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 500,
      updatedAtMs: 500,
    },
    {
      id: 'in-nov-cot',
      entryType: 'receive',
      partyId: 'p-test',
      partyName: 'Amoba Textile',
      entryDate: '2026-11-25',
      challanNo: 'IN-NOV-C',
      barcode: '',
      materialType: 'cotton',
      productName: '40s Cotton Raw',
      polyDenier: 0,
      polyPlies: 0,
      cottonCount: 40,
      cottonPlies: 1,
      twistContractionPct: 0,
      netWeightKg: 100,
      polyWeightKg: 0,
      cottonWeightKg: 100,
      bagsCount: 2,
      packageUnit: 'bags',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 550,
      updatedAtMs: 550,
    },
    {
      id: 'in-1',
      entryType: 'receive',
      partyId: 'p-test',
      partyName: 'Amoba Textile',
      entryDate: '2026-12-01',
      challanNo: 'IN-1',
      barcode: '',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 0,
      cottonPlies: 0,
      twistContractionPct: 0,
      netWeightKg: 500,
      polyWeightKg: 500,
      cottonWeightKg: 0,
      bagsCount: 17,
      packageUnit: 'cartons',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 1000,
      updatedAtMs: 1000,
    },
    {
      id: 'ret-1',
      entryType: 'return',
      partyId: 'p-test',
      partyName: 'Amoba Textile',
      entryDate: '2026-12-02',
      challanNo: 'RT-1',
      barcode: '',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 0,
      cottonPlies: 0,
      twistContractionPct: 0,
      netWeightKg: 100,
      polyWeightKg: 100,
      cottonWeightKg: 0,
      bagsCount: 3,
      packageUnit: 'cartons',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 2000,
      updatedAtMs: 2000,
    },
    {
      id: 'ds-pending',
      entryType: 'dispatch',
      partyId: 'p-test',
      partyName: 'Amoba Textile',
      entryDate: '2026-12-03',
      challanNo: 'DS-1',
      barcode: '',
      materialType: 'combined',
      productName: '40s / 150D',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 40,
      cottonPlies: 1,
      twistContractionPct: 0,
      netWeightKg: 200,
      polyWeightKg: 106.05,
      cottonWeightKg: 93.95,
      bagsCount: 4,
      packageUnit: 'bags',
      ratePerKg: 0,
      status: 'pending',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 3000,
      updatedAtMs: 3000,
    },
  ];

  // Opening 200 + Receive 500 - Return 100 = 600 kg approved available; 200 kg pending dispatch => 400 kg effective remaining
  const stock = getPartyAvailableInwardStock(party, entries);
  assert.equal(stock.availableTotalKg, 600);
  assert.equal(stock.pendingDispatchTotalKg, 200);
  assert.equal(stock.effectiveAvailableKg, 400);

  // Allowed within remaining effective stock
  assert.equal(validateDispatchAgainstInward(party, entries, 400).allowed, true);
  // Blocked when exceeding remaining stock after pending dispatches
  const blockedByPending = validateDispatchAgainstInward(party, entries, 450);
  assert.equal(blockedByPending.allowed, false);
  assert.match(blockedByPending.messageEn, /exceeds remaining inward stock/i);
  // Blocked when exceeding total approved inward stock
  const blockedByTotal = validateDispatchAgainstInward(party, entries, 650);
  assert.equal(blockedByTotal.allowed, false);
  assert.match(blockedByTotal.messageEn, /cannot be more than available inward stock/i);
  // Approval check excludes the entry itself and checks against approved balance (600 >= 200)
  const approvalCheck = validateDispatchAgainstInward(party, entries, 200, {
    excludeEntryId: 'ds-pending',
    includePendingDispatches: false,
  });
  assert.equal(approvalCheck.allowed, true);
});

test('validateDispatchAgainstInward checks individual Polyester (by Denier) and Cotton (by Count) stock before dispatch', () => {
  const party: Party = {
    id: 'p-spec',
    name: 'Amoba Textile',
    phone: '9825100101',
    openingStockPolyKg: 0,
    openingStockCottonKg: 0,
    creditDays: 30,
    lastActivityMs: 1000,
    createdBy: 'u1',
  };

  const entries: YarnEntry[] = [
    // Approved 150D Polyester: 1000 kg
    {
      id: 'in-p150',
      entryType: 'receive',
      partyId: 'p-spec',
      partyName: 'Amoba Textile',
      entryDate: '2026-12-01',
      challanNo: 'IN-150',
      barcode: '',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 0,
      cottonPlies: 0,
      twistContractionPct: 0,
      netWeightKg: 1000,
      polyWeightKg: 1000,
      cottonWeightKg: 0,
      bagsCount: 33,
      packageUnit: 'cartons',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 1000,
      updatedAtMs: 1000,
    },
    // Approved 40s Cotton: 200 kg (notice: total stock is 1200 kg, but 40s Cotton is only 200 kg!)
    {
      id: 'in-c40',
      entryType: 'receive',
      partyId: 'p-spec',
      partyName: 'Amoba Textile',
      entryDate: '2026-12-02',
      challanNo: 'IN-40',
      barcode: '',
      materialType: 'cotton',
      productName: '40s Cotton Raw',
      polyDenier: 0,
      polyPlies: 0,
      cottonCount: 40,
      cottonPlies: 1,
      twistContractionPct: 0,
      netWeightKg: 200,
      polyWeightKg: 0,
      cottonWeightKg: 200,
      bagsCount: 4,
      packageUnit: 'bags',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 2000,
      updatedAtMs: 2000,
    },
  ];

  // 1. Inspect buckets
  const summary = getPartyStockByDenierAndCount(party, entries, { polyDenier: 150, cottonCount: 40 });
  assert.equal(summary.selectedPoly.approvedKg, 1000);
  assert.equal(summary.selectedCotton.approvedKg, 200);

  // 2. Dispatch 600 kg of 40s/150D requires ~318.16 kg Poly (OK) and ~281.84 kg Cotton (EXCEEDS 200 kg!)
  // Even though total 600 kg <= 1200 kg, individual 40s Cotton check MUST block it!
  const cottonShort = validateDispatchAgainstInward(party, entries, 600, {
    polyDenier: 150,
    polyWeightKg: 318.16,
    cottonCount: 40,
    cottonWeightKg: 281.84,
  });
  assert.equal(cottonShort.allowed, false);
  assert.equal(cottonShort.polyAllowed, true);
  assert.equal(cottonShort.cottonAllowed, false);
  assert.match(cottonShort.messageEn, /Cotton 40s/i);

  // 3. Dispatch 100 kg of 30s/100D (wrong denier & wrong count — 0 kg in stock!) MUST block both fibers!
  const wrongSpec = validateDispatchAgainstInward(party, entries, 100, {
    polyDenier: 100,
    polyWeightKg: 36.08,
    cottonCount: 30,
    cottonWeightKg: 63.92,
  });
  assert.equal(wrongSpec.allowed, false);
  assert.equal(wrongSpec.polyAllowed, false);
  assert.equal(wrongSpec.cottonAllowed, false);
  assert.match(wrongSpec.messageEn, /Polyester 100D/i);
  assert.match(wrongSpec.messageEn, /Cotton 30s/i);

  // 4. Dispatch 400 kg of 40s/150D (Poly 212.11 kg <= 1000, Cotton 187.89 kg <= 200) -> ALLOWED!
  const validSpec = validateDispatchAgainstInward(party, entries, 400, {
    polyDenier: 150,
    polyWeightKg: 212.11,
    cottonCount: 40,
    cottonWeightKg: 187.89,
  });
  assert.equal(validSpec.allowed, true);
  assert.equal(validSpec.polyAllowed, true);
  assert.equal(validSpec.cottonAllowed, true);
});

test('getPartyStockByDenierAndCount isolates selected party stock and prevents phantom positive stock when opening stock is consumed by another spec', () => {
  const shakeel: Party = {
    id: 'p-shakeel',
    name: 'Shakeel A Textile',
    phone: '9825100110',
    openingStockPolyKg: 0,
    openingStockCottonKg: 0,
    creditDays: 30,
    lastActivityMs: 1000,
    createdBy: 'u1',
  };

  const entries: YarnEntry[] = [
    // Another party with huge stock — MUST NEVER affect Shakeel's stock
    {
      id: 'other-1',
      entryType: 'receive',
      partyId: 'p-other',
      partyName: 'Other Mill Party',
      entryDate: '2026-12-01',
      challanNo: 'IN-999',
      barcode: '',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 0,
      cottonPlies: 0,
      twistContractionPct: 0,
      netWeightKg: 50000,
      polyWeightKg: 50000,
      cottonWeightKg: 0,
      bagsCount: 1600,
      packageUnit: 'cartons',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 1000,
      updatedAtMs: 1000,
    },
    // Shakeel prior November receives: 4521 kg 150D Poly + 3900 kg 40s Cotton
    {
      id: 's-nov-p',
      entryType: 'receive',
      partyId: 'p-shakeel',
      partyName: 'Shakeel A Textile',
      entryDate: '2026-11-25',
      challanNo: 'IN-NOV-SHP',
      barcode: '',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 0,
      cottonPlies: 0,
      twistContractionPct: 0,
      netWeightKg: 4521,
      polyWeightKg: 4521,
      cottonWeightKg: 0,
      bagsCount: 151,
      packageUnit: 'cartons',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 900,
      updatedAtMs: 900,
    },
    {
      id: 's-nov-c',
      entryType: 'receive',
      partyId: 'p-shakeel',
      partyName: 'Shakeel A Textile',
      entryDate: '2026-11-25',
      challanNo: 'IN-NOV-SHC',
      barcode: '',
      materialType: 'cotton',
      productName: '40s Cotton Raw',
      polyDenier: 0,
      polyPlies: 0,
      cottonCount: 40,
      cottonPlies: 1,
      twistContractionPct: 0,
      netWeightKg: 3900,
      polyWeightKg: 0,
      cottonWeightKg: 3900,
      bagsCount: 78,
      packageUnit: 'bags',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 950,
      updatedAtMs: 950,
    },
    // Shakeel receives 150D Poly (2391), returns 150D Poly (4441.26), and dispatches 2x75D (4214.58 Poly + 3733.42 Cotton)
    // Net Shakeel Poly = 4521 + 2391 - 4441.26 - 4214.58 = -1743.84 kg (NEGATIVE!)
    {
      id: 's-1',
      entryType: 'receive',
      partyId: 'p-shakeel',
      partyName: 'Shakeel A Textile',
      entryDate: '2026-12-01',
      challanNo: 'IN-2625',
      barcode: '',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 0,
      cottonPlies: 0,
      twistContractionPct: 0,
      netWeightKg: 2391,
      polyWeightKg: 2391,
      cottonWeightKg: 0,
      bagsCount: 80,
      packageUnit: 'cartons',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 1100,
      updatedAtMs: 1100,
    },
    {
      id: 's-2',
      entryType: 'return',
      partyId: 'p-shakeel',
      partyName: 'Shakeel A Textile',
      entryDate: '2026-12-04',
      challanNo: 'RT-303',
      barcode: '',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      polyDenier: 150,
      polyPlies: 1,
      cottonCount: 0,
      cottonPlies: 0,
      twistContractionPct: 0,
      netWeightKg: 4441.26,
      polyWeightKg: 4441.26,
      cottonWeightKg: 0,
      bagsCount: 148,
      packageUnit: 'cartons',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 1200,
      updatedAtMs: 1200,
    },
    {
      id: 's-3',
      entryType: 'dispatch',
      partyId: 'p-shakeel',
      partyName: 'Shakeel A Textile',
      entryDate: '2026-12-07',
      challanNo: 'DS-9009',
      barcode: '',
      materialType: 'combined',
      productName: '40s / 2×75D',
      polyDenier: 75,
      polyPlies: 2,
      cottonCount: 40,
      cottonPlies: 1,
      twistContractionPct: 0,
      netWeightKg: 7948,
      polyWeightKg: 4214.58,
      cottonWeightKg: 3733.42,
      bagsCount: 159,
      packageUnit: 'bags',
      ratePerKg: 0,
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Op',
      createdAtMs: 1300,
      updatedAtMs: 1300,
    },
  ];

  const summary = getPartyStockByDenierAndCount(shakeel, entries, { polyDenier: 150, cottonCount: 40 });
  // Shakeel's net Poly is -1743.84 kg, so 150D MUST NOT show bogus positive stock!
  assert.ok(summary.selectedPoly.effectiveAvailableKg <= 0);
  assert.equal(summary.polyByDenier.filter((b) => b.effectiveAvailableKg > 0).length, 0);

  const check = validateDispatchAgainstInward(shakeel, entries, 100, {
    polyDenier: 150,
    polyWeightKg: 53.03,
    cottonCount: 40,
    cottonWeightKg: 46.97,
  });
  assert.equal(check.allowed, false);
  assert.equal(check.polyAllowed, false);
});

test('getPartyDeliveryCompletionStatus hides completed parties from Reconciliation after 1 month (30 days)', () => {
  const completedOldParty: Party = {
    id: 'p-old-done',
    name: 'Shree Ganesh Weaving',
    phone: '9825100199',
    openingStockPolyKg: 0,
    openingStockCottonKg: 0,
    creditDays: 30,
    lastActivityMs: 1000,
    createdBy: 'u1',
  };
  const completedRecentParty: Party = {
    id: 'p-recent-done',
    name: 'Recent Completed Mills',
    phone: '9825100198',
    openingStockPolyKg: 0,
    openingStockCottonKg: 0,
    creditDays: 30,
    lastActivityMs: 2000,
    createdBy: 'u1',
  };
  const brandNewParty: Party = {
    id: 'p-brand-new',
    name: 'Fresh Client Textile',
    phone: '9825100197',
    openingStockPolyKg: 0,
    openingStockCottonKg: 0,
    creditDays: 30,
    lastActivityMs: 3000,
    createdBy: 'u1',
  };

  // For 1000 kg of 40s / 150D combined dispatch: Poly = 530.27 kg, Cotton = 469.73 kg
  const entries: YarnEntry[] = [
    // Completed 44 days ago (2026-10-25 vs 2026-12-08)
    {
      id: 'old-in-p', entryType: 'receive', partyId: 'p-old-done', partyName: 'Shree Ganesh Weaving',
      entryDate: '2026-10-10', challanNo: 'IN-O1', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 530.27, polyWeightKg: 530.27, cottonWeightKg: 0,
      bagsCount: 18, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 100, updatedAtMs: 100,
    },
    {
      id: 'old-in-c', entryType: 'receive', partyId: 'p-old-done', partyName: 'Shree Ganesh Weaving',
      entryDate: '2026-10-12', challanNo: 'IN-O2', barcode: '', materialType: 'cotton',
      productName: '40s Cotton Raw', polyDenier: 0, polyPlies: 0, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 469.73, polyWeightKg: 0, cottonWeightKg: 469.73,
      bagsCount: 10, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 110, updatedAtMs: 110,
    },
    {
      id: 'old-ds', entryType: 'dispatch', partyId: 'p-old-done', partyName: 'Shree Ganesh Weaving',
      entryDate: '2026-10-25', challanNo: 'DS-O1', barcode: '', materialType: 'combined',
      productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 1000, polyWeightKg: 530.27, cottonWeightKg: 469.73,
      bagsCount: 20, ratePerKg: 64, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 120, updatedAtMs: 120,
    },
    // Completed 15 days ago (2026-11-23 vs 2026-12-08) -> still shown in Reconciliation
    {
      id: 'rec-in-p', entryType: 'receive', partyId: 'p-recent-done', partyName: 'Recent Completed Mills',
      entryDate: '2026-11-15', challanNo: 'IN-R1', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 530.27, polyWeightKg: 530.27, cottonWeightKg: 0,
      bagsCount: 18, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 200, updatedAtMs: 200,
    },
    {
      id: 'rec-in-c', entryType: 'receive', partyId: 'p-recent-done', partyName: 'Recent Completed Mills',
      entryDate: '2026-11-16', challanNo: 'IN-R2', barcode: '', materialType: 'cotton',
      productName: '40s Cotton Raw', polyDenier: 0, polyPlies: 0, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 469.73, polyWeightKg: 0, cottonWeightKg: 469.73,
      bagsCount: 10, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 210, updatedAtMs: 210,
    },
    {
      id: 'rec-ds', entryType: 'dispatch', partyId: 'p-recent-done', partyName: 'Recent Completed Mills',
      entryDate: '2026-11-23', challanNo: 'DS-R1', barcode: '', materialType: 'combined',
      productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 1000, polyWeightKg: 530.27, cottonWeightKg: 469.73,
      bagsCount: 20, ratePerKg: 64, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 220, updatedAtMs: 220,
    },
  ];

  const oldStatus = getPartyDeliveryCompletionStatus(completedOldParty, entries, '2026-12-08');
  assert.equal(oldStatus.isDeliveryCompleted, true);
  assert.equal(oldStatus.completedDate, '2026-10-25');
  assert.equal(oldStatus.daysSinceCompletion, 44);
  assert.equal(oldStatus.hiddenInReconciliationAfterOneMonth, true);

  const recentStatus = getPartyDeliveryCompletionStatus(completedRecentParty, entries, '2026-12-08');
  assert.equal(recentStatus.isDeliveryCompleted, true);
  assert.equal(recentStatus.daysSinceCompletion, 15);
  assert.equal(recentStatus.daysRemainingUntilHide, 15);
  assert.equal(recentStatus.hiddenInReconciliationAfterOneMonth, false);

  const newStatus = getPartyDeliveryCompletionStatus(brandNewParty, entries, '2026-12-08');
  assert.equal(newStatus.isDeliveryCompleted, false);
  assert.equal(newStatus.hiddenInReconciliationAfterOneMonth, false);

  const reconParties = getReconciliationParties(
    [completedOldParty, completedRecentParty, brandNewParty],
    entries,
    '2026-12-08'
  );
  assert.deepEqual(
    reconParties.map((p) => p.id),
    ['p-recent-done', 'p-brand-new']
  );
});

test('Veto Hide excludes parties from Operations & Reconciliation while Dashboard & Billing keep full actual data', () => {
  const parties: Party[] = [
    { id: 'p-vis', name: 'Visible Mill', phone: '9825100101', openingStockPolyKg: 500, openingStockCottonKg: 500, creditDays: 30, lastActivityMs: 2000, createdBy: 'u1' },
    { id: 'p-veto', name: 'Hidden Veto Mill', phone: '9825100102', openingStockPolyKg: 800, openingStockCottonKg: 700, creditDays: 30, lastActivityMs: 1000, createdBy: 'u1', vetoHidden: true, vetoReason: 'Account closed by Admin' },
  ];
  const entries: YarnEntry[] = [
    {
      id: 'e-vis', entryType: 'receive', partyId: 'p-vis', partyName: 'Visible Mill', entryDate: '2026-12-02',
      challanNo: 'IN-1', barcode: '', materialType: 'polyester', productName: '150D Polyester Raw',
      polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0, twistContractionPct: 0,
      netWeightKg: 200, polyWeightKg: 200, cottonWeightKg: 0, bagsCount: 7, ratePerKg: 0,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 1000, updatedAtMs: 1000,
    },
    {
      id: 'e-veto', entryType: 'receive', partyId: 'p-veto', partyName: 'Hidden Veto Mill', entryDate: '2026-12-02',
      challanNo: 'IN-2', barcode: '', materialType: 'polyester', productName: '150D Polyester Raw',
      polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0, twistContractionPct: 0,
      netWeightKg: 400, polyWeightKg: 400, cottonWeightKg: 0, bagsCount: 13, ratePerKg: 0,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 1000, updatedAtMs: 1000,
    },
  ];
  const bills: MonthlyBill[] = [
    { id: 'b-vis', billNo: 'STX-1', partyId: 'p-vis', partyName: 'Visible Mill', billingMonth: '2026-12', totalDispatchKg: 100, subtotalInr: 6400, gstPct: 5, totalAmountInr: 6720, paidAmountInr: 0, issueDate: '2026-12-01', dueDate: '2026-12-10', paymentStatus: 'pending', createdBy: 'u1' },
    { id: 'b-veto', billNo: 'STX-2', partyId: 'p-veto', partyName: 'Hidden Veto Mill', billingMonth: '2026-12', totalDispatchKg: 300, subtotalInr: 19200, gstPct: 5, totalAmountInr: 20160, paidAmountInr: 0, issueDate: '2026-12-01', dueDate: '2026-12-05', paymentStatus: 'pending', createdBy: 'u1' },
  ];

  // Operational & Reconciliation views exclude Veto Hidden parties
  assert.deepEqual(getVisibleParties(parties).map((p) => p.id), ['p-vis']);
  assert.deepEqual(getVisibleEntries(entries, parties).map((e) => e.id), ['e-vis']);
  assert.deepEqual(getVisibleBills(bills, parties).map((b) => b.id), ['b-vis']);
  assert.deepEqual(getReconciliationParties(parties, entries, '2026-12-08').map((p) => p.id), ['p-vis']);

  // Dashboard & Billing receive actual full data (including Veto Hidden parties)
  const actualDashboard = computeDashboardAnalytics(parties, entries, bills, '2026-12-01', '2026-12-08', '2026-12-08');
  assert.equal(actualDashboard.totalReceiveKg, 600);
  assert.equal(actualDashboard.totalReceivablesInr, 26880);
  assert.equal(actualDashboard.overdueInr, 20160);

  const actualAlerts = computePaymentAlerts(bills, parties, '2026-12-08');
  assert.equal(actualAlerts.length, 2);
  assert.equal(actualAlerts.some((a) => a.partyId === 'p-veto'), true);
});

test('checkPartyCanBeHidden enforces All Delivery Done check (0 kg poly, 0 kg cotton, 0 pending)', () => {
  const activeParty: Party = {
    id: 'p-act',
    name: 'Active Yarn Mills',
    phone: '9825100111',
    openingStockPolyKg: 0,
    openingStockCottonKg: 0,
    creditDays: 30,
    lastActivityMs: 1000,
    createdBy: 'u1',
  };
  const settledParty: Party = {
    id: 'p-done',
    name: 'Settled Yarn Mills',
    phone: '9825100112',
    openingStockPolyKg: 0,
    openingStockCottonKg: 0,
    creditDays: 30,
    lastActivityMs: 1000,
    createdBy: 'u1',
  };

  const settledEntries: YarnEntry[] = [
    {
      id: 'act-1', entryType: 'receive', partyId: 'p-act', partyName: 'Active Yarn Mills',
      entryDate: '2026-12-01', challanNo: 'IN-ACT-1', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 500, polyWeightKg: 500, cottonWeightKg: 0,
      bagsCount: 17, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 90, updatedAtMs: 90,
    },
    {
      id: 's-1', entryType: 'receive', partyId: 'p-done', partyName: 'Settled Yarn Mills',
      entryDate: '2026-12-01', challanNo: 'IN-8001', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 530.27, polyWeightKg: 530.27, cottonWeightKg: 0,
      bagsCount: 18, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 100, updatedAtMs: 100,
    },
    {
      id: 's-2', entryType: 'receive', partyId: 'p-done', partyName: 'Settled Yarn Mills',
      entryDate: '2026-12-01', challanNo: 'IN-8002', barcode: '', materialType: 'cotton',
      productName: '40s Cotton Raw', polyDenier: 0, polyPlies: 0, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 469.73, polyWeightKg: 0, cottonWeightKg: 469.73,
      bagsCount: 9, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 110, updatedAtMs: 110,
    },
    {
      id: 's-3', entryType: 'dispatch', partyId: 'p-done', partyName: 'Settled Yarn Mills',
      entryDate: '2026-12-02', challanNo: 'DS-8003', barcode: '', materialType: 'combined',
      productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 1000, polyWeightKg: 530.27, cottonWeightKg: 469.73,
      bagsCount: 20, ratePerKg: 64, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 120, updatedAtMs: 120,
    },
  ];

  // Active party has remaining balance -> cannot hide
  const blockedBalance = checkPartyCanBeHidden(activeParty, settledEntries);
  assert.equal(blockedBalance.canHide, false);
  assert.equal(blockedBalance.allDeliveryDone, false);
  assert.equal(blockedBalance.polySettled, false);

  // Settled party with 0 kg poly, 0 kg cotton, 0 pending -> can hide
  const passed = checkPartyCanBeHidden(settledParty, settledEntries);
  assert.equal(passed.canHide, true);
  assert.equal(passed.allDeliveryDone, true);
  assert.equal(passed.noPendingEntries, true);

  // Adding a pending entry blocks hiding even if approved balance is 0
  const withPending: YarnEntry[] = [
    ...settledEntries,
    {
      id: 's-pend', entryType: 'receive', partyId: 'p-done', partyName: 'Settled Yarn Mills',
      entryDate: '2026-12-03', challanNo: 'IN-8004', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 100, polyWeightKg: 100, cottonWeightKg: 0,
      bagsCount: 3, ratePerKg: 0, status: 'pending', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 130, updatedAtMs: 130,
    },
  ];
  const blockedPending = checkPartyCanBeHidden(settledParty, withPending);
  assert.equal(blockedPending.canHide, false);
  assert.equal(blockedPending.noPendingEntries, false);
  assert.equal(blockedPending.pendingCount, 1);
});

test('searchEntriesByChallan finds and ranks exact and partial challan matches case-insensitively', () => {
  const entries: YarnEntry[] = [
    {
      id: 'e1', entryType: 'receive', partyId: 'p1', partyName: 'Party A', entryDate: '2026-12-01',
      challanNo: 'IN-9012', barcode: '', materialType: 'polyester', productName: '150D Polyester Raw',
      polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0, twistContractionPct: 0,
      netWeightKg: 500, polyWeightKg: 500, cottonWeightKg: 0, bagsCount: 17, ratePerKg: 0,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 100, updatedAtMs: 100,
    },
    {
      id: 'e2', entryType: 'dispatch', partyId: 'p1', partyName: 'Party A', entryDate: '2026-12-03',
      challanNo: 'DS-901', barcode: '', materialType: 'combined', productName: '40s / 150D',
      polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 300, polyWeightKg: 159.08, cottonWeightKg: 140.92, bagsCount: 6, ratePerKg: 64,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 200, updatedAtMs: 200,
    },
    {
      id: 'e3', entryType: 'dispatch', partyId: 'p2', partyName: 'Party B', entryDate: '2026-12-04',
      challanNo: 'VETO-DS-901', barcode: '', materialType: 'combined', productName: '40s / 150D',
      polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 200, polyWeightKg: 106.05, cottonWeightKg: 93.95, bagsCount: 4, ratePerKg: 0,
      status: 'approved', isVetoEntry: true, createdBy: 'u1', createdByName: 'Admin', createdAtMs: 300, updatedAtMs: 300,
    },
  ];

  // Exact match ranks first before substring match
  const exact = searchEntriesByChallan(entries, 'ds-901');
  assert.deepEqual(exact.map((e) => e.id), ['e2', 'e3']);

  // Partial number matches all 3
  const partial = searchEntriesByChallan(entries, '901');
  assert.equal(partial.length, 3);

  // Non-matching challan returns empty
  assert.equal(searchEntriesByChallan(entries, 'ZZ-9999').length, 0);
});

test('buildReconciliation automatically computes Opening Stock and Closing Stock for any selected date window without fixed opening entries', () => {
  // Even if a legacy party record still carries non-zero fixed openingStockPolyKg / openingStockCottonKg,
  // automatic reconciliation MUST ignore fixed opening values and derive Opening & Closing strictly from approved entries.
  const parties: Party[] = [
    {
      id: 'p-auto',
      name: 'Auto Stock Mills',
      phone: '9825100999',
      openingStockPolyKg: 9999,
      openingStockCottonKg: 8888,
      creditDays: 30,
      lastActivityMs: 5000,
      createdBy: 'u1',
    },
  ];

  const entries: YarnEntry[] = [
    // Nov 2026 approved receives: 600 kg Poly + 400 kg Cotton = 1000 kg
    {
      id: 'a-nov-p', entryType: 'receive', partyId: 'p-auto', partyName: 'Auto Stock Mills',
      entryDate: '2026-11-20', challanNo: 'IN-N1', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 600, polyWeightKg: 600, cottonWeightKg: 0,
      bagsCount: 20, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 100, updatedAtMs: 100,
    },
    {
      id: 'a-nov-c', entryType: 'receive', partyId: 'p-auto', partyName: 'Auto Stock Mills',
      entryDate: '2026-11-25', challanNo: 'IN-N2', barcode: '', materialType: 'cotton',
      productName: '40s Cotton Raw', polyDenier: 0, polyPlies: 0, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 400, polyWeightKg: 0, cottonWeightKg: 400,
      bagsCount: 8, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 110, updatedAtMs: 110,
    },
    // Dec 2 receive: +500 kg Poly; Dec 3 return: -100 kg Poly; Dec 4 dispatch: -300 kg (159.08 Poly + 140.92 Cotton)
    {
      id: 'a-dec-in', entryType: 'receive', partyId: 'p-auto', partyName: 'Auto Stock Mills',
      entryDate: '2026-12-02', challanNo: 'IN-D1', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 500, polyWeightKg: 500, cottonWeightKg: 0,
      bagsCount: 17, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 200, updatedAtMs: 200,
    },
    {
      id: 'a-dec-ret', entryType: 'return', partyId: 'p-auto', partyName: 'Auto Stock Mills',
      entryDate: '2026-12-03', challanNo: 'RT-D1', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 100, polyWeightKg: 100, cottonWeightKg: 0,
      bagsCount: 3, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 210, updatedAtMs: 210,
    },
    {
      id: 'a-dec-ds1', entryType: 'dispatch', partyId: 'p-auto', partyName: 'Auto Stock Mills',
      entryDate: '2026-12-04', challanNo: 'DS-D1', barcode: '', materialType: 'combined',
      productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 300, polyWeightKg: 159.08, cottonWeightKg: 140.92,
      bagsCount: 6, ratePerKg: 64, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 220, updatedAtMs: 220,
    },
    // Dec 6 dispatch: -400 kg (212.11 Poly + 187.89 Cotton)
    {
      id: 'a-dec-ds2', entryType: 'dispatch', partyId: 'p-auto', partyName: 'Auto Stock Mills',
      entryDate: '2026-12-06', challanNo: 'DS-D2', barcode: '', materialType: 'combined',
      productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 400, polyWeightKg: 212.11, cottonWeightKg: 187.89,
      bagsCount: 8, ratePerKg: 64, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 300, updatedAtMs: 300,
    },
  ];

  // Window 1: Nov 1 -> Nov 30
  const nov = buildReconciliation(parties, entries, '2026-11-01', '2026-11-30', 'all');
  assert.equal(nov.rows[0].openingStockKg, 0);
  assert.equal(nov.rows[0].receiveKg, 1000);
  assert.equal(nov.rows[0].balanceStockKg, 1000);

  // Window 2: Dec 1 -> Dec 4 (Opening MUST equal Nov Closing = 1000)
  const decEarly = buildReconciliation(parties, entries, '2026-12-01', '2026-12-04', 'all');
  assert.equal(decEarly.rows[0].openingStockKg, nov.rows[0].balanceStockKg);
  assert.equal(decEarly.rows[0].receiveKg, 500);
  assert.equal(decEarly.rows[0].returnKg, 100);
  assert.equal(decEarly.rows[0].dispatchKg, 300);
  assert.equal(decEarly.rows[0].balanceStockKg, 1100);

  // Window 3: Dec 5 -> Dec 8 (Opening MUST equal Dec 1-4 Closing = 1100)
  const decLate = buildReconciliation(parties, entries, '2026-12-05', '2026-12-08', 'all');
  assert.equal(decLate.rows[0].openingStockKg, decEarly.rows[0].balanceStockKg);
  assert.equal(decLate.rows[0].receiveKg, 0);
  assert.equal(decLate.rows[0].dispatchKg, 400);
  assert.equal(decLate.rows[0].balanceStockKg, 700);

  // Full Dec Window: Dec 1 -> Dec 8 (Opening = 1000, Closing = 700)
  const decFull = buildReconciliation(parties, entries, '2026-12-01', '2026-12-08', 'all');
  assert.equal(decFull.rows[0].openingStockKg, 1000);
  assert.equal(decFull.rows[0].balanceStockKg, 700);

  // Reversed date order normalizes cleanly
  const reversed = buildReconciliation(parties, entries, '2026-12-08', '2026-12-01', 'all');
  assert.equal(reversed.fromDate, '2026-12-01');
  assert.equal(reversed.toDate, '2026-12-08');
  assert.equal(reversed.rows[0].openingStockKg, 1000);
  assert.equal(reversed.rows[0].balanceStockKg, 700);

  // Material-scoped rollovers (Polyester & Cotton) match across adjacent windows
  const novPoly = buildReconciliation(parties, entries, '2026-11-01', '2026-11-30', 'polyester');
  const decEarlyPoly = buildReconciliation(parties, entries, '2026-12-01', '2026-12-04', 'polyester');
  const decLatePoly = buildReconciliation(parties, entries, '2026-12-05', '2026-12-08', 'polyester');
  assert.equal(novPoly.rows[0].openingStockKg, 0);
  assert.equal(novPoly.rows[0].balanceStockKg, 600);
  assert.equal(decEarlyPoly.rows[0].openingStockKg, 600);
  assert.equal(decEarlyPoly.rows[0].balanceStockKg, 840.92);
  assert.equal(decLatePoly.rows[0].openingStockKg, decEarlyPoly.rows[0].balanceStockKg);
  assert.equal(decLatePoly.rows[0].balanceStockKg, 628.81);

  const novCotton = buildReconciliation(parties, entries, '2026-11-01', '2026-11-30', 'cotton');
  const decEarlyCotton = buildReconciliation(parties, entries, '2026-12-01', '2026-12-04', 'cotton');
  const decLateCotton = buildReconciliation(parties, entries, '2026-12-05', '2026-12-08', 'cotton');
  assert.equal(novCotton.rows[0].openingStockKg, 0);
  assert.equal(novCotton.rows[0].balanceStockKg, 400);
  assert.equal(decEarlyCotton.rows[0].openingStockKg, 400);
  assert.equal(decEarlyCotton.rows[0].balanceStockKg, 259.08);
  assert.equal(decLateCotton.rows[0].openingStockKg, decEarlyCotton.rows[0].balanceStockKg);
  assert.equal(decLateCotton.rows[0].balanceStockKg, 71.19);
});

test('buildPartyInwardOutwardSummary calculates Opening Balance, Inward, Dispatch (combined Poly + Cotton weight), and Closing Balance for any date window', () => {
  const parties: Party[] = [
    {
      id: 'p-io',
      name: 'Navkar Yarn Mills',
      phone: '9825100888',
      openingStockPolyKg: 0,
      openingStockCottonKg: 0,
      creditDays: 30,
      lastActivityMs: 5000,
      createdBy: 'u1',
    },
  ];

  const entries: YarnEntry[] = [
    // Prior approved receives (Nov 25): 700 Poly + 500 Cotton = 1200 kg
    {
      id: 'io-nov-p', entryType: 'receive', partyId: 'p-io', partyName: 'Navkar Yarn Mills',
      entryDate: '2026-11-25', challanNo: 'IN-N10', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 700, polyWeightKg: 700, cottonWeightKg: 0,
      bagsCount: 23, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 100, updatedAtMs: 100,
    },
    {
      id: 'io-nov-c', entryType: 'receive', partyId: 'p-io', partyName: 'Navkar Yarn Mills',
      entryDate: '2026-11-25', challanNo: 'IN-N11', barcode: '', materialType: 'cotton',
      productName: '40s Cotton Raw', polyDenier: 0, polyPlies: 0, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 500, polyWeightKg: 0, cottonWeightKg: 500,
      bagsCount: 10, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 110, updatedAtMs: 110,
    },
    // Dec 2 receive: +400 Poly; Dec 3 return: -50 Poly
    {
      id: 'io-dec-in', entryType: 'receive', partyId: 'p-io', partyName: 'Navkar Yarn Mills',
      entryDate: '2026-12-02', challanNo: 'IN-D10', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 400, polyWeightKg: 400, cottonWeightKg: 0,
      bagsCount: 13, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 200, updatedAtMs: 200,
    },
    {
      id: 'io-dec-ret', entryType: 'return', partyId: 'p-io', partyName: 'Navkar Yarn Mills',
      entryDate: '2026-12-03', challanNo: 'RT-D10', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 50, polyWeightKg: 50, cottonWeightKg: 0,
      bagsCount: 2, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 210, updatedAtMs: 210,
    },
    // Dec 4 dispatch with twist contraction: netWeightKg = 500, but Poly = 275.74 + Cotton = 244.26 => combined Poly+Cotton = 520.00 kg!
    {
      id: 'io-dec-ds1', entryType: 'dispatch', partyId: 'p-io', partyName: 'Navkar Yarn Mills',
      entryDate: '2026-12-04', challanNo: 'DS-D10', barcode: '', materialType: 'combined',
      productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 4, netWeightKg: 500, polyWeightKg: 275.74, cottonWeightKg: 244.26,
      bagsCount: 10, ratePerKg: 65, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 220, updatedAtMs: 220,
    },
    // Dec 6 dispatch: Poly = 159.08 + Cotton = 140.92 => combined = 300.00 kg
    {
      id: 'io-dec-ds2', entryType: 'dispatch', partyId: 'p-io', partyName: 'Navkar Yarn Mills',
      entryDate: '2026-12-06', challanNo: 'DS-D11', barcode: '', materialType: 'combined',
      productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 300, polyWeightKg: 159.08, cottonWeightKg: 140.92,
      bagsCount: 6, ratePerKg: 65, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 230, updatedAtMs: 230,
    },
    // Pending entry must be ignored
    {
      id: 'io-dec-pend', entryType: 'dispatch', partyId: 'p-io', partyName: 'Navkar Yarn Mills',
      entryDate: '2026-12-07', challanNo: 'DS-PEND', barcode: '', materialType: 'combined',
      productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 200, polyWeightKg: 106.05, cottonWeightKg: 93.95,
      bagsCount: 4, ratePerKg: 65, status: 'pending', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 240, updatedAtMs: 240,
    },
  ];

  // Explicit check: combined Poly + Cotton weight uses polyWeightKg + cottonWeightKg (520 kg, not 500 kg)
  assert.equal(getCombinedPolyCottonWeight(entries[4]), 520);

  // Window 1: Dec 1 -> Dec 4
  const w1 = buildPartyInwardOutwardSummary(parties, entries, '2026-12-01', '2026-12-04');
  assert.equal(w1.rows[0].openingBalanceKg, 1200);
  assert.equal(w1.rows[0].inwardReceiveKg, 400);
  assert.equal(w1.rows[0].inwardReturnKg, 50);
  assert.equal(w1.rows[0].inwardNetKg, 350);
  assert.equal(w1.rows[0].dispatchPolyKg, 275.74);
  assert.equal(w1.rows[0].dispatchCottonKg, 244.26);
  assert.equal(w1.rows[0].dispatchCombinedKg, 520);
  // Closing = 1200 + 350 - 520 = 1030
  assert.equal(w1.rows[0].closingBalanceKg, 1030);
  assert.equal(w1.rows[0].closingPolyKg, 774.26);
  assert.equal(w1.rows[0].closingCottonKg, 255.74);

  // Window 2: Dec 5 -> Dec 8 (Opening MUST equal Window 1 Closing = 1030)
  const w2 = buildPartyInwardOutwardSummary(parties, entries, '2026-12-05', '2026-12-08');
  assert.equal(w2.rows[0].openingBalanceKg, w1.rows[0].closingBalanceKg);
  assert.equal(w2.rows[0].inwardNetKg, 0);
  assert.equal(w2.rows[0].dispatchCombinedKg, 300);
  assert.equal(w2.rows[0].closingBalanceKg, 730);

  // Full Window: Dec 1 -> Dec 8
  const full = buildPartyInwardOutwardSummary(parties, entries, '2026-12-01', '2026-12-08');
  assert.equal(full.rows[0].openingBalanceKg, 1200);
  assert.equal(full.rows[0].inwardNetKg, 350);
  assert.equal(full.rows[0].dispatchCombinedKg, 820);
  assert.equal(full.rows[0].closingBalanceKg, 730);
  assert.equal(full.totals.dispatchCombinedKg, 820);
  assert.equal(full.totals.closingBalanceKg, 730);

  // Reversed dates normalize cleanly
  const rev = buildPartyInwardOutwardSummary(parties, entries, '2026-12-08', '2026-12-01');
  assert.equal(rev.fromDate, '2026-12-01');
  assert.equal(rev.toDate, '2026-12-08');
  assert.equal(rev.rows[0].closingBalanceKg, 730);
});

test('buildPartyChallanLedger returns chronological Date & Challan-wise entries with exact running balances and preserves running balance during challan search', () => {
  const parties: Party[] = [
    {
      id: 'p-c1',
      name: 'Shree Sai Textile',
      phone: '9825100777',
      openingStockPolyKg: 0,
      openingStockCottonKg: 0,
      creditDays: 30,
      lastActivityMs: 4000,
      createdBy: 'u1',
    },
    {
      id: 'p-c2',
      name: 'Other Weaving Mill',
      phone: '9825100778',
      openingStockPolyKg: 0,
      openingStockCottonKg: 0,
      creditDays: 30,
      lastActivityMs: 3000,
      createdBy: 'u1',
    },
  ];

  // Deliberately unsorted entries to verify chronological sorting
  const entries: YarnEntry[] = [
    // Prior opening for p-c1: 500 kg Poly on Nov 25
    {
      id: 'cl-nov', entryType: 'receive', partyId: 'p-c1', partyName: 'Shree Sai Textile',
      entryDate: '2026-11-25', challanNo: 'IN-NOV-01', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 500, polyWeightKg: 500, cottonWeightKg: 0,
      bagsCount: 17, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 100, updatedAtMs: 100,
    },
    // Dec 6 Dispatch (combined Poly 265.14 + Cotton 234.86 = 500 kg)
    {
      id: 'cl-ds', entryType: 'dispatch', partyId: 'p-c1', partyName: 'Shree Sai Textile',
      entryDate: '2026-12-06', challanNo: 'DS-C1', barcode: '', materialType: 'combined',
      productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 500, polyWeightKg: 265.14, cottonWeightKg: 234.86,
      bagsCount: 10, ratePerKg: 64, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 400, updatedAtMs: 400,
    },
    // Dec 2 Cotton Receive (+400 kg)
    {
      id: 'cl-in2', entryType: 'receive', partyId: 'p-c1', partyName: 'Shree Sai Textile',
      entryDate: '2026-12-02', challanNo: 'IN-C2', barcode: '', materialType: 'cotton',
      productName: '40s Cotton Raw', polyDenier: 0, polyPlies: 0, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 400, polyWeightKg: 0, cottonWeightKg: 400,
      bagsCount: 8, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 200, updatedAtMs: 200,
    },
    // Dec 4 Poly Return (-100 kg)
    {
      id: 'cl-ret', entryType: 'return', partyId: 'p-c1', partyName: 'Shree Sai Textile',
      entryDate: '2026-12-04', challanNo: 'RT-C1', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 100, polyWeightKg: 100, cottonWeightKg: 0,
      bagsCount: 3, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 300, updatedAtMs: 300,
    },
    // Other party entry on Dec 3 (must not leak into p-c1 running balance)
    {
      id: 'cl-other', entryType: 'receive', partyId: 'p-c2', partyName: 'Other Weaving Mill',
      entryDate: '2026-12-03', challanNo: 'IN-OTH-1', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 900, polyWeightKg: 900, cottonWeightKg: 0,
      bagsCount: 30, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 250, updatedAtMs: 250,
    },
    // Pending entry must be ignored
    {
      id: 'cl-pend', entryType: 'receive', partyId: 'p-c1', partyName: 'Shree Sai Textile',
      entryDate: '2026-12-07', challanNo: 'IN-PEND', barcode: '', materialType: 'cotton',
      productName: '40s Cotton Raw', polyDenier: 0, polyPlies: 0, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 250, polyWeightKg: 0, cottonWeightKg: 250,
      bagsCount: 5, ratePerKg: 0, status: 'pending', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 500, updatedAtMs: 500,
    },
  ];

  // Single-party chronological statement for p-c1: Opening 500 -> +400 (900) -> -100 (800) -> -500 (300)
  const ledger = buildPartyChallanLedger(parties, entries, '2026-12-01', '2026-12-08', { partyId: 'p-c1' });
  assert.equal(ledger.openingBalanceKg, 500);
  assert.equal(ledger.totalInwardKg, 300);
  assert.equal(ledger.totalInwardPolyKg, -100);
  assert.equal(ledger.totalInwardCottonKg, 400);
  assert.equal(ledger.totalDispatchCombinedKg, 500);
  assert.equal(ledger.closingBalanceKg, 300);
  assert.equal(ledger.openingBalanceKg + ledger.totalInwardKg - ledger.totalDispatchCombinedKg, ledger.closingBalanceKg);
  assert.deepEqual(ledger.entries.map((e) => e.challanNo), ['IN-C2', 'RT-C1', 'DS-C1']);
  assert.deepEqual(ledger.entries.map((e) => e.entryDate), ['2026-12-02', '2026-12-04', '2026-12-06']);
  assert.deepEqual(ledger.entries.map((e) => e.inwardPolyKg), [0, -100, 0]);
  assert.deepEqual(ledger.entries.map((e) => e.inwardCottonKg), [400, 0, 0]);
  assert.deepEqual(ledger.entries.map((e) => e.runningBalanceKg), [900, 800, 300]);

  // Searching by challan number filters rows while preserving exact historical running balance (300)
  const searched = buildPartyChallanLedger(parties, entries, '2026-12-01', '2026-12-08', {
    partyId: 'all',
    challanQuery: 'ds-c1',
  });
  assert.equal(searched.entries.length, 1);
  assert.equal(searched.entries[0].challanNo, 'DS-C1');
  assert.equal(searched.entries[0].inwardPolyKg, 0);
  assert.equal(searched.entries[0].inwardCottonKg, 0);
  assert.equal(searched.entries[0].dispatchCombinedKg, 500);
  assert.equal(searched.entries[0].runningBalanceKg, 300);
});

test('choosePrintOrientation auto-adjusts between Portrait and Landscape based on table width and row density', () => {
  // Compact single-party statement defaults to Portrait
  assert.equal(
    choosePrintOrientation({ partyCount: 1, challanCount: 4, columnCount: 9, maxLabelLength: 16 }),
    'portrait'
  );

  // Moderate multi-party statement auto-switches to Landscape for wide column readability
  assert.equal(
    choosePrintOrientation({ partyCount: 6, challanCount: 10, columnCount: 9, maxLabelLength: 18 }),
    'landscape'
  );

  // Very tall statement (> 22 combined rows) auto-switches to Portrait to preserve 1-page height
  assert.equal(
    choosePrintOrientation({ partyCount: 13, challanCount: 30, columnCount: 9, maxLabelLength: 18 }),
    'portrait'
  );

  // Single party with wide yarn specs (<= 22 rows) auto-switches to Landscape
  assert.equal(
    choosePrintOrientation({ partyCount: 1, challanCount: 8, columnCount: 9, maxLabelLength: 26 }),
    'landscape'
  );

  // Explicit user override is always honored
  assert.equal(
    choosePrintOrientation({ partyCount: 1, challanCount: 4, preference: 'landscape' }),
    'landscape'
  );
  assert.equal(
    choosePrintOrientation({ partyCount: 6, challanCount: 8, preference: 'portrait' }),
    'portrait'
  );
});

test('monthly billing applies manual per-quality rates and enforces fixed 5% GST across all bills', () => {
  assert.equal(FIXED_BILLING_GST_PCT, 5);

  const totals = calculateMonthlyBillTotals([
    { qualityName: '40s / 150D', dispatchKg: 1000, ratePerKg: 65, amountInr: 65000 },
    { qualityName: '60s / 75D', dispatchKg: 500, ratePerKg: 78, amountInr: 39000 },
  ]);
  assert.equal(totals.totalDispatchKg, 1500);
  assert.equal(totals.subtotalInr, 104000);
  assert.equal(totals.gstPct, 5);
  assert.equal(totals.gstAmountInr, 5200);
  assert.equal(totals.totalAmountInr, 109200);

  const parties: Party[] = [
    {
      id: 'p1',
      name: 'Amoba Textile',
      phone: '9825100101',
      openingStockPolyKg: 0,
      openingStockCottonKg: 0,
      creditDays: 30,
      lastActivityMs: 1000,
      createdBy: 'u1',
    },
    {
      id: 'p2',
      name: 'Alankar Textile',
      phone: '9825100102',
      openingStockPolyKg: 0,
      openingStockCottonKg: 0,
      creditDays: 15,
      lastActivityMs: 2000,
      createdBy: 'u1',
    },
  ];

  const entries: YarnEntry[] = [
    // Approved Dec dispatch for p1: 40s / 150D (1000 kg)
    {
      id: 'd1', entryType: 'dispatch', partyId: 'p1', partyName: 'Amoba Textile', entryDate: '2026-12-03',
      challanNo: 'DS-101', barcode: '', materialType: 'combined', productName: '40s / 150D',
      polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 1000, polyWeightKg: 530.27, cottonWeightKg: 469.73, bagsCount: 20, ratePerKg: 64,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 100, updatedAtMs: 100,
    },
    // Approved Dec dispatch for p1: 60s / 75D (400 kg)
    {
      id: 'd2', entryType: 'dispatch', partyId: 'p1', partyName: 'Amoba Textile', entryDate: '2026-12-06',
      challanNo: 'DS-102', barcode: '', materialType: 'combined', productName: '60s / 75D',
      polyDenier: 75, polyPlies: 1, cottonCount: 60, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 400, polyWeightKg: 183.48, cottonWeightKg: 216.52, bagsCount: 8, ratePerKg: 72,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 200, updatedAtMs: 200,
    },
    // Approved Dec dispatch for p2: 40s / 150D (600 kg)
    {
      id: 'd3', entryType: 'dispatch', partyId: 'p2', partyName: 'Alankar Textile', entryDate: '2026-12-05',
      challanNo: 'DS-201', barcode: '', materialType: 'combined', productName: '40s / 150D',
      polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 600, polyWeightKg: 318.16, cottonWeightKg: 281.84, bagsCount: 12, ratePerKg: 64,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 300, updatedAtMs: 300,
    },
    // Pending dispatch & inward receive must be ignored
    {
      id: 'd-pend', entryType: 'dispatch', partyId: 'p1', partyName: 'Amoba Textile', entryDate: '2026-12-07',
      challanNo: 'DS-103', barcode: '', materialType: 'combined', productName: '30s / 100D',
      polyDenier: 100, polyPlies: 1, cottonCount: 30, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 500, polyWeightKg: 180, cottonWeightKg: 320, bagsCount: 10, ratePerKg: 60,
      status: 'pending', createdBy: 'u1', createdByName: 'Op', createdAtMs: 400, updatedAtMs: 400,
    },
    {
      id: 'in-1', entryType: 'receive', partyId: 'p1', partyName: 'Amoba Textile', entryDate: '2026-12-01',
      challanNo: 'IN-101', barcode: '', materialType: 'polyester', productName: '150D Polyester Raw',
      polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0, twistContractionPct: 0,
      netWeightKg: 800, polyWeightKg: 800, cottonWeightKg: 0, bagsCount: 27, ratePerKg: 0,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 50, updatedAtMs: 50,
    },
  ];

  // 1. Quality grouping finds only approved Dec dispatches
  const qualities = getMonthlyBillableQualities(entries, '2026-12');
  assert.equal(qualities.length, 2);
  assert.equal(qualities[0].qualityName, '40s / 150D');
  assert.equal(qualities[0].totalDispatchKg, 1600);
  assert.equal(qualities[0].partyCount, 2);
  assert.equal(qualities[1].qualityName, '60s / 75D');
  assert.equal(qualities[1].totalDispatchKg, 400);

  // 2. Existing bill for p2 is skipped; p1 gets itemized draft with different manual rates & fixed 5% GST
  const existingBills: MonthlyBill[] = [
    {
      id: 'b-existing',
      billNo: 'STX-2612-001',
      partyId: 'p2',
      partyName: 'Alankar Textile',
      billingMonth: '2026-12',
      totalDispatchKg: 600,
      subtotalInr: 38400,
      gstPct: 5,
      totalAmountInr: 40320,
      paidAmountInr: 0,
      issueDate: '2026-12-08',
      dueDate: '2026-12-23',
      paymentStatus: 'pending',
      createdBy: 'u1',
    },
  ];

  const drafts = buildMonthlyBillDrafts({
    entries,
    parties,
    existingBills,
    billingMonth: '2026-12',
    qualityRates: {
      '40s / 150D': 66,
      '60s / 75D': 80,
    },
    issueDate: '2026-12-08',
  });

  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].partyId, 'p1');
  assert.equal(drafts[0].lineItems.length, 2);
  assert.equal(drafts[0].totalDispatchKg, 1400);
  // 1000 * 66 + 400 * 80 = 66000 + 32000 = 98000; 5% GST = 4900; Total = 102900
  assert.equal(drafts[0].subtotalInr, 98000);
  assert.equal(drafts[0].gstPct, 5);
  assert.equal(drafts[0].gstAmountInr, 4900);
  assert.equal(drafts[0].totalAmountInr, 102900);
});

test('consolidated party monthly billing links unbilled dispatch challans, consolidates all qualities into 1 bill with combined yarn weight, and merges newly unbilled challans into the same monthly bill', () => {
  const party: Party = {
    id: 'p1',
    name: 'Amoba Textile',
    phone: '9825100101',
    openingStockPolyKg: 0,
    openingStockCottonKg: 0,
    creditDays: 30,
    lastActivityMs: 1000,
    createdBy: 'u1',
  };

  const entries: YarnEntry[] = [
    // Dispatch 1: 40s / 150D (Poly 530.27 + Cotton 469.73 = 1000 kg combined)
    {
      id: 'ds-1', entryType: 'dispatch', partyId: 'p1', partyName: 'Amoba Textile', entryDate: '2026-12-02',
      challanNo: 'DS-501', barcode: '', materialType: 'combined', productName: '40s / 150D',
      polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 1000, polyWeightKg: 530.27, cottonWeightKg: 469.73, bagsCount: 20, ratePerKg: 64,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 100, updatedAtMs: 100,
    },
    // Dispatch 2: Same quality 40s / 150D (Poly 265.14 + Cotton 234.86 = 500 kg combined) -> must consolidate to 1500 kg
    {
      id: 'ds-2', entryType: 'dispatch', partyId: 'p1', partyName: 'Amoba Textile', entryDate: '2026-12-05',
      challanNo: 'DS-502', barcode: '', materialType: 'combined', productName: '40s / 150D',
      polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 500, polyWeightKg: 265.14, cottonWeightKg: 234.86, bagsCount: 10, ratePerKg: 64,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 200, updatedAtMs: 200,
    },
    // Dispatch 3: Different quality 60s / 75D (Poly 183.48 + Cotton 216.52 = 400 kg combined) -> consolidated into SAME 1 bill!
    {
      id: 'ds-3', entryType: 'dispatch', partyId: 'p1', partyName: 'Amoba Textile', entryDate: '2026-12-07',
      challanNo: 'DS-503', barcode: '', materialType: 'combined', productName: '60s / 75D',
      polyDenier: 75, polyPlies: 1, cottonCount: 60, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 400, polyWeightKg: 183.48, cottonWeightKg: 216.52, bagsCount: 8, ratePerKg: 76,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 300, updatedAtMs: 300,
    },
    // Pending dispatch must NOT show up as billable
    {
      id: 'ds-pend', entryType: 'dispatch', partyId: 'p1', partyName: 'Amoba Textile', entryDate: '2026-12-08',
      challanNo: 'DS-504', barcode: '', materialType: 'combined', productName: '30s / 100D',
      polyDenier: 100, polyPlies: 1, cottonCount: 30, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 300, polyWeightKg: 110, cottonWeightKg: 190, bagsCount: 6, ratePerKg: 68,
      status: 'pending', createdBy: 'u1', createdByName: 'Op', createdAtMs: 400, updatedAtMs: 400,
    },
  ];

  // 1. Initially all 3 approved Dec dispatches are unbilled
  const initialUnbilled = getUnbilledDispatchChallans(entries, [], '2026-12', 'p1');
  assert.equal(initialUnbilled.length, 3);
  assert.deepEqual(
    initialUnbilled.map((c) => c.challanNo),
    ['DS-501', 'DS-502', 'DS-503']
  );

  // 2. Link DS-501 and DS-502 first into 1 bill for 2026-12
  const firstBillResult = buildSinglePartyConsolidatedBill({
    party,
    billingMonth: '2026-12',
    selectedChallans: initialUnbilled.slice(0, 2),
    qualityRates: { '40s / 150D': 65 },
    issueDate: '2026-12-08',
  });
  assert.equal(firstBillResult.totalDispatchKg, 1500);
  assert.equal(firstBillResult.lineItems.length, 1);
  assert.deepEqual(firstBillResult.linkedChallanNos, ['DS-501', 'DS-502']);
  assert.equal(firstBillResult.subtotalInr, 97500);
  assert.equal(firstBillResult.gstPct, 5);
  assert.equal(firstBillResult.totalAmountInr, 102375);

  const savedFirstBill: MonthlyBill = {
    id: 'bill-p1-dec',
    billNo: 'STX-2612-001',
    partyId: 'p1',
    partyName: 'Amoba Textile',
    billingMonth: '2026-12',
    linkedDispatchIds: firstBillResult.linkedDispatchIds,
    linkedChallanNos: firstBillResult.linkedChallanNos,
    totalDispatchKg: firstBillResult.totalDispatchKg,
    subtotalInr: firstBillResult.subtotalInr,
    gstPct: 5,
    totalAmountInr: firstBillResult.totalAmountInr,
    paidAmountInr: 0,
    issueDate: '2026-12-08',
    dueDate: '2027-01-07',
    paymentStatus: 'pending',
    paymentApprovalStatus: 'none',
    lineItems: firstBillResult.lineItems,
    createdBy: 'u1',
  };

  // 3. Now only DS-503 remains unbilled! DS-501 & DS-502 are excluded
  const remainingUnbilled = getUnbilledDispatchChallans(entries, [savedFirstBill], '2026-12', 'p1');
  assert.equal(remainingUnbilled.length, 1);
  assert.equal(remainingUnbilled[0].challanNo, 'DS-503');
  assert.equal(remainingUnbilled[0].combinedWeightKg, 400);

  // 4. Party billing summary recognizes existingBill + 1 remaining unbilled challan
  const summary = getPartyMonthlyBillingSummary([party], entries, [savedFirstBill], '2026-12');
  assert.equal(summary[0].existingBill?.billNo, 'STX-2612-001');
  assert.equal(summary[0].unbilledChallanCount, 1);
  assert.equal(summary[0].unbilledCombinedKg, 400);

  // 5. Generate a SECOND separate bill in the same month for DS-503 (multiple bills per party per month allowed)
  const secondBillNo = generateNextMonthlyBillNo([savedFirstBill], '2026-12');
  assert.equal(secondBillNo, 'STX-2612-002');

  const secondBillResult = buildSinglePartyConsolidatedBill({
    party,
    billingMonth: '2026-12',
    selectedChallans: remainingUnbilled,
    qualityRates: { '60s / 75D': 80 },
    issueDate: '2026-12-08',
  });
  assert.equal(secondBillResult.existingBillId, undefined);
  assert.deepEqual(secondBillResult.linkedChallanNos, ['DS-503']);
  assert.equal(secondBillResult.lineItems.length, 1);
  assert.equal(secondBillResult.totalDispatchKg, 400);
  // 400 * 80 = 32000; 5% GST = 1600; Total = 33600
  assert.equal(secondBillResult.subtotalInr, 32000);
  assert.equal(secondBillResult.gstAmountInr, 1600);
  assert.equal(secondBillResult.totalAmountInr, 33600);

  const savedSecondBill: MonthlyBill = {
    id: 'bill-p1-dec-2',
    billNo: secondBillNo,
    partyId: 'p1',
    partyName: 'Amoba Textile',
    billingMonth: '2026-12',
    linkedDispatchIds: secondBillResult.linkedDispatchIds,
    linkedChallanNos: secondBillResult.linkedChallanNos,
    totalDispatchKg: secondBillResult.totalDispatchKg,
    subtotalInr: secondBillResult.subtotalInr,
    gstPct: 5,
    totalAmountInr: secondBillResult.totalAmountInr,
    paidAmountInr: 0,
    issueDate: '2026-12-08',
    dueDate: '2027-01-07',
    paymentStatus: 'pending',
    paymentApprovalStatus: 'none',
    lineItems: secondBillResult.lineItems,
    createdBy: 'u1',
  };

  // After both separate bills are saved, 0 unbilled challans remain for p1 in 2026-12
  assert.equal(getUnbilledDispatchChallans(entries, [savedFirstBill, savedSecondBill], '2026-12', 'p1').length, 0);
});

test('getPendingBillParties returns all parties with unbilled dispatches including parties with an earlier PAID bill in the same month', () => {
  const parties: Party[] = [
    { id: 'p-z', name: 'Zeta Fabrics', phone: '9825100101', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: 1000, createdBy: 'u1' },
    { id: 'p-a', name: 'Alpha Yarn', phone: '9825100102', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: 2000, createdBy: 'u1' },
    { id: 'p-billed', name: 'Already Billed Mill', phone: '9825100103', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: 3000, createdBy: 'u1' },
    { id: 'p-none', name: 'No Dispatch Party', phone: '9825100104', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: 4000, createdBy: 'u1' },
    { id: 'p-paid', name: 'Paid Bill Party', phone: '9825100105', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: 5000, createdBy: 'u1' },
  ];

  const entries: YarnEntry[] = [
    {
      id: 'd-z', entryType: 'dispatch', partyId: 'p-z', partyName: 'Zeta Fabrics', entryDate: '2026-12-03',
      challanNo: 'DS-Z1', barcode: '', materialType: 'combined', productName: '40s / 150D',
      polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 500, polyWeightKg: 265, cottonWeightKg: 235, bagsCount: 10, ratePerKg: 64,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 100, updatedAtMs: 100,
    },
    {
      id: 'd-a', entryType: 'dispatch', partyId: 'p-a', partyName: 'Alpha Yarn', entryDate: '2026-12-04',
      challanNo: 'DS-A1', barcode: '', materialType: 'combined', productName: '60s / 75D',
      polyDenier: 75, polyPlies: 1, cottonCount: 60, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 300, polyWeightKg: 140, cottonWeightKg: 160, bagsCount: 6, ratePerKg: 76,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 200, updatedAtMs: 200,
    },
    {
      id: 'd-billed', entryType: 'dispatch', partyId: 'p-billed', partyName: 'Already Billed Mill', entryDate: '2026-12-02',
      challanNo: 'DS-B1', barcode: '', materialType: 'combined', productName: '40s / 150D',
      polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 800, polyWeightKg: 424, cottonWeightKg: 376, bagsCount: 16, ratePerKg: 64,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 300, updatedAtMs: 300,
    },
    // Extra unbilled dispatch on a party whose earlier Dec bill is already PAID -> MUST remain billable in a 2nd bill!
    {
      id: 'd-paid', entryType: 'dispatch', partyId: 'p-paid', partyName: 'Paid Bill Party', entryDate: '2026-12-06',
      challanNo: 'DS-P2', barcode: '', materialType: 'combined', productName: '40s / 150D',
      polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 200, polyWeightKg: 106, cottonWeightKg: 94, bagsCount: 4, ratePerKg: 64,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 400, updatedAtMs: 400,
    },
  ];

  const bills: MonthlyBill[] = [
    {
      id: 'b-billed', billNo: 'STX-2612-001', partyId: 'p-billed', partyName: 'Already Billed Mill',
      billingMonth: '2026-12', linkedDispatchIds: ['d-billed'], linkedChallanNos: ['DS-B1'],
      totalDispatchKg: 800, subtotalInr: 51200, gstPct: 5, totalAmountInr: 53760, paidAmountInr: 0,
      issueDate: '2026-12-05', dueDate: '2027-01-04', paymentStatus: 'pending', paymentApprovalStatus: 'none',
      createdBy: 'u1',
    },
    {
      id: 'b-paid', billNo: 'STX-2612-002', partyId: 'p-paid', partyName: 'Paid Bill Party',
      billingMonth: '2026-12', linkedDispatchIds: ['d-paid-old'], linkedChallanNos: ['DS-P1'],
      totalDispatchKg: 400, subtotalInr: 25600, gstPct: 5, totalAmountInr: 26880, paidAmountInr: 26880,
      issueDate: '2026-12-01', dueDate: '2026-12-31', paymentStatus: 'paid', paymentApprovalStatus: 'approved',
      createdBy: 'u1',
    },
  ];

  const pending = getPendingBillParties(parties, entries, bills, '2026-12');
  assert.deepEqual(
    pending.map((s) => s.party.name),
    ['Alpha Yarn', 'Paid Bill Party', 'Zeta Fabrics']
  );

  // computePendingBillingDispatches also includes DS-P2 (200 kg) alongside Alpha (300 kg) and Zeta (500 kg) = 1000 kg
  const pendingDispatches = computePendingBillingDispatches(entries, bills, '2026-12');
  assert.equal(pendingDispatches.pendingBillingDispatchKg, 1000);
  assert.equal(pendingDispatches.pendingBillingChallanCount, 3);
  assert.equal(pendingDispatches.pendingBillingPartyCount, 3);
});

test('computePendingBillingDispatches and Dashboard analytics track only unbilled approved dispatches', () => {
  const parties: Party[] = [
    { id: 'p1', name: 'Amoba Textile', phone: '9825100101', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: 1000, createdBy: 'u1' },
    { id: 'p2', name: 'Aquiab Textile', phone: '9825100102', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: 2000, createdBy: 'u1' },
  ];

  const entries: YarnEntry[] = [
    {
      id: 'd1', entryType: 'dispatch', partyId: 'p1', partyName: 'Amoba Textile', entryDate: '2026-12-03',
      challanNo: 'DS-9001', barcode: '', materialType: 'combined', productName: '40s / 150D',
      polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 1000, polyWeightKg: 530, cottonWeightKg: 470, bagsCount: 20, ratePerKg: 64,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 100, updatedAtMs: 100,
    },
    {
      id: 'd2', entryType: 'dispatch', partyId: 'p2', partyName: 'Aquiab Textile', entryDate: '2026-12-04',
      challanNo: 'DS-9002', barcode: '', materialType: 'combined', productName: '60s / 75D',
      polyDenier: 75, polyPlies: 1, cottonCount: 60, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 180, polyWeightKg: 82.5, cottonWeightKg: 97.5, bagsCount: 4, ratePerKg: 76,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 200, updatedAtMs: 200,
    },
    // Pending dispatch must NOT be counted as Approved Dispatch (Pending Billing)
    {
      id: 'd3', entryType: 'dispatch', partyId: 'p2', partyName: 'Aquiab Textile', entryDate: '2026-12-05',
      challanNo: 'DS-9003', barcode: '', materialType: 'combined', productName: '60s / 75D',
      polyDenier: 75, polyPlies: 1, cottonCount: 60, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 250, polyWeightKg: 115, cottonWeightKg: 135, bagsCount: 5, ratePerKg: 76,
      status: 'pending', createdBy: 'u1', createdByName: 'Op', createdAtMs: 300, updatedAtMs: 300,
    },
    // Unbilled approved dispatch from 2 months ago (within last 1 year -> INCLUDED in Pending Bill, NOT in current Month Dispatch)
    {
      id: 'd4', entryType: 'dispatch', partyId: 'p2', partyName: 'Aquiab Textile', entryDate: '2026-10-15',
      challanNo: 'DS-8801', barcode: '', materialType: 'combined', productName: '60s / 75D',
      polyDenier: 75, polyPlies: 1, cottonCount: 60, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 420, polyWeightKg: 193, cottonWeightKg: 227, bagsCount: 8, ratePerKg: 76,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 50, updatedAtMs: 50,
    },
    // Unbilled approved dispatch older than 1 year (2025-11-20 < 2025-12-08 -> EXCLUDED from last-1-year Pending Bill)
    {
      id: 'd5', entryType: 'dispatch', partyId: 'p1', partyName: 'Amoba Textile', entryDate: '2025-11-20',
      challanNo: 'DS-7001', barcode: '', materialType: 'combined', productName: '40s / 150D',
      polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0,
      netWeightKg: 900, polyWeightKg: 477, cottonWeightKg: 423, bagsCount: 18, ratePerKg: 64,
      status: 'approved', createdBy: 'u1', createdByName: 'Op', createdAtMs: 10, updatedAtMs: 10,
    },
  ];

  // Before any bill across all time: 1000 + 180 + 420 + 900 = 2500 kg
  const before = computePendingBillingDispatches(entries, []);
  assert.equal(before.pendingBillingDispatchKg, 2500);
  assert.equal(before.pendingBillingChallanCount, 4);
  assert.equal(before.pendingBillingPartyCount, 2);

  // After billing DS-9001: Dashboard calculates Month Dispatch (2026-12 = 1180 kg) and Pending Bill for last 1 year (2025-12-08..2026-12-08 = 180 + 420 = 600 kg; excludes 2025-11-20)
  const bills: MonthlyBill[] = [
    {
      id: 'b1', billNo: 'STX-2612-001', partyId: 'p1', partyName: 'Amoba Textile',
      billingMonth: '2026-12', linkedDispatchIds: ['d1'], linkedChallanNos: ['DS-9001'],
      totalDispatchKg: 1000, subtotalInr: 64000, gstPct: 5, totalAmountInr: 67200, paidAmountInr: 0,
      issueDate: '2026-12-06', dueDate: '2027-01-05', paymentStatus: 'pending', paymentApprovalStatus: 'none',
      createdBy: 'u1',
    },
  ];

  const dashboard = computeDashboardAnalytics(parties, entries, bills, '2026-12-01', '2026-12-08', '2026-12-08');
  assert.equal(dashboard.monthDispatchKg, 1180);
  assert.equal(dashboard.pendingBillingFromDate, '2025-12-08');
  assert.equal(dashboard.pendingBillingToDate, '2026-12-08');
  assert.equal(dashboard.pendingBillingDispatchKg, 600);
  assert.equal(dashboard.pendingBillingChallanCount, 2);
  assert.equal(dashboard.pendingBillingPartyCount, 1);
});

test('computeExpenditureSummary accurately bifurcates Overhead Cost vs Fixed Cost with category shares and filters', () => {
  const expenditures: Expenditure[] = [
    {
      id: 'x1',
      expenseDate: '2026-12-06',
      expenseMonth: '2026-12',
      costType: 'overhead',
      category: 'Electricity & Power Bill',
      description: 'Unit 1 power bill',
      vendorName: 'DGVCL',
      voucherNo: 'V-01',
      amountInr: 60000,
      paymentMode: 'bank',
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Meena',
      createdAtMs: 100,
    },
    {
      id: 'x2',
      expenseDate: '2026-12-05',
      expenseMonth: '2026-12',
      costType: 'overhead',
      category: 'Machine Spares & Maintenance',
      description: 'Spindle belts',
      vendorName: 'Shreeji Spares',
      voucherNo: 'V-02',
      amountInr: 20000,
      paymentMode: 'upi',
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Meena',
      createdAtMs: 200,
    },
    {
      id: 'x3',
      expenseDate: '2026-12-02',
      expenseMonth: '2026-12',
      costType: 'fixed',
      category: 'Factory Rent / Lease',
      description: 'Gala rent',
      vendorName: 'Patel Estate',
      voucherNo: 'V-03',
      amountInr: 120000,
      paymentMode: 'bank',
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Abhishek',
      createdAtMs: 300,
    },
    // Different month (Nov) -> excluded when month='2026-12'
    {
      id: 'x4',
      expenseDate: '2026-11-28',
      expenseMonth: '2026-11',
      costType: 'fixed',
      category: 'Staff Salaries (Fixed)',
      description: 'Nov payroll',
      vendorName: 'Payroll',
      voucherNo: 'V-00',
      amountInr: 100000,
      paymentMode: 'bank',
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Abhishek',
      createdAtMs: 50,
    },
  ];

  // 1. December bifurcation: Overhead = 80,000 (40%), Fixed = 120,000 (60%), Total = 200,000
  const dec = computeExpenditureSummary(expenditures, { month: '2026-12' });
  assert.equal(dec.totalExpenditureInr, 200000);
  assert.equal(dec.overheadTotalInr, 80000);
  assert.equal(dec.fixedTotalInr, 120000);
  assert.equal(dec.overheadPct, 40);
  assert.equal(dec.fixedPct, 60);
  assert.equal(dec.overheadCount, 2);
  assert.equal(dec.fixedCount, 1);
  assert.equal(dec.overheadCategories.length, 2);
  assert.equal(dec.overheadCategories[0].category, 'Electricity & Power Bill');
  assert.equal(dec.overheadCategories[0].sharePct, 75);
  assert.equal(dec.overheadCategories[1].sharePct, 25);
  assert.equal(dec.fixedCategories[0].category, 'Factory Rent / Lease');
  assert.equal(dec.fixedCategories[0].sharePct, 100);
  assert.equal(dec.filteredItems.length, 3);

  // 2. Cost-type filter narrows register while preserving month bifurcation totals
  const fixedOnly = computeExpenditureSummary(expenditures, { month: '2026-12', costType: 'fixed' });
  assert.equal(fixedOnly.totalExpenditureInr, 200000);
  assert.equal(fixedOnly.filteredItems.length, 1);
  assert.equal(fixedOnly.filteredItems[0].id, 'x3');

  // 3. All months includes November payroll
  const allMonths = computeExpenditureSummary(expenditures, { month: 'all' });
  assert.equal(allMonths.totalExpenditureInr, 300000);
  assert.equal(allMonths.fixedTotalInr, 220000);

  // 4. Search filter matches vendor/description case-insensitively
  const searched = computeExpenditureSummary(expenditures, { month: '2026-12', search: 'spindle' });
  assert.equal(searched.filteredItems.length, 1);
  assert.equal(searched.filteredItems[0].id, 'x2');
});

test('computeExpenditureSummary excludes pending/rejected expenditures from KPI totals and countPendingApprovals sums all add/delete/payment queues', () => {
  const expenditures: Expenditure[] = [
    {
      id: 'exp-app',
      expenseDate: '2026-12-06',
      expenseMonth: '2026-12',
      costType: 'overhead',
      category: 'Electricity & Power Bill',
      description: 'Approved power bill',
      amountInr: 50000,
      paymentMode: 'bank',
      status: 'approved',
      deleteApprovalStatus: 'pending',
      deleteReason: 'Wrong meter reading',
      createdBy: 'u1',
      createdByName: 'Meena',
      createdAtMs: 100,
    },
    {
      id: 'exp-veto',
      expenseDate: '2026-12-06',
      expenseMonth: '2026-12',
      costType: 'fixed',
      category: 'Factory Rent / Lease',
      description: 'Veto approved rent',
      amountInr: 100000,
      paymentMode: 'bank',
      status: 'approved',
      isVetoEntry: true,
      createdBy: 'admin',
      createdByName: 'Abhishek',
      createdAtMs: 110,
    },
    {
      id: 'exp-pend',
      expenseDate: '2026-12-07',
      expenseMonth: '2026-12',
      costType: 'overhead',
      category: 'Machine Spares & Maintenance',
      description: 'Pending spares voucher',
      amountInr: 25000,
      paymentMode: 'upi',
      status: 'pending',
      createdBy: 'u1',
      createdByName: 'Meena',
      createdAtMs: 200,
    },
    {
      id: 'exp-rej',
      expenseDate: '2026-12-07',
      expenseMonth: '2026-12',
      costType: 'fixed',
      category: 'Other Fixed Cost',
      description: 'Rejected voucher',
      amountInr: 15000,
      paymentMode: 'cash',
      status: 'rejected',
      rejectionReason: 'Duplicate bill',
      createdBy: 'u1',
      createdByName: 'Meena',
      createdAtMs: 300,
    },
  ];

  // KPI totals count ONLY approved + veto-approved (50,000 Overhead + 100,000 Fixed = 150,000)
  // while filteredItems shows all 4 rows in the register
  const summary = computeExpenditureSummary(expenditures, { month: '2026-12' });
  assert.equal(summary.overheadTotalInr, 50000);
  assert.equal(summary.fixedTotalInr, 100000);
  assert.equal(summary.totalExpenditureInr, 150000);
  assert.equal(summary.overheadCount, 1);
  assert.equal(summary.fixedCount, 1);
  assert.equal(summary.filteredItems.length, 4);

  const entries: YarnEntry[] = [
    {
      id: 'e-add-pend', entryType: 'receive', partyId: 'p1', partyName: 'Amoba Textile',
      entryDate: '2026-12-07', challanNo: 'IN-1', barcode: '', materialType: 'polyester',
      productName: '150D Poly', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 500, polyWeightKg: 500, cottonWeightKg: 0,
      bagsCount: 16, ratePerKg: 0, status: 'pending', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 100, updatedAtMs: 100,
    },
    {
      id: 'e-del-pend', entryType: 'receive', partyId: 'p1', partyName: 'Amoba Textile',
      entryDate: '2026-12-06', challanNo: 'IN-2', barcode: '', materialType: 'cotton',
      productName: '40s Cotton', polyDenier: 0, polyPlies: 0, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 300, polyWeightKg: 0, cottonWeightKg: 300,
      bagsCount: 6, ratePerKg: 0, status: 'approved', deleteApprovalStatus: 'pending',
      deleteReason: 'Entered twice', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 90, updatedAtMs: 90,
    },
  ];

  const bills: MonthlyBill[] = [
    {
      id: 'b-pay-pend', billNo: 'STX-2612-001', partyId: 'p1', partyName: 'Amoba Textile',
      billingMonth: '2026-12', totalDispatchKg: 500, subtotalInr: 32000, gstPct: 5,
      totalAmountInr: 33600, paidAmountInr: 0, issueDate: '2026-12-05', dueDate: '2027-01-04',
      paymentStatus: 'pending', paymentApprovalStatus: 'pending', createdBy: 'u1',
    },
  ];

  const counts = countPendingApprovals(entries, bills, expenditures);
  assert.equal(counts.pendingEntryAdds, 1);
  assert.equal(counts.pendingEntryDeletes, 1);
  assert.equal(counts.pendingExpenditureAdds, 1);
  assert.equal(counts.pendingExpenditureDeletes, 1);
  assert.equal(counts.pendingMachineAdds, 0);
  assert.equal(counts.pendingMachineDeletes, 0);
  assert.equal(counts.pendingBillPayments, 1);
  assert.equal(counts.total, 5);
});

test('computeExpenditureSummary and prepareExpenditurePdfReport compute Expense Owner breakdown, presets, custom owners, and category rows', () => {
  assert.deepEqual([...EXPENSE_OWNER_PRESETS], [
    'Vinod Chauhan',
    'Banto Bhadoria',
    'Abhishek Chauhan',
    'Avinash Chauhan',
  ]);
  assert.equal(normalizeExpenseOwner('  Vinod   Chauhan  '), 'Vinod Chauhan');
  assert.equal(normalizeExpenseOwner(''), UNASSIGNED_EXPENSE_OWNER);
  assert.equal(normalizeExpenseOwner(undefined), UNASSIGNED_EXPENSE_OWNER);

  const expenditures: Expenditure[] = [
    {
      id: 'eo-1',
      expenseDate: '2026-12-08',
      expenseMonth: '2026-12',
      costType: 'overhead',
      category: 'Electricity & Power Bill',
      expenseOwner: 'Vinod Chauhan',
      description: 'Unit 1 power bill',
      amountInr: 70000,
      paymentMode: 'bank',
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Admin',
      createdAtMs: 100,
    },
    {
      id: 'eo-2',
      expenseDate: '2026-12-07',
      expenseMonth: '2026-12',
      costType: 'fixed',
      category: 'Factory Rent / Lease',
      expenseOwner: 'Vinod Chauhan',
      description: 'Gala rent',
      amountInr: 30000,
      paymentMode: 'bank',
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Admin',
      createdAtMs: 110,
    },
    {
      id: 'eo-3',
      expenseDate: '2026-12-06',
      expenseMonth: '2026-12',
      costType: 'overhead',
      category: 'Machine Spares & Maintenance',
      expenseOwner: 'Banto Bhadoria',
      description: 'Spindle belts',
      amountInr: 50000,
      paymentMode: 'upi',
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Admin',
      createdAtMs: 120,
    },
    {
      id: 'eo-4',
      expenseDate: '2026-12-05',
      expenseMonth: '2026-12',
      costType: 'overhead',
      category: 'Packing Materials (Bags/Cones)',
      expenseOwner: 'Ramesh Contractor', // custom owner
      description: 'Cones batch',
      amountInr: 30000,
      paymentMode: 'cash',
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Admin',
      createdAtMs: 130,
    },
    {
      id: 'eo-5',
      expenseDate: '2026-12-04',
      expenseMonth: '2026-12',
      costType: 'fixed',
      category: 'Insurance & Licenses',
      // Legacy entry without expenseOwner -> Unassigned
      description: 'Annual fire insurance',
      amountInr: 20000,
      paymentMode: 'bank',
      status: 'approved',
      createdBy: 'u1',
      createdByName: 'Admin',
      createdAtMs: 140,
    },
    {
      id: 'eo-pend',
      expenseDate: '2026-12-09',
      expenseMonth: '2026-12',
      costType: 'overhead',
      category: 'Electricity & Power Bill',
      expenseOwner: 'Abhishek Chauhan',
      description: 'Pending diesel voucher',
      amountInr: 99000,
      paymentMode: 'cash',
      status: 'pending',
      createdBy: 'u1',
      createdByName: 'Accountant',
      createdAtMs: 150,
    },
  ];

  // Total approved = 70k + 30k + 50k + 30k + 20k = 200,000
  const all = computeExpenditureSummary(expenditures, { month: '2026-12' });
  assert.equal(all.totalExpenditureInr, 200000);
  assert.equal(all.ownerBreakdown.length, 4);
  assert.deepEqual(
    all.ownerBreakdown.map((r) => ({
      owner: r.expenseOwner,
      overhead: r.overheadInr,
      fixed: r.fixedInr,
      total: r.totalInr,
      count: r.count,
      share: r.sharePct,
    })),
    [
      { owner: 'Vinod Chauhan', overhead: 70000, fixed: 30000, total: 100000, count: 2, share: 50 },
      { owner: 'Banto Bhadoria', overhead: 50000, fixed: 0, total: 50000, count: 1, share: 25 },
      { owner: 'Ramesh Contractor', overhead: 30000, fixed: 0, total: 30000, count: 1, share: 15 },
      { owner: UNASSIGNED_EXPENSE_OWNER, overhead: 0, fixed: 20000, total: 20000, count: 1, share: 10 },
    ]
  );

  // Owner filter narrows summary & register
  const vinodOnly = computeExpenditureSummary(expenditures, {
    month: '2026-12',
    expenseOwner: 'Vinod Chauhan',
  });
  assert.equal(vinodOnly.totalExpenditureInr, 100000);
  assert.equal(vinodOnly.filteredItems.length, 2);
  assert.equal(vinodOnly.ownerBreakdown.length, 1);

  // Search matches expense owner name
  const searchOwner = computeExpenditureSummary(expenditures, {
    month: '2026-12',
    search: 'ramesh contractor',
  });
  assert.equal(searchOwner.filteredItems.length, 1);
  assert.equal(searchOwner.filteredItems[0].id, 'eo-4');

  // PDF report preparation contains both ownerBreakdown and sorted categoryRows across both cost types
  const pdfReport = prepareExpenditurePdfReport(expenditures, { month: '2026-12' });
  assert.equal(pdfReport.periodLabel, '2026-12');
  assert.equal(pdfReport.ownerFilterLabel, 'All Owners');
  assert.equal(pdfReport.summary.ownerBreakdown.length, 4);
  assert.equal(pdfReport.categoryRows.length, 5);
  assert.equal(pdfReport.categoryRows[0].category, 'Electricity & Power Bill');
  assert.equal(pdfReport.categoryRows[0].costType, 'overhead');
  assert.equal(pdfReport.categoryRows[0].totalInr, 70000);
  assert.equal(pdfReport.categoryRows[0].shareOfTotalPct, 35);
  assert.equal(pdfReport.registerItems.length, 6); // includes pending item in register
});

test('SEED_MACHINES matches exact 20-machine mill inventory with unconfirmed spindles and dual-mode output math', () => {
  assert.equal(SEED_MACHINES.length, 20);
  const countByType = (t: Machine['machineType']) =>
    SEED_MACHINES.filter((m) => m.machineType === t).length;
  assert.equal(countByType('tfo'), 8);
  assert.equal(countByType('combinator'), 4);
  assert.equal(countByType('sz'), 5);
  assert.equal(countByType('sz_bobbin_filler'), 1);
  assert.equal(countByType('intermingle'), 1);
  assert.equal(countByType('rewinder'), 1);
  assert.equal(SEED_MACHINES.every((m) => m.spindleConfirmed === false && m.spindleCount === null), true);

  // Spindle TBD fallback: 240 kg/24h * 85% * (24/24) = 204 kg/day
  const tbdMachine: Machine = {
    ...SEED_MACHINES[0],
    spindleCount: null,
    spindleConfirmed: false,
    estimatedDailyKg: 240,
    kgPerSpindlePerDay: 1.0,
    efficiencyPct: 85,
    workingHoursPerDay: 24,
    runStatus: 'running',
    approvalStatus: 'approved',
  };
  assert.equal(calculateMachineDailyOutputKg(tbdMachine), 204);

  // Once spindles are confirmed: 240 spindles * 1.0 kg/spindle/day * 85% * (22/24) = 187 kg/day
  const confirmedMachine: Machine = {
    ...tbdMachine,
    spindleCount: 240,
    spindleConfirmed: true,
    workingHoursPerDay: 22,
  };
  assert.equal(calculateMachineDailyOutputKg(confirmedMachine), 187);

  // Idle, maintenance, and pending-approval machines contribute 0 kg/day
  assert.equal(calculateMachineDailyOutputKg({ ...confirmedMachine, runStatus: 'idle' }), 0);
  assert.equal(calculateMachineDailyOutputKg({ ...confirmedMachine, runStatus: 'maintenance' }), 0);
  assert.equal(calculateMachineDailyOutputKg({ ...confirmedMachine, approvalStatus: 'pending' }), 0);
});

test('buildPartyProductionForecast calculates party-wise output without stage double-counting, detects feeder bottlenecks, and scales forecast horizon', () => {
  const parties: Party[] = [
    { id: 'p1', name: 'Amoba Textile', phone: '9825100101', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: 100, createdBy: 'admin' },
    { id: 'p2', name: 'Mata Rani Textile', phone: '9825100107', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: 90, createdBy: 'admin' },
  ];

  // p1 has 1,000 kg remaining raw stock (1,500 receive - 500 dispatch)
  const entries: YarnEntry[] = [
    {
      id: 'e1', entryType: 'receive', partyId: 'p1', partyName: 'Amoba Textile',
      entryDate: '2026-12-01', challanNo: 'IN-1', barcode: '', materialType: 'polyester',
      productName: '150D Poly', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 1500, polyWeightKg: 1500, cottonWeightKg: 0,
      bagsCount: 50, ratePerKg: 0, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 10, updatedAtMs: 10,
    },
    {
      id: 'e2', entryType: 'dispatch', partyId: 'p1', partyName: 'Amoba Textile',
      entryDate: '2026-12-04', challanNo: 'DS-1', barcode: '', materialType: 'combined',
      productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 4, netWeightKg: 500, polyWeightKg: 265, cottonWeightKg: 235,
      bagsCount: 10, ratePerKg: 64, status: 'approved', createdBy: 'u1', createdByName: 'Op',
      createdAtMs: 20, updatedAtMs: 20,
    },
  ];

  // Assign 2 TFOs (each 200 kg/day at 100% eff & 24h -> 400 kg/day primary) + 1 Combinator (300 kg/day -> feeder bottleneck!)
  const machines: Machine[] = [
    {
      ...SEED_MACHINES[0],
      allocations: undefined,
      id: 'm1', code: 'TFO-01', machineType: 'tfo', spindleCount: 200, spindleConfirmed: true,
      kgPerSpindlePerDay: 1.0, estimatedDailyKg: 200, efficiencyPct: 100, workingHoursPerDay: 24,
      runStatus: 'running', assignedPartyId: 'p1', assignedPartyName: 'Amoba Textile', assignedYarnSpec: '40s / 150D',
      approvalStatus: 'approved',
    },
    {
      ...SEED_MACHINES[1],
      allocations: undefined,
      id: 'm2', code: 'TFO-02', machineType: 'tfo', spindleCount: null, spindleConfirmed: false,
      kgPerSpindlePerDay: 1.0, estimatedDailyKg: 200, efficiencyPct: 100, workingHoursPerDay: 24,
      runStatus: 'running', assignedPartyId: 'p1', assignedPartyName: 'Amoba Textile', assignedYarnSpec: '40s / 150D',
      approvalStatus: 'approved',
    },
    {
      ...SEED_MACHINES[8],
      allocations: undefined,
      id: 'm3', code: 'COMB-01', machineType: 'combinator', spindleCount: null, spindleConfirmed: false,
      kgPerSpindlePerDay: 3.5, estimatedDailyKg: 300, efficiencyPct: 100, workingHoursPerDay: 24,
      runStatus: 'running', assignedPartyId: 'p1', assignedPartyName: 'Amoba Textile', assignedYarnSpec: '40s / 150D',
      approvalStatus: 'approved',
    },
    // Pending machine add must be excluded from forecast totals & counted in pending approvals
    {
      ...SEED_MACHINES[2],
      allocations: undefined,
      id: 'm4', code: 'TFO-09', machineType: 'tfo', spindleCount: 200, spindleConfirmed: true,
      kgPerSpindlePerDay: 1.0, estimatedDailyKg: 200, efficiencyPct: 100, workingHoursPerDay: 24,
      runStatus: 'running', assignedPartyId: 'p2', assignedPartyName: 'Mata Rani Textile',
      approvalStatus: 'pending', deleteApprovalStatus: 'none',
    },
  ];

  const report15 = buildPartyProductionForecast({
    parties,
    entries,
    machines,
    horizonDays: 15,
    asOfDate: '2026-12-08',
  });

  assert.equal(report15.totalApprovedMachines, 3);
  assert.equal(report15.spindleConfirmedMachines, 1);
  assert.equal(report15.spindleUnconfirmedMachines, 2);
  assert.equal(report15.totalConfirmedSpindles, 200);
  assert.equal(report15.totalPrimaryDailyKg, 400); // Combinator NOT double-counted into primary output!
  assert.equal(report15.totalAuxiliaryDailyKg, 300);
  assert.equal(report15.totalHorizonForecastKg, 6000); // 400 * 15

  const p1Row = report15.rows.find((r) => r.partyId === 'p1')!;
  assert.equal(p1Row.balanceTotalKg, 1000);
  assert.equal(p1Row.primaryDailyOutputKg, 400);
  assert.equal(p1Row.auxiliaryDailyCapacityKg, 300);
  assert.equal(p1Row.feederBottleneck, true); // 300 feeder < 400 primary
  assert.equal(p1Row.horizonOutputKg, 6000);
  assert.equal(p1Row.daysToClearStock, 3); // ceil(1000 / 400) = 3 days
  assert.equal(p1Row.projectedCompletionDate, '2026-12-11');
  assert.equal(p1Row.spindleBasis, 'mixed'); // 1 confirmed TFO + 1 TBD TFO

  const p2Row = report15.rows.find((r) => r.partyId === 'p2')!;
  assert.equal(p2Row.primaryDailyOutputKg, 0);
  assert.equal(p2Row.spindleBasis, 'unassigned');

  // Pending machine add counted in unified approval badge
  const approvalCounts = countPendingApprovals([], [], [], machines);
  assert.equal(approvalCounts.pendingMachineAdds, 1);
  assert.equal(approvalCounts.total, 1);
});

test('computeGrossMarginReport calculates Month, Quarter, and Year Gross Margin Amount & Percentage excluding GST and unapproved costs', () => {
  const mkBill = (id: string, billingMonth: string, subtotalInr: number): MonthlyBill => ({
    id,
    billNo: `STX-${id}`,
    partyId: 'p1',
    partyName: 'Amoba Textile',
    billingMonth,
    totalDispatchKg: 1000,
    subtotalInr,
    gstPct: 5,
    totalAmountInr: subtotalInr * 1.05,
    paidAmountInr: 0,
    issueDate: `${billingMonth}-10`,
    dueDate: `${billingMonth}-25`,
    paymentStatus: 'pending',
    createdBy: 'u1',
  });

  const mkExp = (
    id: string,
    expenseMonth: string,
    costType: 'overhead' | 'fixed',
    amountInr: number,
    status: 'approved' | 'pending' | 'rejected' = 'approved'
  ): Expenditure => ({
    id,
    expenseDate: `${expenseMonth}-05`,
    expenseMonth,
    costType,
    category: costType === 'overhead' ? 'Electricity' : 'Rent',
    description: id,
    amountInr,
    paymentMode: 'bank',
    status,
    createdBy: 'u1',
    createdByName: 'Admin',
    createdAtMs: 1000,
    updatedAtMs: 1000,
  });

  const bills: MonthlyBill[] = [
    mkBill('b-jan', '2026-01', 200000),
    mkBill('b-aug', '2026-08', 400000),
    mkBill('b-nov', '2026-11', 500000),
    mkBill('b-dec', '2026-12', 1000000),
  ];

  const expenditures: Expenditure[] = [
    mkExp('e-jan', '2026-01', 'fixed', 100000),
    mkExp('e-aug', '2026-08', 'overhead', 150000),
    mkExp('e-nov', '2026-11', 'overhead', 200000),
    mkExp('e-dec-o', '2026-12', 'overhead', 250000),
    mkExp('e-dec-f', '2026-12', 'fixed', 150000),
    mkExp('e-dec-pending', '2026-12', 'overhead', 999999, 'pending'),
    mkExp('e-dec-rejected', '2026-12', 'fixed', 888888, 'rejected'),
  ];

  const cal = computeGrossMarginReport(bills, expenditures, '2026-12', 'calendar');
  assert.equal(cal.month.label, 'Dec 2026');
  assert.equal(cal.month.revenueInr, 1000000);
  assert.equal(cal.month.overheadCostInr, 250000);
  assert.equal(cal.month.fixedCostInr, 150000);
  assert.equal(cal.month.totalExpenditureInr, 400000);
  assert.equal(cal.month.grossMarginInr, 600000);
  assert.equal(cal.month.grossMarginPct, 60);

  assert.equal(cal.quarter.label, 'Q4 2026');
  assert.equal(cal.quarter.revenueInr, 1500000);
  assert.equal(cal.quarter.totalExpenditureInr, 600000);
  assert.equal(cal.quarter.grossMarginInr, 900000);
  assert.equal(cal.quarter.grossMarginPct, 60);

  assert.equal(cal.year.label, 'Year 2026');
  assert.equal(cal.year.revenueInr, 2100000);
  assert.equal(cal.year.totalExpenditureInr, 850000);
  assert.equal(cal.year.grossMarginInr, 1250000);
  assert.equal(cal.year.grossMarginPct, 59.52);

  const fy = computeGrossMarginReport(bills, expenditures, '2026-12', 'fy');
  assert.equal(fy.quarter.label, 'Q3 FY2026–27');
  assert.equal(fy.quarter.grossMarginInr, 900000);
  assert.equal(fy.year.label, 'FY 2026–27');
  assert.equal(fy.year.revenueInr, 1900000);
  assert.equal(fy.year.totalExpenditureInr, 750000);
  assert.equal(fy.year.grossMarginInr, 1150000);
  assert.equal(fy.year.grossMarginPct, 60.53);

  const zeroRev = computeGrossMarginReport([], [mkExp('e1', '2026-12', 'fixed', 50000)], '2026-12', 'calendar');
  assert.equal(zeroRev.month.grossMarginInr, -50000);
  assert.equal(zeroRev.month.grossMarginPct, -100);

  const empty = computeGrossMarginReport([], [], '2026-12', 'calendar');
  assert.equal(empty.month.grossMarginInr, 0);
  assert.equal(empty.month.grossMarginPct, 0);
});

test('formatCurrencyLakhs formats INR amounts accurately in Lakhs', () => {
  assert.equal(formatCurrencyLakhs(758526), '₹7.59 L');
  assert.equal(formatCurrencyLakhs(1870962), '₹18.71 L');
  assert.equal(formatCurrencyLakhs(-125000), '-₹1.25 L');
  assert.equal(formatCurrencyLakhs(0), '₹0.00 L');
  assert.equal(formatCurrencyLakhs(10550000), '₹105.50 L');
});

test('buildQualitySummary maps approved Inward lots to QC status, computes pass rate & variance, and counts pending QC approvals', () => {
  assert.equal(calculateSpecVariancePct(150, 153), 2);
  assert.equal(calculateSpecVariancePct(40, 39), -2.5);
  assert.equal(calculateSpecVariancePct(0, 150), 0);

  const mkInward = (id: string, challanNo: string, partyId: string, weight: number, status: 'approved' | 'pending' = 'approved'): YarnEntry => ({
    id,
    entryType: 'receive',
    partyId,
    partyName: partyId === 'p1' ? 'Amoba Textile' : 'Global Fabrics',
    entryDate: '2026-12-05',
    challanNo,
    barcode: '',
    materialType: 'polyester',
    productName: '150D Polyester Raw',
    polyDenier: 150,
    polyPlies: 1,
    cottonCount: 0,
    cottonPlies: 0,
    twistContractionPct: 0,
    netWeightKg: weight,
    polyWeightKg: weight,
    cottonWeightKg: 0,
    bagsCount: 30,
    packageUnit: 'cartons',
    ratePerKg: 0,
    status,
    createdBy: 'u1',
    createdByName: 'Op',
    createdAtMs: 1000,
    updatedAtMs: 1000,
  });

  const entries: YarnEntry[] = [
    mkInward('in-1', 'IN-1', 'p1', 1000),
    mkInward('in-2', 'IN-2', 'p1', 800),
    mkInward('in-3', 'IN-3', 'p2', 600),
    mkInward('in-4-pending', 'IN-4', 'p2', 500, 'pending'), // unapproved inward excluded from QC queue
  ];

  const checks: QualityCheck[] = [
    {
      id: 'qc-1',
      entryId: 'in-1',
      challanNo: 'IN-1',
      partyId: 'p1',
      partyName: 'Amoba Textile',
      inspectionDate: '2026-12-05',
      stage: 'inward_raw',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      specDenierOrCount: 150,
      actualDenierOrCount: 150.5,
      variancePct: 0.33,
      moisturePct: 1.0,
      inspectedWeightKg: 1000,
      passedWeightKg: 1000,
      rejectedWeightKg: 0,
      grade: 'A+',
      defectType: 'None / Clean',
      verdict: 'passed',
      inspectorName: 'Kiran QC',
      approvalStatus: 'approved',
      deleteApprovalStatus: 'none',
      createdBy: 'u1',
      createdByName: 'Kiran QC',
      createdAtMs: 2000,
      updatedAtMs: 2000,
    },
    {
      id: 'qc-2',
      entryId: 'in-2',
      challanNo: 'IN-2',
      partyId: 'p1',
      partyName: 'Amoba Textile',
      inspectionDate: '2026-12-05',
      stage: 'inward_raw',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      specDenierOrCount: 150,
      actualDenierOrCount: 162,
      variancePct: 8,
      moisturePct: 2.1,
      inspectedWeightKg: 800,
      passedWeightKg: 500,
      rejectedWeightKg: 300,
      grade: 'C',
      defectType: 'Denier / Count Out of Spec',
      verdict: 'rejected',
      inspectorName: 'Kiran QC',
      approvalStatus: 'approved',
      deleteApprovalStatus: 'pending',
      createdBy: 'u1',
      createdByName: 'Kiran QC',
      createdAtMs: 2100,
      updatedAtMs: 2100,
    },
    {
      id: 'qc-3-pending',
      entryId: 'in-3',
      challanNo: 'IN-3',
      partyId: 'p2',
      partyName: 'Global Fabrics',
      inspectionDate: '2026-12-05',
      stage: 'inward_raw',
      materialType: 'polyester',
      productName: '150D Polyester Raw',
      specDenierOrCount: 150,
      actualDenierOrCount: 151,
      variancePct: 0.67,
      moisturePct: 1.1,
      inspectedWeightKg: 600,
      passedWeightKg: 600,
      rejectedWeightKg: 0,
      grade: 'A',
      defectType: 'None / Clean',
      verdict: 'passed',
      inspectorName: 'Kiran QC',
      approvalStatus: 'pending',
      deleteApprovalStatus: 'none',
      createdBy: 'u1',
      createdByName: 'Kiran QC',
      createdAtMs: 2200,
      updatedAtMs: 2200,
    },
  ];

  const report = buildQualitySummary(entries, checks);
  assert.equal(report.totalInwardLots, 3);
  assert.equal(report.passedLotsCount, 1);
  assert.equal(report.rejectedLotsCount, 1);
  assert.equal(report.pendingApprovalCount, 1);
  assert.equal(report.awaitingQcCount, 0);
  assert.equal(report.passRatePct, 50);
  assert.equal(report.totalPassedKg, 1500);
  assert.equal(report.totalRejectedKg, 300);
  assert.equal(report.byPartyId['p1'].passedLots, 1);
  assert.equal(report.byPartyId['p1'].rejectedLots, 1);
  assert.equal(report.byPartyId['p1'].rejectedWeightKg, 300);

  const pendingCounts = countPendingApprovals([], [], [], [], checks);
  assert.equal(pendingCounts.pendingQualityAdds, 1);
  assert.equal(pendingCounts.pendingQualityDeletes, 1);
  assert.equal(pendingCounts.total, 2);
});

test('combined twisted yarn supports Both Polyester (poly_poly) for same and distinct deniers', () => {
  // Same denier: 150D + 150D -> 50/50 split, 100% polyester, 0 cotton
  const sameDenier = calculateCombinedYarnConversion({
    combinedComposition: 'poly_poly',
    polyDenier: 150,
    polyPlies: 1,
    polyDenier2: 150,
    polyPlies2: 1,
    cottonCount: 0,
    cottonPlies: 0,
    twistContractionPct: 0,
    netWeightKg: 600,
  });
  assert.equal(sameDenier.composition, 'poly_poly');
  assert.equal(sameDenier.resultantDenier, 300);
  assert.equal(sameDenier.polySharePct, 100);
  assert.equal(sameDenier.cottonSharePct, 0);
  assert.equal(sameDenier.polyWeightKg, 600);
  assert.equal(sameDenier.cottonWeightKg, 0);
  assert.equal(sameDenier.poly1WeightKg, 300);
  assert.equal(sameDenier.poly2WeightKg, 300);
  assert.equal(sameDenier.yarn1SharePct, 50);
  assert.equal(sameDenier.yarn2SharePct, 50);

  // Distinct deniers: 150D + 75D -> 66.67% / 33.33% split of 900 kg => 600 kg + 300 kg
  const distinctDeniers = computeEntryWeights({
    materialType: 'combined',
    combinedComposition: 'poly_poly',
    polyDenier: 150,
    polyPlies: 1,
    polyDenier2: 75,
    polyPlies2: 1,
    cottonCount: 0,
    cottonPlies: 0,
    twistContractionPct: 0,
    netWeightKg: 900,
  });
  assert.equal(distinctDeniers.polyWeightKg, 900);
  assert.equal(distinctDeniers.cottonWeightKg, 0);
  assert.equal(distinctDeniers.polyWeight2Kg, 300);
  assert.equal(distinctDeniers.cottonWeight2Kg, 0);
  assert.equal(distinctDeniers.conversion?.poly1WeightKg, 600);
  assert.equal(distinctDeniers.conversion?.poly2WeightKg, 300);
  assert.equal(distinctDeniers.conversion?.resultantDenier, 225);
});

test('combined twisted yarn supports Both Cotton (cotton_cotton) for same and distinct counts', () => {
  // Same count: 40s + 40s -> 50/50 split, 100% cotton, 0 polyester
  const sameCount = calculateCombinedYarnConversion({
    combinedComposition: 'cotton_cotton',
    polyDenier: 0,
    polyPlies: 0,
    cottonCount: 40,
    cottonPlies: 1,
    cottonCount2: 40,
    cottonPlies2: 1,
    twistContractionPct: 0,
    netWeightKg: 500,
  });
  assert.equal(sameCount.composition, 'cotton_cotton');
  assert.equal(sameCount.polySharePct, 0);
  assert.equal(sameCount.cottonSharePct, 100);
  assert.equal(sameCount.polyWeightKg, 0);
  assert.equal(sameCount.cottonWeightKg, 500);
  assert.equal(sameCount.cotton1WeightKg, 250);
  assert.equal(sameCount.cotton2WeightKg, 250);
  assert.equal(sameCount.resultantCount, 20);

  // Distinct counts: 40s (132.875D) + 30s (177.1667D) -> 30s is coarser so heavier share (4/7 = 57.14%, 40s = 3/7 = 42.86%)
  const distinctCounts = computeEntryWeights({
    materialType: 'combined',
    combinedComposition: 'cotton_cotton',
    polyDenier: 0,
    polyPlies: 0,
    cottonCount: 40,
    cottonPlies: 1,
    cottonCount2: 30,
    cottonPlies2: 1,
    twistContractionPct: 0,
    netWeightKg: 700,
  });
  assert.equal(distinctCounts.polyWeightKg, 0);
  assert.equal(distinctCounts.cottonWeightKg, 700);
  assert.equal(distinctCounts.conversion?.cotton1WeightKg, 300);
  assert.equal(distinctCounts.cottonWeight2Kg, 400);
  assert.equal(distinctCounts.conversion?.yarn1SharePct, 42.86);
  assert.equal(distinctCounts.conversion?.yarn2SharePct, 57.14);
});

test('formatFinalYarnRemark formats Poly+Cotton, Both Polyester, and Both Cotton remarks accurately', () => {
  assert.equal(formatFinalYarnRemark(40, 150, 1, 1, { composition: 'poly_cotton' }), '40s / 150D');
  assert.equal(formatFinalYarnRemark(0, 150, 0, 1, { composition: 'poly_poly', polyDenier2: 150, polyPlies2: 1 }), '150D / 150D');
  assert.equal(formatFinalYarnRemark(0, 150, 0, 1, { composition: 'poly_poly', polyDenier2: 75, polyPlies2: 2 }), '150D / 2×75D');
  assert.equal(formatFinalYarnRemark(40, 0, 1, 0, { composition: 'cotton_cotton', cottonCount2: 40, cottonPlies2: 1 }), '40s / 40s');
  assert.equal(formatFinalYarnRemark(40, 0, 1, 0, { composition: 'cotton_cotton', cottonCount2: 30, cottonPlies2: 2 }), '40s / 2×30s');
});

test('validateDispatchAgainstInward & stock buckets support Both Polyester and Both Cotton across same and distinct specs', () => {
  const polyOnlyParty: Party = {
    id: 'p-poly-only',
    name: 'Polyester Mill',
    phone: '9825100201',
    openingStockPolyKg: 0,
    openingStockCottonKg: 0,
    creditDays: 30,
    lastActivityMs: 1000,
    createdBy: 'u1',
  };
  const polyEntries: YarnEntry[] = [
    {
      id: 'in-150d', entryType: 'receive', partyId: 'p-poly-only', partyName: 'Polyester Mill',
      entryDate: '2026-12-01', challanNo: 'IN-P150', barcode: '', materialType: 'polyester',
      productName: '150D Polyester Raw', polyDenier: 150, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 700, polyWeightKg: 700, cottonWeightKg: 0,
      bagsCount: 23, packageUnit: 'cartons', ratePerKg: 0, status: 'approved',
      createdBy: 'u1', createdByName: 'Op', createdAtMs: 1000, updatedAtMs: 1000,
    },
    {
      id: 'in-75d', entryType: 'receive', partyId: 'p-poly-only', partyName: 'Polyester Mill',
      entryDate: '2026-12-01', challanNo: 'IN-P75', barcode: '', materialType: 'polyester',
      productName: '75D Polyester Raw', polyDenier: 75, polyPlies: 1, cottonCount: 0, cottonPlies: 0,
      twistContractionPct: 0, netWeightKg: 250, polyWeightKg: 250, cottonWeightKg: 0,
      bagsCount: 8, packageUnit: 'cartons', ratePerKg: 0, status: 'approved',
      createdBy: 'u1', createdByName: 'Op', createdAtMs: 1100, updatedAtMs: 1100,
    },
  ];

  // 1. Both Polyester 150D / 75D for 600 kg (400 kg 150D + 200 kg 75D) -> ALLOWED with 0 cotton stock
  const polyDistinctOk = validateDispatchAgainstInward(polyOnlyParty, polyEntries, 600, {
    polyDenier: 150,
    polyDenier2: 75,
    polyWeightKg: 600,
    polyWeight2Kg: 200,
    cottonCount: 0,
    cottonWeightKg: 0,
  });
  assert.equal(polyDistinctOk.allowed, true);
  assert.equal(polyDistinctOk.polyAllowed, true);
  assert.equal(polyDistinctOk.cottonAllowed, true);
  assert.deepEqual(polyDistinctOk.shortPolySpecs, []);

  // 2. Both Polyester 150D / 75D for 900 kg (600 kg 150D OK, 300 kg 75D > 250 kg SHORT) -> BLOCKED on 75D
  const polyDistinctShort = validateDispatchAgainstInward(polyOnlyParty, polyEntries, 900, {
    polyDenier: 150,
    polyDenier2: 75,
    polyWeightKg: 900,
    polyWeight2Kg: 300,
    cottonCount: 0,
    cottonWeightKg: 0,
  });
  assert.equal(polyDistinctShort.allowed, false);
  assert.equal(polyDistinctShort.polyAllowed, false);
  assert.deepEqual(polyDistinctShort.shortPolySpecs, [75]);
  assert.match(polyDistinctShort.messageEn, /Polyester 75D/i);

  // 3. After approving a 150D / 75D dispatch (400 kg 150D + 200 kg 75D), stock buckets deduct each denier accurately
  const entriesAfterPolyDispatch: YarnEntry[] = [
    ...polyEntries,
    {
      id: 'ds-pp-1', entryType: 'dispatch', partyId: 'p-poly-only', partyName: 'Polyester Mill',
      entryDate: '2026-12-03', challanNo: 'DS-PP1', barcode: '', materialType: 'combined',
      combinedComposition: 'poly_poly', productName: '150D / 75D',
      polyDenier: 150, polyPlies: 1, polyDenier2: 75, polyPlies2: 1, polyWeight2Kg: 200,
      cottonCount: 0, cottonPlies: 0, twistContractionPct: 0,
      netWeightKg: 600, polyWeightKg: 600, cottonWeightKg: 0,
      bagsCount: 12, packageUnit: 'bags', ratePerKg: 58, status: 'approved',
      createdBy: 'u1', createdByName: 'Op', createdAtMs: 1500, updatedAtMs: 1500,
    },
  ];
  const polySummary = getPartyStockByDenierAndCount(polyOnlyParty, entriesAfterPolyDispatch, {
    polyDenier: 150,
    polyDenier2: 75,
  });
  assert.equal(polySummary.selectedPoly.approvedKg, 300);
  assert.equal(polySummary.selectedPoly2?.approvedKg, 50);

  // 4. Both Cotton party with 0 polyester stock
  const cottonOnlyParty: Party = {
    id: 'p-cot-only',
    name: 'Cotton Spinners',
    phone: '9825100202',
    openingStockPolyKg: 0,
    openingStockCottonKg: 0,
    creditDays: 30,
    lastActivityMs: 1000,
    createdBy: 'u1',
  };
  const cottonEntries: YarnEntry[] = [
    {
      id: 'in-c40', entryType: 'receive', partyId: 'p-cot-only', partyName: 'Cotton Spinners',
      entryDate: '2026-12-01', challanNo: 'IN-C40', barcode: '', materialType: 'cotton',
      productName: '40s Cotton Raw', polyDenier: 0, polyPlies: 0, cottonCount: 40, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 400, polyWeightKg: 0, cottonWeightKg: 400,
      bagsCount: 8, packageUnit: 'bags', ratePerKg: 0, status: 'approved',
      createdBy: 'u1', createdByName: 'Op', createdAtMs: 1000, updatedAtMs: 1000,
    },
    {
      id: 'in-c30', entryType: 'receive', partyId: 'p-cot-only', partyName: 'Cotton Spinners',
      entryDate: '2026-12-01', challanNo: 'IN-C30', barcode: '', materialType: 'cotton',
      productName: '30s Cotton Raw', polyDenier: 0, polyPlies: 0, cottonCount: 30, cottonPlies: 1,
      twistContractionPct: 0, netWeightKg: 350, polyWeightKg: 0, cottonWeightKg: 350,
      bagsCount: 7, packageUnit: 'bags', ratePerKg: 0, status: 'approved',
      createdBy: 'u1', createdByName: 'Op', createdAtMs: 1100, updatedAtMs: 1100,
    },
  ];

  // Valid Both Cotton 40s / 30s (300 kg 40s + 350 kg 30s = 650 kg) -> ALLOWED with 0 polyester stock
  const cotOk = validateDispatchAgainstInward(cottonOnlyParty, cottonEntries, 650, {
    polyDenier: 0,
    polyWeightKg: 0,
    cottonCount: 40,
    cottonCount2: 30,
    cottonWeightKg: 650,
    cottonWeight2Kg: 350,
  });
  assert.equal(cotOk.allowed, true);
  assert.equal(cotOk.cottonAllowed, true);
  assert.deepEqual(cotOk.shortCottonSpecs, []);

  // Shortage on 30s Cotton (300 kg 40s OK, 400 kg 30s > 350 kg SHORT) -> BLOCKED on 30s
  const cotShort = validateDispatchAgainstInward(cottonOnlyParty, cottonEntries, 700, {
    polyDenier: 0,
    polyWeightKg: 0,
    cottonCount: 40,
    cottonCount2: 30,
    cottonWeightKg: 700,
    cottonWeight2Kg: 400,
  });
  assert.equal(cotShort.allowed, false);
  assert.equal(cotShort.cottonAllowed, false);
  assert.deepEqual(cotShort.shortCottonSpecs, [30]);
  assert.match(cotShort.messageEn, /Cotton 30s/i);

  // Same-count Both Cotton 40s / 40s merges both halves against single 40s bucket (450 kg > 400 kg -> BLOCKED)
  const cotSameShort = validateDispatchAgainstInward(cottonOnlyParty, cottonEntries, 450, {
    polyDenier: 0,
    polyWeightKg: 0,
    cottonCount: 40,
    cottonCount2: 40,
    cottonWeightKg: 450,
    cottonWeight2Kg: 225,
  });
  assert.equal(cotSameShort.allowed, false);
  assert.deepEqual(cotSameShort.shortCottonSpecs, [40]);
});

test('Admin Veto Billing creates direct bills with fixed 5% GST, overrides payment status, and edits locked paid bills cleanly', () => {
  const party: Party = {
    id: 'p-veto-bill',
    name: 'Amoba Textile',
    phone: '9825100101',
    openingStockPolyKg: 0,
    openingStockCottonKg: 0,
    creditDays: 30,
    lastActivityMs: 1000,
    createdBy: 'admin-1',
  };

  // 1. Direct Veto Bill created immediately as PAID (bypasses Paid Check approval)
  const directPaidDraft = buildVetoBillDraft({
    billNo: 'VETO-STX-2612-101',
    party,
    billingMonth: '2026-12',
    issueDate: '2026-12-08',
    lineItems: [
      { qualityName: '40s / 150D', dispatchKg: 500, ratePerKg: 70 },
      { qualityName: '150D / 75D', dispatchKg: 200, ratePerKg: 60 },
    ],
    initialPaymentStatus: 'paid',
    paymentNote: 'RTGS UTR #9901',
    vetoReason: 'Direct settlement invoice',
    createdBy: 'admin-1',
    approvedByName: 'Abhishek Sharma (Admin)',
  });

  // Subtotal = 35000 + 12000 = 47000; 5% GST = 2350; Grand Total = 49350
  assert.equal(directPaidDraft.isVetoBill, true);
  assert.equal(directPaidDraft.gstPct, 5);
  assert.equal(directPaidDraft.totalDispatchKg, 700);
  assert.equal(directPaidDraft.subtotalInr, 47000);
  assert.equal(directPaidDraft.totalAmountInr, 49350);
  assert.equal(directPaidDraft.paidAmountInr, 49350);
  assert.equal(directPaidDraft.paymentStatus, 'paid');
  assert.equal(directPaidDraft.paymentApprovalStatus, 'approved');
  assert.equal(directPaidDraft.paidApprovedBy, 'admin-1');
  assert.equal(directPaidDraft.dueDate, '2027-01-07');

  const bill: MonthlyBill = { id: 'bill-v1', ...directPaidDraft };

  // 2. Veto Edit on a PAID bill: increase rate -> total increases, paidAmountInr stays 49350 -> status cleanly adjusts to partial
  const editedHigher = applyVetoBillEdit(bill, {
    lineItems: [{ qualityName: '40s / 150D', dispatchKg: 1000, ratePerKg: 70 }],
    issueDate: '2026-12-08',
    dueDate: '2027-01-10',
    vetoReason: 'Revised weight post weighbridge audit',
  });
  // Subtotal = 70000; 5% GST = 3500; Grand Total = 73500; Paid = 49350 -> partial
  assert.equal(editedHigher.totalAmountInr, 73500);
  assert.equal(editedHigher.paidAmountInr, 49350);
  assert.equal(editedHigher.paymentStatus, 'partial');
  assert.equal(editedHigher.dueDate, '2027-01-10');

  // 3. Veto Edit reducing total below previously paid amount clamps paidAmountInr <= totalAmountInr
  const editedLower = applyVetoBillEdit(bill, {
    lineItems: [{ qualityName: '40s / 150D', dispatchKg: 300, ratePerKg: 60 }],
    vetoReason: 'Credit note reduction',
  });
  // Subtotal = 18000; 5% GST = 900; Grand Total = 18900; Paid clamped to 18900 -> paid
  assert.equal(editedLower.totalAmountInr, 18900);
  assert.equal(editedLower.paidAmountInr, 18900);
  assert.equal(editedLower.paymentStatus, 'paid');

  // 4. Veto Payment Override: reopen to pending -> set partial -> mark paid
  const reopened = applyVetoBillPaymentOverride(editedHigher, {
    action: 'reopen_pending',
    vetoReason: 'Cheque bounced',
    adminUid: 'admin-1',
    adminName: 'Abhishek Sharma',
  });
  assert.equal(reopened.paymentStatus, 'pending');
  assert.equal(reopened.paidAmountInr, 0);
  assert.equal(reopened.paymentApprovalStatus, 'none');

  const partial = applyVetoBillPaymentOverride(reopened, {
    action: 'set_partial',
    partialAmountInr: 25000,
    paymentNote: 'Part NEFT',
    vetoReason: 'Part settlement',
    adminUid: 'admin-1',
    adminName: 'Abhishek Sharma',
  });
  assert.equal(partial.paymentStatus, 'partial');
  assert.equal(partial.paidAmountInr, 25000);
  assert.equal(partial.paymentApprovalStatus, 'approved');

  const markedPaid = applyVetoBillPaymentOverride(partial, {
    action: 'mark_paid',
    paymentNote: 'Final RTGS',
    vetoReason: 'Full settlement verified by Admin',
    adminUid: 'admin-1',
    adminName: 'Abhishek Sharma',
  });
  assert.equal(markedPaid.paymentStatus, 'paid');
  assert.equal(markedPaid.paidAmountInr, 73500);
  assert.equal(markedPaid.paymentApprovalStatus, 'approved');
});

test('multi-party quality + allotted spindles split machine output accurately across all machine types and preserve TFO TPI', () => {
  const parties: Party[] = [
    { id: 'p1', name: 'Amoba Textile', phone: '9825100101', openingStockPolyKg: 500, openingStockCottonKg: 500, creditDays: 30, lastActivityMs: 100, createdBy: 'admin' },
    { id: 'p2', name: 'R K Textile', phone: '9825100109', openingStockPolyKg: 300, openingStockCottonKg: 300, creditDays: 30, lastActivityMs: 90, createdBy: 'admin' },
  ];

  // 1. Confirmed TFO machine (240 spindles, 1 kg/sp/day, 100% eff, 24h -> 240 kg/d total)
  // Allotted: 120 sp to p1 (40s / 150D, 22 TPI) + 80 sp to p2 (30s / 150D, 25 TPI) -> 40 sp free!
  const tfoSplit: Machine = {
    ...SEED_MACHINES[0],
    id: 'm-tfo-split',
    code: 'TFO-01',
    machineType: 'tfo',
    spindleCount: 240,
    spindleConfirmed: true,
    kgPerSpindlePerDay: 1.0,
    estimatedDailyKg: 240,
    efficiencyPct: 100,
    workingHoursPerDay: 24,
    runStatus: 'running',
    tpi: 22,
    allocations: [
      { id: 'a1', partyId: 'p1', partyName: 'Amoba Textile', qualityName: '40s / 150D', allottedSpindles: 120, tpi: 22 },
      { id: 'a2', partyId: 'p2', partyName: 'R K Textile', qualityName: '30s / 150D', allottedSpindles: 80, tpi: 25 },
    ],
    approvalStatus: 'approved',
  };

  assert.equal(getMachineAllottedSpindles(tfoSplit), 200);
  assert.equal(getMachineFreeSpindles(tfoSplit), 40);
  assert.equal(machineHasParty(tfoSplit, 'p1'), true);
  assert.equal(machineHasParty(tfoSplit, 'p2'), true);
  assert.equal(machineMatchesSearch(tfoSplit, '25 tpi'), true);
  assert.equal(machineMatchesSearch(tfoSplit, '30s / 150D'), true);

  const effTfo = getEffectiveMachineAllocations(tfoSplit);
  assert.equal(calculateAllocationDailyOutputKg(tfoSplit, effTfo[0], effTfo), 120);
  assert.equal(calculateAllocationDailyOutputKg(tfoSplit, effTfo[1], effTfo), 80);

  // 2. Non-TFO machine with unconfirmed spindles (Combinator, est 300 kg/d, split 36 sp + 24 sp = 60% / 40%)
  const combSplit: Machine = {
    ...SEED_MACHINES[8],
    id: 'm-comb-split',
    code: 'COMB-01',
    machineType: 'combinator',
    spindleCount: null,
    spindleConfirmed: false,
    estimatedDailyKg: 300,
    efficiencyPct: 100,
    workingHoursPerDay: 24,
    runStatus: 'running',
    allocations: [
      { id: 'c1', partyId: 'p1', partyName: 'Amoba Textile', qualityName: '40s / 150D', allottedSpindles: 36 },
      { id: 'c2', partyId: 'p2', partyName: 'R K Textile', qualityName: '30s / 150D', allottedSpindles: 24 },
    ],
    approvalStatus: 'approved',
  };

  assert.equal(getMachineFreeSpindles(combSplit), null);
  const effComb = getEffectiveMachineAllocations(combSplit);
  assert.equal(effComb[0].tpi, undefined);
  assert.equal(calculateAllocationDailyOutputKg(combSplit, effComb[0], effComb), 180);
  assert.equal(calculateAllocationDailyOutputKg(combSplit, effComb[1], effComb), 120);

  // 3. Party-wise Production Forecast propagates allotted spindles, qualities, TFO TPI, and proportional output
  const forecast = buildPartyProductionForecast({
    parties,
    entries: [],
    machines: [tfoSplit, combSplit],
    horizonDays: 10,
    asOfDate: '2026-12-08',
  });

  const p1 = forecast.rows.find((r) => r.partyId === 'p1')!;
  const p2 = forecast.rows.find((r) => r.partyId === 'p2')!;

  assert.equal(p1.primaryDailyOutputKg, 120);
  assert.equal(p1.auxiliaryDailyCapacityKg, 180);
  assert.equal(p1.allottedSpindlesTotal, 156);
  assert.equal(p1.horizonOutputKg, 1200);
  assert.equal(p1.allocationDetails.find((d) => d.machineCode === 'TFO-01')?.tpi, 22);
  assert.equal(p1.allocationDetails.find((d) => d.machineCode === 'COMB-01')?.tpi, undefined);

  assert.equal(p2.primaryDailyOutputKg, 80);
  assert.equal(p2.auxiliaryDailyCapacityKg, 120);
  assert.equal(p2.allottedSpindlesTotal, 104);
  assert.equal(p2.horizonOutputKg, 800);
  assert.equal(p2.allocationDetails.find((d) => d.machineCode === 'TFO-01')?.tpi, 25);

  // 4. Validation rejects over-allocation (> spindleCount), empty quality, non-positive spindles, and invalid TPI
  const overAlloc = validateMachineAllocations({
    machineType: 'tfo',
    spindleCount: 240,
    allocations: [
      { id: 'x1', partyId: 'p1', partyName: 'Amoba Textile', qualityName: '40s / 150D', allottedSpindles: 160, tpi: 20 },
      { id: 'x2', partyId: 'p2', partyName: 'R K Textile', qualityName: '30s / 150D', allottedSpindles: 100, tpi: 22 },
    ],
  });
  assert.equal(overAlloc.valid, false);
  assert.match(overAlloc.error ?? '', /exceed machine spindle count/i);

  const badTpi = validateMachineAllocations({
    machineType: 'tfo',
    spindleCount: 240,
    allocations: [
      { id: 'x1', partyId: 'p1', partyName: 'Amoba Textile', qualityName: '40s / 150D', allottedSpindles: 120, tpi: 350 },
    ],
  });
  assert.equal(badTpi.valid, false);
  assert.match(badTpi.error ?? '', /TPI must be between 1 and 200/i);

  const validNonTfo = validateMachineAllocations({
    machineType: 'sz',
    spindleCount: 180,
    allocations: [
      { id: 's1', partyId: 'p1', partyName: 'Amoba Textile', qualityName: '60s / 75D', allottedSpindles: 100 },
      { id: 's2', partyId: 'p2', partyName: 'R K Textile', qualityName: '40s / 150D', allottedSpindles: 80 },
    ],
  });
  assert.equal(validNonTfo.valid, true);
  assert.equal(validNonTfo.totalAllotted, 180);
  assert.equal(validNonTfo.freeSpindles, 0);

  // 5. Primary assignment sync selects largest-spindle party
  const synced = syncPrimaryAssignmentFromAllocations([
    { id: 'z1', partyId: 'p2', partyName: 'R K Textile', qualityName: '30s / 150D', allottedSpindles: 60 },
    { id: 'z2', partyId: 'p1', partyName: 'Amoba Textile', qualityName: '40s / 150D', allottedSpindles: 140 },
  ]);
  assert.equal(synced.assignedPartyId, 'p1');
  assert.equal(synced.assignedYarnSpec, '40s / 150D');
});

test('generateNextLotNo generates unique sequential lot numbers per entry type and polyester sub-type', () => {
  assert.equal(generateNextLotNo([], '2026-12-13', 'receive', 'polyester', 'filament'), 'LOT-2612-PF001');
  assert.equal(generateNextLotNo([], '2026-12-13', 'receive', 'polyester', 'mono'), 'LOT-2612-PM001');
  assert.equal(generateNextLotNo([], '2026-12-13', 'receive', 'cotton'), 'LOT-2612-CT001');
  assert.equal(generateNextLotNo([], '2026-12-13', 'return', 'polyester', 'mono'), 'LOT-2612-RT001');
  assert.equal(generateNextLotNo([], '2026-12-13', 'dispatch', 'combined'), 'LOT-2612-DS001');

  const existing: Array<{ lotNo?: string }> = [
    { lotNo: 'LOT-2612-PF001' },
    { lotNo: 'LOT-2612-PF004' },
    { lotNo: 'LOT-2612-PM002' },
    { lotNo: 'LOT-2612-DS009' },
  ];
  assert.equal(generateNextLotNo(existing, '2026-12-13', 'receive', 'polyester', 'filament'), 'LOT-2612-PF005');
  assert.equal(generateNextLotNo(existing, '2026-12-13', 'receive', 'polyester', 'mono'), 'LOT-2612-PM003');
  assert.equal(generateNextLotNo(existing, '2026-12-13', 'dispatch', 'combined'), 'LOT-2612-DS010');
});

test('resolvePolyesterSubType and formatInwardProductName handle Filament, Mono, Cotton, and legacy entries', () => {
  assert.equal(
    resolvePolyesterSubType({ materialType: 'polyester', polyesterType: 'mono', productName: '75D Polyester Mono' }),
    'mono'
  );
  assert.equal(
    resolvePolyesterSubType({ materialType: 'polyester', polyesterType: 'filament', productName: '150D Polyester Filament' }),
    'filament'
  );
  assert.equal(resolvePolyesterSubType({ materialType: 'polyester', productName: '75D Polyester Mono' }), 'mono');
  assert.equal(resolvePolyesterSubType({ materialType: 'polyester', productName: '150D Polyester Raw' }), 'filament');
  assert.equal(resolvePolyesterSubType({ materialType: 'cotton', productName: '40s Cotton Raw' }), undefined);
  assert.equal(resolvePolyesterSubType({ materialType: 'combined', productName: '40s / 150D' }), undefined);

  assert.equal(formatInwardProductName('polyester', 150, 'filament'), '150D Polyester Filament');
  assert.equal(formatInwardProductName('polyester', 75, 'mono'), '75D Polyester Mono');
  assert.equal(formatInwardProductName('cotton', 40), '40s Cotton Raw');
});

test('summarizeInwardByMaterial separates Polyester Filament, Polyester Mono, and Cotton accurately', () => {
  const mk = (overrides: Partial<YarnEntry>): YarnEntry => ({
    id: 'e-1',
    entryType: 'receive',
    partyId: 'p-1',
    partyName: 'Amoba Textile',
    entryDate: '2026-12-10',
    challanNo: 'IN-1',
    lotNo: 'LOT-2612-PF001',
    barcode: '',
    materialType: 'polyester',
    polyesterType: 'filament',
    productName: '150D Polyester Filament',
    polyDenier: 150,
    polyPlies: 1,
    cottonCount: 0,
    cottonPlies: 0,
    twistContractionPct: 0,
    netWeightKg: 500,
    polyWeightKg: 500,
    cottonWeightKg: 0,
    bagsCount: 16,
    packageUnit: 'cartons',
    ratePerKg: 0,
    status: 'approved',
    createdBy: 'u1',
    createdByName: 'Op',
    createdAtMs: 1000,
    updatedAtMs: 1000,
    ...overrides,
  });

  const sample: YarnEntry[] = [
    mk({ id: 'pf-1', polyesterType: 'filament', polyDenier: 150, netWeightKg: 500, polyWeightKg: 500, bagsCount: 16 }),
    mk({ id: 'pf-rt', entryType: 'return', polyesterType: 'filament', polyDenier: 150, netWeightKg: 100, polyWeightKg: 100, bagsCount: 3 }),
    mk({ id: 'pm-1', polyesterType: 'mono', polyDenier: 75, productName: '75D Polyester Mono', netWeightKg: 300, polyWeightKg: 300, bagsCount: 10 }),
    mk({ id: 'pm-pending', polyesterType: 'mono', polyDenier: 100, productName: '100D Polyester Mono', netWeightKg: 200, polyWeightKg: 200, bagsCount: 7, status: 'pending' }),
    mk({ id: 'ct-1', materialType: 'cotton', polyesterType: undefined, polyDenier: 0, cottonCount: 40, cottonPlies: 1, productName: '40s Cotton Raw', netWeightKg: 450, polyWeightKg: 0, cottonWeightKg: 450, bagsCount: 9, packageUnit: 'bags' }),
    mk({ id: 'ds-1', entryType: 'dispatch', materialType: 'combined', polyesterType: undefined, netWeightKg: 250, polyWeightKg: 130, cottonWeightKg: 120 }),
  ];

  const summary = summarizeInwardByMaterial(sample);
  assert.equal(summary.polyesterFilament.approvedReceiveKg, 500);
  assert.equal(summary.polyesterFilament.approvedReturnKg, 100);
  assert.equal(summary.polyesterFilament.netApprovedKg, 400);
  assert.equal(summary.polyesterFilament.lotsCount, 2);
  assert.equal(summary.polyesterFilament.packagesCount, 16);
  assert.deepEqual(summary.polyesterFilament.specs, ['150D']);

  assert.equal(summary.polyesterMono.approvedReceiveKg, 300);
  assert.equal(summary.polyesterMono.netApprovedKg, 300);
  assert.equal(summary.polyesterMono.lotsCount, 1);
  assert.equal(summary.polyesterMono.pendingCount, 1);
  assert.equal(summary.polyesterMono.pendingKg, 200);
  assert.deepEqual(summary.polyesterMono.specs, ['75D', '100D']);

  assert.equal(summary.cotton.approvedReceiveKg, 450);
  assert.equal(summary.cotton.netApprovedKg, 450);
  assert.equal(summary.cotton.lotsCount, 1);
  assert.deepEqual(summary.cotton.specs, ['40s']);

  assert.equal(summary.totalInwardNetKg, 1150);

  // Verify every seed entry has a unique lotNo and seed data contains both Filament and Mono
  const seedLots = SEED_ENTRIES.map((e) => e.lotNo).filter(Boolean);
  assert.equal(seedLots.length, SEED_ENTRIES.length);
  assert.equal(new Set(seedLots).size, SEED_ENTRIES.length);
  const seedSummary = summarizeInwardByMaterial(SEED_ENTRIES);
  assert.ok(seedSummary.polyesterFilament.approvedReceiveKg > 0);
  assert.ok(seedSummary.polyesterMono.approvedReceiveKg > 0);

  // Verify searchEntriesByChallan also matches lotNo
  const byLot = searchEntriesByChallan(SEED_ENTRIES, SEED_ENTRIES[0].lotNo ?? '');
  assert.equal(byLot.length, 1);
  assert.equal(byLot[0].id, SEED_ENTRIES[0].id);
});

test('Billed by Party Name defaults to Neelam Textile, deduplicates options, and propagates across consolidated, Veto, and WhatsApp bills', () => {
  assert.equal(DEFAULT_BILLED_BY_PARTY_NAME, 'Neelam Textile');
  assert.equal(resolveBilledByPartyName(undefined), 'Neelam Textile');
  assert.equal(resolveBilledByPartyName('   '), 'Neelam Textile');
  assert.equal(resolveBilledByPartyName('A'), 'Neelam Textile');
  assert.equal(resolveBilledByPartyName('  Neelam Yarns LLP  '), 'Neelam Yarns LLP');

  const sampleParties: Party[] = [
    { id: 'p1', name: 'R K Textile', phone: '9825100109', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: 100, createdBy: 'admin' },
    { id: 'p2', name: 'Amoba Textile', phone: '9825100101', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: 200, createdBy: 'admin' },
    { id: 'p3', name: 'neelam textile', phone: '9825100199', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: 300, createdBy: 'admin' },
  ];
  const priorBills: MonthlyBill[] = [
    {
      id: 'b-1',
      billNo: 'STX-2612-001',
      partyId: 'p2',
      partyName: 'Amoba Textile',
      billedByPartyName: 'Neelam Yarns LLP',
      billingMonth: '2026-12',
      totalDispatchKg: 100,
      subtotalInr: 6400,
      gstPct: 5,
      totalAmountInr: 6720,
      paidAmountInr: 0,
      issueDate: '2026-12-05',
      dueDate: '2027-01-04',
      paymentStatus: 'pending',
      createdBy: 'admin',
    },
    {
      id: 'b-2',
      billNo: 'STX-2612-002',
      partyId: 'p1',
      partyName: 'R K Textile',
      billedByPartyName: 'Amoba Textile',
      billingMonth: '2026-12',
      totalDispatchKg: 100,
      subtotalInr: 6400,
      gstPct: 5,
      totalAmountInr: 6720,
      paidAmountInr: 0,
      issueDate: '2026-12-05',
      dueDate: '2027-01-04',
      paymentStatus: 'pending',
      createdBy: 'admin',
    },
  ];

  // Client parties and arbitrary bill names must NOT appear; only Neelam Textile + added Billed-by Parties
  const options = buildBilledByPartyOptions(sampleParties, priorBills, [
    {
      id: DEFAULT_BILLED_BY_PARTY_ID,
      name: DEFAULT_BILLED_BY_PARTY_NAME,
      isDefault: true,
      createdBy: 'seed',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    {
      id: 'bbp-yarns',
      name: 'Neelam Yarns LLP',
      isDefault: false,
      createdBy: 'admin',
      createdAtMs: 2,
      updatedAtMs: 2,
    },
  ]);
  assert.equal(options.defaultName, 'Neelam Textile');
  assert.deepEqual(options.partyNames, []);
  assert.deepEqual(options.savedCustomNames, ['Neelam Yarns LLP']);

  // Consolidated bill defaults to Neelam Textile when billedByPartyName is omitted
  const defaultConsolidated = buildSinglePartyConsolidatedBill({
    party: sampleParties[1],
    billingMonth: '2026-12',
    selectedChallans: [
      {
        entryId: 'e1',
        challanNo: 'DS-9901',
        entryDate: '2026-12-06',
        partyId: 'p2',
        partyName: 'Amoba Textile',
        qualityName: '40s / 150D',
        bagsCount: 5,
        combinedWeightKg: 300,
        suggestedRatePerKg: 64,
      },
    ],
    qualityRates: { '40s / 150D': 64 },
    issueDate: '2026-12-08',
  });
  assert.equal(defaultConsolidated.billedByPartyName, 'Neelam Textile');

  // Consolidated bill respects custom Billed By Party
  const customConsolidated = buildSinglePartyConsolidatedBill({
    party: sampleParties[1],
    billedByPartyName: 'Neelam Yarns LLP',
    billingMonth: '2026-12',
    selectedChallans: [
      {
        entryId: 'e1',
        challanNo: 'DS-9901',
        entryDate: '2026-12-06',
        partyId: 'p2',
        partyName: 'Amoba Textile',
        qualityName: '40s / 150D',
        bagsCount: 5,
        combinedWeightKg: 300,
        suggestedRatePerKg: 64,
      },
    ],
    qualityRates: { '40s / 150D': 64 },
    issueDate: '2026-12-08',
  });
  assert.equal(customConsolidated.billedByPartyName, 'Neelam Yarns LLP');

  // Veto bill draft + edit preserve and update billedByPartyName
  const vetoDraft = buildVetoBillDraft({
    billNo: 'VETO-2612-01',
    party: sampleParties[0],
    billingMonth: '2026-12',
    issueDate: '2026-12-08',
    lineItems: [{ qualityName: '40s / 150D', dispatchKg: 200, ratePerKg: 65 }],
    createdBy: 'admin-1',
  });
  assert.equal(vetoDraft.billedByPartyName, 'Neelam Textile');

  const editedVeto = applyVetoBillEdit(
    { id: 'vb-1', ...vetoDraft },
    {
      billedByPartyName: 'Shree Neelam Twisters',
      lineItems: [{ qualityName: '40s / 150D', dispatchKg: 200, ratePerKg: 65 }],
    }
  );
  assert.equal(editedVeto.billedByPartyName, 'Shree Neelam Twisters');

  // WhatsApp bill message includes Billed By Party in both English and Hindi
  const waEn = buildBillWhatsAppMessage(editedVeto, 'en');
  assert.ok(waEn.includes('Party: R K Textile\nBilled By: Shree Neelam Twisters'));
  const waHi = buildBillWhatsAppMessage(editedVeto, 'hi');
  assert.ok(waHi.includes('पार्टी: R K Textile\nबिलकर्ता पार्टी: Shree Neelam Twisters'));

  // All seed bills default to Neelam Textile
  assert.ok(SEED_BILLS.every((b) => b.billedByPartyName === 'Neelam Textile'));
});

test('Billed by Party Add & Delete validation protects Neelam Textile default and syncs dropdown options', () => {
  const initialList = [
    {
      id: DEFAULT_BILLED_BY_PARTY_ID,
      name: DEFAULT_BILLED_BY_PARTY_NAME,
      isDefault: true,
      createdBy: 'seed',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
  ];

  // Empty / short name rejected
  const shortRes = validateBilledByPartyDraft({ name: 'A' }, initialList);
  assert.equal(shortRes.valid, false);

  // Duplicate of default Neelam Textile (case-insensitive) rejected
  const dupDefault = validateBilledByPartyDraft({ name: '  neelam textile  ' }, initialList);
  assert.equal(dupDefault.valid, false);

  // Valid custom firm accepted & GSTIN normalized uppercase
  const validRes = validateBilledByPartyDraft(
    { name: '  Neelam   Yarns LLP ', gstin: ' 24aabcn1234f1z5 ' },
    initialList
  );
  assert.equal(validRes.valid, true);
  if (validRes.valid) {
    assert.equal(validRes.normalizedName, 'Neelam Yarns LLP');
    assert.equal(validRes.normalizedGstin, '24AABCN1234F1Z5');
  }

  const withAdded = [
    ...initialList,
    {
      id: 'bbp-custom-1',
      name: 'Neelam Yarns LLP',
      gstin: '24AABCN1234F1Z5',
      isDefault: false,
      createdBy: 'admin-1',
      createdAtMs: 2,
      updatedAtMs: 2,
    },
  ];

  // Duplicate of added custom firm rejected
  const dupCustom = validateBilledByPartyDraft({ name: 'neelam yarns llp' }, withAdded);
  assert.equal(dupCustom.valid, false);

  // Default Neelam Textile cannot be deleted
  const delDefault = checkBilledByPartyCanBeDeleted(DEFAULT_BILLED_BY_PARTY_ID, withAdded);
  assert.equal(delDefault.allowed, false);

  // Added custom firm CAN be deleted
  const delCustom = checkBilledByPartyCanBeDeleted('bbp-custom-1', withAdded);
  assert.equal(delCustom.allowed, true);

  // Managed list controls dropdown options cleanly (even if old bill references deleted name)
  const historicBills: MonthlyBill[] = [
    {
      ...SEED_BILLS[0],
      billedByPartyName: 'Neelam Yarns LLP',
    },
  ];
  const clientParties: Party[] = [
    {
      id: 'cp-1',
      name: 'Amoba Textile',
      phone: '9825100101',
      openingStockPolyKg: 0,
      openingStockCottonKg: 0,
      creditDays: 30,
      lastActivityMs: 1,
      createdBy: 'seed',
    },
    {
      id: 'cp-2',
      name: 'R K Textile',
      phone: '9825100102',
      openingStockPolyKg: 0,
      openingStockCottonKg: 0,
      creditDays: 30,
      lastActivityMs: 2,
      createdBy: 'seed',
    },
  ];
  const optsBeforeDelete = buildBilledByPartyOptions(clientParties, historicBills, withAdded);
  assert.deepEqual(optsBeforeDelete.savedCustomNames, ['Neelam Yarns LLP']);
  assert.deepEqual(optsBeforeDelete.partyNames, []);

  const afterDelete = withAdded.filter((item) => item.id !== 'bbp-custom-1');
  const optsAfterDelete = buildBilledByPartyOptions(clientParties, historicBills, afterDelete);
  assert.deepEqual(optsAfterDelete.savedCustomNames, []);
  assert.deepEqual(optsAfterDelete.partyNames, []);
  assert.equal(optsAfterDelete.defaultName, 'Neelam Textile');
});

test('TFO machine supports Upper Deck and Lower Deck with individual pulley size, TPI, and individual party', () => {
  const parties: Party[] = [
    {
      id: 'p-upper',
      name: 'Amoba Textile',
      phone: '9825100101',
      openingStockPolyKg: 800,
      openingStockCottonKg: 800,
      creditDays: 30,
      lastActivityMs: 1000,
      createdBy: 'admin',
    },
    {
      id: 'p-lower',
      name: 'R K Textile',
      phone: '9825100109',
      openingStockPolyKg: 600,
      openingStockCottonKg: 600,
      creditDays: 30,
      lastActivityMs: 1000,
      createdBy: 'admin',
    },
  ];

  const tfoDeckMachine: Machine = {
    id: 'mach-tfo-deck-test',
    code: 'TFO-99',
    name: 'TFO Machine 99',
    machineType: 'tfo',
    spindleCount: 240,
    spindleConfirmed: true,
    kgPerSpindlePerDay: 1.0,
    estimatedDailyKg: 240,
    efficiencyPct: 100,
    workingHoursPerDay: 24,
    runStatus: 'running',
    tpi: 20,
    allocations: [
      {
        id: 'u-1',
        deck: 'upper',
        partyId: 'p-upper',
        partyName: 'Amoba Textile',
        qualityName: '40s / 150D',
        allottedSpindles: 120,
        pulleySize: '125 mm',
        tpi: 22,
      },
      {
        id: 'l-1',
        deck: 'lower',
        partyId: 'p-lower',
        partyName: 'R K Textile',
        qualityName: '30s / 100D',
        allottedSpindles: 120,
        pulleySize: '110 mm',
        tpi: 25,
      },
    ],
    approvalStatus: 'approved',
    deleteApprovalStatus: 'none',
    createdBy: 'admin',
    createdByName: 'Admin',
    createdAtMs: 1000,
    updatedAtMs: 1000,
  };

  // 1. Effective allocations preserve deck, pulleySize, and individual TPI
  const eff = getEffectiveMachineAllocations(tfoDeckMachine);
  assert.equal(eff.length, 2);
  assert.equal(eff[0].deck, 'upper');
  assert.equal(eff[0].pulleySize, '125 mm');
  assert.equal(eff[0].tpi, 22);
  assert.equal(eff[1].deck, 'lower');
  assert.equal(eff[1].pulleySize, '110 mm');
  assert.equal(eff[1].tpi, 25);

  // 2. Search matches Upper Deck, Lower Deck, pulley size, and TPI
  assert.equal(machineMatchesSearch(tfoDeckMachine, 'upper deck'), true);
  assert.equal(machineMatchesSearch(tfoDeckMachine, 'lower deck'), true);
  assert.equal(machineMatchesSearch(tfoDeckMachine, '125 mm'), true);
  assert.equal(machineMatchesSearch(tfoDeckMachine, '110 mm'), true);
  assert.equal(machineMatchesSearch(tfoDeckMachine, '25 tpi'), true);
  assert.equal(machineMatchesSearch(tfoDeckMachine, '999 mm'), false);

  // 3. Party-wise forecast propagates deck, pulleySize, TPI, and splits output accurately
  const forecast = buildPartyProductionForecast({
    parties,
    entries: [],
    machines: [tfoDeckMachine],
    horizonDays: 10,
    asOfDate: '2026-12-13',
  });
  const upperPartyRow = forecast.rows.find((r) => r.partyId === 'p-upper')!;
  const lowerPartyRow = forecast.rows.find((r) => r.partyId === 'p-lower')!;
  assert.equal(upperPartyRow.primaryDailyOutputKg, 120);
  assert.equal(upperPartyRow.allocationDetails[0].deck, 'upper');
  assert.equal(upperPartyRow.allocationDetails[0].pulleySize, '125 mm');
  assert.equal(upperPartyRow.allocationDetails[0].tpi, 22);

  assert.equal(lowerPartyRow.primaryDailyOutputKg, 120);
  assert.equal(lowerPartyRow.allocationDetails[0].deck, 'lower');
  assert.equal(lowerPartyRow.allocationDetails[0].pulleySize, '110 mm');
  assert.equal(lowerPartyRow.allocationDetails[0].tpi, 25);

  // 4. Validation accepts valid Upper/Lower deck rows and rejects overlong pulley size
  const validDeck = validateMachineAllocations({
    machineType: 'tfo',
    spindleCount: 240,
    allocations: tfoDeckMachine.allocations!,
  });
  assert.equal(validDeck.valid, true);
  assert.equal(validDeck.totalAllotted, 240);
  assert.equal(validDeck.freeSpindles, 0);

  const badPulley = validateMachineAllocations({
    machineType: 'tfo',
    spindleCount: 240,
    allocations: [
      {
        id: 'u-bad',
        deck: 'upper',
        partyId: 'p-upper',
        partyName: 'Amoba Textile',
        qualityName: '40s / 150D',
        allottedSpindles: 120,
        pulleySize: '12345678901234567890123456789012345',
        tpi: 22,
      },
    ],
  });
  assert.equal(badPulley.valid, false);
  assert.match(badPulley.error ?? '', /Pulley size must be 32 characters or fewer/i);

  // 5. Seeded TFO machines include Upper & Lower Deck allocations with pulleySize & TPI
  const seededTfo04 = SEED_MACHINES.find((m) => m.code === 'TFO-04');
  assert.ok(seededTfo04);
  const seededAllocs = getEffectiveMachineAllocations(seededTfo04!);
  assert.equal(seededAllocs.some((a) => a.deck === 'upper' && Boolean(a.pulleySize)), true);
  assert.equal(seededAllocs.some((a) => a.deck === 'lower' && Boolean(a.pulleySize)), true);
});

test('Machine production dependency chain: Combinator depends on raw material and TFO depends on Combinator production', () => {
  const parties: Party[] = [
    {
      id: 'p-synced',
      name: 'Synced Textile',
      phone: '9999900001',
      openingStockPolyKg: 6000,
      openingStockCottonKg: 4000,
      creditDays: 30,
      lastActivityMs: 1,
      createdBy: 'admin',
    },
    {
      id: 'p-bottleneck',
      name: 'Bottleneck Mills',
      phone: '9999900002',
      openingStockPolyKg: 5000,
      openingStockCottonKg: 5000,
      creditDays: 30,
      lastActivityMs: 2,
      createdBy: 'admin',
    },
    {
      id: 'p-low-raw',
      name: 'Low Raw Yarn Co',
      phone: '9999900003',
      openingStockPolyKg: 300,
      openingStockCottonKg: 200,
      creditDays: 30,
      lastActivityMs: 3,
      createdBy: 'admin',
    },
    {
      id: 'p-no-raw',
      name: 'Zero Raw Fabrics',
      phone: '9999900004',
      openingStockPolyKg: 0,
      openingStockCottonKg: 0,
      creditDays: 30,
      lastActivityMs: 4,
      createdBy: 'admin',
    },
    {
      id: 'p-no-comb',
      name: 'No Combinator Mills',
      phone: '9999900005',
      openingStockPolyKg: 4000,
      openingStockCottonKg: 2000,
      creditDays: 30,
      lastActivityMs: 5,
      createdBy: 'admin',
    },
  ];

  const baseComb = {
    ...SEED_MACHINES.find((m) => m.machineType === 'combinator')!,
    efficiencyPct: 100,
    workingHoursPerDay: 24,
  };
  const baseTfo = {
    ...SEED_MACHINES.find((m) => m.machineType === 'tfo')!,
    efficiencyPct: 100,
    workingHoursPerDay: 24,
  };
  const baseSz = {
    ...SEED_MACHINES.find((m) => m.machineType === 'sz')!,
    efficiencyPct: 100,
    workingHoursPerDay: 24,
  };

  const machines: Machine[] = [
    // 1. Synced: 10,000 kg raw -> COMB 400 kg/d -> TFO 300 kg/d (Synced)
    {
      ...baseComb,
      id: 'm-comb-sync',
      code: 'COMB-S1',
      estimatedDailyKg: 400,
      runStatus: 'running',
      allocations: undefined,
      assignedPartyId: 'p-synced',
      assignedPartyName: 'Synced Textile',
      assignedYarnSpec: '40s / 150D',
    },
    {
      ...baseTfo,
      id: 'm-tfo-sync',
      code: 'TFO-S1',
      estimatedDailyKg: 300,
      runStatus: 'running',
      allocations: undefined,
      assignedPartyId: 'p-synced',
      assignedPartyName: 'Synced Textile',
      assignedYarnSpec: '40s / 150D',
    },
    // 2. Bottleneck: 10,000 kg raw -> COMB 300 kg/d -> TFO 400 kg/d (shortfall 100 kg/d)
    {
      ...baseComb,
      id: 'm-comb-bn',
      code: 'COMB-B1',
      estimatedDailyKg: 300,
      runStatus: 'running',
      allocations: undefined,
      assignedPartyId: 'p-bottleneck',
      assignedPartyName: 'Bottleneck Mills',
      assignedYarnSpec: '30s / 150D',
    },
    {
      ...baseTfo,
      id: 'm-tfo-bn',
      code: 'TFO-B1',
      estimatedDailyKg: 400,
      runStatus: 'running',
      allocations: undefined,
      assignedPartyId: 'p-bottleneck',
      assignedPartyName: 'Bottleneck Mills',
      assignedYarnSpec: '30s / 150D',
    },
    // 3. Low Raw: 500 kg raw -> COMB 300 kg/d -> TFO 250 kg/d (15d horizon capped at 500 kg!)
    {
      ...baseComb,
      id: 'm-comb-low',
      code: 'COMB-L1',
      estimatedDailyKg: 300,
      runStatus: 'running',
      allocations: undefined,
      assignedPartyId: 'p-low-raw',
      assignedPartyName: 'Low Raw Yarn Co',
      assignedYarnSpec: '40s / 150D',
    },
    {
      ...baseTfo,
      id: 'm-tfo-low',
      code: 'TFO-L1',
      estimatedDailyKg: 250,
      runStatus: 'running',
      allocations: undefined,
      assignedPartyId: 'p-low-raw',
      assignedPartyName: 'Low Raw Yarn Co',
      assignedYarnSpec: '40s / 150D',
    },
    // 4. Zero Raw: 0 kg raw -> COMB 350 kg/d (0 effective!) -> TFO 200 kg/d (blocked_no_raw!)
    {
      ...baseComb,
      id: 'm-comb-zero',
      code: 'COMB-Z1',
      estimatedDailyKg: 350,
      runStatus: 'running',
      allocations: undefined,
      assignedPartyId: 'p-no-raw',
      assignedPartyName: 'Zero Raw Fabrics',
      assignedYarnSpec: '40s / 150D',
    },
    {
      ...baseTfo,
      id: 'm-tfo-zero',
      code: 'TFO-Z1',
      estimatedDailyKg: 200,
      runStatus: 'running',
      allocations: undefined,
      assignedPartyId: 'p-no-raw',
      assignedPartyName: 'Zero Raw Fabrics',
      assignedYarnSpec: '40s / 150D',
    },
    // 5. No Combinator: 6,000 kg raw -> no COMB -> TFO 220 kg/d (blocked_no_combinator!)
    {
      ...baseTfo,
      id: 'm-tfo-nocomb',
      code: 'TFO-N1',
      estimatedDailyKg: 220,
      runStatus: 'running',
      allocations: undefined,
      assignedPartyId: 'p-no-comb',
      assignedPartyName: 'No Combinator Mills',
      assignedYarnSpec: '30s / 100D',
    },
    // Non-dependent S&Z machine returns null from floor helper
    {
      ...baseSz,
      id: 'm-sz-other',
      code: 'SZ-O1',
      estimatedDailyKg: 150,
      runStatus: 'running',
      allocations: undefined,
      assignedPartyId: 'p-synced',
      assignedPartyName: 'Synced Textile',
    },
  ];

  const report = buildPartyProductionForecast({
    parties,
    entries: [],
    machines,
    horizonDays: 15,
    asOfDate: '2026-12-14',
  });

  // 1. Synced party
  const syncedRow = report.rows.find((r) => r.partyId === 'p-synced')!;
  assert.equal(syncedRow.combinatorRatedDailyKg, 400);
  assert.equal(syncedRow.combinatorEffectiveDailyKg, 400);
  assert.equal(syncedRow.combinatorHorizonOutputKg, 6000);
  assert.equal(syncedRow.combinatorStatus, 'active');
  assert.equal(syncedRow.tfoRatedDailyKg, 300);
  assert.equal(syncedRow.tfoEffectiveDailyKg, 300);
  assert.equal(syncedRow.tfoHorizonOutputKg, 4500);
  assert.equal(syncedRow.tfoShortfallDailyKg, 0);
  assert.equal(syncedRow.tfoDependencyStatus, 'synced');

  // 2. Combinator bottleneck party
  const bnRow = report.rows.find((r) => r.partyId === 'p-bottleneck')!;
  assert.equal(bnRow.combinatorEffectiveDailyKg, 300);
  assert.equal(bnRow.tfoRatedDailyKg, 400);
  assert.equal(bnRow.tfoEffectiveDailyKg, 300);
  assert.equal(bnRow.tfoShortfallDailyKg, 100);
  assert.equal(bnRow.tfoHorizonOutputKg, 4500);
  assert.equal(bnRow.tfoDependencyStatus, 'combinator_bottleneck');

  // 3. Low raw material party (500 kg caps both Combinator and TFO 15-day horizon output at 500 kg)
  const lowRow = report.rows.find((r) => r.partyId === 'p-low-raw')!;
  assert.equal(lowRow.combinatorEffectiveDailyKg, 300);
  assert.equal(lowRow.combinatorRawDaysRemaining, 1.67);
  assert.equal(lowRow.combinatorStatus, 'low_raw_material');
  assert.equal(lowRow.combinatorHorizonOutputKg, 500);
  assert.equal(lowRow.tfoEffectiveDailyKg, 250);
  assert.equal(lowRow.tfoHorizonOutputKg, 500);
  assert.equal(lowRow.tfoDependencyStatus, 'synced');

  // 4. Zero raw material party halts Combinator and cascades to block TFO
  const zeroRow = report.rows.find((r) => r.partyId === 'p-no-raw')!;
  assert.equal(zeroRow.combinatorRatedDailyKg, 350);
  assert.equal(zeroRow.combinatorEffectiveDailyKg, 0);
  assert.equal(zeroRow.combinatorHorizonOutputKg, 0);
  assert.equal(zeroRow.combinatorStatus, 'no_raw_material');
  assert.equal(zeroRow.tfoRatedDailyKg, 200);
  assert.equal(zeroRow.tfoEffectiveDailyKg, 0);
  assert.equal(zeroRow.tfoHorizonOutputKg, 0);
  assert.equal(zeroRow.tfoDependencyStatus, 'blocked_no_raw');

  // 5. No Combinator assigned blocks TFO even when raw material stock is high
  const noCombRow = report.rows.find((r) => r.partyId === 'p-no-comb')!;
  assert.equal(noCombRow.rawMaterialAvailableKg, 6000);
  assert.equal(noCombRow.combinatorEffectiveDailyKg, 0);
  assert.equal(noCombRow.tfoRatedDailyKg, 220);
  assert.equal(noCombRow.tfoEffectiveDailyKg, 0);
  assert.equal(noCombRow.tfoDependencyStatus, 'blocked_no_combinator');

  // 6. Mill-wide dependencyPipeline summary aggregates accurately
  assert.equal(report.dependencyPipeline.combinatorRatedDailyKg, 1350);
  assert.equal(report.dependencyPipeline.combinatorEffectiveDailyKg, 1000);
  assert.equal(report.dependencyPipeline.tfoRatedDailyKg, 1370);
  assert.equal(report.dependencyPipeline.tfoEffectiveDailyKg, 850);
  assert.equal(report.dependencyPipeline.tfoShortfallDailyKg, 520);
  assert.equal(report.dependencyPipeline.combinatorStarvedPartiesCount, 1);
  assert.equal(report.dependencyPipeline.combinatorLowRawPartiesCount, 1);
  assert.equal(report.dependencyPipeline.tfoBlockedPartiesCount, 2);
  assert.equal(report.dependencyPipeline.tfoBottleneckPartiesCount, 1);
  assert.equal(report.dependencyPipeline.tfoSyncedPartiesCount, 2);

  // 7. Floor-level dependency helper reflects each machine accurately
  const combZeroInfo = getMachineFloorDependencyInfo(machines[6], report)!;
  assert.equal(combZeroInfo.dependencyType, 'raw_material');
  assert.equal(combZeroInfo.effectiveDailyKg, 0);
  assert.equal(combZeroInfo.status, 'no_raw_material');

  const tfoBnInfo = getMachineFloorDependencyInfo(machines[3], report)!;
  assert.equal(tfoBnInfo.dependencyType, 'combinator');
  assert.equal(tfoBnInfo.ratedDailyKg, 400);
  assert.equal(tfoBnInfo.effectiveDailyKg, 300);
  assert.equal(tfoBnInfo.status, 'combinator_bottleneck');
  assert.deepEqual(tfoBnInfo.feedingCombinatorCodes, ['COMB-B1']);

  const tfoNoCombInfo = getMachineFloorDependencyInfo(machines[8], report)!;
  assert.equal(tfoNoCombInfo.effectiveDailyKg, 0);
  assert.equal(tfoNoCombInfo.status, 'blocked_no_combinator');

  assert.equal(getMachineFloorDependencyInfo(machines[9], report), null);

  // 8. Turning a feeding Combinator from running -> idle immediately drops downstream TFO to 0 kg/d
  const idleCombMachines = machines.map((m) =>
    m.id === 'm-comb-sync' ? { ...m, runStatus: 'idle' as const } : m
  );
  const afterIdleReport = buildPartyProductionForecast({
    parties,
    entries: [],
    machines: idleCombMachines,
    horizonDays: 15,
    asOfDate: '2026-12-14',
  });
  const syncedAfterIdle = afterIdleReport.rows.find((r) => r.partyId === 'p-synced')!;
  assert.equal(syncedAfterIdle.combinatorStatus, 'idle');
  assert.equal(syncedAfterIdle.combinatorEffectiveDailyKg, 0);
  assert.equal(syncedAfterIdle.tfoEffectiveDailyKg, 0);
  assert.equal(syncedAfterIdle.tfoDependencyStatus, 'blocked_no_combinator');
});

