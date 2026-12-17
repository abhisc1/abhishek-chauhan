import type {
  FactoryLayoutItem,
  FactoryLayoutPlan,
  FactoryLayoutZoneType,
  Machine,
} from '../types/textile';

export interface LayoutZoneMeta {
  type: FactoryLayoutZoneType;
  labelEn: string;
  labelHi: string;
  shortCode: string;
  defaultWidthFt: number;
  defaultHeightFt: number;
  fillHex: string;
  borderHex: string;
  textHex: string;
  isMachine: boolean;
}

export const LAYOUT_ZONE_CATALOG: Record<FactoryLayoutZoneType, LayoutZoneMeta> = {
  tfo: {
    type: 'tfo',
    labelEn: 'TFO Machine',
    labelHi: 'TFO मशीन',
    shortCode: 'TFO',
    defaultWidthFt: 18,
    defaultHeightFt: 6,
    fillHex: '#DBEAFE',
    borderHex: '#2563EB',
    textHex: '#1E3A8A',
    isMachine: true,
  },
  combinator: {
    type: 'combinator',
    labelEn: 'Combinator',
    labelHi: 'कॉम्बिनेटर',
    shortCode: 'CMB',
    defaultWidthFt: 14,
    defaultHeightFt: 6,
    fillHex: '#E0E7FF',
    borderHex: '#4F46E5',
    textHex: '#312E81',
    isMachine: true,
  },
  sz: {
    type: 'sz',
    labelEn: 'S&Z Twisting',
    labelHi: 'S&Z ट्विस्टिंग',
    shortCode: 'S&Z',
    defaultWidthFt: 14,
    defaultHeightFt: 6,
    fillHex: '#EDE9FE',
    borderHex: '#7C3AED',
    textHex: '#4C1D95',
    isMachine: true,
  },
  intermingle: {
    type: 'intermingle',
    labelEn: 'Intermingle',
    labelHi: 'इंटरमिंगल',
    shortCode: 'INT',
    defaultWidthFt: 12,
    defaultHeightFt: 6,
    fillHex: '#FCE7F3',
    borderHex: '#DB2777',
    textHex: '#831843',
    isMachine: true,
  },
  rewinder: {
    type: 'rewinder',
    labelEn: 'Rewinder / Packing',
    labelHi: 'रीवाइंडर / पैकिंग',
    shortCode: 'RWD',
    defaultWidthFt: 12,
    defaultHeightFt: 6,
    fillHex: '#CCFBF1',
    borderHex: '#0D9488',
    textHex: '#134E4A',
    isMachine: true,
  },
  godown_raw: {
    type: 'godown_raw',
    labelEn: 'Raw Yarn Godown',
    labelHi: 'कच्चा यार्न गोदाम',
    shortCode: 'RAW',
    defaultWidthFt: 24,
    defaultHeightFt: 16,
    fillHex: '#FEF3C7',
    borderHex: '#D97706',
    textHex: '#78350F',
    isMachine: false,
  },
  dispatch_bay: {
    type: 'dispatch_bay',
    labelEn: 'Dispatch / Loading Bay',
    labelHi: 'डिस्पैच / लोडिंग बे',
    shortCode: 'DSP',
    defaultWidthFt: 22,
    defaultHeightFt: 14,
    fillHex: '#D1FAE5',
    borderHex: '#059669',
    textHex: '#064E3B',
    isMachine: false,
  },
  electric_panel: {
    type: 'electric_panel',
    labelEn: 'Electric LT / APFC Panel',
    labelHi: 'इलेक्ट्रिक LT / APFC पैनल',
    shortCode: 'PWR',
    defaultWidthFt: 12,
    defaultHeightFt: 8,
    fillHex: '#FEE2E2',
    borderHex: '#DC2626',
    textHex: '#7F1D1D',
    isMachine: false,
  },
  utility_compressor: {
    type: 'utility_compressor',
    labelEn: 'Compressor & Humidifier',
    labelHi: 'कंप्रेसर व ह्यूमिडिफायर',
    shortCode: 'UTL',
    defaultWidthFt: 14,
    defaultHeightFt: 10,
    fillHex: '#CFFAFE',
    borderHex: '#0891B2',
    textHex: '#164E63',
    isMachine: false,
  },
  qc_lab: {
    type: 'qc_lab',
    labelEn: 'QC Testing Lab',
    labelHi: 'QC टेस्टिंग लैब',
    shortCode: 'QC',
    defaultWidthFt: 14,
    defaultHeightFt: 10,
    fillHex: '#ECFCCB',
    borderHex: '#65A30D',
    textHex: '#365314',
    isMachine: false,
  },
  office_gate: {
    type: 'office_gate',
    labelEn: 'Office & Entry Gate',
    labelHi: 'ऑफिस व एंट्री गेट',
    shortCode: 'OFC',
    defaultWidthFt: 16,
    defaultHeightFt: 10,
    fillHex: '#F1F5F9',
    borderHex: '#475569',
    textHex: '#0F172A',
    isMachine: false,
  },
  aisle_passage: {
    type: 'aisle_passage',
    labelEn: 'Walkway / Aisle',
    labelHi: 'रास्ता / आइल',
    shortCode: 'AIS',
    defaultWidthFt: 40,
    defaultHeightFt: 6,
    fillHex: '#F8FAFC',
    borderHex: '#94A3B8',
    textHex: '#475569',
    isMachine: false,
  },
};

