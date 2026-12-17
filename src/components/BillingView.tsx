import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Link2,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  ReceiptText,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  BilledByParty,
  BillQualityLineItem,
  Language,
  MonthlyBill,
  Party,
  UserRole,
  YarnEntry,
} from '../types/textile';
import { t } from '../i18n/translations';
import {
  buildBilledByPartyOptions,
  buildBillWhatsAppMessage,
  buildDailyStockWhatsAppMessage,
  buildReconciliation,
  buildWhatsAppUrl,
  calculateMonthlyBillTotals,
  consolidateSelectedChallansByQuality,
  DEFAULT_BILLED_BY_PARTY_NAME,
  FIXED_BILLING_GST_PCT,
  formatCurrencyInr,
  formatIndianNumber,
  getPendingBillParties,
  resolveBilledByPartyName,
  round2,
  type BilledByPartyDraft,
} from '../utils/yarnMath';
import { exportBillInvoicePdf, exportWorkbookExcel } from '../utils/exportReports';
import { BilledByPartyModal } from './BilledByPartyModal';

interface BillingViewProps {
  parties: Party[];
  billedByParties: BilledByParty[];
  entries: YarnEntry[];
  bills: MonthlyBill[];
  fromDate: string;
  toDate: string;
  todayIso: string;
  activeRole: UserRole;
  lang: Language;
  onAddBilledByParty: (
    draft: BilledByPartyDraft
  ) => { ok: boolean; party?: BilledByParty; error?: string };
  onDeleteBilledByParty: (partyId: string) => { ok: boolean; deletedName?: string; error?: string };
  onSaveConsolidatedBill: (params: {
    billingMonth: string;
    partyId: string;
    billedByPartyName: string;
    selectedDispatchIds: string[];
    qualityRates: Record<string, number>;
  }) => { ok: boolean; billNo?: string; mode?: 'created' | 'consolidated'; error?: string };
  onUpdateBillRates: (
    billId: string,
    lineItems: BillQualityLineItem[],
    billedByPartyName?: string
  ) => void;
  onRequestBillPaidApproval: (billId: string, paymentNote?: string) => void;
  onApproveBillPaid: (billId: string) => void;
  onRejectBillPaid: (billId: string, reason: string) => void;
  onShowError?: (title: string, message: string) => void;
}

