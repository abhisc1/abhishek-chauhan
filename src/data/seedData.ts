import type {
  AttendanceRecord,
  AttendanceStatus,
  BilledByParty,
  Expenditure,
  Machine,
  MillUnit,
  MonthlyBill,
  Party,
  PolyesterSubType,
  QualityCheck,
  SalaryPayment,
  StaffMember,
  TeamMember,
  YarnEntry,
} from '../types/textile';
import { calculateCombinedYarnConversion, calculateSpecVariancePct, round2 } from '../utils/yarnMath';

const BASE_TIME = Date.parse('2026-12-08T08:00:00Z');

export const SEED_BILLED_BY_PARTIES: BilledByParty[] = [
  {
    id: 'bbp-neelam-textile',
    name: 'Neelam Textile',
    gstin: '24AABCN8841K1Z5',
    isDefault: true,
    createdBy: 'seed-admin',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 365,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60,
    syncState: 'synced',
  },
];

export const SEED_UNITS: MillUnit[] = [
  {
    id: 'unit-1',
    code: 'UNIT-1',
    name: 'Unit 1 — Main Twisting Plant',
    location: 'Pandesara GIDC, Surat',
    gstin: '24AABCN8841K1Z5',
    managerName: 'Abhishek Sharma',
    phone: '9825100001',
    active: true,
    createdBy: 'seed-admin',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 365,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60,
    syncState: 'synced',
  },
  {
    id: 'unit-2',
    code: 'UNIT-2',
    name: 'Unit 2 — TFO & Doubling Division',
    location: 'Sachin GIDC, Surat',
    gstin: '24AABCN8841K2Z4',
    managerName: 'Suresh Agarwal',
    phone: '9825100002',
    active: true,
    createdBy: 'seed-admin',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 240,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60,
    syncState: 'synced',
  },
  {
    id: 'unit-3',
    code: 'UNIT-3',
    name: 'Unit 3 — Winding & Export Unit',
    location: 'Kim Industrial Estate, Surat',
    gstin: '24AABCN8841K3Z3',
    managerName: 'Ramesh Patel',
    phone: '9825100003',
    active: true,
    createdBy: 'seed-admin',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 120,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60,
    syncState: 'synced',
  },
];

const SEED_UNIT_CYCLE = ['unit-1', 'unit-2', 'unit-3'] as const;

const SEED_PARTY_UNIT_MAP: Record<string, string> = {
  'party-amoba': 'unit-1',
  'party-rktextile': 'unit-1',
  'party-jaylaxmi': 'unit-1',
  'party-aquiab': 'unit-1',
  'party-shreeganesh': 'unit-1',
  'party-matarani': 'unit-2',
  'party-shakeel': 'unit-2',
  'party-global': 'unit-2',
  'party-masupreme': 'unit-2',
  'party-mmfabric': 'unit-2',
  'party-meetpoly': 'unit-3',
  'party-uatextiles': 'unit-3',
  'party-zzzgroup': 'unit-3',
  'party-gsexport': 'unit-3',
};

export function getSeedPartyUnitId(partyId: string): string {
  return SEED_PARTY_UNIT_MAP[partyId] ?? 'unit-1';
}

const SEED_MACHINE_UNIT_MAP: Record<string, string> = {
  'mach-tfo-03': 'unit-1',
  'mach-tfo-04': 'unit-1',
  'mach-tfo-06': 'unit-1',
  'mach-tfo-07': 'unit-1',
  'mach-comb-02': 'unit-1',
  'mach-comb-04': 'unit-1',
  'mach-rew-01': 'unit-1',
  'mach-sz-05': 'unit-1',
  'mach-tfo-01': 'unit-2',
  'mach-tfo-02': 'unit-2',
  'mach-tfo-05': 'unit-2',
  'mach-tfo-08': 'unit-2',
  'mach-comb-01': 'unit-2',
  'mach-comb-03': 'unit-2',
  'mach-sz-03': 'unit-2',
  'mach-sz-01': 'unit-3',
  'mach-sz-02': 'unit-3',
  'mach-sz-04': 'unit-3',
  'mach-szbf-01': 'unit-3',
  'mach-int-01': 'unit-3',
};

/**
 * Deterministic seed dataset for Neelam Textile's multi-unit operations.
 */
export const SEED_PARTIES: Party[] = [
  { id: 'party-amoba', name: 'Amoba Textile', phone: '9825100101', gstin: '24AAACA4012K1Z5', city: 'Surat', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: BASE_TIME - 1000 * 60 * 15, createdBy: 'seed-admin' },
  { id: 'party-aquiab', name: 'Aquiab Textile', phone: '9825100102', gstin: '24AABCA8821M1Z2', city: 'Bhiwandi', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 21, lastActivityMs: BASE_TIME - 1000 * 60 * 240, createdBy: 'seed-admin' },
  { id: 'party-global', name: 'Global Fabrics', phone: '9825100103', gstin: '24AACCG2219B1Z8', city: 'Surat', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: BASE_TIME - 1000 * 60 * 60, createdBy: 'seed-admin' },
  { id: 'party-jaylaxmi', name: 'Jay Laxmi Tradelink', phone: '9825100104', gstin: '24AADCJ9940P1Z1', city: 'Ahmedabad', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: BASE_TIME - 1000 * 60 * 95, createdBy: 'seed-admin' },
  { id: 'party-masupreme', name: 'M A Supreme Textile', phone: '9825100105', gstin: '24AAECM4102H1Z9', city: 'Ichalkaranji', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 25, lastActivityMs: BASE_TIME - 1000 * 60 * 320, createdBy: 'seed-admin' },
  { id: 'party-mmfabric', name: 'M M Fabric', phone: '9825100106', gstin: '24AAFFM7390N1Z4', city: 'Surat', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: BASE_TIME - 1000 * 60 * 500, createdBy: 'seed-admin' },
  { id: 'party-matarani', name: 'Mata Rani Textile', phone: '9825100107', gstin: '24AAGCM5581R1Z3', city: 'Surat', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: BASE_TIME - 1000 * 60 * 30, createdBy: 'seed-admin' },
  { id: 'party-meetpoly', name: 'Meet Poly Yarn', phone: '9825100108', gstin: '24AAHCM1983F1Z7', city: 'Silvassa', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 15, lastActivityMs: BASE_TIME - 1000 * 60 * 110, createdBy: 'seed-admin' },
  { id: 'party-rktextile', name: 'R K Textile', phone: '9825100109', gstin: '24AAICR3321L1Z0', city: 'Surat', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: BASE_TIME - 1000 * 60 * 145, createdBy: 'seed-admin' },
  { id: 'party-shakeel', name: 'Shakeel A Textile', phone: '9825100110', gstin: '24AAJCS6012D1Z6', city: 'Malegaon', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: BASE_TIME - 1000 * 60 * 45, createdBy: 'seed-admin' },
  { id: 'party-uatextiles', name: 'U A Textiles', phone: '9825100111', gstin: '24AAKCU4123G1Z2', city: 'Surat', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 21, lastActivityMs: BASE_TIME - 1000 * 60 * 210, createdBy: 'seed-admin' },
  { id: 'party-zzzgroup', name: 'ZZZ Group', phone: '9825100112', gstin: '24AALCZ8029Q1Z8', city: 'Vapi', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: BASE_TIME - 1000 * 60 * 170, createdBy: 'seed-admin' },
  { id: 'party-gsexport', name: 'G S Export P. Ltd', phone: '9825100113', gstin: '24AAMCG1192E1Z5', city: 'Mumbai', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 45, lastActivityMs: BASE_TIME - 1000 * 60 * 410, createdBy: 'seed-admin' },
  { id: 'party-shreeganesh', name: 'Shree Ganesh Weaving', phone: '9825100114', gstin: '24AANCS7741K1Z9', city: 'Surat', openingStockPolyKg: 0, openingStockCottonKg: 0, creditDays: 30, lastActivityMs: Date.parse('2026-10-25T10:00:00Z'), createdBy: 'seed-admin', deliveryCompletedDate: '2026-10-25' },
];

function deriveSeedLotNo(
  entryDate: string,
  challanNo: string,
  entryType: 'receive' | 'return' | 'dispatch',
  materialType: 'polyester' | 'cotton' | 'combined',
  polyesterType?: PolyesterSubType
): string {
  const yymm = `${entryDate.slice(2, 4)}${entryDate.slice(5, 7)}`;
  const digits = challanNo.replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase();
  const tag =
    entryType === 'dispatch'
      ? 'DS'
      : entryType === 'return'
      ? 'RT'
      : materialType === 'cotton'
      ? 'CT'
      : polyesterType === 'mono'
      ? 'PM'
      : 'PF';
  return `LOT-${yymm}-${tag}${digits}`;
}

function makeDispatch(params: {
  id: string;
  partyId: string;
  partyName: string;
  entryDate: string;
  challanNo: string;
  lotNo?: string;
  barcode: string;
  productName: string;
  polyDenier: number;
  polyPlies: number;
  cottonCount: number;
  cottonPlies: number;
  twistContractionPct: number;
  netWeightKg: number;
  ratePerKg: number;
  status?: 'approved' | 'pending';
  offsetMins: number;
}): YarnEntry {
  const conv = calculateCombinedYarnConversion({
    polyDenier: params.polyDenier,
    polyPlies: params.polyPlies,
    cottonCount: params.cottonCount,
    cottonPlies: params.cottonPlies,
    twistContractionPct: params.twistContractionPct,
    netWeightKg: params.netWeightKg,
  });
  const ts = BASE_TIME - params.offsetMins * 60 * 1000;
  return {
    id: params.id,
    unitId: getSeedPartyUnitId(params.partyId),
    entryType: 'dispatch',
    partyId: params.partyId,
    partyName: params.partyName,
    entryDate: params.entryDate,
    challanNo: params.challanNo,
    lotNo: params.lotNo ?? deriveSeedLotNo(params.entryDate, params.challanNo, 'dispatch', 'combined'),
    barcode: params.barcode,
    materialType: 'combined',
    productName: params.productName,
    polyDenier: params.polyDenier,
    polyPlies: params.polyPlies,
    cottonCount: params.cottonCount,
    cottonPlies: params.cottonPlies,
    twistContractionPct: params.twistContractionPct,
    netWeightKg: params.netWeightKg,
    polyWeightKg: conv.polyWeightKg,
    cottonWeightKg: conv.cottonWeightKg,
    bagsCount: Math.max(1, Math.round(params.netWeightKg / 50)),
    packageUnit: 'bags',
    ratePerKg: params.ratePerKg,
    status: params.status ?? 'approved',
    createdBy: 'op-ramesh',
    createdByName: 'Ramesh Patel',
    approvedBy: params.status === 'pending' ? undefined : 'admin-abhishek',
    approvedByName: params.status === 'pending' ? undefined : 'Abhishek Sharma (Approver)',
    createdAtMs: ts,
    updatedAtMs: ts,
    syncState: 'synced',
  };
}

