import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Download,
  IndianRupee,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BilledByParty,
  Language,
  MonthlyBill,
  Party,
  PaymentStatus,
} from '../types/textile';
import { t } from '../i18n/translations';
import {
  buildBilledByPartyOptions,
  calculateMonthlyBillTotals,
  DEFAULT_BILLED_BY_PARTY_NAME,
  FIXED_BILLING_GST_PCT,
  formatCurrencyInr,
  formatIndianNumber,
  resolveBilledByPartyName,
  round2,
  type BilledByPartyDraft,
  type VetoBillLineInput,
  type VetoBillPaymentAction,
} from '../utils/yarnMath';
import { exportBillInvoicePdf } from '../utils/exportReports';
import { PartySelector } from './PartySelector';
import { BilledByPartyModal } from './BilledByPartyModal';

interface VetoBillingPanelProps {
  parties: Party[];
  billedByParties: BilledByParty[];
  bills: MonthlyBill[];
  todayIso: string;
  lang: Language;
  onShowError: (title: string, message: string, details?: string) => void;
  onAddBilledByParty: (
    draft: BilledByPartyDraft
  ) => { ok: boolean; party?: BilledByParty; error?: string };
  onDeleteBilledByParty: (partyId: string) => { ok: boolean; deletedName?: string; error?: string };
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
}

interface EditableLineRow {
  id: string;
  qualityName: string;
  dispatchKg: string;
  ratePerKg: string;
  challanNos?: string[];
}

function addDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(ms)) return isoDate;
  return new Date(ms + Math.max(0, Math.round(days)) * 86400000).toISOString().slice(0, 10);
}

type BillListFilter = 'all' | 'pending' | 'partial' | 'paid' | 'veto';