export const LAYOUT_ZONE_ORDER: FactoryLayoutZoneType[] = [
  'tfo',
  'combinator',
  'sz',
  'intermingle',
  'rewinder',
  'godown_raw',
  'dispatch_bay',
  'electric_panel',
  'utility_compressor',
  'qc_lab',
  'office_gate',
  'aisle_passage',
];

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function getItemEffectiveBounds(item: FactoryLayoutItem): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  const w = item.rotation === 90 ? item.height : item.width;
  const h = item.rotation === 90 ? item.width : item.height;
  return { x: item.x, y: item.y, w, h };
}

export function snapToGrid(value: number, gridStepFt: number): number {
  const step = Math.max(1, gridStepFt || 1);
  return Math.round(value / step) * step;
}

export function clampLayoutItem(
  item: FactoryLayoutItem,
  floorWidthFt: number,
  floorLengthFt: number,
  gridStepFt = 2
): FactoryLayoutItem {
  const minW = Math.min(4, floorWidthFt);
  const minH = Math.min(4, floorLengthFt);
  const width = Math.max(minW, Math.min(floorWidthFt, round1(item.width)));
  const height = Math.max(minH, Math.min(floorLengthFt, round1(item.height)));
  const effW = item.rotation === 90 ? height : width;
  const effH = item.rotation === 90 ? width : height;

  const maxX = Math.max(0, floorWidthFt - effW);
  const maxY = Math.max(0, floorLengthFt - effH);
  const x = Math.max(0, Math.min(maxX, snapToGrid(item.x, gridStepFt)));
  const y = Math.max(0, Math.min(maxY, snapToGrid(item.y, gridStepFt)));

  return {
    ...item,
    x,
    y,
    width,
    height,
  };
}

export interface LayoutOverlapPair {
  aId: string;
  bId: string;
  aLabel: string;
  bLabel: string;
}

export function detectLayoutOverlaps(items: FactoryLayoutItem[]): LayoutOverlapPair[] {
  const overlaps: LayoutOverlapPair[] = [];
  const physical = items.filter((item) => item.zoneType !== 'aisle_passage');

  for (let i = 0; i < physical.length; i++) {
    const a = getItemEffectiveBounds(physical[i]);
    for (let j = i + 1; j < physical.length; j++) {
      const b = getItemEffectiveBounds(physical[j]);
      const intersects =
        a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      if (intersects) {
        overlaps.push({
          aId: physical[i].id,
          bId: physical[j].id,
          aLabel: physical[i].label,
          bLabel: physical[j].label,
        });
      }
    }
  }
  return overlaps;
}

export interface FactoryLayoutMetrics {
  totalFloorAreaSqFt: number;
  occupiedAreaSqFt: number;
  freeCirculationSqFt: number;
  spaceUtilizationPct: number;
  totalItemsCount: number;
  machineBlocksCount: number;
  totalPlacedKw: number;
  overlapPairs: LayoutOverlapPair[];
  zoneCounts: Record<FactoryLayoutZoneType, number>;
}

