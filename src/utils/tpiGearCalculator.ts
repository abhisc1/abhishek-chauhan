export type TpiMachineMakeId = 'jc' | 'pr_tex';

export interface MachineTwistSpecs {
  makeId: TpiMachineMakeId;
  make: string;
  model: string;
  motorRpm?: number;
  reductionPulleyDiaMm: number;
  wormStarts?: number;
  wormWheelTeeth?: number;
  szGearTeeth?: number;
  drumShaftBossGearTeeth?: number;
  drumDiaMm?: number;
  wharveDiaMm: number;
}

export interface GearChartRow {
  a: number;
  b: number;
  c: number;
  d: number;
  tpm: number;
  tpi: number;
}

export interface MachineMakeProfile {
  id: TpiMachineMakeId;
  name: string;
  fullName: string;
  specSummary: string;
  tpmConstant: number;
  tpiConstant: number;
  supportsFullSpecFormula: boolean;
  standardSpecs: MachineTwistSpecs;
  changeGears: readonly number[];
  factoryChart: readonly GearChartRow[];
  chartImages?: readonly { label: string; src: string }[];
  notes: readonly string[];
}

export interface GearCalculationResult {
  makeId: TpiMachineMakeId;
  a: number;
  b: number;
  c: number;
  d: number;
  tpmConstant: number;
  tpiConstant: number;
  tpmExact: number;
  tpm: number;
  tpi: number;
  inFactoryChart: boolean;
  hasDuplicateGears: boolean;
  duplicateGears: number[];
}

export interface GearMatch extends GearChartRow {
  tpmExact: number;
  diffTpi: number;
  diffTpm: number;
  errorPct: number;
  inFactoryChart: boolean;
}

export const METERS_TO_INCHES = 39.37;

export const STANDARD_TFO_CHANGE_GEARS: readonly number[] = [32, 34, 40, 50, 56, 62, 66, 70, 72, 74] as const;

export const JC_STANDARD_SPECS: MachineTwistSpecs = {
  makeId: 'jc',
  make: 'JC',
  model: 'Spun TFO (W/O Auto Lifting)',
  motorRpm: 1440,
  reductionPulleyDiaMm: 310,
  wormStarts: 3,
  wormWheelTeeth: 24,
  szGearTeeth: 36,
  drumShaftBossGearTeeth: 50,
  drumDiaMm: 90,
  wharveDiaMm: 25,
};

export const PR_TEX_STANDARD_SPECS: MachineTwistSpecs = {
  makeId: 'pr_tex',
  make: 'PR Tex',
  model: 'P.R. TEXPRO ENGINEERING — TFO Twister (D25, D280)',
  reductionPulleyDiaMm: 280,
  wharveDiaMm: 25,
};

export const JC_STANDARD_TPM_CONSTANT = 974;
export const JC_STANDARD_TPI_CONSTANT = 24.74;

// Fitted across all 76 official P.R. TEXPRO ENGINEERING (D25, D280) chart rows:
// TPM = (951.74 * B * D) / (C * A), TPI = (24.174 * B * D) / (C * A)
export const PR_TEX_STANDARD_TPM_CONSTANT = 951.74;
export const PR_TEX_STANDARD_TPI_CONSTANT = 24.174;

/**
 * Complete 67-row official JC Spun TFO (Wharve Dia 25mm, Drum Dia 90mm, Pulley 310mm) change-gear chart.
 */
