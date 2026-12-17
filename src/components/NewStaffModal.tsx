import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type {
  Language,
  SalaryType,
  StaffDepartment,
  StaffMember,
  StaffShift,
} from '../types/textile';
import {
  generateNextEmpCode,
  getSalaryTypeForDepartment,
  isMachineStaffDepartment,
  STAFF_DEPARTMENTS,
  STAFF_SHIFTS,
  validateNewStaffDraft,
  type NewStaffDraft,
} from '../utils/staffPayroll';

interface NewStaffModalProps {
  open: boolean;
  existingStaff: StaffMember[];
  editingStaff: StaffMember | null;
  todayIso: string;
  lang: Language;
  onClose: () => void;
  onSave: (draft: NewStaffDraft, editingId?: string) => boolean;
}

const DESIGNATION_PRESETS = [
  'TFO Shift Master',
  'TFO Operator',
  'Junior TFO Operator',
  'S&Z Operator',
  'Combinator Operator',
  'Combinator Bobbin Helper',
  'Rewinder & Packing Helper',
  'Quality Control Inspector',
  'Spindle & Electrical Fitter',
  'Mill Accountant',
  'Dispatch Clerk',
];

export const NewStaffModal: React.FC<NewStaffModalProps> = ({
  open,
  existingStaff,
  editingStaff,
  todayIso,
  lang,
  onClose,
  onSave,
}) => {
  const [empCode, setEmpCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [department, setDepartment] = useState<StaffDepartment>('tfo_floor');
  const [designation, setDesignation] = useState('');
  const [shift, setShift] = useState<StaffShift>('day');
  const [joiningDate, setJoiningDate] = useState(todayIso);
  const [salaryType, setSalaryType] = useState<SalaryType>('production');
  const [baseSalaryInr, setBaseSalaryInr] = useState('');
  const [overtimeRatePerHrInr, setOvertimeRatePerHrInr] = useState('85');
  const [aadhaarLast4, setAadhaarLast4] = useState('');
  const [bankAccountLast4, setBankAccountLast4] = useState('');
  const [notes, setNotes] = useState('');
  const [errorText, setErrorText] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingStaff) {
      setEmpCode(editingStaff.empCode);
      setFullName(editingStaff.fullName);
      setPhone(editingStaff.phone);
      setDepartment(editingStaff.department);
      setDesignation(editingStaff.designation);
      setShift(editingStaff.shift);
      setJoiningDate(editingStaff.joiningDate);
      setSalaryType(getSalaryTypeForDepartment(editingStaff.department));
      setBaseSalaryInr(String(editingStaff.baseSalaryInr));
      setOvertimeRatePerHrInr(String(editingStaff.overtimeRatePerHrInr));
      setAadhaarLast4(editingStaff.aadhaarLast4 ?? '');
      setBankAccountLast4(editingStaff.bankAccountLast4 ?? '');
      setNotes(editingStaff.notes ?? '');
    } else {
      setEmpCode(generateNextEmpCode(existingStaff));
      setFullName('');
      setPhone('');
      setDepartment('tfo_floor');
      setDesignation('');
      setShift('day');
      setJoiningDate(todayIso);
      setSalaryType(getSalaryTypeForDepartment('tfo_floor'));
      setBaseSalaryInr('');
      setOvertimeRatePerHrInr('85');
      setAadhaarLast4('');
      setBankAccountLast4('');
      setNotes('');
    }
    setErrorText('');
  }, [open, editingStaff, existingStaff, todayIso]);

  if (!open) return null;

  const isMachineDept = isMachineStaffDepartment(department);

  const handleDepartmentChange = (nextDept: StaffDepartment) => {
    const prevType = getSalaryTypeForDepartment(department);
    const nextType = getSalaryTypeForDepartment(nextDept);
    setDepartment(nextDept);
    setSalaryType(nextType);
    if (prevType !== nextType) {
      setBaseSalaryInr('');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const draft: NewStaffDraft = {
      empCode: empCode.trim().toUpperCase(),
      fullName: fullName.trim(),
      phone: phone.trim(),
      department,
      designation: designation.trim(),
      shift,
      joiningDate,
      salaryType,
      baseSalaryInr: Number(baseSalaryInr),
      overtimeRatePerHrInr: overtimeRatePerHrInr.trim() === '' ? 0 : Number(overtimeRatePerHrInr),
      aadhaarLast4: aadhaarLast4.trim() || undefined,
      bankAccountLast4: bankAccountLast4.trim() || undefined,
      notes: notes.trim() || undefined,
    };

    const check = validateNewStaffDraft(draft, existingStaff, editingStaff?.id);
    if (!check.valid) {
      setErrorText(lang === 'hi' ? check.errorHi || 'अमान्य विवरण' : check.errorEn || 'Invalid details');
      return;
    }

    const ok = onSave(draft, editingStaff?.id);
    if (ok) {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-staff-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="new-staff-modal-title" className="text-sm font-bold text-slate-900">
              {editingStaff
                ? lang === 'hi'
                  ? `कर्मचारी विवरण संपादित करें — ${editingStaff.empCode}`
                  : `Edit Staff Profile — ${editingStaff.empCode}`
                : lang === 'hi'
                ? 'नए जुड़े कर्मचारी का पंजीकरण (New Joined Staff)'
                : 'Add New Joined Staff'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'hi'
                ? 'कर्मचारी कोड, विभाग, शिफ्ट, जॉइनिंग तारीख और वेतन संरचना सेट करें।'
                : 'Register employee code, department, shift, joining date, and salary structure.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close staff modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4 overflow-y-auto">
          {errorText && (
            <div
              role="alert"
              data-testid="staff-form-error"
              className="px-3 py-2 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-md"
            >
              {errorText}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="staff-emp-code" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'कर्मचारी कोड' : 'Emp. Code'}
              </label>
              <input
                id="staff-emp-code"
                type="text"
                value={empCode}
                onChange={(e) => setEmpCode(e.target.value)}
                placeholder="EMP-111"
                className="w-full px-3 py-2 text-xs font-mono uppercase bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="staff-full-name" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'कर्मचारी का पूरा नाम *' : 'Full Name *'}
              </label>
              <input
                id="staff-full-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Vikram Chauhan"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="staff-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'मोबाइल नंबर *' : 'Mobile Number *'}
              </label>
              <input
                id="staff-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9825109988"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="staff-joining-date" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'जॉइनिंग तारीख *' : 'Joining Date *'}
              </label>
              <input
                id="staff-joining-date"
                type="date"
                value={joiningDate}
                onChange={(e) => setJoiningDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="staff-department" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'विभाग' : 'Department'}
              </label>
              <select
                id="staff-department"
                value={department}
                onChange={(e) => handleDepartmentChange(e.target.value as StaffDepartment)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {STAFF_DEPARTMENTS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {lang === 'hi' ? d.labelHi : d.labelEn} (
                    {d.isMachineDept
                      ? '₹/kg'
                      : lang === 'hi'
                      ? 'फिक्स्ड'
                      : 'Fixed'}
                    )
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="staff-designation" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'पद / कार्य *' : 'Designation / Role *'}
              </label>
              <input
                id="staff-designation"
                type="text"
                list="staff-designation-presets"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder={isMachineDept ? 'e.g. TFO Operator' : 'e.g. Quality Control Inspector'}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <datalist id="staff-designation-presets">
                {DESIGNATION_PRESETS.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="staff-shift" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'शिफ्ट' : 'Shift'}
              </label>
              <select
                id="staff-shift"
                value={shift}
                onChange={(e) => setShift(e.target.value as StaffShift)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {STAFF_SHIFTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {lang === 'hi' ? s.labelHi : s.labelEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div
              data-testid="staff-pay-rule-banner"
              className={`px-3 py-2 text-xs rounded-md border ${
                isMachineDept
                  ? 'bg-blue-50/70 border-blue-200 text-blue-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {isMachineDept
                ? lang === 'hi'
                  ? 'मशीन स्टाफ वेतन नियम: मासिक उत्पादन (kg) × दर (₹/kg) से वेतन गणना होती है (फिक्स्ड वेतन नहीं)।'
                  : 'Machine Staff Pay Rule: Salary is calculated from Monthly Production (kg × ₹/kg), not a fixed salary.'
                : lang === 'hi'
                ? 'अन्य स्टाफ वेतन नियम: इस विभाग का वेतन फिक्स्ड मासिक वेतन (Fixed Monthly Pay) पर आधारित है।'
                : 'Non-Machine Staff Pay Rule: This department is on Fixed Monthly Pay pro-rated by attendance.'}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="staff-salary-type" className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'hi' ? 'वेतन आधार (स्वचालित)' : 'Salary Basis (Auto)'}
                </label>
                <input
                  id="staff-salary-type"
                  data-testid="staff-salary-basis-display"
                  type="text"
                  readOnly
                  value={
                    salaryType === 'production'
                      ? lang === 'hi'
                        ? 'उत्पादन (₹/kg)'
                        : 'Production (₹/kg)'
                      : lang === 'hi'
                      ? 'फिक्स्ड मासिक'
                      : 'Fixed Monthly'
                  }
                  className="w-full px-3 py-2 text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-300 rounded-md cursor-not-allowed"
                />
              </div>

              <div>
                <label htmlFor="staff-base-salary" className="block text-xs font-semibold text-slate-700 mb-1">
                  {salaryType === 'production'
                    ? lang === 'hi'
                      ? 'उत्पादन दर (₹/kg) *'
                      : 'Production Rate (₹/kg) *'
                    : lang === 'hi'
                    ? 'फिक्स्ड मासिक वेतन (₹) *'
                    : 'Fixed Monthly Salary (₹) *'}
                </label>
                <input
                  id="staff-base-salary"
                  type="number"
                  min={salaryType === 'production' ? '0.1' : '1'}
                  step={salaryType === 'production' ? '0.05' : '1'}
                  value={baseSalaryInr}
                  onChange={(e) => setBaseSalaryInr(e.target.value)}
                  placeholder={salaryType === 'production' ? '3.20' : '22000'}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="staff-ot-rate" className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'hi' ? 'ओवरटाइम दर (₹/घंटा)' : 'OT Rate (₹/hr)'}
                </label>
                <input
                  id="staff-ot-rate"
                  type="number"
                  min="0"
                  step="1"
                  value={overtimeRatePerHrInr}
                  onChange={(e) => setOvertimeRatePerHrInr(e.target.value)}
                  placeholder="85"
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="staff-aadhaar-last4" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'आधार / ID अंतिम 4 अंक (वैकल्पिक)' : 'ID / Aadhaar Last 4 Digits (Opt.)'}
              </label>
              <input
                id="staff-aadhaar-last4"
                type="text"
                maxLength={4}
                value={aadhaarLast4}
                onChange={(e) => setAadhaarLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="4821"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="staff-bank-last4" className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'hi' ? 'बैंक खाता अंतिम 4 अंक (वैकल्पिक)' : 'Bank A/c Last 4 Digits (Opt.)'}
              </label>
              <input
                id="staff-bank-last4"
                type="text"
                maxLength={4}
                value={bankAccountLast4}
                onChange={(e) => setBankAccountLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="9012"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="staff-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'hi' ? 'ऑनबोर्डिंग / मशीन असाइनमेंट नोट (वैकल्पिक)' : 'Onboarding / Machine Assignment Note (Opt.)'}
            </label>
            <input
              id="staff-notes"
              type="text"
              maxLength={240}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                lang === 'hi'
                  ? 'जैसे TFO-04 व TFO-05 डे शिफ्ट आवंटित'
                  : 'e.g. Assigned to TFO-04 & TFO-05 day shift'
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="submit"
              data-testid="save-staff-submit-btn"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-md whitespace-nowrap"
            >
              {editingStaff
                ? lang === 'hi'
                  ? 'बदलाव सहेजें'
                  : 'Save Staff Changes'
                : lang === 'hi'
                ? 'नया कर्मचारी जोड़ें'
                : 'Add New Staff'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
