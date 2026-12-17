import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ApprovalStatus,
  BilledByParty,
  CombinedYarnComposition,
  EntryType,
  Expenditure,
  ExpenditureCostType,
  Language,
  Machine,
  MachineType,
  MaterialType,
  MillUnit,
  MonthlyBill,
  PackageUnit,
  Party,
  PaymentStatus,
  PolyesterSubType,
  UnitSummaryRow,
  UserRole,
  YarnEntry,
} from '../types/textile';
import { t } from '../i18n/translations';
import {
  checkPartyCanBeHidden,
  computeEntryWeights,
  countToDenier,
  denierToCount,
  formatFinalYarnRemark,
  formatIndianNumber,
  formatInwardProductName,
  formatCurrencyInr,
  formatPackageLabel,
  generateNextLotNo,
  getPackageUnit,
  getPartyDeliveryCompletionStatus,
  getVisibleParties,
  MACHINE_TYPE_CATALOG,
  MACHINE_TYPE_ORDER,
  round2,
  searchEntriesByChallan,
  validateDispatchAgainstInward,
  type BilledByPartyDraft,
  type VetoBillLineInput,
  type VetoBillPaymentAction,
} from '../utils/yarnMath';
import type { MillUnitDraft } from '../utils/unitManagement';
import { PartySelector } from './PartySelector';
import { VetoBillingPanel } from './VetoBillingPanel';
import { UnitsControlPanel } from './UnitsControlPanel';

export type ControlTab = 'records' | 'units' | 'deleteEntry' | 'addParty' | 'vetoEntry' | 'vetoBilling';
type VetoDeleteTarget = 'entries' | 'bills' | 'expenditures' | 'machines';
type RecordStatusFilter = 'all' | 'active' | 'autoHidden' | 'vetoHidden';

interface ClientControlViewProps {
  units: MillUnit[];
  unitSummaries: UnitSummaryRow[];
  selectedUnitId: string;
  initialTab?: ControlTab;
  initialTabNonce?: number;
  parties: Party[]; // All parties (including vetoHidden & completed), recency-sorted
  billedByParties: BilledByParty[]; // Managed Billed by Party firms/names
  entries: YarnEntry[]; // All entries
  bills: MonthlyBill[]; // All monthly bills
  expenditures: Expenditure[]; // All expenditures (overhead & fixed)
  machines: Machine[]; // All mill machines
  activeRole: UserRole;
  todayIso: string;
  lang: Language;
  onShowError: (title: string, message: string, details?: string) => void;
  onAddBilledByParty: (
    draft: BilledByPartyDraft
  ) => { ok: boolean; party?: BilledByParty; error?: string };
  onDeleteBilledByParty: (partyId: string) => { ok: boolean; deletedName?: string; error?: string };
  onCreateParty: (input: {
    name: string;
    phone: string;
    gstin: string;
    city: string;
    openingStockPolyKg: number;
    openingStockCottonKg: number;
    creditDays: number;
  }) => Party | null;
  onUpdateParty: (
    partyId: string,
    updates: {
      name: string;
      phone: string;
      gstin: string;
      city: string;
      openingStockPolyKg: number;
      openingStockCottonKg: number;
      creditDays: number;
    }
  ) => Party | null;
  onTogglePartyVeto: (partyId: string, hide: boolean, reason?: string) => void;
  onDeleteEntry: (entryId: string) => void;
  onVetoDeleteExpenditure: (expenditureId: string) => void;
  onVetoDeleteMachine: (machineId: string) => void;
  onSubmitVetoEntry: (
    entry: Omit<
      YarnEntry,
      'id' | 'createdAtMs' | 'updatedAtMs' | 'status' | 'createdBy' | 'createdByName' | 'syncState' | 'approvedBy' | 'approvedByName'
    >
  ) => void;
  onCreateVetoBill: (params: {
    billNo: string;
    partyId: string;
    billedByPartyName?: string;
    billingMonth: string;
    issueDate: string;
    dueDate: string;
    lineItems: VetoBillLineInput[];
    initialPaymentStatus: PaymentStatus;
    initialPaidAmountInr?: number;
    paymentNote?: string;
    vetoReason: string;
  }) => { ok: boolean; billNo?: string; error?: string };
  onVetoEditBill: (
    billId: string,
    params: {
      billedByPartyName?: string;
      lineItems: VetoBillLineInput[];
      issueDate: string;
      dueDate: string;
      vetoReason: string;
    }
  ) => void;
  onVetoOverrideBillPayment: (
    billId: string,
    params: {
      action: VetoBillPaymentAction;
      partialAmountInr?: number;
      paymentNote?: string;
      vetoReason: string;
    }
  ) => void;
  onVetoDeleteBill: (billId: string) => void;
  onCreateUnit: (draft: MillUnitDraft) => { ok: boolean; unit?: MillUnit; error?: string };
  onUpdateUnit: (
    unitId: string,
    draft: MillUnitDraft
  ) => { ok: boolean; unit?: MillUnit; error?: string };
  onToggleUnitActive: (unitId: string, active: boolean) => void;
  onDeleteUnit: (unitId: string) => void;
  onSelectUnit: (unitId: string, navigateToDashboard?: boolean) => void;
}

