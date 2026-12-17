import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type {
  AttendanceRecord,
  Expenditure,
  FactoryLayoutPlan,
  GrossMarginReport,
  Machine,
  MonthlyBill,
  MonthlyPayrollSummary,
  PartyChallanLedgerReport,
  PartyInwardOutwardSummaryReport,
  PartyProductionForecastReport,
  QualityCheck,
  QualitySummaryReport,
  ReconciliationReport,
  StaffMember,
  StaffMonthlyPayrollRow,
  YarnEntry,
} from '../types/textile';
import {
  calculateMachineDailyOutputKg,
  choosePrintOrientation,
  computeExpenditureSummary,
  FIXED_BILLING_GST_PCT,
  formatCurrencyInr,
  formatIndianNumber,
  getEffectiveMachineAllocations,
  getMachineAllottedSpindles,
  MACHINE_TYPE_CATALOG,
  normalizeExpenseOwner,
  prepareExpenditurePdfReport,
  resolveBilledByPartyName,
  round2,
  type ExpenditureFilterOptions,
  type PrintOrientationPreference,
} from './yarnMath';
import { getDepartmentLabel, getShiftLabel } from './staffPayroll';
import {
  getItemEffectiveBounds,
  LAYOUT_ZONE_CATALOG,
  LAYOUT_ZONE_ORDER,
  type FactoryLayoutMetrics,
} from './factoryLayoutMath';

