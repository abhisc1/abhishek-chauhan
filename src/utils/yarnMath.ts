import type {
  BilledByParty,
  BillQualityLineItem,
  CombinedYarnComposition,
  CombinatorDependencyStatus,
  EntryType,
  Expenditure,
  ExpenditureCategoryBreakdown,
  ExpenditureCostType,
  ExpenditureOwnerBreakdown,
  ExpenditureSummary,
  GrossMarginBasis,
  GrossMarginPeriodMetrics,
  GrossMarginReport,
  InwardMaterialBreakdown,
  InwardMaterialSectionStats,
  Language,
  Machine,
  MachineDependencyPipelineSummary,
  MachineFleetTypeSummary,
  MachineFloorDependencyInfo,
  MachinePartyAllocation,
  MachineStage,
  MachineType,
  MaterialScope,
  MaterialType,
  MonthlyBill,
  PackageUnit,
  Party,
  PartyChallanLedgerEntry,
  PartyChallanLedgerReport,
  PartyInwardOutwardRow,
  PartyInwardOutwardSummaryReport,
  PartyMachineAllocationDetail,
  PartyProductionForecastReport,
  PartyProductionForecastRow,
  PartyQualityStatus,
  PaymentAlert,
  PaymentStatus,
  PolyesterSubType,
  QualityCheck,
  QualityLotQueueItem,
  QualitySummaryReport,
  ReconciliationReport,
  ReconciliationRow,
  TfoDependencyStatus,
  YarnEntry,
} from '../types/textile';
import { UNASSIGNED_EXPENSE_OWNER } from '../types/textile';

/**
 * Standard textile engineering conversion constant between English Cotton Count (Ne)
 * and Polyester Denier (grams per 9,000 meters):
 * (9000 m * 453.59237 g/lb) / (840 yd * 0.9144 m/yd) = 5314.87 ≈ 5315.
 */
export const DENIER_COUNT_CONSTANT = 5315;

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Convert Denier (direct system) to equivalent English Cotton Count Ne (indirect system). */
export function denierToCount(denier: number): number {
  if (!Number.isFinite(denier) || denier <= 0) return 0;
  return round2(DENIER_COUNT_CONSTANT / denier);
}

/** Convert English Cotton Count Ne (indirect system) to equivalent Denier (direct system). */
export function countToDenier(count: number): number {
  if (!Number.isFinite(count) || count <= 0) return 0;
  return round2(DENIER_COUNT_CONSTANT / count);
}

export interface CombinedYarnSpec {
  combinedComposition?: CombinedYarnComposition;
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
}

export interface CombinedYarnResult {
  composition: CombinedYarnComposition;
  polyEffectiveDenier: number;
  cottonEquivalentDenier: number;
  rawCombinedDenier: number;
  resultantDenier: number;
  resultantCount: number;
  polySharePct: number;
  cottonSharePct: number;
  yarn1SharePct: number;
  yarn2SharePct: number;
  polyWeightKg: number;
  poly1WeightKg: number;
  poly2WeightKg: number;
  cottonWeightKg: number;
  cotton1WeightKg: number;
  cotton2WeightKg: number;
  rawConsumptionTotalKg: number;
}

/**
 * Resolves the combined twisted yarn composition for any entry or spec.
 * Defaults to 'poly_cotton' for legacy entries that omit combinedComposition.
 */
export function resolveCombinedComposition(params: {
  combinedComposition?: CombinedYarnComposition;
  polyDenier?: number;
  polyDenier2?: number;
  cottonCount?: number;
  cottonCount2?: number;
}): CombinedYarnComposition {
  if (
    params.combinedComposition === 'poly_cotton' ||
    params.combinedComposition === 'poly_poly' ||
    params.combinedComposition === 'cotton_cotton'
  ) {
    return params.combinedComposition;
  }
  const p1 = Math.max(0, Number(params.polyDenier) || 0);
  const p2 = Math.max(0, Number(params.polyDenier2) || 0);
  const c1 = Math.max(0, Number(params.cottonCount) || 0);
  const c2 = Math.max(0, Number(params.cottonCount2) || 0);
  if (p1 > 0 && p2 > 0 && c1 <= 0) return 'poly_poly';
  if (c1 > 0 && c2 > 0 && p1 <= 0) return 'cotton_cotton';
  if (p1 > 0 && c1 <= 0) return 'poly_poly';
  if (c1 > 0 && p1 <= 0) return 'cotton_cotton';
  return 'poly_cotton';
}

/**
 * Calculates accurate yarn weight conversion for a combined & twisted final yarn:
 * - poly_cotton: Polyester (Denier) + Cotton (Count Ne)
 * - poly_poly: Polyester 1 (Denier) + Polyester 2 (Denier)
 * - cotton_cotton: Cotton 1 (Count Ne) + Cotton 2 (Count Ne)
 */
export function calculateCombinedYarnConversion(spec: CombinedYarnSpec): CombinedYarnResult {
  const composition = spec.combinedComposition ?? 'poly_cotton';
  const polyDenier = Math.max(0, Number(spec.polyDenier) || 0);
  const polyPlies = Math.max(0, Number(spec.polyPlies) || 0);
  const polyDenier2 = Math.max(0, Number(spec.polyDenier2) || 0);
  const polyPlies2 = Math.max(0, Number(spec.polyPlies2) || 0);
  const cottonCount = Math.max(0, Number(spec.cottonCount) || 0);
  const cottonPlies = Math.max(0, Number(spec.cottonPlies) || 0);
  const cottonCount2 = Math.max(0, Number(spec.cottonCount2) || 0);
  const cottonPlies2 = Math.max(0, Number(spec.cottonPlies2) || 0);
  const twistContractionPct = Math.max(0, Math.min(50, Number(spec.twistContractionPct) || 0));
  const netWeightKg = Math.max(0, Number(spec.netWeightKg) || 0);

  let yarn1Denier = 0;
  let yarn2Denier = 0;
  let polyEffectiveDenier = 0;
  let cottonEquivalentDenier = 0;

  if (composition === 'poly_poly') {
    yarn1Denier = polyDenier * polyPlies;
    yarn2Denier = polyDenier2 * polyPlies2;
    polyEffectiveDenier = yarn1Denier + yarn2Denier;
    cottonEquivalentDenier = 0;
  } else if (composition === 'cotton_cotton') {
    yarn1Denier = cottonCount > 0 ? (DENIER_COUNT_CONSTANT / cottonCount) * cottonPlies : 0;
    yarn2Denier = cottonCount2 > 0 ? (DENIER_COUNT_CONSTANT / cottonCount2) * cottonPlies2 : 0;
    polyEffectiveDenier = 0;
    cottonEquivalentDenier = yarn1Denier + yarn2Denier;
  } else {
    yarn1Denier = polyDenier * polyPlies;
    yarn2Denier = cottonCount > 0 ? (DENIER_COUNT_CONSTANT / cottonCount) * cottonPlies : 0;
    polyEffectiveDenier = yarn1Denier;
    cottonEquivalentDenier = yarn2Denier;
  }

  const rawCombinedDenier = polyEffectiveDenier + cottonEquivalentDenier;

  if (rawCombinedDenier <= 0) {
    return {
      composition,
      polyEffectiveDenier: 0,
      cottonEquivalentDenier: 0,
      rawCombinedDenier: 0,
      resultantDenier: 0,
      resultantCount: 0,
      polySharePct: 0,
      cottonSharePct: 0,
      yarn1SharePct: 0,
      yarn2SharePct: 0,
      polyWeightKg: 0,
      poly1WeightKg: 0,
      poly2WeightKg: 0,
      cottonWeightKg: 0,
      cotton1WeightKg: 0,
      cotton2WeightKg: 0,
      rawConsumptionTotalKg: 0,
    };
  }

  const contractionFactor = 1 + twistContractionPct / 100;
  const resultantDenier = round2(rawCombinedDenier * contractionFactor);
  const resultantCount = round2(DENIER_COUNT_CONSTANT / resultantDenier);

  const yarn1Ratio = yarn1Denier / rawCombinedDenier;
  const yarn2Ratio = yarn2Denier / rawCombinedDenier;
  const yarn1WeightKg = round2(netWeightKg * yarn1Ratio);
  const yarn2WeightKg = round2(netWeightKg - yarn1WeightKg);

  if (composition === 'poly_poly') {
    return {
      composition,
      polyEffectiveDenier: round2(polyEffectiveDenier),
      cottonEquivalentDenier: 0,
      rawCombinedDenier: round2(rawCombinedDenier),
      resultantDenier,
      resultantCount,
      polySharePct: 100,
      cottonSharePct: 0,
      yarn1SharePct: round2(yarn1Ratio * 100),
      yarn2SharePct: round2(yarn2Ratio * 100),
      polyWeightKg: round2(netWeightKg),
      poly1WeightKg: yarn1WeightKg,
      poly2WeightKg: yarn2WeightKg,
      cottonWeightKg: 0,
      cotton1WeightKg: 0,
      cotton2WeightKg: 0,
      rawConsumptionTotalKg: round2(netWeightKg * contractionFactor),
    };
  }

  if (composition === 'cotton_cotton') {
    return {
      composition,
      polyEffectiveDenier: 0,
      cottonEquivalentDenier: round2(cottonEquivalentDenier),
      rawCombinedDenier: round2(rawCombinedDenier),
      resultantDenier,
      resultantCount,
      polySharePct: 0,
      cottonSharePct: 100,
      yarn1SharePct: round2(yarn1Ratio * 100),
      yarn2SharePct: round2(yarn2Ratio * 100),
      polyWeightKg: 0,
      poly1WeightKg: 0,
      poly2WeightKg: 0,
      cottonWeightKg: round2(netWeightKg),
      cotton1WeightKg: yarn1WeightKg,
      cotton2WeightKg: yarn2WeightKg,
      rawConsumptionTotalKg: round2(netWeightKg * contractionFactor),
    };
  }

  return {
    composition,
    polyEffectiveDenier: round2(polyEffectiveDenier),
    cottonEquivalentDenier: round2(cottonEquivalentDenier),
    rawCombinedDenier: round2(rawCombinedDenier),
    resultantDenier,
    resultantCount,
    polySharePct: round2(yarn1Ratio * 100),
    cottonSharePct: round2(yarn2Ratio * 100),
    yarn1SharePct: round2(yarn1Ratio * 100),
    yarn2SharePct: round2(yarn2Ratio * 100),
    polyWeightKg: yarn1WeightKg,
    poly1WeightKg: yarn1WeightKg,
    poly2WeightKg: 0,
    cottonWeightKg: yarn2WeightKg,
    cotton1WeightKg: yarn2WeightKg,
    cotton2WeightKg: 0,
    rawConsumptionTotalKg: round2(netWeightKg * contractionFactor),
  };
}

/**
 * Computes exact polyester and cotton weight attribution for any inward/outward entry.
 */
export function computeEntryWeights(params: {
  materialType: MaterialType;
  combinedComposition?: CombinedYarnComposition;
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
}): {
  polyWeightKg: number;
  polyWeight2Kg: number;
  cottonWeightKg: number;
  cottonWeight2Kg: number;
  conversion: CombinedYarnResult;
} {
  const net = Math.max(0, Number(params.netWeightKg) || 0);
  const conversion = calculateCombinedYarnConversion(params);

  if (params.materialType === 'polyester') {
    return {
      polyWeightKg: round2(net),
      polyWeight2Kg: 0,
      cottonWeightKg: 0,
      cottonWeight2Kg: 0,
      conversion,
    };
  }
  if (params.materialType === 'cotton') {
    return {
      polyWeightKg: 0,
      polyWeight2Kg: 0,
      cottonWeightKg: round2(net),
      cottonWeight2Kg: 0,
      conversion,
    };
  }
  return {
    polyWeightKg: conversion.polyWeightKg,
    polyWeight2Kg: conversion.poly2WeightKg,
    cottonWeightKg: conversion.cottonWeightKg,
    cottonWeight2Kg: conversion.cotton2WeightKg,
    conversion,
  };
}

/**
 * Returns the standard textile packaging unit for a given yarn material:
 * - Polyester inward/raw material is received in Cartons.
 * - Cotton inward/raw material is received in Bags.
 * - Combined/twisted yarn is packed in Bags.
 */
export function getPackageUnit(materialType: MaterialType): PackageUnit {
  return materialType === 'polyester' ? 'cartons' : 'bags';
}

export function formatPackageLabel(
  count: number,
  materialType: MaterialType,
  packageUnit?: PackageUnit,
  lang: Language = 'en'
): string {
  const unit = packageUnit ?? getPackageUnit(materialType);
  if (lang === 'hi') {
    return unit === 'cartons' ? `${count} कार्टन` : `${count} बैग`;
  }
  if (unit === 'cartons') {
    return `${count} ${count === 1 ? 'carton' : 'cartons'}`;
  }
  return `${count} ${count === 1 ? 'bag' : 'bags'}`;
}

/**
 * Formats the Final Yarn Remark in standard Indian textile Count / Denier notation:
 * - Poly + Cotton: "40s / 150D", "40s / 2×75D"
 * - Both Polyester: "150D / 150D", "150D / 75D", "2×75D / 150D"
 * - Both Cotton: "40s / 40s", "40s / 30s", "2×40s / 30s"
 */
export function formatFinalYarnRemark(
  cottonCount: number,
  polyDenier: number,
  cottonPlies = 1,
  polyPlies = 1,
  options?: {
    composition?: CombinedYarnComposition;
    polyDenier2?: number;
    polyPlies2?: number;
    cottonCount2?: number;
    cottonPlies2?: number;
  }
): string {
  const composition = options?.composition ?? 'poly_cotton';
  if (composition === 'poly_poly') {
    const d1 = Math.max(0, Number(polyDenier) || 0);
    const d2 = Math.max(0, Number(options?.polyDenier2) || 0);
    const p1 = Math.max(1, Math.round(Number(polyPlies) || 1));
    const p2 = Math.max(1, Math.round(Number(options?.polyPlies2) || 1));
    const part1 = p1 > 1 ? `${p1}×${d1}D` : `${d1}D`;
    const part2 = p2 > 1 ? `${p2}×${d2}D` : `${d2}D`;
    return `${part1} / ${part2}`;
  }
  if (composition === 'cotton_cotton') {
    const c1 = Math.max(0, Number(cottonCount) || 0);
    const c2 = Math.max(0, Number(options?.cottonCount2) || 0);
    const p1 = Math.max(1, Math.round(Number(cottonPlies) || 1));
    const p2 = Math.max(1, Math.round(Number(options?.cottonPlies2) || 1));
    const part1 = p1 > 1 ? `${p1}×${c1}s` : `${c1}s`;
    const part2 = p2 > 1 ? `${p2}×${c2}s` : `${c2}s`;
    return `${part1} / ${part2}`;
  }
  const c = Math.max(0, Number(cottonCount) || 0);
  const d = Math.max(0, Number(polyDenier) || 0);
  const cp = Math.max(1, Math.round(Number(cottonPlies) || 1));
  const dp = Math.max(1, Math.round(Number(polyPlies) || 1));
  const countPart = cp > 1 ? `${cp}×${c}s` : `${c}s`;
  const denierPart = dp > 1 ? `${dp}×${d}D` : `${d}D`;
  return `${countPart} / ${denierPart}`;
}

export interface PartyAvailableStock {
  openingTotalKg: number;
  approvedReceiveKg: number;
  approvedReturnKg: number;
  approvedDispatchKg: number;
  availableTotalKg: number;
  availablePolyKg: number;
  availableCottonKg: number;
  pendingDispatchTotalKg: number;
  effectiveAvailableKg: number;
}

/**
 * Computes a party's current available inward raw-material stock across all approved entries
 * (Opening + Approved Receive - Approved Return - Approved Dispatch), plus pending dispatches.
 */
export function getPartyAvailableInwardStock(
  party: Party,
  entries: YarnEntry[],
  excludeEntryId?: string
): PartyAvailableStock {
  // Opening/Closing stock is strictly entry-driven (never a fixed party field)
  const openingTotalKg = 0;

  let approvedReceiveKg = 0;
  let approvedReturnKg = 0;
  let approvedDispatchKg = 0;
  let availPoly = 0;
  let availCotton = 0;
  let pendingDispatchTotalKg = 0;

  for (const entry of entries) {
    if (entry.partyId !== party.id) continue;
    if (excludeEntryId && entry.id === excludeEntryId) continue;

    if (entry.status === 'approved') {
      if (entry.entryType === 'receive') {
        approvedReceiveKg += entry.netWeightKg;
        availPoly += entry.polyWeightKg;
        availCotton += entry.cottonWeightKg;
      } else if (entry.entryType === 'return') {
        approvedReturnKg += entry.netWeightKg;
        availPoly -= entry.polyWeightKg;
        availCotton -= entry.cottonWeightKg;
      } else if (entry.entryType === 'dispatch') {
        approvedDispatchKg += entry.netWeightKg;
        availPoly -= entry.polyWeightKg;
        availCotton -= entry.cottonWeightKg;
      }
    } else if (entry.status === 'pending' && entry.entryType === 'dispatch') {
      pendingDispatchTotalKg += entry.netWeightKg;
    }
  }

  const availableTotalKg = round2(openingTotalKg + approvedReceiveKg - approvedReturnKg - approvedDispatchKg);
  const roundedPending = round2(pendingDispatchTotalKg);
  const effectiveAvailableKg = round2(availableTotalKg - roundedPending);

  return {
    openingTotalKg,
    approvedReceiveKg: round2(approvedReceiveKg),
    approvedReturnKg: round2(approvedReturnKg),
    approvedDispatchKg: round2(approvedDispatchKg),
    availableTotalKg,
    availablePolyKg: round2(availPoly),
    availableCottonKg: round2(availCotton),
    pendingDispatchTotalKg: roundedPending,
    effectiveAvailableKg,
  };
}

export interface SpecStockBucket {
  specValue: number; // Denier (for polyester) or Count Ne (for cotton)
  approvedKg: number;
  pendingDispatchKg: number;
  effectiveAvailableKg: number;
}

export interface PartySpecStockSummary {
  total: PartyAvailableStock;
  polyByDenier: SpecStockBucket[];
  cottonByCount: SpecStockBucket[];
  selectedPoly: SpecStockBucket;
  selectedPoly2: SpecStockBucket;
  selectedCotton: SpecStockBucket;
  selectedCotton2: SpecStockBucket;
}

/**
 * Computes individual Polyester stock grouped by Denier and individual Cotton stock grouped by Count (Ne)
 * for a given party. Supports single-spec, Poly+Cotton, Poly+Poly (same or distinct Deniers),
 * and Cotton+Cotton (same or distinct Counts).
 */
export function getPartyStockByDenierAndCount(
  party: Party,
  entries: YarnEntry[],
  options?: {
    polyDenier?: number;
    polyDenier2?: number;
    cottonCount?: number;
    cottonCount2?: number;
    excludeEntryId?: string;
  }
): PartySpecStockSummary {
  const total = getPartyAvailableInwardStock(party, entries, options?.excludeEntryId);
  const targetPolyD = round2(Math.max(0, Number(options?.polyDenier) || 0));
  const targetPolyD2 = round2(Math.max(0, Number(options?.polyDenier2) || 0));
  const targetCottonNe = round2(Math.max(0, Number(options?.cottonCount) || 0));
  const targetCottonNe2 = round2(Math.max(0, Number(options?.cottonCount2) || 0));

  const polyApprovedMap = new Map<number, number>();
  const polyReceiveMap = new Map<number, number>();
  const polyPendingMap = new Map<number, number>();

  const cottonApprovedMap = new Map<number, number>();
  const cottonReceiveMap = new Map<number, number>();
  const cottonPendingMap = new Map<number, number>();

  const applySpecDelta = (
    map: Map<number, number>,
    spec: number,
    deltaKg: number,
    receiveMap?: Map<number, number>
  ) => {
    if (spec <= 0 || Math.abs(deltaKg) < 0.0001) return;
    map.set(spec, round2((map.get(spec) ?? 0) + deltaKg));
    if (receiveMap && deltaKg > 0) {
      receiveMap.set(spec, round2((receiveMap.get(spec) ?? 0) + deltaKg));
    }
  };

  for (const entry of entries) {
    if (entry.partyId !== party.id) continue;
    if (options?.excludeEntryId && entry.id === options.excludeEntryId) continue;

    const pD = round2(Math.max(0, Number(entry.polyDenier) || 0));
    const pD2 = round2(Math.max(0, Number(entry.polyDenier2) || 0));
    const cNe = round2(Math.max(0, Number(entry.cottonCount) || 0));
    const cNe2 = round2(Math.max(0, Number(entry.cottonCount2) || 0));

    const hasSecondPoly = pD2 > 0 && (Number(entry.polyWeight2Kg) || 0) > 0;
    const polyW2 = hasSecondPoly ? round2(Math.min(entry.polyWeightKg, Number(entry.polyWeight2Kg) || 0)) : 0;
    const polyW1 = round2(Math.max(0, entry.polyWeightKg - polyW2));

    const hasSecondCotton = cNe2 > 0 && (Number(entry.cottonWeight2Kg) || 0) > 0;
    const cottonW2 = hasSecondCotton ? round2(Math.min(entry.cottonWeightKg, Number(entry.cottonWeight2Kg) || 0)) : 0;
    const cottonW1 = round2(Math.max(0, entry.cottonWeightKg - cottonW2));

    if (entry.status === 'approved') {
      const sign = entry.entryType === 'receive' ? 1 : -1;
      const polyRecv = entry.entryType === 'receive' ? polyReceiveMap : undefined;
      const cottonRecv = entry.entryType === 'receive' ? cottonReceiveMap : undefined;
      applySpecDelta(polyApprovedMap, pD, sign * polyW1, polyRecv);
      if (hasSecondPoly) applySpecDelta(polyApprovedMap, pD2, sign * polyW2, polyRecv);
      applySpecDelta(cottonApprovedMap, cNe, sign * cottonW1, cottonRecv);
      if (hasSecondCotton) applySpecDelta(cottonApprovedMap, cNe2, sign * cottonW2, cottonRecv);
    } else if (entry.status === 'pending' && entry.entryType === 'dispatch') {
      applySpecDelta(polyPendingMap, pD, polyW1);
      if (hasSecondPoly) applySpecDelta(polyPendingMap, pD2, polyW2);
      applySpecDelta(cottonPendingMap, cNe, cottonW1);
      if (hasSecondCotton) applySpecDelta(cottonPendingMap, cNe2, cottonW2);
    }
  }

  // Attribute opening stock once (deficit-first, then primary inward spec) so opening stock
  // never creates phantom positive stock on one Denier/Count when another spec consumed it.
  const applyOpeningStock = (
    approvedMap: Map<number, number>,
    receiveMap: Map<number, number>,
    openingKg: number,
    targetSpec: number
  ) => {
    if (openingKg === 0) return;
    let remaining = openingKg;

    if (remaining > 0) {
      const negativeEntries = [...approvedMap.entries()].filter(([, val]) => val < 0);
      const totalDeficit = round2(negativeEntries.reduce((acc, [, val]) => acc + -val, 0));

      if (totalDeficit > 0) {
        if (remaining >= totalDeficit) {
          for (const [spec] of negativeEntries) {
            approvedMap.set(spec, 0);
          }
          remaining = round2(remaining - totalDeficit);
        } else {
          // Distribute opening stock proportionally across deficits so sum stays exact
          let allocated = 0;
          negativeEntries.forEach(([spec, val], idx) => {
            const share =
              idx === negativeEntries.length - 1
                ? round2(remaining - allocated)
                : round2((remaining * -val) / totalDeficit);
            allocated = round2(allocated + share);
            approvedMap.set(spec, round2(val + share));
          });
          remaining = 0;
        }
      }
    }

    if (remaining !== 0) {
      let primarySpec = 0;
      if (receiveMap.size > 0) {
        primarySpec = [...receiveMap.entries()].sort((a, b) => b[1] - a[1])[0][0];
      } else if (approvedMap.size > 0) {
        primarySpec = [...approvedMap.keys()][0];
      } else if (targetSpec > 0) {
        primarySpec = targetSpec;
      }
      if (primarySpec > 0) {
        approvedMap.set(primarySpec, round2((approvedMap.get(primarySpec) ?? 0) + remaining));
      }
    }
  };

  // Opening stock is strictly entry-driven (no fixed party opening stock allocation)
  applyOpeningStock(polyApprovedMap, polyReceiveMap, 0, targetPolyD);
  applyOpeningStock(cottonApprovedMap, cottonReceiveMap, 0, targetCottonNe);

  const totalPolyPending = round2([...polyPendingMap.values()].reduce((acc, v) => acc + v, 0));
  const totalCottonPending = round2([...cottonPendingMap.values()].reduce((acc, v) => acc + v, 0));
  const partyApprovedPolyCap = Math.max(0, total.availablePolyKg);
  const partyEffectivePolyCap = Math.max(0, round2(total.availablePolyKg - totalPolyPending));
  const partyApprovedCottonCap = Math.max(0, total.availableCottonKg);
  const partyEffectiveCottonCap = Math.max(0, round2(total.availableCottonKg - totalCottonPending));

  const buildBuckets = (
    approvedMap: Map<number, number>,
    pendingMap: Map<number, number>,
    approvedFiberCap: number,
    effectiveFiberCap: number
  ): SpecStockBucket[] => {
    const keys = new Set<number>([...approvedMap.keys(), ...pendingMap.keys()]);
    return [...keys]
      .filter((k) => k > 0)
      .sort((a, b) => a - b)
      .map((specValue) => {
        const rawApproved = round2(approvedMap.get(specValue) ?? 0);
        const pendingDispatchKg = round2(pendingMap.get(specValue) ?? 0);
        const rawEffective = round2(rawApproved - pendingDispatchKg);
        return {
          specValue,
          approvedKg: rawApproved > 0 ? round2(Math.min(rawApproved, approvedFiberCap)) : rawApproved,
          pendingDispatchKg,
          effectiveAvailableKg:
            rawEffective > 0 ? round2(Math.min(rawEffective, effectiveFiberCap)) : rawEffective,
        };
      });
  };

  const polyByDenier = buildBuckets(
    polyApprovedMap,
    polyPendingMap,
    partyApprovedPolyCap,
    partyEffectivePolyCap
  );
  const cottonByCount = buildBuckets(
    cottonApprovedMap,
    cottonPendingMap,
    partyApprovedCottonCap,
    partyEffectiveCottonCap
  );

  const findBucket = (buckets: SpecStockBucket[], specValue: number): SpecStockBucket =>
    buckets.find((b) => Math.abs(b.specValue - specValue) < 0.01) ?? {
      specValue,
      approvedKg: 0,
      pendingDispatchKg: 0,
      effectiveAvailableKg: 0,
    };

  const selectedPoly = findBucket(polyByDenier, targetPolyD);
  const selectedPoly2 = findBucket(polyByDenier, targetPolyD2);
  const selectedCotton = findBucket(cottonByCount, targetCottonNe);
  const selectedCotton2 = findBucket(cottonByCount, targetCottonNe2);

  return {
    total,
    polyByDenier,
    cottonByCount,
    selectedPoly,
    selectedPoly2,
    selectedCotton,
    selectedCotton2,
  };
}

