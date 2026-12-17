import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import {
  EXPENSE_OWNER_OTHER_VALUE,
  EXPENSE_OWNER_PRESETS,
  type ExpenditureCostType,
  type ExpenditurePaymentMode,
  type Language,
} from '../types/textile';
import { t } from '../i18n/translations';
import {
  FIXED_EXPENSE_CATEGORIES,
  OVERHEAD_EXPENSE_CATEGORIES,
} from '../utils/yarnMath';
import type { NewExpenditureDraft } from './ExpenditureView';

const PAYMENT_MODES: { value: ExpenditurePaymentMode; labelEn: string; labelHi: string }[] = [
  { value: 'bank', labelEn: 'Bank Transfer / NEFT', labelHi: 'बैंक ट्रांसफर / NEFT' },
  { value: 'upi', labelEn: 'UPI', labelHi: 'UPI' },
  { value: 'cash', labelEn: 'Cash', labelHi: 'नकद (Cash)' },
  { value: 'cheque', labelEn: 'Cheque', labelHi: 'चेक (Cheque)' },
];

interface ExpenditureModalProps {
  isOpen: boolean;
  todayIso: string;
  defaultCostType?: ExpenditureCostType;
  isAdminRole: boolean;
  canCreate: boolean;
  lang: Language;
  onClose: () => void;
  onShowError: (title: string, message: string) => void;
  onSubmitDraft: (draft: NewExpenditureDraft, isVeto?: boolean) => boolean;
}