export function exportReconciliationPdf(report: ReconciliationReport, monthLabel: string) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(`Neelam Textile — Raw Material Reconciliation (${monthLabel})`, 40, 38);

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  const scopeLabel =
    report.materialScope === 'polyester'
      ? 'Polyester Denier Proportion'
      : report.materialScope === 'cotton'
      ? 'Cotton Count Proportion'
      : 'Combined Raw Material (Polyester + Cotton)';
  doc.text(`Scope: ${scopeLabel}   |   From: ${report.fromDate}   To: ${report.toDate}`, 40, 55);

  const head = [[
    'Sr.No',
    'Party Name',
    `Opening Stock (< ${report.fromDate})`,
    'Receive',
    'Return',
    'Net Received',
    'Dispatch',
    `Closing Stock (<= ${report.toDate})`,
  ]];

  const body = report.rows.map((r) => [
    String(r.srNo),
    r.partyName,
    formatIndianNumber(r.openingStockKg, 2),
    formatIndianNumber(r.receiveKg, 2),
    r.returnKg === 0 ? '-' : formatIndianNumber(r.returnKg, 2),
    formatIndianNumber(r.netReceivedKg, 2),
    formatIndianNumber(r.dispatchKg, 2),
    formatIndianNumber(r.balanceStockKg, 2),
  ]);

  const foot = [[
    '',
    'Grand Total',
    formatIndianNumber(report.totals.openingStockKg, 2),
    formatIndianNumber(report.totals.receiveKg, 2),
    formatIndianNumber(report.totals.returnKg, 2),
    formatIndianNumber(report.totals.netReceivedKg, 2),
    formatIndianNumber(report.totals.dispatchKg, 2),
    formatIndianNumber(report.totals.balanceStockKg, 2),
  ]];

  autoTable(doc, {
    startY: 70,
    head,
    body,
    foot,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 5, textColor: [15, 23, 42], lineColor: [148, 163, 184] },
    headStyles: { fillColor: [226, 239, 218], textColor: [15, 23, 42], fontStyle: 'bold' },
    footStyles: { fillColor: [226, 239, 218], textColor: [15, 23, 42], fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 42 },
      1: { halign: 'left', cellWidth: 185 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const row = report.rows[data.row.index];
      if (!row) return;
      if (data.column.index === 3 && row.receiveKg === 0) {
        data.cell.styles.fillColor = [254, 205, 211];
        data.cell.styles.textColor = [159, 18, 57];
      }
      if (data.column.index === 6 && row.dispatchKg === 0) {
        data.cell.styles.fillColor = [254, 205, 211];
        data.cell.styles.textColor = [159, 18, 57];
      }
      if (data.column.index === 7 && row.balanceStockKg < 0) {
        data.cell.styles.fillColor = [254, 205, 211];
        data.cell.styles.textColor = [159, 18, 57];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  doc.save(`reconciliation-${report.fromDate}-to-${report.toDate}.pdf`);
}

export function exportPartyInwardOutwardSummaryPdf(
  summary: PartyInwardOutwardSummaryReport,
  challanLedger?: PartyChallanLedgerReport,
  orientationPref: PrintOrientationPreference = 'auto'
) {
  const isSingleParty = summary.rows.length === 1;
  const maxPartyLen = summary.rows.reduce((m, r) => Math.max(m, r.partyName.length), 0);
  const maxSpecLen = challanLedger
    ? challanLedger.entries.reduce((m, e) => Math.max(m, e.productName.length), 0)
    : 0;
  const orientation = choosePrintOrientation({
    partyCount: summary.rows.length,
    challanCount: challanLedger?.entries.length ?? 0,
    columnCount: 9,
    maxLabelLength: Math.max(maxPartyLen, maxSpecLen),
    preference: orientationPref,
  });

  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const isLandscape = orientation === 'landscape';
  const marginX = isLandscape ? 24 : 22;
  const partyTitle = isSingleParty ? summary.rows[0].partyName : `All Parties (${summary.rows.length})`;

  const calculatedTotalBalance = round2(
    summary.totals.openingBalanceKg + summary.totals.inwardNetKg - summary.totals.dispatchCombinedKg
  );

  // Dynamically size fonts & padding so the ENTIRE statement fits on ONE printable A4 page (Portrait or Landscape)
  const summaryRowCount = isSingleParty ? 0 : summary.rows.length + 2;
  const ledgerRowCount = challanLedger ? challanLedger.entries.length + 3 : 0;
  const totalLines = summaryRowCount + ledgerRowCount;
  const availableTableHeight = pageHeight - 130;
  const targetRowH = availableTableHeight / Math.max(1, totalLines);
  const fontSize = Math.min(isLandscape ? 8.6 : 8.2, Math.max(5.4, targetRowH * 0.44));
  const cellPad = Math.min(isLandscape ? 3.8 : 4.0, Math.max(1.1, (targetRowH - fontSize * 1.15) / 2.2));

  // Compact Header
  doc.setFontSize(12.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Neelam Textile — Party-wise Reconciliation Statement', marginX, 28);

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Party: ${partyTitle}   |   Date Window: ${summary.fromDate} to ${summary.toDate}   |   Layout: A4 ${isLandscape ? 'Landscape' : 'Portrait'}`,
    marginX,
    41
  );

  // Compact 4-Box Summary Strip (Poly & Cotton shown ONLY in Inward; Total Balance explicitly calculated)
  const boxY = 49;
  const boxH = 34;
  const boxGap = 6;
  const boxW = (pageWidth - marginX * 2 - boxGap * 3) / 4;

  const kpiBoxes = [
    {
      label: `Opening Balance (< ${summary.fromDate})`,
      value: `${formatIndianNumber(summary.totals.openingBalanceKg, 2)} kg`,
      sub: 'Prior approved balance',
      fill: [248, 250, 252] as [number, number, number],
      valColor: [15, 23, 42] as [number, number, number],
    },
    {
      label: 'Inward (Poly & Cotton)',
      value: `${formatIndianNumber(summary.totals.inwardNetKg, 2)} kg`,
      sub: `Poly: ${formatIndianNumber(summary.totals.inwardPolyKg, 2)} | Cot: ${formatIndianNumber(summary.totals.inwardCottonKg, 2)}`,
      fill: [236, 253, 245] as [number, number, number],
      valColor: [6, 95, 70] as [number, number, number],
    },
    {
      label: 'Dispatch (Combined)',
      value: `${formatIndianNumber(summary.totals.dispatchCombinedKg, 2)} kg`,
      sub: 'Combined dispatched weight',
      fill: [239, 246, 255] as [number, number, number],
      valColor: [29, 78, 216] as [number, number, number],
    },
    {
      label: `Total Balance (<= ${summary.toDate})`,
      value: `${formatIndianNumber(calculatedTotalBalance, 2)} kg`,
      sub: 'Opening + Inward - Dispatch',
      fill: calculatedTotalBalance < 0 ? ([254, 226, 226] as [number, number, number]) : ([241, 245, 249] as [number, number, number]),
      valColor: calculatedTotalBalance < 0 ? ([159, 18, 57] as [number, number, number]) : ([15, 23, 42] as [number, number, number]),
    },
  ];

  kpiBoxes.forEach((b, i) => {
    const x = marginX + i * (boxW + boxGap);
    doc.setFillColor(b.fill[0], b.fill[1], b.fill[2]);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x, boxY, boxW, boxH, 3, 3, 'FD');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(b.label, x + 5, boxY + 10);
    doc.setFontSize(9.2);
    doc.setTextColor(b.valColor[0], b.valColor[1], b.valColor[2]);
    doc.text(b.value, x + 5, boxY + 21);
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(b.sub, x + 5, boxY + 30);
  });

  let cursorY = boxY + boxH + 10;

  // 1. Party-wise Summary Table (shown when multiple parties are in scope)
  if (!isSingleParty) {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 16 },
      head: [[
        'Sr',
        'Party Name',
        `Opening\n(< ${summary.fromDate})`,
        'Inward\nPoly (kg)',
        'Inward\nCotton (kg)',
        'Total\nInward (kg)',
        'Dispatch\n(kg)',
        `Total Balance\n(<= ${summary.toDate})`,
      ]],
      body: summary.rows.map((r) => {
        const rowTotalBalance = round2(r.openingBalanceKg + r.inwardNetKg - r.dispatchCombinedKg);
        return [
          String(r.srNo),
          r.partyName,
          formatIndianNumber(r.openingBalanceKg, 2),
          formatIndianNumber(r.inwardPolyKg, 2),
          formatIndianNumber(r.inwardCottonKg, 2),
          formatIndianNumber(r.inwardNetKg, 2),
          formatIndianNumber(r.dispatchCombinedKg, 2),
          formatIndianNumber(rowTotalBalance, 2),
        ];
      }),
      foot: [[
        '',
        'Grand Total',
        formatIndianNumber(summary.totals.openingBalanceKg, 2),
        formatIndianNumber(summary.totals.inwardPolyKg, 2),
        formatIndianNumber(summary.totals.inwardCottonKg, 2),
        formatIndianNumber(summary.totals.inwardNetKg, 2),
        formatIndianNumber(summary.totals.dispatchCombinedKg, 2),
        formatIndianNumber(calculatedTotalBalance, 2),
      ]],
      theme: 'grid',
      styles: { fontSize, cellPadding: cellPad, textColor: [15, 23, 42], lineColor: [148, 163, 184], overflow: 'ellipsize' },
      headStyles: { fillColor: [219, 234, 254], textColor: [15, 23, 42], fontStyle: 'bold', halign: 'right' },
      footStyles: { fillColor: [219, 234, 254], textColor: [15, 23, 42], fontStyle: 'bold', halign: 'right' },
      columnStyles: {
        0: { halign: 'center', cellWidth: 24 },
        1: { halign: 'left', cellWidth: isLandscape ? 175 : 118 },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right', fontStyle: 'bold' },
      },
      didParseCell: (data) => {
        if (data.section === 'head' && (data.column.index === 0 || data.column.index === 1)) {
          data.cell.styles.halign = data.column.index === 0 ? 'center' : 'left';
        }
        if (data.section === 'foot' && data.column.index === 1) {
          data.cell.styles.halign = 'left';
        }
        if (data.section === 'body' && data.column.index === 7) {
          const row = summary.rows[data.row.index];
          if (row && row.closingBalanceKg < 0) {
            data.cell.styles.fillColor = [254, 205, 211];
            data.cell.styles.textColor = [159, 18, 57];
          }
        }
      },
    });

    const afterSummaryY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY + 120;
    cursorY = afterSummaryY + 8;
  }

  // 2. Challan & Date-wise Entries on the SAME SINGLE PAGE (fit cleanly within remaining vertical space)
  if (challanLedger) {
    const ledgerTotalBalance = round2(
      challanLedger.openingBalanceKg + challanLedger.totalInwardKg - challanLedger.totalDispatchCombinedKg
    );

    const remainingHeight = Math.max(120, pageHeight - cursorY - 26);
    const ledgerRowsTotal = challanLedger.entries.length + 3; // head + opening + entries + footer
    const maxRowHeight = remainingHeight / Math.max(1, ledgerRowsTotal);
    const ledgerFontSize = Math.min(fontSize, Math.max(5.0, maxRowHeight * 0.52));
    const ledgerPad = Math.min(cellPad, Math.max(0.8, (maxRowHeight - ledgerFontSize * 1.15) / 2));

    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Challan & Date-wise Entries (${challanLedger.fromDate} to ${challanLedger.toDate})`,
      marginX,
      cursorY
    );
    cursorY += 5;

    const headRow = isSingleParty
      ? [
          'Date',
          'Challan No.',
          'Type',
          'Yarn Spec',
          'Inward Poly',
          'Inward Cotton',
          'Inward (kg)',
          'Dispatch (kg)',
          'Running Bal.',
        ]
      : [
          'Date',
          'Challan No.',
          'Party Name',
          'Type',
          'Inward Poly',
          'Inward Cotton',
          'Inward (kg)',
          'Dispatch (kg)',
          'Running Bal.',
        ];

    const openingRow = [
      `< ${challanLedger.fromDate}`,
      '-',
      isSingleParty ? 'Opening Balance' : 'Opening Balance',
      isSingleParty ? '-' : '-',
      '-',
      '-',
      '-',
      '-',
      formatIndianNumber(challanLedger.openingBalanceKg, 2),
    ];

    const entryRows = challanLedger.entries.map((e) => {
      const typeShort = e.entryType === 'receive' ? 'Receive' : e.entryType === 'return' ? 'Return' : 'Dispatch';
      const inPolyText = e.inwardPolyKg === 0 ? '-' : formatIndianNumber(e.inwardPolyKg, 2);
      const inCotText = e.inwardCottonKg === 0 ? '-' : formatIndianNumber(e.inwardCottonKg, 2);
      const inTotText = e.inwardKg === 0 ? '-' : formatIndianNumber(e.inwardKg, 2);
      const dispText = e.dispatchCombinedKg === 0 ? '-' : formatIndianNumber(e.dispatchCombinedKg, 2);
      return isSingleParty
        ? [
            e.entryDate,
            e.challanNo,
            typeShort,
            e.productName,
            inPolyText,
            inCotText,
            inTotText,
            dispText,
            formatIndianNumber(e.runningBalanceKg, 2),
          ]
        : [
            e.entryDate,
            e.challanNo,
            e.partyName,
            typeShort,
            inPolyText,
            inCotText,
            inTotText,
            dispText,
            formatIndianNumber(e.runningBalanceKg, 2),
          ];
    });

    const footRow = [
      `<= ${challanLedger.toDate}`,
      '-',
      'Total Balance',
      '',
      formatIndianNumber(challanLedger.totalInwardPolyKg, 2),
      formatIndianNumber(challanLedger.totalInwardCottonKg, 2),
      formatIndianNumber(challanLedger.totalInwardKg, 2),
      formatIndianNumber(challanLedger.totalDispatchCombinedKg, 2),
      formatIndianNumber(ledgerTotalBalance, 2),
    ];

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 14 },
      head: [headRow],
      body: [openingRow, ...entryRows],
      foot: [footRow],
      theme: 'grid',
      styles: {
        fontSize: ledgerFontSize,
        cellPadding: ledgerPad,
        textColor: [15, 23, 42],
        lineColor: [148, 163, 184],
        overflow: 'ellipsize',
      },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      footStyles: { fillColor: [219, 234, 254], textColor: [15, 23, 42], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: isLandscape ? 62 : 48 },
        1: { cellWidth: isLandscape ? 62 : 48, fontStyle: 'bold' },
        2: { cellWidth: isSingleParty ? (isLandscape ? 58 : 46) : isLandscape ? 145 : 92 },
        3: { cellWidth: isSingleParty ? (isLandscape ? 145 : 88) : isLandscape ? 58 : 42 },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right', fontStyle: 'bold' },
        8: { halign: 'right', fontStyle: 'bold' },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.row.index === 0) {
          data.cell.styles.fillColor = [248, 250, 252];
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.section === 'body' && data.row.index > 0 && data.column.index === 8) {
          const ent = challanLedger.entries[data.row.index - 1];
          if (ent && ent.runningBalanceKg < 0) {
            data.cell.styles.fillColor = [254, 205, 211];
            data.cell.styles.textColor = [159, 18, 57];
          }
        }
      },
    });
  }

  doc.save(`party-reconciliation-1page-${summary.fromDate}-to-${summary.toDate}.pdf`);
}