export const JC_FACTORY_GEAR_CHART: readonly GearChartRow[] = [
  // Sheet 1 (TPM 376 – 1048 | TPI 9.55 – 26.63)
  { a: 70, b: 50, c: 74, d: 40, tpm: 376, tpi: 9.55 },
  { a: 70, b: 50, c: 62, d: 34, tpm: 382, tpi: 9.69 },
  { a: 72, b: 50, c: 56, d: 32, tpm: 387, tpi: 9.82 },
  { a: 66, b: 50, c: 74, d: 40, tpm: 399, tpi: 10.13 },
  { a: 66, b: 50, c: 62, d: 34, tpm: 405, tpi: 10.28 },
  { a: 72, b: 50, c: 56, d: 34, tpm: 411, tpi: 10.43 },
  { a: 70, b: 50, c: 56, d: 34, tpm: 422, tpi: 10.73 },
  { a: 66, b: 56, c: 62, d: 32, tpm: 427, tpi: 10.83 },
  { a: 70, b: 56, c: 72, d: 40, tpm: 433, tpi: 11.0 },
  { a: 74, b: 56, c: 66, d: 40, tpm: 447, tpi: 11.35 },
  { a: 66, b: 56, c: 62, d: 34, tpm: 453, tpi: 11.51 },
  { a: 66, b: 56, c: 72, d: 40, tpm: 459, tpi: 11.66 },
  { a: 66, b: 56, c: 70, d: 40, tpm: 472, tpi: 12.0 },
  { a: 62, b: 66, c: 74, d: 34, tpm: 476, tpi: 12.1 },
  { a: 62, b: 66, c: 72, d: 34, tpm: 490, tpi: 12.44 },
  { a: 62, b: 66, c: 70, d: 34, tpm: 504, tpi: 12.79 },
  { a: 74, b: 56, c: 72, d: 50, tpm: 512, tpi: 13.0 },
  { a: 74, b: 56, c: 70, d: 50, tpm: 526, tpi: 13.37 },
  { a: 62, b: 74, c: 72, d: 34, tpm: 549, tpi: 13.94 },
  { a: 62, b: 74, c: 70, d: 34, tpm: 565, tpi: 14.34 },
  { a: 72, b: 66, c: 62, d: 40, tpm: 576, tpi: 14.63 },
  { a: 70, b: 66, c: 62, d: 40, tpm: 592, tpi: 15.05 },
  { a: 66, b: 72, c: 70, d: 40, tpm: 607, tpi: 15.42 },
  { a: 62, b: 72, c: 74, d: 40, tpm: 611, tpi: 15.53 },
  { a: 56, b: 74, c: 70, d: 34, tpm: 625, tpi: 15.88 },
  { a: 62, b: 74, c: 72, d: 40, tpm: 646, tpi: 16.4 },
  { a: 62, b: 74, c: 70, d: 40, tpm: 664, tpi: 16.87 },
  { a: 62, b: 72, c: 66, d: 40, tpm: 686, tpi: 17.41 },
  { a: 62, b: 74, c: 66, d: 40, tpm: 705, tpi: 17.9 },
  { a: 72, b: 62, c: 66, d: 56, tpm: 712, tpi: 18.08 },
  { a: 70, b: 62, c: 66, d: 56, tpm: 732, tpi: 18.59 },
  { a: 62, b: 34, c: 40, d: 56, tpm: 748, tpi: 18.99 },
  { a: 70, b: 62, c: 56, d: 50, tpm: 770, tpi: 19.56 },
  { a: 74, b: 66, c: 56, d: 50, tpm: 776, tpi: 19.7 },
  { a: 70, b: 32, c: 34, d: 62, tpm: 812, tpi: 20.62 },
  { a: 66, b: 32, c: 40, d: 74, tpm: 874, tpi: 22.19 },
  { a: 62, b: 72, c: 70, d: 56, tpm: 905, tpi: 22.98 },
  { a: 66, b: 72, c: 70, d: 62, tpm: 941, tpi: 23.9 },
  { a: 62, b: 32, c: 34, d: 66, tpm: 976, tpi: 24.79 },
  { a: 72, b: 40, c: 32, d: 62, tpm: 1048, tpi: 26.63 },

  // Sheet 2 (TPM 1076 – 2118 | TPI 27.34 – 53.79)
  { a: 66, b: 40, c: 34, d: 62, tpm: 1076, tpi: 27.34 },
  { a: 72, b: 62, c: 50, d: 66, tpm: 1107, tpi: 28.12 },
  { a: 70, b: 74, c: 56, d: 62, tpm: 1140, tpi: 28.96 },
  { a: 72, b: 40, c: 34, d: 74, tpm: 1178, tpi: 29.91 },
  { a: 70, b: 40, c: 34, d: 74, tpm: 1211, tpi: 30.77 },
  { a: 72, b: 56, c: 40, d: 66, tpm: 1250, tpi: 31.75 },
  { a: 50, b: 34, c: 32, d: 62, tpm: 1283, tpi: 32.59 },
  { a: 50, b: 32, c: 34, d: 72, tpm: 1320, tpi: 33.53 },
  { a: 56, b: 40, c: 32, d: 62, tpm: 1348, tpi: 34.24 },
  { a: 72, b: 50, c: 32, d: 66, tpm: 1395, tpi: 35.43 },
  { a: 56, b: 50, c: 40, d: 66, tpm: 1435, tpi: 36.45 },
  { a: 72, b: 56, c: 34, d: 66, tpm: 1471, tpi: 37.35 },
  { a: 66, b: 56, c: 34, d: 62, tpm: 1507, tpi: 38.28 },
  { a: 50, b: 72, c: 56, d: 62, tpm: 1553, tpi: 39.44 },
  { a: 56, b: 50, c: 34, d: 62, tpm: 1586, tpi: 40.28 },
  { a: 62, b: 50, c: 34, d: 70, tpm: 1617, tpi: 41.08 },
  { a: 56, b: 50, c: 32, d: 62, tpm: 1685, tpi: 42.8 },
  { a: 62, b: 50, c: 32, d: 70, tpm: 1718, tpi: 43.64 },
  { a: 56, b: 70, c: 50, d: 72, tpm: 1753, tpi: 44.53 },
  { a: 56, b: 50, c: 34, d: 70, tpm: 1790, tpi: 45.48 },
  { a: 56, b: 50, c: 34, d: 72, tpm: 1842, tpi: 46.78 },
  { a: 66, b: 62, c: 34, d: 70, tpm: 1884, tpi: 47.85 },
  { a: 62, b: 66, c: 40, d: 74, tpm: 1918, tpi: 48.72 },
  { a: 56, b: 50, c: 32, d: 72, tpm: 1957, tpi: 49.7 },
  { a: 50, b: 56, c: 34, d: 62, tpm: 1989, tpi: 50.53 },
  { a: 66, b: 62, c: 32, d: 72, tpm: 2059, tpi: 52.29 },
  { a: 50, b: 56, c: 34, d: 66, tpm: 2118, tpi: 53.79 },
];

