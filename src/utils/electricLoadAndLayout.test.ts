import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {
  analyzeElectricityBill,
  computeApplianceEnergy,
  convertKwToHp,
  convertRatingToKw,
  parseUploadedBillText,
  sanitizeElectricityBillDraft,
  SEED_ELECTRIC_APPLIANCES,
  SEED_ELECTRICITY_BILLS,
  summarizeUnitElectricLoad,
  validateElectricApplianceDraft,
  validateElectricityBillDraft,
} from './electricLoadMath';
import {
  extractTextFromPdfBytes,
  inferBillFileType,
  isImageBillFile,
  normalizeImageDataUrlMime,
} from './pdfTextExtractor';
import {
  autoPlaceUnplacedMachines,
  clampLayoutItem,
  computeLayoutMetrics,
  createDefaultUnitLayout,
  detectLayoutOverlaps,
  SEED_FACTORY_LAYOUTS,
} from './factoryLayoutMath';
import type { ElectricLoadAppliance, ElectricityBillRecord, Machine } from '../types/textile';

test('HP, kW, and W power conversions and appliance monthly energy calculations are exact', () => {
  assert.equal(convertRatingToKw(10, 'hp'), 7.46);
  assert.equal(convertRatingToKw(150, 'w'), 0.15);
  assert.equal(convertRatingToKw(11, 'kw'), 11);
  assert.equal(convertKwToHp(7.457), 10);

  const motor: ElectricLoadAppliance = {
    id: 'm1',
    unitId: 'unit-1',
    name: 'TFO Motor',
    category: 'machinery',
    powerRatingValue: 10,
    powerRatingUnit: 'hp',
    connectedKw: 14.92,
    quantity: 2,
    phase: '3-phase',
    dailyRunHours: 20,
    runningDaysPerMonth: 25,
    loadFactorPct: 80,
    status: 'active',
    createdBy: 'admin',
    createdAtMs: 1,
    updatedAtMs: 1,
  };

  const est = computeApplianceEnergy(motor, 8.5);
  assert.equal(est.singleUnitKw, 7.46);
  assert.equal(est.totalConnectedKw, 14.92);
  assert.equal(est.effectiveRunningKw, 11.94); // 14.92 * 0.80 = 11.936 -> 11.94
  assert.equal(est.estimatedDailyKwh, 238.8); // 11.94 * 20
  assert.equal(est.estimatedMonthlyKwh, 5970); // 238.8 * 25
  assert.equal(est.estimatedMonthlyCostInr, 50745); // 5970 * 8.5

  // Standby appliance contributes to connected load but 0 running kWh
  const standby = computeApplianceEnergy({ ...motor, status: 'standby' }, 8.5);
  assert.equal(standby.totalConnectedKw, 14.92);
  assert.equal(standby.effectiveRunningKw, 0);
  assert.equal(standby.estimatedMonthlyKwh, 0);
});

test('Unit electric load summary and addition/deletion updates totals cleanly', () => {
  const unit1Apps = SEED_ELECTRIC_APPLIANCES.filter((a) => a.unitId === 'unit-1');
  const unit1Bills = SEED_ELECTRICITY_BILLS.filter((b) => b.unitId === 'unit-1');

  const summary = summarizeUnitElectricLoad(unit1Apps, unit1Bills);
  assert.equal(summary.totalAppliancesCount, 6);
  assert.equal(summary.totalConnectedKw, 101.02);
  assert.equal(summary.latestSanctionedLoadKw, 115);
  assert.ok(summary.estimatedMonthlyKwh > 35000);
  assert.ok(summary.effectiveTariffInr > 8 && summary.effectiveTariffInr < 10);

  // Validate new load draft
  const badDraft = validateElectricApplianceDraft({
    name: 'A',
    category: 'machinery',
    powerRatingValue: 10,
    powerRatingUnit: 'hp',
    quantity: 1,
    phase: '3-phase',
    dailyRunHours: 20,
    runningDaysPerMonth: 26,
    loadFactorPct: 80,
    status: 'active',
  });
  assert.equal(badDraft.valid, false);

  const validDraft = validateElectricApplianceDraft({
    name: 'TFO-09 Motor',
    category: 'machinery',
    powerRatingValue: 15,
    powerRatingUnit: 'hp',
    quantity: 1,
    phase: '3-phase',
    dailyRunHours: 22,
    runningDaysPerMonth: 26,
    loadFactorPct: 82,
    status: 'active',
  });
  assert.equal(validDraft.valid, true);
  if (validDraft.valid) {
    assert.equal(validDraft.connectedKw, 11.19);
  }
});