export const ClientControlView: React.FC<ClientControlViewProps> = ({
  units,
  unitSummaries,
  selectedUnitId,
  initialTab,
  initialTabNonce,
  parties,
  billedByParties,
  entries,
  bills,
  expenditures,
  machines,
  activeRole,
  todayIso,
  lang,
  onShowError,
  onAddBilledByParty,
  onDeleteBilledByParty,
  onCreateParty,
  onUpdateParty,
  onTogglePartyVeto,
  onDeleteEntry,
  onVetoDeleteExpenditure,
  onVetoDeleteMachine,
  onSubmitVetoEntry,
  onCreateVetoBill,
  onVetoEditBill,
  onVetoOverrideBillPayment,
  onVetoDeleteBill,
  onCreateUnit,
  onUpdateUnit,
  onToggleUnitActive,
  onDeleteUnit,
  onSelectUnit,
}) => {
  const [activeTab, setActiveTab] = useState<ControlTab>(initialTab ?? 'records');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab, initialTabNonce]);

  // --- Client Records & Party Hide state ---
  const [searchTerm, setSearchTerm] = useState('');
  const [recordFilter, setRecordFilter] = useState<RecordStatusFilter>('all');
  const [vetoModalParty, setVetoModalParty] = useState<Party | null>(null);
  const [vetoModalReason, setVetoModalReason] = useState('');
  const [allDeliveryConfirmed, setAllDeliveryConfirmed] = useState(false);

  // --- Party Details View & Edit modal state ---
  const [detailPartyId, setDetailPartyId] = useState<string | null>(null);
  const [isEditingParty, setIsEditingParty] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editGstin, setEditGstin] = useState('');
  const [editCreditDays, setEditCreditDays] = useState('30');
  const [editPartyError, setEditPartyError] = useState('');

  // --- Veto Delete (Entries / Expenditures / Machines) state ---
  const [vetoDeleteTarget, setVetoDeleteTarget] = useState<VetoDeleteTarget>('entries');
  const [challanSearch, setChallanSearch] = useState('');
  const [deleteTypeFilter, setDeleteTypeFilter] = useState<'all' | EntryType>('all');
  const [deleteStatusFilter, setDeleteStatusFilter] = useState<'all' | ApprovalStatus>('all');
  const [entryToDelete, setEntryToDelete] = useState<YarnEntry | null>(null);

  const [expSearch, setExpSearch] = useState('');
  const [expCostFilter, setExpCostFilter] = useState<'all' | ExpenditureCostType>('all');
  const [expToDelete, setExpToDelete] = useState<Expenditure | null>(null);

  const [machineSearch, setMachineSearch] = useState('');
  const [machineTypeFilter, setMachineTypeFilter] = useState<'all' | MachineType>('all');
  const [machineToDelete, setMachineToDelete] = useState<Machine | null>(null);

  const [billDeleteSearch, setBillDeleteSearch] = useState('');
  const [billToDeleteFromTab, setBillToDeleteFromTab] = useState<MonthlyBill | null>(null);

  // --- Add New Party form state ---
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newCity, setNewCity] = useState('Surat');
  const [newGstin, setNewGstin] = useState('');
  const [newCreditDays, setNewCreditDays] = useState('30');
  const [partyFormError, setPartyFormError] = useState('');
  const [partyFormSuccess, setPartyFormSuccess] = useState('');

  // --- Veto Entry (Inward / Outward) form state ---
  const [vetoEntryType, setVetoEntryType] = useState<EntryType>('dispatch');
  const [vetoPartyId, setVetoPartyId] = useState<string>(parties[0]?.id ?? '');
  const [vetoDate, setVetoDate] = useState<string>(todayIso);
  const [vetoChallanNo, setVetoChallanNo] = useState<string>(() => `VETO-DS-${101 + entries.filter((e) => e.isVetoEntry).length}`);
  const [vetoLotNo, setVetoLotNo] = useState<string>('');
  const [vetoLotAutoGenerated, setVetoLotAutoGenerated] = useState<boolean>(false);
  const [vetoBarcode, setVetoBarcode] = useState<string>('');
  const [vetoMaterialType, setVetoMaterialType] = useState<MaterialType>('combined');
  const [vetoPolyesterType, setVetoPolyesterType] = useState<PolyesterSubType>('filament');
  const [vetoCombinedComposition, setVetoCombinedComposition] = useState<CombinedYarnComposition>('poly_cotton');
  const [vetoPolyDenier, setVetoPolyDenier] = useState<string>('150');
  const [vetoPolyPlies, setVetoPolyPlies] = useState<string>('1');
  const [vetoPolyDenier2, setVetoPolyDenier2] = useState<string>('150');
  const [vetoPolyPlies2, setVetoPolyPlies2] = useState<string>('1');
  const [vetoCottonCount, setVetoCottonCount] = useState<string>('40');
  const [vetoCottonPlies, setVetoCottonPlies] = useState<string>('1');
  const [vetoCottonCount2, setVetoCottonCount2] = useState<string>('40');
  const [vetoCottonPlies2, setVetoCottonPlies2] = useState<string>('1');
  const [vetoNetWeight, setVetoNetWeight] = useState<string>('250');
  const [vetoBagsCount, setVetoBagsCount] = useState<string>('5');
  const [vetoProductName, setVetoProductName] = useState<string>(() => formatFinalYarnRemark(40, 150, 1, 1));
  const [vetoReason, setVetoReason] = useState<string>('');
  const [vetoNotes, setVetoNotes] = useState<string>('');
  const [vetoFormError, setVetoFormError] = useState<string>('');
  const [vetoCreatedPopup, setVetoCreatedPopup] = useState<{
    challanNo: string;
    lotNo?: string;
    partyName: string;
    entryType: EntryType;
    materialType: MaterialType;
    polyesterType?: PolyesterSubType;
    productName: string;
    netWeightKg: number;
    polyWeightKg: number;
    cottonWeightKg: number;
    bagsCount: number;
    packageUnit: PackageUnit;
    entryDate: string;
    vetoReason: string;
  } | null>(null);

  const visibleParties = useMemo(() => getVisibleParties(parties), [parties]);

  useEffect(() => {
    if (!visibleParties.some((p) => p.id === vetoPartyId)) {
      setVetoPartyId(visibleParties[0]?.id ?? '');
    }
  }, [visibleParties, vetoPartyId]);

  const partyRows = useMemo(() => {
    return parties.map((party) => {
      const completion = getPartyDeliveryCompletionStatus(party, entries, todayIso);
      const hideCheck = checkPartyCanBeHidden(party, entries);
      const entryCount = entries.filter((e) => e.partyId === party.id && e.status === 'approved').length;
      return { party, completion, hideCheck, entryCount };
    });
  }, [parties, entries, todayIso]);

  const summaryCounts = useMemo(() => {
    let activeInRecon = 0;
    let autoHiddenRecon = 0;
    let vetoHiddenCount = 0;
    for (const r of partyRows) {
      if (r.party.vetoHidden) {
        vetoHiddenCount += 1;
      } else if (r.completion.hiddenInReconciliationAfterOneMonth) {
        autoHiddenRecon += 1;
      } else {
        activeInRecon += 1;
      }
    }
    return {
      total: partyRows.length,
      activeInRecon,
      autoHiddenRecon,
      vetoHiddenCount,
    };
  }, [partyRows]);

  const filteredPartyRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return partyRows.filter(({ party, completion }) => {
      if (recordFilter === 'vetoHidden' && !party.vetoHidden) return false;
      if (recordFilter === 'autoHidden' && (party.vetoHidden || !completion.hiddenInReconciliationAfterOneMonth)) {
        return false;
      }
      if (recordFilter === 'active' && (party.vetoHidden || completion.hiddenInReconciliationAfterOneMonth)) {
        return false;
      }
      if (!q) return true;
      return (
        party.name.toLowerCase().includes(q) ||
        (party.city ?? '').toLowerCase().includes(q) ||
        party.phone.includes(q) ||
        (party.gstin ?? '').toLowerCase().includes(q)
      );
    });
  }, [partyRows, recordFilter, searchTerm]);

  const modalHideCheck = useMemo(() => {
    if (!vetoModalParty) return null;
    return checkPartyCanBeHidden(vetoModalParty, entries);
  }, [vetoModalParty, entries]);

  const detailPartyRow = useMemo(() => {
    if (!detailPartyId) return null;
    return partyRows.find((r) => r.party.id === detailPartyId) ?? null;
  }, [detailPartyId, partyRows]);

  const detailPartyRecentEntries = useMemo(() => {
    if (!detailPartyId) return [];
    return entries
      .filter((e) => e.partyId === detailPartyId)
      .sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.createdAtMs - a.createdAtMs)
      .slice(0, 6);
  }, [detailPartyId, entries]);

  const openPartyDetailsModal = (party: Party, startInEditMode = false) => {
    setDetailPartyId(party.id);
    setIsEditingParty(startInEditMode);
    setEditName(party.name);
    setEditPhone(party.phone || '');
    setEditCity(party.city || '');
    setEditGstin(party.gstin || '');
    setEditCreditDays(String(party.creditDays ?? 30));
    setEditPartyError('');
  };

  const handleSavePartyEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailPartyRow) return;
    setEditPartyError('');

    const cleanName = editName.trim();
    if (cleanName.length < 2) {
      const msg =
        lang === 'hi'
          ? 'कृपया कम से कम 2 अक्षरों का पार्टी नाम दर्ज करें।'
          : 'Enter a party name of at least 2 characters.';
      setEditPartyError(msg);
      return;
    }

    const duplicate = parties.some(
      (p) => p.id !== detailPartyRow.party.id && p.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      const msg =
        lang === 'hi'
          ? `"${cleanName}" नाम से पार्टी पहले से मौजूद है।`
          : `Another party named "${cleanName}" already exists.`;
      setEditPartyError(msg);
      return;
    }

    const saved = onUpdateParty(detailPartyRow.party.id, {
      name: cleanName,
      phone: editPhone.trim(),
      city: editCity.trim(),
      gstin: editGstin.trim().toUpperCase(),
      creditDays: Math.min(365, Math.max(0, Number(editCreditDays) || 0)),
      openingStockPolyKg: 0,
      openingStockCottonKg: 0,
    });

    if (saved) {
      setIsEditingParty(false);
    }
  };

  const challanMatchingEntries = useMemo(() => {
    const searched = searchEntriesByChallan(entries, challanSearch);
    return searched.filter((e) => {
      if (deleteTypeFilter !== 'all' && e.entryType !== deleteTypeFilter) return false;
      if (deleteStatusFilter !== 'all' && e.status !== deleteStatusFilter) return false;
      return true;
    });
  }, [entries, challanSearch, deleteTypeFilter, deleteStatusFilter]);

  const matchingExpenditures = useMemo(() => {
    const q = expSearch.trim().toLowerCase();
    return [...expenditures]
      .filter((item) => {
        if (expCostFilter !== 'all' && item.costType !== expCostFilter) return false;
        if (!q) return true;
        return (
          item.category.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          (item.vendorName ?? '').toLowerCase().includes(q) ||
          (item.voucherNo ?? '').toLowerCase().includes(q) ||
          item.expenseDate.includes(q)
        );
      })
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAtMs - a.createdAtMs);
  }, [expenditures, expSearch, expCostFilter]);

  const matchingMachines = useMemo(() => {
    const q = machineSearch.trim().toLowerCase();
    return [...machines]
      .filter((m) => {
        if (machineTypeFilter !== 'all' && m.machineType !== machineTypeFilter) return false;
        if (!q) return true;
        return (
          m.code.toLowerCase().includes(q) ||
          m.name.toLowerCase().includes(q) ||
          (m.assignedPartyName ?? '').toLowerCase().includes(q) ||
          (m.assignedYarnSpec ?? '').toLowerCase().includes(q) ||
          MACHINE_TYPE_CATALOG[m.machineType].label.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [machines, machineSearch, machineTypeFilter]);

  const matchingBillsForDelete = useMemo(() => {
    const q = billDeleteSearch.trim().toLowerCase();
    return [...bills]
      .filter((b) => {
        if (!q) return true;
        return (
          b.billNo.toLowerCase().includes(q) ||
          b.partyName.toLowerCase().includes(q) ||
          b.billingMonth.includes(q) ||
          b.paymentStatus.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.billNo.localeCompare(a.billNo));
  }, [bills, billDeleteSearch]);

  const vetoEntries = useMemo(
    () => entries.filter((e) => e.isVetoEntry).sort((a, b) => b.createdAtMs - a.createdAtMs),
    [entries]
  );

  // Veto Entry derived math
  const effectiveVetoMaterial: MaterialType =
    vetoEntryType === 'dispatch' ? 'combined' : vetoMaterialType === 'cotton' ? 'cotton' : 'polyester';
  const numPolyD = Math.max(0, Number(vetoPolyDenier) || 0);
  const numPolyPlies = Math.max(0, Number(vetoPolyPlies) || 0);
  const numPolyD2 = Math.max(0, Number(vetoPolyDenier2) || 0);
  const numPolyPlies2 = Math.max(0, Number(vetoPolyPlies2) || 0);
  const numCottonNe = Math.max(0, Number(vetoCottonCount) || 0);
  const numCottonPlies = Math.max(0, Number(vetoCottonPlies) || 0);
  const numCottonNe2 = Math.max(0, Number(vetoCottonCount2) || 0);
  const numCottonPlies2 = Math.max(0, Number(vetoCottonPlies2) || 0);
  const numNetWt = Math.max(0, Number(vetoNetWeight) || 0);
  const vetoUsePoly1 =
    effectiveVetoMaterial === 'polyester' ||
    (effectiveVetoMaterial === 'combined' && vetoCombinedComposition !== 'cotton_cotton');
  const vetoUsePoly2 = effectiveVetoMaterial === 'combined' && vetoCombinedComposition === 'poly_poly';
  const vetoUseCotton1 =
    effectiveVetoMaterial === 'cotton' ||
    (effectiveVetoMaterial === 'combined' && vetoCombinedComposition !== 'poly_poly');
  const vetoUseCotton2 = effectiveVetoMaterial === 'combined' && vetoCombinedComposition === 'cotton_cotton';
  const selectedVetoParty = useMemo(() => parties.find((p) => p.id === vetoPartyId) ?? null, [parties, vetoPartyId]);

  const buildVetoRemark = (
    comp: CombinedYarnComposition,
    c1: number,
    p1: number,
    c1P: number,
    p1P: number,
    p2: number,
    p2P: number,
    c2: number,
    c2P: number
  ) =>
    formatFinalYarnRemark(c1, p1, Math.max(1, c1P), Math.max(1, p1P), {
      composition: comp,
      polyDenier2: p2,
      polyPlies2: Math.max(1, p2P),
      cottonCount2: c2,
      cottonPlies2: Math.max(1, c2P),
    });

  const vetoComputed = useMemo(
    () =>
      computeEntryWeights({
        materialType: effectiveVetoMaterial,
        combinedComposition: effectiveVetoMaterial === 'combined' ? vetoCombinedComposition : undefined,
        polyDenier: vetoUsePoly1 ? numPolyD : 0,
        polyPlies: vetoUsePoly1 ? Math.max(1, numPolyPlies) : 0,
        polyDenier2: vetoUsePoly2 ? numPolyD2 : 0,
        polyPlies2: vetoUsePoly2 ? Math.max(1, numPolyPlies2) : 0,
        cottonCount: vetoUseCotton1 ? numCottonNe : 0,
        cottonPlies: vetoUseCotton1 ? Math.max(1, numCottonPlies) : 0,
        cottonCount2: vetoUseCotton2 ? numCottonNe2 : 0,
        cottonPlies2: vetoUseCotton2 ? Math.max(1, numCottonPlies2) : 0,
        twistContractionPct: 0,
        netWeightKg: numNetWt,
      }),
    [
      effectiveVetoMaterial,
      vetoCombinedComposition,
      vetoUsePoly1,
      vetoUsePoly2,
      vetoUseCotton1,
      vetoUseCotton2,
      numPolyD,
      numPolyPlies,
      numPolyD2,
      numPolyPlies2,
      numCottonNe,
      numCottonPlies,
      numCottonNe2,
      numCottonPlies2,
      numNetWt,
    ]
  );

  const vetoDispatchCheck = useMemo(() => {
    if (vetoEntryType !== 'dispatch' || !selectedVetoParty) return null;
    return validateDispatchAgainstInward(selectedVetoParty, entries, numNetWt, {
      includePendingDispatches: false,
      polyDenier: vetoUsePoly1 ? numPolyD : 0,
      polyWeightKg: vetoComputed.polyWeightKg,
      polyDenier2: vetoUsePoly2 ? numPolyD2 : 0,
      polyWeight2Kg: vetoUsePoly2 ? vetoComputed.polyWeight2Kg : 0,
      cottonCount: vetoUseCotton1 ? numCottonNe : 0,
      cottonWeightKg: vetoComputed.cottonWeightKg,
      cottonCount2: vetoUseCotton2 ? numCottonNe2 : 0,
      cottonWeight2Kg: vetoUseCotton2 ? vetoComputed.cottonWeight2Kg : 0,
    });
  }, [
    vetoEntryType,
    selectedVetoParty,
    entries,
    numNetWt,
    vetoUsePoly1,
    vetoUsePoly2,
    vetoUseCotton1,
    vetoUseCotton2,
    numPolyD,
    numPolyD2,
    vetoComputed.polyWeightKg,
    vetoComputed.polyWeight2Kg,
    numCottonNe,
    numCottonNe2,
    vetoComputed.cottonWeightKg,
    vetoComputed.cottonWeight2Kg,
  ]);

  const vetoPackageUnit = getPackageUnit(effectiveVetoMaterial);
  const vetoPackageLabel =
    effectiveVetoMaterial === 'polyester'
      ? t(lang, 'cartonsCountLabel')
      : effectiveVetoMaterial === 'cotton'
      ? t(lang, 'bagsCountLabel')
      : t(lang, 'bagsCount');

  // Strict Requirement 4: Only Admin(Approver) can access Client Control & Record
  if (activeRole !== 'admin') {
    return (
      <div className="max-w-lg mx-auto mt-10 bg-white border border-rose-200 rounded-lg p-6 text-center space-y-3">
        <div className="w-11 h-11 rounded-full bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">{t(lang, 'adminOnlyAccessTitle')}</h1>
        <p className="text-xs text-slate-600 leading-relaxed">{t(lang, 'adminOnlyAccessDesc')}</p>
      </div>
    );
  }

  const handleAddPartySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPartyFormError('');
    setPartyFormSuccess('');

    const cleanName = newName.trim();
    if (cleanName.length < 2) {
      const msg =
        lang === 'hi'
          ? 'कृपया कम से कम 2 अक्षरों का पार्टी नाम दर्ज करें।'
          : 'Enter a party name of at least 2 characters.';
      setPartyFormError(msg);
      onShowError(t(lang, 'errorPopupTitle'), msg);
      return;
    }
    if (parties.some((p) => p.name.toLowerCase() === cleanName.toLowerCase())) {
      const msg =
        lang === 'hi'
          ? 'यह पार्टी नाम पहले से मौजूद है।'
          : 'A party with this name already exists.';
      setPartyFormError(msg);
      onShowError(t(lang, 'errorPopupTitle'), msg);
      return;
    }

    const created = onCreateParty({
      name: cleanName,
      phone: newPhone.trim(),
      gstin: newGstin.trim().toUpperCase(),
      city: newCity.trim(),
      openingStockPolyKg: 0,
      openingStockCottonKg: 0,
      creditDays: Math.max(0, Math.min(365, Number(newCreditDays) || 30)),
    });

    if (created) {
      setPartyFormSuccess(
        lang === 'hi'
          ? `पार्टी "${created.name}" सफलतापूर्वक जोड़ी गई। अब यह आवक/जावक और मिलान शीट में उपलब्ध है।`
          : `Party "${created.name}" added successfully. It is now available in Inward/Outward and Reconciliation.`
      );
      setNewName('');
      setNewPhone('');
      setNewGstin('');
      setNewCity('Surat');
      setNewCreditDays('30');
    }
  };

  const handleVetoEntryTypeChange = (next: EntryType) => {
    setVetoEntryType(next);
    setVetoFormError('');
    const prefix = next === 'receive' ? 'VETO-IN' : next === 'return' ? 'VETO-RT' : 'VETO-DS';
    const seq = 101 + vetoEntries.length;
    setVetoChallanNo(`${prefix}-${seq}`);
    const w = Number(vetoNetWeight) || 0;
    let nextMat: MaterialType = vetoMaterialType;
    if (next === 'dispatch') {
      nextMat = 'combined';
      setVetoMaterialType('combined');
      setVetoProductName(
        buildVetoRemark(
          vetoCombinedComposition,
          Number(vetoCottonCount) || 40,
          Number(vetoPolyDenier) || 150,
          Number(vetoCottonPlies) || 1,
          Number(vetoPolyPlies) || 1,
          Number(vetoPolyDenier2) || Number(vetoPolyDenier) || 150,
          Number(vetoPolyPlies2) || 1,
          Number(vetoCottonCount2) || Number(vetoCottonCount) || 40,
          Number(vetoCottonPlies2) || 1
        )
      );
      if (w > 0) setVetoBagsCount(String(Math.max(1, Math.round(w / 50))));
    } else if (vetoMaterialType === 'combined') {
      nextMat = 'polyester';
      setVetoMaterialType('polyester');
      setVetoProductName(
        formatInwardProductName('polyester', Number(vetoPolyDenier) || 150, vetoPolyesterType)
      );
      if (w > 0) setVetoBagsCount(String(Math.max(1, Math.round(w / 30))));
    }
    if (vetoLotAutoGenerated) {
      setVetoLotNo(
        generateNextLotNo(
          entries,
          vetoDate,
          next,
          nextMat,
          nextMat === 'polyester' ? vetoPolyesterType : undefined
        )
      );
    }
  };

  const handleVetoCompositionChange = (nextComp: CombinedYarnComposition) => {
    setVetoCombinedComposition(nextComp);
    setVetoFormError('');
    const p1 = Number(vetoPolyDenier) || 150;
    const p2 = Number(vetoPolyDenier2) || p1;
    const c1 = Number(vetoCottonCount) || 40;
    const c2 = Number(vetoCottonCount2) || c1;
    if (nextComp === 'poly_poly' && !vetoPolyDenier2) setVetoPolyDenier2(String(p1));
    if (nextComp === 'cotton_cotton' && !vetoCottonCount2) setVetoCottonCount2(String(c1));
    setVetoProductName(
      buildVetoRemark(
        nextComp,
        c1,
        p1,
        Number(vetoCottonPlies) || 1,
        Number(vetoPolyPlies) || 1,
        p2,
        Number(vetoPolyPlies2) || 1,
        c2,
        Number(vetoCottonPlies2) || 1
      )
    );
  };

  const handleVetoMaterialChange = (next: MaterialType, nextPolySubType?: PolyesterSubType) => {
    if (vetoEntryType === 'dispatch' && next !== 'combined') return;
    if (vetoEntryType !== 'dispatch' && next === 'combined') return;
    setVetoMaterialType(next);
    const resolvedPolyType = nextPolySubType ?? vetoPolyesterType;
    if (next === 'polyester' && nextPolySubType) {
      setVetoPolyesterType(nextPolySubType);
    }
    const w = Number(vetoNetWeight) || 0;
    if (next === 'polyester') {
      setVetoProductName(
        formatInwardProductName('polyester', Number(vetoPolyDenier) || 150, resolvedPolyType)
      );
      if (w > 0) setVetoBagsCount(String(Math.max(1, Math.round(w / 30))));
    } else if (next === 'cotton') {
      setVetoProductName(formatInwardProductName('cotton', Number(vetoCottonCount) || 40));
      if (w > 0) setVetoBagsCount(String(Math.max(1, Math.round(w / 50))));
    }
    if (vetoLotAutoGenerated) {
      setVetoLotNo(
        generateNextLotNo(
          entries,
          vetoDate,
          vetoEntryType,
          next,
          next === 'polyester' ? resolvedPolyType : undefined
        )
      );
    }
  };

  const handleVetoEntrySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setVetoFormError('');

    const party = parties.find((p) => p.id === vetoPartyId);
    if (!party) {
      const msg = lang === 'hi' ? 'कृपया पार्टी चुनें।' : 'Please select a party.';
      setVetoFormError(msg);
      onShowError(t(lang, 'errorPopupTitle'), msg);
      return;
    }
    if (!vetoDate || !/^\d{4}-\d{2}-\d{2}$/.test(vetoDate)) {
      const msg = lang === 'hi' ? 'कृपया सही दिनांक चुनें।' : 'Please select a valid entry date.';
      setVetoFormError(msg);
      onShowError(t(lang, 'errorPopupTitle'), msg);
      return;
    }
    if (!vetoChallanNo.trim()) {
      const msg = lang === 'hi' ? 'चालान संख्या आवश्यक है।' : 'Challan number is required.';
      setVetoFormError(msg);
      onShowError(t(lang, 'errorPopupTitle'), msg);
      return;
    }
    if (numNetWt <= 0) {
      const msg = lang === 'hi' ? 'नेट वजन 0 से अधिक होना चाहिए।' : 'Net weight must be greater than 0 kg.';
      setVetoFormError(msg);
      onShowError(t(lang, 'errorPopupTitle'), msg);
      return;
    }
    if (effectiveVetoMaterial === 'polyester' && numPolyD <= 0) {
      const msg = lang === 'hi' ? 'पॉलिएस्टर डेनियर 0 से अधिक होना चाहिए।' : 'Polyester Denier must be greater than 0.';
      setVetoFormError(msg);
      onShowError(t(lang, 'errorPopupTitle'), msg);
      return;
    }
    if (effectiveVetoMaterial === 'cotton' && numCottonNe <= 0) {
      const msg = lang === 'hi' ? 'कॉटन काउंट 0 से अधिक होना चाहिए।' : 'Cotton Count (Ne) must be greater than 0.';
      setVetoFormError(msg);
      onShowError(t(lang, 'errorPopupTitle'), msg);
      return;
    }
    if (effectiveVetoMaterial === 'combined') {
      if (vetoCombinedComposition === 'poly_cotton' && (numPolyD <= 0 || numCottonNe <= 0)) {
        const msg =
          lang === 'hi'
            ? 'पॉली + कॉटन कम्बाइंड यार्न के लिए पॉलिएस्टर डेनियर और कॉटन काउंट दोनों 0 से अधिक होने चाहिए।'
            : 'Poly + Cotton combined yarn requires both Polyester Denier and Cotton Count > 0.';
        setVetoFormError(msg);
        onShowError(t(lang, 'errorPopupTitle'), msg);
        return;
      }
      if (vetoCombinedComposition === 'poly_poly' && (numPolyD <= 0 || numPolyD2 <= 0)) {
        const msg =
          lang === 'hi'
            ? 'दोनों पॉलिएस्टर कम्बाइंड यार्न के लिए दोनों पॉलिएस्टर डेनियर 0 से अधिक होने चाहिए।'
            : 'Both-Polyester combined yarn requires both Polyester Denier values > 0.';
        setVetoFormError(msg);
        onShowError(t(lang, 'errorPopupTitle'), msg);
        return;
      }
      if (vetoCombinedComposition === 'cotton_cotton' && (numCottonNe <= 0 || numCottonNe2 <= 0)) {
        const msg =
          lang === 'hi'
            ? 'दोनों कॉटन कम्बाइंड यार्न के लिए दोनों कॉटन काउंट 0 से अधिक होने चाहिए।'
            : 'Both-Cotton combined yarn requires both Cotton Count (Ne) values > 0.';
        setVetoFormError(msg);
        onShowError(t(lang, 'errorPopupTitle'), msg);
        return;
      }
    }

    const resolvedProduct =
      vetoProductName.trim() ||
      (effectiveVetoMaterial === 'combined'
        ? buildVetoRemark(
            vetoCombinedComposition,
            numCottonNe,
            numPolyD,
            Math.max(1, numCottonPlies),
            Math.max(1, numPolyPlies),
            numPolyD2,
            Math.max(1, numPolyPlies2),
            numCottonNe2,
            Math.max(1, numCottonPlies2)
          )
        : effectiveVetoMaterial === 'polyester'
        ? formatInwardProductName('polyester', numPolyD, vetoPolyesterType)
        : formatInwardProductName('cotton', numCottonNe));

    const resolvedReason =
      vetoReason.trim() || (lang === 'hi' ? 'एडमिन वीटो पावर द्वारा सीधी प्रविष्टि' : 'Admin (Approver) Veto Override');
    const resolvedChallan = vetoChallanNo.trim();
    const resolvedLotNo = vetoLotNo.trim().slice(0, 40).toUpperCase() || undefined;
    const resolvedNetWeight = round2(numNetWt);
    const resolvedBags = Math.max(0, Number(vetoBagsCount) || 0);

    onSubmitVetoEntry({
      entryType: vetoEntryType,
      partyId: party.id,
      partyName: party.name,
      entryDate: vetoDate,
      challanNo: resolvedChallan,
      ...(resolvedLotNo ? { lotNo: resolvedLotNo } : {}),
      barcode: vetoBarcode.trim(),
      materialType: effectiveVetoMaterial,
      ...(effectiveVetoMaterial === 'polyester' ? { polyesterType: vetoPolyesterType } : {}),
      ...(effectiveVetoMaterial === 'combined' ? { combinedComposition: vetoCombinedComposition } : {}),
      productName: resolvedProduct,
      polyDenier: vetoUsePoly1 ? numPolyD : 0,
      polyPlies: vetoUsePoly1 ? Math.max(1, numPolyPlies) : 0,
      ...(vetoUsePoly2
        ? {
            polyDenier2: numPolyD2,
            polyPlies2: Math.max(1, numPolyPlies2),
            polyWeight2Kg: vetoComputed.polyWeight2Kg,
          }
        : {}),
      cottonCount: vetoUseCotton1 ? numCottonNe : 0,
      cottonPlies: vetoUseCotton1 ? Math.max(1, numCottonPlies) : 0,
      ...(vetoUseCotton2
        ? {
            cottonCount2: numCottonNe2,
            cottonPlies2: Math.max(1, numCottonPlies2),
            cottonWeight2Kg: vetoComputed.cottonWeight2Kg,
          }
        : {}),
      twistContractionPct: 0,
      netWeightKg: resolvedNetWeight,
      polyWeightKg: vetoComputed.polyWeightKg,
      cottonWeightKg: vetoComputed.cottonWeightKg,
      bagsCount: resolvedBags,
      packageUnit: vetoPackageUnit,
      ratePerKg: 0,
      notes: vetoNotes.trim() || undefined,
      isVetoEntry: true,
      vetoReason: resolvedReason,
    });

    setVetoCreatedPopup({
      challanNo: resolvedChallan,
      lotNo: resolvedLotNo,
      partyName: party.name,
      entryType: vetoEntryType,
      materialType: effectiveVetoMaterial,
      polyesterType: effectiveVetoMaterial === 'polyester' ? vetoPolyesterType : undefined,
      productName: resolvedProduct,
      netWeightKg: resolvedNetWeight,
      polyWeightKg: vetoComputed.polyWeightKg,
      cottonWeightKg: vetoComputed.cottonWeightKg,
      bagsCount: resolvedBags,
      packageUnit: vetoPackageUnit,
      entryDate: vetoDate,
      vetoReason: resolvedReason,
    });

    const prefix = vetoEntryType === 'receive' ? 'VETO-IN' : vetoEntryType === 'return' ? 'VETO-RT' : 'VETO-DS';
    setVetoChallanNo(`${prefix}-${102 + vetoEntries.length}`);
    setVetoLotNo('');
    setVetoLotAutoGenerated(false);
    setVetoBarcode('');
    setVetoNetWeight('');
    setVetoBagsCount('');
    setVetoReason('');
    setVetoNotes('');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">{t(lang, 'clientControlTitle')}</h1>
            <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-slate-900 text-white rounded">
              {t(lang, 'roleAdmin')}
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1">{t(lang, 'clientControlSubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('deleteEntry')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t(lang, 'deleteEntryBtn')}</span>
          </button>
          <button
            type="button"
            data-testid="control-header-veto-billing"
            onClick={() => setActiveTab('vetoBilling')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-300 rounded-md hover:bg-red-50 whitespace-nowrap"
          >
            <ReceiptText className="w-3.5 h-3.5" />
            <span>{t(lang, 'tabVetoBilling')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('addParty')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-blue-800 whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{t(lang, 'tabAddParty')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('vetoEntry')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F172A] rounded-md hover:bg-slate-800 whitespace-nowrap"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{t(lang, 'tabVetoEntry')}</span>
          </button>
        </div>
      </div>

      {/* Section Sub-Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Client Control & Record sections"
        className="inline-flex flex-wrap p-1 bg-slate-200/70 rounded-lg gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'records'}
          onClick={() => setActiveTab('records')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'records'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t(lang, 'tabClientRecords')} ({summaryCounts.total})
        </button>
        <button
          type="button"
          role="tab"
          data-testid="control-tab-units"
          aria-selected={activeTab === 'units'}
          onClick={() => setActiveTab('units')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'units'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t(lang, 'unitsTabLabel')} ({units.length})
        </button>
        <button
          type="button"
          role="tab"
          data-testid="control-tab-veto-billing"
          aria-selected={activeTab === 'vetoBilling'}
          onClick={() => setActiveTab('vetoBilling')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'vetoBilling'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t(lang, 'tabVetoBilling')} ({bills.length})
        </button>
        <button
          type="button"
          role="tab"
          data-testid="control-tab-veto-delete"
          aria-selected={activeTab === 'deleteEntry'}
          onClick={() => setActiveTab('deleteEntry')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'deleteEntry'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t(lang, 'tabDeleteEntry')} ({entries.length + bills.length + expenditures.length + machines.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'addParty'}
          onClick={() => setActiveTab('addParty')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'addParty'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t(lang, 'tabAddParty')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'vetoEntry'}
          onClick={() => setActiveTab('vetoEntry')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            activeTab === 'vetoEntry'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t(lang, 'tabVetoEntry')} ({vetoEntries.length})
        </button>
      </div>

      {/* TAB: Neelam Textile Units Management */}
      {activeTab === 'units' && (
        <UnitsControlPanel
          units={units}
          unitSummaries={unitSummaries}
          selectedUnitId={selectedUnitId}
          lang={lang}
          onShowError={onShowError}
          onCreateUnit={onCreateUnit}
          onUpdateUnit={onUpdateUnit}
          onToggleUnitActive={onToggleUnitActive}
          onDeleteUnit={onDeleteUnit}
          onSelectUnit={onSelectUnit}
        />
      )}

      {/* TAB: Admin Veto Billing */}
      {activeTab === 'vetoBilling' && (
        <VetoBillingPanel
          parties={parties}
          billedByParties={billedByParties}
          bills={bills}
          todayIso={todayIso}
          lang={lang}
          onShowError={onShowError}
          onAddBilledByParty={onAddBilledByParty}
          onDeleteBilledByParty={onDeleteBilledByParty}
          onCreateVetoBill={onCreateVetoBill}
          onVetoEditBill={onVetoEditBill}
          onVetoOverrideBillPayment={onVetoOverrideBillPayment}
          onVetoDeleteBill={onVetoDeleteBill}
        />
      )}

      {/* TAB 1: Client Records & Veto Power */}
      {activeTab === 'records' && (
        <div className="space-y-5">
          {/* 4-Card KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-medium text-slate-500">
                {lang === 'hi' ? 'कुल पार्टियाँ' : 'Total Parties'}
              </div>
              <div className="mt-1 text-2xl font-bold font-mono text-slate-900 tabular-nums">
                {summaryCounts.total}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-medium text-slate-500">
                {lang === 'hi' ? 'मिलान शीट में सक्रिय' : 'Shown in Reconciliation'}
              </div>
              <div className="mt-1 text-2xl font-bold font-mono text-emerald-700 tabular-nums">
                {summaryCounts.activeInRecon}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-medium text-slate-500">
                {lang === 'hi' ? '1 माह बाद ऑटो-हाइड' : 'Auto-Hidden (>1 Mo Done)'}
              </div>
              <div className="mt-1 text-2xl font-bold font-mono text-amber-700 tabular-nums">
                {summaryCounts.autoHiddenRecon}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-medium text-slate-500">
                {lang === 'hi' ? 'वीटो छिपी (संचालन व मिलान)' : 'Veto Hidden (Ops & Recon)'}
              </div>
              <div className="mt-1 text-2xl font-bold font-mono text-red-700 tabular-nums">
                {summaryCounts.vetoHiddenCount}
              </div>
            </div>
          </div>

          {/* 1-Month Completion Rule Info Banner */}
          <div className="bg-slate-50 border border-slate-200 rounded-md px-4 py-2.5 text-xs text-slate-700 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
            <span>{t(lang, 'oneMonthRuleNote')}</span>
          </div>

          {/* Client Control Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="inline-flex flex-wrap gap-1 p-1 bg-slate-100 rounded-md self-start">
                {(
                  [
                    { id: 'all', label: t(lang, 'filterAll') },
                    { id: 'active', label: t(lang, 'activeClientBadge') },
                    { id: 'autoHidden', label: t(lang, 'autoHiddenReconBadge') },
                    { id: 'vetoHidden', label: t(lang, 'vetoHiddenBadge') },
                  ] as { id: RecordStatusFilter; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRecordFilter(f.id)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                      recordFilter === f.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="Search clients in Client Control & Record"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={t(lang, 'searchPartyPlaceholder')}
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8] w-full sm:w-64"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 text-left font-semibold">{t(lang, 'colPartyName')}</th>
                    <th className="py-2.5 px-3 text-right font-semibold text-[#1D4ED8] whitespace-nowrap">{t(lang, 'colPolyStock')}</th>
                    <th className="py-2.5 px-3 text-right font-semibold text-[#0F766E] whitespace-nowrap">{t(lang, 'colCottonStock')}</th>
                    <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">{t(lang, 'colBalance')}</th>
                    <th className="py-2.5 px-3 text-left font-semibold">
                      {lang === 'hi' ? 'ऑल डिलीवरी डन जाँच व स्थिति' : 'All Delivery Done Check & Status'}
                    </th>
                    <th className="py-2.5 px-4 text-right font-semibold whitespace-nowrap">
                      {lang === 'hi' ? 'विवरण व वीटो हाइड' : 'Details & Veto Hide'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPartyRows.map(({ party, completion, hideCheck }) => (
                    <tr
                      key={party.id}
                      className={
                        party.vetoHidden
                          ? 'bg-red-50/40'
                          : completion.hiddenInReconciliationAfterOneMonth
                          ? 'bg-amber-50/30'
                          : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => openPartyDetailsModal(party, false)}
                          className="text-left group focus:outline-none"
                        >
                          <div className="font-semibold text-slate-900 group-hover:text-[#1D4ED8] group-hover:underline">
                            {party.name}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {party.city || 'India'}
                            {party.phone ? ` · ${party.phone}` : ''}
                            {party.gstin ? ` · ${party.gstin}` : ''}
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#1D4ED8] whitespace-nowrap">
                        {formatIndianNumber(completion.balancePolyKg, 2)} kg
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F766E] whitespace-nowrap">
                        {formatIndianNumber(completion.balanceCottonKg, 2)} kg
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatIndianNumber(completion.balanceTotalKg, 2)} kg
                      </td>
                      <td className="py-3 px-3">
                        {party.vetoHidden ? (
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold uppercase bg-red-100 text-red-700 border border-red-300 rounded">
                                <EyeOff className="w-3 h-3" />
                                <span>{t(lang, 'vetoHiddenBadge')}</span>
                              </span>
                              {hideCheck.allDeliveryDone && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>{t(lang, 'allDeliveryDoneBadge')}</span>
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-semibold text-red-700">
                              {lang === 'hi'
                                ? 'संचालन व मिलान से छिपी (डैशबोर्ड व बिलिंग वास्तविक डेटा दिखाते हैं)'
                                : 'Hidden in Ops & Reconciliation (Dashboard & Billing keep actual data)'}
                              {party.vetoReason ? ` — ${party.vetoReason}` : ''}
                            </div>
                          </div>
                        ) : hideCheck.allDeliveryDone ? (
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 border border-emerald-300 rounded">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>{t(lang, 'allDeliveryDoneBadge')}</span>
                              </span>
                              {completion.hiddenInReconciliationAfterOneMonth && (
                                <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-300 rounded">
                                  {t(lang, 'autoHiddenReconBadge')}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-600">
                              {completion.hiddenInReconciliationAfterOneMonth
                                ? lang === 'hi'
                                  ? `डिलीवरी पूर्ण: ${completion.completedDate} (${completion.daysSinceCompletion} दिन पहले) · मिलान से ऑटो-हाइड`
                                  : `Completed ${completion.completedDate} (${completion.daysSinceCompletion}d ago) · Auto-hidden in Reconciliation`
                                : lang === 'hi'
                                ? '0.00 kg शेष · 0 लंबित'
                                : '0.00 kg balance · 0 pending'}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold uppercase bg-amber-50 text-amber-800 border border-amber-200 rounded">
                              <AlertTriangle className="w-3 h-3" />
                              <span>{t(lang, 'deliveryPendingBadge')}</span>
                            </span>
                            <div className="text-[11px] text-slate-500">
                              {lang === 'hi'
                                ? `शेष: ${formatIndianNumber(hideCheck.balanceTotalKg, 2)} kg${hideCheck.pendingCount > 0 ? ` · ${hideCheck.pendingCount} लंबित` : ''} · वीटो पावर से छिपाया जा सकता है`
                                : `Balance: ${formatIndianNumber(hideCheck.balanceTotalKg, 2)} kg${hideCheck.pendingCount > 0 ? ` · ${hideCheck.pendingCount} pending` : ''} · Veto Hide available`}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openPartyDetailsModal(party, false)}
                            aria-label={`View or Edit ${party.name}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[#1D4ED8]" />
                            <span>{t(lang, 'viewEditPartyBtn')}</span>
                          </button>
                          {party.vetoHidden ? (
                            <button
                              type="button"
                              onClick={() => onTogglePartyVeto(party.id, false)}
                              aria-label={`Restore Party ${party.name}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md hover:bg-emerald-100 transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{t(lang, 'vetoRestoreBtn')}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setVetoModalParty(party);
                                setVetoModalReason('');
                                setAllDeliveryConfirmed(false);
                              }}
                              aria-label={`Veto Hide ${party.name}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-300 rounded-md hover:bg-red-50 transition-colors"
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>{t(lang, 'vetoHideBtn')}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredPartyRows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                        {lang === 'hi' ? 'कोई मेल खाती पार्टी नहीं मिली।' : 'No matching parties found.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Admin Veto Delete (Entries, Expenditures, Machines) */}
      {activeTab === 'deleteEntry' && (
        <div className="space-y-5" data-testid="control-veto-delete-panel">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-red-700" />
                  <span>
                    {lang === 'hi'
                      ? 'एडमिन वीटो डिलीट (स्वीकृति बायपास)'
                      : 'Admin Veto Delete (Bypass Approval)'}
                  </span>
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {lang === 'hi'
                    ? 'वीटो डिलीट केवल यहीं (कंट्रोल पैनल) उपलब्ध है। अन्य टैब से सामान्य डिलीट हमेशा स्वीकृति (Approvals) से होकर जाते हैं।'
                    : 'Veto Delete is restricted exclusively to this Control Panel. Normal deletions from Inward/Outward, Expenditure, and Machines always go through Approvals.'}
                </p>
              </div>

              {/* Target Entity Sub-Switcher */}
              <div
                className="inline-flex p-1 bg-slate-100 rounded-lg gap-1 self-start sm:self-auto"
                role="tablist"
                aria-label="Veto delete record type"
              >
                <button
                  type="button"
                  role="tab"
                  data-testid="veto-delete-subtab-entries"
                  aria-selected={vetoDeleteTarget === 'entries'}
                  onClick={() => setVetoDeleteTarget('entries')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    vetoDeleteTarget === 'entries'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang === 'hi' ? 'चालान एंट्री' : 'Challan Entries'} ({entries.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="veto-delete-subtab-expenditures"
                  aria-selected={vetoDeleteTarget === 'expenditures'}
                  onClick={() => setVetoDeleteTarget('expenditures')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    vetoDeleteTarget === 'expenditures'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang === 'hi' ? 'व्यय (Expenditure)' : 'Expenditures'} ({expenditures.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="veto-delete-subtab-machines"
                  aria-selected={vetoDeleteTarget === 'machines'}
                  onClick={() => setVetoDeleteTarget('machines')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    vetoDeleteTarget === 'machines'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang === 'hi' ? 'मशीनें (Machines)' : 'Machines'} ({machines.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="veto-delete-subtab-bills"
                  aria-selected={vetoDeleteTarget === 'bills'}
                  onClick={() => setVetoDeleteTarget('bills')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    vetoDeleteTarget === 'bills'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang === 'hi' ? 'मासिक बिल (Bills)' : 'Monthly Bills'} ({bills.length})
                </button>
              </div>
            </div>

            {vetoDeleteTarget === 'entries' && (
              <>
                {/* Challan Number Search & Quick Filters */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="cc-challan-search"
                      type="text"
                      aria-label="Search entries by Challan Number"
                      value={challanSearch}
                      onChange={(e) => setChallanSearch(e.target.value)}
                      placeholder={t(lang, 'searchChallanPlaceholder')}
                      className="w-full pl-9 pr-9 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8] placeholder:font-sans placeholder:text-xs placeholder:text-slate-400"
                    />
                    {challanSearch && (
                      <button
                        type="button"
                        onClick={() => setChallanSearch('')}
                        aria-label="Clear challan search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex p-1 bg-slate-100 rounded-md gap-1">
                      {(['all', 'receive', 'return', 'dispatch'] as const).map((tp) => (
                        <button
                          key={tp}
                          type="button"
                          onClick={() => setDeleteTypeFilter(tp)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors capitalize ${
                            deleteTypeFilter === tp
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tp === 'all' ? t(lang, 'filterAll') : tp}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex p-1 bg-slate-100 rounded-md gap-1">
                      {(['all', 'approved', 'pending', 'rejected'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setDeleteStatusFilter(st)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors capitalize ${
                            deleteStatusFilter === st
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {st === 'all'
                            ? t(lang, 'filterAll')
                            : st === 'approved'
                            ? t(lang, 'filterApproved')
                            : st === 'pending'
                            ? t(lang, 'filterPending')
                            : t(lang, 'filterRejected')}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Matching Entries Table */}
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-2.5 px-4 text-left font-semibold">{t(lang, 'challanNo')} / Date</th>
                          <th className="py-2.5 px-3 text-left font-semibold">{t(lang, 'colPartyName')}</th>
                          <th className="py-2.5 px-3 text-left font-semibold">{t(lang, 'itemTypeLabel')}</th>
                          <th className="py-2.5 px-3 text-right font-semibold">{t(lang, 'netWeightKg')}</th>
                          <th className="py-2.5 px-3 text-center font-semibold">{t(lang, 'statusLabel')}</th>
                          <th className="py-2.5 px-4 text-right font-semibold">
                            {lang === 'hi' ? 'कार्रवाई' : 'Action'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {challanMatchingEntries.map((ent) => (
                          <tr key={ent.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-slate-900">{ent.challanNo}</span>
                                {ent.isVetoEntry && (
                                  <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase bg-red-100 text-red-700 rounded">
                                    VETO
                                  </span>
                                )}
                              </div>
                              {ent.lotNo && (
                                <div className="text-[11px] font-semibold text-[#1D4ED8]">{ent.lotNo}</div>
                              )}
                              <div className="text-[11px] text-slate-500">{ent.entryDate}</div>
                            </td>
                            <td className="py-2.5 px-3 font-medium text-slate-900">{ent.partyName}</td>
                            <td className="py-2.5 px-3 text-slate-700">
                              <div className="font-semibold text-slate-900">
                                <span className="uppercase">{ent.entryType}</span> · {ent.productName}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                                Poly: {formatIndianNumber(ent.polyWeightKg, 2)} kg · Cot:{' '}
                                {formatIndianNumber(ent.cottonWeightKg, 2)} kg
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                              <div>{formatIndianNumber(ent.netWeightKg, 2)} kg</div>
                              <div className="text-[11px] font-normal text-slate-500">
                                {formatPackageLabel(ent.bagsCount, ent.materialType, ent.packageUnit, lang)}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-center whitespace-nowrap">
                              <span
                                className={`inline-flex px-2 py-0.5 text-[10px] font-bold uppercase rounded border ${
                                  ent.status === 'approved'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : ent.status === 'pending'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                }`}
                              >
                                {ent.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                data-testid={`control-veto-delete-entry-${ent.id}`}
                                onClick={() => setEntryToDelete(ent)}
                                aria-label={`Delete entry ${ent.challanNo}`}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-300 rounded-md hover:bg-red-50 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{t(lang, 'vetoDeleteBtn')}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                        {challanMatchingEntries.length === 0 && (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                              {challanSearch.trim()
                                ? lang === 'hi'
                                  ? `चालान नंबर "${challanSearch.trim()}" से कोई एंट्री नहीं मिली।`
                                  : `No entries found matching Challan No. "${challanSearch.trim()}".`
                                : lang === 'hi'
                                ? 'कोई एंट्री उपलब्ध नहीं है।'
                                : 'No entries available.'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}

            {vetoDeleteTarget === 'expenditures' && (
              <>
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      data-testid="control-exp-search"
                      value={expSearch}
                      onChange={(e) => setExpSearch(e.target.value)}
                      placeholder={
                        lang === 'hi'
                          ? 'श्रेणी, वाउचर, विक्रेता या विवरण खोजें...'
                          : 'Search category, voucher, vendor, description...'
                      }
                      className="w-full pl-9 pr-9 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                    />
                    {expSearch && (
                      <button
                        type="button"
                        onClick={() => setExpSearch('')}
                        aria-label="Clear expenditure search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="inline-flex p-1 bg-slate-100 rounded-md gap-1 self-start">
                    {(['all', 'overhead', 'fixed'] as const).map((ct) => (
                      <button
                        key={ct}
                        type="button"
                        onClick={() => setExpCostFilter(ct)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                          expCostFilter === ct
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {ct === 'all'
                          ? t(lang, 'filterAll')
                          : ct === 'overhead'
                          ? t(lang, 'overheadCostLabel')
                          : t(lang, 'fixedCostLabel')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse" data-testid="control-veto-exp-table">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-2.5 px-4 text-left font-semibold">
                            {lang === 'hi' ? 'दिनांक / वाउचर' : 'Date / Voucher'}
                          </th>
                          <th className="py-2.5 px-3 text-left font-semibold">
                            {lang === 'hi' ? 'प्रकार व श्रेणी' : 'Cost Type & Category'}
                          </th>
                          <th className="py-2.5 px-3 text-left font-semibold">
                            {lang === 'hi' ? 'विवरण / विक्रेता' : 'Description / Vendor'}
                          </th>
                          <th className="py-2.5 px-3 text-right font-semibold">
                            {lang === 'hi' ? 'राशि (₹)' : 'Amount (₹)'}
                          </th>
                          <th className="py-2.5 px-3 text-center font-semibold">{t(lang, 'statusLabel')}</th>
                          <th className="py-2.5 px-4 text-right font-semibold">
                            {lang === 'hi' ? 'कार्रवाई' : 'Action'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {matchingExpenditures.map((exp) => {
                          const st = exp.status ?? 'approved';
                          return (
                            <tr key={exp.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                                <div className="font-semibold text-slate-900">{exp.expenseDate}</div>
                                <div className="text-[11px] text-slate-500">{exp.voucherNo || '—'}</div>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-slate-900">{exp.category}</div>
                                <div className="text-[11px] text-slate-500 uppercase">
                                  {exp.costType === 'overhead'
                                    ? t(lang, 'overheadCostLabel')
                                    : t(lang, 'fixedCostLabel')}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-slate-700">
                                <div className="font-medium text-slate-900">{exp.description}</div>
                                {(exp.expenseOwner || exp.vendorName) && (
                                  <div className="text-[11px] text-slate-500">
                                    {exp.expenseOwner ? `Owner: ${exp.expenseOwner}` : ''}
                                    {exp.expenseOwner && exp.vendorName ? ' · ' : ''}
                                    {exp.vendorName ?? ''}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                                {formatCurrencyInr(exp.amountInr)}
                              </td>
                              <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                <span
                                  className={`inline-flex px-2 py-0.5 text-[10px] font-bold uppercase rounded border ${
                                    st === 'approved'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : st === 'pending'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-rose-50 text-rose-700 border-rose-200'
                                  }`}
                                >
                                  {st}
                                </span>
                                {exp.deleteApprovalStatus === 'pending' && (
                                  <div className="text-[10px] font-semibold text-rose-700 mt-0.5">
                                    Delete Pending
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  data-testid={`control-veto-delete-exp-${exp.id}`}
                                  onClick={() => setExpToDelete(exp)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-300 rounded-md hover:bg-red-50 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{t(lang, 'vetoDeleteBtn')}</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {matchingExpenditures.length === 0 && (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                              {lang === 'hi' ? 'कोई व्यय प्रविष्टि नहीं मिली।' : 'No expenditures found.'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}

            {vetoDeleteTarget === 'machines' && (
              <>
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      data-testid="control-machine-search"
                      value={machineSearch}
                      onChange={(e) => setMachineSearch(e.target.value)}
                      placeholder={
                        lang === 'hi'
                          ? 'मशीन कोड, नाम या पार्टी खोजें...'
                          : 'Search machine code, name, party...'
                      }
                      className="w-full pl-9 pr-9 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                    />
                    {machineSearch && (
                      <button
                        type="button"
                        onClick={() => setMachineSearch('')}
                        aria-label="Clear machine search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md self-start">
                    <button
                      type="button"
                      onClick={() => setMachineTypeFilter('all')}
                      className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                        machineTypeFilter === 'all'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t(lang, 'filterAll')}
                    </button>
                    {MACHINE_TYPE_ORDER.map((mt) => (
                      <button
                        key={mt}
                        type="button"
                        onClick={() => setMachineTypeFilter(mt)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                          machineTypeFilter === mt
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {MACHINE_TYPE_CATALOG[mt].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse" data-testid="control-veto-machines-table">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-2.5 px-4 text-left font-semibold">
                            {lang === 'hi' ? 'मशीन कोड / नाम' : 'Machine Code / Name'}
                          </th>
                          <th className="py-2.5 px-3 text-left font-semibold">
                            {lang === 'hi' ? 'प्रकार' : 'Type'}
                          </th>
                          <th className="py-2.5 px-3 text-left font-semibold">
                            {lang === 'hi' ? 'असाइन पार्टी' : 'Assigned Party'}
                          </th>
                          <th className="py-2.5 px-3 text-left font-semibold">
                            {lang === 'hi' ? 'स्पिंडल' : 'Spindles'}
                          </th>
                          <th className="py-2.5 px-3 text-center font-semibold">{t(lang, 'statusLabel')}</th>
                          <th className="py-2.5 px-4 text-right font-semibold">
                            {lang === 'hi' ? 'कार्रवाई' : 'Action'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {matchingMachines.map((m) => (
                          <tr key={m.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <div className="font-mono font-bold text-slate-900">{m.code}</div>
                              <div className="text-[11px] text-slate-500">{m.name}</div>
                            </td>
                            <td className="py-2.5 px-3 font-medium text-slate-800 whitespace-nowrap">
                              {MACHINE_TYPE_CATALOG[m.machineType].label}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700">
                              {m.assignedPartyName || (
                                <span className="text-slate-400">Unassigned</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                              {m.spindleConfirmed && m.spindleCount != null ? (
                                <span className="text-emerald-700 font-semibold">
                                  {formatIndianNumber(m.spindleCount)} sp
                                </span>
                              ) : (
                                <span className="text-amber-700 font-semibold">TBD</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center whitespace-nowrap">
                              <span
                                className={`inline-flex px-2 py-0.5 text-[10px] font-bold uppercase rounded border ${
                                  m.approvalStatus === 'approved'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : m.approvalStatus === 'pending'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                }`}
                              >
                                {m.approvalStatus}
                              </span>
                              {m.deleteApprovalStatus === 'pending' && (
                                <div className="text-[10px] font-semibold text-rose-700 mt-0.5">
                                  Delete Pending
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                data-testid={`control-veto-delete-machine-${m.id}`}
                                onClick={() => setMachineToDelete(m)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-300 rounded-md hover:bg-red-50 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{t(lang, 'vetoDeleteBtn')}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                        {matchingMachines.length === 0 && (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                              {lang === 'hi' ? 'कोई मशीन नहीं मिली।' : 'No machines found.'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}

            {vetoDeleteTarget === 'bills' && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      data-testid="control-bill-delete-search"
                      value={billDeleteSearch}
                      onChange={(e) => setBillDeleteSearch(e.target.value)}
                      placeholder={
                        lang === 'hi' ? 'बिल नं., पार्टी या माह खोजें...' : 'Search bill no., party, billing month...'
                      }
                      className="w-full pl-9 pr-9 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                    />
                    {billDeleteSearch && (
                      <button
                        type="button"
                        onClick={() => setBillDeleteSearch('')}
                        aria-label="Clear bill search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse" data-testid="control-veto-bills-table">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-2.5 px-4 text-left font-semibold">{t(lang, 'billNo')} / Month</th>
                          <th className="py-2.5 px-3 text-left font-semibold">{t(lang, 'colPartyName')}</th>
                          <th className="py-2.5 px-3 text-right font-semibold">{lang === 'hi' ? 'वजन (kg)' : 'Weight (kg)'}</th>
                          <th className="py-2.5 px-3 text-right font-semibold">{lang === 'hi' ? 'कुल राशि' : 'Total (₹)'}</th>
                          <th className="py-2.5 px-3 text-center font-semibold">{t(lang, 'statusLabel')}</th>
                          <th className="py-2.5 px-4 text-right font-semibold">{lang === 'hi' ? 'कार्रवाई' : 'Action'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {matchingBillsForDelete.map((bill) => (
                          <tr key={bill.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-slate-900">{bill.billNo}</span>
                                {bill.isVetoBill && (
                                  <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase bg-red-100 text-red-700 rounded">
                                    VETO
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500">{bill.billingMonth} · {bill.issueDate}</div>
                            </td>
                            <td className="py-2.5 px-3 font-medium text-slate-900">{bill.partyName}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              {formatIndianNumber(bill.totalDispatchKg, 2)} kg
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                              {formatCurrencyInr(bill.totalAmountInr)}
                            </td>
                            <td className="py-2.5 px-3 text-center whitespace-nowrap">
                              <span
                                className={`inline-flex px-2 py-0.5 text-[10px] font-bold uppercase rounded border ${
                                  bill.paymentStatus === 'paid'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : bill.paymentStatus === 'partial'
                                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                              >
                                {bill.paymentStatus}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                data-testid={`control-veto-delete-bill-${bill.id}`}
                                onClick={() => setBillToDeleteFromTab(bill)}
                                aria-label={`Veto delete bill ${bill.billNo}`}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-300 rounded-md hover:bg-red-50 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{t(lang, 'vetoDeleteBtn')}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                        {matchingBillsForDelete.length === 0 && (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                              {lang === 'hi' ? 'कोई मासिक बिल नहीं मिला।' : 'No monthly bills found.'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Add New Party (Exclusive to Client Control & Record) */}
      {activeTab === 'addParty' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            noValidate
            onSubmit={handleAddPartySubmit}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4"
          >
            <div className="pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#1D4ED8]" />
                <span>{t(lang, 'createPartyBtn')}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'hi'
                  ? 'नई पार्टी केवल क्लाइंट नियंत्रण और रिकॉर्ड से ही जोड़ी जा सकती है (आवक/जावक टैब से नहीं)।'
                  : 'New parties can only be added here in Client Control & Record (party creation is disabled in Inward / Outward).'}
              </p>
            </div>

            {partyFormError && (
              <div className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-md px-3.5 py-2.5">
                {partyFormError}
              </div>
            )}
            {partyFormSuccess && (
              <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3.5 py-2.5 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{partyFormSuccess}</span>
              </div>
            )}

            <div>
              <label htmlFor="cc-party-name" className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'partyNameLabel')} *
              </label>
              <input
                id="cc-party-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={lang === 'hi' ? 'जैसे: नर्मदा सिंथेटिक्स' : 'e.g. Narmada Synthetics'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cc-party-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'partyPhoneLabel')}
                </label>
                <input
                  id="cc-party-phone"
                  type="tel"
                  placeholder="9825012345"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div>
                <label htmlFor="cc-party-city" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'partyCityLabel')}
                </label>
                <input
                  id="cc-party-city"
                  type="text"
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cc-party-gstin" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'partyGstinLabel')}
                </label>
                <input
                  id="cc-party-gstin"
                  type="text"
                  maxLength={20}
                  placeholder="24AAACA..."
                  value={newGstin}
                  onChange={(e) => setNewGstin(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div>
                <label htmlFor="cc-party-credit" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'creditDaysLabel')}
                </label>
                <input
                  id="cc-party-credit"
                  type="number"
                  min={0}
                  max={365}
                  value={newCreditDays}
                  onChange={(e) => setNewCreditDays(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-md px-3.5 py-2.5 text-[11px] text-slate-600">
              {lang === 'hi'
                ? 'प्रारंभिक और क्लोजिंग स्टॉक निश्चित एंट्री नहीं हैं — ये मिलान शीट में चुनी गई तारीख सीमा के अनुसार स्वीकृत एंट्रियों से स्वतः गणना होते हैं।'
                : 'Opening and Closing stock are not fixed entries — they are calculated automatically from approved entries for any selected Reconciliation date window.'}
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-blue-800 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{t(lang, 'saveParty')}</span>
              </button>
            </div>
          </form>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {lang === 'hi' ? 'पंजीकृत पार्टियाँ (हालिया)' : 'Registered Parties (Recent)'} ({parties.length})
            </h3>
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {parties.slice(0, 10).map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{p.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {p.city || 'India'}
                      {p.phone ? ` · ${p.phone}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {p.vetoHidden ? (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-red-100 text-red-700 rounded">
                        {t(lang, 'vetoHiddenBadge')}
                      </span>
                    ) : (
                      <span className="text-[11px] font-mono text-slate-500">{p.creditDays}d</span>
                    )}
                    <button
                      type="button"
                      onClick={() => openPartyDetailsModal(p, false)}
                      aria-label={`View or Edit ${p.name}`}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100"
                    >
                      <Pencil className="w-3 h-3 text-[#1D4ED8]" />
                      <span>{t(lang, 'viewEditPartyBtn')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Veto Entry (Direct Outward / Inward Entry by Admin) */}
      {activeTab === 'vetoEntry' && (
        <div className="space-y-6">
          <form
            noValidate
            onSubmit={handleVetoEntrySubmit}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-700" />
                  <span>{t(lang, 'vetoEntryTitle')}</span>
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">{t(lang, 'vetoEntrySubtitle')}</p>
              </div>
              <span className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide bg-red-50 text-red-700 border border-red-200 rounded self-start sm:self-auto whitespace-nowrap">
                {t(lang, 'vetoEntryBadge')}
              </span>
            </div>

            {/* Entry Type & Material Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-md gap-1">
                {(['receive', 'return', 'dispatch'] as EntryType[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handleVetoEntryTypeChange(mode)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                      vetoEntryType === mode
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode === 'receive'
                      ? t(lang, 'entryReceive')
                      : mode === 'return'
                      ? t(lang, 'entryReturn')
                      : t(lang, 'entryDispatch')}
                  </button>
                ))}
              </div>

              {vetoEntryType === 'dispatch' ? (
                <div
                  className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-md gap-1"
                  role="group"
                  aria-label={t(lang, 'combinedTwisted')}
                  data-testid="veto-combined-composition-group"
                >
                  {(['poly_cotton', 'poly_poly', 'cotton_cotton'] as CombinedYarnComposition[]).map((comp) => (
                    <button
                      key={comp}
                      type="button"
                      data-testid={`veto-comp-${comp}`}
                      aria-pressed={vetoCombinedComposition === comp}
                      onClick={() => handleVetoCompositionChange(comp)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                        vetoCombinedComposition === comp
                          ? 'bg-[#0F172A] text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {comp === 'poly_cotton'
                        ? t(lang, 'compPolyCotton')
                        : comp === 'poly_poly'
                        ? t(lang, 'compBothPoly')
                        : t(lang, 'compBothCotton')}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-md gap-1">
                  <button
                    type="button"
                    data-testid="veto-mat-poly-filament"
                    onClick={() => handleVetoMaterialChange('polyester', 'filament')}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      effectiveVetoMaterial === 'polyester' && vetoPolyesterType === 'filament'
                        ? 'bg-[#1D4ED8] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t(lang, 'polyesterFilament')}
                  </button>
                  <button
                    type="button"
                    data-testid="veto-mat-poly-mono"
                    onClick={() => handleVetoMaterialChange('polyester', 'mono')}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      effectiveVetoMaterial === 'polyester' && vetoPolyesterType === 'mono'
                        ? 'bg-indigo-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t(lang, 'polyesterMono')}
                  </button>
                  <button
                    type="button"
                    data-testid="veto-mat-cotton"
                    onClick={() => handleVetoMaterialChange('cotton')}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      effectiveVetoMaterial === 'cotton'
                        ? 'bg-[#0F766E] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t(lang, 'cottonCount')}
                  </button>
                </div>
              )}
            </div>

            {vetoFormError && (
              <div className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-md px-3.5 py-2.5">
                {vetoFormError}
              </div>
            )}

            {/* Row 1: Party, Date, Challan, Lot No., Barcode */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-3">
                <PartySelector
                  parties={visibleParties}
                  selectedPartyId={vetoPartyId}
                  onSelectParty={(p) => setVetoPartyId(p.id)}
                  lang={lang}
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="veto-date" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t(lang, 'entryDate')}
                </label>
                <input
                  id="veto-date"
                  type="date"
                  required
                  value={vetoDate}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setVetoDate(nextDate);
                    if (vetoLotAutoGenerated) {
                      setVetoLotNo(
                        generateNextLotNo(
                          entries,
                          nextDate,
                          vetoEntryType,
                          effectiveVetoMaterial,
                          effectiveVetoMaterial === 'polyester' ? vetoPolyesterType : undefined
                        )
                      );
                    }
                  }}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="veto-challan" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t(lang, 'challanNo')}
                </label>
                <input
                  id="veto-challan"
                  type="text"
                  required
                  value={vetoChallanNo}
                  onChange={(e) => setVetoChallanNo(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div className="md:col-span-3">
                <label htmlFor="veto-lot-no" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t(lang, 'lotNoLabel')}
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="veto-lot-no"
                    data-testid="veto-lot-no"
                    type="text"
                    maxLength={40}
                    value={vetoLotNo}
                    onChange={(e) => {
                      setVetoLotNo(e.target.value);
                      setVetoLotAutoGenerated(false);
                    }}
                    placeholder={t(lang, 'lotNoPlaceholder')}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8] placeholder:font-sans placeholder:text-xs placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    data-testid="veto-regenerate-lot-no-btn"
                    onClick={() => {
                      setVetoLotNo(
                        generateNextLotNo(
                          entries,
                          vetoDate,
                          vetoEntryType,
                          effectiveVetoMaterial,
                          effectiveVetoMaterial === 'polyester' ? vetoPolyesterType : undefined
                        )
                      );
                      setVetoLotAutoGenerated(true);
                    }}
                    aria-label="Generate next Lot No."
                    className="px-2.5 py-2 text-slate-600 bg-slate-50 border border-slate-300 rounded-md hover:bg-slate-100 shrink-0"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="md:col-span-2">
                <label htmlFor="veto-barcode" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t(lang, 'barcodeLabel')}
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="veto-barcode"
                    type="text"
                    value={vetoBarcode}
                    onChange={(e) => setVetoBarcode(e.target.value)}
                    placeholder={t(lang, 'barcodeOptionalPlaceholder')}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8] placeholder:font-sans placeholder:text-xs placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setVetoBarcode(`VETO-${Date.now().toString().slice(-6)}`)}
                    aria-label={t(lang, 'generateCode')}
                    className="px-2.5 py-2 text-slate-600 bg-slate-50 border border-slate-300 rounded-md hover:bg-slate-100 shrink-0"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Row 2: Denier / Count / Net Weight */}
            <div className="bg-slate-50 border border-slate-200 rounded-md p-4 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {vetoUsePoly1 && (
                  <>
                    <div>
                      <label htmlFor="veto-poly-denier" className="block text-xs font-semibold text-slate-700 mb-1">
                        {vetoUsePoly2 ? t(lang, 'polyDenier1Field') : t(lang, 'polyDenierField')}
                      </label>
                      <input
                        id="veto-poly-denier"
                        type="number"
                        min={0}
                        step="0.5"
                        value={vetoPolyDenier}
                        onChange={(e) => {
                          const nextD = e.target.value;
                          setVetoPolyDenier(nextD);
                          if (effectiveVetoMaterial === 'combined') {
                            setVetoProductName(
                              buildVetoRemark(
                                vetoCombinedComposition,
                                Number(vetoCottonCount) || 0,
                                Number(nextD) || 0,
                                Math.max(1, Number(vetoCottonPlies) || 1),
                                Math.max(1, Number(vetoPolyPlies) || 1),
                                Number(vetoPolyDenier2) || 0,
                                Math.max(1, Number(vetoPolyPlies2) || 1),
                                Number(vetoCottonCount2) || 0,
                                Math.max(1, Number(vetoCottonPlies2) || 1)
                              )
                            );
                          } else {
                            setVetoProductName(
                              formatInwardProductName('polyester', Number(nextD) || 0, vetoPolyesterType)
                            );
                          }
                        }}
                        className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                      />
                      <div className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums">
                        {t(lang, 'equivCount')}: {denierToCount(numPolyD)} Ne
                      </div>
                    </div>

                    {effectiveVetoMaterial === 'combined' && (
                      <div>
                        <label htmlFor="veto-poly-plies" className="block text-xs font-semibold text-slate-700 mb-1">
                          {vetoUsePoly2 ? t(lang, 'polyPlies1Field') : t(lang, 'polyPliesField')}
                        </label>
                        <input
                          id="veto-poly-plies"
                          type="number"
                          min={1}
                          max={10}
                          value={vetoPolyPlies}
                          onChange={(e) => {
                            const nextP = e.target.value;
                            setVetoPolyPlies(nextP);
                            setVetoProductName(
                              buildVetoRemark(
                                vetoCombinedComposition,
                                Number(vetoCottonCount) || 0,
                                Number(vetoPolyDenier) || 0,
                                Math.max(1, Number(vetoCottonPlies) || 1),
                                Math.max(1, Number(nextP) || 1),
                                Number(vetoPolyDenier2) || 0,
                                Math.max(1, Number(vetoPolyPlies2) || 1),
                                Number(vetoCottonCount2) || 0,
                                Math.max(1, Number(vetoCottonPlies2) || 1)
                              )
                            );
                          }}
                          className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                        />
                      </div>
                    )}
                  </>
                )}

                {vetoUsePoly2 && (
                  <>
                    <div>
                      <label htmlFor="veto-poly-denier-2" className="block text-xs font-semibold text-slate-700 mb-1">
                        {t(lang, 'polyDenier2Field')}
                      </label>
                      <input
                        id="veto-poly-denier-2"
                        type="number"
                        min={0}
                        step="0.5"
                        value={vetoPolyDenier2}
                        onChange={(e) => {
                          const nextD2 = e.target.value;
                          setVetoPolyDenier2(nextD2);
                          setVetoProductName(
                            buildVetoRemark(
                              vetoCombinedComposition,
                              Number(vetoCottonCount) || 0,
                              Number(vetoPolyDenier) || 0,
                              Math.max(1, Number(vetoCottonPlies) || 1),
                              Math.max(1, Number(vetoPolyPlies) || 1),
                              Number(nextD2) || 0,
                              Math.max(1, Number(vetoPolyPlies2) || 1),
                              Number(vetoCottonCount2) || 0,
                              Math.max(1, Number(vetoCottonPlies2) || 1)
                            )
                          );
                        }}
                        className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                      />
                      <div className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums">
                        {t(lang, 'equivCount')}: {denierToCount(numPolyD2)} Ne
                      </div>
                    </div>

                    <div>
                      <label htmlFor="veto-poly-plies-2" className="block text-xs font-semibold text-slate-700 mb-1">
                        {t(lang, 'polyPlies2Field')}
                      </label>
                      <input
                        id="veto-poly-plies-2"
                        type="number"
                        min={1}
                        max={10}
                        value={vetoPolyPlies2}
                        onChange={(e) => {
                          const nextP2 = e.target.value;
                          setVetoPolyPlies2(nextP2);
                          setVetoProductName(
                            buildVetoRemark(
                              vetoCombinedComposition,
                              Number(vetoCottonCount) || 0,
                              Number(vetoPolyDenier) || 0,
                              Math.max(1, Number(vetoCottonPlies) || 1),
                              Math.max(1, Number(vetoPolyPlies) || 1),
                              Number(vetoPolyDenier2) || 0,
                              Math.max(1, Number(nextP2) || 1),
                              Number(vetoCottonCount2) || 0,
                              Math.max(1, Number(vetoCottonPlies2) || 1)
                            )
                          );
                        }}
                        className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                  </>
                )}

                {vetoUseCotton1 && (
                  <>
                    <div>
                      <label htmlFor="veto-cotton-count" className="block text-xs font-semibold text-slate-700 mb-1">
                        {vetoUseCotton2 ? t(lang, 'cottonCount1Field') : t(lang, 'cottonCountField')}
                      </label>
                      <input
                        id="veto-cotton-count"
                        type="number"
                        min={0}
                        step="0.5"
                        value={vetoCottonCount}
                        onChange={(e) => {
                          const nextC = e.target.value;
                          setVetoCottonCount(nextC);
                          if (effectiveVetoMaterial === 'combined') {
                            setVetoProductName(
                              buildVetoRemark(
                                vetoCombinedComposition,
                                Number(nextC) || 0,
                                Number(vetoPolyDenier) || 0,
                                Math.max(1, Number(vetoCottonPlies) || 1),
                                Math.max(1, Number(vetoPolyPlies) || 1),
                                Number(vetoPolyDenier2) || 0,
                                Math.max(1, Number(vetoPolyPlies2) || 1),
                                Number(vetoCottonCount2) || 0,
                                Math.max(1, Number(vetoCottonPlies2) || 1)
                              )
                            );
                          } else {
                            setVetoProductName(`${nextC || 0}s Cotton Raw`);
                          }
                        }}
                        className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                      />
                      <div className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums">
                        {t(lang, 'equivDenier')}: {countToDenier(numCottonNe)} D
                      </div>
                    </div>

                    {effectiveVetoMaterial === 'combined' && (
                      <div>
                        <label htmlFor="veto-cotton-plies" className="block text-xs font-semibold text-slate-700 mb-1">
                          {vetoUseCotton2 ? t(lang, 'cottonPlies1Field') : t(lang, 'cottonPliesField')}
                        </label>
                        <input
                          id="veto-cotton-plies"
                          type="number"
                          min={1}
                          max={10}
                          value={vetoCottonPlies}
                          onChange={(e) => {
                            const nextCp = e.target.value;
                            setVetoCottonPlies(nextCp);
                            setVetoProductName(
                              buildVetoRemark(
                                vetoCombinedComposition,
                                Number(vetoCottonCount) || 0,
                                Number(vetoPolyDenier) || 0,
                                Math.max(1, Number(nextCp) || 1),
                                Math.max(1, Number(vetoPolyPlies) || 1),
                                Number(vetoPolyDenier2) || 0,
                                Math.max(1, Number(vetoPolyPlies2) || 1),
                                Number(vetoCottonCount2) || 0,
                                Math.max(1, Number(vetoCottonPlies2) || 1)
                              )
                            );
                          }}
                          className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                        />
                      </div>
                    )}
                  </>
                )}

                {vetoUseCotton2 && (
                  <>
                    <div>
                      <label htmlFor="veto-cotton-count-2" className="block text-xs font-semibold text-slate-700 mb-1">
                        {t(lang, 'cottonCount2Field')}
                      </label>
                      <input
                        id="veto-cotton-count-2"
                        type="number"
                        min={0}
                        step="0.5"
                        value={vetoCottonCount2}
                        onChange={(e) => {
                          const nextC2 = e.target.value;
                          setVetoCottonCount2(nextC2);
                          setVetoProductName(
                            buildVetoRemark(
                              vetoCombinedComposition,
                              Number(vetoCottonCount) || 0,
                              Number(vetoPolyDenier) || 0,
                              Math.max(1, Number(vetoCottonPlies) || 1),
                              Math.max(1, Number(vetoPolyPlies) || 1),
                              Number(vetoPolyDenier2) || 0,
                              Math.max(1, Number(vetoPolyPlies2) || 1),
                              Number(nextC2) || 0,
                              Math.max(1, Number(vetoCottonPlies2) || 1)
                            )
                          );
                        }}
                        className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                      />
                      <div className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums">
                        {t(lang, 'equivDenier')}: {countToDenier(numCottonNe2)} D
                      </div>
                    </div>

                    <div>
                      <label htmlFor="veto-cotton-plies-2" className="block text-xs font-semibold text-slate-700 mb-1">
                        {t(lang, 'cottonPlies2Field')}
                      </label>
                      <input
                        id="veto-cotton-plies-2"
                        type="number"
                        min={1}
                        max={10}
                        value={vetoCottonPlies2}
                        onChange={(e) => {
                          const nextCp2 = e.target.value;
                          setVetoCottonPlies2(nextCp2);
                          setVetoProductName(
                            buildVetoRemark(
                              vetoCombinedComposition,
                              Number(vetoCottonCount) || 0,
                              Number(vetoPolyDenier) || 0,
                              Math.max(1, Number(vetoCottonPlies) || 1),
                              Math.max(1, Number(vetoPolyPlies) || 1),
                              Number(vetoPolyDenier2) || 0,
                              Math.max(1, Number(vetoPolyPlies2) || 1),
                              Number(vetoCottonCount2) || 0,
                              Math.max(1, Number(nextCp2) || 1)
                            )
                          );
                        }}
                        className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label htmlFor="veto-net-weight" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t(lang, 'netWeightKg')} *
                  </label>
                  <input
                    id="veto-net-weight"
                    type="number"
                    required
                    min={0.1}
                    step="0.01"
                    value={vetoNetWeight}
                    onChange={(e) => {
                      setVetoNetWeight(e.target.value);
                      const w = Number(e.target.value) || 0;
                      const unitKg = effectiveVetoMaterial === 'polyester' ? 30 : 50;
                      if (w > 0) setVetoBagsCount(String(Math.max(1, Math.round(w / unitKg))));
                    }}
                    className="w-full px-2.5 py-2 text-sm font-mono font-semibold bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block">
                    {vetoEntryType === 'dispatch' ? t(lang, 'finalYarnRemarkLabel') : t(lang, 'productNameLabel')}
                  </span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums text-sm">
                    {vetoEntryType === 'dispatch'
                      ? buildVetoRemark(
                          vetoCombinedComposition,
                          numCottonNe,
                          numPolyD,
                          Math.max(1, numCottonPlies),
                          Math.max(1, numPolyPlies),
                          numPolyD2,
                          Math.max(1, numPolyPlies2),
                          numCottonNe2,
                          Math.max(1, numCottonPlies2)
                        )
                      : vetoProductName}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">
                    {t(lang, 'polyesterStock')} ({effectiveVetoMaterial === 'combined' ? `${vetoComputed.conversion.polySharePct}%` : effectiveVetoMaterial === 'polyester' ? '100%' : '0%'})
                  </span>
                  <span className="font-mono font-semibold text-[#1D4ED8] tabular-nums text-sm">
                    {formatIndianNumber(vetoComputed.polyWeightKg, 2)} kg
                  </span>
                  {vetoUsePoly2 && (
                    <span className="block text-[11px] font-mono text-slate-500 tabular-nums">
                      {numPolyD}D: {formatIndianNumber(vetoComputed.conversion.poly1WeightKg, 2)} kg · {numPolyD2}D: {formatIndianNumber(vetoComputed.conversion.poly2WeightKg, 2)} kg
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-slate-500 block">
                    {t(lang, 'cottonStock')} ({effectiveVetoMaterial === 'combined' ? `${vetoComputed.conversion.cottonSharePct}%` : effectiveVetoMaterial === 'cotton' ? '100%' : '0%'})
                  </span>
                  <span className="font-mono font-semibold text-[#0F766E] tabular-nums text-sm">
                    {formatIndianNumber(vetoComputed.cottonWeightKg, 2)} kg
                  </span>
                  {vetoUseCotton2 && (
                    <span className="block text-[11px] font-mono text-slate-500 tabular-nums">
                      {numCottonNe}s: {formatIndianNumber(vetoComputed.conversion.cotton1WeightKg, 2)} kg · {numCottonNe2}s: {formatIndianNumber(vetoComputed.conversion.cotton2WeightKg, 2)} kg
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Informational Veto Override Notice when dispatch exceeds party inward stock */}
            {vetoEntryType === 'dispatch' && vetoDispatchCheck && !vetoDispatchCheck.allowed && selectedVetoParty && (
              <div className="flex items-start gap-2.5 text-xs bg-amber-50 border border-amber-300 text-amber-950 rounded-md px-3.5 py-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-amber-900">{t(lang, 'vetoStockOverrideNotice')}</div>
                  <div className="mt-0.5 text-amber-900/90">
                    {lang === 'hi' ? vetoDispatchCheck.messageHi : vetoDispatchCheck.messageEn}
                  </div>
                </div>
              </div>
            )}

            {/* Row 3: Description, Bags/Cartons, Veto Reason, Remarks */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-3">
                <label htmlFor="veto-product" className="block text-xs font-semibold text-slate-700 mb-1">
                  {vetoEntryType === 'dispatch' ? t(lang, 'finalYarnRemarkLabel') : t(lang, 'productNameLabel')}
                </label>
                <input
                  id="veto-product"
                  type="text"
                  value={vetoProductName}
                  onChange={(e) => setVetoProductName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="veto-bags" className="block text-xs font-semibold text-slate-700 mb-1">
                  {vetoPackageLabel}
                </label>
                <input
                  id="veto-bags"
                  type="number"
                  min={0}
                  value={vetoBagsCount}
                  onChange={(e) => setVetoBagsCount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div className="md:col-span-4">
                <label htmlFor="veto-reason" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'vetoReasonLabel')}
                </label>
                <input
                  id="veto-reason"
                  type="text"
                  maxLength={240}
                  value={vetoReason}
                  onChange={(e) => setVetoReason(e.target.value)}
                  placeholder={t(lang, 'vetoReasonPlaceholder')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div className="md:col-span-3">
                <label htmlFor="veto-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'notesLabel')}
                </label>
                <input
                  id="veto-notes"
                  type="text"
                  maxLength={300}
                  value={vetoNotes}
                  onChange={(e) => setVetoNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end pt-2 border-t border-slate-100">
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 transition-colors"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>{t(lang, 'postVetoEntryBtn')}</span>
              </button>
            </div>
          </form>

          {/* Veto Entry Audit Register */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {t(lang, 'vetoEntryRegisterTitle')} ({vetoEntries.length})
              </h3>
            </div>

            {vetoEntries.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {lang === 'hi'
                  ? 'अभी तक कोई वीटो एंट्री दर्ज नहीं की गई है।'
                  : 'No Veto Entries posted yet. Entries submitted above appear here with full Admin audit details.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-4 text-left font-semibold">Challan / Date</th>
                      <th className="py-2.5 px-3 text-left font-semibold">Party</th>
                      <th className="py-2.5 px-3 text-left font-semibold">Type / Spec</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Net (kg)</th>
                      <th className="py-2.5 px-3 text-left font-semibold">Veto Reason</th>
                      <th className="py-2.5 px-4 text-right font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {vetoEntries.map((ent) => (
                      <tr key={ent.id}>
                        <td className="py-2.5 px-4 font-mono text-slate-800 whitespace-nowrap">
                          <div className="font-semibold">{ent.challanNo}</div>
                          {ent.lotNo && (
                            <div className="text-[11px] font-semibold text-[#1D4ED8]">{ent.lotNo}</div>
                          )}
                          <div className="text-[11px] text-slate-500">{ent.entryDate}</div>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900">{ent.partyName}</td>
                        <td className="py-2.5 px-3 text-slate-700">
                          <div className="font-semibold uppercase text-[11px] text-slate-900">
                            {ent.entryType} · {ent.productName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                            Poly: {formatIndianNumber(ent.polyWeightKg, 2)} kg · Cot: {formatIndianNumber(ent.cottonWeightKg, 2)} kg
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {formatIndianNumber(ent.netWeightKg, 2)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          <span className="font-medium">{ent.vetoReason || 'Admin Veto Override'}</span>
                          {ent.notes && <div className="text-[11px] text-slate-500">{ent.notes}</div>}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold uppercase bg-red-100 text-red-700 border border-red-300 rounded">
                            VETO · APPROVED
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Veto Hide Party Modal (with Live All Delivery Done Check) */}
      {vetoModalParty &&
        modalHideCheck &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Veto Hide Party ${vetoModalParty.name}`}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          >
            <div className="w-full max-w-md bg-white border border-red-200 rounded-lg p-6 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2 text-red-700">
                  <ShieldAlert className="w-5 h-5 shrink-0" />
                  <h3 className="text-base font-bold">
                    {lang === 'hi'
                      ? 'वीटो पावर — पार्टी हाइड'
                      : 'Veto Power — Hide Party'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setVetoModalParty(null);
                    setAllDeliveryConfirmed(false);
                  }}
                  aria-label="Close veto hide modal"
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs text-slate-700">
                {lang === 'hi' ? (
                  <>
                    पार्टी: <strong className="text-slate-900">{vetoModalParty.name}</strong>
                  </>
                ) : (
                  <>
                    Party: <strong className="text-slate-900">{vetoModalParty.name}</strong>
                  </>
                )}
              </div>

              {/* 4-Point Live All Delivery Done Check */}
              <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-2 text-xs">
                <div className="font-semibold text-slate-800 uppercase tracking-wide text-[11px]">
                  {lang === 'hi' ? 'ऑल डिलीवरी डन जाँच स्थिति' : 'All Delivery Done Check'}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-slate-700">
                    {modalHideCheck.polySettled ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    )}
                    <span>{lang === 'hi' ? 'पॉलिएस्टर स्टॉक = 0.00 kg' : 'Polyester Stock = 0.00 kg'}</span>
                  </span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      modalHideCheck.polySettled ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {formatIndianNumber(modalHideCheck.balancePolyKg, 2)} kg
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-slate-700">
                    {modalHideCheck.cottonSettled ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    )}
                    <span>{lang === 'hi' ? 'कॉटन स्टॉक = 0.00 kg' : 'Cotton Stock = 0.00 kg'}</span>
                  </span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      modalHideCheck.cottonSettled ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {formatIndianNumber(modalHideCheck.balanceCottonKg, 2)} kg
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-slate-700">
                    {modalHideCheck.totalSettled ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    )}
                    <span>{lang === 'hi' ? 'कुल शेष स्टॉक = 0.00 kg' : 'Total Balance Stock = 0.00 kg'}</span>
                  </span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      modalHideCheck.totalSettled ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {formatIndianNumber(modalHideCheck.balanceTotalKg, 2)} kg
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-slate-700">
                    {modalHideCheck.noPendingEntries ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    )}
                    <span>{lang === 'hi' ? 'लंबित स्वीकृति एंट्री = 0' : 'Pending Approval Entries = 0'}</span>
                  </span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      modalHideCheck.noPendingEntries ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {modalHideCheck.pendingCount}
                  </span>
                </div>
              </div>

              {modalHideCheck.allDeliveryDone ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-md px-3.5 py-2.5 text-xs text-emerald-900 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'hi'
                      ? `सभी डिलीवरी पूर्ण हैं। वीटो हाइड के बाद ${vetoModalParty.name} आवक/जावक, मिलान शीट, स्वीकृति व बारकोड से छिप जाएगी। डैशबोर्ड और बिलिंग हमेशा वास्तविक डेटा दिखाते रहेंगे।`
                      : `All Delivery Done check passed. After Veto Hide, ${vetoModalParty.name} will be hidden from Inward / Outward, Reconciliation, Approvals, and Barcode. Dashboard & Billing remain unaffected and show actual data.`}
                  </span>
                </div>
              ) : (
                <div className="bg-amber-50 border border-amber-300 rounded-md px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'hi'
                      ? `डिलीवरी अभी शेष है, फिर भी एडमिन वीटो पावर से ${vetoModalParty.name} को आवक/जावक, मिलान शीट, स्वीकृति व बारकोड से छिपाया जा सकता है। डैशबोर्ड और बिलिंग पर वीटो का असर नहीं होगा और वे वास्तविक डेटा दिखाएँगे।`
                      : `Deliveries are still pending, but Admin Veto Power hides ${vetoModalParty.name} from Inward / Outward, Reconciliation, Approvals, and Barcode. Dashboard & Billing are not affected and continue showing actual data.`}
                  </span>
                </div>
              )}

              <label
                htmlFor="confirm-all-delivery-done"
                className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-md cursor-pointer select-none"
              >
                <input
                  id="confirm-all-delivery-done"
                  type="checkbox"
                  checked={allDeliveryConfirmed}
                  onChange={(e) => setAllDeliveryConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-red-700 focus:ring-red-600"
                />
                <span className="text-xs font-semibold text-slate-800 leading-snug">
                  {modalHideCheck.allDeliveryDone
                    ? lang === 'hi'
                      ? `सभी डिलीवरी पूर्ण जाँची गई — वीटो पावर से ${vetoModalParty.name} को संचालन व मिलान शीट से छिपाएँ।`
                      : `All Delivery Done checked — apply Veto Hide to hide ${vetoModalParty.name} from Operations & Reconciliation.`
                    : lang === 'hi'
                    ? `मैं एडमिन वीटो पावर का उपयोग करके ${vetoModalParty.name} को संचालन व मिलान शीट से छिपाने की पुष्टि करता/करती हूँ।`
                    : `I confirm using Admin Veto Power to hide ${vetoModalParty.name} from Operations & Reconciliation.`}
                </span>
              </label>

              <div>
                <label htmlFor="veto-hide-reason" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'vetoReasonLabel')} ({lang === 'hi' ? 'वैकल्पिक' : 'Optional'})
                </label>
                <input
                  id="veto-hide-reason"
                  type="text"
                  maxLength={240}
                  value={vetoModalReason}
                  onChange={(e) => setVetoModalReason(e.target.value)}
                  placeholder={lang === 'hi' ? 'जैसे: एडमिन वीटो होल्ड / खाता बंद' : 'e.g. Admin Veto hold / Account closed'}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setVetoModalParty(null);
                    setAllDeliveryConfirmed(false);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  disabled={!allDeliveryConfirmed}
                  onClick={() => {
                    onTogglePartyVeto(vetoModalParty.id, true, vetoModalReason.trim() || undefined);
                    setVetoModalParty(null);
                    setVetoModalReason('');
                    setAllDeliveryConfirmed(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>{lang === 'hi' ? 'वीटो हाइड लागू करें' : 'Confirm Veto Hide'}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Permanent Entry Deletion Confirmation Modal */}
      {entryToDelete &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Confirm delete entry ${entryToDelete.challanNo}`}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          >
            <div className="w-full max-w-md bg-white border border-red-200 rounded-lg p-6 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2 text-red-700">
                  <Trash2 className="w-5 h-5 shrink-0" />
                  <h3 className="text-base font-bold">{t(lang, 'confirmDeleteEntryTitle')}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEntryToDelete(null)}
                  aria-label="Close delete entry modal"
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-md divide-y divide-slate-200 text-xs">
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{t(lang, 'challanNo')}</span>
                  <span className="font-mono font-bold text-slate-900">{entryToDelete.challanNo}</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{t(lang, 'entryDate')}</span>
                  <span className="font-mono text-slate-800">{entryToDelete.entryDate}</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{t(lang, 'partyNameLabel')}</span>
                  <span className="font-semibold text-slate-900 text-right">{entryToDelete.partyName}</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{t(lang, 'itemTypeLabel')}</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {entryToDelete.entryType.toUpperCase()} · {entryToDelete.productName}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{t(lang, 'weightLabel')}</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {formatIndianNumber(entryToDelete.netWeightKg, 2)} kg
                  </span>
                </div>
              </div>

              <p className="text-xs text-red-700 font-medium leading-relaxed">
                {lang === 'hi'
                  ? 'यह एंट्री स्थायी रूप से हट जाएगी और पार्टी का स्टॉक, मिलान शीट व स्वीकृति तुरंत अपडेट हो जाएगी।'
                  : 'This entry will be permanently deleted and party stock, reconciliation, and approvals will recalculate immediately.'}
              </p>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEntryToDelete(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  data-testid="confirm-control-veto-delete-entry"
                  onClick={() => {
                    onDeleteEntry(entryToDelete.id);
                    setEntryToDelete(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t(lang, 'confirmDeleteEntryBtn')}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Permanent Expenditure Veto Deletion Confirmation Modal */}
      {expToDelete &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Confirm veto delete expenditure ${expToDelete.category}`}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          >
            <div className="w-full max-w-md bg-white border border-red-200 rounded-lg p-6 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2 text-red-700">
                  <Trash2 className="w-5 h-5 shrink-0" />
                  <h3 className="text-base font-bold">
                    {lang === 'hi'
                      ? 'एडमिन वीटो व्यय हटाने की पुष्टि करें'
                      : 'Confirm Admin Veto Delete Expenditure'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setExpToDelete(null)}
                  aria-label="Close delete expenditure modal"
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-md divide-y divide-slate-200 text-xs">
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{lang === 'hi' ? 'श्रेणी' : 'Category'}</span>
                  <span className="font-semibold text-slate-900">{expToDelete.category}</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{lang === 'hi' ? 'विवरण' : 'Description'}</span>
                  <span className="text-slate-800 text-right">{expToDelete.description}</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{lang === 'hi' ? 'दिनांक' : 'Date'}</span>
                  <span className="font-mono text-slate-800">{expToDelete.expenseDate}</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{lang === 'hi' ? 'राशि' : 'Amount'}</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {formatCurrencyInr(expToDelete.amountInr)}
                  </span>
                </div>
              </div>

              <p className="text-xs text-red-700 font-medium leading-relaxed">
                {lang === 'hi'
                  ? 'यह व्यय स्वीकृति कतार को बायपास कर स्थायी रूप से हट जाएगा।'
                  : 'This expenditure will be permanently removed immediately, bypassing the Approvals queue.'}
              </p>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExpToDelete(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  data-testid="confirm-control-veto-delete-exp"
                  onClick={() => {
                    onVetoDeleteExpenditure(expToDelete.id);
                    setExpToDelete(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t(lang, 'confirmDeleteEntryBtn')}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Permanent Machine Veto Deletion Confirmation Modal */}
      {machineToDelete &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Confirm veto delete machine ${machineToDelete.code}`}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          >
            <div className="w-full max-w-md bg-white border border-red-200 rounded-lg p-6 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2 text-red-700">
                  <Trash2 className="w-5 h-5 shrink-0" />
                  <h3 className="text-base font-bold">
                    {lang === 'hi'
                      ? 'एडमिन वीटो मशीन हटाने की पुष्टि करें'
                      : 'Confirm Admin Veto Delete Machine'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setMachineToDelete(null)}
                  aria-label="Close delete machine modal"
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-md divide-y divide-slate-200 text-xs">
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{lang === 'hi' ? 'मशीन कोड' : 'Machine Code'}</span>
                  <span className="font-mono font-bold text-slate-900">{machineToDelete.code}</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{lang === 'hi' ? 'नाम / प्रकार' : 'Name / Type'}</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {machineToDelete.name} · {MACHINE_TYPE_CATALOG[machineToDelete.machineType].label}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{lang === 'hi' ? 'असाइन पार्टी' : 'Assigned Party'}</span>
                  <span className="text-slate-800 text-right">
                    {machineToDelete.assignedPartyName || 'Unassigned'}
                  </span>
                </div>
              </div>

              <p className="text-xs text-red-700 font-medium leading-relaxed">
                {lang === 'hi'
                  ? 'यह मशीन स्वीकृति कतार को बायपास कर स्थायी रूप से हट जाएगी और उत्पादन पूर्वानुमान तुरंत अपडेट होगा।'
                  : 'This machine will be permanently removed immediately, bypassing Approvals, and party production forecasts will recalculate.'}
              </p>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMachineToDelete(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  data-testid="confirm-control-veto-delete-machine"
                  onClick={() => {
                    onVetoDeleteMachine(machineToDelete.id);
                    setMachineToDelete(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t(lang, 'confirmDeleteEntryBtn')}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Confirm Veto Delete Monthly Bill Modal (from Veto Delete tab) */}
      {billToDeleteFromTab &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Confirm veto delete bill ${billToDeleteFromTab.billNo}`}
          >
            <div className="bg-white border border-red-200 rounded-lg max-w-md w-full p-5 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-red-700">
                  <ShieldAlert className="w-5 h-5" />
                  <h3 className="text-sm font-bold">{t(lang, 'confirmDeleteEntryTitle')}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setBillToDeleteFromTab(null)}
                  aria-label="Close delete bill confirmation"
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-md p-3 text-xs space-y-1">
                <div className="font-mono font-bold text-slate-900">
                  {billToDeleteFromTab.billNo} · {billToDeleteFromTab.billingMonth}
                </div>
                <div className="text-slate-700">{billToDeleteFromTab.partyName}</div>
                <div className="font-mono font-semibold text-slate-900">
                  {formatCurrencyInr(billToDeleteFromTab.totalAmountInr)} ({billToDeleteFromTab.paymentStatus.toUpperCase()})
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBillToDeleteFromTab(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  data-testid="confirm-control-veto-delete-bill"
                  onClick={() => {
                    onVetoDeleteBill(billToDeleteFromTab.id);
                    setBillToDeleteFromTab(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t(lang, 'confirmDeleteEntryBtn')}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Veto Entry Created Confirmation Popup */}
      {vetoCreatedPopup &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t(lang, 'entryCreatedTitle')}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          >
            <div className="w-full max-w-md bg-white border border-emerald-200 rounded-lg p-6 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2 text-emerald-700">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <h3 className="text-base font-bold">
                    {lang === 'hi' ? 'वीटो एंट्री सफलतापूर्वक दर्ज हुई' : 'Veto Entry Created & Approved'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setVetoCreatedPopup(null)}
                  aria-label="Close confirmation dialog"
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-md divide-y divide-slate-200 text-xs">
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{t(lang, 'challanNo')}</span>
                  <span className="font-mono font-bold text-slate-900">{vetoCreatedPopup.challanNo}</span>
                </div>
                {vetoCreatedPopup.lotNo && (
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-slate-500 font-medium">{t(lang, 'lotNoLabel')}</span>
                    <span className="font-mono font-bold text-[#1D4ED8]">{vetoCreatedPopup.lotNo}</span>
                  </div>
                )}
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{t(lang, 'partyNameLabel')}</span>
                  <span className="font-semibold text-slate-900 text-right">{vetoCreatedPopup.partyName}</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{t(lang, 'itemTypeLabel')}</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {vetoCreatedPopup.entryType.toUpperCase()} · {vetoCreatedPopup.productName}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{t(lang, 'weightLabel')}</span>
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                    {formatIndianNumber(vetoCreatedPopup.netWeightKg, 2)} kg (
                    {formatPackageLabel(
                      vetoCreatedPopup.bagsCount,
                      vetoCreatedPopup.materialType,
                      vetoCreatedPopup.packageUnit,
                      lang
                    )}
                    )
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 font-medium">{t(lang, 'vetoReasonLabel')}</span>
                  <span className="font-semibold text-red-700 text-right">{vetoCreatedPopup.vetoReason}</span>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setVetoCreatedPopup(null)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
                >
                  {t(lang, 'dismissError')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Party Details View & Edit Modal */}
      {detailPartyRow &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${t(lang, 'partyDetailsTitle')} — ${detailPartyRow.party.name}`}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 overflow-y-auto"
          >
            <div className="w-full max-w-xl bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden my-auto">
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 truncate">
                      {isEditingParty
                        ? lang === 'hi'
                          ? 'पार्टी विवरण संपादित करें'
                          : 'Edit Party Details'
                        : detailPartyRow.party.name}
                    </h3>
                    {detailPartyRow.party.vetoHidden ? (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-red-100 text-red-700 border border-red-300 rounded">
                        {t(lang, 'vetoHiddenBadge')}
                      </span>
                    ) : detailPartyRow.hideCheck.allDeliveryDone ? (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 border border-emerald-300 rounded">
                        {t(lang, 'allDeliveryDoneBadge')}
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-blue-50 text-[#1D4ED8] border border-blue-200 rounded">
                        {t(lang, 'activeClientBadge')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t(lang, 'partyDetailsTitle')}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!isEditingParty && (
                    <button
                      type="button"
                      onClick={() => openPartyDetailsModal(detailPartyRow.party, true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-blue-800"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{t(lang, 'editPartyDetailsBtn')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDetailPartyId(null);
                      setIsEditingParty(false);
                    }}
                    aria-label="Close party details modal"
                    className="p-1.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              {isEditingParty ? (
                <form noValidate onSubmit={handleSavePartyEdit} className="p-6 space-y-4">
                  {editPartyError && (
                    <div className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-md px-3.5 py-2.5">
                      {editPartyError}
                    </div>
                  )}

                  <div>
                    <label htmlFor="edit-party-name" className="block text-xs font-semibold text-slate-700 mb-1">
                      {t(lang, 'partyNameLabel')} *
                    </label>
                    <input
                      id="edit-party-name"
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="edit-party-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                        {t(lang, 'partyPhoneLabel')}
                      </label>
                      <input
                        id="edit-party-phone"
                        type="tel"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-party-city" className="block text-xs font-semibold text-slate-700 mb-1">
                        {t(lang, 'partyCityLabel')}
                      </label>
                      <input
                        id="edit-party-city"
                        type="text"
                        value={editCity}
                        onChange={(e) => setEditCity(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="edit-party-gstin" className="block text-xs font-semibold text-slate-700 mb-1">
                        {t(lang, 'partyGstinLabel')}
                      </label>
                      <input
                        id="edit-party-gstin"
                        type="text"
                        maxLength={20}
                        value={editGstin}
                        onChange={(e) => setEditGstin(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-party-credit" className="block text-xs font-semibold text-slate-700 mb-1">
                        {t(lang, 'creditDaysLabel')}
                      </label>
                      <input
                        id="edit-party-credit"
                        type="number"
                        min={0}
                        max={365}
                        value={editCreditDays}
                        onChange={(e) => setEditCreditDays(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-md px-3.5 py-2.5 text-[11px] text-slate-600">
                    {lang === 'hi'
                      ? 'प्रारंभिक व क्लोजिंग स्टॉक स्वीकृत एंट्रियों से स्वतः गणना किए जाते हैं।'
                      : 'Opening and Closing stock are calculated automatically from approved entries based on the Reconciliation date window.'}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingParty(false);
                        setEditPartyError('');
                      }}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      {t(lang, 'cancel')}
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-blue-800"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t(lang, 'saveChangesBtn')}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
                  {/* Live Stock Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
                    <div className="bg-blue-50/60 border border-blue-100 rounded-md px-3 py-2.5 sm:p-3 flex items-center justify-between sm:block">
                      <div className="text-[11px] font-medium text-slate-600">{t(lang, 'colPolyStock')}</div>
                      <div className="sm:mt-1 text-sm sm:text-base font-bold font-mono text-[#1D4ED8] tabular-nums whitespace-nowrap">
                        {formatIndianNumber(detailPartyRow.completion.balancePolyKg, 2)} kg
                      </div>
                    </div>
                    <div className="bg-teal-50/60 border border-teal-100 rounded-md px-3 py-2.5 sm:p-3 flex items-center justify-between sm:block">
                      <div className="text-[11px] font-medium text-slate-600">{t(lang, 'colCottonStock')}</div>
                      <div className="sm:mt-1 text-sm sm:text-base font-bold font-mono text-[#0F766E] tabular-nums whitespace-nowrap">
                        {formatIndianNumber(detailPartyRow.completion.balanceCottonKg, 2)} kg
                      </div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2.5 sm:p-3 flex items-center justify-between sm:block">
                      <div className="text-[11px] font-medium text-slate-600">{t(lang, 'colBalance')}</div>
                      <div className="sm:mt-1 text-sm sm:text-base font-bold font-mono text-slate-900 tabular-nums whitespace-nowrap">
                        {formatIndianNumber(detailPartyRow.completion.balanceTotalKg, 2)} kg
                      </div>
                    </div>
                  </div>

                  {/* Party Profile Record */}
                  <div className="bg-slate-50 border border-slate-200 rounded-md divide-y divide-slate-200 text-xs">
                    <div className="px-4 py-2.5 grid grid-cols-2 gap-3">
                      <span className="text-slate-500 font-medium">{t(lang, 'partyNameLabel')}</span>
                      <span className="font-semibold text-slate-900 text-right">{detailPartyRow.party.name}</span>
                    </div>
                    <div className="px-4 py-2.5 grid grid-cols-2 gap-3">
                      <span className="text-slate-500 font-medium">{t(lang, 'partyPhoneLabel')}</span>
                      <span className="font-mono text-slate-900 text-right">
                        {detailPartyRow.party.phone || '—'}
                      </span>
                    </div>
                    <div className="px-4 py-2.5 grid grid-cols-2 gap-3">
                      <span className="text-slate-500 font-medium">{t(lang, 'partyCityLabel')}</span>
                      <span className="text-slate-900 text-right">{detailPartyRow.party.city || '—'}</span>
                    </div>
                    <div className="px-4 py-2.5 grid grid-cols-2 gap-3">
                      <span className="text-slate-500 font-medium">{t(lang, 'partyGstinLabel')}</span>
                      <span className="font-mono text-slate-900 text-right">
                        {detailPartyRow.party.gstin || '—'}
                      </span>
                    </div>
                    <div className="px-4 py-2.5 grid grid-cols-2 gap-3">
                      <span className="text-slate-500 font-medium">{t(lang, 'creditDaysLabel')}</span>
                      <span className="font-mono text-slate-900 text-right">
                        {detailPartyRow.party.creditDays} {t(lang, 'daysUnit')}
                      </span>
                    </div>
                    {detailPartyRow.party.vetoHidden && (
                      <div className="px-4 py-2.5 grid grid-cols-2 gap-3 bg-red-50/60">
                        <span className="text-red-700 font-semibold">{t(lang, 'vetoReasonLabel')}</span>
                        <span className="text-red-800 text-right">
                          {detailPartyRow.party.vetoReason || 'Admin Veto Hide'}
                          {detailPartyRow.party.vetoHiddenAt ? ` (${detailPartyRow.party.vetoHiddenAt})` : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Recent Entries for Party */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900">
                        {lang === 'hi' ? 'हालिया एंट्री रिकॉर्ड' : 'Recent Entries'} ({detailPartyRow.entryCount}{' '}
                        {lang === 'hi' ? 'स्वीकृत' : 'approved'}
                        {detailPartyRow.hideCheck.pendingCount > 0
                          ? ` · ${detailPartyRow.hideCheck.pendingCount} ${lang === 'hi' ? 'लंबित' : 'pending'}`
                          : ''}
                        )
                      </span>
                    </div>
                    {detailPartyRecentEntries.length === 0 ? (
                      <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-md p-3 text-center">
                        {lang === 'hi' ? 'अभी तक कोई एंट्री दर्ज नहीं है।' : 'No entries recorded for this party yet.'}
                      </div>
                    ) : (
                      <div className="border border-slate-200 rounded-md overflow-x-auto">
                        <table className="w-full min-w-[420px] text-[11px] border-collapse">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                              <th className="py-2 px-3 text-left font-semibold">Challan / Date</th>
                              <th className="py-2 px-2 text-left font-semibold">Type / Spec</th>
                              <th className="py-2 px-3 text-right font-semibold">Net (kg)</th>
                              <th className="py-2 px-3 text-right font-semibold">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {detailPartyRecentEntries.map((ent) => (
                              <tr key={ent.id}>
                                <td className="py-2 px-3 font-mono text-slate-800 whitespace-nowrap">
                                  {ent.challanNo} · {ent.entryDate}
                                </td>
                                <td className="py-2 px-2 text-slate-700">
                                  <span className="uppercase font-semibold">{ent.entryType}</span> · {ent.productName}
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                                  {formatIndianNumber(ent.netWeightKg, 2)}
                                </td>
                                <td className="py-2 px-3 text-right font-semibold uppercase">
                                  <span
                                    className={
                                      ent.status === 'approved'
                                        ? 'text-emerald-700'
                                        : ent.status === 'pending'
                                        ? 'text-amber-700'
                                        : 'text-rose-700'
                                    }
                                  >
                                    {ent.status}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDetailPartyId(null);
                        setIsEditingParty(false);
                      }}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      {t(lang, 'dismissError')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