export function exportWorkbookExcel(
  report: ReconciliationReport,
  entries: YarnEntry[],
  bills: MonthlyBill[],
  inwardOutwardSummary?: PartyInwardOutwardSummaryReport,
  challanLedger?: PartyChallanLedgerReport
) {
  const wb = XLSX.utils.book_new();

  const reconData = [
    ['Neelam Textile — Raw Material Reconciliation', '', 'From', report.fromDate, 'To', report.toDate, '', ''],
    ['Sr.No', 'Party Name', `Opening Stock (< ${report.fromDate}) (kg)`, 'Receive (kg)', 'Return (kg)', 'Net Received (kg)', 'Dispatch (kg)', `Closing Stock (<= ${report.toDate}) (kg)`],
    ...report.rows.map((r) => [
      r.srNo,
      r.partyName,
      r.openingStockKg,
      r.receiveKg,
      r.returnKg,
      r.netReceivedKg,
      r.dispatchKg,
      r.balanceStockKg,
    ]),
    [
      '',
      'Grand Total',
      report.totals.openingStockKg,
      report.totals.receiveKg,
      report.totals.returnKg,
      report.totals.netReceivedKg,
      report.totals.dispatchKg,
      report.totals.balanceStockKg,
    ],
  ];
  const wsRecon = XLSX.utils.aoa_to_sheet(reconData);
  XLSX.utils.book_append_sheet(wb, wsRecon, 'Reconciliation');

  if (inwardOutwardSummary) {
    const grandTotalBalance = round2(
      inwardOutwardSummary.totals.openingBalanceKg +
        inwardOutwardSummary.totals.inwardNetKg -
        inwardOutwardSummary.totals.dispatchCombinedKg
    );
    const ioData = [
      [
        'Neelam Textile — Party-wise Reconciliation Summary',
        '',
        'From',
        inwardOutwardSummary.fromDate,
        'To',
        inwardOutwardSummary.toDate,
        '',
        '',
      ],
      [
        'Sr.No',
        'Party Name',
        `Opening Balance (< ${inwardOutwardSummary.fromDate}) (kg)`,
        'Inward Poly (kg)',
        'Inward Cotton (kg)',
        'Total Inward (kg)',
        'Dispatch (kg)',
        `Total Balance (<= ${inwardOutwardSummary.toDate}) (kg)`,
      ],
      ...inwardOutwardSummary.rows.map((r) => [
        r.srNo,
        r.partyName,
        r.openingBalanceKg,
        r.inwardPolyKg,
        r.inwardCottonKg,
        r.inwardNetKg,
        r.dispatchCombinedKg,
        round2(r.openingBalanceKg + r.inwardNetKg - r.dispatchCombinedKg),
      ]),
      [
        '',
        'Grand Total',
        inwardOutwardSummary.totals.openingBalanceKg,
        inwardOutwardSummary.totals.inwardPolyKg,
        inwardOutwardSummary.totals.inwardCottonKg,
        inwardOutwardSummary.totals.inwardNetKg,
        inwardOutwardSummary.totals.dispatchCombinedKg,
        grandTotalBalance,
      ],
    ];
    const wsIo = XLSX.utils.aoa_to_sheet(ioData);
    XLSX.utils.book_append_sheet(wb, wsIo, 'Party Inward & Outward');
  }

  if (challanLedger) {
    const totalBalance = round2(
      challanLedger.openingBalanceKg + challanLedger.totalInwardKg - challanLedger.totalDispatchCombinedKg
    );
    const challanData = [
      [
        'Neelam Textile — Party-wise Challan & Date-wise Entries',
        '',
        'From',
        challanLedger.fromDate,
        'To',
        challanLedger.toDate,
        '',
        '',
        '',
        '',
      ],
      [
        'Date',
        'Challan No.',
        'Party Name',
        'Type',
        'Yarn Spec',
        'Inward Poly (kg)',
        'Inward Cotton (kg)',
        'Total Inward (kg)',
        'Dispatch (kg)',
        'Running Balance (kg)',
      ],
      [
        `< ${challanLedger.fromDate}`,
        '-',
        'Opening Balance',
        '-',
        '-',
        0,
        0,
        0,
        0,
        challanLedger.openingBalanceKg,
      ],
      ...challanLedger.entries.map((e) => [
        e.entryDate,
        e.challanNo,
        e.partyName,
        e.entryType,
        e.productName,
        e.inwardPolyKg,
        e.inwardCottonKg,
        e.inwardKg,
        e.dispatchCombinedKg,
        e.runningBalanceKg,
      ]),
      [
        `<= ${challanLedger.toDate}`,
        '-',
        'Total Balance',
        '-',
        '-',
        challanLedger.totalInwardPolyKg,
        challanLedger.totalInwardCottonKg,
        challanLedger.totalInwardKg,
        challanLedger.totalDispatchCombinedKg,
        totalBalance,
      ],
    ];
    const wsChallan = XLSX.utils.aoa_to_sheet(challanData);
    XLSX.utils.book_append_sheet(wb, wsChallan, 'Challan & Date Ledger');
  }

  const ledgerData = entries.map((e) => ({
    Date: e.entryDate,
    Challan: e.challanNo,
    Barcode: e.barcode || '-',
    Party: e.partyName,
    Type: e.entryType,
    Material: e.materialType,
    CombinedComposition:
      e.materialType === 'combined'
        ? e.combinedComposition === 'poly_poly'
          ? 'Both Polyester'
          : e.combinedComposition === 'cotton_cotton'
          ? 'Both Cotton'
          : 'Poly + Cotton'
        : '-',
    Product: e.productName,
    PolyDenier: e.polyDenier,
    PolyDenier2: e.polyDenier2 ?? 0,
    CottonCount: e.cottonCount,
    CottonCount2: e.cottonCount2 ?? 0,
    NetWeightKg: e.netWeightKg,
    PolyWeightKg: e.polyWeightKg,
    CottonWeightKg: e.cottonWeightKg,
    Packages: `${e.bagsCount} ${(e.packageUnit ?? (e.materialType === 'polyester' ? 'cartons' : 'bags'))}`,
    DuplicateCheck: e.isDuplicate ? (e.duplicateConfirmed ? 'Confirmed Duplicate' : 'Flagged Duplicate') : 'No',
    DuplicateRemark: e.duplicateRemark ?? '-',
    Status: e.status,
    EnteredBy: e.createdByName,
    ApprovedBy: e.approvedByName ?? '-',
  }));
  const wsLedger = XLSX.utils.json_to_sheet(ledgerData);
  XLSX.utils.book_append_sheet(wb, wsLedger, 'Yarn Ledger');

  const billsData = bills.map((b) => {
    const gstAmountInr = round2(b.subtotalInr * (FIXED_BILLING_GST_PCT / 100));
    const linkedChallans =
      b.linkedChallanNos && b.linkedChallanNos.length > 0 ? b.linkedChallanNos.join(', ') : '-';
    const qualityBreakdown =
      b.lineItems && b.lineItems.length > 0
        ? b.lineItems
            .map(
              (item) =>
                `${item.qualityName}: ${formatIndianNumber(item.dispatchKg, 2)} kg @ INR ${formatIndianNumber(item.ratePerKg, 2)}`
            )
            .join(' | ')
        : 'Combined Twisted Yarn';
    const paidApproval =
      b.paymentStatus === 'paid'
        ? `Approved (${b.paidApprovedByName || 'Approver'})`
        : b.paymentApprovalStatus === 'pending'
        ? `Pending Approval (Req by ${b.paidRequestedByName || 'Staff'})`
        : b.paymentApprovalStatus === 'rejected'
        ? `Rejected (${b.paymentRejectionReason || 'Rejected'})`
        : 'Not Requested';
    return {
      BillNo: b.billNo,
      Party: b.partyName,
      BilledByParty: resolveBilledByPartyName(b.billedByPartyName),
      Month: b.billingMonth,
      LinkedDispatchChallans: linkedChallans,
      QualityBreakdown: qualityBreakdown,
      ConsolidatedCombinedYarnKg: b.totalDispatchKg,
      SubtotalInr: b.subtotalInr,
      GstPct: FIXED_BILLING_GST_PCT,
      GstAmountInr: gstAmountInr,
      TotalInr: b.totalAmountInr,
      PaidInr: b.paidAmountInr,
      BalanceDueInr: round2(b.totalAmountInr - b.paidAmountInr),
      DueDate: b.dueDate,
      PaymentStatus: b.paymentStatus,
      PaidCheckApproval: paidApproval,
    };
  });
  const wsBills = XLSX.utils.json_to_sheet(billsData);
  XLSX.utils.book_append_sheet(wb, wsBills, 'Monthly Bills');

  XLSX.writeFile(wb, `sutradhar-texerp-report-${report.toDate}.xlsx`);
}