/**
 * Complete 76-row official P.R. TEXPRO ENGINEERING (PR Tex) TFO Twister (D25, D280) TPM/TPI chart.
 */
export const PR_TEX_FACTORY_GEAR_CHART: readonly GearChartRow[] = [
  // Sheet 1 (TPM 200 – 606 | TPI 5.08 – 15.40)
  { a: 74, b: 34, c: 70, d: 32, tpm: 200, tpi: 5.08 },
  { a: 74, b: 34, c: 66, d: 32, tpm: 212, tpi: 5.39 },
  { a: 70, b: 34, c: 66, d: 32, tpm: 224, tpi: 5.69 },
  { a: 74, b: 40, c: 70, d: 32, tpm: 235, tpi: 5.97 },
  { a: 72, b: 40, c: 70, d: 32, tpm: 242, tpi: 6.14 },
  { a: 72, b: 32, c: 66, d: 40, tpm: 256, tpi: 6.51 },
  { a: 74, b: 40, c: 66, d: 34, tpm: 265, tpi: 6.73 },
  { a: 72, b: 32, c: 62, d: 40, tpm: 273, tpi: 6.93 },
  { a: 74, b: 50, c: 72, d: 32, tpm: 286, tpi: 7.26 },
  { a: 70, b: 34, c: 62, d: 40, tpm: 298, tpi: 7.58 },
  { a: 74, b: 50, c: 66, d: 32, tpm: 312, tpi: 7.92 },
  { a: 74, b: 56, c: 72, d: 32, tpm: 320, tpi: 8.13 },
  { a: 74, b: 50, c: 66, d: 34, tpm: 331, tpi: 8.41 },
  { a: 72, b: 50, c: 62, d: 32, tpm: 341, tpi: 8.66 },
  { a: 74, b: 50, c: 62, d: 34, tpm: 353, tpi: 8.96 },
  { a: 74, b: 62, c: 70, d: 32, tpm: 365, tpi: 9.26 },
  { a: 72, b: 62, c: 70, d: 32, tpm: 375, tpi: 9.52 },
  { a: 74, b: 62, c: 66, d: 32, tpm: 387, tpi: 9.82 },
  { a: 72, b: 62, c: 70, d: 34, tpm: 398, tpi: 10.11 },
  { a: 70, b: 62, c: 66, d: 32, tpm: 409, tpi: 10.38 },
  { a: 70, b: 56, c: 62, d: 34, tpm: 418, tpi: 10.61 },
  { a: 72, b: 50, c: 62, d: 40, tpm: 426, tpi: 10.83 },
  { a: 66, b: 56, c: 62, d: 34, tpm: 443, tpi: 11.25 },
  { a: 62, b: 66, c: 72, d: 32, tpm: 450, tpi: 11.44 },
  { a: 74, b: 70, c: 66, d: 34, tpm: 464, tpi: 11.78 },
  { a: 72, b: 50, c: 56, d: 40, tpm: 472, tpi: 11.99 },
  { a: 74, b: 32, c: 56, d: 66, tpm: 485, tpi: 12.32 },
  { a: 72, b: 62, c: 66, d: 40, tpm: 497, tpi: 12.62 },
  { a: 62, b: 72, c: 70, d: 32, tpm: 505, tpi: 12.83 },
  { a: 66, b: 32, c: 50, d: 56, tpm: 517, tpi: 13.13 },
  { a: 72, b: 34, c: 56, d: 66, tpm: 530, tpi: 13.45 },
  { a: 70, b: 32, c: 50, d: 62, tpm: 540, tpi: 13.7 },
  { a: 66, b: 34, c: 50, d: 56, tpm: 549, tpi: 13.95 },
  { a: 72, b: 56, c: 66, d: 50, tpm: 561, tpi: 14.24 },
  { a: 70, b: 34, c: 50, d: 62, tpm: 573, tpi: 14.56 },
  { a: 72, b: 62, c: 70, d: 50, tpm: 585, tpi: 14.87 },
  { a: 56, b: 74, c: 72, d: 34, tpm: 594, tpi: 15.08 },
  { a: 74, b: 66, c: 70, d: 50, tpm: 606, tpi: 15.4 },

  // Sheet 2 (TPM 615 – 1001 | TPI 15.62 – 25.43)
  { a: 62, b: 34, c: 56, d: 66, tpm: 615, tpi: 15.62 },
  { a: 74, b: 34, c: 50, d: 72, tpm: 630, tpi: 15.99 },
  { a: 74, b: 32, c: 40, d: 62, tpm: 638, tpi: 16.2 },
  { a: 62, b: 70, c: 66, d: 40, tpm: 651, tpi: 16.54 },
  { a: 56, b: 70, c: 72, d: 40, tpm: 661, tpi: 16.79 },
  { a: 62, b: 34, c: 56, d: 72, tpm: 671, tpi: 17.04 },
  { a: 66, b: 32, c: 50, d: 74, tpm: 683, tpi: 17.35 },
  { a: 72, b: 62, c: 66, d: 56, tpm: 695, tpi: 17.66 },
  { a: 66, b: 34, c: 50, d: 72, tpm: 706, tpi: 17.93 },
  { a: 70, b: 34, c: 40, d: 62, tpm: 717, tpi: 18.2 },
  { a: 62, b: 32, c: 50, d: 74, tpm: 727, tpi: 18.47 },
  { a: 66, b: 74, c: 72, d: 50, tpm: 741, tpi: 18.82 },
  { a: 62, b: 34, c: 50, d: 72, tpm: 752, tpi: 19.09 },
  { a: 56, b: 32, c: 50, d: 70, tpm: 761, tpi: 19.34 },
  { a: 62, b: 34, c: 50, d: 74, tpm: 772, tpi: 19.62 },
  { a: 72, b: 32, c: 40, d: 74, tpm: 783, tpi: 19.88 },
  { a: 62, b: 72, c: 70, d: 50, tpm: 789, tpi: 20.05 },
  { a: 70, b: 40, c: 50, d: 74, tpm: 805, tpi: 20.44 },
  { a: 62, b: 70, c: 66, d: 50, tpm: 814, tpi: 20.68 },
  { a: 72, b: 74, c: 66, d: 56, tpm: 830, tpi: 21.08 },
  { a: 62, b: 72, c: 66, d: 50, tpm: 837, tpi: 21.27 },
  { a: 74, b: 32, c: 34, d: 70, tpm: 847, tpi: 21.52 },
  { a: 66, b: 74, c: 62, d: 50, tpm: 861, tpi: 21.86 },
  { a: 72, b: 32, c: 34, d: 70, tpm: 871, tpi: 22.12 },
  { a: 66, b: 34, c: 40, d: 72, tpm: 883, tpi: 22.42 },
  { a: 50, b: 62, c: 74, d: 56, tpm: 893, tpi: 22.68 },
  { a: 62, b: 50, c: 56, d: 66, tpm: 905, tpi: 22.98 },
  { a: 66, b: 70, c: 62, d: 56, tpm: 912, tpi: 23.16 },
  { a: 56, b: 72, c: 66, d: 50, tpm: 927, tpi: 23.55 },
  { a: 66, b: 72, c: 62, d: 56, tpm: 938, tpi: 23.82 },
  { a: 70, b: 32, c: 34, d: 74, tpm: 947, tpi: 24.05 },
  { a: 74, b: 70, c: 62, d: 66, tpm: 958, tpi: 24.34 },
  { a: 72, b: 62, c: 56, d: 66, tpm: 966, tpi: 24.53 },
  { a: 66, b: 32, c: 34, d: 72, tpm: 977, tpi: 24.82 },
  { a: 56, b: 32, c: 40, d: 72, tpm: 979, tpi: 24.87 },
  { a: 32, b: 72, c: 74, d: 34, tpm: 984, tpi: 24.99 },
  { a: 70, b: 62, c: 56, d: 66, tpm: 994, tpi: 25.24 },
  { a: 66, b: 56, c: 50, d: 62, tpm: 1001, tpi: 25.43 },
];

