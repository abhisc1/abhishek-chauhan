import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Building2, Check, Lock, Plus, Trash2, X } from 'lucide-react';
import type { BilledByParty, Language, MonthlyBill } from '../types/textile';
import { t } from '../i18n/translations';
import {
  DEFAULT_BILLED_BY_PARTY_ID,
  DEFAULT_BILLED_BY_PARTY_NAME,
  resolveBilledByPartyName,
  type BilledByPartyDraft,
} from '../utils/yarnMath';

interface BilledByPartyModalProps {
  open: boolean;
  billedByParties: BilledByParty[];
  bills: MonthlyBill[];
  selectedName: string;
  canManage: boolean;
  lang: Language;
  onClose: () => void;
  onSelectName: (name: string) => void;
  onAddBilledByParty: (
    draft: BilledByPartyDraft
  ) => { ok: boolean; party?: BilledByParty; error?: string };
  onDeleteBilledByParty: (partyId: string) => { ok: boolean; deletedName?: string; error?: string };
}

export const BilledByPartyModal: React.FC<BilledByPartyModalProps> = ({
  open,
  billedByParties,
  bills,
  selectedName,
  canManage,
  lang,
  onClose,
  onSelectName,
  onAddBilledByParty,
  onDeleteBilledByParty,
}) => {
  const [nameInput, setNameInput] = useState('');
  const [gstinInput, setGstinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const billCountByName = useMemo(() => {
    const counts = new Map<string, number>();
    for (const bill of bills) {
      const key = resolveBilledByPartyName(bill.billedByPartyName).toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [bills]);

  const sortedItems = useMemo(() => {
    const list = [...billedByParties];
    const hasDefault = list.some(
      (item) =>
        item.isDefault ||
        item.id === DEFAULT_BILLED_BY_PARTY_ID ||
        item.name.trim().toLowerCase() === DEFAULT_BILLED_BY_PARTY_NAME.toLowerCase()
    );
    if (!hasDefault) {
      list.unshift({
        id: DEFAULT_BILLED_BY_PARTY_ID,
        name: DEFAULT_BILLED_BY_PARTY_NAME,
        isDefault: true,
        createdBy: 'system',
        createdAtMs: 0,
        updatedAtMs: 0,
      });
    }
    return list.sort((a, b) => {
      const aDef =
        a.isDefault ||
        a.id === DEFAULT_BILLED_BY_PARTY_ID ||
        a.name.trim().toLowerCase() === DEFAULT_BILLED_BY_PARTY_NAME.toLowerCase();
      const bDef =
        b.isDefault ||
        b.id === DEFAULT_BILLED_BY_PARTY_ID ||
        b.name.trim().toLowerCase() === DEFAULT_BILLED_BY_PARTY_NAME.toLowerCase();
      if (aDef && !bDef) return -1;
      if (!aDef && bDef) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [billedByParties]);

  if (!open) return null;

  const handleSubmitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');

    const res = onAddBilledByParty({
      name: nameInput,
      gstin: gstinInput,
    });
    if (!res.ok || !res.party) {
      setErrorMsg(
        res.error ||
          (lang === 'hi'
            ? 'बिलकर्ता पार्टी नहीं जोड़ी जा सकी।'
            : 'Could not add Billed by Party.')
      );
      return;
    }

    onSelectName(res.party.name);
    setNameInput('');
    setGstinInput('');
    setConfirmDeleteId(null);
    setStatusMsg(
      lang === 'hi'
        ? `"${res.party.name}" जोड़ा गया और बिलिंग के लिए चुना गया।`
        : `Added "${res.party.name}" and selected it for billing.`
    );
  };

  const handleConfirmDelete = (item: BilledByParty) => {
    setErrorMsg('');
    setStatusMsg('');
    const res = onDeleteBilledByParty(item.id);
    if (!res.ok) {
      setErrorMsg(
        res.error ||
          (lang === 'hi'
            ? 'बिलकर्ता पार्टी हटाई नहीं जा सकी।'
            : 'Could not delete Billed by Party.')
      );
      setConfirmDeleteId(null);
      return;
    }
    if (selectedName.trim().toLowerCase() === item.name.trim().toLowerCase()) {
      onSelectName(DEFAULT_BILLED_BY_PARTY_NAME);
    }
    setConfirmDeleteId(null);
    setStatusMsg(
      lang === 'hi'
        ? `"${item.name}" को बिलकर्ता पार्टी सूची से हटा दिया गया।`
        : `Deleted "${item.name}" from Billed by Party list.`
    );
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-billed-by-title"
      data-testid="manage-billed-by-modal"
    >
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#1D4ED8]" />
            <div>
              <h3 id="manage-billed-by-title" className="text-sm font-bold text-slate-900">
                {t(lang, 'manageBilledByTitle')}
              </h3>
              <p className="text-[11px] text-slate-500">
                {lang === 'hi'
                  ? 'बिलिंग फर्म जोड़ें या हटाएँ। डिफ़ॉल्ट चयन हमेशा Neelam Textile रहता है।'
                  : 'Add or delete billing firms. Default selection is Neelam Textile.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close manage Billed by Parties modal"
            className="p-1 text-slate-500 hover:text-slate-800 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 overflow-y-auto">
          {/* Add New Billed by Party Form */}
          {canManage && (
            <form
              onSubmit={handleSubmitAdd}
              className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2.5"
              data-testid="add-billed-by-form"
            >
              <div className="text-xs font-bold text-slate-800">
                {lang === 'hi' ? 'नई बिलकर्ता पार्टी जोड़ें' : 'Add New Billed by Party'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-7">
                  <label
                    htmlFor="new-billed-by-name"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    {lang === 'hi' ? 'फर्म / पार्टी का नाम *' : 'Firm / Party Name *'}
                  </label>
                  <input
                    id="new-billed-by-name"
                    data-testid="new-billed-by-name-input"
                    type="text"
                    maxLength={120}
                    value={nameInput}
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder={
                      lang === 'hi' ? 'जैसे: Neelam Yarns LLP' : 'e.g. Neelam Yarns LLP'
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label
                    htmlFor="new-billed-by-gstin"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    {lang === 'hi' ? 'GSTIN (वैकल्पिक)' : 'GSTIN (Optional)'}
                  </label>
                  <input
                    id="new-billed-by-gstin"
                    data-testid="new-billed-by-gstin-input"
                    type="text"
                    maxLength={20}
                    value={gstinInput}
                    onChange={(e) => setGstinInput(e.target.value.toUpperCase())}
                    placeholder="24AABCN..."
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  data-testid="add-billed-by-submit-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-blue-800 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t(lang, 'addBilledByPartyBtn')}</span>
                </button>
              </div>
            </form>
          )}

          {errorMsg && (
            <div
              role="alert"
              data-testid="billed-by-modal-error"
              className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded px-3 py-2"
            >
              {errorMsg}
            </div>
          )}

          {statusMsg && (
            <div
              data-testid="billed-by-modal-status"
              className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-3 py-2"
            >
              {statusMsg}
            </div>
          )}

          {/* Saved Billed by Parties List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-slate-800">
                {lang === 'hi' ? 'सहेजी गई बिलकर्ता पार्टियाँ' : 'Saved Billed by Parties'} (
                {sortedItems.length})
              </div>
              <span className="text-[11px] text-slate-500">
                {lang === 'hi'
                  ? 'पुराने बिल सुरक्षित रहेंगे'
                  : 'Existing bills stay intact'}
              </span>
            </div>

            <div
              className="divide-y divide-slate-200 border border-slate-200 rounded-md overflow-hidden"
              data-testid="billed-by-parties-list"
            >
              {sortedItems.map((item) => {
                const isDefaultItem =
                  item.isDefault ||
                  item.id === DEFAULT_BILLED_BY_PARTY_ID ||
                  item.name.trim().toLowerCase() === DEFAULT_BILLED_BY_PARTY_NAME.toLowerCase();
                const isSelected =
                  selectedName.trim().toLowerCase() === item.name.trim().toLowerCase();
                const usedCount = billCountByName.get(item.name.trim().toLowerCase()) ?? 0;
                const isConfirming = confirmDeleteId === item.id;

                return (
                  <div
                    key={item.id}
                    data-testid={`billed-by-item-${item.id}`}
                    className={`px-3 py-2.5 flex items-center justify-between gap-2 text-xs ${
                      isSelected ? 'bg-blue-50/50' : 'bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900 truncate">{item.name}</span>
                        {isDefaultItem && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded">
                            <Lock className="w-2.5 h-2.5" />
                            <span>{lang === 'hi' ? 'डिफ़ॉल्ट' : 'Default'}</span>
                          </span>
                        )}
                        {isSelected && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold bg-blue-100 text-blue-800 border border-blue-200 rounded">
                            <Check className="w-2.5 h-2.5" />
                            <span>{lang === 'hi' ? 'चयनित' : 'Selected'}</span>
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                        {item.gstin && <span className="font-mono">GSTIN: {item.gstin}</span>}
                        <span>
                          {usedCount}{' '}
                          {lang === 'hi'
                            ? 'बिल में उपयोग'
                            : usedCount === 1
                            ? 'bill issued'
                            : 'bills issued'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isSelected && !isConfirming && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectName(item.name);
                            onClose();
                          }}
                          className="px-2 py-1 text-[11px] font-semibold text-blue-700 bg-white border border-blue-200 rounded hover:bg-blue-50 whitespace-nowrap"
                        >
                          {lang === 'hi' ? 'चुनें' : 'Select'}
                        </button>
                      )}

                      {canManage && !isDefaultItem && !isConfirming && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          aria-label={`Delete Billed by Party ${item.name}`}
                          data-testid={`delete-billed-by-${item.id}`}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded hover:bg-rose-100 whitespace-nowrap"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{t(lang, 'deleteBilledByPartyBtn')}</span>
                        </button>
                      )}

                      {canManage && !isDefaultItem && isConfirming && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleConfirmDelete(item)}
                            data-testid={`confirm-delete-billed-by-${item.id}`}
                            className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-700 rounded hover:bg-rose-800 whitespace-nowrap"
                          >
                            {lang === 'hi' ? 'पक्का हटाएँ' : 'Confirm Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
                          >
                            {t(lang, 'cancel')}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
          >
            {lang === 'hi' ? 'बंद करें' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
};