export function computeLayoutMetrics(layout: FactoryLayoutPlan): FactoryLayoutMetrics {
  const totalFloorAreaSqFt = Math.max(1, Math.round(layout.floorWidthFt * layout.floorLengthFt));
  let occupiedAreaSqFt = 0;
  let machineBlocksCount = 0;
  let totalPlacedKw = 0;

  const zoneCounts = LAYOUT_ZONE_ORDER.reduce(
    (acc, z) => {
      acc[z] = 0;
      return acc;
    },
    {} as Record<FactoryLayoutZoneType, number>
  );

  for (const item of layout.items) {
    zoneCounts[item.zoneType] = (zoneCounts[item.zoneType] ?? 0) + 1;
    if (item.zoneType !== 'aisle_passage') {
      occupiedAreaSqFt += item.width * item.height;
    }
    if (LAYOUT_ZONE_CATALOG[item.zoneType].isMachine) {
      machineBlocksCount += 1;
    }
    if (typeof item.powerKw === 'number' && Number.isFinite(item.powerKw) && item.powerKw > 0) {
      totalPlacedKw += item.powerKw;
    }
  }

  occupiedAreaSqFt = Math.round(occupiedAreaSqFt);
  const freeCirculationSqFt = Math.max(0, totalFloorAreaSqFt - occupiedAreaSqFt);
  const spaceUtilizationPct = Math.min(
    100,
    Math.round((occupiedAreaSqFt / totalFloorAreaSqFt) * 1000) / 10
  );

  return {
    totalFloorAreaSqFt,
    occupiedAreaSqFt,
    freeCirculationSqFt,
    spaceUtilizationPct,
    totalItemsCount: layout.items.length,
    machineBlocksCount,
    totalPlacedKw: Math.round(totalPlacedKw * 100) / 100,
    overlapPairs: detectLayoutOverlaps(layout.items),
    zoneCounts,
  };
}

export function mapMachineTypeToZone(machineType: Machine['machineType']): FactoryLayoutZoneType {
  switch (machineType) {
    case 'tfo':
      return 'tfo';
    case 'combinator':
      return 'combinator';
    case 'sz':
    case 'sz_bobbin_filler':
      return 'sz';
    case 'intermingle':
      return 'intermingle';
    case 'rewinder':
    default:
      return 'rewinder';
  }
}

export function autoPlaceUnplacedMachines(
  layout: FactoryLayoutPlan,
  unitMachines: Machine[]
): { updatedItems: FactoryLayoutItem[]; addedCount: number } {
  const placedMachineIds = new Set(
    layout.items.map((i) => i.linkedMachineId).filter((v): v is string => Boolean(v))
  );
  const placedLabels = new Set(layout.items.map((i) => i.label.trim().toLowerCase()));
  const unplaced = unitMachines.filter(
    (m) =>
      !placedMachineIds.has(m.id) &&
      !placedLabels.has(m.code.trim().toLowerCase()) &&
      !placedLabels.has(m.name.trim().toLowerCase())
  );

  if (unplaced.length === 0) {
    return { updatedItems: layout.items, addedCount: 0 };
  }

  const nextItems = [...layout.items];
  const step = Math.max(2, layout.gridStepFt || 2);
  let addedCount = 0;

  for (const m of unplaced) {
    if (nextItems.length >= 80) break;
    const zoneType = mapMachineTypeToZone(m.machineType);
    const meta = LAYOUT_ZONE_CATALOG[zoneType];
    const w = meta.defaultWidthFt;
    const h = meta.defaultHeightFt;

    // Scan for first non-overlapping slot on grid
    let chosenX = 2;
    let chosenY = 2;
    let foundSlot = false;

    for (let y = 2; y <= layout.floorLengthFt - h - 2 && !foundSlot; y += step) {
      for (let x = 2; x <= layout.floorWidthFt - w - 2 && !foundSlot; x += step) {
        const candidate: FactoryLayoutItem = {
          id: `fl-mach-${m.id}`,
          label: m.code,
          zoneType,
          x,
          y,
          width: w,
          height: h,
          rotation: 0,
          linkedMachineId: m.id,
          powerKw: m.machineType === 'tfo' ? 7.46 : 5.59,
          notes: m.name,
        };
        const overlaps = detectLayoutOverlaps([...nextItems, candidate]);
        if (overlaps.length === detectLayoutOverlaps(nextItems).length) {
          chosenX = x;
          chosenY = y;
          foundSlot = true;
        }
      }
    }

    nextItems.push(
      clampLayoutItem(
        {
          id: `fl-mach-${m.id}`,
          label: m.code,
          zoneType,
          x: chosenX,
          y: chosenY,
          width: w,
          height: h,
          rotation: 0,
          linkedMachineId: m.id,
          powerKw: m.machineType === 'tfo' ? 7.46 : 5.59,
          notes: m.name,
        },
        layout.floorWidthFt,
        layout.floorLengthFt,
        step
      )
    );
    addedCount += 1;
  }

  return { updatedItems: nextItems, addedCount };
}