export const MACHINE_MAKE_PROFILES: Record<TpiMachineMakeId, MachineMakeProfile> = {
  jc: {
    id: 'jc',
    name: 'JC',
    fullName: 'JC — Spun TFO (W/O Auto Lifting)',
    specSummary: 'Wharve Dia 25mm · Drum Dia 90mm · Reduction Pulley 310mm',
    tpmConstant: JC_STANDARD_TPM_CONSTANT,
    tpiConstant: JC_STANDARD_TPI_CONSTANT,
    supportsFullSpecFormula: true,
    standardSpecs: JC_STANDARD_SPECS,
    changeGears: STANDARD_TFO_CHANGE_GEARS,
    factoryChart: JC_FACTORY_GEAR_CHART,
    chartImages: [
      { label: 'JC Sheet 1 (9.55 – 26.63 TPI)', src: '/assets/aistudio/IMG-20261213-WA0139_33b55e16.jpg' },
      { label: 'JC Sheet 2 (27.34 – 53.79 TPI)', src: '/assets/aistudio/IMG-20261213-WA0138_61f40ea8.jpg' },
    ],
    notes: [
      '974 (TPM) or 24.74 (TPI) is the JC Twist Constant.',
      "Gears 'A' and 'C' can be interchanged, if required.",
      "Gears 'B' and 'D' can be interchanged, if required.",
    ],
  },
  pr_tex: {
    id: 'pr_tex',
    name: 'PR Tex',
    fullName: 'P.R. TEXPRO ENGINEERING — TFO Twister (D25, D280)',
    specSummary: 'Wharve Dia 25mm (D25) · Pulley Dia 280mm (D280)',
    tpmConstant: PR_TEX_STANDARD_TPM_CONSTANT,
    tpiConstant: PR_TEX_STANDARD_TPI_CONSTANT,
    supportsFullSpecFormula: false,
    standardSpecs: PR_TEX_STANDARD_SPECS,
    changeGears: STANDARD_TFO_CHANGE_GEARS,
    factoryChart: PR_TEX_FACTORY_GEAR_CHART,
    notes: [
      '951.74 (TPM) or 24.174 (TPI) is the PR Tex (D25, D280) Twist Constant.',
      "Gears 'A' and 'C' can be interchanged, if required.",
      "Gears 'B' and 'D' can be interchanged, if required.",
    ],
  },
};