export interface DispatchStockValidation {
  allowed: boolean;
  polyAllowed: boolean;
  cottonAllowed: boolean;
  shortPolySpecs: number[];
  shortCottonSpecs: number[];
  stock: PartyAvailableStock;
  specStock: PartySpecStockSummary;
  messageEn: string;
  messageHi: string;
}

/**
 * Validates that a dispatch entry does not exceed:
 * 1. Individual Polyester stock for each specified Denier (1 or 2 Deniers for Poly+Poly)
 * 2. Individual Cotton stock for each specified Count Ne (1 or 2 Counts for Cotton+Cotton)
 * 3. Total party available inward stock
 * When `includePendingDispatches` is true (entry creation), pending dispatches also reserve stock.
 * When false (approver verification), checks strictly against approved inward balances.
 */
export function validateDispatchAgainstInward(
  party: Party,
  entries: YarnEntry[],
  dispatchWeightKg: number,
  options?: {
    excludeEntryId?: string;
    includePendingDispatches?: boolean;
    polyDenier?: number;
    polyWeightKg?: number;
    polyDenier2?: number;
    polyWeight2Kg?: number;
    cottonCount?: number;
    cottonWeightKg?: number;
    cottonCount2?: number;
    cottonWeight2Kg?: number;
  }
): DispatchStockValidation {
  const specStock = getPartyStockByDenierAndCount(party, entries, {
    polyDenier: options?.polyDenier,
    polyDenier2: options?.polyDenier2,
    cottonCount: options?.cottonCount,
    cottonCount2: options?.cottonCount2,
    excludeEntryId: options?.excludeEntryId,
  });
  const stock = specStock.total;
  const includePending = options?.includePendingDispatches ?? true;

  const reqKg = round2(Math.max(0, Number(dispatchWeightKg) || 0));
  const polyD = round2(Math.max(0, Number(options?.polyDenier) || 0));
  const reqPolyKg = round2(Math.max(0, Number(options?.polyWeightKg) || 0));
  const polyD2 = round2(Math.max(0, Number(options?.polyDenier2) || 0));
  const reqPoly2Kg = round2(Math.max(0, Number(options?.polyWeight2Kg) || 0));
  const cottonNe = round2(Math.max(0, Number(options?.cottonCount) || 0));
  const reqCottonKg = round2(Math.max(0, Number(options?.cottonWeightKg) || 0));
  const cottonNe2 = round2(Math.max(0, Number(options?.cottonCount2) || 0));
  const reqCotton2Kg = round2(Math.max(0, Number(options?.cottonWeight2Kg) || 0));

  const issuesEn: string[] = [];
  const issuesHi: string[] = [];
  const shortPolySpecs: number[] = [];
  const shortCottonSpecs: number[] = [];
  let polyAllowed = true;
  let cottonAllowed = true;

  // Aggregate required Polyester weight per Denier (merges automatically when polyD === polyD2)
  const reqPolyByDenier = new Map<number, number>();
  if (polyD2 > 0 && reqPoly2Kg > 0) {
    const clampedW2 = round2(Math.min(reqPolyKg, reqPoly2Kg));
    const w1 = round2(Math.max(0, reqPolyKg - clampedW2));
    if (polyD > 0 && w1 > 0) reqPolyByDenier.set(polyD, round2((reqPolyByDenier.get(polyD) ?? 0) + w1));
    if (clampedW2 > 0) reqPolyByDenier.set(polyD2, round2((reqPolyByDenier.get(polyD2) ?? 0) + clampedW2));
  } else if (polyD > 0 && reqPolyKg > 0) {
    reqPolyByDenier.set(polyD, reqPolyKg);
  }

  for (const [denier, neededKg] of reqPolyByDenier.entries()) {
    const bucket = specStock.polyByDenier.find((b) => Math.abs(b.specValue - denier) < 0.01) ?? {
      specValue: denier,
      approvedKg: 0,
      pendingDispatchKg: 0,
      effectiveAvailableKg: 0,
    };
    if (neededKg > Math.max(0, bucket.approvedKg) + 0.001) {
      polyAllowed = false;
      shortPolySpecs.push(denier);
      issuesEn.push(
        `Polyester ${denier}D: required ${formatIndianNumber(neededKg, 2)} kg, available ${formatIndianNumber(bucket.approvedKg, 2)} kg`
      );
      issuesHi.push(
        `पॉलिएस्टर ${denier}D: आवश्यक ${formatIndianNumber(neededKg, 2)} kg, उपलब्ध ${formatIndianNumber(bucket.approvedKg, 2)} kg`
      );
    } else if (includePending && neededKg > Math.max(0, bucket.effectiveAvailableKg) + 0.001) {
      polyAllowed = false;
      shortPolySpecs.push(denier);
      issuesEn.push(
        `Polyester ${denier}D: required ${formatIndianNumber(neededKg, 2)} kg, remaining ${formatIndianNumber(bucket.effectiveAvailableKg, 2)} kg (pending dispatch: ${formatIndianNumber(bucket.pendingDispatchKg, 2)} kg)`
      );
      issuesHi.push(
        `पॉलिएस्टर ${denier}D: आवश्यक ${formatIndianNumber(neededKg, 2)} kg, शेष ${formatIndianNumber(bucket.effectiveAvailableKg, 2)} kg (लंबित डिस्पैच: ${formatIndianNumber(bucket.pendingDispatchKg, 2)} kg)`
      );
    }
  }

  // Aggregate required Cotton weight per Count Ne (merges automatically when cottonNe === cottonNe2)
  const reqCottonByCount = new Map<number, number>();
  if (cottonNe2 > 0 && reqCotton2Kg > 0) {
    const clampedW2 = round2(Math.min(reqCottonKg, reqCotton2Kg));
    const w1 = round2(Math.max(0, reqCottonKg - clampedW2));
    if (cottonNe > 0 && w1 > 0) reqCottonByCount.set(cottonNe, round2((reqCottonByCount.get(cottonNe) ?? 0) + w1));
    if (clampedW2 > 0) reqCottonByCount.set(cottonNe2, round2((reqCottonByCount.get(cottonNe2) ?? 0) + clampedW2));
  } else if (cottonNe > 0 && reqCottonKg > 0) {
    reqCottonByCount.set(cottonNe, reqCottonKg);
  }

  for (const [countNe, neededKg] of reqCottonByCount.entries()) {
    const bucket = specStock.cottonByCount.find((b) => Math.abs(b.specValue - countNe) < 0.01) ?? {
      specValue: countNe,
      approvedKg: 0,
      pendingDispatchKg: 0,
      effectiveAvailableKg: 0,
    };
    if (neededKg > Math.max(0, bucket.approvedKg) + 0.001) {
      cottonAllowed = false;
      shortCottonSpecs.push(countNe);
      issuesEn.push(
        `Cotton ${countNe}s: required ${formatIndianNumber(neededKg, 2)} kg, available ${formatIndianNumber(bucket.approvedKg, 2)} kg`
      );
      issuesHi.push(
        `कॉटन ${countNe}s: आवश्यक ${formatIndianNumber(neededKg, 2)} kg, उपलब्ध ${formatIndianNumber(bucket.approvedKg, 2)} kg`
      );
    } else if (includePending && neededKg > Math.max(0, bucket.effectiveAvailableKg) + 0.001) {
      cottonAllowed = false;
      shortCottonSpecs.push(countNe);
      issuesEn.push(
        `Cotton ${countNe}s: required ${formatIndianNumber(neededKg, 2)} kg, remaining ${formatIndianNumber(bucket.effectiveAvailableKg, 2)} kg (pending dispatch: ${formatIndianNumber(bucket.pendingDispatchKg, 2)} kg)`
      );
      issuesHi.push(
        `कॉटन ${countNe}s: आवश्यक ${formatIndianNumber(neededKg, 2)} kg, शेष ${formatIndianNumber(bucket.effectiveAvailableKg, 2)} kg (लंबित डिस्पैच: ${formatIndianNumber(bucket.pendingDispatchKg, 2)} kg)`
      );
    }
  }

  if (issuesEn.length > 0) {
    return {
      allowed: false,
      polyAllowed,
      cottonAllowed,
      shortPolySpecs,
      shortCottonSpecs,
      stock,
      specStock,
      messageEn: `Insufficient raw yarn stock for ${party.name} — ${issuesEn.join('; ')}.`,
      messageHi: `${party.name} के लिए कच्चा यार्न स्टॉक अपर्याप्त है — ${issuesHi.join('; ')}।`,
    };
  }

  // 3. Fallback total inward balance guard
  const approvedLimitKg = Math.max(0, stock.availableTotalKg);
  const effectiveLimitKg = Math.max(0, stock.effectiveAvailableKg);

  if (reqKg > approvedLimitKg + 0.001) {
    return {
      allowed: false,
      polyAllowed,
      cottonAllowed,
      shortPolySpecs,
      shortCottonSpecs,
      stock,
      specStock,
      messageEn: `Dispatch weight (${formatIndianNumber(reqKg, 2)} kg) cannot be more than available inward stock (${formatIndianNumber(stock.availableTotalKg, 2)} kg) for ${party.name}.`,
      messageHi: `${party.name} के लिए डिस्पैच वजन (${formatIndianNumber(reqKg, 2)} kg) उपलब्ध आवक स्टॉक (${formatIndianNumber(stock.availableTotalKg, 2)} kg) से अधिक नहीं हो सकता।`,
    };
  }

  if (includePending && reqKg > effectiveLimitKg + 0.001) {
    return {
      allowed: false,
      polyAllowed,
      cottonAllowed,
      shortPolySpecs,
      shortCottonSpecs,
      stock,
      specStock,
      messageEn: `Dispatch weight (${formatIndianNumber(reqKg, 2)} kg) exceeds remaining inward stock (${formatIndianNumber(stock.effectiveAvailableKg, 2)} kg) for ${party.name} after accounting for ${formatIndianNumber(stock.pendingDispatchTotalKg, 2)} kg already pending dispatch approval.`,
      messageHi: `${party.name} के लिए डिस्पैच वजन (${formatIndianNumber(reqKg, 2)} kg) शेष उपलब्ध आवक स्टॉक (${formatIndianNumber(stock.effectiveAvailableKg, 2)} kg) से अधिक है (लंबित डिस्पैच: ${formatIndianNumber(stock.pendingDispatchTotalKg, 2)} kg)।`,
    };
  }

  return {
    allowed: true,
    polyAllowed: true,
    cottonAllowed: true,
    shortPolySpecs: [],
    shortCottonSpecs: [],
    stock,
    specStock,
    messageEn: '',
    messageHi: '',
  };
}

export interface DuplicateCandidate {
  partyId: string;
  entryType: EntryType;
  entryDate: string;
  challanNo: string;
  barcode?: string;
  materialType: MaterialType;
  polyDenier: number;
  polyDenier2?: number;
  cottonCount: number;
  cottonCount2?: number;
  netWeightKg: number;
}

export interface DuplicateMatch {
  matchedEntryId: string;
  matchedChallanNo: string;
  matchedDate: string;
  matchedWeightKg: number;
  matchReason: 'challan' | 'barcode' | 'exact_data';
  remarkEn: string;
  remarkHi: string;
}

/**
 * Detects potential duplicate yarn entries by comparing against existing non-rejected records:
 * 1. Exact Challan match (same party and challan number, across inward/return/dispatch)
 * 2. Exact Barcode match (when a non-empty barcode is provided)
 * 3. Exact Data match (same party, date, material, denier/count, and net weight)
 */
export function findDuplicateEntry(
  candidate: DuplicateCandidate,
  existingEntries: YarnEntry[],
  excludeEntryId?: string
): DuplicateMatch | null {
  const normChallan = candidate.challanNo.trim().toUpperCase();
  const normBarcode = (candidate.barcode ?? '').trim().toUpperCase();
  const candWeight = round2(candidate.netWeightKg);

  for (const existing of existingEntries) {
    if (existing.status === 'rejected') continue;
    if (excludeEntryId && existing.id === excludeEntryId) continue;

    const existingTypeLabel = existing.entryType.toUpperCase();

    // 1. Same party + same challan number (even across receive/return/dispatch)
    if (
      normChallan.length > 0 &&
      existing.partyId === candidate.partyId &&
      existing.challanNo.trim().toUpperCase() === normChallan
    ) {
      return {
        matchedEntryId: existing.id,
        matchedChallanNo: existing.challanNo,
        matchedDate: existing.entryDate,
        matchedWeightKg: existing.netWeightKg,
        matchReason: 'challan',
        remarkEn: `Duplicate Remark: Challan "${existing.challanNo}" already exists for ${existing.partyName} (${existingTypeLabel}, ${existing.entryDate}, ${formatIndianNumber(existing.netWeightKg, 2)} kg). Requires Approver confirmation.`,
        remarkHi: `डुप्लीकेट टिप्पणी: ${existing.partyName} के लिए चालान "${existing.challanNo}" (${existingTypeLabel}, ${existing.entryDate}, ${formatIndianNumber(existing.netWeightKg, 2)} kg) पहले से दर्ज है। स्वीकृतकर्ता की पुष्टि आवश्यक है।`,
      };
    }

    // 2. Non-empty barcode already used
    if (
      normBarcode.length > 0 &&
      existing.barcode.trim().length > 0 &&
      existing.barcode.trim().toUpperCase() === normBarcode
    ) {
      return {
        matchedEntryId: existing.id,
        matchedChallanNo: existing.challanNo,
        matchedDate: existing.entryDate,
        matchedWeightKg: existing.netWeightKg,
        matchReason: 'barcode',
        remarkEn: `Duplicate Remark: Barcode "${existing.barcode}" already exists on ${existing.challanNo} (${existing.partyName}, ${existingTypeLabel}, ${existing.entryDate}). Requires Approver confirmation.`,
        remarkHi: `डुप्लीकेट टिप्पणी: बारकोड "${existing.barcode}" पहले से ${existing.challanNo} (${existing.partyName}, ${existingTypeLabel}, ${existing.entryDate}) में दर्ज है। स्वीकृतकर्ता की पुष्टि आवश्यक है।`,
      };
    }

    // 3. Same party + date + material + weight + yarn spec (even across entry types)
    if (
      candWeight > 0 &&
      existing.partyId === candidate.partyId &&
      existing.entryDate === candidate.entryDate &&
      existing.materialType === candidate.materialType &&
      Math.abs(existing.netWeightKg - candWeight) < 0.01 &&
      Math.abs(existing.polyDenier - candidate.polyDenier) < 0.01 &&
      Math.abs((existing.polyDenier2 ?? 0) - (candidate.polyDenier2 ?? 0)) < 0.01 &&
      Math.abs(existing.cottonCount - candidate.cottonCount) < 0.01 &&
      Math.abs((existing.cottonCount2 ?? 0) - (candidate.cottonCount2 ?? 0)) < 0.01
    ) {
      return {
        matchedEntryId: existing.id,
        matchedChallanNo: existing.challanNo,
        matchedDate: existing.entryDate,
        matchedWeightKg: existing.netWeightKg,
        matchReason: 'exact_data',
        remarkEn: `Duplicate Remark: Matches existing ${existingTypeLabel} entry ${existing.challanNo} for ${existing.partyName} (${existing.entryDate}, ${formatIndianNumber(existing.netWeightKg, 2)} kg). Requires Approver confirmation.`,
        remarkHi: `डुप्लीकेट टिप्पणी: यह डेटा ${existing.partyName} की मौजूदा ${existingTypeLabel} एंट्री ${existing.challanNo} (${existing.entryDate}, ${formatIndianNumber(existing.netWeightKg, 2)} kg) से मेल खाता है। स्वीकृतकर्ता की पुष्टि आवश्यक है।`,
      };
    }
  }

  return null;
}

/**
 * Sorts parties so the party with the latest transaction/activity always rises to the top
 * of searchable dropdowns (Requirement 3).
 */
export function sortPartiesByRecency(parties: Party[], entries: YarnEntry[]): Party[] {
  const latestByParty = new Map<string, number>();

  for (const p of parties) {
    latestByParty.set(p.id, p.lastActivityMs || 0);
  }

  for (const entry of entries) {
    const prev = latestByParty.get(entry.partyId) ?? 0;
    const entryTs = entry.updatedAtMs || entry.createdAtMs || 0;
    if (entryTs > prev) {
      latestByParty.set(entry.partyId, entryTs);
    }
  }

  return [...parties].sort((a, b) => {
    const diff = (latestByParty.get(b.id) ?? 0) - (latestByParty.get(a.id) ?? 0);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name);
  });
}

export const COMPLETED_RECONCILIATION_HIDE_DAYS = 30;

export interface PartyDeliveryCompletionStatus {
  isDeliveryCompleted: boolean;
  completedDate: string | null;
  daysSinceCompletion: number | null;
  daysRemainingUntilHide: number | null;
  hiddenInReconciliationAfterOneMonth: boolean;
  balanceTotalKg: number;
  balancePolyKg: number;
  balanceCottonKg: number;
  hasPendingEntries: boolean;
}

/**
 * Evaluates whether a party has completed all deliveries (zero approved balance across
 * Polyester, Cotton, and Total, with no pending entries and at least one completed outward/return
 * movement or explicit deliveryCompletedDate) and whether >= 30 days (1 month) have elapsed
 * since completion so it should be hidden from the Reconciliation tab.
 */
export function getPartyDeliveryCompletionStatus(
  party: Party,
  entries: YarnEntry[],
  referenceDateIso: string
): PartyDeliveryCompletionStatus {
  const stock = getPartyAvailableInwardStock(party, entries);
  let hasPendingEntries = false;
  let hasDeliveryOrReturn = false;
  let latestApprovedDate = '';

  for (const entry of entries) {
    if (entry.partyId !== party.id) continue;
    if (entry.status === 'pending') {
      hasPendingEntries = true;
    } else if (entry.status === 'approved') {
      if (entry.entryType === 'dispatch' || entry.entryType === 'return') {
        hasDeliveryOrReturn = true;
      }
      if (!latestApprovedDate || entry.entryDate > latestApprovedDate) {
        latestApprovedDate = entry.entryDate;
      }
    }
  }

  const zeroBalance =
    Math.abs(stock.availableTotalKg) < 0.01 &&
    Math.abs(stock.availablePolyKg) < 0.01 &&
    Math.abs(stock.availableCottonKg) < 0.01;

  const isDeliveryCompleted =
    zeroBalance && !hasPendingEntries && (hasDeliveryOrReturn || Boolean(party.deliveryCompletedDate));

  let completedDate: string | null = null;
  if (isDeliveryCompleted) {
    if (party.deliveryCompletedDate && (!latestApprovedDate || party.deliveryCompletedDate >= latestApprovedDate)) {
      completedDate = party.deliveryCompletedDate;
    } else if (latestApprovedDate) {
      completedDate = latestApprovedDate;
    }
  }

  let daysSinceCompletion: number | null = null;
  let daysRemainingUntilHide: number | null = null;
  let hiddenInReconciliationAfterOneMonth = false;

  if (isDeliveryCompleted && completedDate) {
    const refMs = Date.parse(`${referenceDateIso}T00:00:00Z`);
    const compMs = Date.parse(`${completedDate}T00:00:00Z`);
    if (Number.isFinite(refMs) && Number.isFinite(compMs)) {
      daysSinceCompletion = Math.floor((refMs - compMs) / (1000 * 60 * 60 * 24));
      daysRemainingUntilHide = Math.max(0, COMPLETED_RECONCILIATION_HIDE_DAYS - daysSinceCompletion);
      hiddenInReconciliationAfterOneMonth = daysSinceCompletion >= COMPLETED_RECONCILIATION_HIDE_DAYS;
    }
  }

  return {
    isDeliveryCompleted,
    completedDate,
    daysSinceCompletion,
    daysRemainingUntilHide,
    hiddenInReconciliationAfterOneMonth,
    balanceTotalKg: stock.availableTotalKg,
    balancePolyKg: stock.availablePolyKg,
    balanceCottonKg: stock.availableCottonKg,
    hasPendingEntries,
  };
}

/** Excludes any party hidden via Admin Veto Power from general app views. */
export function getVisibleParties(parties: Party[]): Party[] {
  return parties.filter((p) => !p.vetoHidden);
}

/** Excludes entries belonging to Veto-Hidden parties from general app views. */
export function getVisibleEntries(entries: YarnEntry[], parties: Party[]): YarnEntry[] {
  const hiddenIds = new Set(parties.filter((p) => p.vetoHidden).map((p) => p.id));
  if (hiddenIds.size === 0) return entries;
  return entries.filter((e) => !hiddenIds.has(e.partyId));
}

/** Excludes bills belonging to Veto-Hidden parties from general app views. */
export function getVisibleBills(bills: MonthlyBill[], parties: Party[]): MonthlyBill[] {
  const hiddenIds = new Set(parties.filter((p) => p.vetoHidden).map((p) => p.id));
  if (hiddenIds.size === 0) return bills;
  return bills.filter((b) => !hiddenIds.has(b.partyId));
}

/**
 * Returns parties eligible to appear in the Reconciliation tab:
 * 1. Excludes parties hidden via Admin Veto Power (not shown anywhere).
 * 2. Excludes parties whose deliveries are all completed and >= 30 days (1 month) have elapsed.
 */
export function getReconciliationParties(
  parties: Party[],
  entries: YarnEntry[],
  referenceDateIso: string
): Party[] {
  return parties.filter((party) => {
    if (party.vetoHidden) return false;
    const completion = getPartyDeliveryCompletionStatus(party, entries, referenceDateIso);
    return !completion.hiddenInReconciliationAfterOneMonth;
  });
}