export function exportBillInvoicePdf(bill: MonthlyBill, partyGstin?: string, partyCity?: string) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const gstPct = FIXED_BILLING_GST_PCT;
  const gstAmount = round2(bill.subtotalInr * (gstPct / 100));
  const grandTotal = round2(bill.subtotalInr + gstAmount);
  const outstanding = round2(grandTotal - bill.paidAmountInr);
  const billedBy = resolveBilledByPartyName(bill.billedByPartyName);

  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text(`${billedBy.toUpperCase()} — CONSOLIDATED MONTHLY TAX INVOICE`, 40, 48);

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Neelam Textile Billing · Combined Yarn Weight · Fixed 5% GST', 40, 64);

  doc.setDrawColor(203, 213, 225);
  doc.line(40, 74, 555, 74);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10.5);
  doc.text(`Bill To: ${bill.partyName}`, 40, 96);
  doc.text(`Billed By: ${billedBy}`, 40, 112);
  if (partyGstin) doc.text(`GSTIN: ${partyGstin}`, 40, 128);
  if (partyCity) doc.text(`City: ${partyCity}`, 40, partyGstin ? 144 : 128);

  const challansText =
    bill.linkedChallanNos && bill.linkedChallanNos.length > 0
      ? bill.linkedChallanNos.join(', ')
      : '—';
  doc.setFontSize(9.5);
  doc.text(`Linked Dispatch Challans: ${challansText}`, 40, 160, { maxWidth: 310 });

  doc.setFontSize(10.5);
  doc.text(`Invoice No: ${bill.billNo}`, 370, 96);
  doc.text(`Billing Month: ${bill.billingMonth}`, 370, 112);
  doc.text(`Issue Date: ${bill.issueDate}`, 370, 128);
  doc.text(`Due Date: ${bill.dueDate}`, 370, 144);

  const lineItems =
    bill.lineItems && bill.lineItems.length > 0
      ? bill.lineItems
      : [
          {
            qualityName: `Combined Twisted Yarn Job-Work (${bill.billingMonth})`,
            dispatchKg: bill.totalDispatchKg,
            ratePerKg:
              bill.totalDispatchKg > 0 ? round2(bill.subtotalInr / bill.totalDispatchKg) : 0,
            amountInr: bill.subtotalInr,
          },
        ];

  const bodyRows = lineItems.map((item, idx) => [
    String(idx + 1),
    item.challanNos && item.challanNos.length > 0
      ? `${item.qualityName} (${item.challanNos.join(', ')})`
      : item.qualityName,
    formatIndianNumber(item.dispatchKg, 2),
    formatIndianNumber(item.ratePerKg, 2),
    formatIndianNumber(item.amountInr, 2),
  ]);

  autoTable(doc, {
    startY: 174,
    head: [['Sr', 'Consolidated Quality / Product', 'Combined Yarn (kg)', 'Rate (INR/kg)', 'Taxable Amount (INR)']],
    body: bodyRows,
    foot: [
      ['', 'Consolidated Combined Yarn & Subtotal', formatIndianNumber(bill.totalDispatchKg, 2), '', formatIndianNumber(bill.subtotalInr, 2)],
      ['', `GST (Fixed ${gstPct}%)`, '', `${gstPct}%`, formatIndianNumber(gstAmount, 2)],
      ['', 'Grand Total (INR)', '', '', formatIndianNumber(grandTotal, 2)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 7 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 30 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 280;
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Paid Amount: INR ${formatIndianNumber(bill.paidAmountInr, 2)}`, 340, finalY + 30);
  doc.setFontSize(12);
  doc.text(`Balance Due: INR ${formatIndianNumber(outstanding, 2)}`, 340, finalY + 50);

  const statusText =
    bill.paymentStatus === 'paid'
      ? `PAID (Approved by ${bill.paidApprovedByName || 'Approver'})`
      : bill.paymentApprovalStatus === 'pending'
      ? `PAID APPROVAL PENDING (Requested by ${bill.paidRequestedByName || 'Staff'})`
      : bill.paymentStatus.toUpperCase();

  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Status: ${statusText}`, 40, finalY + 50);

  doc.save(`${bill.billNo}-${bill.partyName.replace(/\s+/g, '_')}.pdf`);
}

export function exportExpendituresExcel(
  expenditures: Expenditure[],
  monthFilter: string,
  bills?: MonthlyBill[],
  grossMarginReport?: GrossMarginReport,
  ownerFilter = 'all'
) {
  const summary = computeExpenditureSummary(expenditures, {
    month: monthFilter,
    expenseOwner: ownerFilter,
  });
  const wb = XLSX.utils.book_new();
  const periodLabel = monthFilter === 'all' ? 'All Months' : monthFilter;

  if (grossMarginReport) {
    const gmPeriods = [grossMarginReport.month, grossMarginReport.quarter, grossMarginReport.year];
    const gmRows: (string | number)[][] = [
      [
        'Neelam Textile — Gross Margin Summary (Month, Quarter & Year)',
        '',
        '',
        'Basis',
        grossMarginReport.basis === 'fy' ? 'Indian FY (Apr–Mar)' : 'Calendar Year (Jan–Dec)',
      ],
      [],
      [
        'Period',
        'Window',
        'Billing Revenue Ex-GST (INR)',
        'Overhead Cost (INR)',
        'Fixed Cost (INR)',
        'Total Approved Expenditure (INR)',
        'Gross Margin Amount (INR)',
        'Gross Margin (%)',
        'Bills',
        'Expense Entries',
      ],
      ...gmPeriods.map((p) => [
        p.label,
        p.rangeLabel,
        p.revenueInr,
        p.overheadCostInr,
        p.fixedCostInr,
        p.totalExpenditureInr,
        p.grossMarginInr,
        p.grossMarginPct,
        p.billCount,
        p.expenditureCount,
      ]),
    ];
    const wsGm = XLSX.utils.aoa_to_sheet(gmRows);
    XLSX.utils.book_append_sheet(wb, wsGm, 'Gross Margin (M-Q-Y)');
  } else if (bills && bills.length > 0) {
    // Keep parameter referenced even if caller omits precomputed report
    void bills.length;
  }

  const summaryRows: (string | number)[][] = [
    [
      'Neelam Textile — Expenditure Summary (Overhead Cost vs Fixed Cost)',
      '',
      '',
      'Period',
      periodLabel,
      'Owner',
      ownerFilter === 'all' ? 'All Owners' : ownerFilter,
    ],
    [],
    ['Cost Type', 'Entries', 'Total Amount (INR)', 'Share (%)'],
    ['Overhead Cost', summary.overheadCount, summary.overheadTotalInr, summary.overheadPct],
    ['Fixed Cost', summary.fixedCount, summary.fixedTotalInr, summary.fixedPct],
    ['Total Expenditure', summary.overheadCount + summary.fixedCount, summary.totalExpenditureInr, 100],
    [],
    ['Expense Owner Summary', 'Overhead (INR)', 'Fixed (INR)', 'Entries', 'Total (INR)', 'Share (%)'],
    ...summary.ownerBreakdown.map((o) => [
      o.expenseOwner,
      o.overheadInr,
      o.fixedInr,
      o.count,
      o.totalInr,
      o.sharePct,
    ]),
    [],
    ['Overhead Cost — Category Breakdown', 'Entries', 'Amount (INR)', 'Share of Overhead (%)'],
    ...summary.overheadCategories.map((c) => [c.category, c.count, c.totalInr, c.sharePct]),
    [],
    ['Fixed Cost — Category Breakdown', 'Entries', 'Amount (INR)', 'Share of Fixed (%)'],
    ...summary.fixedCategories.map((c) => [c.category, c.count, c.totalInr, c.sharePct]),
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary (Owner & Category)');

  const registerRows = summary.filteredItems.map((e, idx) => ({
    SrNo: idx + 1,
    Date: e.expenseDate,
    Month: e.expenseMonth,
    ExpenseOwner: normalizeExpenseOwner(e.expenseOwner),
    CostType: e.costType === 'overhead' ? 'Overhead Cost' : 'Fixed Cost',
    Category: e.category,
    Description: e.description,
    VendorPayee: e.vendorName ?? '-',
    VoucherNo: e.voucherNo ?? '-',
    PaymentMode: e.paymentMode.toUpperCase(),
    AmountInr: e.amountInr,
    ApprovalStatus: e.isVetoEntry ? 'APPROVED (VETO)' : (e.status ?? 'approved').toUpperCase(),
    DeleteStatus: e.deleteApprovalStatus === 'pending' ? 'DELETE PENDING' : '-',
    Notes: e.notes ?? '-',
    EnteredBy: e.createdByName,
    ApprovedBy: e.approvedByName ?? '-',
  }));
  const wsRegister = XLSX.utils.json_to_sheet(registerRows);
  XLSX.utils.book_append_sheet(wb, wsRegister, 'Expenditure Register');

  XLSX.writeFile(wb, `sutradhar-expenditure-${monthFilter === 'all' ? 'all-months' : monthFilter}.xlsx`);
}

export function exportExpendituresPdf(
  expenditures: Expenditure[],
  options?: ExpenditureFilterOptions & { category?: string | null }
) {
  const report = prepareExpenditurePdfReport(expenditures, options);
  const { summary, categoryRows, registerItems } = report;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 36;
  const contentW = pageW - margin * 2;

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(margin, 28, contentW, 48, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('Neelam Textile — Mill Expenditure Report', margin + 12, 49);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  const activeCatSuffix = options?.category ? `  |  Category: ${options.category}` : '';
  doc.text(
    `Period: ${report.periodLabel}  |  Expense Owner: ${report.ownerFilterLabel}  |  Scope: ${report.costTypeFilterLabel}${activeCatSuffix}`,
    margin + 12,
    65
  );

  // KPI Summary Strip (4 clean bordered boxes)
  const kpiY = 88;
  const kpiGap = 8;
  const kpiW = (contentW - kpiGap * 3) / 4;
  const kpis = [
    {
      label: 'TOTAL APPROVED EXPENSE',
      value: `INR ${formatIndianNumber(summary.totalExpenditureInr, 2)}`,
      sub: `${summary.overheadCount + summary.fixedCount} approved entries`,
    },
    {
      label: 'OVERHEAD COST',
      value: `INR ${formatIndianNumber(summary.overheadTotalInr, 2)}`,
      sub: `${summary.overheadPct.toFixed(1)}% (${summary.overheadCount} entries)`,
    },
    {
      label: 'FIXED COST',
      value: `INR ${formatIndianNumber(summary.fixedTotalInr, 2)}`,
      sub: `${summary.fixedPct.toFixed(1)}% (${summary.fixedCount} entries)`,
    },
    {
      label: 'EXPENSE OWNERS',
      value: `${summary.ownerBreakdown.length}`,
      sub: `${categoryRows.length} active categories`,
    },
  ];

  kpis.forEach((box, idx) => {
    const x = margin + idx * (kpiW + kpiGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.rect(x, kpiY, kpiW, 48, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(box.label, x + 8, kpiY + 14);

    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(box.value, x + 8, kpiY + 30);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(box.sub, x + 8, kpiY + 42);
  });

  // Section 1: Expense Owner Summary (Approved)
  let cursorY = kpiY + 66;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Expense Owner Summary (Approved)', margin, cursorY);

  autoTable(doc, {
    startY: cursorY + 6,
    margin: { left: margin, right: margin },
    theme: 'grid',
    head: [['Sr', 'Expense Owner', 'Overhead (INR)', 'Fixed (INR)', 'Entries', 'Total Spend (INR)', 'Share %']],
    body:
      summary.ownerBreakdown.length > 0
        ? summary.ownerBreakdown.map((o, idx) => [
            String(idx + 1),
            o.expenseOwner,
            formatIndianNumber(o.overheadInr, 2),
            formatIndianNumber(o.fixedInr, 2),
            String(o.count),
            formatIndianNumber(o.totalInr, 2),
            `${o.sharePct.toFixed(1)}%`,
          ])
        : [['-', 'No approved expenditures in this period', '0.00', '0.00', '0', '0.00', '0.0%']],
    foot: [
      [
        '',
        'Total Approved Expenditure',
        formatIndianNumber(summary.overheadTotalInr, 2),
        formatIndianNumber(summary.fixedTotalInr, 2),
        String(summary.overheadCount + summary.fixedCount),
        formatIndianNumber(summary.totalExpenditureInr, 2),
        summary.totalExpenditureInr > 0 ? '100.0%' : '0.0%',
      ],
    ],
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [15, 23, 42], lineColor: [203, 213, 225] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 26 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'center', cellWidth: 46 },
      5: { halign: 'right', fontStyle: 'bold' },
      6: { halign: 'right', cellWidth: 48 },
    },
  });

  // Section 2: Expense Category Summary (Approved)
  cursorY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cursorY + 60) + 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Expense Category Summary (Approved)', margin, cursorY);

  autoTable(doc, {
    startY: cursorY + 6,
    margin: { left: margin, right: margin },
    theme: 'grid',
    head: [['Sr', 'Expense Category', 'Cost Type', 'Entries', 'Amount (INR)', 'Share %']],
    body:
      categoryRows.length > 0
        ? categoryRows.map((c, idx) => [
            String(idx + 1),
            c.category,
            c.costType === 'overhead' ? 'Overhead Cost' : 'Fixed Cost',
            String(c.count),
            formatIndianNumber(c.totalInr, 2),
            `${c.shareOfTotalPct.toFixed(1)}%`,
          ])
        : [['-', 'No approved categories in this period', '-', '0', '0.00', '0.0%']],
    foot: [
      [
        '',
        'All Categories Total',
        '',
        String(summary.overheadCount + summary.fixedCount),
        formatIndianNumber(summary.totalExpenditureInr, 2),
        summary.totalExpenditureInr > 0 ? '100.0%' : '0.0%',
      ],
    ],
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [15, 23, 42], lineColor: [203, 213, 225] },
    headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 26 },
      2: { cellWidth: 82 },
      3: { halign: 'center', cellWidth: 46 },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right', cellWidth: 50 },
    },
  });

  // Section 3: Detailed Expenditure Register
  cursorY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cursorY + 60) + 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`3. Detailed Expenditure Register (${registerItems.length} entries)`, margin, cursorY);

  autoTable(doc, {
    startY: cursorY + 6,
    margin: { left: margin, right: margin },
    theme: 'grid',
    head: [['Sr', 'Date', 'Expense Owner', 'Type', 'Category', 'Description / Vendor', 'Mode', 'Status', 'Amount (INR)']],
    body:
      registerItems.length > 0
        ? registerItems.map((item, idx) => {
            const descParts = [item.description];
            if (item.vendorName) descParts.push(item.vendorName);
            if (item.voucherNo) descParts.push(`[${item.voucherNo}]`);
            return [
              String(idx + 1),
              item.expenseDate,
              normalizeExpenseOwner(item.expenseOwner),
              item.costType === 'overhead' ? 'Overhead' : 'Fixed',
              item.category,
              descParts.join(' · '),
              item.paymentMode.toUpperCase(),
              item.isVetoEntry ? 'VETO' : (item.status ?? 'approved').toUpperCase(),
              formatIndianNumber(item.amountInr, 2),
            ];
          })
        : [['-', '-', '-', '-', '-', 'No expenditure entries match current filters', '-', '-', '0.00']],
    styles: { fontSize: 7.5, cellPadding: 4, textColor: [15, 23, 42], lineColor: [203, 213, 225] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 22 },
      1: { cellWidth: 52 },
      2: { cellWidth: 72 },
      3: { cellWidth: 44 },
      4: { cellWidth: 78 },
      6: { halign: 'center', cellWidth: 34 },
      7: { halign: 'center', cellWidth: 46 },
      8: { halign: 'right', cellWidth: 62, fontStyle: 'bold' },
    },
  });

  const periodSlug = (options?.month && options.month !== 'all' ? options.month : 'all-months').replace(/[^a-zA-Z0-9_-]/g, '-');
  const ownerSlug =
    options?.expenseOwner && options.expenseOwner !== 'all'
      ? `-${options.expenseOwner.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`
      : '';
  doc.save(`sutradhar-expenditure-${periodSlug}${ownerSlug}.pdf`);
}

