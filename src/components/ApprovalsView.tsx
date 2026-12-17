import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Cog, ReceiptText, ShieldCheck, Trash2, Wallet, X } from 'lucide-react';
import type { Expenditure, Language, Machine, MonthlyBill, UserRole, YarnEntry } from '../types/textile';
import { t } from '../i18n/translations';
import {
  findDuplicateEntry,
  formatCurrencyInr,
  formatIndianNumber,
  formatPackageLabel,
  MACHINE_TYPE_CATALOG,
} from '../utils/yarnMath';

interface ApprovalsViewProps {
  entries: YarnEntry[];
  bills: MonthlyBill[];
  expenditures: Expenditure[];
  machines: Machine[];
  activeRole: UserRole;
  lang: Language;
  onApprove: (entryId: string, duplicateConfirmed?: boolean) => void;
  onReject: (entryId: string, reason: string) => void;
  onApproveDeleteEntry: (entryId: string) => void;
  onRejectDeleteEntry: (entryId: string, reason: string) => void;
  onApproveExpenditure: (expenditureId: string) => void;
  onRejectExpenditure: (expenditureId: string, reason: string) => void;
  onApproveDeleteExpenditure: (expenditureId: string) => void;
  onRejectDeleteExpenditure: (expenditureId: string, reason: string) => void;
  onApproveMachine: (machineId: string) => void;
  onRejectMachine: (machineId: string, reason: string) => void;
  onApproveDeleteMachine: (machineId: string) => void;
  onRejectDeleteMachine: (machineId: string, reason: string) => void;
  onApproveBillPaid: (billId: string) => void;
  onRejectBillPaid: (billId: string, reason: string) => void;
}

