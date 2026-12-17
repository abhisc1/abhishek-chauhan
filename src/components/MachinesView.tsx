import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Cog,
  Download,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  Language,
  Machine,
  MachinePartyAllocation,
  MachineRunStatus,
  MachineType,
  Party,
  TfoDeck,
  UserRole,
  YarnEntry,
} from '../types/textile';
import {
  buildPartyProductionForecast,
  calculateAllocationDailyOutputKg,
  calculateMachineDailyOutputKg,
  formatIndianNumber,
  getEffectiveMachineAllocations,
  getMachineAllottedSpindles,
  getMachineFloorDependencyInfo,
  getMachineFreeSpindles,
  isPreparatoryFeederMachine,
  MACHINE_TYPE_CATALOG,
  MACHINE_TYPE_ORDER,
  machineHasParty,
  machineMatchesSearch,
  round2,
  syncPrimaryAssignmentFromAllocations,
  validateMachineAllocations,
} from '../utils/yarnMath';
import { t } from '../i18n/translations';
import { TpiCalculatorPanel } from './TpiCalculatorPanel';

export interface NewMachineDraft {
  code: string;
  name: string;
  machineType: MachineType;
  spindleCount: number | null;
  spindleConfirmed: boolean;
  kgPerSpindlePerDay: number;
  estimatedDailyKg: number;
  efficiencyPct: number;
  workingHoursPerDay: number;
  runStatus: MachineRunStatus;
  tpi?: number;
  allocations?: MachinePartyAllocation[];
  assignedPartyId?: string;
  assignedPartyName?: string;
  assignedYarnSpec?: string;
  notes?: string;
}

export interface BulkSpindleUpdate {
  machineType: MachineType;
  spindleCount: number;
  spindleConfirmed: boolean;
  kgPerSpindlePerDay: number;
  efficiencyPct: number;
  workingHoursPerDay: number;
  tpi?: number;
}

interface AllocationDraftRow {
  id: string;
  deck: TfoDeck;
  partyId: string;
  qualityName: string;
  allottedSpindles: string;
  pulleySize: string;
  tpi: string;
}

interface MachinesViewProps {
  machines: Machine[];
  parties: Party[];
  entries: YarnEntry[];
  todayIso: string;
  activeRole: UserRole;
  lang: Language;
  onUpdateMachine: (machineId: string, patch: Partial<Machine>) => void;
  onBulkUpdateSpindles: (payload: BulkSpindleUpdate) => void;
  onAddMachine: (draft: NewMachineDraft, isVeto: boolean) => void;
  onRequestDeleteMachine: (machineId: string, reason: string) => void;
  onExportForecastExcel: (horizonDays: number) => void;
}

const HORIZON_OPTIONS = [7, 15, 30] as const;

