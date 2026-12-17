import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Compass,
  Download,
  Grid3x3,
  Image as ImageIcon,
  Layers,
  Link2,
  Maximize2,
  Plus,
  Printer,
  RotateCw,
  Ruler,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ElectricLoadAppliance,
  FactoryLayoutItem,
  FactoryLayoutPlan,
  FactoryLayoutZoneType,
  Language,
  Machine,
  MillUnit,
  UserRole,
} from '../types/textile';
import {
  autoPlaceUnplacedMachines,
  clampLayoutItem,
  computeLayoutMetrics,
  createDefaultUnitLayout,
  getItemEffectiveBounds,
  LAYOUT_ZONE_CATALOG,
  LAYOUT_ZONE_ORDER,
  mapMachineTypeToZone,
} from '../utils/factoryLayoutMath';
import {
  deleteLayoutBlueprintPreview,
  loadLayoutBlueprintPreview,
  saveLayoutBlueprintPreview,
  type StoredFilePreview,
} from '../utils/localBillFiles';
import { formatIndianNumber } from '../utils/yarnMath';
import { exportFactoryLayoutPdf } from '../utils/exportReports';

interface FactoryLayoutViewProps {
  layouts: FactoryLayoutPlan[];
  units: MillUnit[];
  selectedUnitId: string;
  machines: Machine[];
  electricAppliances: ElectricLoadAppliance[];
  lang: Language;
  role: UserRole;
  onSaveLayout: (layout: FactoryLayoutPlan) => void;
  onSelectUnit?: (unitId: string) => void;
}

interface DragState {
  itemId: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  moved: boolean;
  currentX: number;
  currentY: number;
}

const BASE_PX_PER_FT = 5.6;