export const BillingView: React.FC<BillingViewProps> = ({
  parties,
  billedByParties,
  entries,
  bills,
  fromDate,
  toDate,
  todayIso,
  activeRole,
  lang,
  onAddBilledByParty,
  onDeleteBilledByParty,
  onSaveConsolidatedBill,
  onUpdateBillRates,
  onRequestBillPaidApproval,
  onApproveBillPaid,
  onRejectBillPaid,
  onShowError,
}) => {
  const [billingMonth, setBillingMonth] = useState('2026-12');
  const [selectedPartyId, setSelectedPartyId] = useState<string>('');
  const [billedBySelection, setBilledBySelection] = useState<string>(DEFAULT_BILLED_BY_PARTY_NAME);
  const [manageBilledByOpen, setManageBilledByOpen] = useState<boolean>(false);
  const [selectedDispatchIds, setSelectedDispatchIds] = useState<string[]>([]);
  const [manualRateInputs, setManualRateInputs] = useState<Record<string, string>>({});
  const [genNotice, setGenNotice] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>('all');

  // Modal state: Edit quality rates & Billed by Party on unpaid bill
  const [editingBill, setEditingBill] = useState<MonthlyBill | null>(null);
  const [editRatesMap, setEditRatesMap] = useState<Record<string, string>>({});
  const [editBilledBySelection, setEditBilledBySelection] = useState<string>(
    DEFAULT_BILLED_BY_PARTY_NAME
  );

  // Modal state: Request Paid Check Approval (with optional UTR / cheque / receipt note)
  const [paidRequestBill, setPaidRequestBill] = useState<MonthlyBill | null>(null);
  const [paidRequestNote, setPaidRequestNote] = useState('');

  // Inline reject Paid Check modal state
  const [rejectingPaidBill, setRejectingPaidBill] = useState<MonthlyBill | null>(null);
  const [rejectPaidReason, setRejectPaidReason] = useState('');

  const canCreateOrEditBills = activeRole === 'admin' || activeRole === 'accountant';
  const canApprovePaid = activeRole === 'admin' || activeRole === 'approver';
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

  const effectiveBilledByPartyName = billedBySelection;

  // Reconciliation data for Excel & Daily Stock WhatsApp
  const recon = useMemo(
    () => buildReconciliation(parties, entries, fromDate, toDate, 'all'),
    [parties, entries, fromDate, toDate]
  );
  const polyRecon = useMemo(
    () => buildReconciliation(parties, entries, fromDate, toDate, 'polyester'),
    [parties, entries, fromDate, toDate]
  );
  const cottonRecon = useMemo(
    () => buildReconciliation(parties, entries, fromDate, toDate, 'cotton'),
    [parties, entries, fromDate, toDate]
  );
  const dailySummaryMsg = useMemo(
    () =>
      buildDailyStockWhatsAppMessage(
        recon,
        polyRecon.totals.balanceStockKg,
        cottonRecon.totals.balanceStockKg,
        lang
      ),
    [recon, polyRecon.totals.balanceStockKg, cottonRecon.totals.balanceStockKg, lang]
  );

  // Pending bill parties only for the selected Month (parties with unbilled approved dispatches & unpaid monthly bill)
  const pendingBillParties = useMemo(
    () => getPendingBillParties(parties, entries, bills, billingMonth),
    [parties, entries, bills, billingMonth]
  );

  // Keep selectedPartyId synced to a valid pending bill party (or '' when all parties are billed)
  useEffect(() => {
    if (pendingBillParties.length === 0) {
      if (selectedPartyId !== '') setSelectedPartyId('');
      return;
    }
    if (!pendingBillParties.some((item) => item.party.id === selectedPartyId)) {
      setSelectedPartyId(pendingBillParties[0].party.id);
    }
  }, [pendingBillParties, selectedPartyId]);

  const activePartySummary = useMemo(
    () => pendingBillParties.find((s) => s.party.id === selectedPartyId),
    [pendingBillParties, selectedPartyId]
  );

  const unbilledChallans = activePartySummary?.unbilledChallans ?? [];

  // Auto-select all unbilled dispatch challans when Month or Party changes
  useEffect(() => {
    setSelectedDispatchIds(unbilledChallans.map((c) => c.entryId));
    setManualRateInputs({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [billingMonth, selectedPartyId, unbilledChallans.map((c) => c.entryId).join(',')]);

  const selectedChallans = useMemo(() => {
    const idSet = new Set(selectedDispatchIds);
    return unbilledChallans.filter((ch) => idSet.has(ch.entryId));
  }, [unbilledChallans, selectedDispatchIds]);

  const linkedCombinedWeightKg = useMemo(
    () => round2(selectedChallans.reduce((sum, ch) => sum + ch.combinedWeightKg, 0)),
    [selectedChallans]
  );

  // Group all qualities from currently selected unbilled challans into a new bill
  const consolidatedRows = useMemo(() => {
    if (selectedChallans.length === 0) return [];
    return consolidateSelectedChallansByQuality(selectedChallans);
  }, [selectedChallans]);

  // Parse manual rates entered per consolidated quality
  const parsedQualityRates = useMemo(() => {
    const rates: Record<string, number> = {};
    for (const row of consolidatedRows) {
      const raw = manualRateInputs[row.qualityName];
      if (raw !== undefined && raw.trim() !== '') {
        const num = Number(raw);
        if (Number.isFinite(num) && num > 0) {
          rates[row.qualityName] = round2(num);
        }
      } else if (row.existingRatePerKg > 0) {
        rates[row.qualityName] = row.existingRatePerKg;
      }
    }
    return rates;
  }, [consolidatedRows, manualRateInputs]);

  // Live consolidated bill totals (Combined Yarn Weight, Subtotal, Fixed 5% GST, Grand Total)
  const previewTotals = useMemo(() => {
    const items: BillQualityLineItem[] = consolidatedRows.map((row) => {
      const rate = parsedQualityRates[row.qualityName] ?? 0;
      return {
        qualityName: row.qualityName,
        dispatchKg: row.consolidatedCombinedKg,
        ratePerKg: rate,
        amountInr: round2(row.consolidatedCombinedKg * rate),
        challanNos: row.challanNos,
      };
    });
    const totals = calculateMonthlyBillTotals(items);
    const missingQualities = consolidatedRows.filter(
      (row) => !(parsedQualityRates[row.qualityName] > 0)
    );
    return { ...totals, missingQualities };
  }, [consolidatedRows, parsedQualityRates]);

  const toggleChallan = (entryId: string) => {
    setSelectedDispatchIds((prev) =>
      prev.includes(entryId) ? prev.filter((id) => id !== entryId) : [...prev, entryId]
    );
    if (genNotice) setGenNotice('');
  };

  const handleSelectAllChallans = () => {
    setSelectedDispatchIds(unbilledChallans.map((c) => c.entryId));
  };

  const handleClearChallans = () => {
    setSelectedDispatchIds([]);
  };

  const handleSaveBill = () => {
    if (!activePartySummary) return;

    if (selectedChallans.length === 0) {
      onShowError?.(
        t(lang, 'errorPopupTitle'),
        lang === 'hi'
          ? 'कृपया बिल में जोड़ने के लिए कम से कम एक अनबिल्ड डिस्पैच चालान लिंक करें।'
          : 'Please select at least one unbilled dispatch challan to link.'
      );
      return;
    }

    if (previewTotals.missingQualities.length > 0) {
      const missingNames = previewTotals.missingQualities.map((q) => q.qualityName).join(', ');
      onShowError?.(
        t(lang, 'errorPopupTitle'),
        lang === 'hi'
          ? `कृपया प्रत्येक क्वालिटी के लिए मैनुअल दर (₹/kg) दर्ज करें: ${missingNames}`
          : `Please enter a manual rate (₹/kg) greater than 0 for: ${missingNames}`
      );
      return;
    }

    const resolvedBilledBy = resolveBilledByPartyName(effectiveBilledByPartyName);
    const res = onSaveConsolidatedBill({
      billingMonth,
      partyId: activePartySummary.party.id,
      billedByPartyName: resolvedBilledBy,
      selectedDispatchIds,
      qualityRates: parsedQualityRates,
    });

    if (!res.ok) {
      onShowError?.(t(lang, 'errorPopupTitle'), res.error || 'Could not save bill.');
      return;
    }

    setManualRateInputs({});
    setGenNotice(
      lang === 'hi'
        ? `${activePartySummary.party.name} के लिए ${resolvedBilledBy} द्वारा ${billingMonth} का बिल ${res.billNo} तैयार किया गया (5% निश्चित GST)।`
        : `Created bill ${res.billNo} for ${activePartySummary.party.name} · Billed by ${resolvedBilledBy} (${billingMonth}, Fixed 5% GST).`
    );
  };

  // Edit Rates & Billed By Party modal helpers
  const openEditRatesModal = (bill: MonthlyBill) => {
    const items: BillQualityLineItem[] =
      bill.lineItems && bill.lineItems.length > 0
        ? bill.lineItems
        : [
            {
              qualityName: 'Combined Yarn',
              dispatchKg: bill.totalDispatchKg,
              ratePerKg:
                bill.totalDispatchKg > 0 ? round2(bill.subtotalInr / bill.totalDispatchKg) : 0,
              amountInr: bill.subtotalInr,
              challanNos: bill.linkedChallanNos,
            },
          ];
    const init: Record<string, string> = {};
    for (const item of items) init[item.qualityName] = String(item.ratePerKg);
    setEditRatesMap(init);
    const currentBilledBy = resolveBilledByPartyName(bill.billedByPartyName);
    setEditBilledBySelection(currentBilledBy);
    setEditingBill({ ...bill, lineItems: items });
  };

  const editingPreview = useMemo(() => {
    if (!editingBill?.lineItems) return null;
    const lineItems: BillQualityLineItem[] = editingBill.lineItems.map((item) => {
      const parsed = Number(editRatesMap[item.qualityName]);
      const ratePerKg = Number.isFinite(parsed) && parsed > 0 ? round2(parsed) : 0;
      return {
        ...item,
        ratePerKg,
        amountInr: round2(item.dispatchKg * ratePerKg),
      };
    });
    const totals = calculateMonthlyBillTotals(lineItems);
    const hasInvalid = lineItems.some((item) => item.ratePerKg <= 0);
    return { lineItems, totals, hasInvalid };
  }, [editingBill, editRatesMap]);

  const handleSaveEditedRates = () => {
    if (!editingBill || !editingPreview) return;
    if (editingPreview.hasInvalid) {
      onShowError?.(
        t(lang, 'errorPopupTitle'),
        lang === 'hi'
          ? 'सभी क्वालिटी के लिए दर ₹0 से अधिक होनी चाहिए।'
          : 'All quality rates must be greater than ₹0.'
      );
      return;
    }
    const nextBilledBy = resolveBilledByPartyName(editBilledBySelection);
    onUpdateBillRates(editingBill.id, editingPreview.lineItems, nextBilledBy);
    setEditingBill(null);
  };

  const handleConfirmPaidRequest = () => {
    if (!paidRequestBill) return;
    onRequestBillPaidApproval(paidRequestBill.id, paidRequestNote);
    setPaidRequestBill(null);
    setPaidRequestNote('');
  };

  const handleConfirmRejectPaid = () => {
    if (!rejectingPaidBill) return;
    onRejectBillPaid(rejectingPaidBill.id, rejectPaidReason.trim() || 'Payment not verified');
    setRejectingPaidBill(null);
    setRejectPaidReason('');
  };

  const availableBillMonths = useMemo(() => {
    const months = new Set(bills.map((b) => b.billingMonth));
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [bills]);

  const filteredBills = useMemo(
    () =>
      monthFilter === 'all' ? bills : bills.filter((b) => b.billingMonth === monthFilter),
    [bills, monthFilter]
  );

  const pendingPaidApprovalCount = useMemo(
    () =>
      bills.filter((b) => b.paymentStatus !== 'paid' && b.paymentApprovalStatus === 'pending')
        .length,
    [bills]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">{t(lang, 'billingTitle')}</h1>
            <span
              data-testid="fixed-gst-indicator"
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded"
            >
              <Lock className="w-3 h-3" />
              <span>{t(lang, 'fixedGstBadge')}</span>
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            {lang === 'hi'
              ? 'माह व पार्टी चुनें, अनबिल्ड डिस्पैच चालान लिंक करें, संयुक्त यार्न वजन पर मैनुअल दर दर्ज करें। एक माह में कई बिल बनाए जा सकते हैं। Paid चेक के लिए स्वीकृति आवश्यक है।'
              : 'Select Month & Party, link unbilled dispatch challans with combined yarn weight and manual rates (multiple bills per month allowed). Paid check requires Approver approval.'}
          </p>
        </div>

        <div className="shrink-0 flex items-center gap-2 whitespace-nowrap">
          <button
            type="button"
            onClick={() => exportWorkbookExcel(recon, entries, bills)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{t(lang, 'exportExcel')}</span>
          </button>
          <a
            href={buildWhatsAppUrl('', dailySummaryMsg)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] rounded-md hover:bg-green-800"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>{t(lang, 'shareDailyWhatsApp')}</span>
          </a>
        </div>
      </div>

      {/* Consolidated Monthly Bill Builder */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {/* Steps 1, 2 & 3: Month + Party Name + Billed by Party Name + Fixed 5% GST */}
        <div className="p-4 border-b border-slate-200 bg-slate-50/70 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-2">
            <label htmlFor="bill-month" className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'billingMonthLabel')}
            </label>
            <input
              id="bill-month"
              type="month"
              value={billingMonth}
              onChange={(e) => {
                setBillingMonth(e.target.value);
                setGenNotice('');
              }}
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md"
            />
          </div>

          <div className="md:col-span-4">
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="bill-party" className="block text-xs font-semibold text-slate-700">
                {t(lang, 'billingPartyLabel')}
              </label>
              <span
                data-testid="pending-bill-parties-count"
                className="text-[11px] font-medium text-slate-500"
              >
                {lang === 'hi'
                  ? `${pendingBillParties.length} लंबित बिल पार्टी`
                  : `${pendingBillParties.length} pending`}
              </span>
            </div>
            <select
              id="bill-party"
              value={selectedPartyId}
              disabled={pendingBillParties.length === 0}
              onChange={(e) => {
                setSelectedPartyId(e.target.value);
                setGenNotice('');
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-900 font-medium disabled:bg-slate-100 disabled:text-slate-500"
            >
              {pendingBillParties.length === 0 ? (
                <option value="">
                  {lang === 'hi'
                    ? 'इस माह कोई लंबित बिल पार्टी नहीं'
                    : 'No pending bill parties'}
                </option>
              ) : (
                pendingBillParties.map((s) => (
                  <option key={s.party.id} value={s.party.id}>
                    {s.party.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="md:col-span-4">
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="bill-billed-by-party"
                className="block text-xs font-semibold text-slate-700"
              >
                {t(lang, 'billingBilledByLabel')}
              </label>
              <div className="flex items-center gap-2">
                {canCreateOrEditBills ? (
                  <button
                    type="button"
                    data-testid="manage-billed-by-parties-btn"
                    aria-label="Add or delete Billed by Party"
                    onClick={() => setManageBilledByOpen(true)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{t(lang, 'manageBilledByBtn')}</span>
                  </button>
                ) : (
                  <span className="text-[11px] font-medium text-slate-500">
                    {lang === 'hi' ? 'डिफ़ॉल्ट: Neelam Textile' : 'Default: Neelam Textile'}
                  </span>
                )}
              </div>
            </div>
            <select
              id="bill-billed-by-party"
              data-testid="bill-billed-by-party-select"
              value={billedBySelection}
              disabled={!canCreateOrEditBills}
              onChange={(e) => {
                setBilledBySelection(e.target.value);
                setGenNotice('');
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-900 font-medium disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value={billedByOptions.defaultName}>{billedByOptions.defaultName}</option>
              {billedByOptions.savedCustomNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 flex items-end justify-between md:justify-end gap-2">
            <div>
              <div className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'gstPctLabel')}
              </div>
              <div
                data-testid="fixed-gst-readonly"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-md select-none whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5 text-blue-700" />
                <span>{FIXED_BILLING_GST_PCT}% Fixed</span>
              </div>
            </div>
          </div>
        </div>

        <div className="p-4 space-y-5">
          {/* Step 3: Link Unbilled Dispatch Challans */}
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Link2 className="w-4 h-4 text-blue-700" />
                  <span>{t(lang, 'linkChallansTitle')}</span>
                </h2>
                <p className="text-xs text-slate-600">{t(lang, 'linkChallansSubtitle')}</p>
              </div>
              {unbilledChallans.length > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded px-2.5 py-1">
                    {selectedChallans.length}/{unbilledChallans.length} linked ·{' '}
                    {formatIndianNumber(linkedCombinedWeightKg, 2)} kg combined
                  </span>
                  <button
                    type="button"
                    onClick={handleSelectAllChallans}
                    className="px-2 py-1 text-[11px] font-semibold text-blue-700 hover:underline whitespace-nowrap"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={handleClearChallans}
                    className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:underline whitespace-nowrap"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            {unbilledChallans.length === 0 ? (
              <div
                data-testid="no-unbilled-challans-empty"
                className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-4 py-3.5"
              >
                {pendingBillParties.length === 0
                  ? lang === 'hi'
                    ? `${billingMonth} के लिए कोई लंबित बिल पार्टी शेष नहीं है — सभी स्वीकृत डिस्पैच बिल किए जा चुके हैं।`
                    : `No pending bill parties remain for ${billingMonth} — all approved dispatches are billed.`
                  : lang === 'hi'
                  ? `${activePartySummary?.party.name || 'चयनित पार्टी'} के लिए ${billingMonth} में कोई स्वीकृत अनबिल्ड डिस्पैच चालान उपलब्ध नहीं है।`
                  : `No unbilled approved dispatch challans found for ${activePartySummary?.party.name || 'this party'} in ${billingMonth}.`}
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs border-collapse" data-testid="unbilled-challans-table">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3 text-center w-10">Link</th>
                      <th className="py-2 px-3 text-left font-semibold">Challan No.</th>
                      <th className="py-2 px-3 text-left font-semibold">Dispatch Date</th>
                      <th className="py-2 px-3 text-left font-semibold">Yarn Quality / Product</th>
                      <th className="py-2 px-3 text-right font-semibold">Bags</th>
                      <th className="py-2 px-3 text-right font-semibold">
                        {t(lang, 'combinedYarnWeightCol')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {unbilledChallans.map((ch) => {
                      const checked = selectedDispatchIds.includes(ch.entryId);
                      return (
                        <tr
                          key={ch.entryId}
                          className={checked ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'}
                        >
                          <td className="py-2 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!canCreateOrEditBills}
                              aria-label={`Link dispatch challan ${ch.challanNo}`}
                              onChange={() => toggleChallan(ch.entryId)}
                              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                            />
                          </td>
                          <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                            {ch.challanNo}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-700">{ch.entryDate}</td>
                          <td className="py-2 px-3 font-medium text-slate-800">{ch.qualityName}</td>
                          <td className="py-2 px-3 text-right font-mono text-slate-600">
                            {ch.bagsCount}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatIndianNumber(ch.combinedWeightKg, 2)} kg
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Step 4: Selected Combined Yarn Weight & Manual Rate Entry */}
          {consolidatedRows.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {t(lang, 'qualityRatesTitle')}
                  </h2>
                  <p className="text-xs text-slate-600">{t(lang, 'qualityRatesSubtitle')}</p>
                </div>
                <div className="text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded px-2.5 py-1">
                  {activePartySummary?.party.name} ·{' '}
                  {lang === 'hi' ? 'बिलकर्ता:' : 'Billed by:'}{' '}
                  {resolveBilledByPartyName(effectiveBilledByPartyName)} · {consolidatedRows.length}{' '}
                  {consolidatedRows.length === 1 ? 'quality' : 'qualities'} selected
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table
                  className="w-full text-xs border-collapse"
                  data-testid="consolidated-quality-table"
                >
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-3 text-left font-semibold">
                        {t(lang, 'qualityProductCol')}
                      </th>
                      <th className="py-2.5 px-3 text-left font-semibold">
                        {t(lang, 'linkedChallansCol')}
                      </th>
                      <th className="py-2.5 px-3 text-right font-semibold">
                        {t(lang, 'combinedYarnWeightCol')}
                      </th>
                      <th className="py-2.5 px-3 text-right font-semibold">
                        {t(lang, 'manualRateCol')}
                      </th>
                      <th className="py-2.5 px-3 text-right font-semibold">
                        {t(lang, 'taxableAmountCol')}
                      </th>
                      <th className="py-2.5 px-3 text-right font-semibold">
                        {t(lang, 'gstFixedCol')}
                      </th>
                      <th className="py-2.5 px-3 text-right font-semibold">
                        {t(lang, 'totalAmount')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {consolidatedRows.map((row) => {
                      const displayVal =
                        manualRateInputs[row.qualityName] !== undefined
                          ? manualRateInputs[row.qualityName]
                          : row.existingRatePerKg > 0
                          ? String(row.existingRatePerKg)
                          : '';
                      const rateNum = parsedQualityRates[row.qualityName] ?? 0;
                      const taxable = round2(row.consolidatedCombinedKg * rateNum);
                      const gstInr = round2(taxable * (FIXED_BILLING_GST_PCT / 100));
                      const lineTotal = round2(taxable + gstInr);

                      return (
                        <tr key={row.qualityName} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-semibold text-slate-900">
                            <div>{row.qualityName}</div>
                            {row.suggestedRatePerKg > 0 && (
                              <div className="text-[10px] font-normal text-slate-500">
                                Ref: ₹{formatIndianNumber(row.suggestedRatePerKg, 2)}/kg
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                            {row.challanNos.join(', ')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatIndianNumber(row.consolidatedCombinedKg, 2)} kg
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <span className="text-slate-500 font-mono">₹</span>
                              <input
                                type="number"
                                min={0.5}
                                step="0.5"
                                placeholder="Enter rate"
                                aria-label={`Manual rate for ${row.qualityName}`}
                                data-quality={row.qualityName}
                                value={displayVal}
                                disabled={!canCreateOrEditBills}
                                onChange={(e) => {
                                  setManualRateInputs((prev) => ({
                                    ...prev,
                                    [row.qualityName]: e.target.value,
                                  }));
                                  if (genNotice) setGenNotice('');
                                }}
                                className="w-28 px-2.5 py-1.5 text-xs font-mono text-right bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                            {rateNum > 0 ? formatCurrencyInr(taxable) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                            {rateNum > 0 ? formatCurrencyInr(gstInr) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {rateNum > 0 ? formatCurrencyInr(lineTotal) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                      <td className="py-2.5 px-3" colSpan={2}>
                        Selected Combined Yarn &amp; Bill Total
                      </td>
                      <td
                        data-testid="consolidated-combined-weight"
                        className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-900"
                      >
                        {formatIndianNumber(previewTotals.totalDispatchKg, 2)} kg
                      </td>
                      <td className="py-2.5 px-3 text-right text-[11px] font-normal text-slate-500">
                        Manual rate
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatCurrencyInr(previewTotals.subtotalInr)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-800">
                        {formatCurrencyInr(previewTotals.gstAmountInr)}
                      </td>
                      <td
                        data-testid="preview-grand-total"
                        className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900"
                      >
                        {formatCurrencyInr(previewTotals.totalAmountInr)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <div className="text-xs text-slate-600">
                  {lang === 'hi'
                    ? 'बिल बन जाने के बाद भुगतान (Paid Check) करने के लिए एडमिन / स्वीकृतकर्ता की स्वीकृति आवश्यक होगी।'
                    : 'Once generated, marking a bill as Paid requires Approver / Admin approval.'}
                </div>
                <button
                  type="button"
                  disabled={!canCreateOrEditBills || selectedChallans.length === 0}
                  onClick={handleSaveBill}
                  data-testid="generate-consolidated-bill-btn"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-blue-800 disabled:opacity-40 whitespace-nowrap"
                >
                  <ReceiptText className="w-3.5 h-3.5" />
                  <span>{t(lang, 'generateMonthlyBills')}</span>
                </button>
              </div>
            </div>
          )}

          {genNotice && (
            <div
              data-testid="bill-generation-notice"
              className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-3 py-2"
            >
              {genNotice}
            </div>
          )}
        </div>
      </div>

      {/* Monthly Bills Register (with Linked Challans, Combined Yarn Weight & Paid Check Approval Gate) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-sm font-bold text-slate-900">
              {lang === 'hi' ? 'मासिक बिल रजिस्टर' : 'Monthly Bills Register'} ({filteredBills.length})
            </h2>
            {pendingPaidApprovalCount > 0 && (
              <span
                data-testid="pending-paid-approval-count"
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200 rounded"
              >
                <Clock className="w-3 h-3" />
                <span>
                  {pendingPaidApprovalCount} Paid Check awaiting approval
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="bills-month-filter" className="text-slate-600 font-medium">
              Month:
            </label>
            <select
              id="bills-month-filter"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-2.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
            >
              <option value="all">All Months</option>
              {availableBillMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse" data-testid="monthly-bills-table">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-2.5 text-left font-semibold">{t(lang, 'billNo')}</th>
                <th className="py-2.5 px-2 text-left font-semibold">{t(lang, 'colPartyName')}</th>
                <th className="py-2.5 px-2 text-left font-semibold">{t(lang, 'colBilledByParty')}</th>
                <th className="py-2.5 px-2 text-left font-semibold">
                  {t(lang, 'linkedChallansCol')} &amp; Qualities
                </th>
                <th className="py-2.5 px-2 text-right font-semibold">
                  {t(lang, 'combinedYarnWeightCol')}
                </th>
                <th className="py-2.5 px-2 text-right font-semibold">{t(lang, 'totalAmount')}</th>
                <th className="py-2.5 px-2 text-left font-semibold">
                  Paid Check / {t(lang, 'dueDate')}
                </th>
                <th className="py-2.5 px-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBills.map((bill) => {
                const party = partyMap.get(bill.partyId);
                const gstAmount = round2(bill.subtotalInr * (FIXED_BILLING_GST_PCT / 100));
                const outstanding = round2(bill.totalAmountInr - bill.paidAmountInr);
                const isOverdue = bill.paymentStatus !== 'paid' && bill.dueDate < todayIso;
                const isPaidPendingApproval =
                  bill.paymentStatus !== 'paid' && bill.paymentApprovalStatus === 'pending';
                const isPaidRejected =
                  bill.paymentStatus !== 'paid' && bill.paymentApprovalStatus === 'rejected';
                const waText = buildBillWhatsAppMessage(bill, lang);

                return (
                  <tr
                    key={bill.id}
                    data-bill-no={bill.billNo}
                    className="hover:bg-slate-50/70 align-top"
                  >
                    <td className="py-3 px-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <span>{bill.billNo}</span>
                        {bill.isVetoBill && (
                          <span
                            title={bill.vetoReason || 'Admin Veto Billing'}
                            className="px-1 py-0.5 text-[9px] font-bold uppercase bg-red-100 text-red-700 border border-red-200 rounded"
                          >
                            VETO
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-normal text-slate-500">{bill.billingMonth}</div>
                    </td>

                    <td className="py-3 px-2 font-medium text-slate-900 max-w-[140px]">
                      <div className="leading-snug">{bill.partyName}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{party?.phone || ''}</div>
                    </td>

                    <td
                      data-testid={`bill-row-billed-by-${bill.billNo}`}
                      className="py-3 px-2 font-medium text-slate-800 max-w-[130px]"
                    >
                      <span className="inline-flex items-center px-1.5 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-800 border border-slate-200 rounded leading-tight">
                        {resolveBilledByPartyName(bill.billedByPartyName)}
                      </span>
                    </td>

                    <td className="py-3 px-2 text-slate-700">
                      {bill.linkedChallanNos && bill.linkedChallanNos.length > 0 && (
                        <div className="text-[10px] font-mono text-blue-800 bg-blue-50 border border-blue-100 rounded px-1.5 py-0.5 inline-block mb-1">
                          {bill.linkedChallanNos.join(', ')}
                        </div>
                      )}
                      {bill.lineItems && bill.lineItems.length > 0 ? (
                        <div className="space-y-0.5">
                          {bill.lineItems.map((item) => (
                            <div
                              key={`${bill.id}-${item.qualityName}`}
                              className="text-[11px] leading-snug"
                            >
                              <span className="font-semibold text-slate-800">{item.qualityName}</span>{' '}
                              <span className="font-mono text-[10px] text-slate-500 whitespace-nowrap">
                                ({formatIndianNumber(item.dispatchKg, 1)} kg × ₹
                                {formatIndianNumber(item.ratePerKg, 2)})
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-500">Combined Yarn</span>
                      )}
                    </td>

                    <td className="py-3 px-2 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatIndianNumber(bill.totalDispatchKg, 2)} kg
                    </td>

                    <td className="py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-slate-900">
                        {formatCurrencyInr(bill.totalAmountInr)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {formatCurrencyInr(bill.subtotalInr)} + 5% ({formatCurrencyInr(gstAmount)})
                      </div>
                      {outstanding > 0 && (
                        <div className="text-[10px] font-semibold text-rose-700">
                          Due: {formatCurrencyInr(outstanding)}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-2 whitespace-nowrap">
                      {bill.paymentStatus === 'paid' ? (
                        <div>
                          <div className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>PAID (Approved)</span>
                          </div>
                          {bill.paidApprovedByName && (
                            <div className="text-[10px] text-slate-500">
                              By {bill.paidApprovedByName}
                            </div>
                          )}
                        </div>
                      ) : isPaidPendingApproval ? (
                        <div>
                          <div className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <Clock className="w-3.5 h-3.5" />
                            <span>{t(lang, 'paidApprovalPendingBadge')}</span>
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Req: {bill.paidRequestedByName || 'Accountant'}
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div
                            className={`font-semibold ${
                              isOverdue ? 'text-rose-700' : 'text-amber-700'
                            }`}
                          >
                            {isOverdue ? 'OVERDUE' : bill.paymentStatus.toUpperCase()}
                          </div>
                          <div
                            className={`text-[10px] font-mono ${
                              isOverdue ? 'text-rose-700 font-semibold' : 'text-slate-500'
                            }`}
                          >
                            Due {bill.dueDate}
                          </div>
                          {isPaidRejected && (
                            <div className="text-[10px] text-rose-700 font-medium">
                              Paid rejected: {bill.paymentRejectionReason || 'Unverified'}
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-2.5 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1">
                        {bill.paymentStatus !== 'paid' && canCreateOrEditBills && (
                          <button
                            type="button"
                            onClick={() => openEditRatesModal(bill)}
                            aria-label={`Edit rates for ${bill.billNo}`}
                            className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>{t(lang, 'editRatesBtn')}</span>
                          </button>
                        )}

                        {/* Paid Check Approval Gate Controls */}
                        {bill.paymentStatus !== 'paid' &&
                          !isPaidPendingApproval &&
                          canCreateOrEditBills && (
                            <button
                              type="button"
                              onClick={() => {
                                setPaidRequestBill(bill);
                                setPaidRequestNote('');
                              }}
                              aria-label={`Request Paid approval for ${bill.billNo}`}
                              className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-semibold text-white bg-[#1D4ED8] rounded hover:bg-blue-800 whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{t(lang, 'requestPaidApprovalBtn')}</span>
                            </button>
                          )}

                        {isPaidPendingApproval && canApprovePaid && (
                          <>
                            <button
                              type="button"
                              onClick={() => onApproveBillPaid(bill.id)}
                              aria-label={`Approve Paid for ${bill.billNo}`}
                              className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-semibold text-white bg-[#15803D] rounded hover:bg-green-800 whitespace-nowrap"
                            >
                              <Check className="w-3 h-3" />
                              <span>{t(lang, 'approvePaidBtn')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectingPaidBill(bill);
                                setRejectPaidReason('');
                              }}
                              aria-label={`Reject Paid for ${bill.billNo}`}
                              className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-semibold text-rose-700 bg-white border border-rose-300 rounded hover:bg-rose-50 whitespace-nowrap"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </>
                        )}

                        <a
                          href={buildWhatsAppUrl(party?.phone ?? '', waText)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`WhatsApp bill ${bill.billNo}`}
                          className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-semibold text-[#15803D] border border-emerald-200 rounded hover:bg-emerald-50 whitespace-nowrap"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>WA</span>
                        </a>

                        <button
                          type="button"
                          onClick={() => exportBillInvoicePdf(bill, party?.gstin, party?.city)}
                          aria-label={`Download PDF invoice ${bill.billNo}`}
                          className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-semibold text-slate-700 border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
                        >
                          <Download className="w-3 h-3" />
                          <span>PDF</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal 1: Request Paid Check Approval */}
      {paidRequestBill && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="paid-check-request-modal"
        >
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Paid Check — Approval Required
                </h3>
                <p className="text-xs text-slate-600">
                  {paidRequestBill.billNo} · {paidRequestBill.partyName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaidRequestBill(null)}
                aria-label="Close Paid Check modal"
                className="p-1 text-slate-500 hover:text-slate-800 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-md p-3">
                {lang === 'hi'
                  ? 'यह बिल तुरंत PAID नहीं होगा। इसे एडमिन / स्वीकृतकर्ता की स्वीकृति कतार में भेजा जाएगा।'
                  : 'This bill will NOT become PAID immediately. It will be sent to the Admin / Approver approval queue for verification.'}
              </div>

              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Consolidated Combined Yarn</span>
                <span className="font-mono font-semibold text-slate-900">
                  {formatIndianNumber(paidRequestBill.totalDispatchKg, 2)} kg
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Bill Total (Fixed 5% GST)</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatCurrencyInr(paidRequestBill.totalAmountInr)}
                </span>
              </div>

              <div>
                <label
                  htmlFor="paid-check-note"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Payment Reference / UTR / Cheque No. (Optional)
                </label>
                <input
                  id="paid-check-note"
                  type="text"
                  value={paidRequestNote}
                  onChange={(e) => setPaidRequestNote(e.target.value)}
                  placeholder="e.g. NEFT UTR 412988102 or Cheque #5021"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPaidRequestBill(null)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmPaidRequest}
                data-testid="submit-paid-check-request-btn"
                className="px-4 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] rounded hover:bg-blue-800"
              >
                Submit Paid Check for Approval
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Reject Paid Check */}
      {rejectingPaidBill && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="reject-paid-modal"
        >
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Reject Paid Check — {rejectingPaidBill.billNo}
              </h3>
              <button
                type="button"
                onClick={() => setRejectingPaidBill(null)}
                aria-label="Close reject modal"
                className="p-1 text-slate-500 hover:text-slate-800 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2 text-xs">
              <label htmlFor="reject-paid-reason" className="block font-semibold text-slate-700">
                Reason for rejecting Paid Check
              </label>
              <input
                id="reject-paid-reason"
                type="text"
                value={rejectPaidReason}
                onChange={(e) => setRejectPaidReason(e.target.value)}
                placeholder="e.g. Payment not yet credited in bank statement"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectingPaidBill(null)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmRejectPaid}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-rose-700 rounded hover:bg-rose-800"
              >
                {t(lang, 'confirmReject')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Edit Quality Rates for Unpaid Consolidated Bills */}
      {editingBill && editingPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="edit-bill-rates-modal"
        >
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {t(lang, 'editRatesBtn')} — {editingBill.billNo}
                </h3>
                <p className="text-xs text-slate-600">
                  {editingBill.partyName} · {editingBill.billingMonth} · Fixed {FIXED_BILLING_GST_PCT}% GST
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBill(null)}
                aria-label="Close edit rates modal"
                className="p-1 text-slate-500 hover:text-slate-800 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div>
                <label
                  htmlFor="edit-bill-billed-by"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t(lang, 'colBilledByParty')}
                </label>
                <select
                  id="edit-bill-billed-by"
                  data-testid="edit-bill-billed-by-select"
                  value={editBilledBySelection}
                  onChange={(e) => {
                    setEditBilledBySelection(e.target.value);
                  }}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 font-medium"
                >
                  <option value={billedByOptions.defaultName}>
                    {billedByOptions.defaultName}
                  </option>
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

              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3 text-left font-semibold">
                        {t(lang, 'qualityProductCol')}
                      </th>
                      <th className="py-2 px-3 text-right font-semibold">
                        {t(lang, 'combinedYarnWeightCol')}
                      </th>
                      <th className="py-2 px-3 text-right font-semibold">
                        {t(lang, 'manualRateCol')}
                      </th>
                      <th className="py-2 px-3 text-right font-semibold">
                        {t(lang, 'taxableAmountCol')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {editingPreview.lineItems.map((item) => (
                      <tr key={item.qualityName}>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          {item.qualityName}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {formatIndianNumber(item.dispatchKg, 2)} kg
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <span className="text-slate-500 font-mono">₹</span>
                            <input
                              type="number"
                              min={0.5}
                              step="0.5"
                              aria-label={`Edit rate for ${item.qualityName}`}
                              value={editRatesMap[item.qualityName] ?? ''}
                              onChange={(e) =>
                                setEditRatesMap((prev) => ({
                                  ...prev,
                                  [item.qualityName]: e.target.value,
                                }))
                              }
                              className="w-24 px-2 py-1 text-xs font-mono text-right border border-slate-300 rounded"
                            />
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {formatCurrencyInr(item.amountInr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-700">
                  <span>{t(lang, 'taxableAmountCol')}</span>
                  <span className="font-mono font-semibold">
                    {formatCurrencyInr(editingPreview.totals.subtotalInr)}
                  </span>
                </div>
                <div className="flex justify-between text-blue-800">
                  <span>{t(lang, 'gstFixedCol')}</span>
                  <span className="font-mono font-semibold">
                    {formatCurrencyInr(editingPreview.totals.gstAmountInr)}
                  </span>
                </div>
                <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                  <span>{t(lang, 'totalAmount')}</span>
                  <span className="font-mono" data-testid="edit-modal-grand-total">
                    {formatCurrencyInr(editingPreview.totals.totalAmountInr)}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingBill(null)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={handleSaveEditedRates}
                data-testid="save-edited-rates-btn"
                className="px-4 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] rounded hover:bg-blue-800"
              >
                {lang === 'hi' ? 'दरें सहेजें' : 'Save Rates'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Manage Billed by Parties (Add & Delete) */}
      <BilledByPartyModal
        open={manageBilledByOpen}
        billedByParties={billedByParties}
        bills={bills}
        selectedName={effectiveBilledByPartyName || DEFAULT_BILLED_BY_PARTY_NAME}
        canManage={canCreateOrEditBills}
        lang={lang}
        onClose={() => setManageBilledByOpen(false)}
        onSelectName={(name) => {
          setBilledBySelection(name);
          setGenNotice('');
        }}
        onAddBilledByParty={onAddBilledByParty}
        onDeleteBilledByParty={onDeleteBilledByParty}
      />
    </div>
  );
};