export function createDefaultUnitLayout(unitId: string, unitName: string): FactoryLayoutPlan {
  return {
    id: `layout-${unitId}`,
    unitId,
    title: `${unitName} — Floor Layout Plan`,
    floorWidthFt: 100,
    floorLengthFt: 64,
    gridStepFt: 2,
    items: [
      {
        id: `fl-${unitId}-raw`,
        label: 'Raw Yarn Godown',
        zoneType: 'godown_raw',
        x: 2,
        y: 2,
        width: 24,
        height: 16,
        rotation: 0,
        notes: 'Inward Poly & Cotton stock',
      },
      {
        id: `fl-${unitId}-pwr`,
        label: 'Main LT & APFC Panel',
        zoneType: 'electric_panel',
        x: 84,
        y: 2,
        width: 14,
        height: 10,
        rotation: 0,
        powerKw: 0,
        notes: '3-phase incomer & capacitor bank',
      },
      {
        id: `fl-${unitId}-dsp`,
        label: 'Dispatch & Packing Bay',
        zoneType: 'dispatch_bay',
        x: 2,
        y: 48,
        width: 24,
        height: 14,
        rotation: 0,
        notes: 'Finished twisted yarn dispatch',
      },
      {
        id: `fl-${unitId}-ofc`,
        label: 'Office & Entry Gate',
        zoneType: 'office_gate',
        x: 80,
        y: 50,
        width: 18,
        height: 12,
        rotation: 0,
        powerKw: 2.2,
      },
    ],
    updatedBy: 'seed',
    updatedAtMs: Date.now(),
    syncState: 'synced',
  };
}