export const MACHINE_MAKE_ORDER: readonly TpiMachineMakeId[] = ['jc', 'pr_tex'] as const;

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function round3(val: number): number {
  return Math.round(val * 1000) / 1000;
}

/**
 * Canonical signature for gear combinations treating A <-> C and B <-> D as interchangeable.
 */
export function getCanonicalGearKey(a: number, b: number, c: number, d: number): string {
  const denom = [a, c].sort((x, y) => x - y).join('x');
  const numer = [b, d].sort((x, y) => x - y).join('x');
  return `${numer}/${denom}`;
}

const FACTORY_CHART_MAPS: Record<TpiMachineMakeId, Map<string, GearChartRow>> = {
  jc: new Map(JC_FACTORY_GEAR_CHART.map((row) => [getCanonicalGearKey(row.a, row.b, row.c, row.d), row])),
  pr_tex: new Map(PR_TEX_FACTORY_GEAR_CHART.map((row) => [getCanonicalGearKey(row.a, row.b, row.c, row.d), row])),
};

export function isStandardMakeSpecs(makeId: TpiMachineMakeId, specs?: Partial<MachineTwistSpecs>): boolean {
  if (!specs) return true;
  const std = MACHINE_MAKE_PROFILES[makeId].standardSpecs;
  const pulley = specs.reductionPulleyDiaMm ?? std.reductionPulleyDiaMm;
  const wharve = specs.wharveDiaMm ?? std.wharveDiaMm;
  const drum = specs.drumDiaMm ?? std.drumDiaMm;
  const boss = specs.drumShaftBossGearTeeth ?? std.drumShaftBossGearTeeth;
  const wormWheel = specs.wormWheelTeeth ?? std.wormWheelTeeth;
  const wormStarts = specs.wormStarts ?? std.wormStarts;
  const sz = specs.szGearTeeth ?? std.szGearTeeth;
  return (
    pulley === std.reductionPulleyDiaMm &&
    wharve === std.wharveDiaMm &&
    drum === std.drumDiaMm &&
    boss === std.drumShaftBossGearTeeth &&
    wormWheel === std.wormWheelTeeth &&
    wormStarts === std.wormStarts &&
    sz === std.szGearTeeth
  );
}