export interface PartyHideCheckResult {
  canHide: boolean;
  allDeliveryDone: boolean;
  polySettled: boolean;
  cottonSettled: boolean;
  totalSettled: boolean;
  noPendingEntries: boolean;
  balancePolyKg: number;
  balanceCottonKg: number;
  balanceTotalKg: number;
  pendingCount: number;
  messageEn: string;
  messageHi: string;
}

/**
 * Verifies whether all deliveries are completed for a party before allowing Party Hide.
 * Requires Polyester stock = 0, Cotton stock = 0, Total balance = 0, and 0 pending approval entries.
 */
export function checkPartyCanBeHidden(party: Party, entries: YarnEntry[]): PartyHideCheckResult {
  const stock = getPartyAvailableInwardStock(party, entries);
  const pendingCount = entries.filter((e) => e.partyId === party.id && e.status === 'pending').length;

  const polySettled = Math.abs(stock.availablePolyKg) < 0.01;
  const cottonSettled = Math.abs(stock.availableCottonKg) < 0.01;
  const totalSettled = Math.abs(stock.availableTotalKg) < 0.01;
  const noPendingEntries = pendingCount === 0;
  const allDeliveryDone = polySettled && cottonSettled && totalSettled && noPendingEntries;

  const issuesEn: string[] = [];
  const issuesHi: string[] = [];
  if (!polySettled) {
    issuesEn.push(`Polyester balance ${formatIndianNumber(stock.availablePolyKg, 2)} kg`);
    issuesHi.push(`पॉलिएस्टर शेष ${formatIndianNumber(stock.availablePolyKg, 2)} kg`);
  }
  if (!cottonSettled) {
    issuesEn.push(`Cotton balance ${formatIndianNumber(stock.availableCottonKg, 2)} kg`);
    issuesHi.push(`कॉटन शेष ${formatIndianNumber(stock.availableCottonKg, 2)} kg`);
  }
  if (!totalSettled && polySettled && cottonSettled) {
    issuesEn.push(`Total balance ${formatIndianNumber(stock.availableTotalKg, 2)} kg`);
    issuesHi.push(`कुल शेष ${formatIndianNumber(stock.availableTotalKg, 2)} kg`);
  }
  if (!noPendingEntries) {
    issuesEn.push(`${pendingCount} pending approval ${pendingCount === 1 ? 'entry' : 'entries'}`);
    issuesHi.push(`${pendingCount} लंबित स्वीकृति एंट्री`);
  }

  return {
    canHide: allDeliveryDone,
    allDeliveryDone,
    polySettled,
    cottonSettled,
    totalSettled,
    noPendingEntries,
    balancePolyKg: stock.availablePolyKg,
    balanceCottonKg: stock.availableCottonKg,
    balanceTotalKg: stock.availableTotalKg,
    pendingCount,
    messageEn: allDeliveryDone
      ? `All deliveries completed for ${party.name} (0.00 kg balance, 0 pending).`
      : `Cannot hide ${party.name}: all deliveries must be completed first (${issuesEn.join('; ')}).`,
    messageHi: allDeliveryDone
      ? `${party.name} की सभी डिलीवरी पूर्ण हैं (0.00 kg शेष, 0 लंबित)।`
      : `${party.name} को छिपाया नहीं जा सकता: पहले सभी डिलीवरी पूर्ण होनी चाहिए (${issuesHi.join('; ')})।`,
  };
}

/**
 * Searches entries by Challan Number (exact/prefix matches ranked first, case-insensitive).
 */
export function searchEntriesByChallan(entries: YarnEntry[], challanQuery: string): YarnEntry[] {
  const q = challanQuery.trim().toLowerCase();
  const sorted = [...entries].sort(
    (a, b) => b.entryDate.localeCompare(a.entryDate) || b.createdAtMs - a.createdAtMs
  );
  if (!q) return sorted;

  return sorted
    .filter(
      (entry) =>
        entry.challanNo.toLowerCase().includes(q) ||
        (entry.lotNo ?? '').toLowerCase().includes(q)
    )
    .sort((a, b) => {
      const aChallan = a.challanNo.toLowerCase();
      const bChallan = b.challanNo.toLowerCase();
      const aLot = (a.lotNo ?? '').toLowerCase();
      const bLot = (b.lotNo ?? '').toLowerCase();
      const aExact = aChallan === q || aLot === q ? 0 : aChallan.startsWith(q) || aLot.startsWith(q) ? 1 : 2;
      const bExact = bChallan === q || bLot === q ? 0 : bChallan.startsWith(q) || bLot.startsWith(q) ? 1 : 2;
      if (aExact !== bExact) return aExact - bExact;
      return b.entryDate.localeCompare(a.entryDate) || b.createdAtMs - a.createdAtMs;
    });
}

function getScopedWeight(entry: YarnEntry, scope: MaterialScope): number {
  if (scope === 'polyester') return entry.polyWeightKg;
  if (scope === 'cotton') return entry.cottonWeightKg;
  return entry.netWeightKg;
}

/**
 * Builds the dynamic date-window Reconciliation table:
 * - Opening Stock = automatically calculated from all approved entries strictly BEFORE fromDate
 *   (Receive - Return - Dispatch before fromDate). Never a fixed party entry.
 * - Receive = approved inward receives within [fromDate, toDate]
 * - Return = approved inward returns within [fromDate, toDate]
 * - Net Received = Opening Stock + Receive - Return
 * - Dispatch = approved outward dispatches within [fromDate, toDate], weighted by denier/count proportion
 * - Closing Stock (balanceStockKg) = Net Received - Dispatch (automatically becomes the next window's Opening Stock)
 *
 * CRITICAL: ONLY entries with status === 'approved' affect stock figures!
 */
export function buildReconciliation(
  parties: Party[],
  entries: YarnEntry[],
  fromDate: string,
  toDate: string,
  materialScope: MaterialScope = 'all'
): ReconciliationReport {
  const effectiveFrom = fromDate && toDate && fromDate > toDate ? toDate : fromDate;
  const effectiveTo = fromDate && toDate && fromDate > toDate ? fromDate : toDate;

  const rows: ReconciliationRow[] = parties.map((party, index) => {
    let priorBalance = 0;
    let receiveKg = 0;
    let returnKg = 0;
    let dispatchKg = 0;
    let polyDispatchKg = 0;
    let cottonDispatchKg = 0;
    let pendingEntriesCount = 0;

    for (const entry of entries) {
      if (entry.partyId !== party.id) continue;

      if (entry.status === 'pending') {
        if (entry.entryDate >= effectiveFrom && entry.entryDate <= effectiveTo) {
          pendingEntriesCount += 1;
        }
        continue;
      }

      if (entry.status !== 'approved') continue;

      const weight = getScopedWeight(entry, materialScope);

      if (entry.entryDate < effectiveFrom) {
        if (entry.entryType === 'receive') priorBalance += weight;
        else if (entry.entryType === 'return') priorBalance -= weight;
        else if (entry.entryType === 'dispatch') priorBalance -= weight;
      } else if (entry.entryDate >= effectiveFrom && entry.entryDate <= effectiveTo) {
        if (entry.entryType === 'receive') {
          receiveKg += weight;
        } else if (entry.entryType === 'return') {
          returnKg += weight;
        } else if (entry.entryType === 'dispatch') {
          dispatchKg += weight;
          polyDispatchKg += entry.polyWeightKg;
          cottonDispatchKg += entry.cottonWeightKg;
        }
      }
    }

    const openingStockKg = round2(priorBalance);
    const roundedReceive = round2(receiveKg);
    const roundedReturn = round2(returnKg);
    const netReceivedKg = round2(openingStockKg + roundedReceive - roundedReturn);
    const roundedDispatch = round2(dispatchKg);
    const balanceStockKg = round2(netReceivedKg - roundedDispatch);

    return {
      srNo: index + 1,
      partyId: party.id,
      partyName: party.name,
      phone: party.phone,
      openingStockKg,
      receiveKg: roundedReceive,
      returnKg: roundedReturn,
      netReceivedKg,
      dispatchKg: roundedDispatch,
      balanceStockKg,
      polyDispatchKg: round2(polyDispatchKg),
      cottonDispatchKg: round2(cottonDispatchKg),
      pendingEntriesCount,
    };
  });

  const totals = rows.reduce(
    (acc, row) => ({
      openingStockKg: round2(acc.openingStockKg + row.openingStockKg),
      receiveKg: round2(acc.receiveKg + row.receiveKg),
      returnKg: round2(acc.returnKg + row.returnKg),
      netReceivedKg: round2(acc.netReceivedKg + row.netReceivedKg),
      dispatchKg: round2(acc.dispatchKg + row.dispatchKg),
      balanceStockKg: round2(acc.balanceStockKg + row.balanceStockKg),
    }),
    {
      openingStockKg: 0,
      receiveKg: 0,
      returnKg: 0,
      netReceivedKg: 0,
      dispatchKg: 0,
      balanceStockKg: 0,
    }
  );

  return {
    fromDate: effectiveFrom,
    toDate: effectiveTo,
    materialScope,
    rows,
    totals,
  };
}

/**
 * Returns the combined Polyester + Cotton weight of an entry.
 * Explicitly sums polyWeightKg + cottonWeightKg (falling back to netWeightKg only if both are 0).
 */
export function getCombinedPolyCottonWeight(entry: YarnEntry): number {
  const poly = Number(entry.polyWeightKg) || 0;
  const cotton = Number(entry.cottonWeightKg) || 0;
  const combined = round2(poly + cotton);
  return combined > 0 ? combined : round2(Number(entry.netWeightKg) || 0);
}

/**
 * Builds the Party-wise Inward & Outward Summary for a given date window [fromDate, toDate]:
 * - Opening Balance (< fromDate): all approved entries strictly before fromDate
 * - Inward (within [fromDate, toDate]): approved Receive - approved Return
 * - Dispatch (within [fromDate, toDate]): combined Polyester + Cotton weight (polyWeightKg + cottonWeightKg)
 * - Closing Balance (<= toDate): Opening Balance + Inward - Dispatch
 *
 * CRITICAL: Only entries with status === 'approved' are counted.
 */
export function buildPartyInwardOutwardSummary(
  parties: Party[],
  entries: YarnEntry[],
  fromDate: string,
  toDate: string
): PartyInwardOutwardSummaryReport {
  const effectiveFrom = fromDate && toDate && fromDate > toDate ? toDate : fromDate;
  const effectiveTo = fromDate && toDate && fromDate > toDate ? fromDate : toDate;

  const rows: PartyInwardOutwardRow[] = parties.map((party, index) => {
    let openingBalance = 0;
    let openingPoly = 0;
    let openingCotton = 0;

    let inwardReceive = 0;
    let inwardReturn = 0;
    let inwardPoly = 0;
    let inwardCotton = 0;
    let inwardEntriesCount = 0;

    let dispatchPoly = 0;
    let dispatchCotton = 0;
    let dispatchCombined = 0;
    let dispatchEntriesCount = 0;

    for (const entry of entries) {
      if (entry.partyId !== party.id) continue;
      if (entry.status !== 'approved') continue;

      const poly = Number(entry.polyWeightKg) || 0;
      const cotton = Number(entry.cottonWeightKg) || 0;
      const combinedWeight = getCombinedPolyCottonWeight(entry);

      if (entry.entryDate < effectiveFrom) {
        if (entry.entryType === 'receive') {
          openingBalance += combinedWeight;
          openingPoly += poly;
          openingCotton += cotton;
        } else if (entry.entryType === 'return' || entry.entryType === 'dispatch') {
          openingBalance -= combinedWeight;
          openingPoly -= poly;
          openingCotton -= cotton;
        }
      } else if (entry.entryDate >= effectiveFrom && entry.entryDate <= effectiveTo) {
        if (entry.entryType === 'receive') {
          inwardReceive += combinedWeight;
          inwardPoly += poly;
          inwardCotton += cotton;
          inwardEntriesCount += 1;
        } else if (entry.entryType === 'return') {
          inwardReturn += combinedWeight;
          inwardPoly -= poly;
          inwardCotton -= cotton;
          inwardEntriesCount += 1;
        } else if (entry.entryType === 'dispatch') {
          dispatchPoly += poly;
          dispatchCotton += cotton;
          dispatchCombined += combinedWeight;
          dispatchEntriesCount += 1;
        }
      }
    }

    const openingBalanceKg = round2(openingBalance);
    const openingPolyKg = round2(openingPoly);
    const openingCottonKg = round2(openingCotton);
    const inwardReceiveKg = round2(inwardReceive);
    const inwardReturnKg = round2(inwardReturn);
    const inwardNetKg = round2(inwardReceiveKg - inwardReturnKg);
    const inwardPolyKg = round2(inwardPoly);
    const inwardCottonKg = round2(inwardCotton);
    const dispatchPolyKg = round2(dispatchPoly);
    const dispatchCottonKg = round2(dispatchCotton);
    const dispatchCombinedKg = round2(dispatchCombined);
    const closingBalanceKg = round2(openingBalanceKg + inwardNetKg - dispatchCombinedKg);
    const closingPolyKg = round2(openingPolyKg + inwardPolyKg - dispatchPolyKg);
    const closingCottonKg = round2(openingCottonKg + inwardCottonKg - dispatchCottonKg);

    return {
      srNo: index + 1,
      partyId: party.id,
      partyName: party.name,
      phone: party.phone,
      openingBalanceKg,
      openingPolyKg,
      openingCottonKg,
      inwardReceiveKg,
      inwardReturnKg,
      inwardNetKg,
      inwardPolyKg,
      inwardCottonKg,
      dispatchPolyKg,
      dispatchCottonKg,
      dispatchCombinedKg,
      closingBalanceKg,
      closingPolyKg,
      closingCottonKg,
      inwardEntriesCount,
      dispatchEntriesCount,
    };
  });

  const totals = rows.reduce(
    (acc, row) => ({
      openingBalanceKg: round2(acc.openingBalanceKg + row.openingBalanceKg),
      openingPolyKg: round2(acc.openingPolyKg + row.openingPolyKg),
      openingCottonKg: round2(acc.openingCottonKg + row.openingCottonKg),
      inwardReceiveKg: round2(acc.inwardReceiveKg + row.inwardReceiveKg),
      inwardReturnKg: round2(acc.inwardReturnKg + row.inwardReturnKg),
      inwardNetKg: round2(acc.inwardNetKg + row.inwardNetKg),
      inwardPolyKg: round2(acc.inwardPolyKg + row.inwardPolyKg),
      inwardCottonKg: round2(acc.inwardCottonKg + row.inwardCottonKg),
      dispatchPolyKg: round2(acc.dispatchPolyKg + row.dispatchPolyKg),
      dispatchCottonKg: round2(acc.dispatchCottonKg + row.dispatchCottonKg),
      dispatchCombinedKg: round2(acc.dispatchCombinedKg + row.dispatchCombinedKg),
      closingBalanceKg: round2(acc.closingBalanceKg + row.closingBalanceKg),
      closingPolyKg: round2(acc.closingPolyKg + row.closingPolyKg),
      closingCottonKg: round2(acc.closingCottonKg + row.closingCottonKg),
    }),
    {
      openingBalanceKg: 0,
      openingPolyKg: 0,
      openingCottonKg: 0,
      inwardReceiveKg: 0,
      inwardReturnKg: 0,
      inwardNetKg: 0,
      inwardPolyKg: 0,
      inwardCottonKg: 0,
      dispatchPolyKg: 0,
      dispatchCottonKg: 0,
      dispatchCombinedKg: 0,
      closingBalanceKg: 0,
      closingPolyKg: 0,
      closingCottonKg: 0,
    }
  );

  return {
    fromDate: effectiveFrom,
    toDate: effectiveTo,
    rows,
    totals,
  };
}

/**
 * Builds the chronological Party-wise Challan & Date-wise Entry Ledger for a selected date window:
 * - Starts from each party's automatic Opening Balance (< fromDate)
 * - Lists every approved entry within [fromDate, toDate] sorted by Date ascending, then Challan/timestamp
 * - Computes Dispatch explicitly as combined Polyester + Cotton weight (polyWeightKg + cottonWeightKg)
 * - Maintains each party's exact Running Balance after every challan (computed BEFORE optional search filter)
 */
export function buildPartyChallanLedger(
  parties: Party[],
  entries: YarnEntry[],
  fromDate: string,
  toDate: string,
  options?: { partyId?: string; challanQuery?: string; movementFilter?: 'all' | 'inward' | 'dispatch' }
): PartyChallanLedgerReport {
  const effectiveFrom = fromDate && toDate && fromDate > toDate ? toDate : fromDate;
  const effectiveTo = fromDate && toDate && fromDate > toDate ? fromDate : toDate;
  const selectedPartyId = options?.partyId && options.partyId !== 'all' ? options.partyId : 'all';

  const targetParties =
    selectedPartyId === 'all' ? parties : parties.filter((p) => p.id === selectedPartyId);
  const targetPartyMap = new Map<string, Party>();
  for (const p of targetParties) targetPartyMap.set(p.id, p);

  // 1. Initialize per-party opening balances strictly before effectiveFrom
  const trackerByParty = new Map<string, { balance: number; poly: number; cotton: number }>();
  for (const p of targetParties) {
    trackerByParty.set(p.id, { balance: 0, poly: 0, cotton: 0 });
  }

  const windowEntries: YarnEntry[] = [];

  for (const entry of entries) {
    if (entry.status !== 'approved') continue;
    if (!targetPartyMap.has(entry.partyId)) continue;

    if (entry.entryDate < effectiveFrom) {
      const tracker = trackerByParty.get(entry.partyId)!;
      const poly = Number(entry.polyWeightKg) || 0;
      const cotton = Number(entry.cottonWeightKg) || 0;
      const combined = getCombinedPolyCottonWeight(entry);
      if (entry.entryType === 'receive') {
        tracker.balance += combined;
        tracker.poly += poly;
        tracker.cotton += cotton;
      } else if (entry.entryType === 'return' || entry.entryType === 'dispatch') {
        tracker.balance -= combined;
        tracker.poly -= poly;
        tracker.cotton -= cotton;
      }
    } else if (entry.entryDate >= effectiveFrom && entry.entryDate <= effectiveTo) {
      windowEntries.push(entry);
    }
  }

  let openingBalanceKg = 0;
  let openingPolyKg = 0;
  let openingCottonKg = 0;
  for (const t of trackerByParty.values()) {
    openingBalanceKg += t.balance;
    openingPolyKg += t.poly;
    openingCottonKg += t.cotton;
  }
  openingBalanceKg = round2(openingBalanceKg);
  openingPolyKg = round2(openingPolyKg);
  openingCottonKg = round2(openingCottonKg);

  // 2. Sort approved window entries chronologically (Date asc -> createdAtMs asc -> Challan asc)
  windowEntries.sort(
    (a, b) =>
      a.entryDate.localeCompare(b.entryDate) ||
      a.createdAtMs - b.createdAtMs ||
      a.challanNo.localeCompare(b.challanNo)
  );

  let totalInwardPolyKg = 0;
  let totalInwardCottonKg = 0;
  let totalInwardKg = 0;
  let totalDispatchPolyKg = 0;
  let totalDispatchCottonKg = 0;
  let totalDispatchCombinedKg = 0;

  const allLedgerEntries: PartyChallanLedgerEntry[] = windowEntries.map((entry) => {
    const tracker = trackerByParty.get(entry.partyId)!;
    const poly = round2(Number(entry.polyWeightKg) || 0);
    const cotton = round2(Number(entry.cottonWeightKg) || 0);
    const combined = getCombinedPolyCottonWeight(entry);

    let inwardPolyKg = 0;
    let inwardCottonKg = 0;
    let inwardKg = 0;
    let dispatchCombinedKg = 0;

    if (entry.entryType === 'receive') {
      inwardPolyKg = poly;
      inwardCottonKg = cotton;
      inwardKg = combined;
      totalInwardPolyKg += poly;
      totalInwardCottonKg += cotton;
      totalInwardKg += combined;
      tracker.balance += combined;
      tracker.poly += poly;
      tracker.cotton += cotton;
    } else if (entry.entryType === 'return') {
      inwardPolyKg = round2(-poly);
      inwardCottonKg = round2(-cotton);
      inwardKg = round2(-combined);
      totalInwardPolyKg -= poly;
      totalInwardCottonKg -= cotton;
      totalInwardKg -= combined;
      tracker.balance -= combined;
      tracker.poly -= poly;
      tracker.cotton -= cotton;
    } else if (entry.entryType === 'dispatch') {
      dispatchCombinedKg = combined;
      totalDispatchPolyKg += poly;
      totalDispatchCottonKg += cotton;
      totalDispatchCombinedKg += combined;
      tracker.balance -= combined;
      tracker.poly -= poly;
      tracker.cotton -= cotton;
    }

    const partyName = targetPartyMap.get(entry.partyId)?.name ?? entry.partyName;

    return {
      entryId: entry.id,
      partyId: entry.partyId,
      partyName,
      entryDate: entry.entryDate,
      challanNo: entry.challanNo,
      lotNo: entry.lotNo,
      entryType: entry.entryType,
      materialType: entry.materialType,
      polyesterType: resolvePolyesterSubType(entry),
      productName: entry.productName,
      polyWeightKg: poly,
      cottonWeightKg: cotton,
      inwardPolyKg,
      inwardCottonKg,
      inwardKg,
      dispatchCombinedKg,
      runningBalanceKg: round2(tracker.balance),
      runningPolyKg: round2(tracker.poly),
      runningCottonKg: round2(tracker.cotton),
    };
  });

  let closingBalanceKg = 0;
  let closingPolyKg = 0;
  let closingCottonKg = 0;
  for (const t of trackerByParty.values()) {
    closingBalanceKg += t.balance;
    closingPolyKg += t.poly;
    closingCottonKg += t.cotton;
  }

  // 3. Apply optional search / movement filter AFTER computing true party-wise running balances
  const q = (options?.challanQuery ?? '').trim().toLowerCase();
  const moveFilter = options?.movementFilter ?? 'all';
  const filteredEntries = allLedgerEntries.filter((item) => {
    if (moveFilter === 'inward' && item.entryType === 'dispatch') return false;
    if (moveFilter === 'dispatch' && item.entryType !== 'dispatch') return false;
    if (!q) return true;
    return (
      item.challanNo.toLowerCase().includes(q) ||
      (item.lotNo ?? '').toLowerCase().includes(q) ||
      item.partyName.toLowerCase().includes(q) ||
      item.entryDate.includes(q) ||
      item.productName.toLowerCase().includes(q)
    );
  });

  return {
    fromDate: effectiveFrom,
    toDate: effectiveTo,
    partyId: selectedPartyId,
    openingBalanceKg,
    openingPolyKg,
    openingCottonKg,
    totalInwardPolyKg: round2(totalInwardPolyKg),
    totalInwardCottonKg: round2(totalInwardCottonKg),
    totalInwardKg: round2(totalInwardKg),
    totalDispatchPolyKg: round2(totalDispatchPolyKg),
    totalDispatchCottonKg: round2(totalDispatchCottonKg),
    totalDispatchCombinedKg: round2(totalDispatchCombinedKg),
    closingBalanceKg: round2(closingBalanceKg),
    closingPolyKg: round2(closingPolyKg),
    closingCottonKg: round2(closingCottonKg),
    entries: filteredEntries,
  };
}

export interface TopPartySummary {
  partyId: string;
  partyName: string;
  phone: string;
  totalDispatchKg: number;
  totalInwardKg: number;
  billingInr: number;
}

export interface TopProductSummary {
  productName: string;
  totalWeightKg: number;
  polyWeightKg: number;
  cottonWeightKg: number;
  dispatchCount: number;
}

export interface DailyTrendPoint {
  date: string;
  label: string;
  inwardKg: number;
  dispatchKg: number;
  returnKg: number;
}