export function exportMachineProductionForecastExcel(
  report: PartyProductionForecastReport,
  machines: Machine[]
) {
  const wb = XLSX.utils.book_new();

  const forecastRows = report.rows.map((r, idx) => ({
    SrNo: idx + 1,
    PartyName: r.partyName,
    YarnSpecs: r.yarnSpecs.join(', ') || '-',
    LiveRawStockKg: r.balanceTotalKg,
    PolyStockKg: r.balancePolyKg,
    CottonStockKg: r.balanceCottonKg,
    AllottedSpindlesTotal: r.allottedSpindlesTotal,
    AssignedMachines:
      r.allocationDetails.length > 0
        ? r.allocationDetails
            .map(
              (d) =>
                `${d.machineCode}${d.machineType === 'tfo' && d.deck ? ` [${d.deck === 'upper' ? 'Upper Deck' : 'Lower Deck'}]` : ''}${d.qualityName ? ` (${d.qualityName})` : ''}${d.allottedSpindles > 0 ? ` ${d.allottedSpindles}sp` : ''}${d.machineType === 'tfo' && d.pulleySize ? ` Pulley:${d.pulleySize}` : ''}${d.machineType === 'tfo' && d.tpi ? ` ${d.tpi}TPI` : ''}`
            )
            .join(' | ')
        : 'Unassigned',
    PrimaryDailyOutputKg: r.primaryDailyOutputKg,
    AuxiliaryDailyCapacityKg: r.auxiliaryDailyCapacityKg,
    FeederBottleneck: r.feederBottleneck ? 'YES' : 'NO',
    [`Forecast_${report.horizonDays}d_Kg`]: r.horizonOutputKg,
    EstDaysToClearStock: r.daysToClearStock ?? '-',
    ProjectedCompletionDate: r.projectedCompletionDate ?? '-',
    SpindleBasis:
      r.spindleBasis === 'confirmed'
        ? 'Spindle Confirmed'
        : r.spindleBasis === 'mixed'
        ? 'Partial Confirmed'
        : r.spindleBasis === 'estimated_tbd'
        ? 'Est. (Spindle TBD)'
        : 'Unassigned',
  }));
  const wsForecast = XLSX.utils.json_to_sheet(forecastRows);
  XLSX.utils.book_append_sheet(wb, wsForecast, `Party Forecast (${report.horizonDays}d)`);

  const rosterRows = machines.map((m, idx) => {
    const effAllocs = getEffectiveMachineAllocations(m);
    const allottedTotal = getMachineAllottedSpindles(m);
    return {
      SrNo: idx + 1,
      Code: m.code,
      Name: m.name,
      MachineType: MACHINE_TYPE_CATALOG[m.machineType].label,
      Stage: MACHINE_TYPE_CATALOG[m.machineType].stage.toUpperCase(),
      TFO_TPI: m.machineType === 'tfo' ? (m.tpi ?? '-') : '-',
      SpindleCount: m.spindleCount ?? 'TBD',
      AllottedSpindles: allottedTotal,
      SpindleConfirmed: m.spindleConfirmed ? 'CONFIRMED' : 'NOT CONFIRMED',
      KgPerSpindle24h: m.kgPerSpindlePerDay,
      EstOutput24hKg: m.estimatedDailyKg,
      EfficiencyPct: m.efficiencyPct,
      HoursPerDay: m.workingHoursPerDay,
      RunStatus: m.runStatus.toUpperCase(),
      MultiPartyAllocations:
        effAllocs.length > 0
          ? effAllocs
              .map(
                (a) =>
                  `${m.machineType === 'tfo' && a.deck ? `[${a.deck === 'upper' ? 'Upper Deck' : 'Lower Deck'}] ` : ''}${a.partyName || a.partyId} · ${a.qualityName || '-'} · ${a.allottedSpindles} sp${m.machineType === 'tfo' && a.pulleySize ? ` · Pulley ${a.pulleySize}` : ''}${m.machineType === 'tfo' && a.tpi ? ` · ${a.tpi} TPI` : ''}`
              )
              .join(' | ')
          : 'Unassigned',
      EffectiveDailyOutputKg: calculateMachineDailyOutputKg(m),
      ApprovalStatus: m.isVetoEntry ? 'APPROVED (VETO)' : m.approvalStatus.toUpperCase(),
    };
  });
  const wsRoster = XLSX.utils.json_to_sheet(rosterRows);
  XLSX.utils.book_append_sheet(wb, wsRoster, 'Machine Floor Roster');

  XLSX.writeFile(wb, `sutradhar-machine-forecast-${report.horizonDays}d-${report.asOfDate}.xlsx`);
}