export const VetoBillingPanel: React.FC<VetoBillingPanelProps> = ({
  parties,
  billedByParties,
  bills,
  todayIso,
  lang,
  onShowError,
  onAddBilledByParty,
  onDeleteBilledByParty,
  onCreateVetoBill,
  onVetoEditBill,
  onVetoOverrideBillPayment,
  onVetoDeleteBill,
}) => {
  const defaultMonth = todayIso.slice(0, 7);
  const vetoBillsCount = useMemo(() => bills.filter((b) => b.isVetoBill).length, [bills]);

  // --- Create Direct Veto Bill Form state ---
  const [partyId, setPartyId] = useState<string>(parties[0]?.id ?? '');
  const [billedBySelection, setBilledBySelection] = useState<string>(DEFAULT_BILLED_BY_PARTY_NAME);
  const [manageBilledByOpen, setManageBilledByOpen] = useState<boolean>(false);
  const [billingMonth, setBillingMonth] = useState<string>(defaultMonth);
  const [billNo, setBillNo] = useState<string>(
    () => `VETO-STX-${defaultMonth.replace('-', '').slice(2)}-${String(101 + bills.filter((b) => b.isVetoBill).length)}`
  );
  const [issueDate, setIssueDate] = useState<string>(todayIso);
  const [dueDate, setDueDate] = useState<string>(() => addDaysIso(todayIso, parties[0]?.creditDays ?? 30));
  const [lines, setLines] = useState<EditableLineRow[]>([
    { id: 'line-1', qualityName: '40s / 150D', dispatchKg: '500', ratePerKg: '65' },
  ]);
  const [initialPaymentStatus, setInitialPaymentStatus] = useState<PaymentStatus>('pending');
  const [initialPaidAmount, setInitialPaidAmount] = useState<string>('');
  const [paymentNote, setPaymentNote] = useState<string>('');
  const [vetoReason, setVetoReason] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [createdBanner, setCreatedBanner] = useState<string>('');

  // --- Ledger filter & search state ---
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<BillListFilter>('all');

  // --- Modals state ---
  const [paymentModalBill, setPaymentModalBill] = useState<MonthlyBill | null>(null);
  const [paymentAction, setPaymentAction] = useState<VetoBillPaymentAction>('mark_paid');
  const [paymentPartialAmt, setPaymentPartialAmt] = useState<string>('');
  const [paymentModalNote, setPaymentModalNote] = useState<string>('');
  const [paymentModalReason, setPaymentModalReason] = useState<string>('');

  const [editModalBill, setEditModalBill] = useState<MonthlyBill | null>(null);
  const [editBilledBySelection, setEditBilledBySelection] = useState<string>(
    DEFAULT_BILLED_BY_PARTY_NAME
  );
  const [editLines, setEditLines] = useState<EditableLineRow[]>([]);
  const [editIssueDate, setEditIssueDate] = useState<string>('');
  const [editDueDate, setEditDueDate] = useState<string>('');
  const [editReason, setEditReason] = useState<string>('');

  const [billToDelete, setBillToDelete] = useState<MonthlyBill | null>(null);

  const partyMap = useMemo(() => new Map(parties.map((p) => [p.id, p])), [parties]);
  const billedByOptions = useMemo(
    () => buildBilledByPartyOptions(parties, bills, billedByParties),
    [parties, bills, billedByParties]
  );
  const validBilledByOptionSet = useMemo(() => {
    return new Set([
      billedByOptions.defaultName.toLowerCase(),
      ...billedByOptions.savedCustomNames.map((n) => n.toLowerCase()),
    ]);
  }, [billedByOptions]);

  useEffect(() => {
    if (!validBilledByOptionSet.has(billedBySelection.toLowerCase())) {
      setBilledBySelection(DEFAULT_BILLED_BY_PARTY_NAME);
    }
  }, [billedBySelection, validBilledByOptionSet]);

  useEffect(() => {
    if (!parties.some((p) => p.id === partyId)) {
      setPartyId(parties[0]?.id ?? '');
    }
  }, [parties, partyId]);

  const handleSelectParty = (nextPartyId: string) => {
    setPartyId(nextPartyId);
    const p = partyMap.get(nextPartyId);
    if (p) {
      setDueDate(addDaysIso(issueDate, p.creditDays ?? 30));
    }
  };

  const handleBillingMonthChange = (nextMonth: string) => {
    setBillingMonth(nextMonth);
    if (/^\d{4}-\d{2}$/.test(nextMonth) && billNo.startsWith('VETO-STX-')) {
      setBillNo(`VETO-STX-${nextMonth.replace('-', '').slice(2)}-${String(101 + vetoBillsCount)}`);
    }
  };

  const formPreviewTotals = useMemo(() => {
    const normalized = lines.map((l) => {
      const kg = Math.max(0, Number(l.dispatchKg) || 0);
      const rate = Math.max(0, Number(l.ratePerKg) || 0);
      return {
        qualityName: l.qualityName.trim() || 'Combined Yarn',
        dispatchKg: kg,
        ratePerKg: rate,
        amountInr: round2(kg * rate),
      };
    });
    return calculateMonthlyBillTotals(normalized);
  }, [lines]);

  const editPreviewTotals = useMemo(() => {
    const normalized = editLines.map((l) => {
      const kg = Math.max(0, Number(l.dispatchKg) || 0);
      const rate = Math.max(0, Number(l.ratePerKg) || 0);
      return {
        qualityName: l.qualityName.trim() || 'Combined Yarn',
        dispatchKg: kg,
        ratePerKg: rate,
        amountInr: round2(kg * rate),
      };
    });
    return calculateMonthlyBillTotals(normalized);
  }, [editLines]);

  const kpis = useMemo(() => {
    let totalBilledInr = 0;
    let totalPaidInr = 0;
    let totalOutstandingInr = 0;
    let pendingCount = 0;
    for (const b of bills) {
      totalBilledInr += b.totalAmountInr;
      totalPaidInr += b.paidAmountInr;
      const out = Math.max(0, b.totalAmountInr - b.paidAmountInr);
      totalOutstandingInr += out;
      if (b.paymentStatus !== 'paid') pendingCount += 1;
    }
    return {
      totalBills: bills.length,
      vetoBills: vetoBillsCount,
      pendingCount,
      totalBilledInr: round2(totalBilledInr),
      totalPaidInr: round2(totalPaidInr),
      totalOutstandingInr: round2(totalOutstandingInr),
    };
  }, [bills, vetoBillsCount]);

  const filteredBills = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...bills]
      .filter((b) => {
        if (statusFilter === 'veto' && !b.isVetoBill) return false;
        if (statusFilter !== 'all' && statusFilter !== 'veto' && b.paymentStatus !== statusFilter) return false;
        if (!q) return true;
        return (
          b.billNo.toLowerCase().includes(q) ||
          b.partyName.toLowerCase().includes(q) ||
          resolveBilledByPartyName(b.billedByPartyName).toLowerCase().includes(q) ||
          b.billingMonth.includes(q) ||
          (b.vetoReason ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.billNo.localeCompare(a.billNo));
  }, [bills, searchTerm, statusFilter]);

  const handleAddLine = () => {
    if (lines.length >= 25) return;
    setLines((prev) => [
      ...prev,
      { id: `line-${Date.now()}-${prev.length + 1}`, qualityName: '', dispatchKg: '', ratePerKg: '' },
    ]);
  };

  const handleUpdateLine = (id: string, field: 'qualityName' | 'dispatchKg' | 'ratePerKg', val: string) => {
    setLines((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: val } : row)));
  };

  const handleRemoveLine = (id: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((row) => row.id !== id) : prev));
  };

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setCreatedBanner('');

    if (!partyId) {
      const msg = lang === 'hi' ? 'कृपया पार्टी चुनें।' : 'Please select a party.';
      setFormError(msg);
      onShowError(t(lang, 'errorPopupTitle'), msg);
      return;
    }
    const cleanBillNo = billNo.trim();
    if (cleanBillNo.length < 3) {
      const msg = lang === 'hi' ? 'बिल नंबर कम से कम 3 अक्षरों का होना चाहिए।' : 'Bill number must be at least 3 characters.';
      setFormError(msg);
      onShowError(t(lang, 'errorPopupTitle'), msg);
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(billingMonth)) {
      const msg = lang === 'hi' ? 'कृपया सही बिलिंग माह चुनें (YYYY-MM)।' : 'Please select a valid billing month (YYYY-MM).';
      setFormError(msg);
      onShowError(t(lang, 'errorPopupTitle'), msg);
      return;
    }

    const parsedItems: VetoBillLineInput[] = lines
      .map((l) => ({
        qualityName: l.qualityName.trim() || 'Combined Yarn',
        dispatchKg: round2(Math.max(0, Number(l.dispatchKg) || 0)),
        ratePerKg: round2(Math.max(0, Number(l.ratePerKg) || 0)),
      }))
      .filter((l) => l.dispatchKg > 0 && l.ratePerKg > 0);

    if (parsedItems.length === 0) {
      const msg =
        lang === 'hi'
          ? 'कृपया कम से कम एक क्वालिटी पंक्ति में वजन (kg) और दर (₹/kg) दर्ज करें।'
          : 'Enter weight (kg) and rate (₹/kg) greater than 0 for at least one quality line.';
      setFormError(msg);
      onShowError(t(lang, 'errorPopupTitle'), msg);
      return;
    }

    if (initialPaymentStatus === 'partial') {
      const partialNum = Number(initialPaidAmount) || 0;
      if (partialNum <= 0 || partialNum >= formPreviewTotals.totalAmountInr) {
        const msg =
          lang === 'hi'
            ? 'आंशिक भुगतान राशि 0 से अधिक और कुल बिल राशि से कम होनी चाहिए।'
            : 'Partial paid amount must be greater than ₹0 and less than the bill grand total.';
        setFormError(msg);
        onShowError(t(lang, 'errorPopupTitle'), msg);
        return;
      }
    }

    const resolvedBilledBy = resolveBilledByPartyName(billedBySelection);

    const res = onCreateVetoBill({
      billNo: cleanBillNo,
      partyId,
      billedByPartyName: resolvedBilledBy,
      billingMonth,
      issueDate,
      dueDate,
      lineItems: parsedItems,
      initialPaymentStatus,
      initialPaidAmountInr: initialPaymentStatus === 'partial' ? Number(initialPaidAmount) || 0 : undefined,
      paymentNote: paymentNote.trim() || undefined,
      vetoReason:
        vetoReason.trim() ||
        (lang === 'hi' ? 'एडमिन वीटो बिलिंग अधिकार द्वारा जारी' : 'Issued under Admin Veto Billing authority'),
    });

    if (!res.ok) {
      const errMsg = res.error || 'Could not create Veto bill.';
      setFormError(errMsg);
      onShowError(t(lang, 'errorPopupTitle'), errMsg);
      return;
    }

    setCreatedBanner(
      lang === 'hi'
        ? `वीटो बिल ${res.billNo} (${resolvedBilledBy}) सफलतापूर्वक जारी किया गया।`
        : `Veto bill ${res.billNo} (Billed by ${resolvedBilledBy}) created directly under Admin Veto authority.`
    );
    setBillNo(`VETO-STX-${billingMonth.replace('-', '').slice(2)}-${String(102 + vetoBillsCount)}`);
    setLines([{ id: `line-${Date.now()}`, qualityName: '40s / 150D', dispatchKg: '', ratePerKg: '' }]);
    setInitialPaymentStatus('pending');
    setInitialPaidAmount('');
    setPaymentNote('');
    setVetoReason('');
  };

  const openPaymentModal = (bill: MonthlyBill) => {
    setPaymentModalBill(bill);
    setPaymentAction(bill.paymentStatus === 'paid' ? 'reopen_pending' : 'mark_paid');
    setPaymentPartialAmt(
      bill.paidAmountInr > 0 && bill.paidAmountInr < bill.totalAmountInr
        ? String(bill.paidAmountInr)
        : String(round2(bill.totalAmountInr / 2))
    );
    setPaymentModalNote(bill.paymentNote ?? '');
    setPaymentModalReason(bill.vetoReason ?? '');
  };

  const handleConfirmPaymentOverride = () => {
    if (!paymentModalBill) return;
    if (paymentAction === 'set_partial') {
      const amt = Number(paymentPartialAmt) || 0;
      if (amt <= 0 || amt >= paymentModalBill.totalAmountInr) {
        onShowError(
          t(lang, 'errorPopupTitle'),
          lang === 'hi'
            ? 'आंशिक भुगतान राशि 0 से अधिक और कुल राशि से कम होनी चाहिए।'
            : 'Partial amount must be greater than ₹0 and less than total bill amount.'
        );
        return;
      }
    }

    onVetoOverrideBillPayment(paymentModalBill.id, {
      action: paymentAction,
      partialAmountInr: paymentAction === 'set_partial' ? Number(paymentPartialAmt) || 0 : undefined,
      paymentNote: paymentModalNote.trim() || undefined,
      vetoReason:
        paymentModalReason.trim() ||
        (lang === 'hi' ? 'एडमिन वीटो भुगतान ओवरराइड' : 'Admin Veto Payment Override'),
    });
    setPaymentModalBill(null);
  };

  const openEditModal = (bill: MonthlyBill) => {
    setEditModalBill(bill);
    const seedLines: EditableLineRow[] =
      bill.lineItems && bill.lineItems.length > 0
        ? bill.lineItems.map((it, idx) => ({
            id: `edit-line-${idx}-${Date.now()}`,
            qualityName: it.qualityName,
            dispatchKg: String(it.dispatchKg),
            ratePerKg: String(it.ratePerKg),
            challanNos: it.challanNos,
          }))
        : [
            {
              id: `edit-line-0-${Date.now()}`,
              qualityName: 'Combined Yarn',
              dispatchKg: String(bill.totalDispatchKg),
              ratePerKg:
                bill.totalDispatchKg > 0 ? String(round2(bill.subtotalInr / bill.totalDispatchKg)) : '65',
            },
          ];
    setEditBilledBySelection(resolveBilledByPartyName(bill.billedByPartyName));
    setEditLines(seedLines);
    setEditIssueDate(bill.issueDate);
    setEditDueDate(bill.dueDate);
    setEditReason(bill.vetoReason ?? '');
  };

  const handleConfirmEditBill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModalBill) return;

    const parsed: VetoBillLineInput[] = editLines
      .map((l) => ({
        qualityName: l.qualityName.trim() || 'Combined Yarn',
        dispatchKg: round2(Math.max(0, Number(l.dispatchKg) || 0)),
        ratePerKg: round2(Math.max(0, Number(l.ratePerKg) || 0)),
        challanNos: l.challanNos,
      }))
      .filter((l) => l.dispatchKg > 0 && l.ratePerKg > 0);

    if (parsed.length === 0) {
      onShowError(
        t(lang, 'errorPopupTitle'),
        lang === 'hi'
          ? 'कृपया कम से कम एक मान्य क्वालिटी पंक्ति (वजन व दर > 0) दर्ज करें।'
          : 'Please enter at least one valid quality line with weight and rate > 0.'
      );
      return;
    }

    const nextBilledBy = resolveBilledByPartyName(editBilledBySelection);

    onVetoEditBill(editModalBill.id, {
      billedByPartyName: nextBilledBy,
      lineItems: parsed,
      issueDate: editIssueDate,
      dueDate: editDueDate,
      vetoReason:
        editReason.trim() ||
        (lang === 'hi' ? 'एडमिन वीटो बिल संशोधन' : 'Admin Veto Bill Revision'),
    });
    setEditModalBill(null);
  };

  return (
    <div className="space-y-5" data-testid="veto-billing-panel">
      {/* 4-Card Billing Veto KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">
            {lang === 'hi' ? 'कुल मासिक बिल' : 'Total Bills'}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono text-slate-900 tabular-nums" data-testid="veto-billing-total-count">
            {kpis.totalBills}
          </div>
          <div className="mt-0.5 text-[11px] font-medium text-red-700">
            {kpis.vetoBills} {lang === 'hi' ? 'वीटो बिल / ओवरराइड' : 'Veto issued / overridden'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">
            {lang === 'hi' ? 'कुल बिलिंग (5% GST सहित)' : 'Total Billed (Incl. 5% GST)'}
          </div>
          <div className="mt-1 text-xl font-bold font-mono text-slate-900 tabular-nums">
            {formatCurrencyInr(kpis.totalBilledInr)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {lang === 'hi' ? 'फिक्स 5% GST लागू' : 'Fixed 5% GST enforced'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">
            {lang === 'hi' ? 'प्राप्त भुगतान (Paid)' : 'Collected (Paid)'}
          </div>
          <div className="mt-1 text-xl font-bold font-mono text-emerald-700 tabular-nums">
            {formatCurrencyInr(kpis.totalPaidInr)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {bills.filter((b) => b.paymentStatus === 'paid').length} {lang === 'hi' ? 'पूर्ण भुगतान' : 'fully paid'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">
            {lang === 'hi' ? 'बकाया राशि (Outstanding)' : 'Outstanding Receivables'}
          </div>
          <div className="mt-1 text-xl font-bold font-mono text-amber-700 tabular-nums">
            {formatCurrencyInr(kpis.totalOutstandingInr)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {kpis.pendingCount} {lang === 'hi' ? 'अवैतनिक / आंशिक बिल' : 'unpaid / partial bills'}
          </div>
        </div>
      </div>

      {/* Card 1: Direct Admin Veto Bill Form */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-600" />
              <h2 className="text-sm font-bold text-slate-900">{t(lang, 'vetoBillingTitle')}</h2>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">{t(lang, 'vetoBillingSubtitle')}</p>
          </div>
          <span className="inline-flex items-center px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-red-50 text-red-700 border border-red-200 rounded self-start sm:self-auto shrink-0">
            {t(lang, 'vetoBillingBadge')}
          </span>
        </div>

        <form onSubmit={handleSubmitCreate} className="p-6 space-y-5">
          {createdBanner && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{createdBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setCreatedBanner('')}
                aria-label="Dismiss Veto bill notice"
                className="text-emerald-700 hover:text-emerald-900"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {formError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-700">
              {formError}
            </div>
          )}

          {/* Row 1: Party, Billed By Party, Month, Bill No, Due Date */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
            <div className="lg:col-span-2">
              <PartySelector
                parties={parties}
                selectedPartyId={partyId}
                onSelectParty={(p) => handleSelectParty(p.id)}
                lang={lang}
                showVetoBadge
              />
            </div>

            <div className="lg:col-span-1">
              <div className="flex items-center justify-between gap-1 mb-1">
                <label
                  htmlFor="veto-bill-billed-by"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {t(lang, 'colBilledByParty')}
                </label>
                <button
                  type="button"
                  data-testid="veto-manage-billed-by-btn"
                  aria-label="Add or delete Billed by Party"
                  onClick={() => setManageBilledByOpen(true)}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 whitespace-nowrap"
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>{t(lang, 'manageBilledByBtn')}</span>
                </button>
              </div>
              <select
                id="veto-bill-billed-by"
                data-testid="veto-bill-billed-by-select"
                value={billedBySelection}
                onChange={(e) => {
                  setBilledBySelection(e.target.value);
                }}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8] font-medium text-slate-900"
              >
                <option value={billedByOptions.defaultName}>{billedByOptions.defaultName}</option>
                {billedByOptions.savedCustomNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="veto-bill-month" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'बिलिंग माह' : 'Billing Month'}
              </label>
              <input
                id="veto-bill-month"
                type="month"
                value={billingMonth}
                onChange={(e) => handleBillingMonthChange(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label htmlFor="veto-bill-no" className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'billNo')} *
              </label>
              <input
                id="veto-bill-no"
                type="text"
                value={billNo}
                onChange={(e) => setBillNo(e.target.value)}
                required
                maxLength={40}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label htmlFor="veto-bill-due" className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'dueDate')}
              </label>
              <input
                id="veto-bill-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          {/* Quality Line Items */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800">
                {lang === 'hi' ? 'क्वालिटी लाइन आइटम (फिक्स 5% GST)' : 'Quality Line Items (Fixed 5% GST)'}
              </div>
              <button
                type="button"
                onClick={handleAddLine}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] bg-white border border-blue-200 rounded hover:bg-blue-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'लाइन जोड़ें' : 'Add Quality Line'}</span>
              </button>
            </div>

            <div className="space-y-2">
              {lines.map((row, idx) => {
                const kg = Math.max(0, Number(row.dispatchKg) || 0);
                const rate = Math.max(0, Number(row.ratePerKg) || 0);
                const lineAmt = round2(kg * rate);
                return (
                  <div
                    key={row.id}
                    className="grid grid-cols-12 gap-2 items-center bg-white border border-slate-200 rounded-md p-2.5"
                  >
                    <div className="col-span-12 sm:col-span-5">
                      <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-0.5">
                        {lang === 'hi' ? `क्वालिटी / विवरण #${idx + 1}` : `Quality / Spec #${idx + 1}`}
                      </label>
                      <input
                        type="text"
                        aria-label={`Veto bill quality line ${idx + 1}`}
                        data-testid={`veto-bill-line-quality-${idx}`}
                        value={row.qualityName}
                        onChange={(e) => handleUpdateLine(row.id, 'qualityName', e.target.value)}
                        placeholder="e.g. 40s / 150D or 150D / 150D"
                        maxLength={80}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                    <div className="col-span-5 sm:col-span-2">
                      <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-0.5">
                        {lang === 'hi' ? 'वजन (kg)' : 'Weight (kg)'}
                      </label>
                      <input
                        type="number"
                        aria-label={`Veto bill weight line ${idx + 1}`}
                        data-testid={`veto-bill-line-kg-${idx}`}
                        min={0}
                        step="0.01"
                        value={row.dispatchKg}
                        onChange={(e) => handleUpdateLine(row.id, 'dispatchKg', e.target.value)}
                        placeholder="500"
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                    <div className="col-span-5 sm:col-span-2">
                      <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-0.5">
                        {lang === 'hi' ? 'दर (₹/kg)' : 'Rate (₹/kg)'}
                      </label>
                      <input
                        type="number"
                        aria-label={`Veto bill rate line ${idx + 1}`}
                        data-testid={`veto-bill-line-rate-${idx}`}
                        min={0}
                        step="0.01"
                        value={row.ratePerKg}
                        onChange={(e) => handleUpdateLine(row.id, 'ratePerKg', e.target.value)}
                        placeholder="65"
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                    <div className="col-span-10 sm:col-span-2 text-right">
                      <div className="text-[10px] font-semibold uppercase text-slate-500 mb-0.5">
                        {lang === 'hi' ? 'राशि' : 'Amount'}
                      </div>
                      <div className="font-mono text-xs font-bold text-slate-900 tabular-nums py-1.5">
                        {formatCurrencyInr(lineAmt)}
                      </div>
                    </div>
                    <div className="col-span-2 sm:col-span-1 flex justify-end pt-4 sm:pt-3">
                      <button
                        type="button"
                        onClick={() => handleRemoveLine(row.id)}
                        disabled={lines.length === 1}
                        aria-label={`Remove quality line ${idx + 1}`}
                        className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Bill Totals Strip */}
            <div className="pt-3 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-[11px] text-slate-500">{lang === 'hi' ? 'कुल वजन' : 'Total Weight'}</div>
                <div className="font-mono font-bold text-slate-900 tabular-nums">
                  {formatIndianNumber(formPreviewTotals.totalDispatchKg, 2)} kg
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{lang === 'hi' ? 'कर-योग्य राशि' : 'Taxable Subtotal'}</div>
                <div className="font-mono font-bold text-slate-900 tabular-nums">
                  {formatCurrencyInr(formPreviewTotals.subtotalInr)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">GST ({FIXED_BILLING_GST_PCT}%)</div>
                <div className="font-mono font-bold text-slate-700 tabular-nums">
                  {formatCurrencyInr(formPreviewTotals.gstAmountInr)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{lang === 'hi' ? 'कुल देय राशि' : 'Grand Total'}</div>
                <div className="font-mono text-sm font-bold text-[#1D4ED8] tabular-nums" data-testid="veto-bill-preview-total">
                  {formatCurrencyInr(formPreviewTotals.totalAmountInr)}
                </div>
              </div>
            </div>
          </div>

          {/* Direct Veto Payment Status & Reason */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                {lang === 'hi' ? 'प्रारंभिक भुगतान स्थिति (वीटो अधिकार)' : 'Direct Payment Status (Veto Authority)'}
              </span>
              <div className="inline-flex p-1 bg-slate-100 rounded-md gap-1 w-full">
                {(
                  [
                    { id: 'pending', label: lang === 'hi' ? 'लंबित' : 'Pending' },
                    { id: 'partial', label: lang === 'hi' ? 'आंशिक' : 'Partial' },
                    { id: 'paid', label: lang === 'hi' ? 'Paid (बायपास)' : 'Paid (Veto)' },
                  ] as { id: PaymentStatus; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`veto-bill-status-${opt.id}`}
                    onClick={() => setInitialPaymentStatus(opt.id)}
                    className={`flex-1 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                      initialPaymentStatus === opt.id
                        ? opt.id === 'paid'
                          ? 'bg-emerald-700 text-white shadow-sm'
                          : 'bg-slate-900 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {initialPaymentStatus === 'partial' && (
                <div className="mt-2">
                  <label htmlFor="veto-bill-partial-amt" className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {lang === 'hi' ? 'प्राप्त आंशिक राशि (₹)' : 'Partial Paid Amount (₹)'}
                  </label>
                  <input
                    id="veto-bill-partial-amt"
                    type="number"
                    min={1}
                    step="0.01"
                    value={initialPaidAmount}
                    onChange={(e) => setInitialPaidAmount(e.target.value)}
                    placeholder={String(round2(formPreviewTotals.totalAmountInr / 2))}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              )}
            </div>

            <div>
              <label htmlFor="veto-bill-reason" className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'vetoReasonLabel')}
              </label>
              <input
                id="veto-bill-reason"
                type="text"
                value={vetoReason}
                onChange={(e) => setVetoReason(e.target.value)}
                maxLength={240}
                placeholder={
                  lang === 'hi'
                    ? 'जैसे: सीधा समझौता बिल / एडमिन वीटो भुगतान'
                    : 'e.g. Direct settlement invoice / Admin Veto override'
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label htmlFor="veto-bill-paynote" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'भुगतान संदर्भ / नोट (वैकल्पिक)' : 'Payment Ref / UTR Note (Optional)'}
              </label>
              <input
                id="veto-bill-paynote"
                type="text"
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
                maxLength={240}
                placeholder={lang === 'hi' ? 'UTR / चेक नं. / नकद रसीद...' : 'UTR / Cheque No. / Settlement note...'}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-[11px] text-slate-500">
              {lang === 'hi'
                ? `जारी दिनांक: ${issueDate} · यह बिल सीधे Billing & Reports और Dashboard में जुड़ जाएगा।`
                : `Issue Date: ${issueDate} · Posts immediately to Billing & Reports, Receivables, and Gross Margin.`}
            </div>
            <button
              type="submit"
              data-testid="submit-veto-bill-btn"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 transition-colors whitespace-nowrap"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>{t(lang, 'createVetoBillBtn')}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Card 2: All Monthly Bills Ledger with Admin Veto Override Actions */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ReceiptText className="w-4 h-4 text-slate-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'hi' ? 'सभी बिल — एडमिन वीटो नियंत्रण तालिका' : 'All Monthly Bills — Admin Veto Override Ledger'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {lang === 'hi'
                  ? 'किसी भी बिल का भुगतान तुरंत Paid/Partial/Pending करें, लॉक बिल संपादित करें या स्थायी हटाएँ।'
                  : 'Directly override payment status, edit locked Paid bills, or permanently Veto Delete any invoice.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 bg-slate-100 rounded-md gap-1">
              {(
                [
                  { id: 'all', label: t(lang, 'filterAll') },
                  { id: 'pending', label: lang === 'hi' ? 'लंबित' : 'Pending' },
                  { id: 'partial', label: lang === 'hi' ? 'आंशिक' : 'Partial' },
                  { id: 'paid', label: 'Paid' },
                  { id: 'veto', label: 'VETO' },
                ] as { id: BillListFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                    statusFilter === f.id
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
                aria-label="Search bills in Veto Billing"
                data-testid="veto-billing-search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={lang === 'hi' ? 'बिल नं., पार्टी, माह खोजें...' : 'Search bill no., party, month...'}
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8] w-56"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse" data-testid="veto-billing-table">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-3 text-left font-semibold">{t(lang, 'billNo')} / Month</th>
                <th className="py-2.5 px-2.5 text-left font-semibold">{t(lang, 'colPartyName')}</th>
                <th className="py-2.5 px-2.5 text-left font-semibold">{t(lang, 'colBilledByParty')}</th>
                <th className="py-2.5 px-2.5 text-right font-semibold">{lang === 'hi' ? 'वजन (kg)' : 'Weight (kg)'}</th>
                <th className="py-2.5 px-2.5 text-right font-semibold">{lang === 'hi' ? 'कुल (5% GST)' : 'Grand Total'}</th>
                <th className="py-2.5 px-2.5 text-right font-semibold">{lang === 'hi' ? 'भुगतान / बकाया' : 'Paid / Balance'}</th>
                <th className="py-2.5 px-2.5 text-center font-semibold">{t(lang, 'statusLabel')}</th>
                <th className="py-2.5 px-3 text-right font-semibold">{lang === 'hi' ? 'वीटो कार्रवाई' : 'Veto Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBills.map((bill) => {
                const balanceInr = round2(Math.max(0, bill.totalAmountInr - bill.paidAmountInr));
                const partyObj = partyMap.get(bill.partyId);
                return (
                  <tr key={bill.id} className={bill.isVetoBill ? 'bg-red-50/20 hover:bg-red-50/40' : 'hover:bg-slate-50/70'}>
                    <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900">{bill.billNo}</span>
                        {bill.isVetoBill && (
                          <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase bg-red-100 text-red-700 border border-red-200 rounded">
                            VETO
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {bill.billingMonth} · Due {bill.dueDate}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="font-semibold text-slate-900 truncate max-w-[165px]">{bill.partyName}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[165px]">
                        {bill.lineItems && bill.lineItems.length > 0
                          ? bill.lineItems.map((li) => li.qualityName).join(', ')
                          : 'Consolidated Yarn'}
                      </div>
                      {bill.vetoReason && (
                        <div className="text-[10px] text-red-700 mt-0.5 truncate max-w-[165px]" title={bill.vetoReason}>
                          Veto: {bill.vetoReason}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-800 border border-slate-200 rounded">
                        {resolveBilledByPartyName(bill.billedByPartyName)}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatIndianNumber(bill.totalDispatchKg, 2)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                      <div>{formatCurrencyInr(bill.totalAmountInr)}</div>
                      <div className="text-[10px] font-normal text-slate-500">
                        Sub: {formatCurrencyInr(bill.subtotalInr)}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="text-emerald-700 font-semibold">{formatCurrencyInr(bill.paidAmountInr)}</div>
                      <div className={`text-[11px] ${balanceInr > 0 ? 'text-amber-700 font-semibold' : 'text-slate-400'}`}>
                        {balanceInr > 0 ? `Bal: ${formatCurrencyInr(balanceInr)}` : 'Settled'}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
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
                      {bill.paymentApprovalStatus === 'pending' && bill.paymentStatus !== 'paid' && (
                        <div className="text-[10px] font-semibold text-amber-700 mt-0.5">
                          Paid Check Pending
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          data-testid={`veto-bill-payment-btn-${bill.id}`}
                          onClick={() => openPaymentModal(bill)}
                          title={t(lang, 'vetoPaymentBtn')}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                        >
                          <IndianRupee className="w-3 h-3" />
                          <span>{lang === 'hi' ? 'भुगतान' : 'Pay'}</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`veto-bill-edit-btn-${bill.id}`}
                          onClick={() => openEditModal(bill)}
                          title={t(lang, 'vetoEditBillBtn')}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>{lang === 'hi' ? 'संपादित' : 'Edit'}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Download PDF for ${bill.billNo}`}
                          onClick={() => exportBillInvoicePdf(bill, partyObj?.gstin, partyObj?.city)}
                          className="p-1 text-slate-600 bg-white border border-slate-300 rounded hover:bg-slate-50"
                          title="Download Invoice PDF"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          data-testid={`veto-bill-delete-btn-${bill.id}`}
                          onClick={() => setBillToDelete(bill)}
                          aria-label={`Veto delete bill ${bill.billNo}`}
                          title={t(lang, 'vetoDeleteBtn')}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-700 bg-white border border-red-300 rounded hover:bg-red-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{lang === 'hi' ? 'हटाएं' : 'Delete'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredBills.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-xs text-slate-500">
                    {lang === 'hi' ? 'कोई बिल रिकॉर्ड नहीं मिला।' : 'No matching bills found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal 1: Admin Veto Payment Override */}
      {paymentModalBill &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Admin Veto Payment Override"
          >
            <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full shadow-xl overflow-hidden">
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    {lang === 'hi' ? 'एडमिन वीटो भुगतान ओवरराइड' : 'Admin Veto Payment Override'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPaymentModalBill(null)}
                  aria-label="Close payment override dialog"
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between">
                  <div>
                    <div className="font-mono font-bold text-slate-900">{paymentModalBill.billNo}</div>
                    <div className="text-slate-600">{paymentModalBill.partyName}</div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-bold text-slate-900">{formatCurrencyInr(paymentModalBill.totalAmountInr)}</div>
                    <div className="text-[11px] text-slate-500">
                      Paid: {formatCurrencyInr(paymentModalBill.paidAmountInr)}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block font-semibold text-slate-700">
                    {lang === 'hi' ? 'भुगतान कार्रवाई चुनें (Paid Check बायपास)' : 'Select Veto Payment Action (Bypasses Paid Check)'}
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'mark_paid', label: lang === 'hi' ? 'पूर्ण Paid' : 'Mark Paid' },
                        { id: 'set_partial', label: lang === 'hi' ? 'आंशिक (₹)' : 'Set Partial' },
                        { id: 'reopen_pending', label: lang === 'hi' ? 'Pending करें' : 'Reopen Unpaid' },
                      ] as { id: VetoBillPaymentAction; label: string }[]
                    ).map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        data-testid={`veto-pay-action-${act.id}`}
                        onClick={() => setPaymentAction(act.id)}
                        className={`px-2.5 py-2 text-xs font-semibold rounded-md border transition-colors ${
                          paymentAction === act.id
                            ? act.id === 'mark_paid'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : act.id === 'reopen_pending'
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                </div>

                {paymentAction === 'set_partial' && (
                  <div>
                    <label htmlFor="veto-modal-partial-amt" className="block font-semibold text-slate-700 mb-1">
                      {lang === 'hi' ? 'प्राप्त कुल भुगतान राशि (₹)' : 'Paid Amount (₹)'}
                    </label>
                    <input
                      id="veto-modal-partial-amt"
                      type="number"
                      min={1}
                      max={Math.max(1, paymentModalBill.totalAmountInr - 0.01)}
                      step="0.01"
                      value={paymentPartialAmt}
                      onChange={(e) => setPaymentPartialAmt(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="veto-modal-pay-note" className="block font-semibold text-slate-700 mb-1">
                    {lang === 'hi' ? 'भुगतान संदर्भ (UTR / चेक / नकद)' : 'Payment Reference (UTR / Cheque / Note)'}
                  </label>
                  <input
                    id="veto-modal-pay-note"
                    type="text"
                    value={paymentModalNote}
                    onChange={(e) => setPaymentModalNote(e.target.value)}
                    maxLength={240}
                    placeholder="e.g. RTGS UTR #908812 / Cash settlement"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                <div>
                  <label htmlFor="veto-modal-pay-reason" className="block font-semibold text-slate-700 mb-1">
                    {t(lang, 'vetoReasonLabel')}
                  </label>
                  <input
                    id="veto-modal-pay-reason"
                    type="text"
                    value={paymentModalReason}
                    onChange={(e) => setPaymentModalReason(e.target.value)}
                    maxLength={240}
                    placeholder={lang === 'hi' ? 'वीटो अनुमति का कारण...' : 'Reason for Admin Veto override...'}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentModalBill(null)}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-veto-payment-btn"
                    onClick={handleConfirmPaymentOverride}
                    className="px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800"
                  >
                    {lang === 'hi' ? 'वीटो भुगतान लागू करें' : 'Apply Veto Payment'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal 2: Admin Veto Edit Bill (Bypasses Paid Lock) */}
      {editModalBill &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Admin Veto Edit Bill"
          >
            <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full shadow-xl overflow-hidden">
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    {lang === 'hi' ? 'एडमिन वीटो बिल संपादन' : 'Admin Veto Edit Bill'} — {editModalBill.billNo}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditModalBill(null)}
                  aria-label="Close Veto edit bill dialog"
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmEditBill} className="p-5 space-y-4 text-xs max-h-[80vh] overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <div className="text-[11px] text-slate-500">{t(lang, 'colPartyName')}</div>
                    <div className="font-semibold text-slate-900 mt-1">{editModalBill.partyName}</div>
                  </div>
                  <div>
                    <label htmlFor="veto-edit-billed-by" className="block font-semibold text-slate-700 mb-1">
                      {t(lang, 'colBilledByParty')}
                    </label>
                    <select
                      id="veto-edit-billed-by"
                      value={editBilledBySelection}
                      onChange={(e) => {
                        setEditBilledBySelection(e.target.value);
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md font-medium text-slate-900"
                    >
                      <option value={billedByOptions.defaultName}>{billedByOptions.defaultName}</option>
                      {!validBilledByOptionSet.has(editBilledBySelection.toLowerCase()) && (
                        <option value={editBilledBySelection}>{editBilledBySelection}</option>
                      )}
                      {billedByOptions.savedCustomNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="veto-edit-issue-date" className="block font-semibold text-slate-700 mb-1">
                      {lang === 'hi' ? 'जारी दिनांक' : 'Issue Date'}
                    </label>
                    <input
                      id="veto-edit-issue-date"
                      type="date"
                      value={editIssueDate}
                      onChange={(e) => setEditIssueDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="veto-edit-due-date" className="block font-semibold text-slate-700 mb-1">
                      {t(lang, 'dueDate')}
                    </label>
                    <input
                      id="veto-edit-due-date"
                      type="date"
                      value={editDueDate}
                      onChange={(e) => setEditDueDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">
                      {lang === 'hi' ? 'क्वालिटी लाइनें (5% फिक्स GST)' : 'Quality Line Items (Fixed 5% GST)'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditLines((prev) => [
                          ...prev,
                          { id: `edit-add-${Date.now()}`, qualityName: '', dispatchKg: '', ratePerKg: '' },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{lang === 'hi' ? 'जोड़ें' : 'Add Line'}</span>
                    </button>
                  </div>

                  {editLines.map((row, idx) => (
                    <div key={row.id} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded border border-slate-200">
                      <input
                        type="text"
                        aria-label={`Edit quality ${idx + 1}`}
                        value={row.qualityName}
                        onChange={(e) =>
                          setEditLines((prev) =>
                            prev.map((r) => (r.id === row.id ? { ...r, qualityName: e.target.value } : r))
                          )
                        }
                        className="col-span-5 px-2 py-1.5 bg-white border border-slate-300 rounded"
                      />
                      <input
                        type="number"
                        aria-label={`Edit weight ${idx + 1}`}
                        min={0}
                        step="0.01"
                        value={row.dispatchKg}
                        onChange={(e) =>
                          setEditLines((prev) =>
                            prev.map((r) => (r.id === row.id ? { ...r, dispatchKg: e.target.value } : r))
                          )
                        }
                        className="col-span-3 px-2 py-1.5 font-mono bg-white border border-slate-300 rounded"
                      />
                      <input
                        type="number"
                        aria-label={`Edit rate ${idx + 1}`}
                        data-testid={`veto-edit-rate-${idx}`}
                        min={0}
                        step="0.01"
                        value={row.ratePerKg}
                        onChange={(e) =>
                          setEditLines((prev) =>
                            prev.map((r) => (r.id === row.id ? { ...r, ratePerKg: e.target.value } : r))
                          )
                        }
                        className="col-span-3 px-2 py-1.5 font-mono bg-white border border-slate-300 rounded"
                      />
                      <button
                        type="button"
                        onClick={() => setEditLines((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== row.id) : prev))}
                        disabled={editLines.length === 1}
                        aria-label={`Remove edit line ${idx + 1}`}
                        className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600 disabled:opacity-30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-2 font-mono">
                  <span>Subtotal: {formatCurrencyInr(editPreviewTotals.subtotalInr)}</span>
                  <span>GST (5%): {formatCurrencyInr(editPreviewTotals.gstAmountInr)}</span>
                  <span className="font-bold text-[#1D4ED8]">
                    Grand Total: {formatCurrencyInr(editPreviewTotals.totalAmountInr)}
                  </span>
                </div>

                <div>
                  <label htmlFor="veto-edit-reason" className="block font-semibold text-slate-700 mb-1">
                    {t(lang, 'vetoReasonLabel')}
                  </label>
                  <input
                    id="veto-edit-reason"
                    type="text"
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    maxLength={240}
                    placeholder="Reason for revising bill under Veto authority..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditModalBill(null)}
                    className="px-3.5 py-2 font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    data-testid="confirm-veto-edit-bill-btn"
                    className="px-4 py-2 font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-blue-800"
                  >
                    {lang === 'hi' ? 'वीटो संशोधन सहेजें' : 'Save Veto Revision'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Modal 3: Confirm Permanent Veto Delete Bill */}
      {billToDelete &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Confirm Admin Veto Delete Bill"
          >
            <div className="bg-white border border-red-200 rounded-lg max-w-md w-full shadow-xl overflow-hidden">
              <div className="px-5 py-4 bg-red-50 border-b border-red-200 flex items-center justify-between">
                <div className="flex items-center gap-2 text-red-800">
                  <ShieldAlert className="w-4 h-4" />
                  <h3 className="text-sm font-bold">{t(lang, 'confirmDeleteEntryTitle')}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setBillToDelete(null)}
                  aria-label="Close delete bill dialog"
                  className="text-red-500 hover:text-red-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4 text-xs">
                <p className="text-slate-700 leading-relaxed">
                  {lang === 'hi'
                    ? `क्या आप वाकई बिल ${billToDelete.billNo} (${billToDelete.partyName}) को एडमिन वीटो द्वारा स्थायी रूप से हटाना चाहते हैं? इसके लिंक किए गए चालान पुनः अनबिल्ड हो जाएँगे।`
                    : `Permanently delete bill ${billToDelete.billNo} (${billToDelete.partyName}) under Admin Veto authority? Any linked dispatch challans will return to unbilled status.`}
                </p>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md font-mono flex items-center justify-between">
                  <span>{billToDelete.billNo} · {billToDelete.billingMonth}</span>
                  <span className="font-bold text-slate-900">{formatCurrencyInr(billToDelete.totalAmountInr)}</span>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setBillToDelete(null)}
                    className="px-3.5 py-2 font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-veto-delete-bill-btn"
                    onClick={() => {
                      onVetoDeleteBill(billToDelete.id);
                      setBillToDelete(null);
                    }}
                    className="px-4 py-2 font-semibold text-white bg-red-700 rounded-md hover:bg-red-800"
                  >
                    {t(lang, 'confirmDeleteEntryBtn')}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
      <BilledByPartyModal
        open={manageBilledByOpen}
        billedByParties={billedByParties}
        bills={bills}
        selectedName={billedBySelection || DEFAULT_BILLED_BY_PARTY_NAME}
        canManage
        lang={lang}
        onClose={() => setManageBilledByOpen(false)}
        onSelectName={(name) => {
          setBilledBySelection(name);
        }}
        onAddBilledByParty={onAddBilledByParty}
        onDeleteBilledByParty={onDeleteBilledByParty}
      />
    </div>
  );
};