export function computePaymentAlerts(
  bills: MonthlyBill[],
  parties: Party[],
  todayIso: string,
  upcomingWindowDays = 5
): PaymentAlert[] {
  const partyPhoneMap = new Map(parties.map((p) => [p.id, p.phone]));
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  const alerts: PaymentAlert[] = [];

  for (const bill of bills) {
    if (bill.paymentStatus === 'paid') continue;
    const outstanding = round2(bill.totalAmountInr - bill.paidAmountInr);
    if (outstanding <= 0) continue;

    const dueMs = Date.parse(`${bill.dueDate}T00:00:00Z`);
    const daysDelta = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));

    if (daysDelta < 0) {
      alerts.push({
        billId: bill.id,
        billNo: bill.billNo,
        partyId: bill.partyId,
        partyName: bill.partyName,
        phone: partyPhoneMap.get(bill.partyId) ?? '',
        dueDate: bill.dueDate,
        outstandingInr: outstanding,
        daysDelta,
        severity: 'overdue',
      });
    } else if (daysDelta <= upcomingWindowDays) {
      alerts.push({
        billId: bill.id,
        billNo: bill.billNo,
        partyId: bill.partyId,
        partyName: bill.partyName,
        phone: partyPhoneMap.get(bill.partyId) ?? '',
        dueDate: bill.dueDate,
        outstandingInr: outstanding,
        daysDelta,
        severity: 'upcoming',
      });
    }
  }

  return alerts.sort((a, b) => a.daysDelta - b.daysDelta);
}

export function computeDashboardAnalytics(
  parties: Party[],
  entries: YarnEntry[],
  bills: MonthlyBill[],
  fromDate: string,
  toDate: string,
  todayIso: string
) {
  const approvedEntries = entries.filter((e) => e.status === 'approved');
  const pendingApprovalsCount = entries.filter((e) => e.status === 'pending').length;

  const recon = buildReconciliation(parties, entries, fromDate, toDate, 'all');
  const polyRecon = buildReconciliation(parties, entries, fromDate, toDate, 'polyester');
  const cottonRecon = buildReconciliation(parties, entries, fromDate, toDate, 'cotton');

  // Daily trends across approved entries in range
  const trendMap = new Map<string, DailyTrendPoint>();
  for (const entry of approvedEntries) {
    if (entry.entryDate < fromDate || entry.entryDate > toDate) continue;
    const existing = trendMap.get(entry.entryDate) ?? {
      date: entry.entryDate,
      label: entry.entryDate.slice(5),
      inwardKg: 0,
      dispatchKg: 0,
      returnKg: 0,
    };
    if (entry.entryType === 'receive') existing.inwardKg = round2(existing.inwardKg + entry.netWeightKg);
    if (entry.entryType === 'dispatch') existing.dispatchKg = round2(existing.dispatchKg + entry.netWeightKg);
    if (entry.entryType === 'return') existing.returnKg = round2(existing.returnKg + entry.netWeightKg);
    trendMap.set(entry.entryDate, existing);
  }
  const inventoryTrends = [...trendMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  // Top 5 Parties by approved dispatch weight
  const partyPhoneMap = new Map(parties.map((p) => [p.id, p.phone]));
  const partyMap = new Map<string, TopPartySummary>();
  for (const entry of approvedEntries) {
    const rec = partyMap.get(entry.partyId) ?? {
      partyId: entry.partyId,
      partyName: entry.partyName,
      phone: partyPhoneMap.get(entry.partyId) ?? '',
      totalDispatchKg: 0,
      totalInwardKg: 0,
      billingInr: 0,
    };
    if (entry.entryType === 'dispatch') {
      rec.totalDispatchKg = round2(rec.totalDispatchKg + entry.netWeightKg);
      rec.billingInr = round2(rec.billingInr + entry.netWeightKg * entry.ratePerKg);
    } else if (entry.entryType === 'receive') {
      rec.totalInwardKg = round2(rec.totalInwardKg + entry.netWeightKg);
    }
    partyMap.set(entry.partyId, rec);
  }
  const top5Parties = [...partyMap.values()]
    .sort((a, b) => b.totalDispatchKg - a.totalDispatchKg)
    .slice(0, 5);

  // Top 5 Final Combined Products
  const productMap = new Map<string, TopProductSummary>();
  for (const entry of approvedEntries) {
    if (entry.entryType !== 'dispatch') continue;
    const rec = productMap.get(entry.productName) ?? {
      productName: entry.productName,
      totalWeightKg: 0,
      polyWeightKg: 0,
      cottonWeightKg: 0,
      dispatchCount: 0,
    };
    rec.totalWeightKg = round2(rec.totalWeightKg + entry.netWeightKg);
    rec.polyWeightKg = round2(rec.polyWeightKg + entry.polyWeightKg);
    rec.cottonWeightKg = round2(rec.cottonWeightKg + entry.cottonWeightKg);
    rec.dispatchCount += 1;
    productMap.set(entry.productName, rec);
  }
  const top5Products = [...productMap.values()]
    .sort((a, b) => b.totalWeightKg - a.totalWeightKg)
    .slice(0, 5);

  // Payment aging summary
  let paidInr = 0;
  let pendingInr = 0;
  let overdueInr = 0;
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);

  for (const bill of bills) {
    paidInr = round2(paidInr + bill.paidAmountInr);
    const outstanding = Math.max(0, round2(bill.totalAmountInr - bill.paidAmountInr));
    if (outstanding > 0) {
      const dueMs = Date.parse(`${bill.dueDate}T00:00:00Z`);
      if (dueMs < todayMs) overdueInr = round2(overdueInr + outstanding);
      else pendingInr = round2(pendingInr + outstanding);
    }
  }

  const paymentBreakdown = [
    { name: 'Paid', value: paidInr, color: '#15803D' },
    { name: 'Upcoming Due', value: pendingInr, color: '#B45309' },
    { name: 'Overdue', value: overdueInr, color: '#B91C1C' },
  ];

  const paymentAlerts = computePaymentAlerts(bills, parties, todayIso);
  const activeMonth = (toDate || todayIso).slice(0, 7);
  const monthDispatchKg = round2(
    approvedEntries
      .filter((e) => e.entryType === 'dispatch' && e.entryDate.startsWith(activeMonth))
      .reduce((sum, e) => sum + getCombinedPolyCottonWeight(e), 0)
  );
  const pendingBillingToDate = toDate && toDate > todayIso ? toDate : todayIso;
  const pendingBillingFromDate = subtractOneYearIso(pendingBillingToDate);
  const pendingBilling = computePendingBillingDispatches(entries, bills, {
    fromDate: pendingBillingFromDate,
    toDate: pendingBillingToDate,
  });

  return {
    totalBalanceStockKg: recon.totals.balanceStockKg,
    polyBalanceStockKg: polyRecon.totals.balanceStockKg,
    cottonBalanceStockKg: cottonRecon.totals.balanceStockKg,
    totalReceiveKg: recon.totals.receiveKg,
    totalDispatchKg: recon.totals.dispatchKg,
    activeMonth,
    monthDispatchKg,
    pendingBillingFromDate,
    pendingBillingToDate,
    pendingBillingDispatchKg: pendingBilling.pendingBillingDispatchKg,
    pendingBillingChallanCount: pendingBilling.pendingBillingChallanCount,
    pendingBillingPartyCount: pendingBilling.pendingBillingPartyCount,
    pendingApprovalsCount,
    totalReceivablesInr: round2(pendingInr + overdueInr),
    overdueInr,
    paidInr,
    inventoryTrends,
    paymentBreakdown,
    top5Parties,
    top5Products,
    paymentAlerts,
  };
}

export function formatIndianNumber(value: number, decimals = 0): string {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatCurrencyInr(value: number): string {
  return `₹${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(value))}`;
}

export function formatCurrencyLakhs(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  const isNegative = safe < 0;
  const lakhs = Math.abs(safe) / 100000;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(lakhs);
  return `${isNegative ? '-' : ''}₹${formatted} L`;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildDailyStockWhatsAppMessage(
  report: ReconciliationReport,
  polyBalanceKg: number,
  cottonBalanceKg: number,
  lang: Language
): string {
  if (lang === 'hi') {
    return [
      `*नीलम टेक्सटाइल — दैनिक स्टॉक रिपोर्ट*`,
      `अवधि: ${report.fromDate} से ${report.toDate}`,
      `---------------------------`,
      `प्रारंभिक स्टॉक: ${formatIndianNumber(report.totals.openingStockKg, 1)} kg`,
      `कुल आवक (Receive): ${formatIndianNumber(report.totals.receiveKg, 1)} kg`,
      `वापसी (Return): ${formatIndianNumber(report.totals.returnKg, 1)} kg`,
      `नेट प्राप्त: ${formatIndianNumber(report.totals.netReceivedKg, 1)} kg`,
      `कुल जावक (Dispatch): ${formatIndianNumber(report.totals.dispatchKg, 1)} kg`,
      `*शेष स्टॉक: ${formatIndianNumber(report.totals.balanceStockKg, 1)} kg*`,
      `(पॉलिएस्टर: ${formatIndianNumber(polyBalanceKg, 1)} kg | कॉटन: ${formatIndianNumber(cottonBalanceKg, 1)} kg)`,
    ].join('\n');
  }
  return [
    `*Neelam Textile — Daily Stock Summary*`,
    `Period: ${report.fromDate} to ${report.toDate}`,
    `---------------------------`,
    `Opening Stock: ${formatIndianNumber(report.totals.openingStockKg, 1)} kg`,
    `Total Receive: ${formatIndianNumber(report.totals.receiveKg, 1)} kg`,
    `Return: ${formatIndianNumber(report.totals.returnKg, 1)} kg`,
    `Net Received: ${formatIndianNumber(report.totals.netReceivedKg, 1)} kg`,
    `Total Dispatch: ${formatIndianNumber(report.totals.dispatchKg, 1)} kg`,
    `*Balance Stock: ${formatIndianNumber(report.totals.balanceStockKg, 1)} kg*`,
    `(Polyester: ${formatIndianNumber(polyBalanceKg, 1)} kg | Cotton: ${formatIndianNumber(cottonBalanceKg, 1)} kg)`,
  ].join('\n');
}

export const DEFAULT_BILLED_BY_PARTY_NAME = 'Neelam Textile';
export const DEFAULT_BILLED_BY_PARTY_ID = 'bbp-neelam-textile';
export const CUSTOM_BILLED_BY_OPTION = '__custom__';

export function resolveBilledByPartyName(name?: string | null): string {
  const trimmed = typeof name === 'string' ? name.trim().slice(0, 120) : '';
  return trimmed.length >= 2 ? trimmed : DEFAULT_BILLED_BY_PARTY_NAME;
}

export interface BilledByPartyDraft {
  name: string;
  gstin?: string;
}

export type BilledByPartyValidationResult =
  | { valid: true; normalizedName: string; normalizedGstin?: string }
  | { valid: false; errorEn: string; errorHi: string };

export function validateBilledByPartyDraft(
  draft: BilledByPartyDraft,
  existing: Pick<BilledByParty, 'id' | 'name'>[],
  excludeId?: string
): BilledByPartyValidationResult {
  const normalizedName = (draft.name ?? '').trim().replace(/\s+/g, ' ');
  if (normalizedName.length < 2) {
    return {
      valid: false,
      errorEn: 'Billed by Party name must be at least 2 characters.',
      errorHi: 'बिलकर्ता पार्टी का नाम कम से कम 2 अक्षरों का होना चाहिए।',
    };
  }
  if (normalizedName.length > 120) {
    return {
      valid: false,
      errorEn: 'Billed by Party name cannot exceed 120 characters.',
      errorHi: 'बिलकर्ता पार्टी का नाम 120 अक्षरों से अधिक नहीं हो सकता।',
    };
  }
  const lower = normalizedName.toLowerCase();
  const duplicateDefault =
    lower === DEFAULT_BILLED_BY_PARTY_NAME.toLowerCase() &&
    excludeId !== DEFAULT_BILLED_BY_PARTY_ID;
  const duplicateExisting = existing.some(
    (item) => item.id !== excludeId && item.name.trim().toLowerCase() === lower
  );
  if (duplicateDefault || duplicateExisting) {
    return {
      valid: false,
      errorEn: `"${normalizedName}" is already in the Billed by Party list.`,
      errorHi: `"${normalizedName}" पहले से बिलकर्ता पार्टी सूची में मौजूद है।`,
    };
  }
  const normalizedGstin = (draft.gstin ?? '').trim().toUpperCase().slice(0, 20) || undefined;
  return {
    valid: true,
    normalizedName,
    normalizedGstin,
  };
}

export function checkBilledByPartyCanBeDeleted(
  partyId: string,
  list: Pick<BilledByParty, 'id' | 'name' | 'isDefault'>[]
): { allowed: boolean; reasonEn?: string; reasonHi?: string } {
  const target = list.find((item) => item.id === partyId);
  if (!target) {
    return {
      allowed: false,
      reasonEn: 'Billed by Party not found.',
      reasonHi: 'बिलकर्ता पार्टी नहीं मिली।',
    };
  }
  if (
    target.isDefault ||
    target.id === DEFAULT_BILLED_BY_PARTY_ID ||
    target.name.trim().toLowerCase() === DEFAULT_BILLED_BY_PARTY_NAME.toLowerCase()
  ) {
    return {
      allowed: false,
      reasonEn: `"${DEFAULT_BILLED_BY_PARTY_NAME}" is the default billing party and cannot be deleted.`,
      reasonHi: `"${DEFAULT_BILLED_BY_PARTY_NAME}" डिफ़ॉल्ट बिलकर्ता पार्टी है और इसे हटाया नहीं जा सकता।`,
    };
  }
  return { allowed: true };
}

export interface BilledByPartyOptions {
  defaultName: string;
  savedCustomNames: string[];
  partyNames: string[];
}

/**
 * Builds deduplicated options for the "Billed by Party Name" selector:
 * - Always leads with default 'Neelam Textile'
 * - Only includes explicitly added Billed-by Parties (never mixes in client/dispatch parties)
 */
export function buildBilledByPartyOptions(
  _parties: Party[],
  _bills: MonthlyBill[],
  billedByParties?: BilledByParty[]
): BilledByPartyOptions {
  const seen = new Set<string>([DEFAULT_BILLED_BY_PARTY_NAME.toLowerCase()]);
  const savedCustomNames: string[] = [];

  if (billedByParties) {
    for (const item of billedByParties) {
      const clean = item.name.trim();
      if (clean.length >= 2 && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        savedCustomNames.push(clean);
      }
    }
  }
  savedCustomNames.sort((a, b) => a.localeCompare(b));

  return {
    defaultName: DEFAULT_BILLED_BY_PARTY_NAME,
    savedCustomNames,
    partyNames: [],
  };
}

export function buildBillWhatsAppMessage(bill: MonthlyBill, lang: Language): string {
  const outstanding = round2(bill.totalAmountInr - bill.paidAmountInr);
  const gstPct = FIXED_BILLING_GST_PCT;
  const billedBy = resolveBilledByPartyName(bill.billedByPartyName);
  const challansText =
    bill.linkedChallanNos && bill.linkedChallanNos.length > 0
      ? bill.linkedChallanNos.join(', ')
      : '';
  const qualityLines =
    bill.lineItems && bill.lineItems.length > 0
      ? bill.lineItems.map(
          (item) =>
            `• ${item.qualityName}: ${formatIndianNumber(item.dispatchKg, 1)} kg × ₹${formatIndianNumber(item.ratePerKg, 2)} = ${formatCurrencyInr(item.amountInr)}`
        )
      : [];

  if (lang === 'hi') {
    return [
      `*${billedBy} — मासिक समेकित बिल*`,
      `पार्टी: ${bill.partyName}`,
      `बिलकर्ता पार्टी: ${billedBy}`,
      `बिल नं: ${bill.billNo} (${bill.billingMonth})`,
      ...(challansText ? [`लिंक्ड डिस्पैच चालान: ${challansText}`] : []),
      ...qualityLines,
      `समेकित संयुक्त यार्न वजन: ${formatIndianNumber(bill.totalDispatchKg, 1)} kg`,
      `कर योग्य राशि: ${formatCurrencyInr(bill.subtotalInr)}`,
      `कुल राशि (फिक्स ${gstPct}% GST सहित): ${formatCurrencyInr(bill.totalAmountInr)}`,
      `भुगतान प्राप्त: ${formatCurrencyInr(bill.paidAmountInr)}`,
      `*बकाया राशि: ${formatCurrencyInr(outstanding)}*`,
      `अंतिम तिथि: ${bill.dueDate}`,
      `कृपया समय पर भुगतान करें। धन्यवाद।`,
    ].join('\n');
  }
  return [
    `*${billedBy} — Consolidated Monthly Bill*`,
    `Party: ${bill.partyName}`,
    `Billed By: ${billedBy}`,
    `Invoice: ${bill.billNo} (${bill.billingMonth})`,
    ...(challansText ? [`Linked Dispatch Challans: ${challansText}`] : []),
    ...qualityLines,
    `Consolidated Combined Yarn Weight: ${formatIndianNumber(bill.totalDispatchKg, 1)} kg`,
    `Taxable Subtotal: ${formatCurrencyInr(bill.subtotalInr)}`,
    `Invoice Total (incl. Fixed ${gstPct}% GST): ${formatCurrencyInr(bill.totalAmountInr)}`,
    `Paid: ${formatCurrencyInr(bill.paidAmountInr)}`,
    `*Balance Due: ${formatCurrencyInr(outstanding)}*`,
    `Due Date: ${bill.dueDate}`,
    `Thank you for your business.`,
  ].join('\n');
}

export function buildTop5WhatsAppMessage(
  topParties: TopPartySummary[],
  topProducts: TopProductSummary[],
  lang: Language
): string {
  const partyLines = topParties.map(
    (p, i) => `${i + 1}. ${p.partyName} — ${formatIndianNumber(p.totalDispatchKg, 1)} kg`
  );
  const prodLines = topProducts.map(
    (p, i) => `${i + 1}. ${p.productName} — ${formatIndianNumber(p.totalWeightKg, 1)} kg`
  );

  if (lang === 'hi') {
    return [
      `*नीलम टेक्सटाइल — शीर्ष 5 पार्टी और उत्पाद रिपोर्ट*`,
      ``,
      `*शीर्ष 5 पार्टियाँ (डिस्पैच):*`,
      ...partyLines,
      ``,
      `*शीर्ष 5 तैयार यार्न उत्पाद:*`,
      ...prodLines,
    ].join('\n');
  }
  return [
    `*Neelam Textile — Top 5 Parties & Final Products*`,
    ``,
    `*Top 5 Parties (By Dispatch):*`,
    ...partyLines,
    ``,
    `*Top 5 Final Twisted Yarn Products:*`,
    ...prodLines,
  ].join('\n');
}

export type PrintOrientationPreference = 'auto' | 'portrait' | 'landscape';
export type ResolvedPrintOrientation = 'portrait' | 'landscape';

/**
 * Automatically chooses Portrait or Landscape page orientation for 1-page printing and PDFs
 * based on table width (party count, column count, label lengths) and vertical row density.
 */
export function choosePrintOrientation(params: {
  partyCount: number;
  challanCount: number;
  columnCount?: number;
  maxLabelLength?: number;
  preference?: PrintOrientationPreference;
}): ResolvedPrintOrientation {
  const {
    partyCount,
    challanCount,
    columnCount = 9,
    maxLabelLength = 0,
    preference = 'auto',
  } = params;

  if (preference === 'portrait' || preference === 'landscape') {
    return preference;
  }

  const totalRows = (partyCount > 1 ? partyCount : 0) + challanCount;

  // Tall statements (> 22 rows) need A4 Portrait's extra vertical height to stay readable on 1 page
  if (totalRows > 22) {
    return 'portrait';
  }

  // Multi-party tables or wide 9+ column statements with long labels breathe better in Landscape
  if (partyCount > 1 || (columnCount >= 9 && maxLabelLength >= 22)) {
    return 'landscape';
  }

  return 'portrait';
}

/** Fixed 5% GST across all textile billing. */
export const FIXED_BILLING_GST_PCT = 5;

export interface BillableQualityGroup {
  qualityName: string;
  totalDispatchKg: number;
  partyCount: number;
  lotCount: number;
  suggestedRatePerKg: number;
}

export interface MonthlyBillDraft {
  partyId: string;
  partyName: string;
  billingMonth: string;
  existingBillId?: string;
  lineItems: BillQualityLineItem[];
  totalDispatchKg: number;
  subtotalInr: number;
  gstPct: number;
  gstAmountInr: number;
  totalAmountInr: number;
  issueDate: string;
  dueDate: string;
}

/**
 * Calculates dispatch weight, taxable subtotal, fixed 5% GST, and grand total
 * from quality-wise manual rate line items.
 */
export function calculateMonthlyBillTotals(lineItems: BillQualityLineItem[]): {
  totalDispatchKg: number;
  subtotalInr: number;
  gstPct: number;
  gstAmountInr: number;
  totalAmountInr: number;
} {
  let totalDispatchKg = 0;
  let subtotalInr = 0;

  for (const item of lineItems) {
    const qty = round2(Math.max(0, item.dispatchKg));
    const rate = round2(Math.max(0, item.ratePerKg));
    const amount = round2(qty * rate);
    totalDispatchKg = round2(totalDispatchKg + qty);
    subtotalInr = round2(subtotalInr + amount);
  }

  const gstAmountInr = round2(subtotalInr * (FIXED_BILLING_GST_PCT / 100));
  const totalAmountInr = round2(subtotalInr + gstAmountInr);

  return {
    totalDispatchKg,
    subtotalInr,
    gstPct: FIXED_BILLING_GST_PCT,
    gstAmountInr,
    totalAmountInr,
  };
}

/**
 * Extracts all distinct dispatched yarn quality products for a billing month so
 * the user can manually enter a different rate per kg for each quality product.
 */
export function getMonthlyBillableQualities(
  entries: YarnEntry[],
  billingMonth: string,
  options?: {
    partyId?: string | 'all';
    excludePartyIds?: Set<string>;
  }
): BillableQualityGroup[] {
  const partyId = options?.partyId ?? 'all';
  const excludePartyIds = options?.excludePartyIds;

  const grouped = new Map<
    string,
    { totalDispatchKg: number; partyIds: Set<string>; lotCount: number; suggestedRatePerKg: number }
  >();

  for (const e of entries) {
    if (e.entryType !== 'dispatch' || e.status !== 'approved') continue;
    if (!e.entryDate.startsWith(billingMonth)) continue;
    if (partyId !== 'all' && e.partyId !== partyId) continue;
    if (excludePartyIds && excludePartyIds.has(e.partyId)) continue;

    const qualityName = (e.productName || 'Standard Yarn').trim();
    const cur = grouped.get(qualityName) ?? {
      totalDispatchKg: 0,
      partyIds: new Set<string>(),
      lotCount: 0,
      suggestedRatePerKg: 0,
    };
    cur.totalDispatchKg = round2(cur.totalDispatchKg + e.netWeightKg);
    cur.partyIds.add(e.partyId);
    cur.lotCount += 1;
    if (e.ratePerKg > 0 && cur.suggestedRatePerKg === 0) {
      cur.suggestedRatePerKg = round2(e.ratePerKg);
    }
    grouped.set(qualityName, cur);
  }

  return Array.from(grouped.entries())
    .map(([qualityName, agg]) => ({
      qualityName,
      totalDispatchKg: agg.totalDispatchKg,
      partyCount: agg.partyIds.size,
      lotCount: agg.lotCount,
      suggestedRatePerKg: agg.suggestedRatePerKg,
    }))
    .sort((a, b) => b.totalDispatchKg - a.totalDispatchKg || a.qualityName.localeCompare(b.qualityName));
}

/**
 * Builds monthly bill drafts per party using manually entered per-quality rates
 * and a fixed 5% GST across all billing.
 */
export function buildMonthlyBillDrafts(params: {
  entries: YarnEntry[];
  parties: Party[];
  existingBills: MonthlyBill[];
  billingMonth: string;
  qualityRates: Record<string, number>;
  partyId?: string | 'all';
  includeAlreadyBilled?: boolean;
  issueDate: string;
}): MonthlyBillDraft[] {
  const {
    entries,
    parties,
    existingBills,
    billingMonth,
    qualityRates,
    partyId = 'all',
    includeAlreadyBilled = false,
    issueDate,
  } = params;

  const partyMap = new Map(parties.map((p) => [p.id, p]));
  const existingByParty = new Map<string, MonthlyBill>();
  for (const b of existingBills) {
    if (b.billingMonth === billingMonth) {
      existingByParty.set(b.partyId, b);
    }
  }

  const byParty = new Map<
    string,
    { partyName: string; byQuality: Map<string, number> }
  >();

  for (const e of entries) {
    if (e.entryType !== 'dispatch' || e.status !== 'approved') continue;
    if (!e.entryDate.startsWith(billingMonth)) continue;
    if (partyId !== 'all' && e.partyId !== partyId) continue;
    if (!includeAlreadyBilled && existingByParty.has(e.partyId)) continue;

    const qualityName = (e.productName || 'Standard Yarn').trim();
    const cur = byParty.get(e.partyId) ?? {
      partyName: partyMap.get(e.partyId)?.name ?? e.partyName,
      byQuality: new Map<string, number>(),
    };
    cur.byQuality.set(qualityName, round2((cur.byQuality.get(qualityName) ?? 0) + e.netWeightKg));
    byParty.set(e.partyId, cur);
  }

  const drafts: MonthlyBillDraft[] = [];
  for (const [pid, agg] of byParty.entries()) {
    const lineItems: BillQualityLineItem[] = Array.from(agg.byQuality.entries())
      .map(([qualityName, dispatchKg]) => {
        const rawRate = qualityRates[qualityName];
        const ratePerKg = Number.isFinite(rawRate) && rawRate > 0 ? round2(rawRate) : 0;
        const amountInr = round2(dispatchKg * ratePerKg);
        return {
          qualityName,
          dispatchKg,
          ratePerKg,
          amountInr,
        };
      })
      .sort((a, b) => a.qualityName.localeCompare(b.qualityName));

    const totals = calculateMonthlyBillTotals(lineItems);
    const party = partyMap.get(pid);
    const creditDays = party?.creditDays ?? 30;
    const dueMs = Date.parse(`${issueDate}T00:00:00Z`) + creditDays * 24 * 60 * 60 * 1000;
    const dueDate = new Date(dueMs).toISOString().slice(0, 10);

    drafts.push({
      partyId: pid,
      partyName: agg.partyName,
      billingMonth,
      existingBillId: existingByParty.get(pid)?.id,
      lineItems,
      totalDispatchKg: totals.totalDispatchKg,
      subtotalInr: totals.subtotalInr,
      gstPct: FIXED_BILLING_GST_PCT,
      gstAmountInr: totals.gstAmountInr,
      totalAmountInr: totals.totalAmountInr,
      issueDate,
      dueDate,
    });
  }

  return drafts.sort((a, b) => a.partyName.localeCompare(b.partyName));
}

export interface UnbilledDispatchChallan {
  entryId: string;
  partyId: string;
  partyName: string;
  entryDate: string;
  challanNo: string;
  qualityName: string;
  combinedWeightKg: number; // Combined Poly + Cotton yarn weight
  bagsCount: number;
  suggestedRatePerKg: number;
}

export interface PartyMonthlyBillingSummary {
  party: Party;
  existingBill?: MonthlyBill;
  unbilledChallans: UnbilledDispatchChallan[];
  unbilledCombinedKg: number;
  unbilledChallanCount: number;
}

export interface ConsolidatedQualityRow {
  qualityName: string;
  existingWeightKg: number;
  newlyLinkedWeightKg: number;
  consolidatedCombinedKg: number;
  challanNos: string[];
  existingRatePerKg: number;
  suggestedRatePerKg: number;
}

export interface ConsolidatedPartyBillResult {
  partyId: string;
  partyName: string;
  billedByPartyName: string;
  billingMonth: string;
  existingBillId?: string;
  linkedDispatchIds: string[];
  linkedChallanNos: string[];
  lineItems: BillQualityLineItem[];
  totalDispatchKg: number; // Consolidated combined yarn weight
  subtotalInr: number;
  gstPct: number;
  gstAmountInr: number;
  totalAmountInr: number;
  issueDate: string;
  dueDate: string;
}

/**
 * Returns all approved dispatch challans in `billingMonth` that have NOT yet been linked to any bill.
 * Explicitly calculates each challan's combined yarn weight (Polyester + Cotton).
 */
export function getUnbilledDispatchChallans(
  entries: YarnEntry[],
  bills: MonthlyBill[],
  billingMonth: string,
  partyId?: string
): UnbilledDispatchChallan[] {
  const billedEntryIds = new Set<string>();
  const billedChallanKeys = new Set<string>();
  const legacyBilledPartyMonths = new Set<string>();

  for (const bill of bills) {
    if (Array.isArray(bill.linkedDispatchIds)) {
      for (const id of bill.linkedDispatchIds) billedEntryIds.add(id);
    }
    if (Array.isArray(bill.linkedChallanNos)) {
      for (const ch of bill.linkedChallanNos) {
        billedChallanKeys.add(`${bill.partyId}:${bill.billingMonth}:${ch.trim().toLowerCase()}`);
      }
    }
    if (bill.linkedDispatchIds === undefined && bill.linkedChallanNos === undefined) {
      legacyBilledPartyMonths.add(`${bill.partyId}:${bill.billingMonth}`);
    }
  }

  const results: UnbilledDispatchChallan[] = [];
  for (const e of entries) {
    if (e.entryType !== 'dispatch' || e.status !== 'approved') continue;
    if (!e.entryDate.startsWith(billingMonth)) continue;
    if (partyId && e.partyId !== partyId) continue;

    if (billedEntryIds.has(e.id)) continue;
    const challanKey = `${e.partyId}:${billingMonth}:${e.challanNo.trim().toLowerCase()}`;
    if (billedChallanKeys.has(challanKey)) continue;
    if (legacyBilledPartyMonths.has(`${e.partyId}:${billingMonth}`)) continue;

    results.push({
      entryId: e.id,
      partyId: e.partyId,
      partyName: e.partyName,
      entryDate: e.entryDate,
      challanNo: e.challanNo,
      qualityName: (e.productName || 'Combined Yarn').trim(),
      combinedWeightKg: getCombinedPolyCottonWeight(e),
      bagsCount: e.bagsCount,
      suggestedRatePerKg: e.ratePerKg > 0 ? round2(e.ratePerKg) : 0,
    });
  }

  return results.sort(
    (a, b) => a.entryDate.localeCompare(b.entryDate) || a.challanNo.localeCompare(b.challanNo)
  );
}

/**
 * Summarizes each party's monthly billing state for `billingMonth`:
 * - Whether the party already has its single monthly bill (1 party = 1 bill per month)
 * - How many unbilled approved dispatch challans and combined yarn kg are available to link
 */
export function getPartyMonthlyBillingSummary(
  parties: Party[],
  entries: YarnEntry[],
  bills: MonthlyBill[],
  billingMonth: string
): PartyMonthlyBillingSummary[] {
  const existingByParty = new Map<string, MonthlyBill>();
  for (const b of bills) {
    if (b.billingMonth === billingMonth) {
      existingByParty.set(b.partyId, b);
    }
  }

  const allUnbilled = getUnbilledDispatchChallans(entries, bills, billingMonth);
  const unbilledByParty = new Map<string, UnbilledDispatchChallan[]>();
  for (const ch of allUnbilled) {
    const arr = unbilledByParty.get(ch.partyId) ?? [];
    arr.push(ch);
    unbilledByParty.set(ch.partyId, arr);
  }

  return parties
    .map((party) => {
      const unbilledChallans = unbilledByParty.get(party.id) ?? [];
      const unbilledCombinedKg = round2(
        unbilledChallans.reduce((sum, ch) => sum + ch.combinedWeightKg, 0)
      );
      return {
        party,
        existingBill: existingByParty.get(party.id),
        unbilledChallans,
        unbilledCombinedKg,
        unbilledChallanCount: unbilledChallans.length,
      };
    })
    .sort((a, b) => {
      if (a.unbilledChallanCount > 0 && b.unbilledChallanCount === 0) return -1;
      if (a.unbilledChallanCount === 0 && b.unbilledChallanCount > 0) return 1;
      if (Boolean(a.existingBill) !== Boolean(b.existingBill)) {
        return a.existingBill ? -1 : 1;
      }
      return a.party.name.localeCompare(b.party.name);
    });
}

/**
 * Returns only parties that have pending billing for `billingMonth`:
 * - At least one unbilled approved dispatch challan in `billingMonth`
 * (Multiple bills per party per month are allowed, even if an earlier bill is already PAID.)
 * Sorted alphabetically by party name for clean dropdown selection.
 */
export function getPendingBillParties(
  parties: Party[],
  entries: YarnEntry[],
  bills: MonthlyBill[],
  billingMonth: string
): PartyMonthlyBillingSummary[] {
  return getPartyMonthlyBillingSummary(parties, entries, bills, billingMonth)
    .filter((s) => s.unbilledChallanCount > 0)
    .sort((a, b) => a.party.name.localeCompare(b.party.name));
}

export interface PendingBillingDispatchSummary {
  pendingBillingDispatchKg: number;
  pendingBillingChallanCount: number;
  pendingBillingPartyCount: number;
}

export function subtractOneYearIso(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate;
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y - 1, m - 1, d));
  return dt.toISOString().slice(0, 10);
}