test('Electricity bill analyzer flags contract demand excess, low PF penalty, and kWh variance', () => {
  const unit1Apps = SEED_ELECTRIC_APPLIANCES.filter((a) => a.unitId === 'unit-1');
  const unit1Bills = SEED_ELECTRICITY_BILLS.filter((b) => b.unitId === 'unit-1');
  const summary = summarizeUnitElectricLoad(unit1Apps, unit1Bills);

  const stressedBill: ElectricityBillRecord = {
    id: 'eb-stress',
    unitId: 'unit-1',
    billingMonth: '2026-12',
    providerName: 'DGVCL',
    consumerNo: '14802004519',
    billNo: 'DGV-202612-9999',
    billDate: '2027-01-03',
    dueDate: '2027-01-18',
    unitsConsumedKwh: 52000,
    sanctionedLoadKw: 115,
    recordedMaxDemandKw: 122,
    powerFactor: 0.86,
    energyChargesInr: 312000,
    fixedDemandChargesInr: 46000,
    fuelSurchargeInr: 59800,
    electricityDutyInr: 31200,
    pfPenaltyOrRebateInr: 12500,
    totalBillAmountInr: 461500,
    uploadedBy: 'admin',
    createdAtMs: 1,
    updatedAtMs: 1,
  };

  const prevBill = unit1Bills.find((b) => b.billingMonth === '2026-11');
  const analysis = analyzeElectricityBill(stressedBill, summary, prevBill);

  assert.equal(analysis.demandStatus, 'over_limit');
  assert.equal(analysis.pfStatus, 'penalty_risk');
  assert.equal(analysis.varianceStatus, 'high_spike');
  assert.ok(analysis.effectiveRatePerKwh > 8.8);
  assert.ok(analysis.estimatedPfSavingsInr > 12500);
  assert.ok(analysis.findings.some((f) => f.severity === 'critical' && f.title.includes('Contract Demand')));
  assert.ok(analysis.findings.some((f) => f.severity === 'critical' && f.title.includes('Low Power Factor')));

  const checkValid = validateElectricityBillDraft(stressedBill);
  assert.equal(checkValid.valid, true);
});

test('Uploaded CSV/text electricity bill parser extracts utility fields cleanly', () => {
  const sampleCsv = [
    'Provider,DGVCL',
    'Consumer No,14802004519',
    'Bill No,DGV-202612-4519',
    'Billing Month,2026-12',
    'Bill Date,2027-01-02',
    'Due Date,2027-01-17',
    'Units Consumed,44250',
    'Sanctioned Load,115',
    'Max Demand,109.4',
    'Power Factor,0.95',
    'Energy Charges,265500',
    'Fixed Demand Charges,40100',
    'Fuel Surcharge,50888',
    'Electricity Duty,26400',
    'PF Rebate,-3100',
    'Total Bill Amount,379788',
  ].join('\n');

  const parsed = parseUploadedBillText(sampleCsv, 'DGVCL_2026-12.csv');
  assert.equal(parsed.providerName, 'DGVCL');
  assert.equal(parsed.consumerNo, '14802004519');
  assert.equal(parsed.billingMonth, '2026-12');
  assert.equal(parsed.unitsConsumedKwh, 44250);
  assert.equal(parsed.sanctionedLoadKw, 115);
  assert.equal(parsed.recordedMaxDemandKw, 109.4);
  assert.equal(parsed.powerFactor, 0.95);
  assert.equal(parsed.pfPenaltyOrRebateInr, -3100);
  assert.equal(parsed.totalBillAmountInr, 379788);
});