function makeInward(params: {
  id: string;
  entryType: 'receive' | 'return';
  partyId: string;
  partyName: string;
  entryDate: string;
  challanNo: string;
  lotNo?: string;
  barcode: string;
  materialType: 'polyester' | 'cotton';
  polyesterType?: PolyesterSubType;
  polyDenier?: number;
  cottonCount?: number;
  netWeightKg: number;
  status?: 'approved' | 'pending';
  offsetMins: number;
}): YarnEntry {
  const ts = BASE_TIME - params.offsetMins * 60 * 1000;
  const isPoly = params.materialType === 'polyester';
  const resolvedPolyType: PolyesterSubType | undefined = isPoly
    ? params.polyesterType ?? 'filament'
    : undefined;
  return {
    id: params.id,
    unitId: getSeedPartyUnitId(params.partyId),
    entryType: params.entryType,
    partyId: params.partyId,
    partyName: params.partyName,
    entryDate: params.entryDate,
    challanNo: params.challanNo,
    lotNo:
      params.lotNo ??
      deriveSeedLotNo(params.entryDate, params.challanNo, params.entryType, params.materialType, resolvedPolyType),
    barcode: params.barcode,
    materialType: params.materialType,
    ...(resolvedPolyType ? { polyesterType: resolvedPolyType } : {}),
    productName: isPoly
      ? `${params.polyDenier ?? 150}D Polyester ${resolvedPolyType === 'mono' ? 'Mono' : 'Filament'}`
      : `${params.cottonCount ?? 40}s Cotton Raw`,
    polyDenier: isPoly ? (params.polyDenier ?? 150) : 0,
    polyPlies: isPoly ? 1 : 0,
    cottonCount: isPoly ? 0 : (params.cottonCount ?? 40),
    cottonPlies: isPoly ? 0 : 1,
    twistContractionPct: 0,
    netWeightKg: params.netWeightKg,
    polyWeightKg: isPoly ? params.netWeightKg : 0,
    cottonWeightKg: isPoly ? 0 : params.netWeightKg,
    bagsCount: Math.max(1, Math.round(params.netWeightKg / (isPoly ? 30 : 50))),
    packageUnit: isPoly ? 'cartons' : 'bags',
    ratePerKg: 0,
    status: params.status ?? 'approved',
    createdBy: 'op-ramesh',
    createdByName: 'Ramesh Patel',
    approvedBy: params.status === 'pending' ? undefined : 'admin-abhishek',
    approvedByName: params.status === 'pending' ? undefined : 'Abhishek Sharma (Approver)',
    createdAtMs: ts,
    updatedAtMs: ts,
    syncState: 'synced',
  };
}

export const SEED_NOV_CARRYOVER_ENTRIES: YarnEntry[] = [
  // Prior-month (November) approved inward entries — Opening Stock for December is calculated automatically from these
  makeInward({ id: 'ent-nov-01', entryType: 'receive', partyId: 'party-aquiab', partyName: 'Aquiab Textile', entryDate: '2026-11-25', challanNo: 'IN-2501', barcode: 'TEX-IN-2501', materialType: 'polyester', polyDenier: 75, netWeightKg: 82, offsetMins: 18500 }),
  makeInward({ id: 'ent-nov-02', entryType: 'receive', partyId: 'party-aquiab', partyName: 'Aquiab Textile', entryDate: '2026-11-25', challanNo: 'IN-2502', barcode: 'TEX-IN-2502', materialType: 'cotton', cottonCount: 60, netWeightKg: 60, offsetMins: 18490 }),
  makeInward({ id: 'ent-nov-03', entryType: 'receive', partyId: 'party-global', partyName: 'Global Fabrics', entryDate: '2026-11-25', challanNo: 'IN-2503', barcode: 'TEX-IN-2503', materialType: 'polyester', polyDenier: 150, netWeightKg: 405, offsetMins: 18480 }),
  makeInward({ id: 'ent-nov-04', entryType: 'receive', partyId: 'party-global', partyName: 'Global Fabrics', entryDate: '2026-11-25', challanNo: 'IN-2504', barcode: 'TEX-IN-2504', materialType: 'cotton', cottonCount: 40, netWeightKg: 328, offsetMins: 18470 }),
  makeInward({ id: 'ent-nov-05', entryType: 'receive', partyId: 'party-jaylaxmi', partyName: 'Jay Laxmi Tradelink', entryDate: '2026-11-25', challanNo: 'IN-2505', barcode: 'TEX-IN-2505', materialType: 'polyester', polyDenier: 100, netWeightKg: 2980, offsetMins: 18460 }),
  makeInward({ id: 'ent-nov-06', entryType: 'receive', partyId: 'party-jaylaxmi', partyName: 'Jay Laxmi Tradelink', entryDate: '2026-11-25', challanNo: 'IN-2506', barcode: 'TEX-IN-2506', materialType: 'cotton', cottonCount: 30, netWeightKg: 2457, offsetMins: 18450 }),
  makeInward({ id: 'ent-nov-07', entryType: 'receive', partyId: 'party-masupreme', partyName: 'M A Supreme Textile', entryDate: '2026-11-25', challanNo: 'IN-2507', barcode: 'TEX-IN-2507', materialType: 'polyester', polyDenier: 150, netWeightKg: 520, offsetMins: 18440 }),
  makeInward({ id: 'ent-nov-08', entryType: 'receive', partyId: 'party-masupreme', partyName: 'M A Supreme Textile', entryDate: '2026-11-25', challanNo: 'IN-2508', barcode: 'TEX-IN-2508', materialType: 'cotton', cottonCount: 40, netWeightKg: 442, offsetMins: 18430 }),
  makeInward({ id: 'ent-nov-09', entryType: 'receive', partyId: 'party-mmfabric', partyName: 'M M Fabric', entryDate: '2026-11-25', challanNo: 'IN-2509', barcode: 'TEX-IN-2509', materialType: 'polyester', polyDenier: 150, netWeightKg: 280, offsetMins: 18420 }),
  makeInward({ id: 'ent-nov-10', entryType: 'receive', partyId: 'party-mmfabric', partyName: 'M M Fabric', entryDate: '2026-11-25', challanNo: 'IN-2510', barcode: 'TEX-IN-2510', materialType: 'cotton', cottonCount: 40, netWeightKg: 235, offsetMins: 18410 }),
  makeInward({ id: 'ent-nov-11', entryType: 'receive', partyId: 'party-matarani', partyName: 'Mata Rani Textile', entryDate: '2026-11-25', challanNo: 'IN-2511', barcode: 'TEX-IN-2511', materialType: 'polyester', polyDenier: 150, netWeightKg: 1450, offsetMins: 18400 }),
  makeInward({ id: 'ent-nov-12', entryType: 'receive', partyId: 'party-matarani', partyName: 'Mata Rani Textile', entryDate: '2026-11-25', challanNo: 'IN-2512', barcode: 'TEX-IN-2512', materialType: 'cotton', cottonCount: 30, netWeightKg: 1208, offsetMins: 18390 }),
  makeInward({ id: 'ent-nov-13', entryType: 'receive', partyId: 'party-meetpoly', partyName: 'Meet Poly Yarn', entryDate: '2026-11-25', challanNo: 'IN-2513', barcode: 'TEX-IN-2513', materialType: 'polyester', polyDenier: 75, netWeightKg: 810, offsetMins: 18380 }),
  makeInward({ id: 'ent-nov-14', entryType: 'receive', partyId: 'party-meetpoly', partyName: 'Meet Poly Yarn', entryDate: '2026-11-25', challanNo: 'IN-2514', barcode: 'TEX-IN-2514', materialType: 'cotton', cottonCount: 60, netWeightKg: 662, offsetMins: 18370 }),
  makeInward({ id: 'ent-nov-15', entryType: 'receive', partyId: 'party-rktextile', partyName: 'R K Textile', entryDate: '2026-11-25', challanNo: 'IN-2515', barcode: 'TEX-IN-2515', materialType: 'polyester', polyDenier: 150, netWeightKg: 790, offsetMins: 18360 }),
  makeInward({ id: 'ent-nov-16', entryType: 'receive', partyId: 'party-rktextile', partyName: 'R K Textile', entryDate: '2026-11-25', challanNo: 'IN-2516', barcode: 'TEX-IN-2516', materialType: 'cotton', cottonCount: 40, netWeightKg: 675, offsetMins: 18350 }),
  makeInward({ id: 'ent-nov-17', entryType: 'receive', partyId: 'party-shakeel', partyName: 'Shakeel A Textile', entryDate: '2026-11-25', challanNo: 'IN-2517', barcode: 'TEX-IN-2517', materialType: 'polyester', polyDenier: 75, netWeightKg: 4521, offsetMins: 18340 }),
  makeInward({ id: 'ent-nov-18', entryType: 'receive', partyId: 'party-shakeel', partyName: 'Shakeel A Textile', entryDate: '2026-11-25', challanNo: 'IN-2518', barcode: 'TEX-IN-2518', materialType: 'cotton', cottonCount: 40, netWeightKg: 3900, offsetMins: 18330 }),
  makeInward({ id: 'ent-nov-19', entryType: 'receive', partyId: 'party-uatextiles', partyName: 'U A Textiles', entryDate: '2026-11-25', challanNo: 'IN-2519', barcode: 'TEX-IN-2519', materialType: 'polyester', polyDenier: 100, netWeightKg: 112, offsetMins: 18320 }),
  makeInward({ id: 'ent-nov-20', entryType: 'receive', partyId: 'party-uatextiles', partyName: 'U A Textiles', entryDate: '2026-11-25', challanNo: 'IN-2520', barcode: 'TEX-IN-2520', materialType: 'cotton', cottonCount: 30, netWeightKg: 95, offsetMins: 18310 }),
  makeInward({ id: 'ent-nov-21', entryType: 'receive', partyId: 'party-zzzgroup', partyName: 'ZZZ Group', entryDate: '2026-11-25', challanNo: 'IN-2521', barcode: 'TEX-IN-2521', materialType: 'polyester', polyDenier: 150, netWeightKg: 6, offsetMins: 18300 }),
  makeInward({ id: 'ent-nov-22', entryType: 'receive', partyId: 'party-zzzgroup', partyName: 'ZZZ Group', entryDate: '2026-11-25', challanNo: 'IN-2522', barcode: 'TEX-IN-2522', materialType: 'cotton', cottonCount: 40, netWeightKg: 5, offsetMins: 18290 }),
];