export const FactoryLayoutView: React.FC<FactoryLayoutViewProps> = ({
  layouts,
  units,
  selectedUnitId,
  machines,
  electricAppliances,
  lang,
  onSaveLayout,
  onSelectUnit,
}) => {
  const activeUnits = useMemo(
    () => units.filter((u) => u.active !== false),
    [units]
  );

  const [localUnitId, setLocalUnitId] = useState<string>(
    selectedUnitId !== 'all' ? selectedUnitId : activeUnits[0]?.id ?? 'unit-1'
  );

  useEffect(() => {
    if (selectedUnitId !== 'all' && activeUnits.some((u) => u.id === selectedUnitId)) {
      setLocalUnitId(selectedUnitId);
    } else if (!activeUnits.some((u) => u.id === localUnitId) && activeUnits[0]) {
      setLocalUnitId(activeUnits[0].id);
    }
  }, [selectedUnitId, activeUnits, localUnitId]);

  const currentUnit = useMemo(
    () => activeUnits.find((u) => u.id === localUnitId) ?? activeUnits[0],
    [activeUnits, localUnitId]
  );

  const currentUnitId = currentUnit?.id ?? 'unit-1';
  const currentUnitName = currentUnit?.name ?? 'Unit 1';

  const currentLayout: FactoryLayoutPlan = useMemo(() => {
    const found = layouts.find((l) => l.unitId === currentUnitId);
    if (found) return found;
    return createDefaultUnitLayout(currentUnitId, currentUnitName);
  }, [layouts, currentUnitId, currentUnitName]);

  const unitMachines = useMemo(
    () =>
      machines.filter(
        (m) => (m.unitId ?? 'unit-1') === currentUnitId && m.approvalStatus !== 'rejected'
      ),
    [machines, currentUnitId]
  );

  const machineById = useMemo(() => {
    const map = new Map<string, Machine>();
    for (const m of unitMachines) {
      map.set(m.id, m);
    }
    return map;
  }, [unitMachines]);

  const unitConnectedKw = useMemo(() => {
    return electricAppliances
      .filter((a) => a.unitId === currentUnitId)
      .reduce((sum, a) => sum + a.connectedKw, 0);
  }, [electricAppliances, currentUnitId]);

  const metrics = useMemo(() => computeLayoutMetrics(currentLayout), [currentLayout]);

  const overlappingIds = useMemo(() => {
    const set = new Set<string>();
    for (const pair of metrics.overlapPairs) {
      set.add(pair.aId);
      set.add(pair.bId);
    }
    return set;
  }, [metrics.overlapPairs]);

  // Canvas & UI controls
  const [selectedItemId, setSelectedItemId] = useState<string | null>(
    currentLayout.items[0]?.id ?? null
  );
  const [zoom, setZoom] = useState<number>(1);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tone: 'emerald' | 'amber' | 'rose';
    text: string;
  } | null>(null);

  // Blueprint underlay state
  const [blueprint, setBlueprint] = useState<StoredFilePreview | null>(null);
  const [blueprintOpacity, setBlueprintOpacity] = useState<number>(0.35);
  const blueprintInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setBlueprint(loadLayoutBlueprintPreview(currentUnitId));
    setSelectedItemId((prev) =>
      currentLayout.items.some((item) => item.id === prev)
        ? prev
        : currentLayout.items[0]?.id ?? null
    );
    setConfirmDeleteId(null);
  }, [currentUnitId, currentLayout.id]);

  // Floor settings editor
  const [showFloorSettings, setShowFloorSettings] = useState(false);
  const [floorDraft, setFloorDraft] = useState({
    title: currentLayout.title,
    floorWidthFt: String(currentLayout.floorWidthFt),
    floorLengthFt: String(currentLayout.floorLengthFt),
    gridStepFt: String(currentLayout.gridStepFt),
  });

  useEffect(() => {
    setFloorDraft({
      title: currentLayout.title,
      floorWidthFt: String(currentLayout.floorWidthFt),
      floorLengthFt: String(currentLayout.floorLengthFt),
      gridStepFt: String(currentLayout.gridStepFt),
    });
  }, [currentLayout.title, currentLayout.floorWidthFt, currentLayout.floorLengthFt, currentLayout.gridStepFt]);

  // Add zone modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [addDraft, setAddDraft] = useState<{
    label: string;
    zoneType: FactoryLayoutZoneType;
    width: string;
    height: string;
    x: string;
    y: string;
    linkedMachineId: string;
    powerKw: string;
    notes: string;
  }>({
    label: '',
    zoneType: 'tfo',
    width: '18',
    height: '6',
    x: '4',
    y: '4',
    linkedMachineId: '',
    powerKw: '7.46',
    notes: '',
  });
  const [addError, setAddError] = useState<string | null>(null);

  // Dragging state
  const [dragState, setDragState] = useState<DragState | null>(null);
  const pxPerFt = BASE_PX_PER_FT * zoom;
  const canvasWidthPx = Math.round(currentLayout.floorWidthFt * pxPerFt);
  const canvasHeightPx = Math.round(currentLayout.floorLengthFt * pxPerFt);

  const selectedItem = useMemo(
    () => currentLayout.items.find((i) => i.id === selectedItemId) ?? null,
    [currentLayout.items, selectedItemId]
  );

  // Persist helper
  const commitLayout = (next: Partial<FactoryLayoutPlan>) => {
    onSaveLayout({
      ...currentLayout,
      ...next,
      updatedAtMs: Date.now(),
    });
  };

  const handleUpdateSelectedItem = (patch: Partial<FactoryLayoutItem>) => {
    if (!selectedItem) return;
    const updated = currentLayout.items.map((item) => {
      if (item.id !== selectedItem.id) return item;
      return clampLayoutItem(
        { ...item, ...patch },
        currentLayout.floorWidthFt,
        currentLayout.floorLengthFt,
        currentLayout.gridStepFt
      );
    });
    commitLayout({ items: updated });
  };

  const handleNudgeSelected = (dx: number, dy: number) => {
    if (!selectedItem) return;
    const step = Math.max(1, currentLayout.gridStepFt || 2);
    handleUpdateSelectedItem({
      x: selectedItem.x + dx * step,
      y: selectedItem.y + dy * step,
    });
  };

  const handleRotateSelected = () => {
    if (!selectedItem) return;
    handleUpdateSelectedItem({
      rotation: selectedItem.rotation === 90 ? 0 : 90,
    });
  };

  const handleDeleteSelected = (itemId: string) => {
    const remaining = currentLayout.items.filter((i) => i.id !== itemId);
    commitLayout({ items: remaining });
    setConfirmDeleteId(null);
    setSelectedItemId(remaining[0]?.id ?? null);
    setFeedbackBanner({
      tone: 'amber',
      text: lang === 'hi' ? 'लेआउट ब्लॉक हटाया गया।' : 'Layout zone removed from floor plan.',
    });
  };

  const handleAutoPlaceMachines = () => {
    const { updatedItems, addedCount } = autoPlaceUnplacedMachines(currentLayout, unitMachines);
    if (addedCount === 0) {
      setFeedbackBanner({
        tone: 'emerald',
        text:
          lang === 'hi'
            ? 'इस यूनिट की सभी मशीनें पहले से लेआउट में मौजूद हैं।'
            : 'All active machines in this unit are already placed on the floor plan.',
      });
      return;
    }
    commitLayout({ items: updatedItems });
    const newest = updatedItems[updatedItems.length - 1];
    if (newest) setSelectedItemId(newest.id);
    setFeedbackBanner({
      tone: 'emerald',
      text:
        lang === 'hi'
          ? `${addedCount} मशीनें स्वतः खाली स्थान पर रखी गईं।`
          : `Auto-placed ${addedCount} unplaced machine${addedCount > 1 ? 's' : ''} onto open floor slots.`,
    });
  };

  const handleSaveFloorSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const w = Math.max(20, Math.min(600, Number(floorDraft.floorWidthFt) || 100));
    const l = Math.max(20, Math.min(600, Number(floorDraft.floorLengthFt) || 64));
    const step = Math.max(1, Math.min(10, Number(floorDraft.gridStepFt) || 2));
    const title = floorDraft.title.trim() || `${currentUnitName} — Floor Layout Plan`;
    const reclamped = currentLayout.items.map((item) => clampLayoutItem(item, w, l, step));
    commitLayout({
      title,
      floorWidthFt: w,
      floorLengthFt: l,
      gridStepFt: step,
      items: reclamped,
    });
    setShowFloorSettings(false);
    setFeedbackBanner({
      tone: 'emerald',
      text:
        lang === 'hi'
          ? `फ्लोर आकार ${w} × ${l} ft अपडेट किया गया।`
          : `Floor dimensions updated to ${w} × ${l} ft (grid ${step} ft).`,
    });
  };

  const handleOpenAddModal = (presetType?: FactoryLayoutZoneType) => {
    const zType = presetType ?? 'tfo';
    const meta = LAYOUT_ZONE_CATALOG[zType];
    setAddDraft({
      label: '',
      zoneType: zType,
      width: String(meta.defaultWidthFt),
      height: String(meta.defaultHeightFt),
      x: '4',
      y: '4',
      linkedMachineId: '',
      powerKw: meta.isMachine ? '7.46' : '0',
      notes: '',
    });
    setAddError(null);
    setShowAddModal(true);
  };

  const handleAddZoneSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (currentLayout.items.length >= 80) {
      setAddError(
        lang === 'hi'
          ? 'एक यूनिट लेआउट में अधिकतम 80 ब्लॉक हो सकते हैं।'
          : 'Maximum 80 blocks allowed per unit floor plan.'
      );
      return;
    }
    const label = addDraft.label.trim();
    if (!label) {
      setAddError(
        lang === 'hi' ? 'कृपया ब्लॉक या मशीन का नाम लिखें।' : 'Please enter a zone or machine label.'
      );
      return;
    }
    const width = Number(addDraft.width);
    const height = Number(addDraft.height);
    if (!Number.isFinite(width) || width < 4 || !Number.isFinite(height) || height < 4) {
      setAddError(
        lang === 'hi'
          ? 'चौड़ाई और लंबाई कम से कम 4 ft होनी चाहिए।'
          : 'Width and depth must be at least 4 ft.'
      );
      return;
    }

    const newItemId = `fl-${currentUnitId}-${Date.now()}`;
    const powerVal = Number(addDraft.powerKw);
    const created = clampLayoutItem(
      {
        id: newItemId,
        label,
        zoneType: addDraft.zoneType,
        x: Number(addDraft.x) || 4,
        y: Number(addDraft.y) || 4,
        width,
        height,
        rotation: 0,
        ...(addDraft.linkedMachineId ? { linkedMachineId: addDraft.linkedMachineId } : {}),
        ...(Number.isFinite(powerVal) && powerVal > 0 ? { powerKw: powerVal } : {}),
        ...(addDraft.notes.trim() ? { notes: addDraft.notes.trim() } : {}),
      },
      currentLayout.floorWidthFt,
      currentLayout.floorLengthFt,
      currentLayout.gridStepFt
    );

    commitLayout({ items: [...currentLayout.items, created] });
    setSelectedItemId(created.id);
    setShowAddModal(false);
    setAddError(null);
    setFeedbackBanner({
      tone: 'emerald',
      text:
        lang === 'hi'
          ? `"${created.label}" फ्लोर प्लान में जोड़ा गया।`
          : `Added "${created.label}" to ${currentUnitName} floor plan.`,
    });
  };

  const handleBlueprintUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFeedbackBanner({
        tone: 'rose',
        text:
          lang === 'hi'
            ? 'कृपया ब्लूप्रिंट के लिए JPG, PNG या WebP इमेज चुनें।'
            : 'Please upload a JPG, PNG, or WebP blueprint image.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const preview: StoredFilePreview = {
        fileName: file.name,
        fileType: file.type,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        dataUrl,
      };
      const saved = saveLayoutBlueprintPreview(currentUnitId, preview);
      if (!saved) {
        setFeedbackBanner({
          tone: 'rose',
          text:
            lang === 'hi'
              ? 'इमेज फाइल बहुत बड़ी है (2.5 MB से कम चुनें)।'
              : 'Blueprint image is too large for browser storage (keep under 2.5 MB).',
        });
        return;
      }
      setBlueprint(preview);
      commitLayout({ blueprintFileName: file.name });
      setFeedbackBanner({
        tone: 'emerald',
        text:
          lang === 'hi'
            ? `ब्लूप्रिंट "${file.name}" लोड किया गया।`
            : `Blueprint underlay "${file.name}" applied.`,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveBlueprint = () => {
    deleteLayoutBlueprintPreview(currentUnitId);
    setBlueprint(null);
    commitLayout({ blueprintFileName: undefined });
  };

  // Pointer drag handlers on floor items
  const handleItemPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    item: FactoryLayoutItem
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedItemId(item.id);
    setConfirmDeleteId(null);
    setDragState({
      itemId: item.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: item.x,
      origY: item.y,
      moved: false,
      currentX: item.x,
      currentY: item.y,
    });
  };

  const handleItemPointerMove = (
    e: React.PointerEvent<HTMLButtonElement>,
    item: FactoryLayoutItem
  ) => {
    if (!dragState || dragState.itemId !== item.id || dragState.pointerId !== e.pointerId) return;
    const dxPx = e.clientX - dragState.startClientX;
    const dyPx = e.clientY - dragState.startClientY;
    const moved = dragState.moved || Math.hypot(dxPx, dyPx) >= 4;
    if (!moved) return;
    const rawX = dragState.origX + dxPx / pxPerFt;
    const rawY = dragState.origY + dyPx / pxPerFt;
    const clamped = clampLayoutItem(
      { ...item, x: rawX, y: rawY },
      currentLayout.floorWidthFt,
      currentLayout.floorLengthFt,
      currentLayout.gridStepFt
    );
    setDragState((prev) =>
      prev
        ? {
            ...prev,
            moved: true,
            currentX: clamped.x,
            currentY: clamped.y,
          }
        : null
    );
  };

  const handleItemPointerUp = (
    e: React.PointerEvent<HTMLButtonElement>,
    item: FactoryLayoutItem
  ) => {
    if (!dragState || dragState.itemId !== item.id || dragState.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    const finalDrag = dragState;
    setDragState(null);
    if (finalDrag.moved && (finalDrag.currentX !== item.x || finalDrag.currentY !== item.y)) {
      const updated = currentLayout.items.map((it) =>
        it.id === item.id ? { ...it, x: finalDrag.currentX, y: finalDrag.currentY } : it
      );
      commitLayout({ items: updated });
    }
  };

  // Filtered directory list
  const filteredDirectoryItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return currentLayout.items;
    return currentLayout.items.filter((item) => {
      const meta = LAYOUT_ZONE_CATALOG[item.zoneType];
      return (
        item.label.toLowerCase().includes(q) ||
        meta.labelEn.toLowerCase().includes(q) ||
        meta.shortCode.toLowerCase().includes(q) ||
        (item.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [currentLayout.items, searchQuery]);

  // Ruler ticks (every 10 ft)
  const xTicks = useMemo(() => {
    const arr: number[] = [];
    for (let x = 0; x <= currentLayout.floorWidthFt; x += 10) arr.push(x);
    return arr;
  }, [currentLayout.floorWidthFt]);

  const yTicks = useMemo(() => {
    const arr: number[] = [];
    for (let y = 0; y <= currentLayout.floorLengthFt; y += 10) arr.push(y);
    return arr;
  }, [currentLayout.floorLengthFt]);

  const handleSwitchUnit = (unitId: string) => {
    setLocalUnitId(unitId);
    if (selectedUnitId !== 'all' && onSelectUnit) {
      onSelectUnit(unitId);
    }
  };

  const handleDownloadLayoutPdf = () => {
    exportFactoryLayoutPdf(
      currentLayout,
      currentUnitName,
      metrics,
      unitMachines,
      blueprint?.dataUrl ?? null
    );
    setFeedbackBanner({
      tone: 'emerald',
      text:
        lang === 'hi'
          ? `${currentUnitName} फैक्ट्री लेआउट PDF डाउनलोड हो गया।`
          : `Downloaded ${currentUnitName} Factory Layout PDF (A4 blueprint + schedule).`,
    });
  };

  const handleTriggerLayoutPrint = () => {
    const orientation =
      currentLayout.floorWidthFt >= currentLayout.floorLengthFt ? 'landscape' : 'portrait';
    let styleEl = document.getElementById('factory-layout-page-style') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'factory-layout-page-style';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { @page { size: A4 ${orientation}; margin: 6mm; } }`;

    document.body.classList.add('printing-factory-layout');
    const cleanup = () => {
      document.body.classList.remove('printing-factory-layout');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      try {
        window.print();
      } finally {
        window.setTimeout(cleanup, 1200);
      }
    }, 80);
  };

  return (
    <div className="space-y-5" data-testid="factory-layout-view">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <Layers className="w-5 h-5 text-blue-600" />
              {lang === 'hi' ? 'फैक्ट्री लेआउट व फ्लोर प्लान' : 'Factory Layout & Floor Plan'}
            </h2>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
              {currentUnitName}
            </span>
            <span className="text-xs font-mono font-semibold px-2 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
              {currentLayout.floorWidthFt} × {currentLayout.floorLengthFt} ft
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            {lang === 'hi'
              ? 'मशीनों, गोदाम, डिस्पैच बे और LT पैनल को स्केल्ड फ्लोर ग्रिड पर ड्रैग, रोटेट व मैनेज करें।'
              : 'Plan, drag, rotate, and inspect machines, yarn godowns, dispatch bays, and LT panels on a scaled factory floor grid.'}
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="auto-place-machines-btn"
            onClick={handleAutoPlaceMachines}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {lang === 'hi' ? 'मशीनें ऑटो-प्लेस करें' : 'Auto-Place Machines'}
          </button>

          <button
            type="button"
            onClick={() => setShowFloorSettings((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Ruler className="w-3.5 h-3.5" />
            {lang === 'hi' ? 'फ्लोर आकार' : 'Floor Size'}
          </button>

          <button
            type="button"
            data-testid="print-factory-layout-btn"
            onClick={() => setShowPrintModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            {lang === 'hi' ? 'प्रिंट / PDF' : 'Print / PDF'}
          </button>

          <button
            type="button"
            data-testid="open-add-layout-item-btn"
            onClick={() => handleOpenAddModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-blue-600 text-white hover:bg-blue-700 shadow-xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {lang === 'hi' ? 'नया ज़ोन / मशीन जोड़ें' : 'Add Zone / Machine'}
          </button>
        </div>
      </div>

      {/* Unit Switcher Strip (if multiple units exist) */}
      {activeUnits.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider mr-1">
              {lang === 'hi' ? 'यूनिट फ्लोर प्लान:' : 'Unit Floor Plan:'}
            </span>
            {activeUnits.map((u) => {
              const isSelected = u.id === currentUnitId;
              return (
                <button
                  key={u.id}
                  type="button"
                  data-testid={`layout-unit-tab-${u.id}`}
                  onClick={() => handleSwitchUnit(u.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {u.code} · {u.name}
                </button>
              );
            })}
          </div>
          <span className="text-xs text-slate-500">
            {currentLayout.title}
          </span>
        </div>
      )}

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs font-medium ${
            feedbackBanner.tone === 'emerald'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : feedbackBanner.tone === 'rose'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackBanner.tone === 'emerald' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedbackBanner.text}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setFeedbackBanner(null)}
            className="p-1 rounded-md hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline Floor Settings Panel */}
      {showFloorSettings && (
        <form
          onSubmit={handleSaveFloorSettings}
          className="bg-white border border-blue-200 rounded-2xl p-4 shadow-xs grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
        >
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {lang === 'hi' ? 'फ्लोर प्लान शीर्षक' : 'Floor Plan Title'}
            </label>
            <input
              type="text"
              value={floorDraft.title}
              onChange={(e) => setFloorDraft((p) => ({ ...p, title: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {lang === 'hi' ? 'चौड़ाई Width (ft)' : 'Width X (ft)'}
            </label>
            <input
              type="number"
              min={20}
              max={600}
              value={floorDraft.floorWidthFt}
              onChange={(e) => setFloorDraft((p) => ({ ...p, floorWidthFt: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {lang === 'hi' ? 'लंबाई Depth (ft)' : 'Depth Y (ft)'}
            </label>
            <input
              type="number"
              min={20}
              max={600}
              value={floorDraft.floorLengthFt}
              onChange={(e) => setFloorDraft((p) => ({ ...p, floorLengthFt: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {lang === 'hi' ? 'ग्रिड (ft)' : 'Grid (ft)'}
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={floorDraft.gridStepFt}
                onChange={(e) => setFloorDraft((p) => ({ ...p, gridStepFt: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
            >
              {lang === 'hi' ? 'सहेजें' : 'Apply'}
            </button>
            <button
              type="button"
              onClick={() => setShowFloorSettings(false)}
              className="p-2 text-slate-500 hover:text-slate-700 rounded-xl border border-slate-200 cursor-pointer"
              aria-label="Close floor settings"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{lang === 'hi' ? 'कुल फ्लोर क्षेत्रफल' : 'Total Floor Area'}</span>
            <Maximize2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 font-mono">
            {formatIndianNumber(metrics.totalFloorAreaSqFt)} <span className="text-xs font-sans font-medium text-slate-500">sq ft</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {currentLayout.floorWidthFt} ft × {currentLayout.floorLengthFt} ft · Grid {currentLayout.gridStepFt} ft
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{lang === 'hi' ? 'स्थान उपयोग' : 'Space Utilization'}</span>
            <Grid3x3 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 font-mono">
            {metrics.spaceUtilizationPct}%
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {formatIndianNumber(metrics.occupiedAreaSqFt)} used · {formatIndianNumber(metrics.freeCirculationSqFt)} sq ft free
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{lang === 'hi' ? 'रखे गए ज़ोन व मशीनें' : 'Placed Zones & Machines'}</span>
            <Layers className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 font-mono" data-testid="layout-items-count">
            {metrics.totalItemsCount}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {metrics.machineBlocksCount} machine blocks · {metrics.totalItemsCount - metrics.machineBlocksCount} utility/storage
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{lang === 'hi' ? 'फ्लोर लोड व ओवरलैप जाँच' : 'Placed Load & Clearances'}</span>
            <Zap className="w-4 h-4 text-amber-600" />
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-2xl font-bold text-slate-900 font-mono">
              {metrics.totalPlacedKw.toFixed(1)}
            </span>
            <span className="text-xs font-medium text-slate-500">
              kW {unitConnectedKw > 0 ? `/ ${unitConnectedKw.toFixed(1)} kW unit` : ''}
            </span>
          </div>
          <div className="mt-1">
            {metrics.overlapPairs.length === 0 ? (
              <span
                data-testid="layout-overlap-status"
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {lang === 'hi' ? 'कोई ओवरलैप नहीं (साफ़ लेआउट)' : '0 overlaps — clear aisles'}
              </span>
            ) : (
              <span
                data-testid="layout-overlap-status"
                className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                {metrics.overlapPairs.length} overlap{metrics.overlapPairs.length > 1 ? 's' : ''} detected
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Split: Interactive Floor Canvas (left) + Inspector & Directory (right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Floor Canvas Card */}
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          {/* Canvas Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50">
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700">
                <Compass className="w-3.5 h-3.5 text-blue-600" />
                N ↑
              </div>
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.15) * 100) / 100))}
                  className="px-2 py-1 text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 text-xs font-mono font-semibold text-slate-700 border-x border-slate-200">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => setZoom((z) => Math.min(1.45, Math.round((z + 0.15) * 100) / 100))}
                  className="px-2 py-1 text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowGrid((g) => !g)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                  showGrid
                    ? 'bg-blue-50 border-blue-200 text-blue-700'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                <Grid3x3 className="w-3.5 h-3.5" />
                {lang === 'hi' ? 'ग्रिड' : 'Grid'}
              </button>
            </div>

            {/* Blueprint Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={blueprintInputRef}
                type="file"
                accept="image/*"
                onChange={handleBlueprintUpload}
                className="hidden"
                data-testid="layout-blueprint-input"
              />
              <button
                type="button"
                onClick={() => blueprintInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {blueprint
                  ? lang === 'hi'
                    ? 'ब्लूप्रिंट बदलें'
                    : 'Change Blueprint'
                  : lang === 'hi'
                  ? 'ब्लूप्रिंट अपलोड'
                  : 'Upload Blueprint'}
              </button>
              {blueprint && (
                <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-2 py-1">
                  <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                  <input
                    type="range"
                    aria-label="Blueprint opacity"
                    min={0.1}
                    max={0.85}
                    step={0.05}
                    value={blueprintOpacity}
                    onChange={(e) => setBlueprintOpacity(Number(e.target.value))}
                    className="w-16 accent-blue-600"
                  />
                  <button
                    type="button"
                    aria-label="Remove blueprint"
                    onClick={handleRemoveBlueprint}
                    className="text-rose-600 hover:text-rose-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Scrollable Floor Canvas Viewport */}
          <div className="p-5 bg-slate-100/70 overflow-auto">
            <div className="inline-block">
              {/* Top X-axis Ruler */}
              <div
                className="relative h-5 mb-1 ml-8 select-none"
                style={{ width: `${canvasWidthPx}px` }}
              >
                {xTicks.map((ft) => (
                  <span
                    key={`x-${ft}`}
                    className="absolute top-0 text-[10px] font-mono text-slate-500 -translate-x-1/2"
                    style={{ left: `${ft * pxPerFt}px` }}
                  >
                    {ft}′
                  </span>
                ))}
              </div>

              <div className="flex items-start">
                {/* Left Y-axis Ruler */}
                <div
                  className="relative w-8 shrink-0 select-none"
                  style={{ height: `${canvasHeightPx}px` }}
                >
                  {yTicks.map((ft) => (
                    <span
                      key={`y-${ft}`}
                      className="absolute right-1.5 text-[10px] font-mono text-slate-500 -translate-y-1/2"
                      style={{ top: `${ft * pxPerFt}px` }}
                    >
                      {ft}′
                    </span>
                  ))}
                </div>

                {/* Floor Plane */}
                <div
                  data-testid="factory-floor-canvas"
                  className="relative bg-white border-2 border-slate-800 rounded-md shadow-inner overflow-hidden select-none"
                  style={{
                    width: `${canvasWidthPx}px`,
                    height: `${canvasHeightPx}px`,
                    backgroundImage: showGrid
                      ? `linear-gradient(to right, rgba(148,163,184,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.22) 1px, transparent 1px)`
                      : undefined,
                    backgroundSize: showGrid
                      ? `${currentLayout.gridStepFt * pxPerFt}px ${currentLayout.gridStepFt * pxPerFt}px`
                      : undefined,
                  }}
                >
                  {/* Optional Blueprint Underlay */}
                  {blueprint && (
                    <img
                      src={blueprint.dataUrl}
                      alt={blueprint.fileName}
                      className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                      style={{ opacity: blueprintOpacity }}
                    />
                  )}

                  {/* Floor Items */}
                  {currentLayout.items.map((item) => {
                    const isDragging = dragState?.itemId === item.id && dragState.moved;
                    const displayItem = isDragging
                      ? { ...item, x: dragState.currentX, y: dragState.currentY }
                      : item;
                    const bounds = getItemEffectiveBounds(displayItem);
                    const meta = LAYOUT_ZONE_CATALOG[item.zoneType];
                    const isSelected = item.id === selectedItemId;
                    const isOverlapping = overlappingIds.has(item.id);
                    const linkedMachine = item.linkedMachineId
                      ? machineById.get(item.linkedMachineId)
                      : undefined;
                    const isAisle = item.zoneType === 'aisle_passage';

                    const boxWidthPx = bounds.w * pxPerFt;
                    const boxHeightPx = bounds.h * pxPerFt;
                    const compact = boxHeightPx < 36 || boxWidthPx < 64;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`layout-item-${item.id}`}
                        aria-label={`${item.label} (${meta.labelEn}, ${bounds.w} by ${bounds.h} ft)`}
                        onPointerDown={(e) => handleItemPointerDown(e, item)}
                        onPointerMove={(e) => handleItemPointerMove(e, item)}
                        onPointerUp={(e) => handleItemPointerUp(e, item)}
                        onClick={() => {
                          setSelectedItemId(item.id);
                          setConfirmDeleteId(null);
                        }}
                        className={`absolute text-left rounded-md transition-shadow flex flex-col justify-between overflow-hidden touch-none ${
                          isDragging ? 'cursor-grabbing z-30 shadow-lg' : 'cursor-grab'
                        } ${
                          isAisle ? 'z-10 border-dashed' : 'z-20'
                        } ${
                          isSelected
                            ? 'ring-2 ring-blue-600 ring-offset-1 shadow-md z-30'
                            : 'hover:brightness-97'
                        } ${isOverlapping ? 'ring-2 ring-rose-600' : ''}`}
                        style={{
                          left: `${bounds.x * pxPerFt}px`,
                          top: `${bounds.y * pxPerFt}px`,
                          width: `${boxWidthPx}px`,
                          height: `${boxHeightPx}px`,
                          backgroundColor: meta.fillHex,
                          borderWidth: isAisle ? '1.5px' : '2px',
                          borderStyle: isAisle ? 'dashed' : 'solid',
                          borderColor: isOverlapping ? '#DC2626' : meta.borderHex,
                          color: meta.textHex,
                          padding: compact ? '2px 5px' : '5px 7px',
                        }}
                      >
                        <div className="flex items-start justify-between gap-1 w-full min-w-0">
                          <span
                            className={`font-bold leading-tight truncate ${
                              compact ? 'text-[10px]' : 'text-[11px]'
                            }`}
                          >
                            {item.label}
                          </span>
                          {linkedMachine && (
                            <span
                              title={`Machine status: ${linkedMachine.runStatus}`}
                              className={`w-2 h-2 rounded-full shrink-0 mt-0.5 ${
                                linkedMachine.runStatus === 'running'
                                  ? 'bg-emerald-500'
                                  : linkedMachine.runStatus === 'maintenance'
                                  ? 'bg-rose-500'
                                  : 'bg-amber-400'
                              }`}
                            />
                          )}
                        </div>

                        {!compact && (
                          <div className="flex items-center justify-between gap-1 text-[9px] font-mono opacity-85 mt-auto">
                            <span>
                              {bounds.w}×{bounds.h}′
                              {item.rotation === 90 ? ' ↻' : ''}
                            </span>
                            {typeof item.powerKw === 'number' && item.powerKw > 0 && (
                              <span className="font-semibold">{item.powerKw} kW</span>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Zone Legend & Quick-Add Palette */}
          <div className="px-4 py-3 border-t border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {lang === 'hi'
                  ? 'ज़ोन लेजेंड (क्लिक करके नया जोड़ें):'
                  : 'Zone Legend (click any type to add):'}
              </span>
              <span className="text-[11px] text-slate-400">
                {lang === 'hi'
                  ? 'किसी भी ब्लॉक को ड्रैग करके स्थिति बदलें'
                  : 'Drag any block on the grid to reposition'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {LAYOUT_ZONE_ORDER.map((zType) => {
                const meta = LAYOUT_ZONE_CATALOG[zType];
                const count = metrics.zoneCounts[zType] ?? 0;
                return (
                  <button
                    key={zType}
                    type="button"
                    onClick={() => handleOpenAddModal(zType)}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-medium hover:shadow-xs transition-all cursor-pointer"
                    style={{
                      backgroundColor: meta.fillHex,
                      borderColor: meta.borderHex,
                      color: meta.textHex,
                    }}
                  >
                    <span className="font-bold">{meta.shortCode}</span>
                    <span>{lang === 'hi' ? meta.labelHi : meta.labelEn}</span>
                    {count > 0 && (
                      <span className="px-1.5 py-0.2 rounded bg-white/80 font-mono text-[10px] font-bold">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Inspector + Overlap Alerts + Zone Directory */}
        <div className="xl:col-span-4 space-y-4">
          {/* Overlap Alert Card */}
          {metrics.overlapPairs.length > 0 && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-rose-800 mb-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {lang === 'hi' ? 'फ्लोर ओवरलैप चेतावनी' : 'Floor Overlap Warning'}
              </div>
              <ul className="space-y-1.5">
                {metrics.overlapPairs.map((pair) => (
                  <li
                    key={`${pair.aId}-${pair.bId}`}
                    className="text-xs text-rose-700 flex items-center justify-between gap-2 bg-white/80 px-2.5 py-1.5 rounded-lg border border-rose-100"
                  >
                    <span className="truncate">
                      <strong>{pair.aLabel}</strong> ↔ <strong>{pair.bLabel}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedItemId(pair.aId)}
                      className="text-[11px] font-semibold text-rose-700 underline shrink-0 cursor-pointer"
                    >
                      Select
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Selected Zone Inspector */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'hi' ? 'चयनित ज़ोन / मशीन विवरण' : 'Selected Block Inspector'}
              </h3>
              {selectedItem && (
                <span
                  className="text-[10px] font-bold px-2 py-0.5 rounded-md border"
                  style={{
                    backgroundColor: LAYOUT_ZONE_CATALOG[selectedItem.zoneType].fillHex,
                    borderColor: LAYOUT_ZONE_CATALOG[selectedItem.zoneType].borderHex,
                    color: LAYOUT_ZONE_CATALOG[selectedItem.zoneType].textHex,
                  }}
                >
                  {LAYOUT_ZONE_CATALOG[selectedItem.zoneType].shortCode}
                </span>
              )}
            </div>

            {!selectedItem ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                {lang === 'hi'
                  ? 'विवरण संपादित करने के लिए फ्लोर प्लान पर किसी भी मशीन या ज़ोन पर क्लिक करें।'
                  : 'Click any machine or zone on the floor plan to inspect, move, rotate, or delete it.'}
              </p>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {lang === 'hi' ? 'नाम / लेबल' : 'Zone / Machine Label'}
                  </label>
                  <input
                    type="text"
                    aria-label="Selected zone label"
                    value={selectedItem.label}
                    onChange={(e) => handleUpdateSelectedItem({ label: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {lang === 'hi' ? 'ज़ोन प्रकार' : 'Zone Type'}
                    </label>
                    <select
                      aria-label="Selected zone type"
                      value={selectedItem.zoneType}
                      onChange={(e) =>
                        handleUpdateSelectedItem({
                          zoneType: e.target.value as FactoryLayoutZoneType,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {LAYOUT_ZONE_ORDER.map((z) => (
                        <option key={z} value={z}>
                          {lang === 'hi'
                            ? LAYOUT_ZONE_CATALOG[z].labelHi
                            : LAYOUT_ZONE_CATALOG[z].labelEn}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {lang === 'hi' ? 'लोड (kW)' : 'Connected Load (kW)'}
                    </label>
                    <input
                      type="number"
                      aria-label="Selected zone load kW"
                      step="any"
                      min={0}
                      value={selectedItem.powerKw ?? 0}
                      onChange={(e) =>
                        handleUpdateSelectedItem({
                          powerKw: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* Linked Unit Machine */}
                <div>
                  <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                    <Link2 className="w-3 h-3" />
                    {lang === 'hi' ? 'यूनिट मशीन से लिंक करें' : 'Link to Unit Machine'}
                  </label>
                  <select
                    aria-label="Linked unit machine"
                    value={selectedItem.linkedMachineId ?? ''}
                    onChange={(e) =>
                      handleUpdateSelectedItem({
                        linkedMachineId: e.target.value || undefined,
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">
                      {lang === 'hi' ? '— कोई मशीन लिंक नहीं —' : '— Not linked to a machine —'}
                    </option>
                    {unitMachines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.code} · {m.name} ({m.runStatus})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Position & Dimensions Grid */}
                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      X (ft)
                    </label>
                    <input
                      type="number"
                      aria-label="Position X feet"
                      value={selectedItem.x}
                      onChange={(e) =>
                        handleUpdateSelectedItem({ x: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2 py-1 text-xs font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Y (ft)
                    </label>
                    <input
                      type="number"
                      aria-label="Position Y feet"
                      value={selectedItem.y}
                      onChange={(e) =>
                        handleUpdateSelectedItem({ y: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2 py-1 text-xs font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      W (ft)
                    </label>
                    <input
                      type="number"
                      aria-label="Width feet"
                      min={4}
                      value={selectedItem.width}
                      onChange={(e) =>
                        handleUpdateSelectedItem({ width: Number(e.target.value) || 4 })
                      }
                      className="w-full px-2 py-1 text-xs font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      D (ft)
                    </label>
                    <input
                      type="number"
                      aria-label="Depth feet"
                      min={4}
                      value={selectedItem.height}
                      onChange={(e) =>
                        handleUpdateSelectedItem({ height: Number(e.target.value) || 4 })
                      }
                      className="w-full px-2 py-1 text-xs font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                {/* Nudge & Rotate Controls */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      data-testid="nudge-left-btn"
                      aria-label="Nudge left"
                      onClick={() => handleNudgeSelected(-1, 0)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="nudge-up-btn"
                      aria-label="Nudge up"
                      onClick={() => handleNudgeSelected(0, -1)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="nudge-down-btn"
                      aria-label="Nudge down"
                      onClick={() => handleNudgeSelected(0, 1)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="nudge-right-btn"
                      aria-label="Nudge right"
                      onClick={() => handleNudgeSelected(1, 0)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    data-testid="rotate-layout-item-btn"
                    onClick={handleRotateSelected}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    {selectedItem.rotation === 90 ? '90° → 0°' : 'Rotate 90°'}
                  </button>
                </div>

                {/* Notes */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {lang === 'hi' ? 'टिप्पणी' : 'Notes'}
                  </label>
                  <input
                    type="text"
                    aria-label="Selected zone notes"
                    placeholder={
                      lang === 'hi' ? 'वैकल्पिक विवरण...' : 'Optional electrical or placement note...'
                    }
                    value={selectedItem.notes ?? ''}
                    onChange={(e) => handleUpdateSelectedItem({ notes: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Inline 2-step Delete */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                  {confirmDeleteId === selectedItem.id ? (
                    <>
                      <span className="text-xs text-rose-700 font-medium mr-auto">
                        {lang === 'hi' ? 'इस ब्लॉक को हटाएँ?' : 'Remove this block?'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
                      </button>
                      <button
                        type="button"
                        data-testid="confirm-delete-layout-item-btn"
                        onClick={() => handleDeleteSelected(selectedItem.id)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                      >
                        {lang === 'hi' ? 'हटाएँ' : 'Confirm Delete'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      data-testid="delete-layout-item-btn"
                      onClick={() => setConfirmDeleteId(selectedItem.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {lang === 'hi' ? 'लेआउट से हटाएँ' : 'Remove Block'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Floor Zone Directory */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                {lang === 'hi' ? 'फ्लोर ब्लॉक सूची' : 'Floor Block Directory'} ({currentLayout.items.length})
              </h3>
            </div>
            <div className="relative mb-2.5">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={lang === 'hi' ? 'मशीन या ज़ोन खोजें...' : 'Search machine or zone...'}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 pr-1">
              {filteredDirectoryItems.map((item) => {
                const meta = LAYOUT_ZONE_CATALOG[item.zoneType];
                const isSel = item.id === selectedItemId;
                const bounds = getItemEffectiveBounds(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedItemId(item.id);
                      setConfirmDeleteId(null);
                    }}
                    className={`w-full text-left py-2 px-2 rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSel ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0 border"
                        style={{
                          backgroundColor: meta.fillHex,
                          borderColor: meta.borderHex,
                        }}
                      />
                      <span className="text-xs font-semibold truncate">{item.label}</span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">
                      ({item.x},{item.y}) · {bounds.w}×{bounds.h}′
                    </span>
                  </button>
                );
              })}
              {filteredDirectoryItems.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-4">
                  {lang === 'hi' ? 'कोई ब्लॉक नहीं मिला।' : 'No matching blocks.'}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Add Zone / Machine Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add Factory Layout Block"
          data-testid="add-layout-item-modal"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {lang === 'hi' ? 'नया ज़ोन / मशीन ब्लॉक जोड़ें' : 'Add Zone / Machine Block'}
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddZoneSubmit} className="p-5 space-y-4">
              {addError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                  {addError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'ज़ोन प्रकार' : 'Zone Type'}
                  </label>
                  <select
                    data-testid="add-layout-zone-type"
                    value={addDraft.zoneType}
                    onChange={(e) => {
                      const nextType = e.target.value as FactoryLayoutZoneType;
                      const meta = LAYOUT_ZONE_CATALOG[nextType];
                      setAddDraft((prev) => ({
                        ...prev,
                        zoneType: nextType,
                        width: String(meta.defaultWidthFt),
                        height: String(meta.defaultHeightFt),
                        powerKw: meta.isMachine ? '7.46' : prev.powerKw,
                      }));
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {LAYOUT_ZONE_ORDER.map((z) => (
                      <option key={z} value={z}>
                        {lang === 'hi'
                          ? LAYOUT_ZONE_CATALOG[z].labelHi
                          : LAYOUT_ZONE_CATALOG[z].labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'मशीन से लिंक (वैकल्पिक)' : 'Link Unit Machine (Optional)'}
                  </label>
                  <select
                    value={addDraft.linkedMachineId}
                    onChange={(e) => {
                      const mId = e.target.value;
                      const m = unitMachines.find((item) => item.id === mId);
                      if (m) {
                        const mappedZone = mapMachineTypeToZone(m.machineType);
                        const meta = LAYOUT_ZONE_CATALOG[mappedZone];
                        setAddDraft((prev) => ({
                          ...prev,
                          linkedMachineId: mId,
                          label: prev.label || m.code,
                          zoneType: mappedZone,
                          width: String(meta.defaultWidthFt),
                          height: String(meta.defaultHeightFt),
                          powerKw: m.machineType === 'tfo' ? '7.46' : '5.59',
                        }));
                      } else {
                        setAddDraft((prev) => ({ ...prev, linkedMachineId: '' }));
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">{lang === 'hi' ? '— कोई नहीं —' : '— None —'}</option>
                    {unitMachines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.code} · {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'hi' ? 'ब्लॉक का नाम / कोड *' : 'Block Label / Machine Code *'}
                </label>
                <input
                  type="text"
                  data-testid="add-layout-label-input"
                  placeholder={
                    lang === 'hi'
                      ? 'जैसे: TFO-09 या APFC Capacitor Panel'
                      : 'e.g. TFO-09 or APFC Capacitor Panel'
                  }
                  value={addDraft.label}
                  onChange={(e) => setAddDraft((prev) => ({ ...prev, label: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Width (ft)
                  </label>
                  <input
                    type="number"
                    data-testid="add-layout-width-input"
                    min={4}
                    max={currentLayout.floorWidthFt}
                    value={addDraft.width}
                    onChange={(e) => setAddDraft((prev) => ({ ...prev, width: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Depth (ft)
                  </label>
                  <input
                    type="number"
                    data-testid="add-layout-height-input"
                    min={4}
                    max={currentLayout.floorLengthFt}
                    value={addDraft.height}
                    onChange={(e) => setAddDraft((prev) => ({ ...prev, height: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    X (ft)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={currentLayout.floorWidthFt}
                    value={addDraft.x}
                    onChange={(e) => setAddDraft((prev) => ({ ...prev, x: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Y (ft)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={currentLayout.floorLengthFt}
                    value={addDraft.y}
                    onChange={(e) => setAddDraft((prev) => ({ ...prev, y: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'कनेक्टेड लोड (kW)' : 'Connected Load (kW)'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={addDraft.powerKw}
                    onChange={(e) => setAddDraft((prev) => ({ ...prev, powerKw: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'टिप्पणी (वैकल्पिक)' : 'Notes (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={addDraft.notes}
                    onChange={(e) => setAddDraft((prev) => ({ ...prev, notes: e.target.value }))}
                    placeholder="e.g. Near main walkway"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  data-testid="submit-add-layout-item-btn"
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-blue-600 text-white hover:bg-blue-700 shadow-xs cursor-pointer"
                >
                  {lang === 'hi' ? 'फ्लोर प्लान में जोड़ें' : 'Add to Floor Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable A4 Blueprint & PDF Preview Modal */}
      {showPrintModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Factory Layout Print Preview"
          data-testid="factory-layout-print-modal"
        >
          <div className="w-full max-w-[1060px] max-h-[94vh] bg-white border border-slate-300 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Toolbar (hidden during @media print) */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-slate-100 border-b border-slate-200 shrink-0">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {lang === 'hi'
                    ? 'फैक्ट्री लेआउट — प्रिंट व PDF प्रीव्यू'
                    : 'Factory Layout — A4 Print & PDF Preview'}
                </h3>
                <p className="text-xs text-slate-600">
                  {lang === 'hi'
                    ? 'यदि ब्राउज़र प्रिंट डायलॉग ब्लॉक हो, तो सीधे प्रिंट करने के लिए "Download PDF" बटन का उपयोग करें।'
                    : 'Print directly via Print Sheet, or click Download PDF if your browser preview blocks native print dialogs.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="download-layout-pdf-btn"
                  onClick={handleDownloadLayoutPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {lang === 'hi' ? 'PDF डाउनलोड करें' : 'Download PDF'}
                </button>
                <button
                  type="button"
                  data-testid="trigger-layout-print-btn"
                  onClick={handleTriggerLayoutPrint}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-blue-600 text-white hover:bg-blue-700 shadow-xs cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {lang === 'hi' ? 'प्रिंट करें' : 'Print Sheet'}
                </button>
                <button
                  type="button"
                  aria-label="Close print preview"
                  onClick={() => setShowPrintModal(false)}
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Isolated Printable Sheet */}
            <div
              id="factory-layout-print-sheet"
              className="flex-1 overflow-y-auto p-5 bg-white space-y-4"
            >
              {/* Print Sheet Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 text-white rounded-xl px-4 py-3">
                <div>
                  <div className="text-base font-bold tracking-tight">
                    Neelam Textile — {currentLayout.title}
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5">
                    {currentUnitName} · Floor: {currentLayout.floorWidthFt} × {currentLayout.floorLengthFt} ft (
                    {formatIndianNumber(metrics.totalFloorAreaSqFt)} sq ft) · Utilization:{' '}
                    {metrics.spaceUtilizationPct}% · Placed Blocks: {metrics.totalItemsCount} · Placed Load:{' '}
                    {metrics.totalPlacedKw.toFixed(1)} kW
                  </div>
                </div>
                <div className="text-xs font-mono font-bold text-blue-300 px-2.5 py-1 rounded-md border border-blue-400/40">
                  N ↑ · {metrics.overlapPairs.length === 0 ? '0 OVERLAPS' : `${metrics.overlapPairs.length} OVERLAPS`}
                </div>
              </div>

              {/* Crisp Scalable Vector SVG Blueprint */}
              <div className="border border-slate-300 rounded-xl p-3 bg-white">
                {(() => {
                  const padLeft = 28;
                  const padTop = 20;
                  const padRight = 14;
                  const padBottom = 14;
                  const svgScale = 8;
                  const floorW = currentLayout.floorWidthFt * svgScale;
                  const floorH = currentLayout.floorLengthFt * svgScale;
                  const vbW = padLeft + floorW + padRight;
                  const vbH = padTop + floorH + padBottom;
                  const orderedForPrint = [
                    ...currentLayout.items.filter((i) => i.zoneType === 'aisle_passage'),
                    ...currentLayout.items.filter((i) => i.zoneType !== 'aisle_passage'),
                  ];

                  return (
                    <svg
                      viewBox={`0 0 ${vbW} ${vbH}`}
                      className="w-full h-auto block"
                      role="img"
                      aria-label={`${currentLayout.title} printable floor plan`}
                    >
                      {/* Optional Blueprint Underlay */}
                      {blueprint && (
                        <image
                          href={blueprint.dataUrl}
                          x={padLeft}
                          y={padTop}
                          width={floorW}
                          height={floorH}
                          opacity={blueprintOpacity}
                          preserveAspectRatio="xMidYMid meet"
                        />
                      )}

                      {/* Grid lines every 10 ft */}
                      {xTicks.map((ft) => (
                        <g key={`px-${ft}`}>
                          <line
                            x1={padLeft + ft * svgScale}
                            y1={padTop}
                            x2={padLeft + ft * svgScale}
                            y2={padTop + floorH}
                            stroke="#E2E8F0"
                            strokeWidth="1"
                          />
                          <text
                            x={padLeft + ft * svgScale}
                            y={padTop - 6}
                            textAnchor="middle"
                            fontSize="10"
                            fill="#64748B"
                            fontFamily="monospace"
                          >
                            {ft}′
                          </text>
                        </g>
                      ))}
                      {yTicks.map((ft) => (
                        <g key={`py-${ft}`}>
                          <line
                            x1={padLeft}
                            y1={padTop + ft * svgScale}
                            x2={padLeft + floorW}
                            y2={padTop + ft * svgScale}
                            stroke="#E2E8F0"
                            strokeWidth="1"
                          />
                          <text
                            x={padLeft - 6}
                            y={padTop + ft * svgScale + 3}
                            textAnchor="end"
                            fontSize="10"
                            fill="#64748B"
                            fontFamily="monospace"
                          >
                            {ft}′
                          </text>
                        </g>
                      ))}

                      {/* Floor Outer Wall */}
                      <rect
                        x={padLeft}
                        y={padTop}
                        width={floorW}
                        height={floorH}
                        fill="none"
                        stroke="#0F172A"
                        strokeWidth="2.5"
                      />

                      {/* Zone & Machine Blocks */}
                      {orderedForPrint.map((item) => {
                        const bounds = getItemEffectiveBounds(item);
                        const meta = LAYOUT_ZONE_CATALOG[item.zoneType];
                        const bx = padLeft + bounds.x * svgScale;
                        const by = padTop + bounds.y * svgScale;
                        const bw = bounds.w * svgScale;
                        const bh = bounds.h * svgScale;
                        const isOverlap = overlappingIds.has(item.id);
                        const isAisle = item.zoneType === 'aisle_passage';
                        const clipId = `print-clip-${item.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
                        return (
                          <g key={`svg-${item.id}`}>
                            <defs>
                              <clipPath id={clipId}>
                                <rect x={bx + 2} y={by + 2} width={Math.max(4, bw - 4)} height={Math.max(4, bh - 4)} rx="3" />
                              </clipPath>
                            </defs>
                            <rect
                              x={bx}
                              y={by}
                              width={bw}
                              height={bh}
                              rx="4"
                              fill={meta.fillHex}
                              stroke={isOverlap ? '#DC2626' : meta.borderHex}
                              strokeWidth={isAisle ? '1.5' : '2'}
                              strokeDasharray={isAisle ? '6 4' : undefined}
                            />
                            <g clipPath={`url(#${clipId})`}>
                              <text
                                x={bx + 6}
                                y={by + Math.min(16, bh * 0.48)}
                                fontSize={bh < 44 ? '10' : '11'}
                                fontWeight="700"
                                fill={meta.textHex}
                              >
                                {item.label}
                              </text>
                              {bh >= 38 && (
                                <text
                                  x={bx + 6}
                                  y={by + bh - 6}
                                  fontSize="9.5"
                                  fill={meta.textHex}
                                  fontFamily="monospace"
                                  opacity="0.85"
                                >
                                  {bounds.w}×{bounds.h}′
                                  {item.rotation === 90 ? ' ↻' : ''}
                                  {item.powerKw && item.powerKw > 0 ? ` · ${item.powerKw} kW` : ''}
                                </text>
                              )}
                            </g>
                          </g>
                        );
                      })}
                    </svg>
                  );
                })()}
              </div>

              {/* Zone Legend Summary */}
              <div className="flex flex-wrap gap-2">
                {LAYOUT_ZONE_ORDER.filter((z) => (metrics.zoneCounts[z] ?? 0) > 0).map((z) => {
                  const meta = LAYOUT_ZONE_CATALOG[z];
                  return (
                    <span
                      key={`leg-${z}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold"
                      style={{
                        backgroundColor: meta.fillHex,
                        borderColor: meta.borderHex,
                        color: meta.textHex,
                      }}
                    >
                      <span>{meta.shortCode}</span>
                      <span>{meta.labelEn}</span>
                      <span className="font-mono">({metrics.zoneCounts[z]})</span>
                    </span>
                  );
                })}
              </div>

              {/* Compact Equipment & Zone Schedule */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-900 text-white">
                    <tr>
                      <th className="py-1.5 px-2.5">#</th>
                      <th className="py-1.5 px-2.5">Block Label</th>
                      <th className="py-1.5 px-2.5">Zone Type</th>
                      <th className="py-1.5 px-2.5 text-center">Pos (X, Y)</th>
                      <th className="py-1.5 px-2.5 text-center">Size (ft)</th>
                      <th className="py-1.5 px-2.5 text-right">Load (kW)</th>
                      <th className="py-1.5 px-2.5">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {currentLayout.items.map((item, idx) => {
                      const bounds = getItemEffectiveBounds(item);
                      const meta = LAYOUT_ZONE_CATALOG[item.zoneType];
                      return (
                        <tr key={`row-${item.id}`} className="even:bg-slate-50/70">
                          <td className="py-1.5 px-2.5 font-mono text-slate-500">{idx + 1}</td>
                          <td className="py-1.5 px-2.5 font-semibold text-slate-900">{item.label}</td>
                          <td className="py-1.5 px-2.5 text-slate-700">{meta.labelEn}</td>
                          <td className="py-1.5 px-2.5 font-mono text-center text-slate-600">
                            ({item.x}, {item.y})
                          </td>
                          <td className="py-1.5 px-2.5 font-mono text-center text-slate-600">
                            {bounds.w} × {bounds.h}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono text-right text-slate-800">
                            {item.powerKw && item.powerKw > 0 ? item.powerKw.toFixed(2) : '—'}
                          </td>
                          <td className="py-1.5 px-2.5 text-slate-600">{item.notes ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