export function exportQualityReportExcel(
  summary: QualitySummaryReport,
  qualityChecks: QualityCheck[],
  asOfDate: string
) {
  const wb = XLSX.utils.book_new();

  const summaryRows: (string | number)[][] = [
    ['Neelam Textile — Quality Inspection Summary (Post-Inward / Pre-Dispatch & Return)', '', 'As Of', asOfDate],
    [],
    ['Metric', 'Count / Value'],
    ['Total Approved Inward Lots', summary.totalInwardLots],
    ['Awaiting QC Inspection', summary.awaitingQcCount],
    ['Pending QC Approval', summary.pendingApprovalCount],
    ['QC Passed Lots', summary.passedLotsCount],
    ['Hold / Re-check Lots', summary.holdLotsCount],
    ['Rejected / Returnable Lots', summary.rejectedLotsCount],
    ['QC Pass Rate (%)', summary.passRatePct],
    ['Total Inspected Weight (kg)', summary.totalInspectedKg],
    ['Total Passed Weight (kg)', summary.totalPassedKg],
    ['Total Rejected / Returnable Weight (kg)', summary.totalRejectedKg],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'QC Summary');

  const queueRows = summary.queue.map((item, idx) => ({
    SrNo: idx + 1,
    InwardDate: item.entry.entryDate,
    ChallanNo: item.entry.challanNo,
    PartyName: item.entry.partyName,
    Material: item.entry.materialType,
    Product: item.entry.productName,
    NetWeightKg: item.entry.netWeightKg,
    QCStatus: item.queueStatus.toUpperCase(),
    LatestGrade: item.latestApprovedCheck?.grade ?? '-',
    PassedKg: item.latestApprovedCheck?.passedWeightKg ?? 0,
    RejectedKg: item.latestApprovedCheck?.rejectedWeightKg ?? 0,
    DefectType: item.latestApprovedCheck?.defectType ?? '-',
    Inspector: item.latestApprovedCheck?.inspectorName ?? '-',
  }));
  const wsQueue = XLSX.utils.json_to_sheet(queueRows);
  XLSX.utils.book_append_sheet(wb, wsQueue, 'Inward Lot QC Queue');

  const registerRows = qualityChecks.map((q, idx) => ({
    SrNo: idx + 1,
    InspectionDate: q.inspectionDate,
    ChallanNo: q.challanNo,
    PartyName: q.partyName,
    Stage: q.stage === 'inward_raw' ? 'Post-Inward Raw QC' : 'Pre-Dispatch QC',
    Material: q.materialType,
    Product: q.productName,
    SpecDenierOrCount: q.specDenierOrCount,
    ActualDenierOrCount: q.actualDenierOrCount,
    VariancePct: q.variancePct,
    MoisturePct: q.moisturePct,
    TwistTPM: q.twistTpm ?? '-',
    InspectedKg: q.inspectedWeightKg,
    PassedKg: q.passedWeightKg,
    RejectedKg: q.rejectedWeightKg,
    Grade: q.grade,
    DefectType: q.defectType,
    Verdict: q.verdict.toUpperCase(),
    Inspector: q.inspectorName,
    ApprovalStatus: q.isVetoEntry ? 'APPROVED (VETO)' : q.approvalStatus.toUpperCase(),
    DeleteStatus: q.deleteApprovalStatus === 'pending' ? 'DELETE PENDING' : '-',
    Remarks: q.remarks ?? '-',
  }));
  const wsRegister = XLSX.utils.json_to_sheet(registerRows);
  XLSX.utils.book_append_sheet(wb, wsRegister, 'QC Inspection Register');

  XLSX.writeFile(wb, `sutradhar-quality-report-${asOfDate}.xlsx`);
}