/**
 * Computes Twist Constants (TPM & TPI) for JC or PR Tex.
 * - Standard JC: exact 974 (TPM) / 24.74 (TPI)
 * - Standard PR Tex (D25, D280): exact 951.74 (TPM) / 24.174 (TPI)
 * - Custom Pulley / Wharve / Drum overrides scale proportionally from the machine formula.
 */
export function computeMachineTwistConstants(
  makeId: TpiMachineMakeId,
  specs?: Partial<MachineTwistSpecs>
): {
  tpmConstant: number;
  tpiConstant: number;
  isStandard: boolean;
} {
  const profile = MACHINE_MAKE_PROFILES[makeId];
  if (!specs || isStandardMakeSpecs(makeId, specs)) {
    return {
      tpmConstant: profile.tpmConstant,
      tpiConstant: profile.tpiConstant,
      isStandard: true,
    };
  }

  const std = profile.standardSpecs;
  const pulley = Math.max(50, Number(specs.reductionPulleyDiaMm) || std.reductionPulleyDiaMm);
  const wharve = Math.max(10, Number(specs.wharveDiaMm) || std.wharveDiaMm);

  if (makeId === 'jc') {
    const drumMm = Math.max(20, Number(specs.drumDiaMm) || (std.drumDiaMm ?? 90));
    const boss = Math.max(10, Number(specs.drumShaftBossGearTeeth) || (std.drumShaftBossGearTeeth ?? 50));
    const wormWheel = Math.max(10, Number(specs.wormWheelTeeth) || (std.wormWheelTeeth ?? 24));
    const wormStarts = Math.max(1, Number(specs.wormStarts) || (std.wormStarts ?? 3));
    const sz = Math.max(10, Number(specs.szGearTeeth) || (std.szGearTeeth ?? 36));
    const rawTpm = (1 * boss * wormWheel * pulley * 2) / (3.143 * (drumMm / 1000) * sz * wormStarts * wharve);
    return {
      tpmConstant: round2(rawTpm),
      tpiConstant: round3(rawTpm / METERS_TO_INCHES),
      isStandard: false,
    };
  }

  // PR Tex: proportional scaling with Pulley Dia (D280) and Wharve Dia (D25)
  const scale = (pulley / std.reductionPulleyDiaMm) * (std.wharveDiaMm / wharve);
  const rawTpm = profile.tpmConstant * scale;
  return {
    tpmConstant: round2(rawTpm),
    tpiConstant: round3(rawTpm / METERS_TO_INCHES),
    isStandard: false,
  };
}

