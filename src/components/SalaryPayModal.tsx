import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type {
  ExpenditurePaymentMode,
  Language,
  StaffMonthlyPayrollRow,
} from '../types/textile';
import { formatCurrencyInr, round2 } from '../utils/yarnMath';

export interface SalaryAdjustmentPayload {
  productionKg?: number;
  bonusInr: number;
  advanceDeductionInr: number;
  otherDeductionInr: number;
  paidAmountInr: number;
  paymentMode: ExpenditurePaymentMode;
  paidDate: string;
  notes?: string;
}

interface SalaryPayModalProps {
  row: StaffMonthlyPayrollRow | null;
  todayIso: string;
  lang: Language;
  onClose: () => void;
  onSave: (row: StaffMonthlyPayrollRow, payload: SalaryAdjustmentPayload) => void;
}

export const SalaryPayModal: React.FC<SalaryPayModalProps> = ({
  row,
  todayIso,
  lang,
  onClose,
  onSave,
}) => {
  const [productionKg, setProductionKg] = useState('0');
  const [bonusInr, setBonusInr] = useState('0');
  const [advanceDeductionInr, setAdvanceDeductionInr] = useState('0');
  const [otherDeductionInr, setOtherDeductionInr] = useState('0');
  const [paidAmountInr, setPaidAmountInr] = useState('0');
  const [paymentMode, setPaymentMode] = useState<ExpenditurePaymentMode>('bank');
  const [paidDate, setPaidDate] = useState(todayIso);
  const [notes, setNotes] = useState('');
  const [errorText, setErrorText] = useState('');

  useEffect(() => {
    if (!row) return;
    setProductionKg(String(row.productionKg));
    setBonusInr(String(row.bonusInr));
    setAdvanceDeductionInr(String(row.advanceDeductionInr));
    setOtherDeductionInr(String(row.otherDeductionInr));
    setPaidAmountInr(String(row.paidAmountInr));
    setPaymentMode(row.paymentMode ?? 'bank');
    setPaidDate(row.paidDate ?? todayIso);
    setNotes(row.notes ?? '');
    setErrorText('');
  }, [row, todayIso]);

  if (!row) return null;

  const parsedProductionKg = row.isMachineStaff ? Math.max(0, Number(productionKg) || 0) : 0;
  const parsedBonus = Math.max(0, Number(bonusInr) || 0);
  const parsedAdvance = Math.max(0, Number(advanceDeductionInr) || 0);
  const parsedOther = Math.max(0, Number(otherDeductionInr) || 0);
  const parsedPaid = Math.max(0, Number(paidAmountInr) || 0);

  const previewGross = row.isMachineStaff
    ? round2(parsedProductionKg * row.productionRatePerKgInr)
    : row.grossEarnedInr;

  const previewNet = round2(
    Math.max(0, previewGross + row.overtimePayInr + parsedBonus - parsedAdvance - parsedOther)
  );
  const previewBalance = round2(Math.max(0, previewNet - parsedPaid));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (row.isMachineStaff && (!Number.isFinite(parsedProductionKg) || parsedProductionKg < 0 || parsedProductionKg > 1000000)) {
      setErrorText(
        lang === 'hi'
          ? 'मासिक उत्पादन (kg) 0 से 10,00,000 kg के बीच होना चाहिए।'
          : 'Monthly production (kg) must be between 0 and 1,000,000 kg.'
      );
      return;
    }
    if (!Number.isFinite(parsedPaid) || parsedPaid < 0) {
      setErrorText(
        lang === 'hi'
          ? 'भुगतान राशि 0 या उससे अधिक होनी चाहिए।'
          : 'Paid amount must be ₹0 or greater.'
      );
      return;
    }
    if (parsedPaid > previewNet + 1) {
      setErrorText(
        lang === 'hi'
          ? `भुगतान राशि शुद्ध देय वेतन (${formatCurrencyInr(previewNet)}) से अधिक नहीं हो सकती।`
          : `Paid amount cannot exceed Net Payable (${formatCurrencyInr(previewNet)}).`
      );
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidDate)) {
      setErrorText(lang === 'hi' ? 'मान्य भुगतान तारीख चुनें।' : 'Please select a valid payment date.');
      return;
    }
    onSave(row, {
      productionKg: row.isMachineStaff ? round2(parsedProductionKg) : undefined,
      bonusInr: round2(parsedBonus),
      advanceDeductionInr: round2(parsedAdvance),
      otherDeductionInr: round2(parsedOther),
      paidAmountInr: round2(parsedPaid),
      paymentMode,
      paidDate,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="salary-pay-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="salary-pay-modal-title" className="text-sm font-bold text-slate-900">
              {lang === 'hi' ? 'वेतन समायोजन व भुगतान' : 'Salary Settlement & Adjustment'} — {row.staff.fullName}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">
              {row.staff.empCode} · {row.salaryMonth} ·{' '}
              {row.isMachineStaff
                ? lang === 'hi'
                  ? `उत्पादन वेतन (₹${row.productionRatePerKgInr.toFixed(2)}/kg)`
                  : `Production Pay (₹${row.productionRatePerKgInr.toFixed(2)}/kg)`
                : `${lang === 'hi' ? 'फिक्स्ड पे' : 'Fixed Pay'} (${row.payableDays} / ${row.daysInMonth} ${
                    lang === 'hi' ? 'देय दिन' : 'payable days'
                  })`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close salary settlement modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4 overflow-y-auto">
          {errorText && (
            <div
              role="alert"
              data-testid="salary-modal-error"
              className="px-3 py-2 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-md"
            >
              {errorText}
            </div>
          )}

          {/* Production or Attendance & Earnings Breakdown */}
          <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <div className="text-[11px] text-slate-500">
                {row.isMachineStaff
                  ? lang === 'hi'
                    ? 'मासिक उत्पादन'
                    : 'Production (kg)'
                  : lang === 'hi'
                  ? 'उपस्थिति'
                  : 'Attendance'}
              </div>
              <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                {row.isMachineStaff
                  ? `${parsedProductionKg.toLocaleString('en-IN')} kg`
                  : `${row.presentDays}P · ${row.halfDays}HD · ${row.absentDays}A`}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">
                {row.isMachineStaff
                  ? lang === 'hi'
                    ? 'उत्पादन वेतन'
                    : 'Production Earned'
                  : lang === 'hi'
                  ? 'अर्जित मूल वेतन'
                  : 'Earned Basic'}
              </div>
              <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                {formatCurrencyInr(previewGross)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">
                {lang === 'hi' ? `OT (${row.overtimeHours}h)` : `OT Pay (${row.overtimeHours}h)`}
              </div>
              <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                {formatCurrencyInr(row.overtimePayInr)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">{lang === 'hi' ? 'शुद्ध देय' : 'Net Payable'}</div>
              <div className="font-mono font-bold text-[#1D4ED8] tabular-nums mt-0.5">
                {formatCurrencyInr(previewNet)}
              </div>
            </div>
          </div>

          {row.isMachineStaff && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-blue-50/50 border border-blue-200/80 rounded-md p-3">
              <div>
                <label htmlFor="sal-production-kg" className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'hi' ? 'मासिक उत्पादन (kg)' : 'Monthly Production (kg)'}
                </label>
                <input
                  id="sal-production-kg"
                  data-testid="sal-production-kg-input"
                  type="number"
                  min="0"
                  step="0.5"
                  value={productionKg}
                  onChange={(e) => setProductionKg(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="flex flex-col justify-center text-xs">
                <div className="text-[11px] font-medium text-slate-500">
                  {lang === 'hi' ? 'उत्पादन गणना (मशीन स्टाफ)' : 'Production Calculation (Machine Staff)'}
                </div>
                <div className="font-mono font-semibold text-slate-900 tabular-nums mt-1">
                  {parsedProductionKg.toLocaleString('en-IN')} kg × ₹{row.productionRatePerKgInr.toFixed(2)}/kg ={' '}
                  <span className="text-[#1D4ED8]">{formatCurrencyInr(previewGross)}</span>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="sal-bonus" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'बोनस / भत्ता (₹)' : 'Bonus / Incentive (₹)'}
              </label>
              <input
                id="sal-bonus"
                type="number"
                min="0"
                step="1"
                value={bonusInr}
                onChange={(e) => setBonusInr(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="sal-advance" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'अग्रिम / खर्ची कटौती (₹)' : 'Advance Deduction (₹)'}
              </label>
              <input
                id="sal-advance"
                type="number"
                min="0"
                step="1"
                value={advanceDeductionInr}
                onChange={(e) => setAdvanceDeductionInr(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="sal-other-ded" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'अन्य कटौती (₹)' : 'Other Deduction (₹)'}
              </label>
              <input
                id="sal-other-ded"
                type="number"
                min="0"
                step="1"
                value={otherDeductionInr}
                onChange={(e) => setOtherDeductionInr(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="sal-paid-amount" className="text-xs font-semibold text-slate-700">
                  {lang === 'hi' ? 'भुगतान राशि (₹)' : 'Paid Amount (₹)'}
                </label>
                <button
                  type="button"
                  onClick={() => setPaidAmountInr(String(previewNet))}
                  className="text-[11px] font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
                >
                  {lang === 'hi' ? 'पूर्ण भरें' : 'Fill Full'}
                </button>
              </div>
              <input
                id="sal-paid-amount"
                type="number"
                min="0"
                step="1"
                value={paidAmountInr}
                onChange={(e) => setPaidAmountInr(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="sal-payment-mode" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'भुगतान माध्यम' : 'Payment Mode'}
              </label>
              <select
                id="sal-payment-mode"
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as ExpenditurePaymentMode)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="bank">Bank / NEFT</option>
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="cheque">Cheque</option>
              </select>
            </div>

            <div>
              <label htmlFor="sal-paid-date" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'भुगतान तारीख' : 'Paid Date'}
              </label>
              <input
                id="sal-paid-date"
                type="date"
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="sal-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'hi' ? 'टिप्पणी (वैकल्पिक)' : 'Remarks (Optional)'}
            </label>
            <input
              id="sal-notes"
              type="text"
              maxLength={240}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                lang === 'hi' ? 'जैसे नकद खर्ची या UPI रेफरेंस...' : 'e.g. Mid-month advance or NEFT ref...'
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200 text-xs">
            <div className="text-slate-600">
              {lang === 'hi' ? 'शेष देय:' : 'Remaining Balance:'}{' '}
              <span
                className={`font-mono font-bold tabular-nums ${
                  previewBalance === 0 ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {formatCurrencyInr(previewBalance)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                data-testid="save-salary-settlement-btn"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-md whitespace-nowrap"
              >
                {lang === 'hi' ? 'वेतन सहेजें' : 'Save Salary Entry'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