export const ExpenditureModal: React.FC<ExpenditureModalProps> = ({
  isOpen,
  todayIso,
  defaultCostType = 'overhead',
  isAdminRole,
  canCreate,
  lang,
  onClose,
  onShowError,
  onSubmitDraft,
}) => {
  const [costType, setCostType] = useState<ExpenditureCostType>(defaultCostType);
  const [expenseDate, setExpenseDate] = useState<string>(todayIso);
  const [category, setCategory] = useState<string>(
    defaultCostType === 'overhead'
      ? OVERHEAD_EXPENSE_CATEGORIES[0]
      : FIXED_EXPENSE_CATEGORIES[0]
  );
  const [description, setDescription] = useState<string>('');
  const [vendorName, setVendorName] = useState<string>('');
  const [voucherNo, setVoucherNo] = useState<string>('');
  const [amountInput, setAmountInput] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<ExpenditurePaymentMode>('bank');
  const [expenseOwnerChoice, setExpenseOwnerChoice] = useState<string>(EXPENSE_OWNER_PRESETS[0]);
  const [customExpenseOwner, setCustomExpenseOwner] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [useVetoOverride, setUseVetoOverride] = useState<boolean>(false);

  // Sync default cost type when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setCostType(defaultCostType);
    const nextList =
      defaultCostType === 'overhead'
        ? OVERHEAD_EXPENSE_CATEGORIES
        : FIXED_EXPENSE_CATEGORIES;
    setCategory(nextList[0]);
    setExpenseDate(todayIso);
    setExpenseOwnerChoice(EXPENSE_OWNER_PRESETS[0]);
    setCustomExpenseOwner('');
    setUseVetoOverride(false);
  }, [defaultCostType, isOpen, todayIso]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const activeCategories =
    costType === 'overhead' ? OVERHEAD_EXPENSE_CATEGORIES : FIXED_EXPENSE_CATEGORIES;

  const handleSelectCostType = (nextType: ExpenditureCostType) => {
    setCostType(nextType);
    const nextList =
      nextType === 'overhead' ? OVERHEAD_EXPENSE_CATEGORIES : FIXED_EXPENSE_CATEGORIES;
    if (!nextList.includes(category)) {
      setCategory(nextList[0]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) {
      onShowError(t(lang, 'errorPopupTitle'), t(lang, 'expenditureReadOnlyNotice'));
      return;
    }

    const cleanDate = expenseDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      onShowError(
        t(lang, 'errorPopupTitle'),
        lang === 'hi'
          ? 'कृपया सही व्यय दिनांक (YYYY-MM-DD) चुनें।'
          : 'Please select a valid expense date (YYYY-MM-DD).'
      );
      return;
    }

    const cleanCategory = category.trim();
    if (cleanCategory.length < 2 || cleanCategory.length > 80) {
      onShowError(
        t(lang, 'errorPopupTitle'),
        lang === 'hi'
          ? 'कृपया व्यय श्रेणी (2–80 अक्षर) चुनें।'
          : 'Please select a valid expense category (2–80 characters).'
      );
      return;
    }

    const cleanDesc = description.trim();
    if (cleanDesc.length < 2 || cleanDesc.length > 160) {
      onShowError(
        t(lang, 'errorPopupTitle'),
        lang === 'hi'
          ? 'कृपया व्यय विवरण (कम से कम 2 अक्षर) दर्ज करें।'
          : 'Please enter an expense description (2–160 characters).'
      );
      return;
    }

    const parsedAmount = Number(amountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 100000000) {
      onShowError(
        t(lang, 'errorPopupTitle'),
        lang === 'hi'
          ? 'कृपया 0 से अधिक वैध राशि (₹) दर्ज करें।'
          : 'Please enter a valid amount greater than ₹0.'
      );
      return;
    }

    const resolvedOwner =
      expenseOwnerChoice === EXPENSE_OWNER_OTHER_VALUE
        ? customExpenseOwner.replace(/\s+/g, ' ').trim().slice(0, 100)
        : expenseOwnerChoice;
    if (resolvedOwner.length < 2 || resolvedOwner.length > 100) {
      onShowError(
        t(lang, 'errorPopupTitle'),
        lang === 'hi'
          ? 'कृपया व्यय स्वामी का नाम (कम से कम 2 अक्षर) दर्ज करें।'
          : 'Please enter a valid custom expense owner name (2–100 characters).'
      );
      return;
    }

    const saved = onSubmitDraft(
      {
        expenseDate: cleanDate,
        costType,
        category: cleanCategory,
        expenseOwner: resolvedOwner,
        description: cleanDesc,
        vendorName: vendorName.trim().slice(0, 100) || undefined,
        voucherNo: voucherNo.trim().slice(0, 40) || undefined,
        amountInr: parsedAmount,
        paymentMode,
        notes: notes.trim().slice(0, 240) || undefined,
      },
      isAdminRole && useVetoOverride
    );

    if (saved) {
      setDescription('');
      setVendorName('');
      setVoucherNo('');
      setAmountInput('');
      setExpenseOwnerChoice(EXPENSE_OWNER_PRESETS[0]);
      setCustomExpenseOwner('');
      setNotes('');
      setUseVetoOverride(false);
      onClose();
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expenditure-modal-title"
      data-testid="expenditure-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200">
          <div>
            <h2
              id="expenditure-modal-title"
              className="text-base font-bold text-slate-900 tracking-tight"
            >
              {t(lang, 'addExpenditure')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 flex items-start gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
              <span>{t(lang, 'expenditureApprovalNotice')}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(lang, 'cancel')}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form data-testid="expenditure-form" onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Cost Classification Selector (Clean Two-Column Radio Cards, Zero Pill Badges) */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-2">
              {t(lang, 'costTypeLabel')}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                data-testid="cost-type-overhead"
                aria-pressed={costType === 'overhead'}
                onClick={() => handleSelectCostType('overhead')}
                className={`text-left p-3 rounded-lg border transition-all ${
                  costType === 'overhead'
                    ? 'bg-amber-50/70 border-amber-500 ring-1 ring-amber-500'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 text-amber-600" />
                    {t(lang, 'overheadCost')}
                  </span>
                  <span
                    className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${
                      costType === 'overhead'
                        ? 'border-amber-600'
                        : 'border-slate-300'
                    }`}
                  >
                    {costType === 'overhead' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                    )}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                  {t(lang, 'overheadCostHint')}
                </p>
              </button>

              <button
                type="button"
                data-testid="cost-type-fixed"
                aria-pressed={costType === 'fixed'}
                onClick={() => handleSelectCostType('fixed')}
                className={`text-left p-3 rounded-lg border transition-all ${
                  costType === 'fixed'
                    ? 'bg-indigo-50/70 border-indigo-500 ring-1 ring-indigo-500'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                    {t(lang, 'fixedCost')}
                  </span>
                  <span
                    className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${
                      costType === 'fixed'
                        ? 'border-indigo-600'
                        : 'border-slate-300'
                    }`}
                  >
                    {costType === 'fixed' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                    )}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                  {t(lang, 'fixedCostHint')}
                </p>
              </button>
            </div>
          </div>

          {/* Primary Financial Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="exp-date" className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'expenseDateLabel')}
              </label>
              <input
                id="exp-date"
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="exp-category" className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'expenseCategoryLabel')}
              </label>
              <select
                id="exp-category"
                data-testid="exp-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {activeCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="exp-amount" className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'amountInrLabel')}
              </label>
              <input
                id="exp-amount"
                data-testid="exp-amount-input"
                type="number"
                min="1"
                max="100000000"
                step="0.01"
                required
                placeholder="e.g. 24500"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="exp-mode" className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'paymentModeLabel')}
              </label>
              <select
                id="exp-mode"
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as ExpenditurePaymentMode)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {lang === 'hi' ? m.labelHi : m.labelEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Expenses Owner Selector + Optional Custom Owner */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="exp-owner" className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'expenseOwnerLabel')}
              </label>
              <select
                id="exp-owner"
                data-testid="exp-owner-select"
                value={expenseOwnerChoice}
                onChange={(e) => setExpenseOwnerChoice(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {EXPENSE_OWNER_PRESETS.map((owner) => (
                  <option key={owner} value={owner}>
                    {owner}
                  </option>
                ))}
                <option value={EXPENSE_OWNER_OTHER_VALUE}>
                  {t(lang, 'expenseOwnerCustomOption')}
                </option>
              </select>
            </div>

            {expenseOwnerChoice === EXPENSE_OWNER_OTHER_VALUE && (
              <div>
                <label
                  htmlFor="exp-custom-owner"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t(lang, 'customExpenseOwnerLabel')}
                </label>
                <input
                  id="exp-custom-owner"
                  data-testid="exp-custom-owner-input"
                  type="text"
                  required
                  maxLength={100}
                  placeholder={t(lang, 'customExpenseOwnerPlaceholder')}
                  value={customExpenseOwner}
                  onChange={(e) => setCustomExpenseOwner(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}
          </div>

          {/* Description & Reference Metadata */}
          <div>
            <label htmlFor="exp-desc" className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'expenseDescriptionLabel')}
            </label>
            <input
              id="exp-desc"
              data-testid="exp-description-input"
              type="text"
              required
              maxLength={160}
              placeholder={t(lang, 'expenseDescriptionPlaceholder')}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="exp-vendor" className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'vendorPayeeLabel')}
              </label>
              <input
                id="exp-vendor"
                data-testid="exp-vendor-input"
                type="text"
                maxLength={100}
                placeholder={t(lang, 'vendorPayeePlaceholder')}
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="exp-voucher" className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'voucherNoLabel')}
              </label>
              <input
                id="exp-voucher"
                data-testid="exp-voucher-input"
                type="text"
                maxLength={40}
                placeholder={t(lang, 'voucherNoPlaceholder')}
                value={voucherNo}
                onChange={(e) => setVoucherNo(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="exp-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'notesLabel')}
            </label>
            <input
              id="exp-notes"
              type="text"
              maxLength={240}
              placeholder={
                lang === 'hi'
                  ? 'अतिरिक्त टिप्पणी (वैकल्पिक)...'
                  : 'Optional remarks / machine reference...'
              }
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {/* Admin Veto Override (Add only — Veto Delete lives exclusively in Control Bar) */}
          {isAdminRole && (
            <label
              htmlFor="exp-veto-toggle"
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-xs font-semibold cursor-pointer select-none transition-colors ${
                useVetoOverride
                  ? 'bg-rose-50 border-rose-300 text-rose-800'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100/70'
              }`}
            >
              <input
                id="exp-veto-toggle"
                data-testid="exp-veto-toggle"
                type="checkbox"
                checked={useVetoOverride}
                onChange={(e) => setUseVetoOverride(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-rose-700 focus:ring-rose-600"
              />
              <span>{t(lang, 'expenditureVetoToggle')}</span>
            </label>
          )}

          {/* Modal Footer */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              {t(lang, 'cancel')}
            </button>
            <button
              type="submit"
              data-testid="save-expenditure-btn"
              className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isAdminRole && useVetoOverride
                  ? 'bg-rose-700 hover:bg-rose-800'
                  : 'bg-[#1D4ED8] hover:bg-blue-800'
              }`}
            >
              {isAdminRole && useVetoOverride ? (
                <ShieldAlert className="w-3.5 h-3.5" />
              ) : (
                <PlusCircle className="w-3.5 h-3.5" />
              )}
              <span>
                {isAdminRole && useVetoOverride
                  ? t(lang, 'saveVetoExpenditureBtn')
                  : t(lang, 'saveExpenditureBtn')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