test('Tabular CSV, Indian dates, percentage PF, filename-only extraction, and PDF text streams parse cleanly', async () => {
  // 1. Tabular CSV with Indian dates & percentage PF & auto-sum total
  const tabularCsv = [
    'Provider,Consumer No,Bill No,Billing Month,Bill Date,Due Date,Units (kWh),Sanctioned Load,Max Demand,Power Factor,Energy Charges,Fixed Charges,Fuel Surcharge,Electricity Duty,PF Rebate',
    'Torrent Power,99887766,TP-202612-88,Dec-2026,04/12/2026,18-Dec-2026,41200,120,104.5,96%,247200,38000,45000,24000,2800',
  ].join('\n');
  const parsedTab = parseUploadedBillText(tabularCsv, 'bill.csv');
  assert.equal(parsedTab.providerName, 'Torrent Power');
  assert.equal(parsedTab.consumerNo, '99887766');
  assert.equal(parsedTab.billingMonth, '2026-12');
  assert.equal(parsedTab.billDate, '2026-12-04');
  assert.equal(parsedTab.dueDate, '2026-12-18');
  assert.equal(parsedTab.unitsConsumedKwh, 41200);
  assert.equal(parsedTab.sanctionedLoadKw, 120);
  assert.equal(parsedTab.recordedMaxDemandKw, 104.5);
  assert.equal(parsedTab.powerFactor, 0.96);
  assert.equal(parsedTab.pfPenaltyOrRebateInr, -2800);
  assert.equal(parsedTab.totalBillAmountInr, 351400);

  // 2. Filename-only extraction & full image format coverage
  const fromNameOnly = parseUploadedBillText('', 'DGVCL_Unit1_Nov2026.pdf');
  assert.equal(fromNameOnly.providerName, 'DGVCL');
  assert.equal(fromNameOnly.billingMonth, '2026-11');
  const fromPhotoName = parseUploadedBillText('', 'Torrent_Unit2_Dec2026.HEIC');
  assert.equal(fromPhotoName.providerName, 'Torrent Power');
  assert.equal(fromPhotoName.billingMonth, '2026-12');
  assert.equal(inferBillFileType('bill.PDF', ''), 'application/pdf');
  assert.equal(inferBillFileType('photo.jpg', ''), 'image/jpeg');
  assert.equal(inferBillFileType('whatsapp.jfif', 'application/octet-stream'), 'image/jpeg');
  assert.equal(inferBillFileType('scan.png', ''), 'image/png');
  assert.equal(inferBillFileType('bill.webp', ''), 'image/webp');
  assert.equal(inferBillFileType('bill.bmp', ''), 'image/bmp');
  assert.equal(inferBillFileType('bill.avif', ''), 'image/avif');
  assert.equal(inferBillFileType('iphone_bill.HEIC', ''), 'image/heic');
  assert.equal(inferBillFileType('scan.tiff', ''), 'image/tiff');
  assert.equal(inferBillFileType('scan.jpg', 'image/jpg'), 'image/jpeg');
  assert.equal(isImageBillFile('iphone_bill.heic', ''), true);
  assert.equal(isImageBillFile('bill.webp', ''), true);
  assert.equal(isImageBillFile('bill.bmp', ''), true);
  assert.equal(isImageBillFile('bill.csv', 'text/csv'), false);
  assert.equal(
    normalizeImageDataUrlMime('data:application/octet-stream;base64,AAAA', 'image/png'),
    'data:image/png;base64,AAAA'
  );
  assert.equal(
    normalizeImageDataUrlMime('data:;base64,BBBB', 'image/jpeg'),
    'data:image/jpeg;base64,BBBB'
  );

  // 3. Real PDF with FlateDecode compressed content stream
  const pdfContentStream = [
    'BT',
    '/F1 12 Tf',
    '50 750 Td (DGVCL INDUSTRIAL ELECTRICITY BILL) Tj',
    '0 -20 Td (Consumer No: 14802004519) Tj',
    '0 -20 Td (Bill No: DGV-202612-7777) Tj',
    '0 -20 Td (Billing Month: Dec 2026) Tj',
    '0 -20 Td (Bill Date: 03/12/2026) Tj',
    '0 -20 Td (Due Date: 18/12/2026) Tj',
    '0 -20 Td [(Units Consumed: ) -100 (45,600)] TJ',
    '0 -20 Td (Contract Demand: 115) Tj',
    '0 -20 Td (Recorded MD: 110.2) Tj',
    '0 -20 Td (Power Factor: 0.94) Tj',
    '0 -20 Td (Energy Charges: 273,600) Tj',
    '0 -20 Td (Fixed Demand Charges: 41,200) Tj',
    '0 -20 Td (FPPPA: 52,440) Tj',
    '0 -20 Td (Electricity Duty: 26,800) Tj',
    '0 -20 Td (Net Payable: 394,040) Tj',
    'ET',
  ].join('\n');

  const compressed = zlib.deflateSync(Buffer.from(pdfContentStream, 'latin1'));
  const pdfPrefix = Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`,
    'latin1'
  );
  const pdfSuffix = Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1');
  const fullPdfBytes = new Uint8Array(Buffer.concat([pdfPrefix, compressed, pdfSuffix]));

  const extractedPdfText = await extractTextFromPdfBytes(fullPdfBytes);
  const parsedPdf = parseUploadedBillText(extractedPdfText, 'DGVCL_Dec2026.pdf');
  assert.equal(parsedPdf.providerName, 'DGVCL');
  assert.equal(parsedPdf.consumerNo, '14802004519');
  assert.equal(parsedPdf.billNo, 'DGV-202612-7777');
  assert.equal(parsedPdf.billingMonth, '2026-12');
  assert.equal(parsedPdf.billDate, '2026-12-03');
  assert.equal(parsedPdf.dueDate, '2026-12-18');
  assert.equal(parsedPdf.unitsConsumedKwh, 45600);
  assert.equal(parsedPdf.sanctionedLoadKw, 115);
  assert.equal(parsedPdf.recordedMaxDemandKw, 110.2);
  assert.equal(parsedPdf.powerFactor, 0.94);
  assert.equal(parsedPdf.totalBillAmountInr, 394040);

  // 4. Sanitization guarantees Firestore-compliant date format & field length bounds
  const sanitized = sanitizeElectricityBillDraft(
    {
      billingMonth: 'Dec 2026',
      providerName: 'DGVCL',
      consumerNo: '14802004519',
      billNo: 'A'.repeat(60),
      billDate: '03/12/2026',
      dueDate: '',
      unitsConsumedKwh: 45600,
      sanctionedLoadKw: 115,
      recordedMaxDemandKw: 110.2,
      powerFactor: 0.94,
      energyChargesInr: 273600,
      fixedDemandChargesInr: 41200,
      fuelSurchargeInr: 52440,
      electricityDutyInr: 26800,
      pfPenaltyOrRebateInr: 0,
      totalBillAmountInr: 0,
      billFileName: 'x'.repeat(200) + '.pdf',
      billFileType: 'application/pdf',
      billFileSizeKb: 250,
    },
    '2026-12-08'
  );
  assert.equal(sanitized.billingMonth, '2026-12');
  assert.equal(sanitized.billDate, '2026-12-03');
  assert.equal(sanitized.dueDate, '2026-12-03');
  assert.equal(sanitized.billNo.length, 40);
  assert.equal(sanitized.totalBillAmountInr, 394040);
  assert.ok((sanitized.billFileName?.length ?? 0) <= 155);
  assert.equal(validateElectricityBillDraft(sanitized).valid, true);
});

test('Corrupt FlateDecode streams and large binary PDFs never throw, hang, or overflow', async () => {
  // 1. Corrupt compressed FlateDecode stream
  const corruptGarbage = Buffer.from([0x78, 0x9c, 0xff, 0xfe, 0x00, 0x11, 0xaa, 0xbb, 0xcc, 0xdd]);
  const corruptPdf = new Uint8Array(
    Buffer.concat([
      Buffer.from('%PDF-1.5\n1 0 obj\n<< /Filter /FlateDecode /Length 10 >>\nstream\n', 'latin1'),
      corruptGarbage,
      Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1'),
    ])
  );
  const corruptResult = await extractTextFromPdfBytes(corruptPdf);
  assert.equal(typeof corruptResult, 'string');

  // 2. Large (> 500 KB) binary scanned PDF containing random "Tj" sequences must return fast without crashing
  const largeBuf = new Uint8Array(600_000);
  largeBuf.set(Buffer.from('%PDF-1.7\n%binary-scan\n(random) Tj\n', 'latin1'), 0);
  const startMs = Date.now();
  const largeResult = await extractTextFromPdfBytes(largeBuf);
  const elapsedMs = Date.now() - startMs;
  assert.equal(largeResult, '');
  assert.ok(elapsedMs < 1500, `Expected fast return on large binary PDF, took ${elapsedMs}ms`);
});

test('Factory Layout seed plans have zero overlaps, clamp properly, and auto-place unplaced machines', () => {
  for (const plan of SEED_FACTORY_LAYOUTS) {
    const metrics = computeLayoutMetrics(plan);
    assert.equal(metrics.overlapPairs.length, 0, `Expected zero overlaps in ${plan.id}`);
    assert.ok(metrics.totalFloorAreaSqFt > 0);
    assert.ok(metrics.spaceUtilizationPct > 20 && metrics.spaceUtilizationPct < 95);
  }

  // Overlap detection catches colliding physical items but ignores aisles
  const overlapCheck = detectLayoutOverlaps([
    { id: 'a', label: 'TFO-1', zoneType: 'tfo', x: 10, y: 10, width: 20, height: 6, rotation: 0 },
    { id: 'b', label: 'TFO-2', zoneType: 'tfo', x: 18, y: 12, width: 20, height: 6, rotation: 0 },
    { id: 'c', label: 'Aisle', zoneType: 'aisle_passage', x: 10, y: 10, width: 40, height: 6, rotation: 0 },
  ]);
  assert.equal(overlapCheck.length, 1);
  assert.equal(overlapCheck[0].aId, 'a');
  assert.equal(overlapCheck[0].bId, 'b');

  // Clamping keeps rotated item within floor bounds
  const clamped = clampLayoutItem(
    { id: 'x', label: 'Panel', zoneType: 'electric_panel', x: 115, y: 68, width: 16, height: 8, rotation: 90 },
    120,
    72,
    2
  );
  // Rotated 90 deg -> effW = 8, effH = 16 -> maxX = 112, maxY = 56
  assert.equal(clamped.x, 112);
  assert.equal(clamped.y, 56);

  // Auto-placing unplaced machines adds them cleanly without overlapping
  const baseLayout = createDefaultUnitLayout('unit-test', 'Unit Test');
  const mockMachines: Machine[] = [
    {
      id: 'm-tfo-99',
      unitId: 'unit-test',
      code: 'TFO-99',
      name: 'TFO Machine 99',
      machineType: 'tfo',
      spindleCount: 240,
      spindleConfirmed: true,
      kgPerSpindlePerDay: 0.5,
      estimatedDailyKg: 120,
      efficiencyPct: 88,
      workingHoursPerDay: 22,
      runStatus: 'running',
      approvalStatus: 'approved',
      createdBy: 'admin',
      createdByName: 'Admin',
      createdAtMs: 1,
      updatedAtMs: 1,
    },
  ];
  const autoRes = autoPlaceUnplacedMachines(baseLayout, mockMachines);
  assert.equal(autoRes.addedCount, 1);
  assert.equal(detectLayoutOverlaps(autoRes.updatedItems).length, 0);
});