export const MachinesView: React.FC<MachinesViewProps> = ({
  machines,
  parties,
  entries,
  todayIso,
  activeRole,
  lang,
  onUpdateMachine,
  onBulkUpdateSpindles,
  onAddMachine,
  onRequestDeleteMachine,
  onExportForecastExcel,
}) => {
  const [activeTab, setActiveTab] = useState<'forecast' | 'floor' | 'tpi_calc'>('forecast');
  const [horizonDays, setHorizonDays] = useState<number>(30);

  // Forecast filters
  const [forecastFilter, setForecastFilter] = useState<'all' | 'assigned' | 'unassigned_stock'>('all');
  const [forecastSearch, setForecastSearch] = useState('');

  // Floor filters
  const [typeFilter, setTypeFilter] = useState<'all' | MachineType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MachineRunStatus>('all');
  const [partyFilter, setPartyFilter] = useState<string>('all');
  const [floorSearch, setFloorSearch] = useState('');

  // Inline delete request state
  const [deletingMachineId, setDeletingMachineId] = useState<string | null>(null);
  const [deleteReason, setDeleteReason] = useState('');

  // Edit / Configure single machine modal
  const [editingMachine, setEditingMachine] = useState<Machine | null>(null);
  const [editSpindles, setEditSpindles] = useState<string>('');
  const [editSpindleConfirmed, setEditSpindleConfirmed] = useState<boolean>(false);
  const [editKgPerSpindle, setEditKgPerSpindle] = useState<string>('0.9');
  const [editEstDailyKg, setEditEstDailyKg] = useState<string>('210');
  const [editEffPct, setEditEffPct] = useState<string>('85');
  const [editHours, setEditHours] = useState<string>('22');
  const [editRunStatus, setEditRunStatus] = useState<MachineRunStatus>('running');
  const [editTpi, setEditTpi] = useState<string>('');
  const [editAllocations, setEditAllocations] = useState<AllocationDraftRow[]>([]);
  const [editNotes, setEditNotes] = useState<string>('');
  const [editError, setEditError] = useState<string>('');

  // Bulk Confirm Spindles modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkType, setBulkType] = useState<MachineType>('tfo');
  const [bulkSpindles, setBulkSpindles] = useState<string>('240');
  const [bulkKgPerSpindle, setBulkKgPerSpindle] = useState<string>('0.9');
  const [bulkEffPct, setBulkEffPct] = useState<string>('85');
  const [bulkHours, setBulkHours] = useState<string>('22');
  const [bulkTpi, setBulkTpi] = useState<string>('');
  const [bulkConfirmed, setBulkConfirmed] = useState<boolean>(true);

  // Add Machine modal
  const [addOpen, setAddOpen] = useState(false);
  const [addType, setAddType] = useState<MachineType>('tfo');
  const [addCode, setAddCode] = useState('');
  const [addName, setAddName] = useState('');
  const [addSpindles, setAddSpindles] = useState('');
  const [addSpindleConfirmed, setAddSpindleConfirmed] = useState(false);
  const [addKgPerSpindle, setAddKgPerSpindle] = useState('0.9');
  const [addEstDailyKg, setAddEstDailyKg] = useState('210');
  const [addEffPct, setAddEffPct] = useState('85');
  const [addHours, setAddHours] = useState('22');
  const [addRunStatus, setAddRunStatus] = useState<MachineRunStatus>('idle');
  const [addTpi, setAddTpi] = useState('20');
  const [addAllocations, setAddAllocations] = useState<AllocationDraftRow[]>([]);
  const [addNotes, setAddNotes] = useState('');
  const [addUseVeto, setAddUseVeto] = useState(false);
  const [addError, setAddError] = useState('');

  const isAdmin = activeRole === 'admin';
  const canEditFloor = activeRole === 'admin' || activeRole === 'approver' || activeRole === 'operator';
  const activeParties = useMemo(
    () => parties.filter((p) => !p.vetoHidden).sort((a, b) => a.name.localeCompare(b.name)),
    [parties]
  );

  const qualitySuggestions = useMemo(() => {
    const set = new Set<string>(['30s / 150D', '40s / 150D', '60s / 75D', '30s / 100D', '40s / 2×75D']);
    for (const e of entries) {
      if (e.productName && e.productName.trim()) set.add(e.productName.trim());
    }
    for (const m of machines) {
      for (const a of getEffectiveMachineAllocations(m)) {
        if (a.qualityName.trim()) set.add(a.qualityName.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [entries, machines]);

  const pulleySuggestions = useMemo(() => {
    const set = new Set<string>([
      '100 mm',
      '105 mm',
      '108 mm',
      '110 mm',
      '112 mm',
      '115 mm',
      '118 mm',
      '120 mm',
      '125 mm',
      '130 mm',
      '135 mm',
      '140 mm',
    ]);
    for (const m of machines) {
      if (m.machineType !== 'tfo') continue;
      for (const a of getEffectiveMachineAllocations(m)) {
        if (a.pulleySize && a.pulleySize.trim()) set.add(a.pulleySize.trim());
      }
    }
    return Array.from(set);
  }, [machines]);

  const report = useMemo(
    () =>
      buildPartyProductionForecast({
        parties,
        entries,
        machines,
        horizonDays,
        asOfDate: todayIso,
      }),
    [entries, horizonDays, machines, parties, todayIso]
  );

  const filteredForecastRows = useMemo(() => {
    const q = forecastSearch.trim().toLowerCase();
    return report.rows.filter((row) => {
      if (forecastFilter === 'assigned' && row.assignedMachines.length === 0) return false;
      if (forecastFilter === 'unassigned_stock' && !(row.assignedMachines.length === 0 && row.balanceTotalKg > 0)) {
        return false;
      }
      if (!q) return true;
      return (
        row.partyName.toLowerCase().includes(q) ||
        row.yarnSpecs.some((s) => s.toLowerCase().includes(q)) ||
        row.assignedMachines.some((m) => m.code.toLowerCase().includes(q)) ||
        row.allocationDetails.some(
          (d) =>
            d.machineCode.toLowerCase().includes(q) ||
            d.qualityName.toLowerCase().includes(q) ||
            (d.deck === 'upper' && 'upper deck'.includes(q)) ||
            (d.deck === 'lower' && 'lower deck'.includes(q)) ||
            (typeof d.pulleySize === 'string' && d.pulleySize.toLowerCase().includes(q)) ||
            (typeof d.tpi === 'number' && `${d.tpi} tpi`.includes(q))
        )
      );
    });
  }, [forecastFilter, forecastSearch, report.rows]);

  const chartData = useMemo(() => {
    return report.rows
      .filter((r) => r.primaryDailyOutputKg > 0 || r.balanceTotalKg > 0)
      .slice(0, 8)
      .map((r) => ({
        name: r.partyName.length > 16 ? `${r.partyName.slice(0, 15)}…` : r.partyName,
        fullName: r.partyName,
        rawStockKg: Math.max(0, round2(r.balanceTotalKg)),
        forecastKg: r.horizonOutputKg,
      }));
  }, [report.rows]);

  const filteredFloorMachines = useMemo(() => {
    const orderIdx = new Map(MACHINE_TYPE_ORDER.map((mt, idx) => [mt, idx]));
    return machines
      .filter((m) => {
        if (typeFilter !== 'all' && m.machineType !== typeFilter) return false;
        if (statusFilter !== 'all' && m.runStatus !== statusFilter) return false;
        const effectiveAllocs = getEffectiveMachineAllocations(m);
        if (partyFilter === 'unassigned' && effectiveAllocs.length > 0) return false;
        if (partyFilter !== 'all' && partyFilter !== 'unassigned' && !machineHasParty(m, partyFilter)) {
          return false;
        }
        return machineMatchesSearch(m, floorSearch);
      })
      .sort(
        (a, b) =>
          (orderIdx.get(a.machineType) ?? 99) - (orderIdx.get(b.machineType) ?? 99) ||
          a.code.localeCompare(b.code)
      );
  }, [floorSearch, machines, partyFilter, statusFilter, typeFilter]);

  const parseDraftRows = (
    rows: AllocationDraftRow[],
    machineType: MachineType,
    fallbackTpiStr: string
  ): MachinePartyAllocation[] => {
    const fallbackTpiNum =
      machineType === 'tfo' && fallbackTpiStr.trim() && Number(fallbackTpiStr) > 0
        ? Number(fallbackTpiStr)
        : undefined;
    return rows.map((r, idx) => {
      const party = activeParties.find((p) => p.id === r.partyId);
      const parsedTpi =
        machineType === 'tfo'
          ? r.tpi.trim()
            ? Number(r.tpi)
            : fallbackTpiNum
          : undefined;
      const trimmedPulley = machineType === 'tfo' ? r.pulleySize.trim() : '';
      return {
        id: r.id || `alloc-${Date.now()}-${idx + 1}`,
        partyId: r.partyId,
        partyName: party?.name ?? '',
        qualityName: r.qualityName.trim(),
        allottedSpindles: Math.round(Number(r.allottedSpindles) || 0),
        ...(machineType === 'tfo' ? { deck: r.deck === 'lower' ? 'lower' : 'upper' } : {}),
        ...(machineType === 'tfo' && trimmedPulley ? { pulleySize: trimmedPulley } : {}),
        ...(machineType === 'tfo' && parsedTpi !== undefined && Number.isFinite(parsedTpi) ? { tpi: parsedTpi } : {}),
      };
    });
  };

  const openEditModal = (m: Machine) => {
    const effAllocs = getEffectiveMachineAllocations(m);
    const defaultTpiStr = m.machineType === 'tfo' && typeof m.tpi === 'number' && m.tpi > 0 ? String(m.tpi) : '';
    setEditingMachine(m);
    setEditSpindles(m.spindleCount != null && m.spindleCount > 0 ? String(m.spindleCount) : '');
    setEditSpindleConfirmed(Boolean(m.spindleConfirmed));
    setEditKgPerSpindle(String(m.kgPerSpindlePerDay));
    setEditEstDailyKg(String(m.estimatedDailyKg));
    setEditEffPct(String(m.efficiencyPct));
    setEditHours(String(m.workingHoursPerDay));
    setEditRunStatus(m.runStatus);
    setEditTpi(defaultTpiStr);
    setEditAllocations(
      effAllocs.map((a, idx) => ({
        id: a.id,
        deck: a.deck === 'lower' ? 'lower' : a.deck === 'upper' ? 'upper' : idx % 2 === 1 ? 'lower' : 'upper',
        partyId: a.partyId,
        qualityName: a.qualityName,
        allottedSpindles: a.allottedSpindles > 0 ? String(a.allottedSpindles) : m.spindleCount ? String(m.spindleCount) : '',
        pulleySize: m.machineType === 'tfo' ? a.pulleySize ?? '' : '',
        tpi: m.machineType === 'tfo' ? (typeof a.tpi === 'number' && a.tpi > 0 ? String(a.tpi) : defaultTpiStr) : '',
      }))
    );
    setEditNotes(m.notes ?? '');
    setEditError('');
  };

  const addEditAllocationRow = (deck: TfoDeck = 'upper') => {
    if (!editingMachine || editAllocations.length >= 20) return;
    const cap = editSpindles.trim() && Number(editSpindles) > 0 ? Math.round(Number(editSpindles)) : null;
    const used = editAllocations.reduce((s, r) => s + Math.max(0, Math.round(Number(r.allottedSpindles) || 0)), 0);
    const suggestedSpindles = cap != null ? Math.max(1, cap - used) : editingMachine.machineType === 'tfo' ? 120 : 60;
    setEditAllocations((prev) => [
      ...prev,
      {
        id: `alloc-${Date.now()}-${prev.length + 1}`,
        deck,
        partyId: activeParties[0]?.id ?? '',
        qualityName: '',
        allottedSpindles: String(suggestedSpindles),
        pulleySize: editingMachine.machineType === 'tfo' ? (deck === 'upper' ? '120 mm' : '115 mm') : '',
        tpi: editingMachine.machineType === 'tfo' ? editTpi || '20' : '',
      },
    ]);
    setEditError('');
  };

  const handleSaveEditModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMachine) return;
    const parsedSpindles = editSpindles.trim() ? Math.max(0, Math.round(Number(editSpindles))) : null;
    const finalSpindleCount = parsedSpindles && parsedSpindles > 0 ? parsedSpindles : null;

    const isTfo = editingMachine.machineType === 'tfo';
    const parsedTpi = isTfo && editTpi.trim() ? Number(editTpi) : undefined;
    if (isTfo && parsedTpi !== undefined && (!Number.isFinite(parsedTpi) || parsedTpi <= 0 || parsedTpi > 200)) {
      setEditError(lang === 'hi' ? 'TFO TPI 1 से 200 के बीच होना चाहिए।' : 'TFO TPI must be between 1 and 200.');
      return;
    }

    const parsedAllocs = parseDraftRows(editAllocations, editingMachine.machineType, editTpi);
    const check = validateMachineAllocations({
      machineType: editingMachine.machineType,
      spindleCount: finalSpindleCount,
      allocations: parsedAllocs,
    });
    if (!check.valid) {
      setEditError(check.error ?? 'Invalid party & spindle allocations.');
      return;
    }

    const syncedPrimary = syncPrimaryAssignmentFromAllocations(parsedAllocs);
    onUpdateMachine(editingMachine.id, {
      spindleCount: finalSpindleCount,
      spindleConfirmed: finalSpindleCount != null ? editSpindleConfirmed : false,
      kgPerSpindlePerDay: Math.max(0.01, Number(editKgPerSpindle) || MACHINE_TYPE_CATALOG[editingMachine.machineType].defaultKgPerSpindlePerDay),
      estimatedDailyKg: Math.max(1, Number(editEstDailyKg) || MACHINE_TYPE_CATALOG[editingMachine.machineType].defaultEstimatedDailyKg),
      efficiencyPct: Math.min(100, Math.max(10, Number(editEffPct) || 85)),
      workingHoursPerDay: Math.min(24, Math.max(1, Number(editHours) || 22)),
      runStatus: editRunStatus,
      tpi: isTfo ? parsedTpi : undefined,
      allocations: parsedAllocs,
      assignedPartyId: syncedPrimary.assignedPartyId,
      assignedPartyName: syncedPrimary.assignedPartyName,
      assignedYarnSpec: syncedPrimary.assignedYarnSpec,
      notes: editNotes.trim() || undefined,
    });
    setEditingMachine(null);
  };

  const editPreviewMachine = useMemo<Machine | null>(() => {
    if (!editingMachine) return null;
    const sp = editSpindles.trim() ? Number(editSpindles) : null;
    return {
      ...editingMachine,
      approvalStatus: 'approved',
      runStatus: editRunStatus,
      spindleCount: sp && sp > 0 ? Math.round(sp) : null,
      spindleConfirmed: Boolean(sp && sp > 0 && editSpindleConfirmed),
      kgPerSpindlePerDay: Number(editKgPerSpindle) || 0,
      estimatedDailyKg: Number(editEstDailyKg) || 0,
      efficiencyPct: Number(editEffPct) || 85,
      workingHoursPerDay: Number(editHours) || 22,
      tpi: editingMachine.machineType === 'tfo' && editTpi.trim() ? Number(editTpi) : undefined,
    };
  }, [editEffPct, editEstDailyKg, editHours, editKgPerSpindle, editRunStatus, editSpindleConfirmed, editSpindles, editTpi, editingMachine]);

  const editPreviewDailyKg = useMemo(
    () => (editPreviewMachine ? calculateMachineDailyOutputKg(editPreviewMachine) : 0),
    [editPreviewMachine]
  );

  const editPreviewAllocations = useMemo(() => {
    if (!editingMachine) return [];
    return parseDraftRows(editAllocations, editingMachine.machineType, editTpi);
  }, [activeParties, editAllocations, editTpi, editingMachine]);

  const editTotalAllottedSpindles = useMemo(
    () => editAllocations.reduce((sum, r) => sum + Math.max(0, Math.round(Number(r.allottedSpindles) || 0)), 0),
    [editAllocations]
  );

  const editDeckSpindleTotals = useMemo(() => {
    let upper = 0;
    let lower = 0;
    for (const r of editAllocations) {
      const sp = Math.max(0, Math.round(Number(r.allottedSpindles) || 0));
      if (r.deck === 'lower') lower += sp;
      else upper += sp;
    }
    return { upper, lower };
  }, [editAllocations]);

  const openBulkModal = (preselectType?: MachineType) => {
    const target = preselectType ?? 'tfo';
    const meta = MACHINE_TYPE_CATALOG[target];
    setBulkType(target);
    setBulkSpindles(target === 'tfo' ? '240' : target === 'sz' ? '180' : target === 'combinator' ? '60' : '48');
    setBulkKgPerSpindle(String(meta.defaultKgPerSpindlePerDay));
    setBulkEffPct('85');
    setBulkHours('22');
    setBulkTpi('');
    setBulkConfirmed(true);
    setBulkOpen(true);
  };

  const handleBulkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sp = Math.round(Number(bulkSpindles));
    if (!Number.isFinite(sp) || sp <= 0) return;
    const parsedBulkTpi =
      bulkType === 'tfo' && bulkTpi.trim() && Number(bulkTpi) > 0
        ? Math.min(200, Number(bulkTpi))
        : undefined;
    onBulkUpdateSpindles({
      machineType: bulkType,
      spindleCount: sp,
      spindleConfirmed: bulkConfirmed,
      kgPerSpindlePerDay: Math.max(0.05, Number(bulkKgPerSpindle) || MACHINE_TYPE_CATALOG[bulkType].defaultKgPerSpindlePerDay),
      efficiencyPct: Math.min(100, Math.max(10, Number(bulkEffPct) || 85)),
      workingHoursPerDay: Math.min(24, Math.max(1, Number(bulkHours) || 22)),
      ...(parsedBulkTpi !== undefined ? { tpi: parsedBulkTpi } : {}),
    });
    setBulkOpen(false);
  };

  const suggestNextMachineMeta = (mt: MachineType) => {
    const meta = MACHINE_TYPE_CATALOG[mt];
    const existingCount = machines.filter((m) => m.machineType === mt).length;
    const num = String(existingCount + 1).padStart(2, '0');
    return {
      code: `${meta.codePrefix}-${num}`,
      name: `${meta.label} ${num}`,
      kgPerSpindle: String(meta.defaultKgPerSpindlePerDay),
      estDaily: String(meta.defaultEstimatedDailyKg),
    };
  };

  const openAddModal = () => {
    const next = suggestNextMachineMeta('tfo');
    setAddType('tfo');
    setAddCode(next.code);
    setAddName(next.name);
    setAddSpindles('');
    setAddSpindleConfirmed(false);
    setAddKgPerSpindle(next.kgPerSpindle);
    setAddEstDailyKg(next.estDaily);
    setAddEffPct('85');
    setAddHours('22');
    setAddRunStatus('idle');
    setAddTpi('20');
    setAddAllocations([]);
    setAddNotes('');
    setAddUseVeto(false);
    setAddError('');
    setAddOpen(true);
  };

  const handleAddTypeChange = (mt: MachineType) => {
    setAddType(mt);
    const next = suggestNextMachineMeta(mt);
    setAddCode(next.code);
    setAddName(next.name);
    setAddKgPerSpindle(next.kgPerSpindle);
    setAddEstDailyKg(next.estDaily);
    if (mt === 'tfo' && !addTpi.trim()) {
      setAddTpi('20');
    }
  };

  const addNewMachineAllocationRow = (deck: TfoDeck = 'upper') => {
    if (addAllocations.length >= 20) return;
    const cap = addSpindles.trim() && Number(addSpindles) > 0 ? Math.round(Number(addSpindles)) : null;
    const used = addAllocations.reduce((s, r) => s + Math.max(0, Math.round(Number(r.allottedSpindles) || 0)), 0);
    const suggested = cap != null ? Math.max(1, cap - used) : addType === 'tfo' ? 120 : 60;
    setAddAllocations((prev) => [
      ...prev,
      {
        id: `alloc-new-${Date.now()}-${prev.length + 1}`,
        deck,
        partyId: activeParties[0]?.id ?? '',
        qualityName: '',
        allottedSpindles: String(suggested),
        pulleySize: addType === 'tfo' ? (deck === 'upper' ? '120 mm' : '115 mm') : '',
        tpi: addType === 'tfo' ? addTpi || '20' : '',
      },
    ]);
    setAddError('');
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCode = addCode.trim().toUpperCase();
    const trimmedName = addName.trim();
    if (trimmedCode.length < 2 || trimmedName.length < 2) {
      setAddError('Enter a valid machine code and name.');
      return;
    }
    if (machines.some((m) => m.code.toLowerCase() === trimmedCode.toLowerCase())) {
      setAddError(`Machine code "${trimmedCode}" already exists.`);
      return;
    }
    const parsedSp = addSpindles.trim() ? Math.round(Number(addSpindles)) : null;
    const finalSp = parsedSp && parsedSp > 0 ? parsedSp : null;
    const isTfo = addType === 'tfo';
    const parsedTpi = isTfo && addTpi.trim() ? Number(addTpi) : undefined;
    if (isTfo && parsedTpi !== undefined && (!Number.isFinite(parsedTpi) || parsedTpi <= 0 || parsedTpi > 200)) {
      setAddError('TFO TPI must be between 1 and 200.');
      return;
    }

    const parsedAllocs = parseDraftRows(addAllocations, addType, addTpi);
    const check = validateMachineAllocations({
      machineType: addType,
      spindleCount: finalSp,
      allocations: parsedAllocs,
    });
    if (!check.valid) {
      setAddError(check.error ?? 'Invalid party & spindle allocations.');
      return;
    }
    const syncedPrimary = syncPrimaryAssignmentFromAllocations(parsedAllocs);

    onAddMachine(
      {
        code: trimmedCode,
        name: trimmedName,
        machineType: addType,
        spindleCount: finalSp,
        spindleConfirmed: Boolean(finalSp && addSpindleConfirmed),
        kgPerSpindlePerDay: Math.max(0.05, Number(addKgPerSpindle) || MACHINE_TYPE_CATALOG[addType].defaultKgPerSpindlePerDay),
        estimatedDailyKg: Math.max(1, Number(addEstDailyKg) || MACHINE_TYPE_CATALOG[addType].defaultEstimatedDailyKg),
        efficiencyPct: Math.min(100, Math.max(10, Number(addEffPct) || 85)),
        workingHoursPerDay: Math.min(24, Math.max(1, Number(addHours) || 22)),
        runStatus: addRunStatus,
        tpi: isTfo ? parsedTpi : undefined,
        allocations: parsedAllocs.length > 0 ? parsedAllocs : undefined,
        assignedPartyId: syncedPrimary.assignedPartyId,
        assignedPartyName: syncedPrimary.assignedPartyName,
        assignedYarnSpec: syncedPrimary.assignedYarnSpec,
        notes: addNotes.trim() || undefined,
      },
      isAdmin && addUseVeto
    );
    setAddUseVeto(false);
    setAddOpen(false);
  };

  const handleManagePartyMachines = (partyId: string) => {
    setTypeFilter('all');
    setStatusFilter('all');
    setPartyFilter(partyId);
    setActiveTab('floor');
  };

  const stageLabel = (stage: 'primary' | 'preparatory' | 'finishing') => {
    if (stage === 'primary') return lang === 'hi' ? 'मुख्य उत्पादन' : 'Primary';
    if (stage === 'preparatory') return lang === 'hi' ? 'फ़ीडर / डबलिंग' : 'Preparatory';
    return lang === 'hi' ? 'फ़िनिशिंग' : 'Finishing';
  };

  const forecastTotals = useMemo(() => {
    return filteredForecastRows.reduce(
      (acc, r) => ({
        stockKg: round2(acc.stockKg + r.balanceTotalKg),
        primaryDailyKg: round2(acc.primaryDailyKg + r.primaryDailyOutputKg),
        auxDailyKg: round2(acc.auxDailyKg + r.auxiliaryDailyCapacityKg),
        horizonKg: round2(acc.horizonKg + r.horizonOutputKg),
        combinatorEffectiveDailyKg: round2(acc.combinatorEffectiveDailyKg + r.combinatorEffectiveDailyKg),
        tfoEffectiveDailyKg: round2(acc.tfoEffectiveDailyKg + r.tfoEffectiveDailyKg),
        tfoRatedDailyKg: round2(acc.tfoRatedDailyKg + r.tfoRatedDailyKg),
      }),
      {
        stockKg: 0,
        primaryDailyKg: 0,
        auxDailyKg: 0,
        horizonKg: 0,
        combinatorEffectiveDailyKg: 0,
        tfoEffectiveDailyKg: 0,
        tfoRatedDailyKg: 0,
      }
    );
  }, [filteredForecastRows]);

  return (
    <div className="space-y-6">
      <datalist id="mill-yarn-qualities">
        {qualitySuggestions.map((spec) => (
          <option key={spec} value={spec} />
        ))}
      </datalist>
      <datalist id="mill-tfo-pulleys">
        {pulleySuggestions.map((size) => (
          <option key={size} value={size} />
        ))}
      </datalist>

      {/* Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {t(lang, 'machinesTitle')}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {t(lang, 'machinesSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          {/* Horizon Segmented Control */}
          <div
            className="inline-flex max-w-full overflow-x-auto items-center p-1 bg-slate-100 rounded-lg border border-slate-200"
            role="group"
            aria-label="Forecast horizon"
          >
            {HORIZON_OPTIONS.map((days) => (
              <button
                key={days}
                type="button"
                data-testid={`horizon-${days}`}
                onClick={() => setHorizonDays(days)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  horizonDays === days
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {days} {lang === 'hi' ? 'दिन' : 'Days'}
              </button>
            ))}
          </div>

          {canEditFloor && (
            <button
              type="button"
              data-testid="open-bulk-spindles-btn"
              onClick={() => openBulkModal()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {t(lang, 'bulkConfirmSpindles')}
            </button>
          )}

          {canEditFloor && (
            <button
              type="button"
              data-testid="open-add-machine-btn"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(lang, 'addMachineBtn')}
            </button>
          )}

          <button
            type="button"
            data-testid="open-tpi-calculator-btn"
            onClick={() => setActiveTab('tpi_calc')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 ${
              activeTab === 'tpi_calc'
                ? 'bg-indigo-700 text-white border-indigo-700 shadow-sm'
                : 'text-indigo-700 bg-indigo-50 border-indigo-200 hover:bg-indigo-100'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            {t(lang, 'tpiCalculatorTab')}
          </button>

          <button
            type="button"
            data-testid="export-machines-excel-btn"
            onClick={() => onExportForecastExcel(horizonDays)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {t(lang, 'exportExcel')}
          </button>
        </div>
      </div>

      {/* Spindle Unconfirmed Banner */}
      {report.spindleUnconfirmedMachines > 0 && (
        <div
          data-testid="spindle-tbd-banner"
          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 bg-amber-50/80 border border-amber-200 rounded-lg text-xs text-amber-900"
        >
          <div className="flex items-start sm:items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong className="font-semibold">
                {lang === 'hi'
                  ? `${report.spindleUnconfirmedMachines} / ${report.totalApprovedMachines} मशीनों के स्पिंडल अभी कन्फर्म नहीं हैं:`
                  : `Spindles not confirmed yet on ${report.spindleUnconfirmedMachines} of ${report.totalApprovedMachines} machines:`}
              </strong>{' '}
              {lang === 'hi'
                ? 'पार्टी-वार उत्पादन पूर्वानुमान अभी अनुमानित दैनिक उत्पादन (kg/day) पर चल रहा है। स्पिंडल कन्फर्म होते ही सटीक स्पिंडल गणना अपने-आप लागू हो जाएगी।'
                : 'Party-wise production forecast currently uses estimated daily output (kg/day). Enter and confirm spindle counts anytime to switch to exact spindle-based calculation.'}
            </span>
          </div>
          {canEditFloor && (
            <button
              type="button"
              onClick={() => openBulkModal('tfo')}
              className="px-3 py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-100/60 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              {lang === 'hi' ? 'स्पिंडल कन्फर्म करें' : 'Confirm Spindles'}
            </button>
          )}
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div
          data-testid="kpi-total-machines"
          className="bg-white border border-slate-200 rounded-xl p-4"
        >
          <div className="text-xs font-medium text-slate-500">{t(lang, 'totalMachinesKpi')}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {report.totalApprovedMachines}
          </div>
          <div className="text-xs text-slate-500 mt-1.5 flex items-center gap-1.5">
            <span className="text-emerald-700 font-medium">
              {report.runningMachines} {t(lang, 'machineRunning')}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {report.idleMachines} {t(lang, 'machineIdle')}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {report.maintenanceMachines} {t(lang, 'machineMaintenanceShort')}
            </span>
          </div>
        </div>

        <div
          data-testid="kpi-spindle-status"
          className="bg-white border border-slate-200 rounded-xl p-4"
        >
          <div className="text-xs font-medium text-slate-500">{t(lang, 'spindleStatusKpi')}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {report.spindleConfirmedMachines} / {report.totalApprovedMachines}
          </div>
          <div className="text-xs mt-1.5 text-slate-500">
            {report.totalConfirmedSpindles > 0 ? (
              <span className="text-emerald-700 font-medium font-mono tabular-nums">
                {formatIndianNumber(report.totalConfirmedSpindles)} {t(lang, 'confirmedSpindlesUnit')}
              </span>
            ) : (
              <span className="text-amber-700 font-medium">
                {t(lang, 'spindlesNotConfirmedYet')}
              </span>
            )}
          </div>
        </div>

        <div
          data-testid="kpi-daily-output"
          className="bg-white border border-slate-200 rounded-xl p-4"
        >
          <div className="text-xs font-medium text-slate-500">{t(lang, 'dailyPrimaryOutputKpi')}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
            {formatIndianNumber(report.totalPrimaryDailyKg, 1)} kg/d
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
            {lang === 'hi' ? 'सहायक क्षमता:' : 'Aux / Feeder:'}{' '}
            {formatIndianNumber(report.totalAuxiliaryDailyKg, 1)} kg/d
          </div>
        </div>

        <div
          data-testid="kpi-horizon-forecast"
          className="bg-white border border-slate-200 rounded-xl p-4"
        >
          <div className="text-xs font-medium text-slate-500">
            {t(lang, 'forecastOutputKpi')} ({horizonDays} {lang === 'hi' ? 'दिन' : 'Days'})
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {formatIndianNumber(report.totalHorizonForecastKg, 0)} kg
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {report.assignedPartiesCount} {t(lang, 'assignedPartiesLabel')}
          </div>
        </div>
      </div>

      {/* 6-Machine-Type Fleet Summary Bar (Interactive Filter Controls) */}
      <div
        data-testid="fleet-type-strip"
        className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3"
      >
        {report.fleetByType.map((item) => {
          const isSelected = activeTab === 'floor' && typeFilter === item.machineType;
          const isCombinatorCard = item.machineType === 'combinator';
          const isTfoCard = item.machineType === 'tfo';
          const displayDailyKg = isCombinatorCard
            ? report.dependencyPipeline.combinatorEffectiveDailyKg
            : isTfoCard
            ? report.dependencyPipeline.tfoEffectiveDailyKg
            : item.effectiveDailyKg;
          const isConstrainedCard =
            (isCombinatorCard || isTfoCard) && displayDailyKg < item.effectiveDailyKg;

          return (
            <button
              key={item.machineType}
              type="button"
              data-testid={`fleet-type-card-${item.machineType}`}
              onClick={() => {
                setTypeFilter(item.machineType);
                setPartyFilter('all');
                setActiveTab('floor');
              }}
              className={`text-left p-3.5 rounded-xl border transition-colors ${
                isSelected
                  ? 'bg-blue-50/70 border-blue-400'
                  : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 truncate">
                  {item.label}
                </span>
                <span
                  data-testid={`fleet-type-count-${item.machineType}`}
                  className="text-lg font-bold font-mono tabular-nums text-slate-900 shrink-0"
                >
                  {item.totalCount}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1.5">
                <span>{stageLabel(item.stage)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {item.runningCount}/{item.totalCount} {lang === 'hi' ? 'चालू' : 'run'}
                </span>
              </div>
              {(isCombinatorCard || isTfoCard) && (
                <div className="text-[10px] font-medium text-blue-700 mt-1 truncate">
                  {isCombinatorCard
                    ? lang === 'hi'
                      ? 'कच्चे माल पर निर्भर'
                      : 'Depends on Raw Material'
                    : lang === 'hi'
                    ? 'कॉम्बिनेटर उत्पादन पर निर्भर'
                    : 'Depends on Combinator'}
                </div>
              )}
              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5 text-[11px] font-mono tabular-nums">
                <span
                  className={`font-medium whitespace-nowrap ${
                    isConstrainedCard ? 'text-amber-700' : 'text-slate-700'
                  }`}
                >
                  {isConstrainedCard ? (
                    <>
                      {formatIndianNumber(displayDailyKg, 0)}
                      <span className="text-slate-400 font-normal">
                        /{formatIndianNumber(item.effectiveDailyKg, 0)}
                      </span>{' '}
                      kg/d
                    </>
                  ) : (
                    `${formatIndianNumber(displayDailyKg, 0)} kg/d`
                  )}
                </span>
                <span
                  className={`whitespace-nowrap shrink-0 ${
                    item.confirmedSpindlesCount === item.totalCount && item.totalCount > 0
                      ? 'text-emerald-700 font-medium'
                      : 'text-amber-700'
                  }`}
                >
                  {item.totalSpindles > 0
                    ? `${formatIndianNumber(item.totalSpindles)} sp`
                    : 'TBD'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Workspace Tabs */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="inline-flex shrink-0 max-w-full overflow-x-auto items-center p-1 bg-slate-100 rounded-lg border border-slate-200 self-start">
          <button
            type="button"
            data-testid="tab-party-forecast"
            onClick={() => setActiveTab('forecast')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'forecast'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t(lang, 'partyForecastTab')}
          </button>
          <button
            type="button"
            data-testid="tab-machine-floor"
            onClick={() => setActiveTab('floor')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'floor'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t(lang, 'machineFloorTab')} ({machines.length})
          </button>
          <button
            type="button"
            data-testid="tab-tpi-calculator"
            onClick={() => setActiveTab('tpi_calc')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'tpi_calc'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            {t(lang, 'tpiCalculatorTab')}
          </button>
        </div>

        <div className="text-xs text-slate-500 min-w-0">
          {activeTab === 'tpi_calc'
            ? lang === 'hi'
              ? 'TFO चेंज गियर ऑटो कैलकुलेटर — JC (67 चार्ट सेट) व PR Tex (76 चार्ट सेट) मशीन मेक सपोर्ट।'
              : 'TFO change gear auto calculator supporting Make JC (67 chart sets) and Make PR Tex (76 chart sets).'
            : lang === 'hi'
            ? 'प्राथमिक उत्पादन (TFO + S&Z + Intermingle) से पार्टी-वार आउटपुट; Combinator / Filler / Rewinder सहायक क्षमता के रूप में अलग ट्रैक होते हैं।'
            : 'Primary twisting output (TFO + S&Z + Intermingle) drives finished forecast; Combinator, Bobbin Filler & Rewinder track support capacity.'}
        </div>
      </div>

      {/* TAB 1: PARTY-WISE PRODUCTION FORECAST */}
      {activeTab === 'forecast' && (
        <div className="space-y-6">
          {/* Production Dependency Chain: Raw Material -> Combinator -> TFO */}
          <div
            data-testid="machine-dependency-pipeline"
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {lang === 'hi'
                    ? 'उत्पादन निर्भरता श्रृंखला: कच्चा माल → कॉम्बिनेटर → TFO'
                    : 'Production Dependency Chain: Raw Material → Combinator → TFO'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang === 'hi'
                    ? 'कॉम्बिनेटर उत्पादन लाइव कच्चे माल स्टॉक पर निर्भर है, और TFO उत्पादन कॉम्बिनेटर फ़ीड पर निर्भर है।'
                    : 'Combinator output depends on live raw material balance; TFO output is capped by running Combinator production for each party.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
                <span className="text-emerald-700 font-mono tabular-nums">
                  {report.dependencyPipeline.tfoSyncedPartiesCount}{' '}
                  {lang === 'hi' ? 'सिंक' : 'Synced'}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-amber-700 font-mono tabular-nums">
                  {report.dependencyPipeline.tfoBottleneckPartiesCount}{' '}
                  {lang === 'hi' ? 'बॉटलनेक' : 'Bottleneck'}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-rose-700 font-mono tabular-nums">
                  {report.dependencyPipeline.tfoBlockedPartiesCount}{' '}
                  {lang === 'hi' ? 'अवरुद्ध (Blocked)' : 'Blocked'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-11 gap-3 items-stretch">
              {/* Stage 1: Raw Material Stock */}
              <div
                data-testid="pipeline-stage-raw"
                className="lg:col-span-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {lang === 'hi' ? 'चरण 1 · कच्चा माल स्टॉक' : 'Stage 1 · Raw Material Stock'}
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                    {formatIndianNumber(report.dependencyPipeline.totalRawMaterialKg, 1)} kg
                  </div>
                  <div className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
                    {lang === 'hi' ? 'कॉम्बिनेटर पार्टियों के पास:' : 'Backing Combinators:'}{' '}
                    <span className="font-semibold text-slate-900">
                      {formatIndianNumber(report.dependencyPipeline.rawStockBackingCombinatorsKg, 1)} kg
                    </span>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 mt-3 pt-2.5 border-t border-slate-200">
                  {lang === 'hi'
                    ? 'पॉलिएस्टर + कॉटन शेष स्टॉक कॉम्बिनेटर मशीनों को चलाता है'
                    : 'Live Polyester + Cotton balance feeds Combinator machines'}
                </div>
              </div>

              <div className="hidden lg:flex lg:col-span-1 items-center justify-center text-slate-400">
                <ArrowRight className="w-5 h-5" />
              </div>

              {/* Stage 2: Combinator Production (Depends on Raw Material) */}
              <div
                data-testid="pipeline-stage-combinator"
                className="lg:col-span-3 rounded-lg border border-blue-200 bg-blue-50/40 p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                    {lang === 'hi' ? 'चरण 2 · कॉम्बिनेटर उत्पादन' : 'Stage 2 · Combinator Output'}
                  </div>
                  <div
                    data-testid="pipeline-combinator-effective-kg"
                    className="text-xl font-bold font-mono tabular-nums text-blue-900 mt-1.5"
                  >
                    {formatIndianNumber(report.dependencyPipeline.combinatorEffectiveDailyKg, 1)} kg/d
                  </div>
                  <div className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
                    {lang === 'hi' ? 'रेटेड क्षमता:' : 'Rated Capacity:'}{' '}
                    <span className="font-semibold text-slate-800">
                      {formatIndianNumber(report.dependencyPipeline.combinatorRatedDailyKg, 1)} kg/d
                    </span>
                    {' · '}
                    {horizonDays}d:{' '}
                    <span className="font-semibold text-blue-800">
                      {formatIndianNumber(report.dependencyPipeline.combinatorHorizonOutputKg, 0)} kg
                    </span>
                  </div>
                </div>
                <div className="text-[11px] mt-3 pt-2.5 border-t border-blue-200/70">
                  {report.dependencyPipeline.combinatorStarvedPartiesCount > 0 ? (
                    <span className="font-semibold text-rose-700">
                      {lang === 'hi'
                        ? `${report.dependencyPipeline.combinatorStarvedPartiesCount} पार्टी में कच्चा माल शून्य — कॉम्बिनेटर रुका`
                        : `${report.dependencyPipeline.combinatorStarvedPartiesCount} party has 0 kg raw stock — Combinator halted`}
                    </span>
                  ) : report.dependencyPipeline.combinatorLowRawPartiesCount > 0 ? (
                    <span className="font-medium text-amber-800">
                      {lang === 'hi'
                        ? `${report.dependencyPipeline.combinatorLowRawPartiesCount} पार्टी में कच्चा माल ${horizonDays} दिन से कम`
                        : `${report.dependencyPipeline.combinatorLowRawPartiesCount} party raw stock below ${horizonDays}d Combinator demand`}
                    </span>
                  ) : (
                    <span className="text-emerald-700 font-medium">
                      {lang === 'hi'
                        ? 'सभी चालू कॉम्बिनेटर को पर्याप्त कच्चा माल उपलब्ध'
                        : 'All running Combinators backed by live raw material'}
                    </span>
                  )}
                </div>
              </div>

              <div className="hidden lg:flex lg:col-span-1 items-center justify-center text-slate-400">
                <ArrowRight className="w-5 h-5" />
              </div>

              {/* Stage 3: TFO Production (Depends on Combinator Production) */}
              <div
                data-testid="pipeline-stage-tfo"
                className={`lg:col-span-3 rounded-lg border p-4 flex flex-col justify-between ${
                  report.dependencyPipeline.tfoShortfallDailyKg > 0
                    ? 'border-amber-200 bg-amber-50/40'
                    : 'border-emerald-200 bg-emerald-50/40'
                }`}
              >
                <div>
                  <div
                    className={`text-[11px] font-semibold uppercase tracking-wide ${
                      report.dependencyPipeline.tfoShortfallDailyKg > 0
                        ? 'text-amber-800'
                        : 'text-emerald-800'
                    }`}
                  >
                    {lang === 'hi' ? 'चरण 3 · TFO प्रभावी उत्पादन' : 'Stage 3 · Effective TFO Output'}
                  </div>
                  <div
                    data-testid="pipeline-tfo-effective-kg"
                    className={`text-xl font-bold font-mono tabular-nums mt-1.5 ${
                      report.dependencyPipeline.tfoShortfallDailyKg > 0
                        ? 'text-amber-900'
                        : 'text-emerald-900'
                    }`}
                  >
                    {formatIndianNumber(report.dependencyPipeline.tfoEffectiveDailyKg, 1)} kg/d
                  </div>
                  <div className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
                    {lang === 'hi' ? 'रेटेड TFO:' : 'Rated TFO:'}{' '}
                    <span className="font-semibold text-slate-800">
                      {formatIndianNumber(report.dependencyPipeline.tfoRatedDailyKg, 1)} kg/d
                    </span>
                    {' · '}
                    {horizonDays}d:{' '}
                    <span className="font-semibold text-slate-900">
                      {formatIndianNumber(report.dependencyPipeline.tfoHorizonOutputKg, 0)} kg
                    </span>
                  </div>
                </div>
                <div className="text-[11px] mt-3 pt-2.5 border-t border-slate-200/80">
                  {report.dependencyPipeline.tfoShortfallDailyKg > 0 ? (
                    <span className="font-semibold text-rose-700 font-mono tabular-nums">
                      {lang === 'hi'
                        ? `कॉम्बिनेटर कमी: -${formatIndianNumber(report.dependencyPipeline.tfoShortfallDailyKg, 1)} kg/d`
                        : `Combinator Feed Shortfall: -${formatIndianNumber(report.dependencyPipeline.tfoShortfallDailyKg, 1)} kg/d`}
                    </span>
                  ) : (
                    <span className="text-emerald-700 font-medium">
                      {lang === 'hi'
                        ? 'TFO उत्पादन कॉम्बिनेटर के साथ पूर्ण सिंक में'
                        : 'TFO output fully synced with Combinator production'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
          {/* Chart: Party Raw Stock vs Forecasted Output */}
          {chartData.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    {t(lang, 'forecastChartTitle')} ({horizonDays} {lang === 'hi' ? 'दिन' : 'Days'})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {lang === 'hi'
                      ? 'प्रत्येक पार्टी के वर्तमान कच्चे माल स्टॉक (kg) की तुलना अनुमानित उत्पादन क्षमता से'
                      : 'Compare live party raw yarn balance stock (kg) against projected primary twisting output'}
                  </p>
                </div>
              </div>
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                    <Tooltip
                      formatter={(val: unknown) => `${formatIndianNumber(Number(val) || 0, 1)} kg`}
                      labelFormatter={(_label, payload) =>
                        payload && payload[0]?.payload?.fullName ? String(payload[0].payload.fullName) : ''
                      }
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="rawStockKg"
                      name={lang === 'hi' ? 'शेष कच्चा स्टॉक (kg)' : 'Live Raw Stock (kg)'}
                      fill="#64748B"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="forecastKg"
                      name={lang === 'hi' ? `${horizonDays} दिन का पूर्वानुमान (kg)` : `${horizonDays}d Forecast Output (kg)`}
                      fill="#2563EB"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Party-wise Production Forecast Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200 self-start">
                <button
                  type="button"
                  onClick={() => setForecastFilter('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                    forecastFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {t(lang, 'filterAll')} ({report.rows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setForecastFilter('assigned')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                    forecastFilter === 'assigned' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {lang === 'hi' ? 'आवंटित' : 'Assigned'} ({report.assignedPartiesCount})
                </button>
                <button
                  type="button"
                  onClick={() => setForecastFilter('unassigned_stock')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                    forecastFilter === 'unassigned_stock' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {lang === 'hi' ? 'स्टॉक है पर मशीन नहीं' : 'Stock Without Machine'}
                </button>
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  data-testid="forecast-party-search"
                  value={forecastSearch}
                  onChange={(e) => setForecastSearch(e.target.value)}
                  placeholder={lang === 'hi' ? 'पार्टी, मशीन कोड या स्पेक खोजें...' : 'Search party, machine code, spec...'}
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table
                data-testid="party-forecast-table"
                className="w-full text-xs border-collapse"
              >
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="text-left font-semibold px-4 py-3">{t(lang, 'colPartyName')}</th>
                    <th className="text-right font-semibold px-3 py-3">{t(lang, 'liveRawStockCol')}</th>
                    <th className="text-left font-semibold px-3 py-3">{t(lang, 'assignedMachinesCol')}</th>
                    <th className="text-left font-semibold px-3 py-3">
                      {lang === 'hi' ? 'कॉम्बिनेटर → TFO निर्भरता' : 'Combinator → TFO Flow'}
                    </th>
                    <th className="text-right font-semibold px-3 py-3">{t(lang, 'dailyOutputCol')}</th>
                    <th className="text-right font-semibold px-3 py-3">
                      {horizonDays}d {t(lang, 'forecastCol')}
                    </th>
                    <th className="text-right font-semibold px-3 py-3">{t(lang, 'stockClearanceCol')}</th>
                    <th className="text-left font-semibold px-3 py-3">{t(lang, 'spindleBasisCol')}</th>
                    <th className="text-right font-semibold px-4 py-3">{lang === 'hi' ? 'कार्य' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredForecastRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                        {lang === 'hi' ? 'कोई पार्टी नहीं मिली।' : 'No parties match the current filter.'}
                      </td>
                    </tr>
                  ) : (
                    filteredForecastRows.map((row) => (
                      <tr
                        key={row.partyId}
                        data-testid={`forecast-row-${row.partyId}`}
                        className="hover:bg-slate-50/70"
                      >
                        <td className="px-4 py-3 align-top">
                          <div className="font-semibold text-slate-900">{row.partyName}</div>
                          {row.yarnSpecs.length > 0 && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {row.yarnSpecs.join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right align-top font-mono tabular-nums">
                          <div
                            className={`font-semibold ${
                              row.balanceTotalKg > 0 ? 'text-slate-900' : 'text-slate-400'
                            }`}
                          >
                            {formatIndianNumber(row.balanceTotalKg, 1)} kg
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            P: {formatIndianNumber(row.balancePolyKg, 0)} · C: {formatIndianNumber(row.balanceCottonKg, 0)}
                          </div>
                        </td>
                        <td className="px-3 py-3 align-top">
                          {row.allocationDetails.length === 0 ? (
                            <span className="text-slate-400">
                              {lang === 'hi' ? 'कोई मशीन नहीं' : 'Not assigned'}
                            </span>
                          ) : (
                            <div className="space-y-1">
                              {row.allocationDetails.map((d, idx) => (
                                <div
                                  key={`${d.machineId}-${idx}`}
                                  className="text-[11px] leading-snug flex flex-wrap items-center gap-x-1.5 gap-y-0.5"
                                >
                                  <span className="font-mono font-semibold text-slate-900">{d.machineCode}</span>
                                  {d.machineType === 'tfo' && d.deck && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                        d.deck === 'upper'
                                          ? 'bg-sky-50 text-sky-800 border-sky-200'
                                          : 'bg-amber-50 text-amber-800 border-amber-200'
                                      }`}
                                    >
                                      {d.deck === 'upper' ? 'Upper' : 'Lower'}
                                    </span>
                                  )}
                                  {d.qualityName && <span className="text-slate-600">· {d.qualityName}</span>}
                                  {d.allottedSpindles > 0 && (
                                    <span className="font-mono tabular-nums font-semibold text-blue-700">
                                      · {formatIndianNumber(d.allottedSpindles)} sp
                                    </span>
                                  )}
                                  {d.machineType === 'tfo' && d.pulleySize && (
                                    <span className="font-mono tabular-nums font-medium text-teal-700">
                                      · P: {d.pulleySize}
                                    </span>
                                  )}
                                  {d.machineType === 'tfo' && typeof d.tpi === 'number' && d.tpi > 0 && (
                                    <span className="font-mono tabular-nums font-medium text-indigo-700">
                                      · {d.tpi} TPI
                                    </span>
                                  )}
                                </div>
                              ))}
                              <div className="text-[11px] text-slate-500 pt-0.5">
                                {row.primaryMachinesCount} {lang === 'hi' ? 'प्राथमिक' : 'primary'}
                                {row.auxiliaryMachinesCount > 0
                                  ? ` · ${row.auxiliaryMachinesCount} ${lang === 'hi' ? 'सहायक' : 'aux'}`
                                  : ''}
                                {row.allottedSpindlesTotal > 0
                                  ? ` · ${formatIndianNumber(row.allottedSpindlesTotal)} ${lang === 'hi' ? 'आवंटित स्पिंडल' : 'allotted sp'}`
                                  : ''}
                              </div>
                            </div>
                          )}
                        </td>
                        <td
                          data-testid={`forecast-dependency-${row.partyId}`}
                          className="px-3 py-3 align-top min-w-[205px]"
                        >
                          {row.tfoRatedDailyKg <= 0 && row.combinatorRatedDailyKg <= 0 && row.combinatorCodes.length === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <div className="space-y-1 text-[11px]">
                              <div className="font-mono tabular-nums text-slate-700">
                                <span className="font-sans font-medium text-slate-500">
                                  {lang === 'hi' ? 'कॉम्बिनेटर:' : 'Comb:'}{' '}
                                </span>
                                {row.combinatorStatus === 'no_raw_material' ? (
                                  <span className="font-sans font-semibold text-rose-700">
                                    0 kg/d ({lang === 'hi' ? 'कच्चा माल नहीं' : 'No Raw Stock'})
                                  </span>
                                ) : row.combinatorEffectiveDailyKg > 0 ? (
                                  <span className="font-semibold text-blue-800">
                                    {formatIndianNumber(row.combinatorEffectiveDailyKg, 1)} kg/d
                                    {row.combinatorRawDaysRemaining != null && (
                                      <span className="text-slate-500 font-normal">
                                        {' '}({formatIndianNumber(row.combinatorRawDaysRemaining, 1)}d raw)
                                      </span>
                                    )}
                                  </span>
                                ) : (
                                  <span className="font-sans text-rose-700 font-semibold">
                                    {lang === 'hi' ? 'कोई कॉम्बिनेटर चालू नहीं' : 'No Running Comb'}
                                  </span>
                                )}
                              </div>

                              {row.tfoRatedDailyKg > 0 && (
                                <div className="font-mono tabular-nums">
                                  <span className="font-sans font-medium text-slate-500">
                                    {lang === 'hi' ? 'प्रभावी TFO:' : 'Eff. TFO:'}{' '}
                                  </span>
                                  <span
                                    className={`font-bold ${
                                      row.tfoDependencyStatus === 'synced'
                                        ? 'text-emerald-700'
                                        : row.tfoDependencyStatus === 'combinator_bottleneck'
                                        ? 'text-amber-700'
                                        : 'text-rose-700'
                                    }`}
                                  >
                                    {formatIndianNumber(row.tfoEffectiveDailyKg, 1)}
                                  </span>
                                  <span className="text-slate-400">
                                    /{formatIndianNumber(row.tfoRatedDailyKg, 1)} kg/d
                                  </span>
                                </div>
                              )}

                              {row.tfoDependencyStatus === 'synced' && (
                                <div className="font-semibold text-emerald-700">
                                  {lang === 'hi'
                                    ? `सिंक (${row.runningCombinatorCodes.join(', ')})`
                                    : `Synced (${row.runningCombinatorCodes.join(', ')})`}
                                </div>
                              )}
                              {row.tfoDependencyStatus === 'combinator_bottleneck' && (
                                <div className="font-semibold text-amber-700">
                                  {lang === 'hi'
                                    ? `कॉम्बिनेटर बॉटलनेक (-${formatIndianNumber(row.tfoShortfallDailyKg, 1)} kg/d)`
                                    : `Combinator Bottleneck (-${formatIndianNumber(row.tfoShortfallDailyKg, 1)} kg/d)`}
                                </div>
                              )}
                              {row.tfoDependencyStatus === 'blocked_no_combinator' && (
                                <div className="font-semibold text-rose-700">
                                  {lang === 'hi'
                                    ? 'अवरुद्ध: कॉम्बिनेटर फ़ीड नहीं'
                                    : 'Blocked: No Combinator Feed'}
                                </div>
                              )}
                              {row.tfoDependencyStatus === 'blocked_no_raw' && (
                                <div className="font-semibold text-rose-700">
                                  {lang === 'hi'
                                    ? 'अवरुद्ध: कच्चा माल नहीं'
                                    : 'Blocked: No Raw Material'}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right align-top font-mono tabular-nums">
                          <div
                            data-testid={`forecast-daily-${row.partyId}`}
                            className={`font-semibold ${
                              row.primaryDailyOutputKg > 0 ? 'text-blue-700' : 'text-slate-400'
                            }`}
                          >
                            {row.primaryDailyOutputKg > 0
                              ? `${formatIndianNumber(row.primaryDailyOutputKg, 1)} kg/d`
                              : '—'}
                          </div>
                          {row.tfoRatedDailyKg > 0 && row.effectivePrimaryDailyOutputKg < row.primaryDailyOutputKg && (
                            <div className="text-[11px] text-amber-700 font-medium mt-0.5">
                              {lang === 'hi' ? 'प्रभावी:' : 'Eff:'}{' '}
                              {formatIndianNumber(row.effectivePrimaryDailyOutputKg, 1)} kg/d
                            </div>
                          )}
                          {row.auxiliaryDailyCapacityKg > 0 && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Aux: {formatIndianNumber(row.auxiliaryDailyCapacityKg, 0)} kg/d
                            </div>
                          )}
                          {row.feederBottleneck && row.tfoDependencyStatus === 'no_tfo' && (() => {
                            const prepDailyKg = round2(
                              row.allocationDetails
                                .filter((d) => isPreparatoryFeederMachine(d.machineType))
                                .reduce((sum, d) => sum + d.dailyOutputKg, 0)
                            );
                            return (
                              <div className="text-[11px] font-sans font-semibold text-rose-700 mt-0.5">
                                {lang === 'hi'
                                  ? `फ़ीडर बॉटलनेक (प्रेप ${formatIndianNumber(prepDailyKg, 0)} kg/d)`
                                  : `Feeder Bottleneck (Prep ${formatIndianNumber(prepDailyKg, 0)} kg/d)`}
                              </div>
                            );
                          })()}
                        </td>
                        <td
                          data-testid={`forecast-horizon-${row.partyId}`}
                          className="px-3 py-3 text-right align-top font-mono tabular-nums font-bold text-slate-900"
                        >
                          <div>
                            {row.horizonOutputKg > 0
                              ? `${formatIndianNumber(row.horizonOutputKg, 0)} kg`
                              : '—'}
                          </div>
                          {row.tfoRatedDailyKg > 0 && (
                            <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                              {lang === 'hi' ? 'TFO प्रभावी:' : 'TFO eff:'}{' '}
                              <span
                                className={
                                  row.tfoHorizonOutputKg > 0 ? 'font-semibold text-slate-700' : 'font-semibold text-rose-700'
                                }
                              >
                                {formatIndianNumber(row.tfoHorizonOutputKg, 0)} kg
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right align-top font-mono tabular-nums">
                          {row.daysToClearStock != null ? (
                            <div>
                              <div className="font-semibold text-slate-900">
                                {row.daysToClearStock} {lang === 'hi' ? 'दिन' : 'days'}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {row.projectedCompletionDate}
                              </div>
                            </div>
                          ) : row.balanceTotalKg > 0 ? (
                            <span className="font-sans text-amber-700 font-medium">
                              {lang === 'hi' ? 'मशीन आवंटित करें' : 'Assign twister'}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 align-top">
                          {row.spindleBasis === 'confirmed' && (
                            <span className="font-semibold text-emerald-700">
                              {lang === 'hi' ? 'स्पिंडल कन्फर्म' : 'Spindle Confirmed'}
                            </span>
                          )}
                          {row.spindleBasis === 'mixed' && (
                            <span className="font-semibold text-blue-700">
                              {lang === 'hi' ? 'आंशिक कन्फर्म' : 'Partial Confirmed'}
                            </span>
                          )}
                          {row.spindleBasis === 'estimated_tbd' && (
                            <span className="font-medium text-amber-700">
                              {lang === 'hi' ? 'अनुमानित (स्पिंडल TBD)' : 'Est. (Spindle TBD)'}
                            </span>
                          )}
                          {row.spindleBasis === 'unassigned' && (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right align-top">
                          <button
                            type="button"
                            onClick={() => handleManagePartyMachines(row.partyId)}
                            className="text-xs font-semibold text-blue-600 hover:text-blue-800 whitespace-nowrap"
                          >
                            {lang === 'hi' ? 'मशीनें देखें' : 'Manage'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {filteredForecastRows.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                      <td className="px-4 py-3">{t(lang, 'grandTotal')}</td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums">
                        {formatIndianNumber(forecastTotals.stockKg, 1)} kg
                      </td>
                      <td className="px-3 py-3 text-slate-500 text-xs">
                        {report.runningMachines} {lang === 'hi' ? 'चालू मशीनें' : 'running machines'}
                      </td>
                      <td className="px-3 py-3 text-xs font-mono tabular-nums">
                        <div className="text-blue-800">
                          Comb: {formatIndianNumber(forecastTotals.combinatorEffectiveDailyKg, 1)} kg/d
                        </div>
                        <div className="text-emerald-700">
                          TFO: {formatIndianNumber(forecastTotals.tfoEffectiveDailyKg, 1)} /{' '}
                          {formatIndianNumber(forecastTotals.tfoRatedDailyKg, 1)} kg/d
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-blue-700">
                        {formatIndianNumber(forecastTotals.primaryDailyKg, 1)} kg/d
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-700">
                        {formatIndianNumber(forecastTotals.horizonKg, 0)} kg
                      </td>
                      <td colSpan={3} className="px-3 py-3 text-right text-xs text-slate-500">
                        {lang === 'hi' ? `अवधि: ${horizonDays} दिन` : `Forecast window: ${horizonDays} days`}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MACHINE FLOOR & SPINDLES */}
      {activeTab === 'floor' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-3">
            {/* Machine Type Segmented Filter */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="filter-type-all"
                onClick={() => setTypeFilter('all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 ${
                  typeFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t(lang, 'filterAll')} ({machines.length})
              </button>
              {MACHINE_TYPE_ORDER.map((mt) => {
                const count = machines.filter((m) => m.machineType === mt).length;
                return (
                  <button
                    key={mt}
                    type="button"
                    data-testid={`filter-type-${mt}`}
                    onClick={() => setTypeFilter(mt)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 ${
                      typeFilter === mt
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {MACHINE_TYPE_CATALOG[mt].label} ({count})
                  </button>
                );
              })}
            </div>

            {/* Secondary Filters */}
            <div className="flex flex-col md:flex-row md:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  data-testid="floor-search-input"
                  value={floorSearch}
                  onChange={(e) => setFloorSearch(e.target.value)}
                  placeholder={lang === 'hi' ? 'मशीन कोड, नाम या पार्टी खोजें...' : 'Search machine code, name, party, spec...'}
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | MachineRunStatus)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="all">{lang === 'hi' ? 'सभी स्थिति' : 'All Statuses'}</option>
                <option value="running">{t(lang, 'machineRunning')}</option>
                <option value="idle">{t(lang, 'machineIdle')}</option>
                <option value="maintenance">{t(lang, 'machineMaintenance')}</option>
              </select>

              <select
                aria-label="Filter by party"
                value={partyFilter}
                onChange={(e) => setPartyFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="all">{t(lang, 'allPartiesFilter')}</option>
                <option value="unassigned">{lang === 'hi' ? 'बिना पार्टी (Unassigned)' : 'Unassigned Only'}</option>
                {activeParties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table
              data-testid="machine-floor-table"
              className="w-full text-xs border-collapse"
            >
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="text-left font-semibold px-4 py-3">{t(lang, 'machineCol')}</th>
                  <th className="text-left font-semibold px-3 py-3">{t(lang, 'typeStageCol')}</th>
                  <th className="text-left font-semibold px-3 py-3">{t(lang, 'spindlesCol')}</th>
                  <th className="text-left font-semibold px-3 py-3">{t(lang, 'statusLabel')}</th>
                  <th className="text-left font-semibold px-3 py-3">{t(lang, 'assignedPartyCol')}</th>
                  <th className="text-right font-semibold px-3 py-3">{t(lang, 'rateEfficiencyCol')}</th>
                  <th className="text-right font-semibold px-3 py-3">{t(lang, 'dailyOutputCol')}</th>
                  <th className="text-right font-semibold px-4 py-3">{lang === 'hi' ? 'कार्य' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredFloorMachines.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      {lang === 'hi' ? 'कोई मशीन नहीं मिली।' : 'No machines match your filters.'}
                    </td>
                  </tr>
                ) : (
                  filteredFloorMachines.map((m) => {
                    const meta = MACHINE_TYPE_CATALOG[m.machineType];
                    const dailyKg = calculateMachineDailyOutputKg(m);
                    const depInfo = getMachineFloorDependencyInfo(m, report);
                    const effectiveAllocs = getEffectiveMachineAllocations(m);
                    const allottedSpindles = getMachineAllottedSpindles(m);
                    const freeSpindles = getMachineFreeSpindles(m);
                    const isPendingAdd = m.approvalStatus === 'pending';
                    const isDeletePending = m.deleteApprovalStatus === 'pending';
                    const isConfirmingDel = deletingMachineId === m.id;
                    const tfoTpiVals =
                      m.machineType === 'tfo'
                        ? Array.from(
                            new Set(
                              [
                                ...effectiveAllocs
                                  .map((a) => a.tpi)
                                  .filter((v): v is number => typeof v === 'number' && v > 0),
                                ...(typeof m.tpi === 'number' && m.tpi > 0 ? [m.tpi] : []),
                              ]
                            )
                          ).sort((a, b) => a - b)
                        : [];

                    return (
                      <tr
                        key={m.id}
                        data-testid={`machine-row-${m.id}`}
                        className={`hover:bg-slate-50/70 ${isPendingAdd ? 'bg-amber-50/40' : ''}`}
                      >
                        <td className="px-4 py-3 align-top">
                          <div className="font-mono font-bold text-slate-900">{m.code}</div>
                          <div className="text-[11px] text-slate-500">{m.name}</div>
                          {isPendingAdd && (
                            <div
                              data-testid={`machine-approval-${m.id}`}
                              className="text-[11px] font-semibold text-amber-700 mt-0.5"
                            >
                              PENDING APPROVAL
                            </div>
                          )}
                          {m.isVetoEntry && m.approvalStatus === 'approved' && (
                            <div className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                              APPROVED (VETO)
                            </div>
                          )}
                          {isDeletePending && (
                            <div
                              data-testid={`machine-delete-pending-${m.id}`}
                              className="text-[11px] font-semibold text-rose-700 mt-0.5"
                            >
                              DELETE PENDING
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3 align-top">
                          <div className="font-semibold text-slate-800">{meta.label}</div>
                          <div className="text-[11px] text-slate-500">{stageLabel(meta.stage)}</div>
                          {m.machineType === 'combinator' && (
                            <div
                              data-testid={`machine-dep-rule-${m.id}`}
                              className="text-[10px] font-semibold text-blue-700 mt-0.5"
                            >
                              {lang === 'hi' ? 'कच्चे माल पर निर्भर' : 'Depends on Raw Material'}
                            </div>
                          )}
                          {m.machineType === 'tfo' && (
                            <div className="mt-1 space-y-0.5">
                              <div
                                data-testid={`machine-dep-rule-${m.id}`}
                                className="text-[10px] font-semibold text-blue-700"
                              >
                                {lang === 'hi' ? 'कॉम्बिनेटर पर निर्भर' : 'Depends on Combinator'}
                              </div>
                              <div
                                data-testid={`machine-tpi-${m.id}`}
                                className="text-[11px] font-mono tabular-nums font-semibold text-indigo-700 whitespace-nowrap"
                              >
                                {tfoTpiVals.length === 0
                                  ? 'TPI: TBD'
                                  : tfoTpiVals.length === 1
                                  ? `TPI: ${tfoTpiVals[0]}`
                                  : `TPI: ${tfoTpiVals[0]}–${tfoTpiVals[tfoTpiVals.length - 1]}`}
                              </div>
                              {effectiveAllocs.some((a) => a.deck === 'upper' || a.deck === 'lower') && (
                                <div className="text-[10px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                                  U:{' '}
                                  {formatIndianNumber(
                                    effectiveAllocs
                                      .filter((a) => a.deck !== 'lower')
                                      .reduce((s, a) => s + a.allottedSpindles, 0)
                                  )}{' '}
                                  · L:{' '}
                                  {formatIndianNumber(
                                    effectiveAllocs
                                      .filter((a) => a.deck === 'lower')
                                      .reduce((s, a) => s + a.allottedSpindles, 0)
                                  )}{' '}
                                  sp
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3 align-top">
                          {m.spindleConfirmed && m.spindleCount && m.spindleCount > 0 ? (
                            <div>
                              <div
                                data-testid={`machine-spindle-val-${m.id}`}
                                className="font-mono tabular-nums font-semibold text-emerald-700"
                              >
                                {formatIndianNumber(m.spindleCount)} sp
                              </div>
                              <div className="text-[11px] text-emerald-700 flex items-center gap-1 mt-0.5">
                                <CheckCircle2 className="w-3 h-3" />
                                {lang === 'hi' ? 'कन्फर्म' : 'Confirmed'}
                              </div>
                            </div>
                          ) : (
                            <div>
                              <div
                                data-testid={`machine-spindle-val-${m.id}`}
                                className="font-semibold text-amber-700"
                              >
                                {m.spindleCount && m.spindleCount > 0
                                  ? `${formatIndianNumber(m.spindleCount)} sp (Est.)`
                                  : 'TBD'}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {lang === 'hi' ? 'कन्फर्म बाकी' : 'Not confirmed'}
                              </div>
                            </div>
                          )}
                          {allottedSpindles > 0 && (
                            <div
                              data-testid={`machine-allotted-spindles-${m.id}`}
                              className="text-[11px] font-mono tabular-nums text-blue-700 font-medium mt-1"
                            >
                              {m.spindleCount && m.spindleCount > 0
                                ? `${formatIndianNumber(allottedSpindles)}/${formatIndianNumber(m.spindleCount)} ${lang === 'hi' ? 'आवंटित' : 'allot'}${freeSpindles && freeSpindles > 0 ? ` (${freeSpindles} free)` : ''}`
                                : `${formatIndianNumber(allottedSpindles)} sp ${lang === 'hi' ? 'आवंटित' : 'allotted'}`}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3 align-top">
                          <select
                            aria-label={`Run status for ${m.code}`}
                            data-testid={`machine-status-${m.id}`}
                            disabled={!canEditFloor || isPendingAdd}
                            value={m.runStatus}
                            onChange={(e) =>
                              onUpdateMachine(m.id, { runStatus: e.target.value as MachineRunStatus })
                            }
                            className={`px-2 py-1 text-xs font-semibold rounded-md border bg-white ${
                              m.runStatus === 'running'
                                ? 'text-emerald-700 border-emerald-200'
                                : m.runStatus === 'maintenance'
                                ? 'text-rose-700 border-rose-200'
                                : 'text-slate-600 border-slate-200'
                            } disabled:opacity-60`}
                          >
                            <option value="running">{t(lang, 'machineRunning')}</option>
                            <option value="idle">{t(lang, 'machineIdle')}</option>
                            <option value="maintenance">{t(lang, 'machineMaintenance')}</option>
                          </select>
                        </td>

                        <td
                          data-testid={`machine-allocations-${m.id}`}
                          className="px-3 py-3 align-top min-w-[280px]"
                        >
                          {effectiveAllocs.length === 0 ? (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-400">
                                {lang === 'hi' ? '— कोई पार्टी आवंटित नहीं —' : '— Unassigned —'}
                              </span>
                              {canEditFloor && !isPendingAdd && (
                                <button
                                  type="button"
                                  data-testid={`allocate-machine-${m.id}`}
                                  onClick={() => openEditModal(m)}
                                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 whitespace-nowrap"
                                >
                                  + {lang === 'hi' ? 'आवंटित करें' : 'Allocate'}
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              {[...effectiveAllocs]
                                .sort((a, b) => {
                                  if (m.machineType !== 'tfo') return 0;
                                  const rankA = a.deck === 'upper' ? 0 : a.deck === 'lower' ? 1 : 2;
                                  const rankB = b.deck === 'upper' ? 0 : b.deck === 'lower' ? 1 : 2;
                                  return rankA - rankB;
                                })
                                .map((alloc, idx) => (
                                  <div
                                    key={`${alloc.id}-${idx}`}
                                    className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 pb-1.5 border-b border-slate-100 last:border-b-0 last:pb-0"
                                  >
                                    <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                                      {m.machineType === 'tfo' && alloc.deck && (
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border whitespace-nowrap ${
                                            alloc.deck === 'upper'
                                              ? 'bg-sky-50 text-sky-800 border-sky-200'
                                              : 'bg-amber-50 text-amber-800 border-amber-200'
                                          }`}
                                        >
                                          {alloc.deck === 'upper'
                                            ? lang === 'hi'
                                              ? 'अपर'
                                              : 'Upper'
                                            : lang === 'hi'
                                            ? 'लोअर'
                                            : 'Lower'}
                                        </span>
                                      )}
                                      <span className="font-semibold text-slate-900">
                                        {alloc.partyName || alloc.partyId}
                                      </span>
                                      {alloc.qualityName && (
                                        <span className="text-[11px] text-slate-600">
                                          · {alloc.qualityName}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums text-[11px] shrink-0">
                                      {alloc.allottedSpindles > 0 && (
                                        <span className="font-semibold text-blue-700">
                                          {formatIndianNumber(alloc.allottedSpindles)} sp
                                        </span>
                                      )}
                                      {m.machineType === 'tfo' && alloc.pulleySize && (
                                        <span className="font-medium text-teal-700">
                                          P: {alloc.pulleySize}
                                        </span>
                                      )}
                                      {m.machineType === 'tfo' && typeof alloc.tpi === 'number' && alloc.tpi > 0 && (
                                        <span className="font-medium text-indigo-700">
                                          {alloc.tpi} TPI
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              {canEditFloor && !isPendingAdd && (
                                <button
                                  type="button"
                                  data-testid={`allocate-machine-${m.id}`}
                                  onClick={() => openEditModal(m)}
                                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 whitespace-nowrap"
                                >
                                  {m.machineType === 'tfo'
                                    ? lang === 'hi'
                                      ? 'अपर / लोअर डेक, पुली व TPI बदलें'
                                      : 'Manage Upper / Lower Deck, Pulley & TPI'
                                    : effectiveAllocs.length > 1
                                    ? lang === 'hi'
                                      ? `${effectiveAllocs.length} पार्टियां बदलें / जोड़ें`
                                      : `Manage ${effectiveAllocs.length} parties / split`
                                    : lang === 'hi'
                                    ? '+ और पार्टी / स्पिंडल जोड़ें'
                                    : '+ Split / add party'}
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3 text-right align-top font-mono tabular-nums">
                          <div className="text-slate-800 font-medium">
                            {m.spindleCount && m.spindleCount > 0
                              ? `${m.kgPerSpindlePerDay} kg/sp`
                              : `${formatIndianNumber(m.estimatedDailyKg, 0)} kg/24h`}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {m.efficiencyPct}% · {m.workingHoursPerDay}h/d
                          </div>
                        </td>

                        <td
                          data-testid={`machine-daily-kg-${m.id}`}
                          className="px-3 py-3 text-right align-top font-mono tabular-nums min-w-[140px]"
                        >
                          {depInfo && m.runStatus === 'running' && m.approvalStatus === 'approved' ? (
                            <div className="space-y-0.5">
                              <div
                                data-testid={`machine-effective-kg-${m.id}`}
                                className={`font-bold ${
                                  depInfo.status === 'no_raw_material' ||
                                  depInfo.status === 'blocked_no_combinator' ||
                                  depInfo.status === 'blocked_no_raw'
                                    ? 'text-rose-700'
                                    : depInfo.status === 'combinator_bottleneck' ||
                                      depInfo.status === 'low_raw_material'
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {formatIndianNumber(depInfo.effectiveDailyKg, 1)} kg/d
                              </div>
                              {depInfo.effectiveDailyKg < depInfo.ratedDailyKg && (
                                <div className="text-[10px] text-slate-500">
                                  {lang === 'hi' ? 'रेटेड:' : 'Rated:'}{' '}
                                  {formatIndianNumber(depInfo.ratedDailyKg, 1)} kg/d
                                </div>
                              )}
                              <div
                                data-testid={`machine-dep-status-${m.id}`}
                                className={`text-[10px] font-sans font-semibold leading-tight ${
                                  depInfo.status === 'no_raw_material' ||
                                  depInfo.status === 'blocked_no_combinator' ||
                                  depInfo.status === 'blocked_no_raw'
                                    ? 'text-rose-700'
                                    : depInfo.status === 'combinator_bottleneck' ||
                                      depInfo.status === 'low_raw_material'
                                    ? 'text-amber-700'
                                    : depInfo.status === 'unassigned'
                                    ? 'text-slate-500'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {depInfo.dependencyType === 'raw_material' ? (
                                  depInfo.status === 'no_raw_material' ? (
                                    lang === 'hi' ? 'कच्चा माल शून्य' : 'No Raw Material'
                                  ) : depInfo.status === 'unassigned' ? (
                                    lang === 'hi' ? 'पार्टी आवंटित करें' : 'Assign Party'
                                  ) : (
                                    `${lang === 'hi' ? 'स्टॉक:' : 'Raw:'} ${formatIndianNumber(depInfo.rawMaterialAvailableKg, 0)} kg${
                                      depInfo.rawDaysRemaining != null
                                        ? ` · ${formatIndianNumber(depInfo.rawDaysRemaining, 1)}d`
                                        : ''
                                    }`
                                  )
                                ) : depInfo.status === 'blocked_no_combinator' ? (
                                  lang === 'hi' ? 'कॉम्बिनेटर फ़ीड नहीं' : 'No Combinator Feed'
                                ) : depInfo.status === 'blocked_no_raw' ? (
                                  lang === 'hi' ? 'कच्चा माल नहीं (कॉम्बिनेटर रुका)' : 'Blocked: No Raw Stock'
                                ) : depInfo.status === 'combinator_bottleneck' ? (
                                  depInfo.feedingCombinatorCodes.length > 0
                                    ? `${lang === 'hi' ? 'सीमित:' : 'Capped by'} ${depInfo.feedingCombinatorCodes.join(', ')}`
                                    : lang === 'hi'
                                    ? 'कॉम्बिनेटर बॉटलनेक'
                                    : 'Combinator Bottleneck'
                                ) : depInfo.status === 'unassigned' ? (
                                  lang === 'hi' ? 'पार्टी आवंटित करें' : 'Assign Party'
                                ) : (
                                  `${lang === 'hi' ? 'फ़ीड:' : 'Fed by'} ${depInfo.feedingCombinatorCodes.join(', ')}`
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="font-bold text-slate-900">
                              {dailyKg > 0 ? `${formatIndianNumber(dailyKg, 1)} kg/d` : '0 kg/d'}
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right align-top">
                          {isConfirmingDel ? (
                            <div className="flex flex-col items-end gap-1.5 min-w-[170px]">
                              <input
                                type="text"
                                data-testid={`machine-delete-reason-${m.id}`}
                                value={deleteReason}
                                onChange={(e) => setDeleteReason(e.target.value)}
                                placeholder={lang === 'hi' ? 'हटाने का कारण...' : 'Reason for deletion...'}
                                className="w-full px-2 py-1 text-[11px] border border-rose-300 rounded focus:outline-none"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  data-testid={`confirm-request-delete-machine-${m.id}`}
                                  onClick={() => {
                                    onRequestDeleteMachine(m.id, deleteReason.trim() || 'Machine decommissioned');
                                    setDeletingMachineId(null);
                                    setDeleteReason('');
                                  }}
                                  className="px-2 py-1 text-[11px] font-semibold bg-rose-600 text-white rounded hover:bg-rose-700 whitespace-nowrap"
                                >
                                  {lang === 'hi' ? 'अनुरोध भेजें' : 'Send Delete Request'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeletingMachineId(null);
                                    setDeleteReason('');
                                  }}
                                  className="px-2 py-1 text-[11px] font-medium text-slate-600 border border-slate-200 rounded hover:bg-slate-50"
                                >
                                  {t(lang, 'cancel')}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              {canEditFloor && !isPendingAdd && (
                                <button
                                  type="button"
                                  data-testid={`edit-machine-${m.id}`}
                                  onClick={() => openEditModal(m)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                                >
                                  <Pencil className="w-3 h-3" />
                                  {lang === 'hi' ? 'सेटअप' : 'Configure'}
                                </button>
                              )}
                              {canEditFloor && !isDeletePending && (
                                <button
                                  type="button"
                                  data-testid={`request-delete-machine-${m.id}`}
                                  onClick={() => {
                                    setDeletingMachineId(m.id);
                                    setDeleteReason('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50 whitespace-nowrap"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  {lang === 'hi' ? 'हटाएं' : 'Request Delete'}
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: TPI GEAR CALCULATOR (JC & PR TEX) */}
      {activeTab === 'tpi_calc' && <TpiCalculatorPanel lang={lang} />}

      {/* MODAL 1: CONFIGURE SINGLE MACHINE, SPINDLES & MULTI-PARTY ALLOCATIONS */}
      {editingMachine && (
        <div
          data-testid="machine-edit-modal"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div
            className={`bg-white border border-slate-200 rounded-xl w-full max-h-[90vh] flex flex-col shadow-xl overflow-hidden ${
              editingMachine.machineType === 'tfo' ? 'max-w-3xl' : 'max-w-2xl'
            }`}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingMachine.code} — {editingMachine.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {MACHINE_TYPE_CATALOG[editingMachine.machineType].roleDescription}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setEditingMachine(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditModal} className="p-5 space-y-4 text-xs overflow-y-auto">
              {(editingMachine.machineType === 'combinator' || editingMachine.machineType === 'tfo') && (() => {
                const selectedPartyIds = Array.from(
                  new Set(editAllocations.map((a) => a.partyId).filter(Boolean))
                );
                const selectedRows = selectedPartyIds
                  .map((pid) => report.rows.find((r) => r.partyId === pid))
                  .filter((r): r is NonNullable<typeof r> => Boolean(r));
                return (
                  <div
                    data-testid="modal-dependency-callout"
                    className="px-3.5 py-2.5 bg-blue-50/70 border border-blue-200 rounded-lg text-slate-800 space-y-1"
                  >
                    <div className="font-semibold text-blue-900">
                      {editingMachine.machineType === 'combinator'
                        ? lang === 'hi'
                          ? 'निर्भरता नियम: कॉम्बिनेटर मशीन कच्चे माल स्टॉक पर निर्भर करती है'
                          : 'Dependency Rule: Combinator machine depends on live raw material stock'
                        : lang === 'hi'
                        ? 'निर्भरता नियम: TFO मशीन कॉम्बिनेटर उत्पादन पर निर्भर करती है'
                        : 'Dependency Rule: TFO machine depends on Combinator production'}
                    </div>
                    {selectedRows.length === 0 ? (
                      <div className="text-[11px] text-slate-600">
                        {editingMachine.machineType === 'combinator'
                          ? lang === 'hi'
                            ? 'नीचे पार्टी आवंटित करें ताकि उसका लाइव कच्चा माल स्टॉक जुड़ सके।'
                            : 'Assign a party below to link live raw material balance to this Combinator.'
                          : lang === 'hi'
                          ? 'नीचे पार्टी आवंटित करें ताकि उस पार्टी के चालू कॉम्बिनेटर से TFO उत्पादन सिंक हो सके।'
                          : 'Assign a party below to link this TFO to that party’s running Combinator feed.'}
                      </div>
                    ) : (
                      <div className="space-y-0.5 text-[11px] font-mono tabular-nums">
                        {selectedRows.map((row) => (
                          <div key={row.partyId} className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-sans font-medium text-slate-800">{row.partyName}</span>
                            {editingMachine.machineType === 'combinator' ? (
                              <span
                                className={
                                  row.rawMaterialAvailableKg > 0
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-rose-700 font-semibold'
                                }
                              >
                                {lang === 'hi' ? 'कच्चा माल:' : 'Raw Stock:'}{' '}
                                {formatIndianNumber(row.rawMaterialAvailableKg, 1)} kg
                              </span>
                            ) : (
                              <span
                                className={
                                  row.combinatorEffectiveDailyKg > 0
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-rose-700 font-semibold'
                                }
                              >
                                {row.combinatorEffectiveDailyKg > 0
                                  ? `${lang === 'hi' ? 'कॉम्बिनेटर फ़ीड:' : 'Combinator Feed:'} ${formatIndianNumber(row.combinatorEffectiveDailyKg, 1)} kg/d (${row.runningCombinatorCodes.join(', ')})`
                                  : row.combinatorRatedDailyKg > 0
                                  ? lang === 'hi'
                                    ? 'कॉम्बिनेटर रुका (कच्चा माल शून्य)'
                                    : 'Combinator Halted (0 kg Raw Stock)'
                                  : lang === 'hi'
                                  ? 'कोई चालू कॉम्बिनेटर नहीं'
                                  : 'No Running Combinator Assigned'}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
              {editError && (
                <div
                  data-testid="modal-alloc-error"
                  className="px-3 py-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg font-medium"
                >
                  {editError}
                </div>
              )}

              <div className={`grid gap-3 ${editingMachine.machineType === 'tfo' ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'स्पिंडल / पोज़िशन संख्या' : 'Total Spindles / Positions'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    data-testid="modal-spindle-input"
                    value={editSpindles}
                    onChange={(e) => {
                      setEditSpindles(e.target.value);
                      setEditError('');
                    }}
                    placeholder="Leave blank if TBD"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'उत्पादन / स्पिंडल / दिन (kg)' : 'kg / Spindle / 24h'}
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min={0.05}
                    max={200}
                    data-testid="modal-kg-per-spindle-input"
                    value={editKgPerSpindle}
                    onChange={(e) => setEditKgPerSpindle(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                {editingMachine.machineType === 'tfo' && (
                  <div>
                    <label className="block font-semibold text-indigo-800 mb-1">
                      {t(lang, 'tfoTpiLabel')}
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={1}
                      max={200}
                      data-testid="modal-tfo-tpi-input"
                      value={editTpi}
                      onChange={(e) => {
                        setEditTpi(e.target.value);
                        setEditError('');
                      }}
                      placeholder="e.g. 20"
                      className="w-full px-3 py-2 border border-indigo-300 bg-indigo-50/40 rounded-lg font-mono tabular-nums text-indigo-900"
                    />
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="modal-spindle-confirmed"
                  checked={editSpindleConfirmed}
                  disabled={!editSpindles.trim() || Number(editSpindles) <= 0}
                  onChange={(e) => setEditSpindleConfirmed(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="font-medium text-slate-800">
                  {lang === 'hi'
                    ? 'स्पिंडल संख्या कन्फर्म हो चुकी है (फ्लोर पर सत्यापित)'
                    : 'Spindle count confirmed on mill floor'}
                </span>
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'अनुमानित kg/24h' : 'Est. kg/24h (TBD)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    value={editEstDailyKg}
                    onChange={(e) => setEditEstDailyKg(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'दक्षता (%)' : 'Efficiency (%)'}
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={editEffPct}
                    onChange={(e) => setEditEffPct(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'घंटे / दिन' : 'Hours / Day'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={editHours}
                    onChange={(e) => setEditHours(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t(lang, 'statusLabel')}</label>
                  <select
                    value={editRunStatus}
                    onChange={(e) => setEditRunStatus(e.target.value as MachineRunStatus)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="running">{t(lang, 'machineRunning')}</option>
                    <option value="idle">{t(lang, 'machineIdle')}</option>
                    <option value="maintenance">{t(lang, 'machineMaintenance')}</option>
                  </select>
                </div>
              </div>

              {/* Multi-Party + Quality + Allotted Spindles Builder (with TFO Upper Deck & Lower Deck) */}
              <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">
                      {editingMachine.machineType === 'tfo'
                        ? t(lang, 'tfoDeckAllocTitle')
                        : t(lang, 'multiPartyAllocTitle')}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {(() => {
                        const cap = editSpindles.trim() && Number(editSpindles) > 0 ? Math.round(Number(editSpindles)) : null;
                        if (cap != null) {
                          const rem = cap - editTotalAllottedSpindles;
                          return (
                            <span className={rem < 0 ? 'text-rose-700 font-semibold' : 'text-slate-700'}>
                              {lang === 'hi' ? 'आवंटित:' : 'Allotted:'} {formatIndianNumber(editTotalAllottedSpindles)} / {formatIndianNumber(cap)} sp
                              {' · '}
                              {rem < 0
                                ? `${Math.abs(rem)} sp OVER LIMIT`
                                : `${formatIndianNumber(rem)} ${lang === 'hi' ? 'खाली' : 'free'}`}
                            </span>
                          );
                        }
                        return (
                          <span>
                            {lang === 'hi' ? 'आवंटित स्पिंडल:' : 'Allotted Spindles:'}{' '}
                            {formatIndianNumber(editTotalAllottedSpindles)} sp ({lang === 'hi' ? 'अनुपातिक विभाजन' : 'proportional split'})
                          </span>
                        );
                      })()}
                      {editingMachine.machineType === 'tfo' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-700 font-semibold">
                            {t(lang, 'tfoUpperDeck')}: {formatIndianNumber(editDeckSpindleTotals.upper)} sp
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 font-semibold">
                            {t(lang, 'tfoLowerDeck')}: {formatIndianNumber(editDeckSpindleTotals.lower)} sp
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  {editingMachine.machineType === 'tfo' ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="add-upper-deck-row-btn"
                        onClick={() => addEditAllocationRow('upper')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-sky-600 rounded-md hover:bg-sky-700 whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        {t(lang, 'addUpperDeckBtn')}
                      </button>
                      <button
                        type="button"
                        data-testid="add-lower-deck-row-btn"
                        onClick={() => addEditAllocationRow('lower')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-amber-600 rounded-md hover:bg-amber-700 whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        {t(lang, 'addLowerDeckBtn')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="add-allocation-row-btn"
                      onClick={() => addEditAllocationRow('upper')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" />
                      {t(lang, 'addPartyQualityBtn')}
                    </button>
                  )}
                </div>

                {editingMachine.machineType === 'tfo' ? (
                  <div className="space-y-3">
                    {(['upper', 'lower'] as const).map((deckKey) => {
                      const deckRows = editAllocations
                        .map((row, idx) => ({ row, idx }))
                        .filter(({ row }) => (deckKey === 'upper' ? row.deck !== 'lower' : row.deck === 'lower'));
                      const deckSpindles = deckKey === 'upper' ? editDeckSpindleTotals.upper : editDeckSpindleTotals.lower;
                      const isUpper = deckKey === 'upper';
                      return (
                        <div
                          key={deckKey}
                          data-testid={`tfo-${deckKey}-deck-section`}
                          className={`rounded-lg border p-2.5 space-y-2 ${
                            isUpper ? 'bg-sky-50/40 border-sky-200' : 'bg-amber-50/40 border-amber-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                                  isUpper
                                    ? 'bg-sky-100 text-sky-900 border-sky-300'
                                    : 'bg-amber-100 text-amber-900 border-amber-300'
                                }`}
                              >
                                {isUpper ? t(lang, 'tfoUpperDeck') : t(lang, 'tfoLowerDeck')}
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-slate-600">
                                {deckRows.length} {lang === 'hi' ? 'पार्टी' : deckRows.length === 1 ? 'party' : 'parties'} ·{' '}
                                {formatIndianNumber(deckSpindles)} sp
                              </span>
                            </div>
                            <button
                              type="button"
                              data-testid={`quick-add-${deckKey}-deck-btn`}
                              onClick={() => addEditAllocationRow(deckKey)}
                              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border bg-white whitespace-nowrap ${
                                isUpper
                                  ? 'text-sky-700 border-sky-300 hover:bg-sky-50'
                                  : 'text-amber-800 border-amber-300 hover:bg-amber-50'
                              }`}
                            >
                              <Plus className="w-3 h-3" />
                              {lang === 'hi' ? 'पार्टी जोड़ें' : 'Add Party'}
                            </button>
                          </div>

                          {deckRows.length === 0 ? (
                            <div className="text-center py-2.5 text-[11px] text-slate-500 bg-white/80 border border-dashed border-slate-300 rounded-md">
                              {isUpper
                                ? lang === 'hi'
                                  ? 'अपर डेक पर कोई पार्टी आवंटित नहीं है।'
                                  : 'No party assigned on Upper Deck yet.'
                                : lang === 'hi'
                                ? 'लोअर डेक पर कोई पार्टी आवंटित नहीं है।'
                                : 'No party assigned on Lower Deck yet.'}
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {deckRows.map(({ row, idx }) => {
                                const previewRow = editPreviewAllocations[idx];
                                const rowDailyKg =
                                  editPreviewMachine && previewRow
                                    ? calculateAllocationDailyOutputKg(editPreviewMachine, previewRow, editPreviewAllocations)
                                    : 0;
                                return (
                                  <div
                                    key={row.id}
                                    data-testid={`alloc-row-${idx}`}
                                    className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-2"
                                  >
                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                                      <div className="sm:col-span-3">
                                        <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                                          {lang === 'hi' ? 'डेक' : 'Deck'}
                                        </label>
                                        <select
                                          data-testid={`alloc-deck-${idx}`}
                                          aria-label={`Allocation ${idx + 1} deck`}
                                          value={row.deck}
                                          onChange={(e) => {
                                            const val = e.target.value as TfoDeck;
                                            setEditAllocations((prev) =>
                                              prev.map((item, i) => (i === idx ? { ...item, deck: val } : item))
                                            );
                                            setEditError('');
                                          }}
                                          className="w-full px-2 py-1.5 text-xs font-semibold border border-slate-300 rounded-md bg-white"
                                        >
                                          <option value="upper">{t(lang, 'tfoUpperDeck')}</option>
                                          <option value="lower">{t(lang, 'tfoLowerDeck')}</option>
                                        </select>
                                      </div>

                                      <div className="sm:col-span-5">
                                        <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                                          {lang === 'hi' ? 'पार्टी' : 'Party'}
                                        </label>
                                        <select
                                          data-testid={`alloc-party-${idx}`}
                                          aria-label={`Allocation ${idx + 1} party`}
                                          value={row.partyId}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setEditAllocations((prev) =>
                                              prev.map((item, i) => (i === idx ? { ...item, partyId: val } : item))
                                            );
                                            setEditError('');
                                          }}
                                          className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                                        >
                                          <option value="">{lang === 'hi' ? '— पार्टी चुनें —' : '— Select Party —'}</option>
                                          {activeParties.map((p) => (
                                            <option key={p.id} value={p.id}>
                                              {p.name}
                                            </option>
                                          ))}
                                        </select>
                                      </div>

                                      <div className="sm:col-span-4">
                                        <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                                          {lang === 'hi' ? 'क्वालिटी / स्पेक' : 'Quality / Yarn Spec'}
                                        </label>
                                        <input
                                          type="text"
                                          list="mill-yarn-qualities"
                                          data-testid={`alloc-quality-${idx}`}
                                          aria-label={`Allocation ${idx + 1} quality`}
                                          value={row.qualityName}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setEditAllocations((prev) =>
                                              prev.map((item, i) => (i === idx ? { ...item, qualityName: val } : item))
                                            );
                                            setEditError('');
                                          }}
                                          placeholder="e.g. 40s / 150D"
                                          className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md"
                                        />
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                                      <div className="sm:col-span-3">
                                        <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                                          {lang === 'hi' ? 'आवंटित स्पिंडल' : 'Allotted Spindles'}
                                        </label>
                                        <input
                                          type="number"
                                          min={1}
                                          max={5000}
                                          data-testid={`alloc-spindles-${idx}`}
                                          aria-label={`Allocation ${idx + 1} allotted spindles`}
                                          value={row.allottedSpindles}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setEditAllocations((prev) =>
                                              prev.map((item, i) => (i === idx ? { ...item, allottedSpindles: val } : item))
                                            );
                                            setEditError('');
                                          }}
                                          placeholder="120"
                                          className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md font-mono tabular-nums"
                                        />
                                      </div>

                                      <div className="sm:col-span-4">
                                        <label className="block text-[11px] font-medium text-teal-800 mb-0.5">
                                          {t(lang, 'tfoPulleySizeLabel')}
                                        </label>
                                        <input
                                          type="text"
                                          list="mill-tfo-pulleys"
                                          maxLength={32}
                                          data-testid={`alloc-pulley-${idx}`}
                                          aria-label={`Allocation ${idx + 1} pulley size`}
                                          value={row.pulleySize}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setEditAllocations((prev) =>
                                              prev.map((item, i) => (i === idx ? { ...item, pulleySize: val } : item))
                                            );
                                            setEditError('');
                                          }}
                                          placeholder="e.g. 120 mm"
                                          className="w-full px-2 py-1.5 text-xs border border-teal-300 bg-teal-50/30 rounded-md font-mono tabular-nums text-teal-900"
                                        />
                                      </div>

                                      <div className="sm:col-span-3">
                                        <label className="block text-[11px] font-medium text-indigo-700 mb-0.5">
                                          TPI
                                        </label>
                                        <input
                                          type="number"
                                          step="0.5"
                                          min={1}
                                          max={200}
                                          data-testid={`alloc-tpi-${idx}`}
                                          aria-label={`Allocation ${idx + 1} TPI`}
                                          value={row.tpi}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setEditAllocations((prev) =>
                                              prev.map((item, i) => (i === idx ? { ...item, tpi: val } : item))
                                            );
                                            setEditError('');
                                          }}
                                          placeholder={editTpi || '20'}
                                          className="w-full px-2 py-1.5 text-xs border border-indigo-300 bg-indigo-50/30 rounded-md font-mono tabular-nums text-indigo-900"
                                        />
                                      </div>

                                      <div className="col-span-2 sm:col-span-2 flex items-center justify-between sm:justify-end gap-2">
                                        <span className="text-[11px] font-mono tabular-nums text-blue-700 font-semibold">
                                          {formatIndianNumber(rowDailyKg, 1)} kg/d
                                        </span>
                                        <button
                                          type="button"
                                          aria-label={`Remove allocation row ${idx + 1}`}
                                          data-testid={`remove-alloc-row-${idx}`}
                                          onClick={() => {
                                            setEditAllocations((prev) => prev.filter((_, i) => i !== idx));
                                            setEditError('');
                                          }}
                                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : editAllocations.length === 0 ? (
                  <div className="text-center py-4 text-slate-500 bg-white border border-dashed border-slate-300 rounded-lg">
                    {lang === 'hi'
                      ? 'कोई पार्टी आवंटित नहीं है। एक या अधिक पार्टी, क्वालिटी और स्पिंडल जोड़ने के लिए ऊपर क्लिक करें।'
                      : 'No parties allocated yet. Click "Add Party & Quality" to assign one or more parties with allotted spindles.'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {editAllocations.map((row, idx) => {
                      const previewRow = editPreviewAllocations[idx];
                      const rowDailyKg =
                        editPreviewMachine && previewRow
                          ? calculateAllocationDailyOutputKg(editPreviewMachine, previewRow, editPreviewAllocations)
                          : 0;
                      return (
                        <div
                          key={row.id}
                          data-testid={`alloc-row-${idx}`}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-white p-2.5 rounded-lg border border-slate-200"
                        >
                          <div className="sm:col-span-5">
                            <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                              {lang === 'hi' ? 'पार्टी' : 'Party'}
                            </label>
                            <select
                              data-testid={`alloc-party-${idx}`}
                              aria-label={`Allocation ${idx + 1} party`}
                              value={row.partyId}
                              onChange={(e) => {
                                const val = e.target.value;
                                setEditAllocations((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, partyId: val } : item))
                                );
                                setEditError('');
                              }}
                              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              <option value="">{lang === 'hi' ? '— पार्टी चुनें —' : '— Select Party —'}</option>
                              {activeParties.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="sm:col-span-4">
                            <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                              {lang === 'hi' ? 'क्वालिटी / स्पेक' : 'Quality / Yarn Spec'}
                            </label>
                            <input
                              type="text"
                              list="mill-yarn-qualities"
                              data-testid={`alloc-quality-${idx}`}
                              aria-label={`Allocation ${idx + 1} quality`}
                              value={row.qualityName}
                              onChange={(e) => {
                                const val = e.target.value;
                                setEditAllocations((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, qualityName: val } : item))
                                );
                                setEditError('');
                              }}
                              placeholder="e.g. 40s / 150D"
                              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                              {lang === 'hi' ? 'स्पिंडल' : 'Allot Spindles'}
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={5000}
                              data-testid={`alloc-spindles-${idx}`}
                              aria-label={`Allocation ${idx + 1} allotted spindles`}
                              value={row.allottedSpindles}
                              onChange={(e) => {
                                const val = e.target.value;
                                setEditAllocations((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, allottedSpindles: val } : item))
                                );
                                setEditError('');
                              }}
                              placeholder="120"
                              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md font-mono tabular-nums"
                            />
                          </div>

                          <div className="sm:col-span-1 flex items-center justify-between sm:justify-end gap-1.5">
                            <span className="text-[10px] font-mono tabular-nums text-blue-700 font-semibold sm:hidden">
                              {formatIndianNumber(rowDailyKg, 1)} kg/d
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove allocation row ${idx + 1}`}
                              data-testid={`remove-alloc-row-${idx}`}
                              onClick={() => {
                                setEditAllocations((prev) => prev.filter((_, i) => i !== idx));
                                setEditError('');
                              }}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="hidden sm:flex sm:col-span-12 items-center justify-end text-[11px] font-mono tabular-nums text-blue-700 -mt-1">
                            Est. Share: {formatIndianNumber(rowDailyKg, 1)} kg/day
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t(lang, 'notesLabel')}</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Optional floor note..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              {/* Live Calculation Preview */}
              <div className="px-4 py-3 bg-blue-50/70 border border-blue-200 rounded-lg flex items-center justify-between">
                <span className="font-medium text-blue-900">
                  {lang === 'hi' ? 'मशीन का कुल दैनिक उत्पादन:' : 'Total Machine Effective Output:'}
                </span>
                <span className="text-base font-bold font-mono tabular-nums text-blue-800">
                  {formatIndianNumber(editPreviewDailyKg, 1)} kg/day
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingMachine(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  data-testid="save-machine-edit-btn"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                >
                  {lang === 'hi' ? 'बदलाव सहेजें' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: BULK CONFIRM SPINDLES BY MACHINE TYPE */}
      {bulkOpen && (
        <div
          data-testid="bulk-spindle-modal"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {t(lang, 'bulkConfirmSpindles')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang === 'hi'
                    ? 'एक ही प्रकार की सभी मशीनों के स्पिंडल एक साथ अपडेट और कन्फर्म करें।'
                    : 'Apply confirmed spindle count & rate to every machine of a selected type.'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close bulk modal"
                onClick={() => setBulkOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleBulkSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {lang === 'hi' ? 'मशीन का प्रकार' : 'Machine Type'}
                </label>
                <select
                  data-testid="bulk-machine-type-select"
                  value={bulkType}
                  onChange={(e) => {
                    const mt = e.target.value as MachineType;
                    setBulkType(mt);
                    setBulkKgPerSpindle(String(MACHINE_TYPE_CATALOG[mt].defaultKgPerSpindlePerDay));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                >
                  {MACHINE_TYPE_ORDER.map((mt) => {
                    const cnt = machines.filter((m) => m.machineType === mt && m.approvalStatus === 'approved').length;
                    return (
                      <option key={mt} value={mt}>
                        {MACHINE_TYPE_CATALOG[mt].label} ({cnt} machines)
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'स्पिंडल प्रति मशीन' : 'Spindles per Machine'}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={5000}
                    data-testid="bulk-spindle-count-input"
                    value={bulkSpindles}
                    onChange={(e) => setBulkSpindles(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'kg / स्पिंडल / 24h' : 'kg / Spindle / 24h'}
                  </label>
                  <input
                    type="number"
                    required
                    step="0.05"
                    min={0.05}
                    max={200}
                    data-testid="bulk-kg-per-spindle-input"
                    value={bulkKgPerSpindle}
                    onChange={(e) => setBulkKgPerSpindle(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className={`grid gap-3 ${bulkType === 'tfo' ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'दक्षता (%)' : 'Efficiency (%)'}
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={bulkEffPct}
                    onChange={(e) => setBulkEffPct(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'घंटे / दिन' : 'Hours / Day'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={bulkHours}
                    onChange={(e) => setBulkHours(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                {bulkType === 'tfo' && (
                  <div>
                    <label className="block font-semibold text-indigo-800 mb-1">
                      TPI (Opt.)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={1}
                      max={200}
                      data-testid="bulk-tfo-tpi-input"
                      value={bulkTpi}
                      onChange={(e) => setBulkTpi(e.target.value)}
                      placeholder="Keep"
                      className="w-full px-3 py-2 border border-indigo-300 bg-indigo-50/40 rounded-lg font-mono tabular-nums text-indigo-900"
                    />
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 p-2.5 bg-emerald-50/70 border border-emerald-200 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="bulk-spindle-confirmed-checkbox"
                  checked={bulkConfirmed}
                  onChange={(e) => setBulkConfirmed(e.target.checked)}
                  className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="font-semibold text-emerald-900">
                  {lang === 'hi'
                    ? 'इन सभी मशीनों के स्पिंडल कन्फर्म मार्क करें'
                    : 'Mark spindle count as Confirmed for all machines of this type'}
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setBulkOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  data-testid="confirm-bulk-spindles-btn"
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
                >
                  {lang === 'hi' ? 'सभी पर लागू करें' : 'Apply & Confirm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ADD NEW MACHINE (APPROVAL-GATED EXCEPT ADMIN VETO) */}
      {addOpen && (
        <div
          data-testid="add-machine-modal"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div
            className={`bg-white border border-slate-200 rounded-xl w-full max-h-[90vh] flex flex-col shadow-xl overflow-hidden ${
              addType === 'tfo' ? 'max-w-3xl' : 'max-w-2xl'
            }`}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Cog className="w-4 h-4 text-blue-600" />
                <h3 className="text-base font-bold text-slate-900">{t(lang, 'addMachineBtn')}</h3>
              </div>
              <button
                type="button"
                aria-label="Close add machine modal"
                onClick={() => setAddOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="p-5 space-y-4 text-xs overflow-y-auto">
              {addError && (
                <div className="px-3 py-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg font-medium">
                  {addError}
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'प्रकार' : 'Machine Type'}
                  </label>
                  <select
                    data-testid="add-machine-type"
                    value={addType}
                    onChange={(e) => handleAddTypeChange(e.target.value as MachineType)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {MACHINE_TYPE_ORDER.map((mt) => (
                      <option key={mt} value={mt}>
                        {MACHINE_TYPE_CATALOG[mt].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'कोड' : 'Machine Code'}
                  </label>
                  <input
                    type="text"
                    required
                    data-testid="add-machine-code"
                    value={addCode}
                    onChange={(e) => setAddCode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'नाम' : 'Machine Name'}
                  </label>
                  <input
                    type="text"
                    required
                    data-testid="add-machine-name"
                    value={addName}
                    onChange={(e) => setAddName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className={`grid gap-3 ${addType === 'tfo' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'स्पिंडल (वैकल्पिक)' : 'Spindles (Optional)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={addSpindles}
                    onChange={(e) => setAddSpindles(e.target.value)}
                    placeholder="TBD"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'kg/स्पिंडल/24h' : 'kg/Spindle/24h'}
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min={0.05}
                    value={addKgPerSpindle}
                    onChange={(e) => setAddKgPerSpindle(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'अनुमानित kg/24h' : 'Est. kg/24h (TBD)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={addEstDailyKg}
                    onChange={(e) => setAddEstDailyKg(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                {addType === 'tfo' && (
                  <div>
                    <label className="block font-semibold text-indigo-800 mb-1">
                      {t(lang, 'tfoTpiLabel')}
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={1}
                      max={200}
                      data-testid="add-machine-tpi"
                      value={addTpi}
                      onChange={(e) => setAddTpi(e.target.value)}
                      placeholder="e.g. 20"
                      className="w-full px-3 py-2 border border-indigo-300 bg-indigo-50/40 rounded-lg font-mono tabular-nums text-indigo-900"
                    />
                  </div>
                )}
              </div>

              {/* Multi-Party + Quality + Allotted Spindles for New Machine (with TFO Upper/Lower Deck) */}
              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/70 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    {addType === 'tfo' ? t(lang, 'tfoDeckAllocTitle') : t(lang, 'multiPartyAllocTitle')}
                  </span>
                  {addType === 'tfo' ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="add-new-upper-deck-btn"
                        onClick={() => addNewMachineAllocationRow('upper')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-sky-600 rounded-md hover:bg-sky-700"
                      >
                        <Plus className="w-3 h-3" />
                        {t(lang, 'addUpperDeckBtn')}
                      </button>
                      <button
                        type="button"
                        data-testid="add-new-lower-deck-btn"
                        onClick={() => addNewMachineAllocationRow('lower')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-amber-600 rounded-md hover:bg-amber-700"
                      >
                        <Plus className="w-3 h-3" />
                        {t(lang, 'addLowerDeckBtn')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="add-new-machine-alloc-btn"
                      onClick={() => addNewMachineAllocationRow('upper')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700"
                    >
                      <Plus className="w-3 h-3" />
                      {t(lang, 'addPartyQualityBtn')}
                    </button>
                  )}
                </div>
                {addAllocations.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    {addType === 'tfo'
                      ? lang === 'hi'
                        ? 'वैकल्पिक: अभी अपर डेक व लोअर डेक के लिए अलग पार्टी, पुली साइज़ और TPI जोड़ें या बाद में सेटअप करें।'
                        : 'Optional: assign Upper Deck & Lower Deck parties with individual Pulley Size & TPI now, or leave unassigned.'
                      : lang === 'hi'
                      ? 'वैकल्पिक: अभी एक या अधिक पार्टी व आवंटित स्पिंडल जोड़ें या बाद में सेटअप करें।'
                      : 'Optional: assign one or more parties, yarn qualities & allotted spindles now, or leave unassigned.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {addAllocations.map((row, idx) =>
                      addType === 'tfo' ? (
                        <div
                          key={row.id}
                          className={`p-2.5 rounded-lg border space-y-2 ${
                            row.deck === 'lower' ? 'bg-amber-50/30 border-amber-200' : 'bg-sky-50/30 border-sky-200'
                          }`}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                            <div className="sm:col-span-3">
                              <select
                                aria-label={`New machine allocation ${idx + 1} deck`}
                                data-testid={`add-alloc-deck-${idx}`}
                                value={row.deck}
                                onChange={(e) => {
                                  const val = e.target.value as TfoDeck;
                                  setAddAllocations((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, deck: val } : item))
                                  );
                                }}
                                className="w-full px-2 py-1.5 text-xs font-semibold border border-slate-300 rounded-md bg-white"
                              >
                                <option value="upper">{t(lang, 'tfoUpperDeck')}</option>
                                <option value="lower">{t(lang, 'tfoLowerDeck')}</option>
                              </select>
                            </div>
                            <div className="sm:col-span-5">
                              <select
                                aria-label={`New machine allocation ${idx + 1} party`}
                                value={row.partyId}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setAddAllocations((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, partyId: val } : item))
                                  );
                                }}
                                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                              >
                                <option value="">— Select Party —</option>
                                {activeParties.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="sm:col-span-4">
                              <input
                                type="text"
                                list="mill-yarn-qualities"
                                aria-label={`New machine allocation ${idx + 1} quality`}
                                value={row.qualityName}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setAddAllocations((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, qualityName: val } : item))
                                  );
                                }}
                                placeholder="Quality (e.g. 40s / 150D)"
                                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                            <div className="sm:col-span-3">
                              <input
                                type="number"
                                min={1}
                                max={5000}
                                aria-label={`New machine allocation ${idx + 1} spindles`}
                                value={row.allottedSpindles}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setAddAllocations((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, allottedSpindles: val } : item))
                                  );
                                }}
                                placeholder="Spindles"
                                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white font-mono tabular-nums"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <input
                                type="text"
                                list="mill-tfo-pulleys"
                                maxLength={32}
                                aria-label={`New machine allocation ${idx + 1} pulley size`}
                                data-testid={`add-alloc-pulley-${idx}`}
                                value={row.pulleySize}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setAddAllocations((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, pulleySize: val } : item))
                                  );
                                }}
                                placeholder="Pulley Size (e.g. 120 mm)"
                                className="w-full px-2 py-1.5 text-xs border border-teal-300 bg-white rounded-md font-mono tabular-nums text-teal-900"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <input
                                type="number"
                                step="0.5"
                                min={1}
                                max={200}
                                aria-label={`New machine allocation ${idx + 1} TPI`}
                                data-testid={`add-alloc-tpi-${idx}`}
                                value={row.tpi}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setAddAllocations((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, tpi: val } : item))
                                  );
                                }}
                                placeholder="TPI"
                                className="w-full px-2 py-1.5 text-xs border border-indigo-300 bg-white rounded-md font-mono tabular-nums text-indigo-900"
                              />
                            </div>
                            <div className="sm:col-span-1 flex justify-end">
                              <button
                                type="button"
                                aria-label={`Remove new machine allocation ${idx + 1}`}
                                onClick={() => setAddAllocations((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1.5 text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div
                          key={row.id}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-white p-2 rounded-lg border border-slate-200"
                        >
                          <div className="sm:col-span-5">
                            <select
                              aria-label={`New machine allocation ${idx + 1} party`}
                              value={row.partyId}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAddAllocations((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, partyId: val } : item))
                                );
                              }}
                              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              <option value="">— Select Party —</option>
                              {activeParties.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="sm:col-span-4">
                            <input
                              type="text"
                              list="mill-yarn-qualities"
                              aria-label={`New machine allocation ${idx + 1} quality`}
                              value={row.qualityName}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAddAllocations((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, qualityName: val } : item))
                                );
                              }}
                              placeholder="Quality (e.g. 40s/150D)"
                              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <input
                              type="number"
                              min={1}
                              max={5000}
                              aria-label={`New machine allocation ${idx + 1} spindles`}
                              value={row.allottedSpindles}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAddAllocations((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, allottedSpindles: val } : item))
                                );
                              }}
                              placeholder="Spindles"
                              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md font-mono tabular-nums"
                            />
                          </div>
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              aria-label={`Remove new machine allocation ${idx + 1}`}
                              onClick={() => setAddAllocations((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1.5 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t(lang, 'statusLabel')}</label>
                  <select
                    value={addRunStatus}
                    onChange={(e) => setAddRunStatus(e.target.value as MachineRunStatus)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="idle">{t(lang, 'machineIdle')}</option>
                    <option value="running">{t(lang, 'machineRunning')}</option>
                    <option value="maintenance">{t(lang, 'machineMaintenance')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Efficiency (%)</label>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={addEffPct}
                    onChange={(e) => setAddEffPct(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Hours / Day</label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={addHours}
                    onChange={(e) => setAddHours(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              {addSpindles.trim() && Number(addSpindles) > 0 && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addSpindleConfirmed}
                    onChange={(e) => setAddSpindleConfirmed(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span className="font-medium text-slate-700">
                    {lang === 'hi' ? 'स्पिंडल कन्फर्म हो चुके हैं' : 'Spindle count confirmed'}
                  </span>
                </label>
              )}

              {isAdmin && (
                <label
                  htmlFor="machine-veto-toggle"
                  className="flex items-center gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                >
                  <input
                    id="machine-veto-toggle"
                    data-testid="machine-veto-toggle"
                    type="checkbox"
                    checked={addUseVeto}
                    onChange={(e) => setAddUseVeto(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="font-medium text-slate-800">
                    {lang === 'hi'
                      ? 'एडमिन वीटो ओवरराइड (अनुमोदन बायपास करें और तुरंत जोड़ें)'
                      : 'Admin Veto Override (Bypass Approval & Add Immediately)'}
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  data-testid="submit-add-machine-btn"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                >
                  {isAdmin && addUseVeto
                    ? lang === 'hi'
                      ? 'वीटो से जोड़ें'
                      : 'Add with Veto'
                    : t(lang, 'submitForApproval')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