export const SEED_ENTRIES: YarnEntry[] = [
  ...SEED_NOV_CARRYOVER_ENTRIES,

  // 1. Amoba Textile: Opening 0, Receive 12121, Return 0, Dispatch 9693 -> Closing 2428
  makeInward({ id: 'ent-01', entryType: 'receive', partyId: 'party-amoba', partyName: 'Amoba Textile', entryDate: '2026-12-01', challanNo: 'IN-2601', barcode: 'TEX-IN-2601', materialType: 'polyester', polyDenier: 150, netWeightKg: 6545, offsetMins: 1800 }),
  makeInward({ id: 'ent-02', entryType: 'receive', partyId: 'party-amoba', partyName: 'Amoba Textile', entryDate: '2026-12-03', challanNo: 'IN-2602', barcode: 'TEX-IN-2602', materialType: 'cotton', cottonCount: 40, netWeightKg: 5576, offsetMins: 1600 }),
  makeDispatch({ id: 'ent-03', partyId: 'party-amoba', partyName: 'Amoba Textile', entryDate: '2026-12-06', challanNo: 'DS-9001', barcode: 'TEX-DS-9001', productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0, netWeightKg: 9693, ratePerKg: 64, offsetMins: 15 }),

  // 2. Aquiab Textile: Opening 142, Receive 0, Return 0, Dispatch 180 -> Bal -38 (Negative alert!)
  makeDispatch({ id: 'ent-04', partyId: 'party-aquiab', partyName: 'Aquiab Textile', entryDate: '2026-12-04', challanNo: 'DS-9002', barcode: 'TEX-DS-9002', productName: '60s / 75D', polyDenier: 75, polyPlies: 1, cottonCount: 60, cottonPlies: 1, twistContractionPct: 0, netWeightKg: 180, ratePerKg: 78, offsetMins: 240 }),

  // 3. Global Fabrics: Opening 733, Receive 2976, Return 275, Net 3434, Dispatch 3454 -> Bal -20
  makeInward({ id: 'ent-05', entryType: 'receive', partyId: 'party-global', partyName: 'Global Fabrics', entryDate: '2026-12-02', challanNo: 'IN-2605', barcode: 'TEX-IN-2605', materialType: 'polyester', polyDenier: 150, netWeightKg: 1650, offsetMins: 1400 }),
  makeInward({ id: 'ent-06', entryType: 'receive', partyId: 'party-global', partyName: 'Global Fabrics', entryDate: '2026-12-02', challanNo: 'IN-2606', barcode: 'TEX-IN-2606', materialType: 'cotton', cottonCount: 40, netWeightKg: 1326, offsetMins: 1390 }),
  makeInward({ id: 'ent-07', entryType: 'return', partyId: 'party-global', partyName: 'Global Fabrics', entryDate: '2026-12-03', challanNo: 'RT-301', barcode: 'TEX-RT-0301', materialType: 'polyester', polyDenier: 150, netWeightKg: 275, offsetMins: 1200 }),
  makeDispatch({ id: 'ent-08', partyId: 'party-global', partyName: 'Global Fabrics', entryDate: '2026-12-05', challanNo: 'DS-9003', barcode: 'TEX-DS-9003', productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0, netWeightKg: 3454, ratePerKg: 64, offsetMins: 60 }),

  // 4. Jay Laxmi Tradelink: Opening 5437, Receive 2560, Dispatch 4885 -> Bal 3112
  makeInward({ id: 'ent-09', entryType: 'receive', partyId: 'party-jaylaxmi', partyName: 'Jay Laxmi Tradelink', entryDate: '2026-12-01', challanNo: 'IN-2609', barcode: 'TEX-IN-2609', materialType: 'polyester', polyDenier: 100, netWeightKg: 1410, offsetMins: 1550 }),
  makeInward({ id: 'ent-10', entryType: 'receive', partyId: 'party-jaylaxmi', partyName: 'Jay Laxmi Tradelink', entryDate: '2026-12-04', challanNo: 'IN-2610', barcode: 'TEX-IN-2610', materialType: 'cotton', cottonCount: 30, netWeightKg: 1150, offsetMins: 900 }),
  makeDispatch({ id: 'ent-11', partyId: 'party-jaylaxmi', partyName: 'Jay Laxmi Tradelink', entryDate: '2026-12-07', challanNo: 'DS-9004', barcode: 'TEX-DS-9004', productName: '30s / 100D', polyDenier: 100, polyPlies: 1, cottonCount: 30, cottonPlies: 1, twistContractionPct: 0, netWeightKg: 4885, ratePerKg: 68, offsetMins: 95 }),

  // 5. M A Supreme Textile: Opening 962, Receive 1824, Dispatch 2234 -> Bal 552
  makeInward({ id: 'ent-12', entryType: 'receive', partyId: 'party-masupreme', partyName: 'M A Supreme Textile', entryDate: '2026-12-02', challanNo: 'IN-2612', barcode: 'TEX-IN-2612', materialType: 'polyester', polyDenier: 150, netWeightKg: 980, offsetMins: 1320 }),
  makeInward({ id: 'ent-13', entryType: 'receive', partyId: 'party-masupreme', partyName: 'M A Supreme Textile', entryDate: '2026-12-02', challanNo: 'IN-2613', barcode: 'TEX-IN-2613', materialType: 'cotton', cottonCount: 40, netWeightKg: 844, offsetMins: 1310 }),
  makeDispatch({ id: 'ent-14', partyId: 'party-masupreme', partyName: 'M A Supreme Textile', entryDate: '2026-12-05', challanNo: 'DS-9005', barcode: 'TEX-DS-9005', productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0, netWeightKg: 2234, ratePerKg: 64, offsetMins: 320 }),

  // 6. M M Fabric: Opening 515, Receive 0, Dispatch 0 -> Bal 515 (Both 0 cells highlighted rose!)

  // 7. Mata Rani Textile: Opening 2658, Receive 9557, Dispatch 12490 -> Bal -275 (Negative!)
  makeInward({ id: 'ent-15', entryType: 'receive', partyId: 'party-matarani', partyName: 'Mata Rani Textile', entryDate: '2026-12-01', challanNo: 'IN-2615', barcode: 'TEX-IN-2615', materialType: 'polyester', polyDenier: 150, netWeightKg: 5157, offsetMins: 1750 }),
  makeInward({ id: 'ent-16', entryType: 'receive', partyId: 'party-matarani', partyName: 'Mata Rani Textile', entryDate: '2026-12-03', challanNo: 'IN-2616', barcode: 'TEX-IN-2616', materialType: 'cotton', cottonCount: 30, netWeightKg: 4400, offsetMins: 1120 }),
  makeDispatch({ id: 'ent-17', partyId: 'party-matarani', partyName: 'Mata Rani Textile', entryDate: '2026-12-07', challanNo: 'DS-9006', barcode: 'TEX-DS-9006', productName: '30s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 30, cottonPlies: 1, twistContractionPct: 0, netWeightKg: 12490, ratePerKg: 62, offsetMins: 30 }),

  // 8. Meet Poly Yarn: Opening 1472, Receive 5332, Return 15, Dispatch 4976 -> Bal 1813
  makeInward({ id: 'ent-18', entryType: 'receive', partyId: 'party-meetpoly', partyName: 'Meet Poly Yarn', entryDate: '2026-12-02', challanNo: 'IN-2618', barcode: 'TEX-IN-2618', materialType: 'polyester', polyesterType: 'mono', polyDenier: 75, netWeightKg: 2932, offsetMins: 1290 }),
  makeInward({ id: 'ent-19', entryType: 'receive', partyId: 'party-meetpoly', partyName: 'Meet Poly Yarn', entryDate: '2026-12-04', challanNo: 'IN-2619', barcode: 'TEX-IN-2619', materialType: 'cotton', cottonCount: 60, netWeightKg: 2400, offsetMins: 880 }),
  makeInward({ id: 'ent-20', entryType: 'return', partyId: 'party-meetpoly', partyName: 'Meet Poly Yarn', entryDate: '2026-12-04', challanNo: 'RT-302', barcode: 'TEX-RT-0302', materialType: 'polyester', polyesterType: 'mono', polyDenier: 75, netWeightKg: 15, offsetMins: 850 }),
  makeDispatch({ id: 'ent-21', partyId: 'party-meetpoly', partyName: 'Meet Poly Yarn', entryDate: '2026-12-06', challanNo: 'DS-9007', barcode: 'TEX-DS-9007', productName: '60s / 75D', polyDenier: 75, polyPlies: 1, cottonCount: 60, cottonPlies: 1, twistContractionPct: 0, netWeightKg: 4976, ratePerKg: 76, offsetMins: 110 }),

  // 9. R K Textile: Opening 1465, Receive 4891, Dispatch 4907 -> Bal 1449
  makeInward({ id: 'ent-22', entryType: 'receive', partyId: 'party-rktextile', partyName: 'R K Textile', entryDate: '2026-12-03', challanNo: 'IN-2622', barcode: 'TEX-IN-2622', materialType: 'polyester', polyesterType: 'filament', polyDenier: 150, netWeightKg: 2641, offsetMins: 1090 }),
  makeInward({ id: 'ent-23', entryType: 'receive', partyId: 'party-rktextile', partyName: 'R K Textile', entryDate: '2026-12-03', challanNo: 'IN-2623', barcode: 'TEX-IN-2623', materialType: 'cotton', cottonCount: 40, netWeightKg: 2250, offsetMins: 1080 }),
  makeDispatch({ id: 'ent-24', partyId: 'party-rktextile', partyName: 'R K Textile', entryDate: '2026-12-06', challanNo: 'DS-9008', barcode: 'TEX-DS-9008', productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0, netWeightKg: 4907, ratePerKg: 64, offsetMins: 145 }),

  // 10. Shakeel A Textile: Opening 8421, Receive 4291, Return 4441.26, Dispatch 7948 -> Bal 322.74 (Poly 75D: 176.16 + Cotton 40s: 146.58)
  makeInward({ id: 'ent-25', entryType: 'receive', partyId: 'party-shakeel', partyName: 'Shakeel A Textile', entryDate: '2026-12-01', challanNo: 'IN-2625', barcode: 'TEX-IN-2625', materialType: 'polyester', polyesterType: 'mono', polyDenier: 75, netWeightKg: 2391, offsetMins: 1700 }),
  makeInward({ id: 'ent-26', entryType: 'receive', partyId: 'party-shakeel', partyName: 'Shakeel A Textile', entryDate: '2026-12-02', challanNo: 'IN-2626', barcode: 'TEX-IN-2626', materialType: 'cotton', cottonCount: 40, netWeightKg: 1900, offsetMins: 1350 }),
  makeInward({ id: 'ent-27', entryType: 'return', partyId: 'party-shakeel', partyName: 'Shakeel A Textile', entryDate: '2026-12-04', challanNo: 'RT-303', barcode: 'TEX-RT-0303', materialType: 'polyester', polyesterType: 'mono', polyDenier: 75, netWeightKg: 2521.26, offsetMins: 820 }),
  makeInward({ id: 'ent-27b', entryType: 'return', partyId: 'party-shakeel', partyName: 'Shakeel A Textile', entryDate: '2026-12-04', challanNo: 'RT-303B', barcode: 'TEX-RT-0303B', materialType: 'cotton', cottonCount: 40, netWeightKg: 1920, offsetMins: 815 }),
  makeDispatch({ id: 'ent-28', partyId: 'party-shakeel', partyName: 'Shakeel A Textile', entryDate: '2026-12-07', challanNo: 'DS-9009', barcode: 'TEX-DS-9009', productName: '40s / 2×75D', polyDenier: 75, polyPlies: 2, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0, netWeightKg: 7948, ratePerKg: 72, offsetMins: 45 }),

  // 11. U A Textiles: Opening 207, Receive 2964, Dispatch 2239 -> Bal 932
  makeInward({ id: 'ent-29', entryType: 'receive', partyId: 'party-uatextiles', partyName: 'U A Textiles', entryDate: '2026-12-03', challanNo: 'IN-2629', barcode: 'TEX-IN-2629', materialType: 'polyester', polyesterType: 'mono', polyDenier: 100, netWeightKg: 1620, offsetMins: 1020 }),
  makeInward({ id: 'ent-30', entryType: 'receive', partyId: 'party-uatextiles', partyName: 'U A Textiles', entryDate: '2026-12-05', challanNo: 'IN-2630', barcode: 'TEX-IN-2630', materialType: 'cotton', cottonCount: 30, netWeightKg: 1344, offsetMins: 520 }),
  makeDispatch({ id: 'ent-31', partyId: 'party-uatextiles', partyName: 'U A Textiles', entryDate: '2026-12-06', challanNo: 'DS-9010', barcode: 'TEX-DS-9010', productName: '30s / 100D', polyDenier: 100, polyPlies: 1, cottonCount: 30, cottonPlies: 1, twistContractionPct: 0, netWeightKg: 2239, ratePerKg: 68, offsetMins: 210 }),

  // 12. ZZZ Group: Opening 11, Receive 3836, Dispatch 2937 -> Bal 910
  makeInward({ id: 'ent-32', entryType: 'receive', partyId: 'party-zzzgroup', partyName: 'ZZZ Group', entryDate: '2026-12-04', challanNo: 'IN-2632', barcode: 'TEX-IN-2632', materialType: 'polyester', polyesterType: 'filament', polyDenier: 150, netWeightKg: 2086, offsetMins: 780 }),
  makeInward({ id: 'ent-33', entryType: 'receive', partyId: 'party-zzzgroup', partyName: 'ZZZ Group', entryDate: '2026-12-05', challanNo: 'IN-2633', barcode: 'TEX-IN-2633', materialType: 'cotton', cottonCount: 40, netWeightKg: 1750, offsetMins: 510 }),
  makeDispatch({ id: 'ent-34', partyId: 'party-zzzgroup', partyName: 'ZZZ Group', entryDate: '2026-12-07', challanNo: 'DS-9011', barcode: 'TEX-DS-9011', productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0, netWeightKg: 2937, ratePerKg: 64, offsetMins: 170 }),

  // 13. G S Export P. Ltd: Opening 0, Receive 1112, Dispatch 0 -> Bal 1112 (Dispatch 0 highlighted rose!)
  makeInward({ id: 'ent-35', entryType: 'receive', partyId: 'party-gsexport', partyName: 'G S Export P. Ltd', entryDate: '2026-12-05', challanNo: 'IN-2635', barcode: 'TEX-IN-2635', materialType: 'polyester', polyesterType: 'mono', polyDenier: 75, netWeightKg: 1112, offsetMins: 410 }),

  // 14. Shree Ganesh Weaving: All deliveries completed on 2026-10-25 (> 1 month ago -> auto-hidden from Reconciliation, visible in Client Control & Record)
  makeInward({ id: 'ent-36', entryType: 'receive', partyId: 'party-shreeganesh', partyName: 'Shree Ganesh Weaving', entryDate: '2026-10-12', challanNo: 'IN-2410', barcode: 'TEX-IN-2410', materialType: 'polyester', polyDenier: 150, netWeightKg: 530.27, offsetMins: 82000 }),
  makeInward({ id: 'ent-37', entryType: 'receive', partyId: 'party-shreeganesh', partyName: 'Shree Ganesh Weaving', entryDate: '2026-10-14', challanNo: 'IN-2411', barcode: 'TEX-IN-2411', materialType: 'cotton', cottonCount: 40, netWeightKg: 469.73, offsetMins: 79000 }),
  makeDispatch({ id: 'ent-38', partyId: 'party-shreeganesh', partyName: 'Shree Ganesh Weaving', entryDate: '2026-10-25', challanNo: 'DS-8840', barcode: 'TEX-DS-8840', productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0, netWeightKg: 1000, ratePerKg: 64, offsetMins: 63000 }),

  // Pending Approvals waiting in the Single-Approver Queue (do NOT affect stock until approved!)
  makeInward({ id: 'ent-pending-1', entryType: 'receive', partyId: 'party-matarani', partyName: 'Mata Rani Textile', entryDate: '2026-12-08', challanNo: 'IN-2640', barcode: 'TEX-IN-2640', materialType: 'polyester', polyDenier: 150, netWeightKg: 850, status: 'pending', offsetMins: 8 }),
  makeDispatch({ id: 'ent-pending-2', partyId: 'party-amoba', partyName: 'Amoba Textile', entryDate: '2026-12-08', challanNo: 'DS-9015', barcode: 'TEX-DS-9015', productName: '40s / 150D', polyDenier: 150, polyPlies: 1, cottonCount: 40, cottonPlies: 1, twistContractionPct: 0, netWeightKg: 620, ratePerKg: 64, status: 'pending', offsetMins: 4 }),
];

export const SEED_BILLS: MonthlyBill[] = ([
  {
    id: 'bill-01',
    billNo: 'STX-2611-001',
    partyId: 'party-matarani',
    partyName: 'Mata Rani Textile',
    billingMonth: '2026-11',
    linkedDispatchIds: [],
    linkedChallanNos: ['DS-8910'],
    totalDispatchKg: 12490,
    subtotalInr: 774380,
    gstPct: 5,
    totalAmountInr: round2(774380 * 1.05),
    paidAmountInr: 450000,
    issueDate: '2026-11-05',
    dueDate: '2026-12-05', // 3 days overdue on 2026-12-08
    paymentStatus: 'partial',
    paymentApprovalStatus: 'none',
    lineItems: [
      { qualityName: '30s / 150D', dispatchKg: 12490, ratePerKg: 62, amountInr: 774380, challanNos: ['DS-8910'] },
    ],
    createdBy: 'seed-admin',
    syncState: 'synced',
  },
  {
    id: 'bill-02',
    billNo: 'STX-2612-002',
    partyId: 'party-amoba',
    partyName: 'Amoba Textile',
    billingMonth: '2026-12',
    linkedDispatchIds: ['ent-03'],
    linkedChallanNos: ['DS-9001'],
    totalDispatchKg: 9693,
    subtotalInr: 620352,
    gstPct: 5,
    totalAmountInr: round2(620352 * 1.05),
    paidAmountInr: 0,
    issueDate: '2026-12-01',
    dueDate: '2026-12-10', // Due in 2 days (upcoming alert)
    paymentStatus: 'pending',
    paymentApprovalStatus: 'none',
    lineItems: [
      { qualityName: '40s / 150D', dispatchKg: 9693, ratePerKg: 64, amountInr: 620352, challanNos: ['DS-9001'] },
    ],
    createdBy: 'seed-admin',
    syncState: 'synced',
  },
  {
    id: 'bill-03',
    billNo: 'STX-2611-003',
    partyId: 'party-shakeel',
    partyName: 'Shakeel A Textile',
    billingMonth: '2026-11',
    linkedDispatchIds: [],
    linkedChallanNos: ['DS-8922'],
    totalDispatchKg: 7948,
    subtotalInr: 572256,
    gstPct: 5,
    totalAmountInr: round2(572256 * 1.05),
    paidAmountInr: 0,
    issueDate: '2026-11-02',
    dueDate: '2026-12-02', // 6 days overdue!
    paymentStatus: 'pending',
    paymentApprovalStatus: 'none',
    lineItems: [
      { qualityName: '40s / 2×75D', dispatchKg: 7948, ratePerKg: 72, amountInr: 572256, challanNos: ['DS-8922'] },
    ],
    createdBy: 'seed-admin',
    syncState: 'synced',
  },
  {
    id: 'bill-04',
    billNo: 'STX-2612-004',
    partyId: 'party-meetpoly',
    partyName: 'Meet Poly Yarn',
    billingMonth: '2026-12',
    linkedDispatchIds: ['ent-21'],
    linkedChallanNos: ['DS-9007'],
    totalDispatchKg: 4976,
    subtotalInr: 378176,
    gstPct: 5,
    totalAmountInr: round2(378176 * 1.05),
    paidAmountInr: round2(378176 * 1.05),
    issueDate: '2026-12-01',
    dueDate: '2026-12-16',
    paymentStatus: 'paid',
    paymentApprovalStatus: 'approved',
    paidApprovedBy: 'admin-abhishek',
    paidApprovedByName: 'Abhishek Sharma',
    lineItems: [
      { qualityName: '60s / 75D', dispatchKg: 4976, ratePerKg: 76, amountInr: 378176, challanNos: ['DS-9007'] },
    ],
    createdBy: 'seed-admin',
    syncState: 'synced',
  },
  {
    id: 'bill-05',
    billNo: 'STX-2612-005',
    partyId: 'party-rktextile',
    partyName: 'R K Textile',
    billingMonth: '2026-12',
    linkedDispatchIds: ['ent-24'],
    linkedChallanNos: ['DS-9008'],
    totalDispatchKg: 4907,
    subtotalInr: 314048,
    gstPct: 5,
    totalAmountInr: round2(314048 * 1.05),
    paidAmountInr: 0,
    issueDate: '2026-12-01',
    dueDate: '2026-12-12', // Due in 4 days (upcoming alert)
    paymentStatus: 'pending',
    paymentApprovalStatus: 'none',
    lineItems: [
      { qualityName: '40s / 150D', dispatchKg: 4907, ratePerKg: 64, amountInr: 314048, challanNos: ['DS-9008'] },
    ],
    createdBy: 'seed-admin',
    syncState: 'synced',
  },
] satisfies MonthlyBill[]).map((bill) => ({
  ...bill,
  billedByPartyName: 'Neelam Textile',
  unitId: getSeedPartyUnitId(bill.partyId),
}));

export const SEED_TEAM: TeamMember[] = [
  {
    uid: 'admin-abhishek',
    displayName: 'Abhishek Sharma',
    email: 'abhishek141992@gmail.com',
    role: 'admin',
    active: true,
  },
  {
    uid: 'approver-suresh',
    displayName: 'Suresh Desai',
    email: 'suresh.approver@sutradhar.in',
    role: 'approver',
    active: true,
  },
  {
    uid: 'op-ramesh',
    displayName: 'Ramesh Patel',
    email: 'ramesh.floor@sutradhar.in',
    role: 'operator',
    active: true,
  },
  {
    uid: 'acc-meena',
    displayName: 'Meena Joshi',
    email: 'meena.accounts@sutradhar.in',
    role: 'accountant',
    active: true,
  },
];

export const SEED_EXPENDITURES: Expenditure[] = ([
  // December 2026 — Overhead Costs (Variable / Operational)
  {
    id: 'exp-01',
    expenseDate: '2026-12-07',
    expenseMonth: '2026-12',
    costType: 'overhead',
    category: 'Electricity & Power Bill',
    description: 'TFO & Doubling Mill Power Consumption (Unit-1)',
    vendorName: 'DGVCL Industrial Power',
    voucherNo: 'EXP-2612-01',
    amountInr: 148500,
    paymentMode: 'bank',
    notes: 'HT Line Meter #4421 — Nov-Dec cycle',
    status: 'approved',
    approvedBy: 'admin-abhishek',
    approvedByName: 'Abhishek Sharma',
    deleteApprovalStatus: 'none',
    createdBy: 'acc-meena',
    createdByName: 'Meena Joshi',
    createdAtMs: BASE_TIME - 1000 * 60 * 120,
    syncState: 'synced',
  },
  {
    id: 'exp-02',
    expenseDate: '2026-12-06',
    expenseMonth: '2026-12',
    costType: 'overhead',
    category: 'Machine Spares & Maintenance',
    description: 'TFO Spindle Belts, Bearings & Traverse Guides',
    vendorName: 'Shreeji Textile Spares',
    voucherNo: 'EXP-2612-02',
    amountInr: 34200,
    paymentMode: 'upi',
    notes: 'Machine #4 & #7 preventive overhaul',
    status: 'approved',
    approvedBy: 'admin-abhishek',
    approvedByName: 'Abhishek Sharma',
    deleteApprovalStatus: 'none',
    createdBy: 'acc-meena',
    createdByName: 'Meena Joshi',
    createdAtMs: BASE_TIME - 1000 * 60 * 260,
    syncState: 'synced',
  },
  {
    id: 'exp-03',
    expenseDate: '2026-12-05',
    expenseMonth: '2026-12',
    costType: 'overhead',
    category: 'Packing, Bags & Cartons',
    description: 'HDPE Yarn Bags, Cones & Strapping Rolls',
    vendorName: 'Surat PolyPack Traders',
    voucherNo: 'EXP-2612-03',
    amountInr: 22800,
    paymentMode: 'bank',
    status: 'approved',
    approvedBy: 'approver-suresh',
    approvedByName: 'Suresh Desai',
    deleteApprovalStatus: 'none',
    createdBy: 'acc-meena',
    createdByName: 'Meena Joshi',
    createdAtMs: BASE_TIME - 1000 * 60 * 480,
    syncState: 'synced',
  },
  {
    id: 'exp-04',
    expenseDate: '2026-12-04',
    expenseMonth: '2026-12',
    costType: 'overhead',
    category: 'Oil, Bobbins & Consumables',
    description: 'Coning Oil Drums & ABS Perforated Bobbins',
    vendorName: 'Navkar Mill Stores',
    voucherNo: 'EXP-2612-04',
    amountInr: 18650,
    paymentMode: 'cash',
    status: 'approved',
    approvedBy: 'admin-abhishek',
    approvedByName: 'Abhishek Sharma',
    deleteApprovalStatus: 'none',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 700,
    syncState: 'synced',
  },
  {
    id: 'exp-05',
    expenseDate: '2026-12-03',
    expenseMonth: '2026-12',
    costType: 'overhead',
    category: 'Freight & Local Transport',
    description: 'Tempo Dispatch & Raw Yarn Unloading Charges',
    vendorName: 'Ambika Tempo Service',
    voucherNo: 'EXP-2612-05',
    amountInr: 14400,
    paymentMode: 'upi',
    status: 'approved',
    approvedBy: 'approver-suresh',
    approvedByName: 'Suresh Desai',
    deleteApprovalStatus: 'none',
    createdBy: 'acc-meena',
    createdByName: 'Meena Joshi',
    createdAtMs: BASE_TIME - 1000 * 60 * 980,
    syncState: 'synced',
  },

  // December 2026 — Fixed Costs (Standing / Structural)
  {
    id: 'exp-06',
    expenseDate: '2026-12-02',
    expenseMonth: '2026-12',
    costType: 'fixed',
    category: 'Factory Rent / Lease',
    description: 'Industrial Gala #12 & #13 Monthly Factory Rent',
    vendorName: 'Patel Industrial Estate',
    voucherNo: 'EXP-2612-06',
    amountInr: 95000,
    paymentMode: 'bank',
    notes: 'Monthly lease agreement auto-debit',
    status: 'approved',
    approvedBy: 'admin-abhishek',
    approvedByName: 'Abhishek Sharma',
    deleteApprovalStatus: 'none',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 1200,
    syncState: 'synced',
  },
  {
    id: 'exp-07',
    expenseDate: '2026-12-02',
    expenseMonth: '2026-12',
    costType: 'fixed',
    category: 'Staff Salaries (Fixed)',
    description: 'Permanent Floor Supervisors, Master & Office Staff',
    vendorName: 'Mill Monthly Payroll',
    voucherNo: 'EXP-2612-07',
    amountInr: 128000,
    paymentMode: 'bank',
    status: 'approved',
    approvedBy: 'admin-abhishek',
    approvedByName: 'Abhishek Sharma',
    deleteApprovalStatus: 'none',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 1260,
    syncState: 'synced',
  },
  {
    id: 'exp-08',
    expenseDate: '2026-12-01',
    expenseMonth: '2026-12',
    costType: 'fixed',
    category: 'Machine EMI / Depreciation',
    description: 'TFO Twister Machinery Term Loan EMI',
    vendorName: 'HDFC Industrial Finance',
    voucherNo: 'EXP-2612-08',
    amountInr: 68500,
    paymentMode: 'cheque',
    status: 'approved',
    approvedBy: 'admin-abhishek',
    approvedByName: 'Abhishek Sharma',
    deleteApprovalStatus: 'none',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 1500,
    syncState: 'synced',
  },
  {
    id: 'exp-09',
    expenseDate: '2026-12-01',
    expenseMonth: '2026-12',
    costType: 'fixed',
    category: 'Security & AMC Contracts',
    description: '24x7 Mill Gate Security & Humidification AMC',
    vendorName: 'Rakshak Industrial Security',
    voucherNo: 'EXP-2612-09',
    amountInr: 24000,
    paymentMode: 'bank',
    status: 'approved',
    approvedBy: 'approver-suresh',
    approvedByName: 'Suresh Desai',
    deleteApprovalStatus: 'none',
    createdBy: 'acc-meena',
    createdByName: 'Meena Joshi',
    createdAtMs: BASE_TIME - 1000 * 60 * 1550,
    syncState: 'synced',
  },

  // November 2026 — Prior Month Comparison Entries
  {
    id: 'exp-10',
    expenseDate: '2026-11-28',
    expenseMonth: '2026-11',
    costType: 'overhead',
    category: 'Electricity & Power Bill',
    description: 'November TFO Power & Capacitor Bank Bill',
    vendorName: 'DGVCL Industrial Power',
    voucherNo: 'EXP-2611-14',
    amountInr: 139200,
    paymentMode: 'bank',
    status: 'approved',
    approvedBy: 'admin-abhishek',
    approvedByName: 'Abhishek Sharma',
    deleteApprovalStatus: 'none',
    createdBy: 'acc-meena',
    createdByName: 'Meena Joshi',
    createdAtMs: BASE_TIME - 1000 * 60 * 14400,
    syncState: 'synced',
  },
  {
    id: 'exp-11',
    expenseDate: '2026-11-05',
    expenseMonth: '2026-11',
    costType: 'fixed',
    category: 'Factory Rent / Lease',
    description: 'November Factory Gala Rent & Estate Maintenance',
    vendorName: 'Patel Industrial Estate',
    voucherNo: 'EXP-2611-02',
    amountInr: 95000,
    paymentMode: 'bank',
    status: 'approved',
    approvedBy: 'admin-abhishek',
    approvedByName: 'Abhishek Sharma',
    deleteApprovalStatus: 'none',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 28000,
    syncState: 'synced',
  },
] satisfies Expenditure[]).map((exp, idx) => ({
  ...exp,
  unitId: SEED_UNIT_CYCLE[idx % SEED_UNIT_CYCLE.length],
}));

/**
 * Exact mill machine fleet configured per user specification:
 * - 8 TFO (TFO-01 to TFO-08)
 * - 4 Combinator (COMB-01 to COMB-04)
 * - 5 S&Z (SZ-01 to SZ-05)
 * - 1 S&Z Bobbin Filler (SZBF-01)
 * - 1 Intermingle (INT-01)
 * - 1 Rewinder (REW-01)
 * All 20 machines start with `spindleCount: null` and `spindleConfirmed: false`
 * ("Spindle not confirm yet") while still enabling immediate party-wise production forecasting.
 */
function makeSeedMachine(params: {
  id: string;
  code: string;
  name: string;
  machineType: Machine['machineType'];
  kgPerSpindlePerDay: number;
  estimatedDailyKg: number;
  runStatus: Machine['runStatus'];
  tpi?: number;
  allocations?: Machine['allocations'];
  assignedPartyId?: string;
  assignedPartyName?: string;
  assignedYarnSpec?: string;
  efficiencyPct?: number;
  workingHoursPerDay?: number;
  notes?: string;
}): Machine {
  const primaryAlloc =
    params.allocations && params.allocations.length > 0
      ? [...params.allocations].sort((a, b) => b.allottedSpindles - a.allottedSpindles)[0]
      : undefined;

  return {
    id: params.id,
    unitId: SEED_MACHINE_UNIT_MAP[params.id] ?? 'unit-1',
    code: params.code,
    name: params.name,
    machineType: params.machineType,
    spindleCount: null,
    spindleConfirmed: false,
    kgPerSpindlePerDay: params.kgPerSpindlePerDay,
    estimatedDailyKg: params.estimatedDailyKg,
    efficiencyPct: params.efficiencyPct ?? 85,
    workingHoursPerDay: params.workingHoursPerDay ?? 22,
    runStatus: params.runStatus,
    tpi: params.machineType === 'tfo' ? params.tpi : undefined,
    allocations: params.allocations,
    assignedPartyId: params.assignedPartyId ?? primaryAlloc?.partyId,
    assignedPartyName: params.assignedPartyName ?? primaryAlloc?.partyName,
    assignedYarnSpec: params.assignedYarnSpec ?? primaryAlloc?.qualityName,
    notes: params.notes,
    approvalStatus: 'approved',
    approvedBy: 'admin-abhishek',
    approvedByName: 'Abhishek Sharma',
    deleteApprovalStatus: 'none',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 10000,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60,
    syncState: 'synced',
  };
}

export const SEED_MACHINES: Machine[] = [
  // 8 TFO Machines (Upper Deck & Lower Deck with individual Pulley Size, TPI & Party)
  makeSeedMachine({
    id: 'mach-tfo-01',
    code: 'TFO-01',
    name: 'TFO Machine 01',
    machineType: 'tfo',
    tpi: 20,
    kgPerSpindlePerDay: 0.9,
    estimatedDailyKg: 220,
    runStatus: 'running',
    allocations: [
      { id: 'alloc-tfo01-u1', deck: 'upper', partyId: 'party-matarani', partyName: 'Mata Rani Textile', qualityName: '30s / 150D', allottedSpindles: 120, pulleySize: '120 mm', tpi: 20 },
      { id: 'alloc-tfo01-l1', deck: 'lower', partyId: 'party-matarani', partyName: 'Mata Rani Textile', qualityName: '30s / 150D', allottedSpindles: 120, pulleySize: '115 mm', tpi: 22 },
    ],
  }),
  makeSeedMachine({
    id: 'mach-tfo-02',
    code: 'TFO-02',
    name: 'TFO Machine 02',
    machineType: 'tfo',
    tpi: 20,
    kgPerSpindlePerDay: 0.9,
    estimatedDailyKg: 220,
    runStatus: 'running',
    allocations: [
      { id: 'alloc-tfo02-u1', deck: 'upper', partyId: 'party-matarani', partyName: 'Mata Rani Textile', qualityName: '30s / 150D', allottedSpindles: 120, pulleySize: '120 mm', tpi: 20 },
      { id: 'alloc-tfo02-l1', deck: 'lower', partyId: 'party-jaylaxmi', partyName: 'Jay Laxmi Tradelink', qualityName: '30s / 100D', allottedSpindles: 120, pulleySize: '110 mm', tpi: 18 },
    ],
  }),
  makeSeedMachine({
    id: 'mach-tfo-03',
    code: 'TFO-03',
    name: 'TFO Machine 03',
    machineType: 'tfo',
    tpi: 22,
    kgPerSpindlePerDay: 0.9,
    estimatedDailyKg: 210,
    runStatus: 'running',
    allocations: [
      { id: 'alloc-tfo03-u1', deck: 'upper', partyId: 'party-amoba', partyName: 'Amoba Textile', qualityName: '40s / 150D', allottedSpindles: 120, pulleySize: '125 mm', tpi: 22 },
      { id: 'alloc-tfo03-l1', deck: 'lower', partyId: 'party-amoba', partyName: 'Amoba Textile', qualityName: '40s / 150D', allottedSpindles: 120, pulleySize: '125 mm', tpi: 22 },
    ],
  }),
  makeSeedMachine({
    id: 'mach-tfo-04',
    code: 'TFO-04',
    name: 'TFO Machine 04',
    machineType: 'tfo',
    tpi: 22,
    kgPerSpindlePerDay: 0.9,
    estimatedDailyKg: 210,
    runStatus: 'running',
    allocations: [
      { id: 'alloc-tfo04-1', deck: 'upper', partyId: 'party-amoba', partyName: 'Amoba Textile', qualityName: '40s / 150D', allottedSpindles: 140, pulleySize: '120 mm', tpi: 22 },
      { id: 'alloc-tfo04-2', deck: 'lower', partyId: 'party-rktextile', partyName: 'R K Textile', qualityName: '40s / 150D', allottedSpindles: 100, pulleySize: '110 mm', tpi: 24 },
    ],
  }),
  makeSeedMachine({
    id: 'mach-tfo-05',
    code: 'TFO-05',
    name: 'TFO Machine 05',
    machineType: 'tfo',
    tpi: 24,
    kgPerSpindlePerDay: 0.9,
    estimatedDailyKg: 205,
    runStatus: 'running',
    allocations: [
      { id: 'alloc-tfo05-1', deck: 'upper', partyId: 'party-shakeel', partyName: 'Shakeel A Textile', qualityName: '40s / 2×75D', allottedSpindles: 160, pulleySize: '130 mm', tpi: 24 },
      { id: 'alloc-tfo05-2', deck: 'lower', partyId: 'party-global', partyName: 'Global Fabrics', qualityName: '40s / 150D', allottedSpindles: 80, pulleySize: '115 mm', tpi: 21 },
    ],
  }),
  makeSeedMachine({
    id: 'mach-tfo-06',
    code: 'TFO-06',
    name: 'TFO Machine 06',
    machineType: 'tfo',
    tpi: 22,
    kgPerSpindlePerDay: 0.9,
    estimatedDailyKg: 200,
    runStatus: 'running',
    allocations: [
      { id: 'alloc-tfo06-u1', deck: 'upper', partyId: 'party-rktextile', partyName: 'R K Textile', qualityName: '40s / 150D', allottedSpindles: 120, pulleySize: '120 mm', tpi: 22 },
      { id: 'alloc-tfo06-l1', deck: 'lower', partyId: 'party-rktextile', partyName: 'R K Textile', qualityName: '40s / 150D', allottedSpindles: 120, pulleySize: '118 mm', tpi: 23 },
    ],
  }),
  makeSeedMachine({
    id: 'mach-tfo-07',
    code: 'TFO-07',
    name: 'TFO Machine 07',
    machineType: 'tfo',
    tpi: 18,
    kgPerSpindlePerDay: 0.9,
    estimatedDailyKg: 195,
    runStatus: 'running',
    allocations: [
      { id: 'alloc-tfo07-u1', deck: 'upper', partyId: 'party-jaylaxmi', partyName: 'Jay Laxmi Tradelink', qualityName: '30s / 100D', allottedSpindles: 120, pulleySize: '108 mm', tpi: 18 },
      { id: 'alloc-tfo07-l1', deck: 'lower', partyId: 'party-jaylaxmi', partyName: 'Jay Laxmi Tradelink', qualityName: '30s / 100D', allottedSpindles: 120, pulleySize: '112 mm', tpi: 19 },
    ],
  }),
  makeSeedMachine({ id: 'mach-tfo-08', code: 'TFO-08', name: 'TFO Machine 08', machineType: 'tfo', tpi: 20, kgPerSpindlePerDay: 0.9, estimatedDailyKg: 210, runStatus: 'idle', notes: 'Ready for next party lot allocation' }),

  // 4 Combinator Machines
  makeSeedMachine({ id: 'mach-comb-01', code: 'COMB-01', name: 'Combinator 01', machineType: 'combinator', kgPerSpindlePerDay: 3.5, estimatedDailyKg: 380, runStatus: 'running', assignedPartyId: 'party-matarani', assignedPartyName: 'Mata Rani Textile', assignedYarnSpec: '30s / 150D' }),
  makeSeedMachine({
    id: 'mach-comb-02',
    code: 'COMB-02',
    name: 'Combinator 02',
    machineType: 'combinator',
    kgPerSpindlePerDay: 3.5,
    estimatedDailyKg: 360,
    runStatus: 'running',
    allocations: [
      { id: 'alloc-comb02-1', partyId: 'party-amoba', partyName: 'Amoba Textile', qualityName: '40s / 150D', allottedSpindles: 36 },
      { id: 'alloc-comb02-2', partyId: 'party-rktextile', partyName: 'R K Textile', qualityName: '40s / 150D', allottedSpindles: 24 },
    ],
  }),
  makeSeedMachine({ id: 'mach-comb-03', code: 'COMB-03', name: 'Combinator 03', machineType: 'combinator', kgPerSpindlePerDay: 3.5, estimatedDailyKg: 350, runStatus: 'running', assignedPartyId: 'party-shakeel', assignedPartyName: 'Shakeel A Textile', assignedYarnSpec: '40s / 2×75D' }),
  makeSeedMachine({ id: 'mach-comb-04', code: 'COMB-04', name: 'Combinator 04', machineType: 'combinator', kgPerSpindlePerDay: 3.5, estimatedDailyKg: 360, runStatus: 'idle', notes: 'Standby doubler' }),

  // 5 S&Z Machines
  makeSeedMachine({
    id: 'mach-sz-01',
    code: 'SZ-01',
    name: 'S&Z Machine 01',
    machineType: 'sz',
    kgPerSpindlePerDay: 0.8,
    estimatedDailyKg: 170,
    runStatus: 'running',
    allocations: [
      { id: 'alloc-sz01-1', partyId: 'party-meetpoly', partyName: 'Meet Poly Yarn', qualityName: '60s / 75D', allottedSpindles: 120 },
      { id: 'alloc-sz01-2', partyId: 'party-aquiab', partyName: 'Aquiab Textile', qualityName: '60s / 75D', allottedSpindles: 60 },
    ],
  }),
  makeSeedMachine({ id: 'mach-sz-02', code: 'SZ-02', name: 'S&Z Machine 02', machineType: 'sz', kgPerSpindlePerDay: 0.8, estimatedDailyKg: 170, runStatus: 'running', assignedPartyId: 'party-meetpoly', assignedPartyName: 'Meet Poly Yarn', assignedYarnSpec: '60s / 75D' }),
  makeSeedMachine({ id: 'mach-sz-03', code: 'SZ-03', name: 'S&Z Machine 03', machineType: 'sz', kgPerSpindlePerDay: 0.8, estimatedDailyKg: 165, runStatus: 'running', assignedPartyId: 'party-global', assignedPartyName: 'Global Fabrics', assignedYarnSpec: '40s / 150D' }),
  makeSeedMachine({ id: 'mach-sz-04', code: 'SZ-04', name: 'S&Z Machine 04', machineType: 'sz', kgPerSpindlePerDay: 0.8, estimatedDailyKg: 160, runStatus: 'running', assignedPartyId: 'party-zzzgroup', assignedPartyName: 'ZZZ Group', assignedYarnSpec: '40s / 150D' }),
  makeSeedMachine({ id: 'mach-sz-05', code: 'SZ-05', name: 'S&Z Machine 05', machineType: 'sz', kgPerSpindlePerDay: 0.8, estimatedDailyKg: 165, runStatus: 'idle', notes: 'Available for S&Z lot scheduling' }),

  // 1 S&Z Bobbin Filler
  makeSeedMachine({ id: 'mach-szbf-01', code: 'SZBF-01', name: 'S&Z Bobbin Filler 01', machineType: 'sz_bobbin_filler', kgPerSpindlePerDay: 4.0, estimatedDailyKg: 480, runStatus: 'running', assignedPartyId: 'party-meetpoly', assignedPartyName: 'Meet Poly Yarn', assignedYarnSpec: '60s / 75D' }),

  // 1 Intermingle
  makeSeedMachine({ id: 'mach-int-01', code: 'INT-01', name: 'Intermingle 01', machineType: 'intermingle', kgPerSpindlePerDay: 6.5, estimatedDailyKg: 380, runStatus: 'running', assignedPartyId: 'party-uatextiles', assignedPartyName: 'U A Textiles', assignedYarnSpec: '30s / 100D' }),

  // 1 Rewinder
  makeSeedMachine({ id: 'mach-rew-01', code: 'REW-01', name: 'Rewinder 01', machineType: 'rewinder', kgPerSpindlePerDay: 5.0, estimatedDailyKg: 420, runStatus: 'running', assignedPartyId: 'party-amoba', assignedPartyName: 'Amoba Textile', assignedYarnSpec: '40s / 150D' }),
];

function makeSeedQualityCheck(params: {
  id: string;
  entryId: string;
  challanNo: string;
  partyId: string;
  partyName: string;
  inspectionDate: string;
  materialType: 'polyester' | 'cotton';
  productName: string;
  specDenierOrCount: number;
  actualDenierOrCount: number;
  moisturePct: number;
  inspectedWeightKg: number;
  passedWeightKg: number;
  grade: 'A+' | 'A' | 'B' | 'C';
  defectType: string;
  verdict: 'passed' | 'hold' | 'rejected';
  remarks?: string;
  offsetMins: number;
}): QualityCheck {
  const ts = BASE_TIME - params.offsetMins * 60 * 1000;
  return {
    id: params.id,
    unitId: getSeedPartyUnitId(params.partyId),
    entryId: params.entryId,
    challanNo: params.challanNo,
    partyId: params.partyId,
    partyName: params.partyName,
    inspectionDate: params.inspectionDate,
    stage: 'inward_raw',
    materialType: params.materialType,
    productName: params.productName,
    specDenierOrCount: params.specDenierOrCount,
    actualDenierOrCount: params.actualDenierOrCount,
    variancePct: calculateSpecVariancePct(params.specDenierOrCount, params.actualDenierOrCount),
    moisturePct: params.moisturePct,
    inspectedWeightKg: params.inspectedWeightKg,
    passedWeightKg: params.passedWeightKg,
    rejectedWeightKg: round2(Math.max(0, params.inspectedWeightKg - params.passedWeightKg)),
    grade: params.grade,
    defectType: params.defectType,
    verdict: params.verdict,
    inspectorName: 'Kiran Desai (QC)',
    remarks: params.remarks,
    approvalStatus: 'approved',
    approvedBy: 'admin-abhishek',
    approvedByName: 'Abhishek Sharma',
    deleteApprovalStatus: 'none',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: ts,
    updatedAtMs: ts,
    syncState: 'synced',
  };
}

export const SEED_QUALITY_CHECKS: QualityCheck[] = [
  makeSeedQualityCheck({
    id: 'qc-01',
    entryId: 'ent-01',
    challanNo: 'IN-2601',
    partyId: 'party-amoba',
    partyName: 'Amoba Textile',
    inspectionDate: '2026-12-01',
    materialType: 'polyester',
    productName: '150D Polyester Raw',
    specDenierOrCount: 150,
    actualDenierOrCount: 150.4,
    moisturePct: 0.9,
    inspectedWeightKg: 6545,
    passedWeightKg: 6545,
    grade: 'A+',
    defectType: 'None / Clean',
    verdict: 'passed',
    remarks: 'Cleared for TFO-03 & TFO-04 production.',
    offsetMins: 1740,
  }),
  makeSeedQualityCheck({
    id: 'qc-02',
    entryId: 'ent-02',
    challanNo: 'IN-2602',
    partyId: 'party-amoba',
    partyName: 'Amoba Textile',
    inspectionDate: '2026-12-03',
    materialType: 'cotton',
    productName: '40s Cotton Raw',
    specDenierOrCount: 40,
    actualDenierOrCount: 39.8,
    moisturePct: 7.4,
    inspectedWeightKg: 5576,
    passedWeightKg: 5576,
    grade: 'A',
    defectType: 'None / Clean',
    verdict: 'passed',
    remarks: 'Evenness & CSP within standard tolerance.',
    offsetMins: 1520,
  }),
  makeSeedQualityCheck({
    id: 'qc-03',
    entryId: 'ent-05',
    challanNo: 'IN-2605',
    partyId: 'party-global',
    partyName: 'Global Fabrics',
    inspectionDate: '2026-12-02',
    materialType: 'polyester',
    productName: '150D Polyester Raw',
    specDenierOrCount: 150,
    actualDenierOrCount: 158.5,
    moisturePct: 1.8,
    inspectedWeightKg: 1650,
    passedWeightKg: 1375,
    grade: 'C',
    defectType: 'Damaged Cones / Cartons',
    verdict: 'rejected',
    remarks: '275 kg oil-stained & crushed cartons flagged for Inward Return.',
    offsetMins: 1340,
  }),
  makeSeedQualityCheck({
    id: 'qc-04',
    entryId: 'ent-15',
    challanNo: 'IN-2615',
    partyId: 'party-matarani',
    partyName: 'Mata Rani Textile',
    inspectionDate: '2026-12-01',
    materialType: 'polyester',
    productName: '150D Polyester Raw',
    specDenierOrCount: 150,
    actualDenierOrCount: 149.7,
    moisturePct: 1.0,
    inspectedWeightKg: 5157,
    passedWeightKg: 5157,
    grade: 'A+',
    defectType: 'None / Clean',
    verdict: 'passed',
    remarks: 'Full lot cleared for 30s/150D production.',
    offsetMins: 1690,
  }),
  makeSeedQualityCheck({
    id: 'qc-05',
    entryId: 'ent-18',
    challanNo: 'IN-2618',
    partyId: 'party-meetpoly',
    partyName: 'Meet Poly Yarn',
    inspectionDate: '2026-12-02',
    materialType: 'polyester',
    productName: '75D Polyester Raw',
    specDenierOrCount: 75,
    actualDenierOrCount: 75.3,
    moisturePct: 1.1,
    inspectedWeightKg: 2932,
    passedWeightKg: 2917,
    grade: 'A',
    defectType: 'None / Clean',
    verdict: 'passed',
    remarks: 'Cleared for S&Z twisting; 15 kg transit damage noted.',
    offsetMins: 1220,
  }),
  makeSeedQualityCheck({
    id: 'qc-06',
    entryId: 'ent-35',
    challanNo: 'IN-2635',
    partyId: 'party-gsexport',
    partyName: 'G S Export P. Ltd',
    inspectionDate: '2026-12-05',
    materialType: 'polyester',
    productName: '75D Polyester Raw',
    specDenierOrCount: 75,
    actualDenierOrCount: 78.4,
    moisturePct: 2.3,
    inspectedWeightKg: 1112,
    passedWeightKg: 0,
    grade: 'B',
    defectType: 'Denier / Count Out of Spec',
    verdict: 'hold',
    remarks: 'Denier reading +4.5% high — hold pending party lab confirmation before twisting.',
    offsetMins: 350,
  }),
];

// --- Staff Directory, Attendance & Monthly Payroll Seed Data ---

export const SEED_STAFF_MEMBERS: StaffMember[] = ([
  {
    id: 'staff-101',
    empCode: 'EMP-101',
    fullName: 'Maheshbhai Solanki',
    phone: '9825140101',
    department: 'tfo_floor',
    designation: 'TFO Shift Master',
    shift: 'day',
    joiningDate: '2023-06-15',
    salaryType: 'production',
    baseSalaryInr: 4.0,
    overtimeRatePerHrInr: 130,
    status: 'active',
    aadhaarLast4: '4128',
    bankAccountLast4: '7821',
    notes: 'Supervises TFO-01 to TFO-08 day shift (Production pay ₹4.00/kg)',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 400,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 12,
    syncState: 'synced',
  },
  {
    id: 'staff-102',
    empCode: 'EMP-102',
    fullName: 'Dinesh Rathod',
    phone: '9825140102',
    department: 'tfo_floor',
    designation: 'Senior TFO Operator',
    shift: 'day',
    joiningDate: '2024-02-01',
    salaryType: 'production',
    baseSalaryInr: 3.2,
    overtimeRatePerHrInr: 95,
    status: 'active',
    aadhaarLast4: '5519',
    bankAccountLast4: '3094',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 310,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 12,
    syncState: 'synced',
  },
  {
    id: 'staff-103',
    empCode: 'EMP-103',
    fullName: 'Sandeep Yadav',
    phone: '9825140103',
    department: 'tfo_floor',
    designation: 'TFO Night Operator',
    shift: 'night',
    joiningDate: '2024-08-12',
    salaryType: 'production',
    baseSalaryInr: 3.4,
    overtimeRatePerHrInr: 100,
    status: 'active',
    aadhaarLast4: '8902',
    bankAccountLast4: '6140',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 240,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 12,
    syncState: 'synced',
  },
  {
    id: 'staff-104',
    empCode: 'EMP-104',
    fullName: 'Prakash Chauhan',
    phone: '9825140104',
    department: 'combinator_sz',
    designation: 'S&Z & Combinator Operator',
    shift: 'day',
    joiningDate: '2024-04-05',
    salaryType: 'production',
    baseSalaryInr: 2.8,
    overtimeRatePerHrInr: 90,
    status: 'active',
    aadhaarLast4: '2291',
    bankAccountLast4: '4451',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 280,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 12,
    syncState: 'synced',
  },
  {
    id: 'staff-105',
    empCode: 'EMP-105',
    fullName: 'Kiran Desai',
    phone: '9825140105',
    department: 'quality_lab',
    designation: 'Quality Control Inspector',
    shift: 'general',
    joiningDate: '2024-01-10',
    salaryType: 'monthly',
    baseSalaryInr: 22000,
    overtimeRatePerHrInr: 110,
    status: 'active',
    aadhaarLast4: '7743',
    bankAccountLast4: '9208',
    notes: 'Denier, count & moisture lab testing (Fixed Pay)',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 340,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 12,
    syncState: 'synced',
  },
  {
    id: 'staff-106',
    empCode: 'EMP-106',
    fullName: 'Harishankar Mishra',
    phone: '9825140106',
    department: 'maintenance',
    designation: 'Spindle & Electrical Fitter',
    shift: 'general',
    joiningDate: '2023-11-20',
    salaryType: 'monthly',
    baseSalaryInr: 21000,
    overtimeRatePerHrInr: 110,
    status: 'active',
    aadhaarLast4: '6304',
    bankAccountLast4: '5172',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 360,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 12,
    syncState: 'synced',
  },
  {
    id: 'staff-107',
    empCode: 'EMP-107',
    fullName: 'Meena Joshi',
    phone: '9825140107',
    department: 'accounts_admin',
    designation: 'Mill Accountant',
    shift: 'general',
    joiningDate: '2023-09-01',
    salaryType: 'monthly',
    baseSalaryInr: 24500,
    overtimeRatePerHrInr: 0,
    status: 'active',
    aadhaarLast4: '1185',
    bankAccountLast4: '8039',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 380,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 12,
    syncState: 'synced',
  },
  // --- New Joined Staff (Recently onboarded in Nov/Dec 2026) ---
  {
    id: 'staff-108',
    empCode: 'EMP-108',
    fullName: 'Rohit Parmar',
    phone: '9825140108',
    department: 'tfo_floor',
    designation: 'Junior TFO Operator',
    shift: 'day',
    joiningDate: '2026-12-02',
    salaryType: 'production',
    baseSalaryInr: 2.6,
    overtimeRatePerHrInr: 80,
    status: 'active',
    aadhaarLast4: '3490',
    bankAccountLast4: '2219',
    notes: 'New joiner assigned to TFO-04 & TFO-05 (Production pay ₹2.60/kg)',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 6,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 6,
    syncState: 'synced',
  },
  {
    id: 'staff-109',
    empCode: 'EMP-109',
    fullName: 'Ajay Kumar Verma',
    phone: '9825140109',
    department: 'winding_packing',
    designation: 'Rewinder & Packing Helper',
    shift: 'night',
    joiningDate: '2026-12-05',
    salaryType: 'production',
    baseSalaryInr: 2.2,
    overtimeRatePerHrInr: 75,
    status: 'active',
    aadhaarLast4: '9081',
    bankAccountLast4: '6643',
    notes: 'Joined for night shift cone rewinding & packing (Production pay ₹2.20/kg)',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 3,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 3,
    syncState: 'synced',
  },
  {
    id: 'staff-110',
    empCode: 'EMP-110',
    fullName: 'Nitin Makwana',
    phone: '9825140110',
    department: 'combinator_sz',
    designation: 'Combinator Bobbin Helper',
    shift: 'day',
    joiningDate: '2026-11-24',
    salaryType: 'production',
    baseSalaryInr: 2.4,
    overtimeRatePerHrInr: 70,
    status: 'active',
    aadhaarLast4: '4765',
    bankAccountLast4: '1984',
    notes: 'Joined 2 weeks ago; under S&Z bobbin filler production pay (₹2.40/kg)',
    createdBy: 'admin-abhishek',
    createdByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 14,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 14,
    syncState: 'synced',
  },
] satisfies StaffMember[]).map((staff, idx) => ({
  ...staff,
  unitId: SEED_UNIT_CYCLE[idx % SEED_UNIT_CYCLE.length],
}));

function buildSeedAttendance(): AttendanceRecord[] {
  const dates = [
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-04',
    '2026-12-05',
    '2026-12-06', // Sunday week off for general shift
    '2026-12-07',
    '2026-12-08',
  ];

  const records: AttendanceRecord[] = [];
  for (const staff of SEED_STAFF_MEMBERS) {
    for (let dIdx = 0; dIdx < dates.length; dIdx++) {
      const date = dates[dIdx];
      if (date < staff.joiningDate) continue;

      let status: AttendanceStatus = 'present';
      let overtimeHours = 0;

      if (date === '2026-12-06' && staff.shift === 'general') {
        status = 'week_off';
      } else if (staff.id === 'staff-102' && date === '2026-12-04') {
        status = 'half_day';
      } else if (staff.id === 'staff-103' && date === '2026-12-05') {
        status = 'absent';
      } else if (staff.id === 'staff-104' && date === '2026-12-07') {
        status = 'paid_leave';
      } else if (staff.id === 'staff-108' && date === '2026-12-08') {
        status = 'present';
        overtimeHours = 2;
      } else if (staff.id === 'staff-101' && (date === '2026-12-02' || date === '2026-12-07')) {
        overtimeHours = 2;
      } else if (staff.id === 'staff-102' && date === '2026-12-08') {
        overtimeHours = 1.5;
      } else if (staff.id === 'staff-109' && date === '2026-12-07') {
        overtimeHours = 2;
      }

      records.push({
        id: `att-${staff.id}-${date}`,
        unitId: staff.unitId ?? 'unit-1',
        staffId: staff.id,
        staffName: staff.fullName,
        empCode: staff.empCode,
        department: staff.department,
        attendanceDate: date,
        attendanceMonth: '2026-12',
        shift: staff.shift,
        status,
        overtimeHours,
        markedBy: 'admin-abhishek',
        markedByName: 'Abhishek Sharma',
        createdAtMs: BASE_TIME - (dates.length - dIdx) * 86400000,
        updatedAtMs: BASE_TIME - (dates.length - dIdx) * 86400000,
        syncState: 'synced',
      });
    }
  }
  return records;
}

export const SEED_ATTENDANCE_RECORDS: AttendanceRecord[] = buildSeedAttendance();

export const SEED_SALARY_PAYMENTS: SalaryPayment[] = ([
  // December 2026 — Machine Staff Monthly Production Output & Mid-Month Advances
  {
    id: 'sal-staff-101-2026-12',
    staffId: 'staff-101',
    staffName: 'Maheshbhai Solanki',
    empCode: 'EMP-101',
    department: 'tfo_floor',
    salaryMonth: '2026-12',
    daysInMonth: 31,
    presentDays: 8,
    halfDays: 0,
    paidLeaveDays: 0,
    weekOffDays: 0,
    absentDays: 0,
    payableDays: 8,
    overtimeHours: 4,
    productionKg: 1850,
    productionRatePerKgInr: 4.0,
    grossEarnedInr: 7400,
    overtimePayInr: 520,
    bonusInr: 500,
    advanceDeductionInr: 2000,
    otherDeductionInr: 0,
    netPayableInr: 6420,
    paidAmountInr: 3000,
    paymentStatus: 'partial',
    paymentMode: 'upi',
    paidDate: '2026-12-06',
    notes: '1,850 kg TFO production MTD · mid-month partial release',
    updatedBy: 'admin-abhishek',
    updatedByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 2,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 2,
    syncState: 'synced',
  },
  {
    id: 'sal-staff-102-2026-12',
    staffId: 'staff-102',
    staffName: 'Dinesh Rathod',
    empCode: 'EMP-102',
    department: 'tfo_floor',
    salaryMonth: '2026-12',
    daysInMonth: 31,
    presentDays: 7,
    halfDays: 1,
    paidLeaveDays: 0,
    weekOffDays: 0,
    absentDays: 0,
    payableDays: 7.5,
    overtimeHours: 1.5,
    productionKg: 1420,
    productionRatePerKgInr: 3.2,
    grossEarnedInr: 4544,
    overtimePayInr: 142.5,
    bonusInr: 0,
    advanceDeductionInr: 1500,
    otherDeductionInr: 0,
    netPayableInr: 3186.5,
    paidAmountInr: 0,
    paymentStatus: 'pending',
    notes: '1,420 kg TFO production MTD · ₹1,500 cash kharchi advance deducted',
    updatedBy: 'acc-meena',
    updatedByName: 'Meena Joshi',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 24,
    syncState: 'synced',
  },
  {
    id: 'sal-staff-103-2026-12',
    staffId: 'staff-103',
    staffName: 'Sandeep Yadav',
    empCode: 'EMP-103',
    department: 'tfo_floor',
    salaryMonth: '2026-12',
    daysInMonth: 31,
    presentDays: 7,
    halfDays: 0,
    paidLeaveDays: 0,
    weekOffDays: 0,
    absentDays: 1,
    payableDays: 7,
    overtimeHours: 0,
    productionKg: 1350,
    productionRatePerKgInr: 3.4,
    grossEarnedInr: 4590,
    overtimePayInr: 0,
    bonusInr: 0,
    advanceDeductionInr: 0,
    otherDeductionInr: 0,
    netPayableInr: 4590,
    paidAmountInr: 0,
    paymentStatus: 'pending',
    notes: '1,350 kg TFO night-shift production MTD',
    updatedBy: 'acc-meena',
    updatedByName: 'Meena Joshi',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 20,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 20,
    syncState: 'synced',
  },
  {
    id: 'sal-staff-104-2026-12',
    staffId: 'staff-104',
    staffName: 'Prakash Chauhan',
    empCode: 'EMP-104',
    department: 'combinator_sz',
    salaryMonth: '2026-12',
    daysInMonth: 31,
    presentDays: 7,
    halfDays: 0,
    paidLeaveDays: 1,
    weekOffDays: 0,
    absentDays: 0,
    payableDays: 8,
    overtimeHours: 0,
    productionKg: 1500,
    productionRatePerKgInr: 2.8,
    grossEarnedInr: 4200,
    overtimePayInr: 0,
    bonusInr: 0,
    advanceDeductionInr: 0,
    otherDeductionInr: 0,
    netPayableInr: 4200,
    paidAmountInr: 0,
    paymentStatus: 'pending',
    notes: '1,500 kg S&Z & Combinator output MTD',
    updatedBy: 'acc-meena',
    updatedByName: 'Meena Joshi',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 20,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 20,
    syncState: 'synced',
  },
  {
    id: 'sal-staff-108-2026-12',
    staffId: 'staff-108',
    staffName: 'Rohit Parmar',
    empCode: 'EMP-108',
    department: 'tfo_floor',
    salaryMonth: '2026-12',
    daysInMonth: 31,
    presentDays: 7,
    halfDays: 0,
    paidLeaveDays: 0,
    weekOffDays: 0,
    absentDays: 0,
    payableDays: 7,
    overtimeHours: 2,
    productionKg: 980,
    productionRatePerKgInr: 2.6,
    grossEarnedInr: 2548,
    overtimePayInr: 160,
    bonusInr: 0,
    advanceDeductionInr: 0,
    otherDeductionInr: 0,
    netPayableInr: 2708,
    paidAmountInr: 0,
    paymentStatus: 'pending',
    notes: '980 kg TFO-04/05 output since joining 2 Dec',
    updatedBy: 'acc-meena',
    updatedByName: 'Meena Joshi',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 16,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 16,
    syncState: 'synced',
  },
  {
    id: 'sal-staff-109-2026-12',
    staffId: 'staff-109',
    staffName: 'Ajay Kumar Verma',
    empCode: 'EMP-109',
    department: 'winding_packing',
    salaryMonth: '2026-12',
    daysInMonth: 31,
    presentDays: 4,
    halfDays: 0,
    paidLeaveDays: 0,
    weekOffDays: 0,
    absentDays: 0,
    payableDays: 4,
    overtimeHours: 2,
    productionKg: 640,
    productionRatePerKgInr: 2.2,
    grossEarnedInr: 1408,
    overtimePayInr: 150,
    bonusInr: 0,
    advanceDeductionInr: 0,
    otherDeductionInr: 0,
    netPayableInr: 1558,
    paidAmountInr: 0,
    paymentStatus: 'pending',
    notes: '640 kg rewinding & packing output since joining 5 Dec',
    updatedBy: 'acc-meena',
    updatedByName: 'Meena Joshi',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 14,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 14,
    syncState: 'synced',
  },
  {
    id: 'sal-staff-110-2026-12',
    staffId: 'staff-110',
    staffName: 'Nitin Makwana',
    empCode: 'EMP-110',
    department: 'combinator_sz',
    salaryMonth: '2026-12',
    daysInMonth: 31,
    presentDays: 8,
    halfDays: 0,
    paidLeaveDays: 0,
    weekOffDays: 0,
    absentDays: 0,
    payableDays: 8,
    overtimeHours: 0,
    productionKg: 1120,
    productionRatePerKgInr: 2.4,
    grossEarnedInr: 2688,
    overtimePayInr: 0,
    bonusInr: 0,
    advanceDeductionInr: 0,
    otherDeductionInr: 0,
    netPayableInr: 2688,
    paidAmountInr: 0,
    paymentStatus: 'pending',
    notes: '1,120 kg Combinator bobbin output MTD',
    updatedBy: 'acc-meena',
    updatedByName: 'Meena Joshi',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 14,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 14,
    syncState: 'synced',
  },
  // November 2026 — Finalized Paid Payroll Snapshot
  {
    id: 'sal-staff-101-2026-11',
    staffId: 'staff-101',
    staffName: 'Maheshbhai Solanki',
    empCode: 'EMP-101',
    department: 'tfo_floor',
    salaryMonth: '2026-11',
    daysInMonth: 30,
    presentDays: 26,
    halfDays: 0,
    paidLeaveDays: 0,
    weekOffDays: 4,
    absentDays: 0,
    payableDays: 30,
    overtimeHours: 8,
    productionKg: 6800,
    productionRatePerKgInr: 4.0,
    grossEarnedInr: 27200,
    overtimePayInr: 1040,
    bonusInr: 1000,
    advanceDeductionInr: 2000,
    otherDeductionInr: 0,
    netPayableInr: 27240,
    paidAmountInr: 27240,
    paymentStatus: 'paid',
    paymentMode: 'bank',
    paidDate: '2026-12-02',
    notes: 'Nov 2026 production salary (6,800 kg @ ₹4.00/kg) settled via NEFT',
    updatedBy: 'admin-abhishek',
    updatedByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 6,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 6,
    syncState: 'synced',
  },
  {
    id: 'sal-staff-102-2026-11',
    staffId: 'staff-102',
    staffName: 'Dinesh Rathod',
    empCode: 'EMP-102',
    department: 'tfo_floor',
    salaryMonth: '2026-11',
    daysInMonth: 30,
    presentDays: 25,
    halfDays: 0,
    paidLeaveDays: 1,
    weekOffDays: 4,
    absentDays: 0,
    payableDays: 30,
    overtimeHours: 6,
    productionKg: 5900,
    productionRatePerKgInr: 3.2,
    grossEarnedInr: 18880,
    overtimePayInr: 570,
    bonusInr: 0,
    advanceDeductionInr: 1000,
    otherDeductionInr: 0,
    netPayableInr: 18450,
    paidAmountInr: 18450,
    paymentStatus: 'paid',
    paymentMode: 'bank',
    paidDate: '2026-12-02',
    notes: 'Nov 2026 production salary (5,900 kg @ ₹3.20/kg) settled',
    updatedBy: 'admin-abhishek',
    updatedByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 6,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 6,
    syncState: 'synced',
  },
  {
    id: 'sal-staff-105-2026-11',
    staffId: 'staff-105',
    staffName: 'Kiran Desai',
    empCode: 'EMP-105',
    department: 'quality_lab',
    salaryMonth: '2026-11',
    daysInMonth: 30,
    presentDays: 26,
    halfDays: 0,
    paidLeaveDays: 0,
    weekOffDays: 4,
    absentDays: 0,
    payableDays: 30,
    overtimeHours: 0,
    grossEarnedInr: 22000,
    overtimePayInr: 0,
    bonusInr: 500,
    advanceDeductionInr: 0,
    otherDeductionInr: 0,
    netPayableInr: 22500,
    paidAmountInr: 22500,
    paymentStatus: 'paid',
    paymentMode: 'bank',
    paidDate: '2026-12-02',
    updatedBy: 'admin-abhishek',
    updatedByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 6,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 6,
    syncState: 'synced',
  },
  {
    id: 'sal-staff-107-2026-11',
    staffId: 'staff-107',
    staffName: 'Meena Joshi',
    empCode: 'EMP-107',
    department: 'accounts_admin',
    salaryMonth: '2026-11',
    daysInMonth: 30,
    presentDays: 26,
    halfDays: 0,
    paidLeaveDays: 0,
    weekOffDays: 4,
    absentDays: 0,
    payableDays: 30,
    overtimeHours: 0,
    grossEarnedInr: 24500,
    overtimePayInr: 0,
    bonusInr: 0,
    advanceDeductionInr: 0,
    otherDeductionInr: 0,
    netPayableInr: 24500,
    paidAmountInr: 24500,
    paymentStatus: 'paid',
    paymentMode: 'bank',
    paidDate: '2026-12-02',
    updatedBy: 'admin-abhishek',
    updatedByName: 'Abhishek Sharma',
    createdAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 6,
    updatedAtMs: BASE_TIME - 1000 * 60 * 60 * 24 * 6,
    syncState: 'synced',
  },
] satisfies SalaryPayment[]).map((sal) => {
  const staffMatch = SEED_STAFF_MEMBERS.find((s) => s.id === sal.staffId);
  return {
    ...sal,
    unitId: staffMatch?.unitId ?? 'unit-1',
  };
});