export interface PendingBillingFilterOptions {
  billingMonth?: string;
  fromDate?: string;
  toDate?: string;
}

/**
 * Computes total approved dispatch weight (combined Poly + Cotton), challan count,
 * and unique party count that are currently pending billing
 * (optionally scoped to a specific `billingMonth` or `[fromDate, toDate]` range such as the last 1 year).
 */
export function computePendingBillingDispatches(
  entries: YarnEntry[],
  bills: MonthlyBill[],
  filter?: string | PendingBillingFilterOptions
): PendingBillingDispatchSummary {
  const opts: PendingBillingFilterOptions =
    typeof filter === 'string' ? { billingMonth: filter } : filter ?? {};

  const billedEntryIds = new Set<string>();
  const billedChallanKeys = new Set<string>();
  const legacyBilledPartyMonths = new Set<string>();

  for (const bill of bills) {
    const partyMonthKey = `${bill.partyId}:${bill.billingMonth}`;
    if (Array.isArray(bill.linkedDispatchIds)) {
      for (const id of bill.linkedDispatchIds) billedEntryIds.add(id);
    }
    if (Array.isArray(bill.linkedChallanNos)) {
      for (const ch of bill.linkedChallanNos) {
        billedChallanKeys.add(`${partyMonthKey}:${ch.trim().toLowerCase()}`);
      }
    }
    if (bill.linkedDispatchIds === undefined && bill.linkedChallanNos === undefined) {
      legacyBilledPartyMonths.add(partyMonthKey);
    }
  }

  let pendingBillingDispatchKg = 0;
  let pendingBillingChallanCount = 0;
  const partyIds = new Set<string>();

  for (const e of entries) {
    if (e.entryType !== 'dispatch' || e.status !== 'approved') continue;
    const entryMonth = e.entryDate.slice(0, 7);
    if (opts.billingMonth && entryMonth !== opts.billingMonth) continue;
    if (opts.fromDate && e.entryDate < opts.fromDate) continue;
    if (opts.toDate && e.entryDate > opts.toDate) continue;
    const partyMonthKey = `${e.partyId}:${entryMonth}`;
    if (billedEntryIds.has(e.id)) continue;
    if (billedChallanKeys.has(`${partyMonthKey}:${e.challanNo.trim().toLowerCase()}`)) continue;
    if (legacyBilledPartyMonths.has(partyMonthKey)) continue;

    pendingBillingDispatchKg += getCombinedPolyCottonWeight(e);
    pendingBillingChallanCount += 1;
    partyIds.add(e.partyId);
  }

  return {
    pendingBillingDispatchKg: round2(pendingBillingDispatchKg),
    pendingBillingChallanCount,
    pendingBillingPartyCount: partyIds.size,
  };
}

/**
 * Generates the next unique sequential invoice number for a given billing month
 * (e.g. `STX-2612-001`, `STX-2612-002`, ...) so multiple bills in the same month
 * never collide even after deletions.
 */