export function exportStaffPayrollExcel(
  summary: MonthlyPayrollSummary,
  staffMembers: StaffMember[],
  attendanceRecords: AttendanceRecord[]
) {
  const wb = XLSX.utils.book_new();

  const payrollRows = summary.rows.map((r, idx) => ({
    SrNo: idx + 1,
    EmpCode: r.staff.empCode,
    FullName: r.staff.fullName,
    Phone: r.staff.phone,
    Department: getDepartmentLabel(r.staff.department, 'en'),
    Designation: r.staff.designation,
    Shift: getShiftLabel(r.staff.shift, 'en'),
    JoiningDate: r.staff.joiningDate,
    NewJoiner: r.isNewJoiner ? 'YES' : 'NO',
    PayModel: r.isMachineStaff ? 'PRODUCTION (INR/KG)' : 'FIXED PAY (MONTHLY)',
    RatePerKgOrMonthINR: r.isMachineStaff ? r.productionRatePerKgInr : r.staff.baseSalaryInr,
    MonthlyProductionKg: r.isMachineStaff ? r.productionKg : '-',
    DaysInMonth: r.daysInMonth,
    PresentDays: r.presentDays,
    HalfDays: r.halfDays,
    PaidLeaveDays: r.paidLeaveDays,
    WeekOffDays: r.weekOffDays,
    AbsentDays: r.absentDays,
    PayableDays: r.payableDays,
    OvertimeHours: r.overtimeHours,
    EarnedBasicOrProdINR: r.grossEarnedInr,
    OvertimePayINR: r.overtimePayInr,
    BonusINR: r.bonusInr,
    AdvanceDeductionINR: r.advanceDeductionInr,
    OtherDeductionINR: r.otherDeductionInr,
    NetPayableINR: r.netPayableInr,
    PaidINR: r.paidAmountInr,
    BalanceDueINR: r.balanceDueInr,
    PaymentStatus: r.paymentStatus.toUpperCase(),
    PaymentMode: r.paymentMode ? r.paymentMode.toUpperCase() : '-',
    PaidDate: r.paidDate ?? '-',
  }));
  const wsPayroll = XLSX.utils.json_to_sheet(payrollRows);
  XLSX.utils.book_append_sheet(wb, wsPayroll, 'Monthly Payroll');

  const monthAttendance = attendanceRecords
    .filter((a) => a.attendanceMonth === summary.salaryMonth)
    .sort((a, b) => a.attendanceDate.localeCompare(b.attendanceDate) || a.empCode.localeCompare(b.empCode))
    .map((a, idx) => ({
      SrNo: idx + 1,
      Date: a.attendanceDate,
      EmpCode: a.empCode,
      StaffName: a.staffName,
      Department: getDepartmentLabel(a.department, 'en'),
      Shift: getShiftLabel(a.shift, 'en'),
      Status: a.status.toUpperCase(),
      OvertimeHours: a.overtimeHours,
      MarkedBy: a.markedByName,
    }));
  const wsAtt = XLSX.utils.json_to_sheet(monthAttendance);
  XLSX.utils.book_append_sheet(wb, wsAtt, 'Attendance Log');

  const staffRows = staffMembers.map((s, idx) => ({
    SrNo: idx + 1,
    EmpCode: s.empCode,
    FullName: s.fullName,
    Phone: s.phone,
    Department: getDepartmentLabel(s.department, 'en'),
    Designation: s.designation,
    Shift: getShiftLabel(s.shift, 'en'),
    JoiningDate: s.joiningDate,
    PayModel: s.salaryType === 'production' ? 'PRODUCTION (INR/KG)' : 'FIXED PAY (MONTHLY)',
    RatePerKgOrMonthINR: s.baseSalaryInr,
    OTRatePerHrINR: s.overtimeRatePerHrInr,
    Status: s.status.toUpperCase(),
    IDLast4: s.aadhaarLast4 ? `****${s.aadhaarLast4}` : '-',
    BankLast4: s.bankAccountLast4 ? `****${s.bankAccountLast4}` : '-',
    Notes: s.notes ?? '-',
  }));
  const wsStaff = XLSX.utils.json_to_sheet(staffRows);
  XLSX.utils.book_append_sheet(wb, wsStaff, 'Staff Directory');

  XLSX.writeFile(wb, `sutradhar-attendance-salary-${summary.salaryMonth}.xlsx`);
}