/**
 * Forward calculator: given Machine Make and change gears A, B, C, D, computes exact TPM & TPI.
 *   TPM = (TPM_CONST × B × D) / (C × A)
 *   TPI = (TPI_CONST × B × D) / (C × A)
 */
export function calculateTwistFromGears(params: {
  makeId: TpiMachineMakeId;
  a: number;
  b: number;
  c: number;
  d: number;
  specs?: Partial<MachineTwistSpecs>;
}): GearCalculationResult {
  const a = Math.max(1, Math.round(Number(params.a) || 0));
  const b = Math.max(1, Math.round(Number(params.b) || 0));
  const c = Math.max(1, Math.round(Number(params.c) || 0));
  const d = Math.max(1, Math.round(Number(params.d) || 0));

  const { tpmConstant, tpiConstant, isStandard } = computeMachineTwistConstants(params.makeId, params.specs);
  const ratio = (b * d) / (c * a);
  const tpmExact = round2(tpmConstant * ratio);
  const tpm = Math.round(tpmConstant * ratio);
  const tpi = round2(tpiConstant * ratio);

  const counts = new Map<number, number>();
  for (const g of [a, b, c, d]) {
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  const duplicateGears = Array.from(counts.entries())
    .filter(([, cnt]) => cnt > 1)
    .map(([g]) => g);

  const inFactoryChart = isStandard && FACTORY_CHART_MAPS[params.makeId].has(getCanonicalGearKey(a, b, c, d));

  return {
    makeId: params.makeId,
    a,
    b,
    c,
    d,
    tpmConstant,
    tpiConstant,
    tpmExact,
    tpm,
    tpi,
    inFactoryChart,
    hasDuplicateGears: duplicateGears.length > 0,
    duplicateGears,
  };
}

/**
 * Auto-calculator: finds the closest change-gear combinations (A, B, C, D)
 * for any desired Target TPI or Target TPM on either JC or PR Tex machines.
 */
export function findBestGearCombinations(params: {
  makeId: TpiMachineMakeId;
  targetValue: number;
  mode: 'tpi' | 'tpm';
  source?: 'chart' | 'all_gears';
  availableGears?: readonly number[];
  specs?: Partial<MachineTwistSpecs>;
  limit?: number;
}): GearMatch[] {
  const target = Number(params.targetValue);
  if (!Number.isFinite(target) || target <= 0) return [];

  const profile = MACHINE_MAKE_PROFILES[params.makeId];
  const chartMap = FACTORY_CHART_MAPS[params.makeId];
  const source = params.source ?? 'all_gears';
  const limit = Math.max(1, Math.min(30, params.limit ?? 8));
  const { tpmConstant, tpiConstant, isStandard } = computeMachineTwistConstants(params.makeId, params.specs);

  const gearPool = Array.from(
    new Set(
      (params.availableGears && params.availableGears.length >= 4
        ? params.availableGears
        : profile.changeGears
      )
        .map((g) => Math.round(Number(g)))
        .filter((g) => Number.isFinite(g) && g > 0)
    )
  ).sort((x, y) => x - y);

  if (gearPool.length < 4) return [];

  const poolSet = new Set(gearPool);
  const candidates: GearMatch[] = [];

  if (source === 'chart') {
    for (const row of profile.factoryChart) {
      if (!poolSet.has(row.a) || !poolSet.has(row.b) || !poolSet.has(row.c) || !poolSet.has(row.d)) {
        continue;
      }
      const ratio = (row.b * row.d) / (row.c * row.a);
      const tpmExact = round2(tpmConstant * ratio);
      const tpm = isStandard ? row.tpm : Math.round(tpmConstant * ratio);
      const tpi = isStandard ? row.tpi : round2(tpiConstant * ratio);
      const targetTpi = params.mode === 'tpi' ? target : target / METERS_TO_INCHES;
      const targetTpm = params.mode === 'tpm' ? target : target * METERS_TO_INCHES;
      const diffTpi = round2(tpi - targetTpi);
      const diffTpm = Math.round(tpm - targetTpm);
      const errorPct =
        params.mode === 'tpi'
          ? round2((Math.abs(tpi - target) / target) * 100)
          : round2((Math.abs(tpmExact - target) / target) * 100);
      candidates.push({
        a: row.a,
        b: row.b,
        c: row.c,
        d: row.d,
        tpm,
        tpmExact,
        tpi,
        diffTpi,
        diffTpm,
        errorPct,
        inFactoryChart: true,
      });
    }
  } else {
    const seen = new Set<string>();
    const n = gearPool.length;
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const g1 = gearPool[i];
        const g2 = gearPool[j];
        for (let k = 0; k < n; k += 1) {
          if (k === i || k === j) continue;
          for (let l = k + 1; l < n; l += 1) {
            if (l === i || l === j) continue;
            const g3 = gearPool[k];
            const g4 = gearPool[l];

            const key = getCanonicalGearKey(g1, g3, g2, g4);
            if (seen.has(key)) continue;
            seen.add(key);

            const chartMatch = isStandard ? chartMap.get(key) : undefined;
            const a = chartMatch ? chartMatch.a : g2;
            const c = chartMatch ? chartMatch.c : g1;
            const b = chartMatch ? chartMatch.b : g3;
            const d = chartMatch ? chartMatch.d : g4;

            const ratio = (b * d) / (c * a);
            const tpmExact = round2(tpmConstant * ratio);
            const tpm = chartMatch ? chartMatch.tpm : Math.round(tpmConstant * ratio);
            const tpi = chartMatch ? chartMatch.tpi : round2(tpiConstant * ratio);
            const targetTpi = params.mode === 'tpi' ? target : target / METERS_TO_INCHES;
            const targetTpm = params.mode === 'tpm' ? target : target * METERS_TO_INCHES;
            const diffTpi = round2(tpi - targetTpi);
            const diffTpm = Math.round(tpm - targetTpm);
            const errorPct =
              params.mode === 'tpi'
                ? round2((Math.abs(tpi - target) / target) * 100)
                : round2((Math.abs(tpmExact - target) / target) * 100);

            candidates.push({
              a,
              b,
              c,
              d,
              tpm,
              tpmExact,
              tpi,
              diffTpi,
              diffTpm,
              errorPct,
              inFactoryChart: Boolean(chartMatch),
            });
          }
        }
      }
    }
  }

  candidates.sort((x, y) => {
    const errX = params.mode === 'tpi' ? Math.abs(x.tpi - target) : Math.abs(x.tpmExact - target);
    const errY = params.mode === 'tpi' ? Math.abs(y.tpi - target) : Math.abs(y.tpmExact - target);
    if (Math.abs(errX - errY) > 0.005) return errX - errY;
    if (x.inFactoryChart !== y.inFactoryChart) return x.inFactoryChart ? -1 : 1;
    return x.tpi - y.tpi;
  });

  return candidates.slice(0, limit);
}