export const SEED_FACTORY_LAYOUTS: FactoryLayoutPlan[] = [
  {
    id: 'layout-unit-1',
    unitId: 'unit-1',
    title: 'Unit 1 — Main Twisting Hall Layout',
    floorWidthFt: 120,
    floorLengthFt: 72,
    gridStepFt: 2,
    items: [
      {
        id: 'fl-u1-raw',
        label: 'Raw Yarn Godown',
        zoneType: 'godown_raw',
        x: 2,
        y: 2,
        width: 24,
        height: 22,
        rotation: 0,
        notes: 'Polyester Filament, Mono & Cotton cones',
      },
      {
        id: 'fl-u1-tfo1',
        label: 'TFO-01',
        zoneType: 'tfo',
        x: 30,
        y: 4,
        width: 20,
        height: 6,
        rotation: 0,
        linkedMachineId: 'mach-tfo-01',
        powerKw: 7.46,
        notes: 'JC TFO — Upper & Lower Deck',
      },
      {
        id: 'fl-u1-tfo2',
        label: 'TFO-02',
        zoneType: 'tfo',
        x: 30,
        y: 14,
        width: 20,
        height: 6,
        rotation: 0,
        linkedMachineId: 'mach-tfo-02',
        powerKw: 7.46,
      },
      {
        id: 'fl-u1-tfo3',
        label: 'TFO-03',
        zoneType: 'tfo',
        x: 30,
        y: 24,
        width: 20,
        height: 6,
        rotation: 0,
        linkedMachineId: 'mach-tfo-03',
        powerKw: 7.46,
      },
      {
        id: 'fl-u1-tfo4',
        label: 'TFO-04',
        zoneType: 'tfo',
        x: 56,
        y: 4,
        width: 20,
        height: 6,
        rotation: 0,
        linkedMachineId: 'mach-tfo-04',
        powerKw: 7.46,
      },
      {
        id: 'fl-u1-tfo5',
        label: 'TFO-05',
        zoneType: 'tfo',
        x: 56,
        y: 14,
        width: 20,
        height: 6,
        rotation: 0,
        linkedMachineId: 'mach-tfo-05',
        powerKw: 7.46,
      },
      {
        id: 'fl-u1-tfo6',
        label: 'TFO-06',
        zoneType: 'tfo',
        x: 56,
        y: 24,
        width: 20,
        height: 6,
        rotation: 0,
        linkedMachineId: 'mach-tfo-06',
        powerKw: 7.46,
      },
      {
        id: 'fl-u1-aisle',
        label: 'Main Forklift & Trolley Passage',
        zoneType: 'aisle_passage',
        x: 28,
        y: 34,
        width: 72,
        height: 6,
        rotation: 0,
      },
      {
        id: 'fl-u1-cmb1',
        label: 'CMB-01 & CMB-02',
        zoneType: 'combinator',
        x: 30,
        y: 44,
        width: 20,
        height: 8,
        rotation: 0,
        linkedMachineId: 'mach-cmb-01',
        powerKw: 11.19,
      },
      {
        id: 'fl-u1-sz1',
        label: 'S&Z Twisting Bay (SZ-01 to 03)',
        zoneType: 'sz',
        x: 56,
        y: 44,
        width: 24,
        height: 8,
        rotation: 0,
        linkedMachineId: 'mach-sz-01',
        powerKw: 11.19,
      },
      {
        id: 'fl-u1-int1',
        label: 'INT-01 Intermingle',
        zoneType: 'intermingle',
        x: 30,
        y: 56,
        width: 16,
        height: 8,
        rotation: 0,
        linkedMachineId: 'mach-int-01',
        powerKw: 5.59,
      },
      {
        id: 'fl-u1-rwd1',
        label: 'RWD-01 Rewinder & Packing',
        zoneType: 'rewinder',
        x: 52,
        y: 56,
        width: 22,
        height: 8,
        rotation: 0,
        linkedMachineId: 'mach-rwd-01',
        powerKw: 4.5,
      },
      {
        id: 'fl-u1-dsp',
        label: 'Finished Dispatch Bay',
        zoneType: 'dispatch_bay',
        x: 2,
        y: 44,
        width: 24,
        height: 24,
        rotation: 0,
        notes: 'Weighing scale + vehicle loading dock',
      },
      {
        id: 'fl-u1-pwr',
        label: 'Main LT & APFC Panel',
        zoneType: 'electric_panel',
        x: 102,
        y: 2,
        width: 16,
        height: 12,
        rotation: 0,
        powerKw: 0,
        notes: '115 kW Sanctioned Load · APFC 50 kVAR',
      },
      {
        id: 'fl-u1-utl',
        label: 'Compressor & Humidifier',
        zoneType: 'utility_compressor',
        x: 102,
        y: 18,
        width: 16,
        height: 14,
        rotation: 0,
        powerKw: 25.91,
        notes: '20 HP Screw Compressor + 11 kW Air Washer',
      },
      {
        id: 'fl-u1-qc',
        label: 'QC Yarn Lab',
        zoneType: 'qc_lab',
        x: 84,
        y: 44,
        width: 16,
        height: 10,
        rotation: 0,
        powerKw: 1.5,
        notes: 'TPI tester, Denier & Count balance',
      },
      {
        id: 'fl-u1-ofc',
        label: 'Mill Office & Entry Gate',
        zoneType: 'office_gate',
        x: 102,
        y: 54,
        width: 16,
        height: 14,
        rotation: 0,
        powerKw: 2.9,
      },
    ],
    updatedBy: 'seed',
    updatedAtMs: 1733000020000,
    syncState: 'synced',
  },
  {
    id: 'layout-unit-2',
    unitId: 'unit-2',
    title: 'Unit 2 — Expansion Shed Layout',
    floorWidthFt: 96,
    floorLengthFt: 60,
    gridStepFt: 2,
    items: [
      {
        id: 'fl-u2-raw',
        label: 'Unit 2 Yarn Store',
        zoneType: 'godown_raw',
        x: 2,
        y: 2,
        width: 22,
        height: 18,
        rotation: 0,
      },
      {
        id: 'fl-u2-tfo7',
        label: 'TFO-07',
        zoneType: 'tfo',
        x: 30,
        y: 6,
        width: 20,
        height: 6,
        rotation: 0,
        linkedMachineId: 'mach-tfo-07',
        powerKw: 7.46,
      },
      {
        id: 'fl-u2-tfo8',
        label: 'TFO-08',
        zoneType: 'tfo',
        x: 30,
        y: 16,
        width: 20,
        height: 6,
        rotation: 0,
        linkedMachineId: 'mach-tfo-08',
        powerKw: 7.46,
      },
      {
        id: 'fl-u2-sz4',
        label: 'S&Z Line (SZ-04 & SZ-05)',
        zoneType: 'sz',
        x: 30,
        y: 34,
        width: 22,
        height: 8,
        rotation: 0,
        powerKw: 7.46,
      },
      {
        id: 'fl-u2-pwr',
        label: 'Unit 2 Sub-Panel (40 kW)',
        zoneType: 'electric_panel',
        x: 78,
        y: 2,
        width: 16,
        height: 10,
        rotation: 0,
      },
      {
        id: 'fl-u2-dsp',
        label: 'Unit 2 Dispatch Bay',
        zoneType: 'dispatch_bay',
        x: 2,
        y: 42,
        width: 22,
        height: 16,
        rotation: 0,
      },
      {
        id: 'fl-u2-ofc',
        label: 'Supervisor Cabin',
        zoneType: 'office_gate',
        x: 76,
        y: 44,
        width: 18,
        height: 14,
        rotation: 0,
        powerKw: 1.5,
      },
    ],
    updatedBy: 'seed',
    updatedAtMs: 1733000021000,
    syncState: 'synced',
  },
];