export const ApprovalsView: React.FC<ApprovalsViewProps> = ({
  entries,
  bills,
  expenditures,
  machines,
  activeRole,
  lang,
  onApprove,
  onReject,
  onApproveDeleteEntry,
  onRejectDeleteEntry,
  onApproveExpenditure,
  onRejectExpenditure,
  onApproveDeleteExpenditure,
  onRejectDeleteExpenditure,
  onApproveMachine,
  onRejectMachine,
  onApproveDeleteMachine,
  onRejectDeleteMachine,
  onApproveBillPaid,
  onRejectBillPaid,
}) => {
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectingDeleteEntryId, setRejectingDeleteEntryId] = useState<string | null>(null);
  const [rejectDeleteEntryReason, setRejectDeleteEntryReason] = useState('');
  const [rejectingExpKey, setRejectingExpKey] = useState<string | null>(null);
  const [rejectExpReason, setRejectExpReason] = useState('');
  const [rejectingMachKey, setRejectingMachKey] = useState<string | null>(null);
  const [rejectMachReason, setRejectMachReason] = useState('');
  const [rejectingBillId, setRejectingBillId] = useState<string | null>(null);
  const [rejectBillReason, setRejectBillReason] = useState('');
  const [confirmedDuplicateIds, setConfirmedDuplicateIds] = useState<Record<string, boolean>>({});

  const canApprove = activeRole === 'admin' || activeRole === 'approver';

  const pendingEntries = useMemo(
    () => entries.filter((e) => e.status === 'pending').sort((a, b) => b.createdAtMs - a.createdAtMs),
    [entries]
  );

  const pendingDeleteEntries = useMemo(
    () =>
      entries
        .filter((e) => e.deleteApprovalStatus === 'pending')
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
    [entries]
  );

  const pendingExpenditureAddItems = useMemo(
    () =>
      expenditures
        .filter((ex) => ex.status === 'pending')
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [expenditures]
  );

  const pendingExpenditureDeleteItems = useMemo(
    () =>
      expenditures
        .filter((ex) => ex.deleteApprovalStatus === 'pending')
        .sort((a, b) => (b.updatedAtMs ?? b.createdAtMs) - (a.updatedAtMs ?? a.createdAtMs)),
    [expenditures]
  );

  const pendingExpenditureTotalCount =
    pendingExpenditureAddItems.length + pendingExpenditureDeleteItems.length;

  const pendingPaidBills = useMemo(
    () =>
      bills.filter(
        (b) => b.paymentStatus !== 'paid' && b.paymentApprovalStatus === 'pending'
      ),
    [bills]
  );

  const pendingMachineAddItems = useMemo(
    () =>
      machines
        .filter((m) => m.approvalStatus === 'pending')
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [machines]
  );

  const pendingMachineDeleteItems = useMemo(
    () =>
      machines
        .filter((m) => m.deleteApprovalStatus === 'pending')
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
    [machines]
  );

  const pendingMachineTotalCount =
    pendingMachineAddItems.length + pendingMachineDeleteItems.length;

  const reviewedEntries = useMemo(
    () =>
      entries
        .filter((e) => e.status !== 'pending')
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        .slice(0, 12),
    [entries]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{t(lang, 'approvalsTitle')}</h1>
        <p className="text-xs text-slate-600 mt-1">{t(lang, 'approvalsSubtitle')}</p>
      </div>

      {!canApprove && (
        <div className="bg-amber-50 border border-amber-200 rounded-md px-4 py-3 text-xs font-medium text-amber-900">
          {t(lang, 'onlyApproverCanApprove')}
        </div>
      )}

      {/* 0. Machine Approvals Queue (Add & Delete) - shown when active */}
      {pendingMachineTotalCount > 0 && (
        <div
          className="bg-white border border-slate-200 rounded-lg overflow-hidden"
          data-testid="machine-approvals-queue"
        >
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Cog className="w-4 h-4 text-blue-700" />
              <span>
                {t(lang, 'machineApprovalsTitle')} ({pendingMachineTotalCount})
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t(lang, 'machineApprovalsSubtitle')}</p>
          </div>
          <div className="divide-y divide-slate-100">
            {pendingMachineAddItems.map((m) => {
              const key = `add:${m.id}`;
              const isRejecting = rejectingMachKey === key;
              return (
                <div
                  key={key}
                  data-testid={`pending-machine-add-${m.id}`}
                  className="px-5 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 text-[11px] font-semibold">
                      <span className="text-blue-700">{t(lang, 'newAddBadge')}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-700">{MACHINE_TYPE_CATALOG[m.machineType].label}</span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-slate-900">{m.code}</span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">{m.name}</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Spindles: <span className="font-mono">{m.spindleCount ?? 'TBD'}</span> · Est. Output:{' '}
                      <span className="font-mono">{m.estimatedDailyKg} kg/24h</span> · Added by {m.createdByName}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isRejecting ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={rejectMachReason}
                          onChange={(e) => setRejectMachReason(e.target.value)}
                          placeholder={t(lang, 'rejectionReasonPlaceholder')}
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                        />
                        <button
                          type="button"
                          data-testid={`confirm-reject-machine-add-${m.id}`}
                          onClick={() => {
                            onRejectMachine(m.id, rejectMachReason.trim() || 'Rejected by approver');
                            setRejectingMachKey(null);
                            setRejectMachReason('');
                          }}
                          className="px-3 py-1.5 text-xs font-semibold bg-rose-600 text-white rounded-md"
                        >
                          {t(lang, 'confirmReject')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejectingMachKey(null)}
                          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md text-slate-600"
                        >
                          {t(lang, 'cancel')}
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={!canApprove}
                          data-testid={`approve-machine-add-${m.id}`}
                          onClick={() => onApproveMachine(m.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {t(lang, 'approveMachineBtn')}
                        </button>
                        <button
                          type="button"
                          disabled={!canApprove}
                          data-testid={`reject-machine-add-${m.id}`}
                          onClick={() => {
                            setRejectingMachKey(key);
                            setRejectMachReason('');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50 disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                          {t(lang, 'rejectBtn')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}

            {pendingMachineDeleteItems.map((m) => {
              const key = `del:${m.id}`;
              const isRejecting = rejectingMachKey === key;
              return (
                <div
                  key={key}
                  data-testid={`pending-machine-delete-${m.id}`}
                  className="px-5 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 text-[11px] font-semibold">
                      <span className="text-rose-700">{t(lang, 'deleteRequestBadge')}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-700">{MACHINE_TYPE_CATALOG[m.machineType].label}</span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-slate-900">{m.code}</span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">{m.name}</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Requested by {m.deleteRequestedByName ?? 'Staff'}
                      {m.deleteReason ? (
                        <span className="text-rose-700 font-medium"> · Reason: {m.deleteReason}</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isRejecting ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={rejectMachReason}
                          onChange={(e) => setRejectMachReason(e.target.value)}
                          placeholder={t(lang, 'rejectionReasonPlaceholder')}
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                        />
                        <button
                          type="button"
                          data-testid={`confirm-reject-machine-delete-${m.id}`}
                          onClick={() => {
                            onRejectDeleteMachine(m.id, rejectMachReason.trim() || 'Deletion rejected');
                            setRejectingMachKey(null);
                            setRejectMachReason('');
                          }}
                          className="px-3 py-1.5 text-xs font-semibold bg-slate-800 text-white rounded-md"
                        >
                          {t(lang, 'confirmReject')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejectingMachKey(null)}
                          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md text-slate-600"
                        >
                          {t(lang, 'cancel')}
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={!canApprove}
                          data-testid={`approve-machine-delete-${m.id}`}
                          onClick={() => onApproveDeleteMachine(m.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-rose-600 text-white rounded-md hover:bg-rose-700 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {t(lang, 'approveDeleteBtn')}
                        </button>
                        <button
                          type="button"
                          disabled={!canApprove}
                          data-testid={`reject-machine-delete-${m.id}`}
                          onClick={() => {
                            setRejectingMachKey(key);
                            setRejectMachReason('');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                          {t(lang, 'rejectDeleteBtn')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 1. Expenditure Approvals Queue (Add & Delete) */}
      <div
        className="bg-white border border-slate-200 rounded-lg overflow-hidden"
        data-testid="expenditure-approvals-queue"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-indigo-700" />
              <span>
                {t(lang, 'expenditureApprovalsTitle')} ({pendingExpenditureTotalCount})
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t(lang, 'expenditureApprovalsSubtitle')}</p>
          </div>
        </div>

        {pendingExpenditureTotalCount === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            {lang === 'hi'
              ? 'कोई लंबित व्यय (जोड़ने या हटाने) की स्वीकृति नहीं है।'
              : 'No pending expenditure add or delete approvals.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {/* Pending Expenditure Adds */}
            {pendingExpenditureAddItems.map((exp) => {
              const rejectKey = `add-${exp.id}`;
              const isOverhead = exp.costType === 'overhead';
              return (
                <div
                  key={rejectKey}
                  data-testid={`pending-exp-add-${exp.id}`}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-blue-100 text-blue-800 border border-blue-200 rounded">
                        {t(lang, 'newAddBadge')}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-bold uppercase rounded border ${
                          isOverhead
                            ? 'bg-amber-100 text-amber-900 border-amber-200'
                            : 'bg-indigo-100 text-indigo-900 border-indigo-200'
                        }`}
                      >
                        {isOverhead ? t(lang, 'overheadShort') : t(lang, 'fixedShort')}
                      </span>
                      <span className="text-slate-600">{exp.expenseDate}</span>
                      {exp.voucherNo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-700 font-semibold">{exp.voucherNo}</span>
                        </>
                      )}
                    </div>
                    <div className="text-sm font-bold text-slate-900">
                      {exp.category} — {exp.description}
                    </div>
                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        Amount:{' '}
                        <strong className="font-mono text-slate-900">
                          {formatCurrencyInr(exp.amountInr)}
                        </strong>
                      </span>
                      {exp.expenseOwner && (
                        <span>
                          Owner: <strong className="text-slate-800">{exp.expenseOwner}</strong>
                        </span>
                      )}
                      <span>Mode: {exp.paymentMode.toUpperCase()}</span>
                      {exp.vendorName && <span>Vendor: {exp.vendorName}</span>}
                      <span>
                        Entered by <strong className="text-slate-800">{exp.createdByName}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                    {rejectingExpKey === rejectKey ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={rejectExpReason}
                          onChange={(e) => setRejectExpReason(e.target.value)}
                          placeholder={t(lang, 'rejectionReasonPlaceholder')}
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md w-48"
                        />
                        <button
                          type="button"
                          data-testid={`confirm-reject-exp-add-${exp.id}`}
                          onClick={() => {
                            onRejectExpenditure(exp.id, rejectExpReason.trim() || 'Rejected by approver');
                            setRejectingExpKey(null);
                            setRejectExpReason('');
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 rounded-md hover:bg-rose-800 whitespace-nowrap"
                        >
                          {t(lang, 'confirmReject')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejectingExpKey(null)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                        >
                          {t(lang, 'cancel')}
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          data-testid={`approve-exp-add-${exp.id}`}
                          disabled={!canApprove}
                          onClick={() => onApproveExpenditure(exp.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-green-800 rounded-md disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{t(lang, 'approveExpenditureBtn')}</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`reject-exp-add-${exp.id}`}
                          disabled={!canApprove}
                          onClick={() => {
                            setRejectingExpKey(rejectKey);
                            setRejectExpReason('');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-white border border-rose-300 rounded-md hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{t(lang, 'rejectExpenditureBtn')}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Pending Expenditure Delete Requests */}
            {pendingExpenditureDeleteItems.map((exp) => {
              const rejectKey = `del-${exp.id}`;
              const isOverhead = exp.costType === 'overhead';
              return (
                <div
                  key={rejectKey}
                  data-testid={`pending-exp-delete-${exp.id}`}
                  className="p-4 bg-rose-50/30 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-rose-100 text-rose-800 border border-rose-200 rounded">
                        {t(lang, 'deleteRequestBadge')}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-bold uppercase rounded border ${
                          isOverhead
                            ? 'bg-amber-100 text-amber-900 border-amber-200'
                            : 'bg-indigo-100 text-indigo-900 border-indigo-200'
                        }`}
                      >
                        {isOverhead ? t(lang, 'overheadShort') : t(lang, 'fixedShort')}
                      </span>
                      <span className="text-slate-600">{exp.expenseDate}</span>
                    </div>
                    <div className="text-sm font-bold text-slate-900">
                      {exp.category} — {exp.description}
                    </div>
                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        Amount:{' '}
                        <strong className="font-mono text-slate-900">
                          {formatCurrencyInr(exp.amountInr)}
                        </strong>
                      </span>
                      <span>
                        Delete requested by{' '}
                        <strong className="text-slate-800">
                          {exp.deleteRequestedByName || 'Staff'}
                        </strong>
                      </span>
                      {exp.deleteReason && (
                        <span className="text-rose-700 font-medium">Reason: {exp.deleteReason}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                    {rejectingExpKey === rejectKey ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={rejectExpReason}
                          onChange={(e) => setRejectExpReason(e.target.value)}
                          placeholder={t(lang, 'rejectionReasonPlaceholder')}
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md w-48"
                        />
                        <button
                          type="button"
                          data-testid={`confirm-reject-exp-delete-${exp.id}`}
                          onClick={() => {
                            onRejectDeleteExpenditure(
                              exp.id,
                              rejectExpReason.trim() || 'Deletion rejected by approver'
                            );
                            setRejectingExpKey(null);
                            setRejectExpReason('');
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-800 rounded-md hover:bg-slate-900 whitespace-nowrap"
                        >
                          {t(lang, 'confirmReject')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejectingExpKey(null)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                        >
                          {t(lang, 'cancel')}
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          data-testid={`approve-exp-delete-${exp.id}`}
                          disabled={!canApprove}
                          onClick={() => onApproveDeleteExpenditure(exp.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-md disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{t(lang, 'approveDeleteBtn')}</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`reject-exp-delete-${exp.id}`}
                          disabled={!canApprove}
                          onClick={() => {
                            setRejectingExpKey(rejectKey);
                            setRejectExpReason('');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{t(lang, 'rejectDeleteBtn')}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Yarn Entry Deletion Approvals Queue */}
      <div
        className="bg-white border border-slate-200 rounded-lg overflow-hidden"
        data-testid="entry-delete-approvals-queue"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-700" />
              <span>
                {t(lang, 'entryDeleteApprovalsTitle')} ({pendingDeleteEntries.length})
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t(lang, 'entryDeleteApprovalsSubtitle')}</p>
          </div>
        </div>

        {pendingDeleteEntries.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            {lang === 'hi'
              ? 'कोई लंबित एंट्री डिलीट अनुरोध नहीं है।'
              : 'No pending yarn entry deletion requests.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {pendingDeleteEntries.map((entry) => (
              <div
                key={`del-ent-${entry.id}`}
                data-testid={`pending-entry-delete-${entry.id}`}
                className="p-4 bg-rose-50/30 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-600">
                    <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-rose-100 text-rose-800 border border-rose-200 rounded">
                      {t(lang, 'deleteRequestBadge')}
                    </span>
                    <span className="font-bold text-slate-900 uppercase">{entry.entryType}</span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.entryDate}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-900">{entry.challanNo}</span>
                    {entry.lotNo && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#1D4ED8]">{entry.lotNo}</span>
                      </>
                    )}
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {entry.partyName} — {entry.productName}
                  </div>
                  <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono font-semibold text-slate-900">
                      Net: {formatIndianNumber(entry.netWeightKg, 2)} kg
                    </span>
                    <span>
                      Requested by{' '}
                      <strong className="text-slate-800">
                        {entry.deleteRequestedByName || 'Staff'}
                      </strong>
                    </span>
                    {entry.deleteReason && (
                      <span className="text-rose-700 font-medium">Reason: {entry.deleteReason}</span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                  {rejectingDeleteEntryId === entry.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={rejectDeleteEntryReason}
                        onChange={(e) => setRejectDeleteEntryReason(e.target.value)}
                        placeholder={t(lang, 'rejectionReasonPlaceholder')}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md w-48"
                      />
                      <button
                        type="button"
                        data-testid={`confirm-reject-delete-entry-${entry.id}`}
                        onClick={() => {
                          onRejectDeleteEntry(
                            entry.id,
                            rejectDeleteEntryReason.trim() || 'Deletion rejected by approver'
                          );
                          setRejectingDeleteEntryId(null);
                          setRejectDeleteEntryReason('');
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-800 rounded-md hover:bg-slate-900 whitespace-nowrap"
                      >
                        {t(lang, 'confirmReject')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectingDeleteEntryId(null)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                      >
                        {t(lang, 'cancel')}
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        data-testid={`approve-delete-entry-${entry.id}`}
                        disabled={!canApprove}
                        onClick={() => onApproveDeleteEntry(entry.id)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-md disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t(lang, 'approveDeleteBtn')}</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`reject-delete-entry-${entry.id}`}
                        disabled={!canApprove}
                        onClick={() => {
                          setRejectingDeleteEntryId(entry.id);
                          setRejectDeleteEntryReason('');
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>{t(lang, 'rejectDeleteBtn')}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Bill Payment (Paid Check) Approvals Queue */}
      <div
        className="bg-white border border-slate-200 rounded-lg overflow-hidden"
        data-testid="bill-paid-approvals-queue"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ReceiptText className="w-4 h-4 text-blue-700" />
              <span>
                {t(lang, 'paymentApprovalsTitle')} ({pendingPaidBills.length})
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t(lang, 'paymentApprovalsSubtitle')}</p>
          </div>
        </div>

        {pendingPaidBills.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            {lang === 'hi'
              ? 'कोई लंबित बिल भुगतान (Paid Check) स्वीकृति नहीं है।'
              : 'No pending bill payment (Paid Check) approvals.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {pendingPaidBills.map((bill) => (
              <div
                key={bill.id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-600">
                    <span className="font-bold text-slate-900">{bill.billNo}</span>
                    <span aria-hidden="true">·</span>
                    <span>{bill.billingMonth}</span>
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold uppercase bg-amber-100 text-amber-800 border border-amber-200 rounded">
                      {t(lang, 'paidApprovalPendingBadge')}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-slate-900">{bill.partyName}</div>
                  <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      {t(lang, 'combinedYarnWeightCol')}:{' '}
                      <strong className="font-mono text-slate-900">
                        {formatIndianNumber(bill.totalDispatchKg, 2)} kg
                      </strong>
                    </span>
                    <span>
                      {t(lang, 'totalAmount')}:{' '}
                      <strong className="font-mono text-slate-900">
                        {formatCurrencyInr(bill.totalAmountInr)}
                      </strong>{' '}
                      (Fixed 5% GST)
                    </span>
                    {bill.linkedChallanNos && bill.linkedChallanNos.length > 0 && (
                      <span>
                        Challans:{' '}
                        <span className="font-mono text-slate-800">
                          {bill.linkedChallanNos.join(', ')}
                        </span>
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Requested by <strong className="text-slate-700">{bill.paidRequestedByName || 'Accountant'}</strong>
                    {bill.paymentNote ? ` · Ref/Note: ${bill.paymentNote}` : ''}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                  {rejectingBillId === bill.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={rejectBillReason}
                        onChange={(e) => setRejectBillReason(e.target.value)}
                        placeholder={t(lang, 'rejectionReasonPlaceholder')}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md w-48"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onRejectBillPaid(bill.id, rejectBillReason.trim() || 'Payment not verified');
                          setRejectingBillId(null);
                          setRejectBillReason('');
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 rounded-md hover:bg-rose-800 whitespace-nowrap"
                      >
                        {t(lang, 'confirmReject')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectingBillId(null)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                      >
                        {t(lang, 'cancel')}
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={!canApprove}
                        onClick={() => onApproveBillPaid(bill.id)}
                        aria-label={`Approve Paid for ${bill.billNo}`}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-green-800 rounded-md disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{t(lang, 'approvePaidBtn')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!canApprove}
                        onClick={() => {
                          setRejectingBillId(bill.id);
                          setRejectBillReason('');
                        }}
                        aria-label={`Reject Paid for ${bill.billNo}`}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-white border border-rose-300 rounded-md hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>{t(lang, 'rejectPaidBtn')}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Pending Yarn Entries Queue */}
      <div
        className="bg-white border border-slate-200 rounded-lg overflow-hidden"
        data-testid="entry-add-approvals-queue"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-600" />
            <span>
              {t(lang, 'filterPending')} ({pendingEntries.length})
            </span>
          </h2>
        </div>

        {pendingEntries.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {t(lang, 'noPendingApprovals')}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {pendingEntries.map((entry) => {
              const liveMatch = findDuplicateEntry(
                {
                  partyId: entry.partyId,
                  entryType: entry.entryType,
                  entryDate: entry.entryDate,
                  challanNo: entry.challanNo,
                  barcode: entry.barcode,
                  materialType: entry.materialType,
                  polyDenier: entry.polyDenier,
                  cottonCount: entry.cottonCount,
                  netWeightKg: entry.netWeightKg,
                },
                entries,
                entry.id
              );
              const needsDupConfirm = Boolean(entry.isDuplicate || liveMatch);
              const effectiveDuplicateRemark =
                entry.duplicateRemark ||
                (liveMatch ? (lang === 'hi' ? liveMatch.remarkHi : liveMatch.remarkEn) : '');
              const dupChecked = Boolean(confirmedDuplicateIds[entry.id]);

              return (
                <div key={entry.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono">
                      <span className="font-bold text-slate-900 uppercase">{entry.entryType}</span>
                      <span aria-hidden="true">·</span>
                      <span>{entry.entryDate}</span>
                      <span aria-hidden="true">·</span>
                      <span>{entry.challanNo}</span>
                      {entry.lotNo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#1D4ED8]">{entry.lotNo}</span>
                        </>
                      )}
                      {entry.materialType === 'polyester' && entry.polyesterType && (
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded border ${
                            entry.polyesterType === 'mono'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-blue-50 text-[#1D4ED8] border-blue-200'
                          }`}
                        >
                          {entry.polyesterType === 'mono' ? 'Poly Mono' : 'Poly Filament'}
                        </span>
                      )}
                      {entry.barcode.trim() && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{entry.barcode}</span>
                        </>
                      )}
                      {needsDupConfirm && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-red-100 text-red-700 border border-red-300 rounded">
                          {t(lang, 'duplicateRemarkBadge')}
                        </span>
                      )}
                    </div>
                    <div className="text-base font-bold text-slate-900">{entry.partyName}</div>
                    <div className="text-xs text-slate-700">
                      {entry.productName} ·{' '}
                      <span className="font-mono font-medium">
                        {formatPackageLabel(entry.bagsCount, entry.materialType, entry.packageUnit, lang)}
                      </span>{' '}
                      · Entered by <span className="font-semibold">{entry.createdByName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-mono tabular-nums">
                      <span className="font-semibold text-slate-900">
                        Net: {formatIndianNumber(entry.netWeightKg, 2)} kg
                      </span>
                      <span className="text-[#1D4ED8]">
                        Polyester: {formatIndianNumber(entry.polyWeightKg, 2)} kg
                        {entry.polyDenier > 0
                          ? entry.polyDenier2 && entry.polyDenier2 > 0
                            ? ` (${entry.polyDenier}D × ${entry.polyPlies} + ${entry.polyDenier2}D × ${entry.polyPlies2 ?? 1})`
                            : ` (${entry.polyDenier}D × ${entry.polyPlies})`
                          : ''}
                      </span>
                      <span className="text-[#0F766E]">
                        Cotton: {formatIndianNumber(entry.cottonWeightKg, 2)} kg
                        {entry.cottonCount > 0
                          ? entry.cottonCount2 && entry.cottonCount2 > 0
                            ? ` (${entry.cottonCount}s × ${entry.cottonPlies} + ${entry.cottonCount2}s × ${entry.cottonPlies2 ?? 1})`
                            : ` (${entry.cottonCount}s × ${entry.cottonPlies})`
                          : ''}
                      </span>
                    </div>

                    {entry.notes && (
                      <div className="text-xs text-slate-600 pt-0.5">
                        <span className="font-semibold text-slate-700">{t(lang, 'notesLabel')}:</span> {entry.notes}
                      </div>
                    )}

                    {needsDupConfirm && (
                      <div className="mt-2.5 bg-red-50 border border-red-300 rounded-md p-3 space-y-2">
                        <div className="flex items-start gap-2 text-xs text-red-700">
                          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                          <span className="font-bold text-red-700">
                            {effectiveDuplicateRemark ||
                              (lang === 'hi'
                                ? 'डुप्लीकेट टिप्पणी: समान डेटा पहले से मौजूद है। स्वीकृतकर्ता की पुष्टि आवश्यक है।'
                                : 'Duplicate Remark: Matching record exists. Approver confirmation required.')}
                          </span>
                        </div>
                        {canApprove && (
                          <label
                            htmlFor={`dup-confirm-${entry.id}`}
                            className="flex items-start gap-2 text-xs font-semibold text-slate-900 cursor-pointer select-none pt-1"
                          >
                            <input
                              id={`dup-confirm-${entry.id}`}
                              type="checkbox"
                              checked={dupChecked}
                              onChange={(e) =>
                                setConfirmedDuplicateIds((prev) => ({
                                  ...prev,
                                  [entry.id]: e.target.checked,
                                }))
                              }
                              className="mt-0.5 h-3.5 w-3.5 rounded border-red-400 text-red-700 focus:ring-red-600"
                            />
                            <span>{t(lang, 'duplicateApproverCheckbox')}</span>
                          </label>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                    {rejectingId === entry.id ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder={t(lang, 'rejectionReasonPlaceholder')}
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md w-48"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onReject(entry.id, rejectReason.trim() || 'Rejected by approver');
                            setRejectingId(null);
                            setRejectReason('');
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 rounded-md hover:bg-rose-800 whitespace-nowrap"
                        >
                          {t(lang, 'confirmReject')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejectingId(null)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                        >
                          {t(lang, 'cancel')}
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={!canApprove || (needsDupConfirm && !dupChecked)}
                          onClick={() => onApprove(entry.id, needsDupConfirm ? dupChecked : false)}
                          aria-label={`${needsDupConfirm ? 'Confirm Duplicate and Approve' : 'Approve'} ${entry.challanNo} for ${entry.partyName}`}
                          className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-md disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap ${
                            needsDupConfirm
                              ? 'bg-amber-700 hover:bg-amber-800'
                              : 'bg-[#15803D] hover:bg-green-800'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>
                            {needsDupConfirm ? t(lang, 'duplicateConfirmApproveBtn') : t(lang, 'approveBtn')}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={!canApprove}
                          onClick={() => {
                            setRejectingId(entry.id);
                            setRejectReason('');
                          }}
                          aria-label={`Reject ${entry.challanNo} for ${entry.partyName}`}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-white border border-rose-300 rounded-md hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{t(lang, 'rejectBtn')}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Audit Trail of Reviewed Entries */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200">
          <h2 className="text-sm font-bold text-slate-900">Recent Approval Decisions</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-4 text-left font-semibold">Challan / Date</th>
                <th className="py-2.5 px-3 text-left font-semibold">Party</th>
                <th className="py-2.5 px-3 text-left font-semibold">Product</th>
                <th className="py-2.5 px-3 text-right font-semibold">Net (kg)</th>
                <th className="py-2.5 px-3 text-left font-semibold">Decision By</th>
                <th className="py-2.5 px-4 text-right font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reviewedEntries.map((ent) => (
                <tr key={ent.id}>
                  <td className="py-2.5 px-4 font-mono text-slate-700">
                    <div>
                      {ent.challanNo} · {ent.entryDate}
                    </div>
                    {ent.lotNo && (
                      <div className="text-[11px] font-semibold text-[#1D4ED8]">{ent.lotNo}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-slate-900">{ent.partyName}</td>
                  <td className="py-2.5 px-3 text-slate-600">{ent.productName}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {formatIndianNumber(ent.netWeightKg, 2)}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">
                    <div>
                      {ent.approvedByName || 'Approver'}
                      {ent.isDuplicate && ent.duplicateConfirmed && (
                        <span className="ml-1.5 font-bold text-red-700">
                          · {t(lang, 'duplicateConfirmedTag')}
                        </span>
                      )}
                      {ent.rejectionReason ? ` — ${ent.rejectionReason}` : ''}
                    </div>
                    {ent.isDuplicate && ent.duplicateRemark && (
                      <div className="mt-0.5 font-bold text-red-700">{ent.duplicateRemark}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right font-semibold">
                    <span className={ent.status === 'approved' ? 'text-emerald-700' : 'text-rose-700'}>
                      {ent.status.toUpperCase()}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