export function generateNextMonthlyBillNo(bills: MonthlyBill[], billingMonth: string): string {
  const ym = billingMonth.replace('-', '').slice(2);
  const prefix = `STX-${ym}-`;
  let maxSeq = 0;
  for (const b of bills) {
    if (b.billNo.startsWith(prefix)) {
      const suffix = Number(b.billNo.slice(prefix.length));
      if (Number.isFinite(suffix) && suffix > maxSeq) {
        maxSeq = Math.floor(suffix);
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

/**
 * Consolidates all selected unbilled dispatch challans (plus existing bill line items if
 * consolidating into the party's existing unpaid monthly bill) into one consolidated list by quality.
 */
export function consolidateSelectedChallansByQuality(
  selectedChallans: UnbilledDispatchChallan[],
  existingBill?: MonthlyBill
): ConsolidatedQualityRow[] {
  const map = new Map<
    string,
    {
      existingWeightKg: number;
      newlyLinkedWeightKg: number;
      challanNos: Set<string>;
      existingRatePerKg: number;
      suggestedRatePerKg: number;
    }
  >();

  if (existingBill?.lineItems) {
    for (const item of existingBill.lineItems) {
      const qName = item.qualityName.trim() || 'Combined Yarn';
      const cur = map.get(qName) ?? {
        existingWeightKg: 0,
        newlyLinkedWeightKg: 0,
        challanNos: new Set<string>(),
        existingRatePerKg: 0,
        suggestedRatePerKg: 0,
      };
      cur.existingWeightKg = round2(cur.existingWeightKg + item.dispatchKg);
      if (item.ratePerKg > 0) {
        cur.existingRatePerKg = round2(item.ratePerKg);
        if (cur.suggestedRatePerKg === 0) cur.suggestedRatePerKg = round2(item.ratePerKg);
      }
      if (item.challanNos) {
        for (const ch of item.challanNos) cur.challanNos.add(ch);
      }
      map.set(qName, cur);
    }
  }

  for (const ch of selectedChallans) {
    const qName = ch.qualityName.trim() || 'Combined Yarn';
    const cur = map.get(qName) ?? {
      existingWeightKg: 0,
      newlyLinkedWeightKg: 0,
      challanNos: new Set<string>(),
      existingRatePerKg: 0,
      suggestedRatePerKg: 0,
    };
    cur.newlyLinkedWeightKg = round2(cur.newlyLinkedWeightKg + ch.combinedWeightKg);
    cur.challanNos.add(ch.challanNo);
    if (ch.suggestedRatePerKg > 0 && cur.suggestedRatePerKg === 0) {
      cur.suggestedRatePerKg = round2(ch.suggestedRatePerKg);
    }
    map.set(qName, cur);
  }

  return Array.from(map.entries())
    .map(([qualityName, agg]) => ({
      qualityName,
      existingWeightKg: agg.existingWeightKg,
      newlyLinkedWeightKg: agg.newlyLinkedWeightKg,
      consolidatedCombinedKg: round2(agg.existingWeightKg + agg.newlyLinkedWeightKg),
      challanNos: Array.from(agg.challanNos).sort(),
      existingRatePerKg: agg.existingRatePerKg,
      suggestedRatePerKg: agg.suggestedRatePerKg,
    }))
    .sort((a, b) => b.consolidatedCombinedKg - a.consolidatedCombinedKg || a.qualityName.localeCompare(b.qualityName));
}

/**
 * Builds ONE consolidated monthly bill for a single party in a month:
 * - Links selected unbilled approved dispatch challans (and merges into existing unpaid bill if one exists for that month)
 * - Consolidates all yarn qualities into a single bill with combined yarn weight (Poly + Cotton)
 * - Applies manually entered rates per quality + Fixed 5% GST
 */
export function buildSinglePartyConsolidatedBill(params: {
  party: Party;
  billedByPartyName?: string;
  billingMonth: string;
  selectedChallans: UnbilledDispatchChallan[];
  qualityRates: Record<string, number>;
  existingBill?: MonthlyBill;
  issueDate: string;
}): ConsolidatedPartyBillResult {
  const { party, billedByPartyName, billingMonth, selectedChallans, qualityRates, existingBill, issueDate } = params;

  const validChallans = selectedChallans.filter(
    (ch) => ch.partyId === party.id && ch.entryDate.startsWith(billingMonth)
  );

  const consolidatedRows = consolidateSelectedChallansByQuality(validChallans, existingBill);

  const lineItems: BillQualityLineItem[] = consolidatedRows.slice(0, 25).map((row) => {
    const manualRate = qualityRates[row.qualityName];
    const effectiveRate =
      Number.isFinite(manualRate) && manualRate > 0
        ? round2(manualRate)
        : row.existingRatePerKg > 0
        ? round2(row.existingRatePerKg)
        : 0;
    return {
      qualityName: row.qualityName,
      dispatchKg: row.consolidatedCombinedKg,
      ratePerKg: effectiveRate,
      amountInr: round2(row.consolidatedCombinedKg * effectiveRate),
      challanNos: row.challanNos,
    };
  });

  const linkedDispatchIdSet = new Set<string>(existingBill?.linkedDispatchIds ?? []);
  const linkedChallanNoSet = new Set<string>(existingBill?.linkedChallanNos ?? []);
  for (const ch of validChallans) {
    linkedDispatchIdSet.add(ch.entryId);
    linkedChallanNoSet.add(ch.challanNo);
  }

  const totals = calculateMonthlyBillTotals(lineItems);
  const creditDays = party.creditDays ?? 30;
  const dueMs = Date.parse(`${issueDate}T00:00:00Z`) + creditDays * 24 * 60 * 60 * 1000;
  const dueDate = existingBill?.dueDate ?? new Date(dueMs).toISOString().slice(0, 10);

  return {
    partyId: party.id,
    partyName: party.name,
    billedByPartyName: resolveBilledByPartyName(billedByPartyName ?? existingBill?.billedByPartyName),
    billingMonth,
    existingBillId: existingBill?.id,
    linkedDispatchIds: Array.from(linkedDispatchIdSet).slice(0, 50),
    linkedChallanNos: Array.from(linkedChallanNoSet).sort().slice(0, 50),
    lineItems,
    totalDispatchKg: totals.totalDispatchKg,
    subtotalInr: totals.subtotalInr,
    gstPct: FIXED_BILLING_GST_PCT,
    gstAmountInr: totals.gstAmountInr,
    totalAmountInr: totals.totalAmountInr,
    issueDate: existingBill?.issueDate ?? issueDate,
    dueDate,
  };
}

export const OVERHEAD_EXPENSE_CATEGORIES: readonly string[] = [
  'Electricity & Power Bill',
  'Machine Spares & Maintenance',
  'Oil, Bobbins & Consumables',
  'Labour Overtime / Daily Wages',
  'Packing, Bags & Cartons',
  'Freight & Local Transport',
  'Water, Tea & Mill Misc.',
  'Other Overhead Cost',
];

export const FIXED_EXPENSE_CATEGORIES: readonly string[] = [
  'Factory Rent / Lease',
  'Staff Salaries (Fixed)',
  'Machine EMI / Depreciation',
  'Insurance & Licenses',
  'Security & AMC Contracts',
  'Other Fixed Cost',
];

export interface ExpenditureFilterOptions {
  month?: string; // 'all' | 'YYYY-MM'
  costType?: 'all' | ExpenditureCostType;
  expenseOwner?: string; // 'all' | owner name | UNASSIGNED_EXPENSE_OWNER
  search?: string;
}

export function normalizeExpenseOwner(owner?: string | null): string {
  const cleaned = (owner ?? '').replace(/\s+/g, ' ').trim().slice(0, 100);
  return cleaned || UNASSIGNED_EXPENSE_OWNER;
}

/**
 * Computes bifurcated Overhead Cost vs Fixed Cost totals, percentage shares,
 * category-wise breakdowns, expense-owner breakdowns (sorted by spend descending),
 * and filtered register items.
 * Note:
 * - Only APPROVED expenditures (or legacy entries without an explicit status) count toward
 *   KPI totals, category breakdowns, and owner breakdowns; pending/rejected items remain visible in `filteredItems`.
 * - Summary KPIs, category breakdowns & owner breakdowns are scoped by `month`, `expenseOwner`, and `search`,
 *   while `filteredItems` additionally applies the `costType` tab filter.
 */
export function computeExpenditureSummary(
  expenditures: Expenditure[],
  filter?: ExpenditureFilterOptions
): ExpenditureSummary {
  const monthFilter = filter?.month && filter.month !== 'all' ? filter.month.trim() : '';
  const costTypeFilter = filter?.costType && filter.costType !== 'all' ? filter.costType : 'all';
  const ownerFilter =
    filter?.expenseOwner && filter.expenseOwner !== 'all' ? filter.expenseOwner.trim() : '';
  const searchQuery = (filter?.search ?? '').trim().toLowerCase();

  const matchesScope = (item: Expenditure): boolean => {
    if (monthFilter && item.expenseMonth !== monthFilter) return false;
    const itemOwner = normalizeExpenseOwner(item.expenseOwner);
    if (ownerFilter && itemOwner !== ownerFilter) return false;
    if (searchQuery) {
      const hay = [
        item.category,
        item.expenseOwner ?? '',
        itemOwner,
        item.description,
        item.vendorName ?? '',
        item.voucherNo ?? '',
        item.notes ?? '',
        item.expenseDate,
        item.paymentMode,
        item.status ?? 'approved',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }
    return true;
  };

  const scoped = expenditures
    .filter(matchesScope)
    .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAtMs - a.createdAtMs);

  let overheadTotalInr = 0;
  let fixedTotalInr = 0;
  let overheadCount = 0;
  let fixedCount = 0;

  const overheadCatMap = new Map<string, { totalInr: number; count: number }>();
  const fixedCatMap = new Map<string, { totalInr: number; count: number }>();
  const ownerMap = new Map<
    string,
    {
      overheadInr: number;
      fixedInr: number;
      overheadCount: number;
      fixedCount: number;
    }
  >();

  for (const item of scoped) {
    // Only approved expenditures (or legacy undefined status) affect financial KPI totals
    if (item.status && item.status !== 'approved') continue;

    const amount = round2(Math.max(0, Number(item.amountInr) || 0));
    const cat = item.category.trim() || (item.costType === 'overhead' ? 'Other Overhead Cost' : 'Other Fixed Cost');
    const owner = normalizeExpenseOwner(item.expenseOwner);

    const ownerAgg = ownerMap.get(owner) ?? {
      overheadInr: 0,
      fixedInr: 0,
      overheadCount: 0,
      fixedCount: 0,
    };

    if (item.costType === 'overhead') {
      overheadTotalInr += amount;
      overheadCount += 1;
      const cur = overheadCatMap.get(cat) ?? { totalInr: 0, count: 0 };
      cur.totalInr = round2(cur.totalInr + amount);
      cur.count += 1;
      overheadCatMap.set(cat, cur);

      ownerAgg.overheadInr = round2(ownerAgg.overheadInr + amount);
      ownerAgg.overheadCount += 1;
    } else {
      fixedTotalInr += amount;
      fixedCount += 1;
      const cur = fixedCatMap.get(cat) ?? { totalInr: 0, count: 0 };
      cur.totalInr = round2(cur.totalInr + amount);
      cur.count += 1;
      fixedCatMap.set(cat, cur);

      ownerAgg.fixedInr = round2(ownerAgg.fixedInr + amount);
      ownerAgg.fixedCount += 1;
    }

    ownerMap.set(owner, ownerAgg);
  }

  overheadTotalInr = round2(overheadTotalInr);
  fixedTotalInr = round2(fixedTotalInr);
  const totalExpenditureInr = round2(overheadTotalInr + fixedTotalInr);

  const overheadPct =
    totalExpenditureInr > 0 ? round2((overheadTotalInr / totalExpenditureInr) * 100) : 0;
  const fixedPct =
    totalExpenditureInr > 0 ? round2(100 - overheadPct) : 0;

  const buildBreakdown = (
    map: Map<string, { totalInr: number; count: number }>,
    costType: ExpenditureCostType,
    groupTotal: number
  ): ExpenditureCategoryBreakdown[] =>
    Array.from(map.entries())
      .map(([category, agg]) => ({
        category,
        costType,
        totalInr: agg.totalInr,
        count: agg.count,
        sharePct: groupTotal > 0 ? round2((agg.totalInr / groupTotal) * 100) : 0,
      }))
      .sort((a, b) => b.totalInr - a.totalInr || a.category.localeCompare(b.category));

  const overheadCategories = buildBreakdown(overheadCatMap, 'overhead', overheadTotalInr);
  const fixedCategories = buildBreakdown(fixedCatMap, 'fixed', fixedTotalInr);

  const ownerBreakdown: ExpenditureOwnerBreakdown[] = Array.from(ownerMap.entries())
    .map(([expenseOwner, agg]) => {
      const totalInr = round2(agg.overheadInr + agg.fixedInr);
      return {
        expenseOwner,
        overheadInr: agg.overheadInr,
        fixedInr: agg.fixedInr,
        totalInr,
        overheadCount: agg.overheadCount,
        fixedCount: agg.fixedCount,
        count: agg.overheadCount + agg.fixedCount,
        sharePct: totalExpenditureInr > 0 ? round2((totalInr / totalExpenditureInr) * 100) : 0,
      };
    })
    .sort((a, b) => b.totalInr - a.totalInr || a.expenseOwner.localeCompare(b.expenseOwner));

  const filteredItems =
    costTypeFilter === 'all' ? scoped : scoped.filter((item) => item.costType === costTypeFilter);

  return {
    totalExpenditureInr,
    overheadTotalInr,
    fixedTotalInr,
    overheadPct,
    fixedPct,
    overheadCount,
    fixedCount,
    overheadCategories,
    fixedCategories,
    ownerBreakdown,
    filteredItems,
  };
}

export interface ExpenditurePdfCategoryRow {
  category: string;
  costType: ExpenditureCostType;
  count: number;
  totalInr: number;
  shareOfTotalPct: number;
}

export interface ExpenditurePdfReportData {
  periodLabel: string;
  ownerFilterLabel: string;
  costTypeFilterLabel: string;
  summary: ExpenditureSummary;
  categoryRows: ExpenditurePdfCategoryRow[];
  registerItems: Expenditure[];
}

export function prepareExpenditurePdfReport(
  expenditures: Expenditure[],
  options?: ExpenditureFilterOptions & { category?: string | null }
): ExpenditurePdfReportData {
  const month = options?.month ?? 'all';
  const expenseOwner = options?.expenseOwner ?? 'all';
  const costType = options?.costType ?? 'all';
  const categoryFilter = options?.category?.trim() || '';

  const summary = computeExpenditureSummary(expenditures, {
    month,
    costType,
    expenseOwner,
    search: options?.search,
  });

  const combinedCategories: ExpenditurePdfCategoryRow[] = [
    ...summary.overheadCategories,
    ...summary.fixedCategories,
  ]
    .map((c) => ({
      category: c.category,
      costType: c.costType,
      count: c.count,
      totalInr: c.totalInr,
      shareOfTotalPct:
        summary.totalExpenditureInr > 0
          ? round2((c.totalInr / summary.totalExpenditureInr) * 100)
          : 0,
    }))
    .sort((a, b) => b.totalInr - a.totalInr || a.category.localeCompare(b.category));

  const registerItems = categoryFilter
    ? summary.filteredItems.filter((item) => item.category === categoryFilter)
    : summary.filteredItems;

  return {
    periodLabel: month === 'all' ? 'All Months' : month,
    ownerFilterLabel: expenseOwner === 'all' ? 'All Owners' : expenseOwner,
    costTypeFilterLabel:
      costType === 'all' ? 'All Cost Types' : costType === 'overhead' ? 'Overhead Only' : 'Fixed Only',
    summary,
    categoryRows: combinedCategories,
    registerItems,
  };
}

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function padMonth(m: number): string {
  return String(m).padStart(2, '0');
}

function buildPeriodMonths(startYear: number, startMonth: number, count: number): string[] {
  const result: string[] = [];
  let y = startYear;
  let m = startMonth;
  for (let i = 0; i < count; i += 1) {
    result.push(`${y}-${padMonth(m)}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return result;
}

/**
 * Computes Gross Margin (Amount in INR & Percentage) for Month, Quarter, and Year
 * anchored to a given YYYY-MM month under either Calendar Year (Jan–Dec) or Indian FY (Apr–Mar).
 *
 * Accounting discipline:
 * - Revenue = sum of bill.subtotalInr (taxable job-work billing excluding 5% pass-through GST).
 * - Expenditure = sum of APPROVED expenditures only (pending/rejected excluded), bifurcated into Overhead + Fixed.
 * - Gross Margin Amount = Revenue - Total Approved Expenditure.
 * - Gross Margin % = (Gross Margin / Revenue) * 100 (0 when both are 0, -100 when Revenue is 0 and Cost > 0).
 */
export function computeGrossMarginReport(
  bills: MonthlyBill[],
  expenditures: Expenditure[],
  anchorMonth: string,
  basis: GrossMarginBasis = 'calendar'
): GrossMarginReport {
  const match = /^(\d{4})-(\d{2})$/.exec((anchorMonth ?? '').trim());
  const year = match ? Number(match[1]) : 2026;
  const monthNum = match ? Math.min(12, Math.max(1, Number(match[2]))) : 12;
  const normalizedAnchor = `${year}-${padMonth(monthNum)}`;

  // 1. Month window
  const monthMonths = [normalizedAnchor];
  const monthLabel = `${SHORT_MONTH_NAMES[monthNum - 1]} ${year}`;
  const monthRangeLabel = normalizedAnchor;

  // 2. Quarter window (same 3-month calendar blocks; Q label adjusts for Calendar vs Indian FY)
  const qIndex = Math.floor((monthNum - 1) / 3); // 0=Jan-Mar, 1=Apr-Jun, 2=Jul-Sep, 3=Oct-Dec
  const qStartMonth = qIndex * 3 + 1;
  const quarterMonths = buildPeriodMonths(year, qStartMonth, 3);
  const qRangeShort = `${SHORT_MONTH_NAMES[qStartMonth - 1]}–${SHORT_MONTH_NAMES[qStartMonth + 1]} ${year}`;

  const fyStartYear = monthNum >= 4 ? year : year - 1;
  const fyEndShort = String((fyStartYear + 1) % 100).padStart(2, '0');
  const fyQuarterNumber = ((qIndex + 3) % 4) + 1; // Apr-Jun -> Q1, Jul-Sep -> Q2, Oct-Dec -> Q3, Jan-Mar -> Q4

  const quarterLabel =
    basis === 'fy' ? `Q${fyQuarterNumber} FY${fyStartYear}–${fyEndShort}` : `Q${qIndex + 1} ${year}`;
  const quarterRangeLabel = qRangeShort;

  // 3. Year window
  const yearMonths =
    basis === 'fy' ? buildPeriodMonths(fyStartYear, 4, 12) : buildPeriodMonths(year, 1, 12);
  const yearLabel = basis === 'fy' ? `FY ${fyStartYear}–${fyEndShort}` : `Year ${year}`;
  const yearRangeLabel =
    basis === 'fy' ? `Apr ${fyStartYear} – Mar ${fyStartYear + 1}` : `Jan–Dec ${year}`;

  const computePeriod = (
    periodKey: 'month' | 'quarter' | 'year',
    label: string,
    rangeLabel: string,
    months: string[]
  ): GrossMarginPeriodMetrics => {
    const monthSet = new Set(months);

    let revenueInr = 0;
    let billCount = 0;
    for (const bill of bills) {
      const bm = (bill.billingMonth || bill.issueDate?.slice(0, 7) || '').trim();
      if (!monthSet.has(bm)) continue;
      revenueInr += Math.max(0, Number(bill.subtotalInr) || 0);
      billCount += 1;
    }

    let overheadCostInr = 0;
    let fixedCostInr = 0;
    let expenditureCount = 0;
    for (const exp of expenditures) {
      if (exp.status && exp.status !== 'approved') continue;
      const em = (exp.expenseMonth || exp.expenseDate?.slice(0, 7) || '').trim();
      if (!monthSet.has(em)) continue;
      const amount = Math.max(0, Number(exp.amountInr) || 0);
      if (exp.costType === 'overhead') {
        overheadCostInr += amount;
      } else {
        fixedCostInr += amount;
      }
      expenditureCount += 1;
    }

    revenueInr = round2(revenueInr);
    overheadCostInr = round2(overheadCostInr);
    fixedCostInr = round2(fixedCostInr);
    const totalExpenditureInr = round2(overheadCostInr + fixedCostInr);
    const grossMarginInr = round2(revenueInr - totalExpenditureInr);

    const grossMarginPct =
      revenueInr > 0
        ? round2((grossMarginInr / revenueInr) * 100)
        : totalExpenditureInr > 0
        ? -100
        : 0;

    const expenseRatioPct =
      revenueInr > 0
        ? round2((totalExpenditureInr / revenueInr) * 100)
        : totalExpenditureInr > 0
        ? 100
        : 0;

    return {
      periodKey,
      label,
      rangeLabel,
      months,
      revenueInr,
      overheadCostInr,
      fixedCostInr,
      totalExpenditureInr,
      grossMarginInr,
      grossMarginPct,
      expenseRatioPct,
      billCount,
      expenditureCount,
    };
  };

  return {
    anchorMonth: normalizedAnchor,
    basis,
    month: computePeriod('month', monthLabel, monthRangeLabel, monthMonths),
    quarter: computePeriod('quarter', quarterLabel, quarterRangeLabel, quarterMonths),
    year: computePeriod('year', yearLabel, yearRangeLabel, yearMonths),
  };
}

export interface PendingApprovalsBreakdown {
  pendingEntryAdds: number;
  pendingEntryDeletes: number;
  pendingExpenditureAdds: number;
  pendingExpenditureDeletes: number;
  pendingMachineAdds: number;
  pendingMachineDeletes: number;
  pendingQualityAdds: number;
  pendingQualityDeletes: number;
  pendingBillPayments: number;
  total: number;
}

/**
 * Counts every pending approval across the application (Adds + Deletes + Bill Paid Checks),
 * excluding items already approved via Admin Veto.
 */
export function countPendingApprovals(
  entries: YarnEntry[],
  bills: MonthlyBill[],
  expenditures: Expenditure[],
  machines: Machine[] = [],
  qualityChecks: QualityCheck[] = []
): PendingApprovalsBreakdown {
  const pendingEntryAdds = entries.filter((e) => e.status === 'pending').length;
  const pendingEntryDeletes = entries.filter((e) => e.deleteApprovalStatus === 'pending').length;
  const pendingExpenditureAdds = expenditures.filter((e) => e.status === 'pending').length;
  const pendingExpenditureDeletes = expenditures.filter((e) => e.deleteApprovalStatus === 'pending').length;
  const pendingMachineAdds = machines.filter((m) => m.approvalStatus === 'pending').length;
  const pendingMachineDeletes = machines.filter((m) => m.deleteApprovalStatus === 'pending').length;
  const pendingQualityAdds = qualityChecks.filter((q) => q.approvalStatus === 'pending').length;
  const pendingQualityDeletes = qualityChecks.filter((q) => q.deleteApprovalStatus === 'pending').length;
  const pendingBillPayments = bills.filter(
    (b) => b.paymentStatus !== 'paid' && b.paymentApprovalStatus === 'pending'
  ).length;

  return {
    pendingEntryAdds,
    pendingEntryDeletes,
    pendingExpenditureAdds,
    pendingExpenditureDeletes,
    pendingMachineAdds,
    pendingMachineDeletes,
    pendingQualityAdds,
    pendingQualityDeletes,
    pendingBillPayments,
    total:
      pendingEntryAdds +
      pendingEntryDeletes +
      pendingExpenditureAdds +
      pendingExpenditureDeletes +
      pendingMachineAdds +
      pendingMachineDeletes +
      pendingQualityAdds +
      pendingQualityDeletes +
      pendingBillPayments,
  };
}

export interface MachineTypeMeta {
  machineType: MachineType;
  label: string;
  shortLabel: string;
  stage: MachineStage;
  codePrefix: string;
  defaultKgPerSpindlePerDay: number;
  defaultEstimatedDailyKg: number;
  roleDescription: string;
}

export const MACHINE_TYPE_ORDER: readonly MachineType[] = [
  'tfo',
  'combinator',
  'sz',
  'sz_bobbin_filler',
  'intermingle',
  'rewinder',
];

export const MACHINE_TYPE_CATALOG: Record<MachineType, MachineTypeMeta> = {
  tfo: {
    machineType: 'tfo',
    label: 'TFO',
    shortLabel: 'TFO',
    stage: 'primary',
    codePrefix: 'TFO',
    defaultKgPerSpindlePerDay: 0.9,
    defaultEstimatedDailyKg: 210,
    roleDescription: 'Two-for-One Twister (Primary Finished Output)',
  },
  combinator: {
    machineType: 'combinator',
    label: 'Combinator',
    shortLabel: 'Combinator',
    stage: 'preparatory',
    codePrefix: 'COMB',
    defaultKgPerSpindlePerDay: 3.5,
    defaultEstimatedDailyKg: 360,
    roleDescription: 'Assembly Doubler (Feeds TFO)',
  },
  sz: {
    machineType: 'sz',
    label: 'S&Z',
    shortLabel: 'S&Z',
    stage: 'primary',
    codePrefix: 'SZ',
    defaultKgPerSpindlePerDay: 0.8,
    defaultEstimatedDailyKg: 165,
    roleDescription: 'S & Z Twister (Primary Finished Output)',
  },
  sz_bobbin_filler: {
    machineType: 'sz_bobbin_filler',
    label: 'S&Z Bobbin Filler',
    shortLabel: 'S&Z Filler',
    stage: 'preparatory',
    codePrefix: 'SZBF',
    defaultKgPerSpindlePerDay: 4.0,
    defaultEstimatedDailyKg: 480,
    roleDescription: 'Bobbin Winding Feeder (Feeds S&Z)',
  },
  intermingle: {
    machineType: 'intermingle',
    label: 'Intermingle',
    shortLabel: 'Intermingle',
    stage: 'primary',
    codePrefix: 'INT',
    defaultKgPerSpindlePerDay: 6.5,
    defaultEstimatedDailyKg: 380,
    roleDescription: 'Air-Jet Intermingling (Primary Output)',
  },
  rewinder: {
    machineType: 'rewinder',
    label: 'Rewinder',
    shortLabel: 'Rewinder',
    stage: 'finishing',
    codePrefix: 'REW',
    defaultKgPerSpindlePerDay: 5.0,
    defaultEstimatedDailyKg: 420,
    roleDescription: 'Cone / Cheese Final Rewinding',
  },
};

export function isPrimaryProductionMachine(machineType: MachineType): boolean {
  return MACHINE_TYPE_CATALOG[machineType].stage === 'primary';
}

export function isPreparatoryFeederMachine(machineType: MachineType): boolean {
  return MACHINE_TYPE_CATALOG[machineType].stage === 'preparatory';
}

function addDaysIso(isoDate: string, days: number): string {
  const baseMs = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) return isoDate;
  const targetMs = baseMs + Math.max(0, Math.round(days)) * 24 * 60 * 60 * 1000;
  return new Date(targetMs).toISOString().slice(0, 10);
}

/**
 * Computes effective daily yarn output (kg/day) for a single machine.
 * - Excludes pending/rejected machines and idle/maintenance machines (returns 0).
 * - When `spindleCount` is entered (> 0), calculates exact spindle-based output:
 *   `spindleCount * kgPerSpindlePerDay * (efficiencyPct / 100) * (workingHoursPerDay / 24)`.
 * - While spindles are unconfirmed (`spindleCount === null || spindleCount <= 0`),
 *   uses `estimatedDailyKg * (efficiencyPct / 100) * (workingHoursPerDay / 24)`.
 */
export function calculateMachineDailyOutputKg(machine: Machine): number {
  if (machine.approvalStatus !== 'approved') return 0;
  if (machine.runStatus !== 'running') return 0;

  const eff = Math.min(100, Math.max(1, Number(machine.efficiencyPct) || 85));
  const hrs = Math.min(24, Math.max(1, Number(machine.workingHoursPerDay) || 22));
  const hasSpindles = typeof machine.spindleCount === 'number' && Number.isFinite(machine.spindleCount) && machine.spindleCount > 0;

  const rated24hKg = hasSpindles
    ? machine.spindleCount! * Math.max(0, Number(machine.kgPerSpindlePerDay) || 0)
    : Math.max(0, Number(machine.estimatedDailyKg) || 0);

  return round2(rated24hKg * (eff / 100) * (hrs / 24));
}

/**
 * Returns the effective list of party+quality+spindle allocations for any machine.
 * Uses explicit `machine.allocations` when present; otherwise falls back seamlessly
 * to legacy single-party fields (`assignedPartyId`, `assignedPartyName`, `assignedYarnSpec`).
 */
export function getEffectiveMachineAllocations(machine: Machine): MachinePartyAllocation[] {
  const defaultTpi =
    machine.machineType === 'tfo' && typeof machine.tpi === 'number' && Number.isFinite(machine.tpi) && machine.tpi > 0
      ? round2(machine.tpi)
      : undefined;

  if (Array.isArray(machine.allocations) && machine.allocations.length > 0) {
    return machine.allocations
      .filter((a) => Boolean(a && a.partyId && a.partyId.trim()))
      .slice(0, 20)
      .map((a, idx) => {
        const rowTpi =
          machine.machineType === 'tfo' && typeof a.tpi === 'number' && Number.isFinite(a.tpi) && a.tpi > 0
            ? round2(a.tpi)
            : defaultTpi;
        const rowDeck =
          machine.machineType === 'tfo' && (a.deck === 'upper' || a.deck === 'lower')
            ? a.deck
            : undefined;
        const rowPulley =
          machine.machineType === 'tfo' && typeof a.pulleySize === 'string' && a.pulleySize.trim()
            ? a.pulleySize.trim().slice(0, 32)
            : undefined;
        return {
          id: a.id || `alloc-${machine.id}-${idx + 1}`,
          partyId: a.partyId.trim(),
          partyName: (a.partyName ?? '').trim(),
          qualityName: (a.qualityName ?? '').trim(),
          allottedSpindles: Math.max(0, Math.round(Number(a.allottedSpindles) || 0)),
          ...(rowDeck !== undefined ? { deck: rowDeck } : {}),
          ...(rowPulley !== undefined ? { pulleySize: rowPulley } : {}),
          ...(machine.machineType === 'tfo' && rowTpi !== undefined ? { tpi: rowTpi } : {}),
        };
      });
  }

  if (machine.assignedPartyId && machine.assignedPartyId.trim()) {
    const fallbackSpindles =
      typeof machine.spindleCount === 'number' && Number.isFinite(machine.spindleCount) && machine.spindleCount > 0
        ? Math.round(machine.spindleCount)
        : 0;
    return [
      {
        id: `legacy-${machine.id}`,
        partyId: machine.assignedPartyId.trim(),
        partyName: (machine.assignedPartyName ?? '').trim(),
        qualityName: (machine.assignedYarnSpec ?? '').trim(),
        allottedSpindles: fallbackSpindles,
        ...(machine.machineType === 'tfo' && defaultTpi !== undefined ? { tpi: defaultTpi } : {}),
      },
    ];
  }

  return [];
}

/**
 * Total spindles allotted across all party+quality rows on a machine.
 */
export function getMachineAllottedSpindles(machine: Machine): number {
  return getEffectiveMachineAllocations(machine).reduce(
    (sum, alloc) => sum + Math.max(0, Math.round(Number(alloc.allottedSpindles) || 0)),
    0
  );
}

/**
 * Remaining unallotted (free) spindles on a machine when total spindleCount is set; null if spindleCount is TBD.
 */
export function getMachineFreeSpindles(machine: Machine): number | null {
  if (typeof machine.spindleCount !== 'number' || !Number.isFinite(machine.spindleCount) || machine.spindleCount <= 0) {
    return null;
  }
  return Math.max(0, Math.round(machine.spindleCount) - getMachineAllottedSpindles(machine));
}

/**
 * Computes the proportional daily output (kg/day) earned by a single party+quality allocation on a machine:
 * - When `machine.spindleCount` is set (> 0): credits `machineDailyKg * (allottedSpindles / spindleCount)`
 *   so spare/unallotted spindles are never over-credited.
 * - When `machine.spindleCount` is TBD (null): splits `machineDailyKg` proportionally by
 *   `allottedSpindles / sum(allottedSpindles)` (or evenly if allotted spindles are 0).
 */
export function calculateAllocationDailyOutputKg(
  machine: Machine,
  allocation: MachinePartyAllocation,
  allAllocations?: MachinePartyAllocation[]
): number {
  const machineDailyKg = calculateMachineDailyOutputKg(machine);
  if (machineDailyKg <= 0) return 0;

  const allocs = allAllocations ?? getEffectiveMachineAllocations(machine);
  if (allocs.length === 0) return 0;

  const allotted = Math.max(0, Math.round(Number(allocation.allottedSpindles) || 0));
  const hasMachineSpindles =
    typeof machine.spindleCount === 'number' && Number.isFinite(machine.spindleCount) && machine.spindleCount > 0;

  if (hasMachineSpindles) {
    const cap = Math.round(machine.spindleCount!);
    if (allotted > 0) {
      return round2(machineDailyKg * Math.min(1, allotted / cap));
    }
    if (allocs.length === 1) {
      return machineDailyKg;
    }
    return 0;
  }

  const totalAllotted = allocs.reduce((sum, a) => sum + Math.max(0, Math.round(Number(a.allottedSpindles) || 0)), 0);
  if (totalAllotted > 0) {
    return round2(machineDailyKg * (allotted / totalAllotted));
  }
  return round2(machineDailyKg / allocs.length);
}

/**
 * Validates multi-party + quality + allotted spindle rows before saving on any machine.
 * Enforces max 20 rows, positive allotted spindles, non-empty quality, total <= spindleCount when set,
 * and valid TPI (0 < TPI <= 200) on TFO machines.
 */
export function validateMachineAllocations(params: {
  machineType: MachineType;
  spindleCount: number | null;
  allocations: MachinePartyAllocation[];
}): { valid: boolean; error?: string; totalAllotted: number; freeSpindles: number | null } {
  const { machineType, spindleCount, allocations } = params;
  const totalAllotted = allocations.reduce(
    (sum, a) => sum + Math.max(0, Math.round(Number(a.allottedSpindles) || 0)),
    0
  );
  const cap =
    typeof spindleCount === 'number' && Number.isFinite(spindleCount) && spindleCount > 0
      ? Math.round(spindleCount)
      : null;
  const freeSpindles = cap != null ? cap - totalAllotted : null;

  if (allocations.length > 20) {
    return {
      valid: false,
      error: 'Maximum 20 party allocations are allowed per machine.',
      totalAllotted,
      freeSpindles,
    };
  }

  for (let i = 0; i < allocations.length; i += 1) {
    const row = allocations[i];
    if (!row.partyId || !row.partyId.trim()) {
      return {
        valid: false,
        error: `Allocation row #${i + 1}: Please select a party.`,
        totalAllotted,
        freeSpindles,
      };
    }
    if (!row.qualityName || !row.qualityName.trim()) {
      return {
        valid: false,
        error: `Allocation row #${i + 1}: Please enter yarn quality / spec.`,
        totalAllotted,
        freeSpindles,
      };
    }
    const spd = Math.round(Number(row.allottedSpindles) || 0);
    if (spd <= 0) {
      return {
        valid: false,
        error: `Allocation row #${i + 1}: Allotted spindles must be greater than 0.`,
        totalAllotted,
        freeSpindles,
      };
    }
    if (machineType === 'tfo') {
      if (row.deck !== undefined && row.deck !== 'upper' && row.deck !== 'lower') {
        return {
          valid: false,
          error: `Allocation row #${i + 1}: TFO deck must be Upper Deck or Lower Deck.`,
          totalAllotted,
          freeSpindles,
        };
      }
      if (row.pulleySize !== undefined && row.pulleySize.trim().length > 32) {
        return {
          valid: false,
          error: `Allocation row #${i + 1}: Pulley size must be 32 characters or fewer.`,
          totalAllotted,
          freeSpindles,
        };
      }
      if (row.tpi !== undefined) {
        const tpiVal = Number(row.tpi);
        if (!Number.isFinite(tpiVal) || tpiVal <= 0 || tpiVal > 200) {
          return {
            valid: false,
            error: `Allocation row #${i + 1}: TFO TPI must be between 1 and 200.`,
            totalAllotted,
            freeSpindles,
          };
        }
      }
    }
  }

  if (cap != null && totalAllotted > cap) {
    return {
      valid: false,
      error: `Total allotted spindles (${totalAllotted}) exceed machine spindle count (${cap}).`,
      totalAllotted,
      freeSpindles,
    };
  }

  return { valid: true, totalAllotted, freeSpindles };
}

/**
 * Picks the primary party/quality (largest allotted spindle share) to keep legacy
 * `assignedPartyId`, `assignedPartyName`, and `assignedYarnSpec` fields synchronized.
 */
export function syncPrimaryAssignmentFromAllocations(allocations: MachinePartyAllocation[]): {
  assignedPartyId?: string;
  assignedPartyName?: string;
  assignedYarnSpec?: string;
} {
  if (!allocations || allocations.length === 0) {
    return {
      assignedPartyId: undefined,
      assignedPartyName: undefined,
      assignedYarnSpec: undefined,
    };
  }
  const primary = [...allocations].sort((a, b) => b.allottedSpindles - a.allottedSpindles)[0];
  return {
    assignedPartyId: primary.partyId || undefined,
    assignedPartyName: primary.partyName || undefined,
    assignedYarnSpec: primary.qualityName?.trim() || undefined,
  };
}

export function machineHasParty(machine: Machine, partyId: string): boolean {
  return getEffectiveMachineAllocations(machine).some((a) => a.partyId === partyId);
}

export function machineMatchesSearch(machine: Machine, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (
    machine.code.toLowerCase().includes(q) ||
    machine.name.toLowerCase().includes(q) ||
    (machine.assignedPartyName ?? '').toLowerCase().includes(q) ||
    (machine.assignedYarnSpec ?? '').toLowerCase().includes(q)
  ) {
    return true;
  }
  if (machine.machineType === 'tfo' && typeof machine.tpi === 'number' && `${machine.tpi} tpi`.includes(q)) {
    return true;
  }
  return getEffectiveMachineAllocations(machine).some((a) => {
    const deckText = a.deck === 'upper' ? 'upper deck' : a.deck === 'lower' ? 'lower deck' : '';
    return (
      a.partyName.toLowerCase().includes(q) ||
      a.qualityName.toLowerCase().includes(q) ||
      (deckText && deckText.includes(q)) ||
      (typeof a.pulleySize === 'string' && a.pulleySize.toLowerCase().includes(q)) ||
      (typeof a.tpi === 'number' && `${a.tpi} tpi`.includes(q))
    );
  });
}

/**
 * Calculates live textile mill machine fleet capacity and party-wise production forecasts:
 * - Pulls live party raw material balance stock (Poly + Cotton) directly from approved YarnEntry records.
 * - Supports multi-party + quality + allotted spindle splits on EVERY machine type (plus TPI on TFO machines).
 * - Prevents double-counting across stages: Primary machines (TFO, S&Z, Intermingle) drive finished
 *   party output; Preparatory/Finishing machines (Combinator, S&Z Bobbin Filler, Rewinder) track
 *   support capacity and flag feeder bottlenecks when preparatory capacity < primary demand.
 */
export function buildPartyProductionForecast(params: {
  parties: Party[];
  entries: YarnEntry[];
  machines: Machine[];
  horizonDays: number;
  asOfDate: string;
}): PartyProductionForecastReport {
  const { parties, entries, machines, asOfDate } = params;
  const horizonDays = Math.max(1, Math.min(365, Math.round(Number(params.horizonDays) || 30)));

  const approvedMachines = machines.filter((m) => m.approvalStatus === 'approved');

  // 1. Fleet summary across all 6 machine types in exact mill order
  const fleetByType: MachineFleetTypeSummary[] = MACHINE_TYPE_ORDER.map((machineType) => {
    const meta = MACHINE_TYPE_CATALOG[machineType];
    const ofType = approvedMachines.filter((m) => m.machineType === machineType);
    let runningCount = 0;
    let idleCount = 0;
    let maintenanceCount = 0;
    let confirmedSpindlesCount = 0;
    let totalSpindles = 0;
    let effectiveDailyKg = 0;

    for (const m of ofType) {
      if (m.runStatus === 'running') runningCount += 1;
      else if (m.runStatus === 'idle') idleCount += 1;
      else maintenanceCount += 1;

      if (m.spindleConfirmed && typeof m.spindleCount === 'number' && m.spindleCount > 0) {
        confirmedSpindlesCount += 1;
        totalSpindles += m.spindleCount;
      }
      effectiveDailyKg = round2(effectiveDailyKg + calculateMachineDailyOutputKg(m));
    }

    return {
      machineType,
      label: meta.label,
      shortLabel: meta.shortLabel,
      stage: meta.stage,
      totalCount: ofType.length,
      runningCount,
      idleCount,
      maintenanceCount,
      confirmedSpindlesCount,
      totalSpindles,
      effectiveDailyKg,
    };
  });

  const runningMachines = approvedMachines.filter((m) => m.runStatus === 'running').length;
  const idleMachines = approvedMachines.filter((m) => m.runStatus === 'idle').length;
  const maintenanceMachines = approvedMachines.filter((m) => m.runStatus === 'maintenance').length;
  const spindleConfirmedMachines = approvedMachines.filter(
    (m) => m.spindleConfirmed && typeof m.spindleCount === 'number' && m.spindleCount > 0
  ).length;
  const spindleUnconfirmedMachines = approvedMachines.length - spindleConfirmedMachines;
  const totalConfirmedSpindles = approvedMachines.reduce(
    (sum, m) => sum + (m.spindleConfirmed && typeof m.spindleCount === 'number' && m.spindleCount > 0 ? m.spindleCount : 0),
    0
  );

  let totalPrimaryDailyKg = 0;
  let totalAuxiliaryDailyKg = 0;
  for (const m of approvedMachines) {
    const out = calculateMachineDailyOutputKg(m);
    if (isPrimaryProductionMachine(m.machineType)) {
      totalPrimaryDailyKg = round2(totalPrimaryDailyKg + out);
    } else {
      totalAuxiliaryDailyKg = round2(totalAuxiliaryDailyKg + out);
    }
  }

  // 2. Compute live raw material closing stock per active party as of `asOfDate`
  const activeParties = parties.filter((p) => !p.vetoHidden);
  const stockByParty = new Map<string, { poly: number; cotton: number; total: number }>();
  for (const p of activeParties) {
    stockByParty.set(p.id, {
      poly: Number(p.openingStockPolyKg) || 0,
      cotton: Number(p.openingStockCottonKg) || 0,
      total: (Number(p.openingStockPolyKg) || 0) + (Number(p.openingStockCottonKg) || 0),
    });
  }

  for (const entry of entries) {
    if (entry.status !== 'approved') continue;
    if (asOfDate && entry.entryDate > asOfDate) continue;
    const bucket = stockByParty.get(entry.partyId);
    if (!bucket) continue;
    const poly = Number(entry.polyWeightKg) || 0;
    const cotton = Number(entry.cottonWeightKg) || 0;
    const combined = getCombinedPolyCottonWeight(entry);
    if (entry.entryType === 'receive') {
      bucket.poly += poly;
      bucket.cotton += cotton;
      bucket.total += combined;
    } else if (entry.entryType === 'return' || entry.entryType === 'dispatch') {
      bucket.poly -= poly;
      bucket.cotton -= cotton;
      bucket.total -= combined;
    }
  }

  // 3. Group multi-party machine allocations by partyId (splitting daily output proportionally by allotted spindles)
  interface PartyAllocBucket {
    machineMap: Map<string, Machine>;
    details: PartyMachineAllocationDetail[];
    allottedSpindlesTotal: number;
    primaryDailyOutputKg: number;
    auxiliaryDailyCapacityKg: number;
    feederDailyCapacityKg: number;
    hasFeederAssigned: boolean;
    combinatorRatedDailyKg: number;
    combinatorCodesSet: Set<string>;
    runningCombinatorCodesSet: Set<string>;
    tfoRatedDailyKg: number;
    specSet: Set<string>;
  }

  const partyBuckets = new Map<string, PartyAllocBucket>();
  const getOrCreateBucket = (pid: string): PartyAllocBucket => {
    let b = partyBuckets.get(pid);
    if (!b) {
      b = {
        machineMap: new Map<string, Machine>(),
        details: [],
        allottedSpindlesTotal: 0,
        primaryDailyOutputKg: 0,
        auxiliaryDailyCapacityKg: 0,
        feederDailyCapacityKg: 0,
        hasFeederAssigned: false,
        combinatorRatedDailyKg: 0,
        combinatorCodesSet: new Set<string>(),
        runningCombinatorCodesSet: new Set<string>(),
        tfoRatedDailyKg: 0,
        specSet: new Set<string>(),
      };
      partyBuckets.set(pid, b);
    }
    return b;
  };

  let fleetCombinatorRatedDailyKg = 0;
  let fleetTfoRatedDailyKg = 0;

  for (const m of approvedMachines) {
    const machineDailyOut = calculateMachineDailyOutputKg(m);
    if (m.machineType === 'combinator') {
      fleetCombinatorRatedDailyKg = round2(fleetCombinatorRatedDailyKg + machineDailyOut);
    } else if (m.machineType === 'tfo') {
      fleetTfoRatedDailyKg = round2(fleetTfoRatedDailyKg + machineDailyOut);
    }

    const allocs = getEffectiveMachineAllocations(m);
    if (allocs.length === 0) continue;
    const isPrimary = isPrimaryProductionMachine(m.machineType);
    const isFeeder = isPreparatoryFeederMachine(m.machineType);

    for (const alloc of allocs) {
      const b = getOrCreateBucket(alloc.partyId);
      b.machineMap.set(m.id, m);
      const allocDaily = calculateAllocationDailyOutputKg(m, alloc, allocs);
      b.allottedSpindlesTotal += Math.max(0, Math.round(Number(alloc.allottedSpindles) || 0));

      const quality = alloc.qualityName.trim();
      if (quality) {
        b.specSet.add(quality);
      }

      b.details.push({
        machineId: m.id,
        machineCode: m.code,
        machineType: m.machineType,
        qualityName: quality,
        allottedSpindles: Math.max(0, Math.round(Number(alloc.allottedSpindles) || 0)),
        ...(m.machineType === 'tfo' && (alloc.deck === 'upper' || alloc.deck === 'lower') ? { deck: alloc.deck } : {}),
        ...(m.machineType === 'tfo' && typeof alloc.pulleySize === 'string' && alloc.pulleySize.trim()
          ? { pulleySize: alloc.pulleySize.trim() }
          : {}),
        ...(m.machineType === 'tfo' && typeof alloc.tpi === 'number' && alloc.tpi > 0 ? { tpi: alloc.tpi } : {}),
        dailyOutputKg: allocDaily,
        isPrimaryStage: isPrimary,
      });

      if (m.machineType === 'combinator') {
        b.combinatorCodesSet.add(m.code);
        if (m.runStatus === 'running' && allocDaily > 0) {
          b.runningCombinatorCodesSet.add(m.code);
          b.combinatorRatedDailyKg = round2(b.combinatorRatedDailyKg + allocDaily);
        }
      } else if (m.machineType === 'tfo') {
        b.tfoRatedDailyKg = round2(b.tfoRatedDailyKg + allocDaily);
      }

      if (isPrimary) {
        b.primaryDailyOutputKg = round2(b.primaryDailyOutputKg + allocDaily);
      } else {
        b.auxiliaryDailyCapacityKg = round2(b.auxiliaryDailyCapacityKg + allocDaily);
        if (isFeeder) {
          b.hasFeederAssigned = true;
          b.feederDailyCapacityKg = round2(b.feederDailyCapacityKg + allocDaily);
        }
      }
    }
  }

  // 4. Build Party-wise Production Forecast rows with Raw Material -> Combinator -> TFO dependency chain
  const rows: PartyProductionForecastRow[] = activeParties.map((party) => {
    const stock = stockByParty.get(party.id) ?? { poly: 0, cotton: 0, total: 0 };
    const balancePolyKg = round2(stock.poly);
    const balanceCottonKg = round2(stock.cotton);
    const balanceTotalKg = round2(stock.total);
    const rawMaterialAvailableKg = round2(Math.max(0, balanceTotalKg));
    const bucket = partyBuckets.get(party.id);
    const assignedMachines = bucket ? Array.from(bucket.machineMap.values()) : [];

    const primaryMachinesCount = assignedMachines.filter((m) => isPrimaryProductionMachine(m.machineType)).length;
    const auxiliaryMachinesCount = assignedMachines.length - primaryMachinesCount;
    const primaryDailyOutputKg = bucket ? bucket.primaryDailyOutputKg : 0;
    const auxiliaryDailyCapacityKg = bucket ? bucket.auxiliaryDailyCapacityKg : 0;
    const feederDailyCapacityKg = bucket ? bucket.feederDailyCapacityKg : 0;
    const hasFeederAssigned = bucket ? bucket.hasFeederAssigned : false;

    // Stage 1: Combinator production depends directly on available live raw material stock
    const combinatorCodes = bucket ? Array.from(bucket.combinatorCodesSet) : [];
    const runningCombinatorCodes = bucket ? Array.from(bucket.runningCombinatorCodesSet) : [];
    const combinatorRatedDailyKg = bucket ? bucket.combinatorRatedDailyKg : 0;

    let combinatorEffectiveDailyKg = 0;
    let combinatorHorizonOutputKg = 0;
    let combinatorRawDaysRemaining: number | null = null;
    let combinatorStatus: CombinatorDependencyStatus = 'no_combinator';

    if (combinatorRatedDailyKg <= 0) {
      combinatorStatus = combinatorCodes.length > 0 ? 'idle' : 'no_combinator';
    } else if (rawMaterialAvailableKg <= 0) {
      combinatorEffectiveDailyKg = 0;
      combinatorHorizonOutputKg = 0;
      combinatorRawDaysRemaining = 0;
      combinatorStatus = 'no_raw_material';
    } else {
      combinatorEffectiveDailyKg = round2(Math.min(combinatorRatedDailyKg, rawMaterialAvailableKg));
      combinatorHorizonOutputKg = round2(
        Math.min(round2(combinatorRatedDailyKg * horizonDays), rawMaterialAvailableKg)
      );
      combinatorRawDaysRemaining = round2(rawMaterialAvailableKg / combinatorRatedDailyKg);
      combinatorStatus =
        combinatorRawDaysRemaining < 3 || rawMaterialAvailableKg < round2(combinatorRatedDailyKg * horizonDays)
          ? 'low_raw_material'
          : 'active';
    }

    // Stage 2: TFO production depends directly on Combinator production
    const tfoRatedDailyKg = bucket ? bucket.tfoRatedDailyKg : 0;
    let tfoEffectiveDailyKg = 0;
    let tfoHorizonOutputKg = 0;
    let tfoShortfallDailyKg = 0;
    let tfoDependencyStatus: TfoDependencyStatus = 'no_tfo';

    if (tfoRatedDailyKg > 0) {
      tfoEffectiveDailyKg = round2(Math.min(tfoRatedDailyKg, combinatorEffectiveDailyKg));
      tfoHorizonOutputKg = round2(
        Math.min(round2(tfoRatedDailyKg * horizonDays), combinatorHorizonOutputKg)
      );
      tfoShortfallDailyKg = round2(Math.max(0, tfoRatedDailyKg - tfoEffectiveDailyKg));

      if (combinatorRatedDailyKg <= 0) {
        tfoDependencyStatus = 'blocked_no_combinator';
      } else if (rawMaterialAvailableKg <= 0) {
        tfoDependencyStatus = 'blocked_no_raw';
      } else if (tfoEffectiveDailyKg < tfoRatedDailyKg) {
        tfoDependencyStatus = 'combinator_bottleneck';
      } else {
        tfoDependencyStatus = 'synced';
      }
    }

    const nonTfoPrimaryDailyKg = round2(Math.max(0, primaryDailyOutputKg - tfoRatedDailyKg));
    const effectivePrimaryDailyOutputKg = round2(nonTfoPrimaryDailyKg + tfoEffectiveDailyKg);

    const feederBottleneck =
      primaryDailyOutputKg > 0 && hasFeederAssigned && feederDailyCapacityKg < primaryDailyOutputKg;
    const horizonOutputKg = round2(primaryDailyOutputKg * horizonDays);
    const daysToClearStock =
      balanceTotalKg > 0 && primaryDailyOutputKg > 0
        ? Math.ceil(balanceTotalKg / primaryDailyOutputKg)
        : null;
    const projectedCompletionDate =
      daysToClearStock != null ? addDaysIso(asOfDate, daysToClearStock) : null;

    const basisPool = assignedMachines.filter((m) => isPrimaryProductionMachine(m.machineType));
    const effectivePool = basisPool.length > 0 ? basisPool : assignedMachines;
    let spindleBasis: PartyProductionForecastRow['spindleBasis'] = 'unassigned';
    if (effectivePool.length > 0) {
      const confirmedCnt = effectivePool.filter(
        (m) => m.spindleConfirmed && typeof m.spindleCount === 'number' && m.spindleCount > 0
      ).length;
      if (confirmedCnt === effectivePool.length) spindleBasis = 'confirmed';
      else if (confirmedCnt > 0) spindleBasis = 'mixed';
      else spindleBasis = 'estimated_tbd';
    }

    return {
      partyId: party.id,
      partyName: party.name,
      phone: party.phone,
      balancePolyKg,
      balanceCottonKg,
      balanceTotalKg,
      assignedMachines,
      primaryMachinesCount,
      auxiliaryMachinesCount,
      allottedSpindlesTotal: bucket ? bucket.allottedSpindlesTotal : 0,
      allocationDetails: bucket ? bucket.details : [],
      primaryDailyOutputKg,
      auxiliaryDailyCapacityKg,
      feederBottleneck,
      horizonOutputKg,
      daysToClearStock,
      projectedCompletionDate,
      spindleBasis,
      yarnSpecs: bucket ? Array.from(bucket.specSet) : [],
      rawMaterialAvailableKg,
      combinatorCodes,
      runningCombinatorCodes,
      combinatorRatedDailyKg,
      combinatorEffectiveDailyKg,
      combinatorHorizonOutputKg,
      combinatorRawDaysRemaining,
      combinatorStatus,
      tfoRatedDailyKg,
      tfoEffectiveDailyKg,
      tfoHorizonOutputKg,
      tfoShortfallDailyKg,
      tfoDependencyStatus,
      effectivePrimaryDailyOutputKg,
    };
  });

  rows.sort(
    (a, b) =>
      b.primaryDailyOutputKg - a.primaryDailyOutputKg ||
      b.balanceTotalKg - a.balanceTotalKg ||
      a.partyName.localeCompare(b.partyName)
  );

  const assignedPartiesCount = rows.filter((r) => r.assignedMachines.length > 0).length;
  const totalHorizonForecastKg = round2(
    rows.reduce((sum, r) => sum + r.horizonOutputKg, 0)
  );

  const combinatorEffectiveTotal = round2(
    rows.reduce((sum, r) => sum + r.combinatorEffectiveDailyKg, 0)
  );
  const combinatorHorizonTotal = round2(
    rows.reduce((sum, r) => sum + r.combinatorHorizonOutputKg, 0)
  );
  const tfoEffectiveTotal = round2(
    rows.reduce((sum, r) => sum + r.tfoEffectiveDailyKg, 0)
  );
  const tfoHorizonTotal = round2(
    rows.reduce((sum, r) => sum + r.tfoHorizonOutputKg, 0)
  );

  const dependencyPipeline: MachineDependencyPipelineSummary = {
    totalRawMaterialKg: round2(rows.reduce((sum, r) => sum + r.rawMaterialAvailableKg, 0)),
    rawStockBackingCombinatorsKg: round2(
      rows
        .filter((r) => r.combinatorRatedDailyKg > 0)
        .reduce((sum, r) => sum + r.rawMaterialAvailableKg, 0)
    ),
    combinatorRatedDailyKg: fleetCombinatorRatedDailyKg,
    combinatorEffectiveDailyKg: combinatorEffectiveTotal,
    combinatorHorizonOutputKg: combinatorHorizonTotal,
    tfoRatedDailyKg: fleetTfoRatedDailyKg,
    tfoEffectiveDailyKg: tfoEffectiveTotal,
    tfoHorizonOutputKg: tfoHorizonTotal,
    tfoShortfallDailyKg: round2(Math.max(0, fleetTfoRatedDailyKg - tfoEffectiveTotal)),
    combinatorStarvedPartiesCount: rows.filter((r) => r.combinatorStatus === 'no_raw_material').length,
    combinatorLowRawPartiesCount: rows.filter((r) => r.combinatorStatus === 'low_raw_material').length,
    tfoBlockedPartiesCount: rows.filter(
      (r) => r.tfoDependencyStatus === 'blocked_no_combinator' || r.tfoDependencyStatus === 'blocked_no_raw'
    ).length,
    tfoBottleneckPartiesCount: rows.filter((r) => r.tfoDependencyStatus === 'combinator_bottleneck').length,
    tfoSyncedPartiesCount: rows.filter((r) => r.tfoDependencyStatus === 'synced').length,
  };

  return {
    horizonDays,
    asOfDate,
    fleetByType,
    totalApprovedMachines: approvedMachines.length,
    runningMachines,
    idleMachines,
    maintenanceMachines,
    spindleConfirmedMachines,
    spindleUnconfirmedMachines,
    totalConfirmedSpindles,
    totalPrimaryDailyKg,
    totalAuxiliaryDailyKg,
    totalHorizonForecastKg,
    assignedPartiesCount,
    dependencyPipeline,
    rows,
  };
}

/**
 * Evaluates live floor-level production dependency for Combinator (depends on Raw Material)
 * and TFO (depends on Combinator production) machines using the computed forecast report.
 */
export function getMachineFloorDependencyInfo(
  machine: Machine,
  report: PartyProductionForecastReport
): MachineFloorDependencyInfo | null {
  if (machine.machineType !== 'combinator' && machine.machineType !== 'tfo') {
    return null;
  }

  const dependencyType: MachineFloorDependencyInfo['dependencyType'] =
    machine.machineType === 'combinator' ? 'raw_material' : 'combinator';
  const ratedDailyKg = calculateMachineDailyOutputKg(machine);
  const allocs = getEffectiveMachineAllocations(machine);

  if (machine.approvalStatus !== 'approved' || machine.runStatus !== 'running' || ratedDailyKg <= 0) {
    return {
      dependencyType,
      ratedDailyKg,
      effectiveDailyKg: 0,
      status: 'idle',
      rawMaterialAvailableKg: 0,
      rawDaysRemaining: null,
      feedingCombinatorCodes: [],
      combinatorFeedDailyKg: 0,
      affectedPartyNames: [],
    };
  }

  if (allocs.length === 0) {
    return {
      dependencyType,
      ratedDailyKg,
      effectiveDailyKg: 0,
      status: 'unassigned',
      rawMaterialAvailableKg: 0,
      rawDaysRemaining: null,
      feedingCombinatorCodes: [],
      combinatorFeedDailyKg: 0,
      affectedPartyNames: [],
    };
  }

  const rowByPartyId = new Map(report.rows.map((r) => [r.partyId, r]));
  const seenParties = new Set<string>();
  const affectedPartyNames: string[] = [];

  if (machine.machineType === 'combinator') {
    let effectiveDailyKg = 0;
    let totalRawKg = 0;
    let minRawDays: number | null = null;
    let hasNoRaw = false;
    let hasLowRaw = false;
    let allNoRaw = true;

    for (const alloc of allocs) {
      const row = rowByPartyId.get(alloc.partyId);
      const allocRated = calculateAllocationDailyOutputKg(machine, alloc, allocs);
      if (!row) {
        hasNoRaw = true;
        continue;
      }
      if (!seenParties.has(row.partyId)) {
        seenParties.add(row.partyId);
        totalRawKg = round2(totalRawKg + row.rawMaterialAvailableKg);
        if (row.combinatorRawDaysRemaining != null) {
          minRawDays =
            minRawDays == null
              ? row.combinatorRawDaysRemaining
              : Math.min(minRawDays, row.combinatorRawDaysRemaining);
        }
        if (row.combinatorStatus === 'no_raw_material' || row.combinatorStatus === 'low_raw_material') {
          affectedPartyNames.push(row.partyName);
        }
      }
      const ratio =
        row.combinatorRatedDailyKg > 0
          ? row.combinatorEffectiveDailyKg / row.combinatorRatedDailyKg
          : 0;
      effectiveDailyKg = round2(effectiveDailyKg + allocRated * ratio);
      if (row.rawMaterialAvailableKg > 0) {
        allNoRaw = false;
      } else {
        hasNoRaw = true;
      }
      if (row.combinatorStatus === 'low_raw_material') {
        hasLowRaw = true;
      }
    }

    const status: MachineFloorDependencyInfo['status'] = allNoRaw
      ? 'no_raw_material'
      : hasNoRaw || hasLowRaw
      ? 'low_raw_material'
      : 'active';

    return {
      dependencyType: 'raw_material',
      ratedDailyKg,
      effectiveDailyKg: round2(Math.min(ratedDailyKg, effectiveDailyKg)),
      status,
      rawMaterialAvailableKg: totalRawKg,
      rawDaysRemaining: minRawDays,
      feedingCombinatorCodes: [],
      combinatorFeedDailyKg: 0,
      affectedPartyNames,
    };
  }

  // TFO machine: depends directly on Combinator production for its allocated party/parties
  let effectiveDailyKg = 0;
  let totalRawKg = 0;
  let totalCombinatorFeedKg = 0;
  const combCodeSet = new Set<string>();
  let anyBlockedNoRaw = false;
  let anyBlockedNoComb = false;
  let anyBottleneck = false;

  for (const alloc of allocs) {
    const row = rowByPartyId.get(alloc.partyId);
    const allocRated = calculateAllocationDailyOutputKg(machine, alloc, allocs);
    if (!row) {
      anyBlockedNoComb = true;
      continue;
    }
    if (!seenParties.has(row.partyId)) {
      seenParties.add(row.partyId);
      totalRawKg = round2(totalRawKg + row.rawMaterialAvailableKg);
      totalCombinatorFeedKg = round2(totalCombinatorFeedKg + row.combinatorEffectiveDailyKg);
      for (const code of row.runningCombinatorCodes) {
        combCodeSet.add(code);
      }
      if (row.tfoDependencyStatus !== 'synced' && row.tfoDependencyStatus !== 'no_tfo') {
        affectedPartyNames.push(row.partyName);
      }
    }

    const ratio =
      row.tfoRatedDailyKg > 0 ? row.tfoEffectiveDailyKg / row.tfoRatedDailyKg : 0;
    effectiveDailyKg = round2(effectiveDailyKg + allocRated * ratio);

    if (row.tfoDependencyStatus === 'blocked_no_raw') {
      anyBlockedNoRaw = true;
    } else if (row.tfoDependencyStatus === 'blocked_no_combinator') {
      anyBlockedNoComb = true;
    } else if (row.tfoDependencyStatus === 'combinator_bottleneck') {
      anyBottleneck = true;
    }
  }

  const clampedEffective = round2(Math.min(ratedDailyKg, effectiveDailyKg));
  let status: MachineFloorDependencyInfo['status'] = 'synced';
  if (clampedEffective <= 0) {
    status = anyBlockedNoRaw ? 'blocked_no_raw' : 'blocked_no_combinator';
  } else if (clampedEffective < ratedDailyKg || anyBottleneck || anyBlockedNoComb || anyBlockedNoRaw) {
    status = 'combinator_bottleneck';
  }

  return {
    dependencyType: 'combinator',
    ratedDailyKg,
    effectiveDailyKg: clampedEffective,
    status,
    rawMaterialAvailableKg: totalRawKg,
    rawDaysRemaining: null,
    feedingCombinatorCodes: Array.from(combCodeSet),
    combinatorFeedDailyKg: totalCombinatorFeedKg,
    affectedPartyNames,
  };
}

export const QUALITY_DEFECT_TYPES: readonly string[] = [
  'None / Clean',
  'Denier / Count Out of Spec',
  'High Moisture Regain',
  'Shade / Lot Variation',
  'Weak Yarn / Excess Breakage',
  'Oil Stains / Contamination',
  'Damaged Cones / Cartons',
  'Uneven Twist / Hairiness',
];

/**
 * Calculates percentage variance between target spec (Denier or Count) and measured lab reading.
 */
export function calculateSpecVariancePct(specValue: number, actualValue: number): number {
  const spec = Number(specValue) || 0;
  const actual = Number(actualValue) || 0;
  if (spec <= 0) return 0;
  return round2(((actual - spec) / spec) * 100);
}

/**
 * Maps approved Inward Receive entries to their latest Quality Inspection status,
 * producing mill-wide KPIs and per-party QC clearance metrics for Dispatch & Return.
 */
export function buildQualitySummary(
  entries: YarnEntry[],
  qualityChecks: QualityCheck[]
): QualitySummaryReport {
  const inwardReceives = entries
    .filter((e) => e.entryType === 'receive' && e.status === 'approved')
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.createdAtMs - a.createdAtMs);

  const checksByEntry = new Map<string, QualityCheck[]>();
  for (const qc of qualityChecks) {
    const list = checksByEntry.get(qc.entryId) ?? [];
    list.push(qc);
    checksByEntry.set(qc.entryId, list);
  }
  for (const list of checksByEntry.values()) {
    list.sort((a, b) => b.updatedAtMs - a.updatedAtMs || b.createdAtMs - a.createdAtMs);
  }

  let awaitingQcCount = 0;
  let passedLotsCount = 0;
  let holdLotsCount = 0;
  let rejectedLotsCount = 0;
  let pendingApprovalCount = 0;
  let totalInspectedKg = 0;
  let totalPassedKg = 0;
  let totalRejectedKg = 0;

  const byPartyId: Record<string, PartyQualityStatus> = {};

  const queue: QualityLotQueueItem[] = inwardReceives.map((entry) => {
    const list = checksByEntry.get(entry.id) ?? [];
    const latestApprovedCheck = list.find((c) => c.approvalStatus === 'approved') ?? null;
    const latestPendingCheck = list.find((c) => c.approvalStatus === 'pending') ?? null;
    const latestAnyCheck = latestPendingCheck ?? latestApprovedCheck ?? list[0] ?? null;

    let queueStatus: QualityLotQueueItem['queueStatus'] = 'awaiting_qc';
    if (latestApprovedCheck) {
      queueStatus = latestApprovedCheck.verdict;
      totalInspectedKg = round2(totalInspectedKg + latestApprovedCheck.inspectedWeightKg);
      totalPassedKg = round2(totalPassedKg + latestApprovedCheck.passedWeightKg);
      totalRejectedKg = round2(totalRejectedKg + latestApprovedCheck.rejectedWeightKg);
    } else if (latestPendingCheck) {
      queueStatus = 'pending_approval';
      pendingApprovalCount += 1;
    }

    if (queueStatus === 'awaiting_qc') awaitingQcCount += 1;
    else if (queueStatus === 'passed') passedLotsCount += 1;
    else if (queueStatus === 'hold') holdLotsCount += 1;
    else if (queueStatus === 'rejected') rejectedLotsCount += 1;

    if (!byPartyId[entry.partyId]) {
      byPartyId[entry.partyId] = {
        partyId: entry.partyId,
        partyName: entry.partyName,
        totalLots: 0,
        awaitingQcLots: 0,
        passedLots: 0,
        holdLots: 0,
        rejectedLots: 0,
        passedWeightKg: 0,
        rejectedWeightKg: 0,
      };
    }

    const bucket = byPartyId[entry.partyId];
    bucket.totalLots += 1;
    if (queueStatus === 'awaiting_qc' || queueStatus === 'pending_approval') {
      bucket.awaitingQcLots += 1;
    } else if (queueStatus === 'passed') {
      bucket.passedLots += 1;
    } else if (queueStatus === 'hold') {
      bucket.holdLots += 1;
    } else if (queueStatus === 'rejected') {
      bucket.rejectedLots += 1;
    }
    if (latestApprovedCheck) {
      bucket.passedWeightKg = round2(bucket.passedWeightKg + latestApprovedCheck.passedWeightKg);
      bucket.rejectedWeightKg = round2(bucket.rejectedWeightKg + latestApprovedCheck.rejectedWeightKg);
    }

    return {
      entry,
      latestApprovedCheck,
      latestAnyCheck,
      queueStatus,
    };
  });

  const decidedCount = passedLotsCount + holdLotsCount + rejectedLotsCount;
  const passRatePct = decidedCount > 0 ? round2((passedLotsCount / decidedCount) * 100) : 0;

  return {
    totalInwardLots: inwardReceives.length,
    awaitingQcCount,
    passedLotsCount,
    holdLotsCount,
    rejectedLotsCount,
    pendingApprovalCount,
    passRatePct,
    totalInspectedKg,
    totalPassedKg,
    totalRejectedKg,
    queue,
    byPartyId,
  };
}

export interface VetoBillLineInput {
  qualityName: string;
  dispatchKg: number;
  ratePerKg: number;
  challanNos?: string[];
}

export type VetoBillPaymentAction = 'mark_paid' | 'set_partial' | 'reopen_pending';

function addDaysToIsoDate(isoDate: string, days: number): string {
  const baseMs = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) return isoDate;
  const target = new Date(baseMs + Math.max(0, Math.round(days)) * 86400000);
  return target.toISOString().slice(0, 10);
}

/**
 * Pure builder for an Admin Veto Monthly Bill (bypasses dispatch-link lock, 1-bill/month lock,
 * and Paid Check approval queue when Admin chooses direct Partial or Paid status).
 * Always enforces fixed 5% GST and keeps paidAmountInr <= totalAmountInr.
 */
export function buildVetoBillDraft(params: {
  billNo: string;
  party: Party;
  billedByPartyName?: string;
  billingMonth: string; // YYYY-MM
  issueDate: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD
  lineItems: VetoBillLineInput[];
  initialPaymentStatus?: PaymentStatus;
  initialPaidAmountInr?: number;
  paymentNote?: string;
  vetoReason?: string;
  createdBy: string;
  approvedByName?: string;
}): Omit<MonthlyBill, 'id' | 'syncState'> {
  const normalizedItems: BillQualityLineItem[] = params.lineItems
    .slice(0, 25)
    .map((item) => {
      const dispatchKg = round2(Math.max(0, Number(item.dispatchKg) || 0));
      const ratePerKg = round2(Math.max(0, Number(item.ratePerKg) || 0));
      return {
        qualityName: item.qualityName.trim().slice(0, 80) || 'Combined Yarn',
        dispatchKg,
        ratePerKg,
        amountInr: round2(dispatchKg * ratePerKg),
        ...(item.challanNos && item.challanNos.length > 0 ? { challanNos: item.challanNos.slice(0, 25) } : {}),
      };
    })
    .filter((item) => item.dispatchKg > 0 && item.ratePerKg > 0);

  const totals = calculateMonthlyBillTotals(normalizedItems);
  const resolvedDueDate =
    params.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(params.dueDate)
      ? params.dueDate
      : addDaysToIsoDate(params.issueDate, params.party.creditDays ?? 30);

  const requestedStatus: PaymentStatus = params.initialPaymentStatus ?? 'pending';
  let paidAmountInr = 0;
  let paymentStatus: PaymentStatus = 'pending';
  let paymentApprovalStatus: MonthlyBill['paymentApprovalStatus'] = 'none';

  if (requestedStatus === 'paid' && totals.totalAmountInr > 0) {
    paidAmountInr = totals.totalAmountInr;
    paymentStatus = 'paid';
    paymentApprovalStatus = 'approved';
  } else if (requestedStatus === 'partial' && totals.totalAmountInr > 0) {
    const clamped = round2(Math.min(totals.totalAmountInr, Math.max(0, Number(params.initialPaidAmountInr) || 0)));
    if (clamped >= totals.totalAmountInr) {
      paidAmountInr = totals.totalAmountInr;
      paymentStatus = 'paid';
      paymentApprovalStatus = 'approved';
    } else if (clamped > 0) {
      paidAmountInr = clamped;
      paymentStatus = 'partial';
      paymentApprovalStatus = 'approved';
    }
  }

  const trimmedReason = (params.vetoReason ?? '').trim().slice(0, 240) || 'Admin Veto Billing Override';
  const trimmedNote = (params.paymentNote ?? '').trim().slice(0, 240);
  const approvedNow = paymentApprovalStatus === 'approved';

  return {
    billNo: params.billNo.trim().slice(0, 40),
    partyId: params.party.id,
    partyName: params.party.name,
    billedByPartyName: resolveBilledByPartyName(params.billedByPartyName),
    billingMonth: params.billingMonth,
    linkedDispatchIds: [],
    linkedChallanNos: [],
    totalDispatchKg: totals.totalDispatchKg,
    subtotalInr: totals.subtotalInr,
    gstPct: FIXED_BILLING_GST_PCT,
    totalAmountInr: totals.totalAmountInr,
    paidAmountInr,
    issueDate: params.issueDate,
    dueDate: resolvedDueDate,
    paymentStatus,
    paymentApprovalStatus,
    ...(trimmedNote ? { paymentNote: trimmedNote } : {}),
    ...(approvedNow
      ? {
          paidApprovedBy: params.createdBy,
          paidApprovedByName: (params.approvedByName ?? 'Admin (Veto)').slice(0, 100),
        }
      : {}),
    lineItems: normalizedItems,
    isVetoBill: true,
    vetoReason: trimmedReason,
    createdBy: params.createdBy,
  };
}

/**
 * Pure Admin Veto Payment Override transition (bypasses Paid Check approval queue).
 */
export function applyVetoBillPaymentOverride(
  bill: MonthlyBill,
  params: {
    action: VetoBillPaymentAction;
    partialAmountInr?: number;
    paymentNote?: string;
    vetoReason?: string;
    adminUid: string;
    adminName: string;
  }
): MonthlyBill {
  const trimmedReason = (params.vetoReason ?? '').trim().slice(0, 240) || 'Admin Veto Payment Override';
  const trimmedNote = (params.paymentNote ?? '').trim().slice(0, 240);
  const total = round2(Math.max(0, bill.totalAmountInr));

  if (params.action === 'reopen_pending') {
    return {
      ...bill,
      paidAmountInr: 0,
      paymentStatus: 'pending',
      paymentApprovalStatus: 'none',
      paymentNote: trimmedNote || bill.paymentNote,
      paymentRejectionReason: undefined,
      isVetoBill: true,
      vetoReason: trimmedReason,
    };
  }

  if (params.action === 'set_partial') {
    const clamped = round2(Math.min(total, Math.max(0, Number(params.partialAmountInr) || 0)));
    if (clamped <= 0) {
      return {
        ...bill,
        paidAmountInr: 0,
        paymentStatus: 'pending',
        paymentApprovalStatus: 'none',
        paymentNote: trimmedNote || bill.paymentNote,
        paymentRejectionReason: undefined,
        isVetoBill: true,
        vetoReason: trimmedReason,
      };
    }
    const isFull = clamped >= total;
    return {
      ...bill,
      paidAmountInr: clamped,
      paymentStatus: isFull ? 'paid' : 'partial',
      paymentApprovalStatus: 'approved',
      paidApprovedBy: params.adminUid,
      paidApprovedByName: params.adminName.slice(0, 100),
      paymentNote: trimmedNote || bill.paymentNote,
      paymentRejectionReason: undefined,
      isVetoBill: true,
      vetoReason: trimmedReason,
    };
  }

  // mark_paid
  return {
    ...bill,
    paidAmountInr: total,
    paymentStatus: 'paid',
    paymentApprovalStatus: 'approved',
    paidApprovedBy: params.adminUid,
    paidApprovedByName: params.adminName.slice(0, 100),
    paymentNote: trimmedNote || bill.paymentNote,
    paymentRejectionReason: undefined,
    isVetoBill: true,
    vetoReason: trimmedReason,
  };
}

/**
 * Pure Admin Veto Edit transition — allows editing quality items, rates, weights, and dates
 * on ANY bill (including Paid bills) while maintaining fixed 5% GST and consistent paidAmountInr.
 */
export function applyVetoBillEdit(
  bill: MonthlyBill,
  params: {
    billedByPartyName?: string;
    lineItems: VetoBillLineInput[];
    issueDate?: string;
    dueDate?: string;
    vetoReason?: string;
  }
): MonthlyBill {
  const normalizedItems: BillQualityLineItem[] = params.lineItems
    .slice(0, 25)
    .map((item) => {
      const dispatchKg = round2(Math.max(0, Number(item.dispatchKg) || 0));
      const ratePerKg = round2(Math.max(0, Number(item.ratePerKg) || 0));
      return {
        qualityName: item.qualityName.trim().slice(0, 80) || 'Combined Yarn',
        dispatchKg,
        ratePerKg,
        amountInr: round2(dispatchKg * ratePerKg),
        ...(item.challanNos && item.challanNos.length > 0 ? { challanNos: item.challanNos.slice(0, 25) } : {}),
      };
    })
    .filter((item) => item.dispatchKg > 0 && item.ratePerKg > 0);

  const totals = calculateMonthlyBillTotals(normalizedItems);
  const nextIssueDate =
    params.issueDate && /^\d{4}-\d{2}-\d{2}$/.test(params.issueDate) ? params.issueDate : bill.issueDate;
  const nextDueDate =
    params.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(params.dueDate) ? params.dueDate : bill.dueDate;

  // Reconcile paid amount so paidAmountInr never exceeds totalAmountInr
  let nextPaid = round2(Math.min(totals.totalAmountInr, Math.max(0, bill.paidAmountInr)));
  let nextStatus: PaymentStatus = bill.paymentStatus;

  if (totals.totalAmountInr <= 0) {
    nextPaid = 0;
    nextStatus = 'pending';
  } else if (nextPaid >= totals.totalAmountInr) {
    nextPaid = totals.totalAmountInr;
    nextStatus = 'paid';
  } else if (nextPaid > 0) {
    nextStatus = 'partial';
  } else {
    nextStatus = 'pending';
  }

  return {
    ...bill,
    billedByPartyName:
      params.billedByPartyName !== undefined
        ? resolveBilledByPartyName(params.billedByPartyName)
        : resolveBilledByPartyName(bill.billedByPartyName),
    lineItems: normalizedItems,
    totalDispatchKg: totals.totalDispatchKg,
    subtotalInr: totals.subtotalInr,
    gstPct: FIXED_BILLING_GST_PCT,
    totalAmountInr: totals.totalAmountInr,
    paidAmountInr: nextPaid,
    paymentStatus: nextStatus,
    issueDate: nextIssueDate,
    dueDate: nextDueDate,
    isVetoBill: true,
    vetoReason: (params.vetoReason ?? '').trim().slice(0, 240) || bill.vetoReason || 'Admin Veto Bill Revision',
  };
}

/**
 * Resolves Polyester sub-type ('filament' | 'mono') for a polyester YarnEntry.
 * Defaults legacy polyester entries to 'filament' unless productName indicates 'mono'.
 */
export function resolvePolyesterSubType(
  entry: Pick<YarnEntry, 'materialType' | 'polyesterType' | 'productName'>
): PolyesterSubType | undefined {
  if (entry.materialType !== 'polyester') return undefined;
  if (entry.polyesterType === 'mono' || entry.polyesterType === 'filament') {
    return entry.polyesterType;
  }
  if (/\bmono\b/i.test(entry.productName || '')) {
    return 'mono';
  }
  return 'filament';
}

export function formatPolyesterTypeLabel(
  subType: PolyesterSubType | undefined,
  lang: Language = 'en'
): string {
  if (subType === 'mono') {
    return lang === 'hi' ? 'पॉलिएस्टर मोनो' : 'Polyester Mono';
  }
  return lang === 'hi' ? 'पॉलिएस्टर फिलामेंट' : 'Polyester Filament';
}

export function formatInwardProductName(
  materialType: 'polyester' | 'cotton',
  specValue: number,
  polyesterType: PolyesterSubType = 'filament'
): string {
  const cleanSpec = Number.isFinite(specValue) && specValue > 0 ? specValue : materialType === 'polyester' ? 150 : 40;
  if (materialType === 'cotton') {
    return `${cleanSpec}s Cotton Raw`;
  }
  return polyesterType === 'mono'
    ? `${cleanSpec}D Polyester Mono`
    : `${cleanSpec}D Polyester Filament`;
}

/**
 * Generates the next unique sequential Lot Number for any YarnEntry.
 * Format: LOT-YYMM-{TAG}{NNN}
 * Tags:
 *  - PF: Inward Receive Polyester Filament
 *  - PM: Inward Receive Polyester Mono
 *  - CT: Inward Receive Cotton
 *  - RT: Inward Return
 *  - DS: Outward Dispatch
 */
export function generateNextLotNo(
  entries: Pick<YarnEntry, 'lotNo'>[],
  entryDate: string,
  entryType: EntryType,
  materialType: MaterialType,
  polyesterType?: PolyesterSubType
): string {
  const yymm = /^\d{4}-\d{2}/.test(entryDate)
    ? `${entryDate.slice(2, 4)}${entryDate.slice(5, 7)}`
    : '2612';

  let tag = 'DS';
  if (entryType === 'dispatch') {
    tag = 'DS';
  } else if (entryType === 'return') {
    tag = 'RT';
  } else if (materialType === 'cotton') {
    tag = 'CT';
  } else if (polyesterType === 'mono') {
    tag = 'PM';
  } else {
    tag = 'PF';
  }

  const prefix = `LOT-${yymm}-${tag}`;
  const used = new Set<string>();
  let maxSeq = 0;

  for (const e of entries) {
    const raw = (e.lotNo ?? '').trim().toUpperCase();
    if (!raw) continue;
    used.add(raw);
    if (raw.startsWith(prefix)) {
      const suffix = raw.slice(prefix.length).replace(/^-/, '');
      const parsed = Number.parseInt(suffix, 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }

  let seq = maxSeq + 1;
  let candidate = `${prefix}${String(seq).padStart(3, '0')}`;
  while (used.has(candidate)) {
    seq += 1;
    candidate = `${prefix}${String(seq).padStart(3, '0')}`;
  }
  return candidate;
}

function createEmptyInwardStats(): InwardMaterialSectionStats {
  return {
    approvedReceiveKg: 0,
    approvedReturnKg: 0,
    netApprovedKg: 0,
    pendingKg: 0,
    lotsCount: 0,
    pendingCount: 0,
    packagesCount: 0,
    specs: [],
  };
}

/**
 * Summarizes Inward Receive & Inward Return entries into dedicated sections:
 * Polyester Filament, Polyester Mono, and Cotton.
 */
export function summarizeInwardByMaterial(entries: YarnEntry[]): InwardMaterialBreakdown {
  const pf = createEmptyInwardStats();
  const pm = createEmptyInwardStats();
  const ct = createEmptyInwardStats();
  const pfSpecs = new Set<string>();
  const pmSpecs = new Set<string>();
  const ctSpecs = new Set<string>();

  for (const entry of entries) {
    if (entry.entryType !== 'receive' && entry.entryType !== 'return') continue;
    if (entry.status === 'rejected') continue;

    let bucket: InwardMaterialSectionStats;
    let specSet: Set<string>;
    let specLabel = '';

    if (entry.materialType === 'cotton') {
      bucket = ct;
      specSet = ctSpecs;
      if (entry.cottonCount > 0) specLabel = `${entry.cottonCount}s`;
    } else {
      const subType = resolvePolyesterSubType(entry);
      if (subType === 'mono') {
        bucket = pm;
        specSet = pmSpecs;
      } else {
        bucket = pf;
        specSet = pfSpecs;
      }
      if (entry.polyDenier > 0) specLabel = `${entry.polyDenier}D`;
    }

    if (specLabel) specSet.add(specLabel);

    if (entry.status === 'pending') {
      bucket.pendingCount += 1;
      bucket.pendingKg = round2(bucket.pendingKg + entry.netWeightKg);
      continue;
    }

    bucket.lotsCount += 1;
    if (entry.entryType === 'receive') {
      bucket.approvedReceiveKg = round2(bucket.approvedReceiveKg + entry.netWeightKg);
      bucket.packagesCount += entry.bagsCount || 0;
    } else {
      bucket.approvedReturnKg = round2(bucket.approvedReturnKg + entry.netWeightKg);
    }
  }

  for (const [bucket, specSet] of [
    [pf, pfSpecs],
    [pm, pmSpecs],
    [ct, ctSpecs],
  ] as const) {
    bucket.netApprovedKg = round2(bucket.approvedReceiveKg - bucket.approvedReturnKg);
    bucket.specs = Array.from(specSet).sort((a, b) => Number.parseFloat(a) - Number.parseFloat(b));
  }

  return {
    polyesterFilament: pf,
    polyesterMono: pm,
    cotton: ct,
    totalInwardNetKg: round2(pf.netApprovedKg + pm.netApprovedKg + ct.netApprovedKg),
    totalLotsCount: pf.lotsCount + pm.lotsCount + ct.lotsCount,
  };
}