export function exportSalarySlipPdf(row: StaffMonthlyPayrollRow) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('Neelam Textile — Staff Salary Slip', 40, 44);

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Payroll Month: ${row.salaryMonth}   |   Pay Basis: ${
      row.isMachineStaff ? 'PRODUCTION-BASED' : 'FIXED MONTHLY PAY'
    }   |   Status: ${row.paymentStatus.toUpperCase()}`,
    40,
    62
  );

  const salaryStructureLabel = row.isMachineStaff
    ? `INR ${row.productionRatePerKgInr.toFixed(2)} / kg (Production)`
    : `${formatCurrencyInr(row.staff.baseSalaryInr)} / month (Fixed Pay)`;

  autoTable(doc, {
    startY: 78,
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 6, textColor: [15, 23, 42] },
    body: [
      ['Employee Name', row.staff.fullName, 'Employee Code', row.staff.empCode],
      ['Department', getDepartmentLabel(row.staff.department, 'en'), 'Designation', row.staff.designation],
      ['Shift', getShiftLabel(row.staff.shift, 'en'), 'Joining Date', row.staff.joiningDate],
      ['Phone', row.staff.phone, 'Salary Structure', salaryStructureLabel],
    ],
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 110 },
      2: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 110 },
    },
  });

  const attStartY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 195;

  const baseEarningRow: [string, string, string] = row.isMachineStaff
    ? [
        'Monthly Production Earned (Machine Staff)',
        `${formatIndianNumber(row.productionKg, 2)} kg × INR ${row.productionRatePerKgInr.toFixed(2)}/kg (${row.presentDays}P · ${row.halfDays}HD · ${row.absentDays}A)`,
        formatIndianNumber(row.grossEarnedInr, 2),
      ]
    : [
        'Payable Days (Fixed Monthly Pay)',
        `${row.presentDays}P · ${row.halfDays}HD · ${row.paidLeaveDays}PL · ${row.weekOffDays}WO · ${row.absentDays}A = ${row.payableDays} / ${row.daysInMonth}d`,
        formatIndianNumber(row.grossEarnedInr, 2),
      ];

  autoTable(doc, {
    startY: attStartY + 14,
    theme: 'grid',
    head: [['Earnings & Attendance Breakdown', 'Details / Rate', 'Amount (INR)']],
    styles: { fontSize: 9.5, cellPadding: 6, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
    body: [
      baseEarningRow,
      [
        'Overtime Pay',
        `${row.overtimeHours} hrs × INR ${row.staff.overtimeRatePerHrInr}/hr`,
        formatIndianNumber(row.overtimePayInr, 2),
      ],
      ['Bonus / Incentive', '-', formatIndianNumber(row.bonusInr, 2)],
      ['Advance / Kharchi Deduction', 'Less', `- ${formatIndianNumber(row.advanceDeductionInr, 2)}`],
      ['Other Deduction', 'Less', `- ${formatIndianNumber(row.otherDeductionInr, 2)}`],
      ['NET PAYABLE SALARY', '', formatCurrencyInr(row.netPayableInr)],
      ['Amount Paid', `${row.paymentMode ? row.paymentMode.toUpperCase() : '-'} ${row.paidDate ?? ''}`.trim(), formatCurrencyInr(row.paidAmountInr)],
      ['Remaining Balance Due', '', formatCurrencyInr(row.balanceDueInr)],
    ],
    columnStyles: {
      2: { halign: 'right', fontStyle: 'bold' },
    },
  });

  doc.save(`salary-slip-${row.staff.empCode}-${row.salaryMonth}.pdf`);
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function exportFactoryLayoutPdf(
  layout: FactoryLayoutPlan,
  unitName: string,
  metrics: FactoryLayoutMetrics,
  unitMachines: Machine[],
  blueprintDataUrl?: string | null
) {
  const orientation = layout.floorWidthFt >= layout.floorLengthFt ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 28;

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(margin, margin, pageW - margin * 2, 46, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`Neelam Textile — ${layout.title}`, margin + 12, margin + 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${unitName}  |  Floor: ${layout.floorWidthFt} x ${layout.floorLengthFt} ft (${formatIndianNumber(
      metrics.totalFloorAreaSqFt
    )} sq ft)  |  Utilization: ${metrics.spaceUtilizationPct}%  |  Blocks: ${
      metrics.totalItemsCount
    }  |  Placed Load: ${metrics.totalPlacedKw.toFixed(1)} kW`,
    margin + 12,
    margin + 36
  );

  // North Badge on Header Right
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(147, 197, 253);
  doc.text('N ^', pageW - margin - 28, margin + 27);

  // Compute Floor Plan Viewport (Page 1)
  const rulerLeft = 24;
  const rulerTop = 16;
  const legendHeight = 42;
  const availW = pageW - margin * 2 - rulerLeft;
  const availH = pageH - margin * 2 - 58 - rulerTop - legendHeight;

  const scale = Math.min(availW / layout.floorWidthFt, availH / layout.floorLengthFt);
  const drawW = layout.floorWidthFt * scale;
  const drawH = layout.floorLengthFt * scale;
  const originX = margin + rulerLeft + (availW - drawW) / 2;
  const originY = margin + 56 + rulerTop + (availH - drawH) / 2;

  // Optional Blueprint Underlay
  if (blueprintDataUrl) {
    try {
      const imgFormat = blueprintDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(blueprintDataUrl, imgFormat, originX, originY, drawW, drawH, undefined, 'FAST');
    } catch {
      // Skip unsupported image format gracefully
    }
  }

  // Floor Plane Background & Grid
  if (!blueprintDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.rect(originX, originY, drawW, drawH, 'F');
  }

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  const majorStep = 10;
  for (let x = majorStep; x < layout.floorWidthFt; x += majorStep) {
    const px = originX + x * scale;
    doc.line(px, originY, px, originY + drawH);
  }
  for (let y = majorStep; y < layout.floorLengthFt; y += majorStep) {
    const py = originY + y * scale;
    doc.line(originX, py, originX + drawW, py);
  }

  // X & Y Foot Rulers
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  for (let x = 0; x <= layout.floorWidthFt; x += majorStep) {
    const px = originX + x * scale;
    doc.text(`${x}'`, px, originY - 4, { align: 'center' });
  }
  for (let y = 0; y <= layout.floorLengthFt; y += majorStep) {
    const py = originY + y * scale;
    doc.text(`${y}'`, originX - 4, py + 2.5, { align: 'right' });
  }

  // Outer Floor Wall Border
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1.6);
  doc.rect(originX, originY, drawW, drawH, 'S');

  const machineMap = new Map(unitMachines.map((m) => [m.id, m]));
  const overlappingSet = new Set<string>();
  for (const pair of metrics.overlapPairs) {
    overlappingSet.add(pair.aId);
    overlappingSet.add(pair.bId);
  }

  // Render Aisles first, then physical blocks on top
  const orderedItems = [
    ...layout.items.filter((i) => i.zoneType === 'aisle_passage'),
    ...layout.items.filter((i) => i.zoneType !== 'aisle_passage'),
  ];

  for (const item of orderedItems) {
    const bounds = getItemEffectiveBounds(item);
    const meta = LAYOUT_ZONE_CATALOG[item.zoneType];
    const rx = originX + bounds.x * scale;
    const ry = originY + bounds.y * scale;
    const rw = bounds.w * scale;
    const rh = bounds.h * scale;
    const isOverlap = overlappingSet.has(item.id);

    const [fr, fg, fb] = hexToRgbTuple(meta.fillHex);
    const [br, bg, bb] = isOverlap ? [220, 38, 38] : hexToRgbTuple(meta.borderHex);
    const [tr, tg, tb] = hexToRgbTuple(meta.textHex);

    doc.setFillColor(fr, fg, fb);
    doc.setDrawColor(br, bg, bb);
    doc.setLineWidth(item.zoneType === 'aisle_passage' ? 0.8 : 1.2);
    if (item.zoneType === 'aisle_passage') {
      doc.setLineDashPattern([3, 2], 0);
    } else {
      doc.setLineDashPattern([], 0);
    }
    doc.roundedRect(rx, ry, rw, rh, 2.5, 2.5, 'FD');
    doc.setLineDashPattern([], 0);

    // Block Label & Dimensions
    doc.setTextColor(tr, tg, tb);
    doc.setFont('helvetica', 'bold');
    const fontSize = Math.max(6, Math.min(8.5, rh * 0.28));
    doc.setFontSize(fontSize);
    const maxChars = Math.max(6, Math.floor((rw - 6) / (fontSize * 0.52)));
    const shortLabel =
      item.label.length > maxChars ? `${item.label.slice(0, maxChars - 1)}...` : item.label;
    doc.text(shortLabel, rx + 4, ry + Math.min(fontSize + 3, rh * 0.45));

    if (rh >= 22) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(Math.max(5.5, fontSize - 1.5));
      const dimText = `${bounds.w}x${bounds.h}'${item.rotation === 90 ? ' R' : ''}${
        item.powerKw && item.powerKw > 0 ? ` · ${item.powerKw}kW` : ''
      }`;
      doc.text(dimText, rx + 4, ry + rh - 4);
    }

    const linked = item.linkedMachineId ? machineMap.get(item.linkedMachineId) : undefined;
    if (linked && rw >= 24 && rh >= 14) {
      if (linked.runStatus === 'running') doc.setFillColor(16, 185, 129);
      else if (linked.runStatus === 'maintenance') doc.setFillColor(244, 63, 94);
      else doc.setFillColor(245, 158, 11);
      doc.circle(rx + rw - 5, ry + 5, 2.3, 'F');
    }
  }

  // Bottom Legend Strip
  const legendY = pageH - margin - 26;
  let lx = margin;
  doc.setFontSize(7.5);
  for (const zType of LAYOUT_ZONE_ORDER) {
    const count = metrics.zoneCounts[zType] ?? 0;
    if (count === 0) continue;
    const meta = LAYOUT_ZONE_CATALOG[zType];
    const [fr, fg, fb] = hexToRgbTuple(meta.fillHex);
    const [br, bg, bb] = hexToRgbTuple(meta.borderHex);
    const label = `${meta.shortCode}: ${meta.labelEn} (${count})`;
    const itemW = doc.getTextWidth(label) + 18;
    if (lx + itemW > pageW - margin) {
      lx = margin;
      break;
    }
    doc.setFillColor(fr, fg, fb);
    doc.setDrawColor(br, bg, bb);
    doc.setLineWidth(0.7);
    doc.rect(lx, legendY, 8, 8, 'FD');
    doc.setTextColor(30, 41, 59);
    doc.text(label, lx + 11, legendY + 6.5);
    lx += itemW + 6;
  }

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Overlap Check: ${
      metrics.overlapPairs.length === 0
        ? '0 Overlaps (Clear Aisles)'
        : `${metrics.overlapPairs.length} Overlap(s) Detected`
    }   |   Generated: ${new Date().toISOString().slice(0, 10)}`,
    margin,
    pageH - margin + 2
  );

  // Page 2: Equipment & Zone Schedule Table
  doc.addPage(orientation);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(`Neelam Textile — ${unitName} Floor Block Schedule`, margin, margin + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${layout.title} · ${layout.floorWidthFt} x ${layout.floorLengthFt} ft (${metrics.totalItemsCount} blocks, ${metrics.totalPlacedKw.toFixed(1)} kW placed)`,
    margin,
    margin + 27
  );

  autoTable(doc, {
    startY: margin + 38,
    margin: { left: margin, right: margin },
    theme: 'grid',
    head: [
      [
        '#',
        'Block Label',
        'Zone Type',
        'Pos (X, Y) ft',
        'Size (W x D) ft',
        'Rot.',
        'Linked Machine',
        'Load (kW)',
        'Notes',
      ],
    ],
    styles: { fontSize: 8.5, cellPadding: 4.5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
    body: layout.items.map((item, idx) => {
      const bounds = getItemEffectiveBounds(item);
      const meta = LAYOUT_ZONE_CATALOG[item.zoneType];
      const linked = item.linkedMachineId ? machineMap.get(item.linkedMachineId) : undefined;
      return [
        String(idx + 1),
        item.label,
        meta.labelEn,
        `${item.x}, ${item.y}`,
        `${bounds.w} x ${bounds.h}`,
        `${item.rotation} deg`,
        linked ? `${linked.code} (${linked.runStatus})` : '-',
        item.powerKw && item.powerKw > 0 ? item.powerKw.toFixed(2) : '-',
        item.notes ?? '-',
      ];
    }),
    columnStyles: {
      0: { cellWidth: 24, halign: 'center' },
      3: { halign: 'center' },
      4: { halign: 'center' },
      5: { halign: 'center' },
      7: { halign: 'right' },
    },
  });

  const slug = unitName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`Neelam_Textile_Factory_Layout_${slug || layout.unitId}.pdf`);
}



