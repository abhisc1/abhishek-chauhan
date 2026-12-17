import type {
  AttendanceRecord,
  AttendanceStatus,
  MonthlyPayrollSummary,
  PaymentStatus,
  SalaryPayment,
  SalaryType,
  StaffDailyAttendanceSummary,
  StaffDepartment,
  StaffMember,
  StaffMonthlyPayrollRow,
  StaffShift,
} from '../types/textile';
import { round2 } from './yarnMath';

export const MACHINE_STAFF_DEPARTMENTS: readonly StaffDepartment[] = [
  'tfo_floor',
  'combinator_sz',
  'winding_packing',
];

export function isMachineStaffDepartment(department: StaffDepartment): boolean {
  return (
    department === 'tfo_floor' ||
    department === 'combinator_sz' ||
    department === 'winding_packing'
  );
}

/**
 * Mill Pay Rule:
 * - Machine staff (TFO Floor, Combinator & S&Z, Winding & Packing) are paid strictly on monthly production (kg × ₹/kg).
 * - All other staff (Quality Lab, Maintenance, Accounts & Office) are on Fixed Monthly Pay.
 */
export function getSalaryTypeForDepartment(department: StaffDepartment): SalaryType {
  return isMachineStaffDepartment(department) ? 'production' : 'monthly';
}

export const STAFF_DEPARTMENTS: {
  id: StaffDepartment;
  labelEn: string;
  labelHi: string;
  shortEn: string;
  isMachineDept: boolean;
}[] = [
  { id: 'tfo_floor', labelEn: 'TFO Floor', labelHi: 'TFO फ्लोर', shortEn: 'TFO', isMachineDept: true },
  { id: 'combinator_sz', labelEn: 'Combinator & S&Z', labelHi: 'कॉम्बिनेटर व S&Z', shortEn: 'Comb / S&Z', isMachineDept: true },
  { id: 'winding_packing', labelEn: 'Winding & Packing', labelHi: 'वाइंडिंग व पैकिंग', shortEn: 'Winding', isMachineDept: true },
  { id: 'quality_lab', labelEn: 'Quality Lab', labelHi: 'क्वालिटी लैब', shortEn: 'QC Lab', isMachineDept: false },
  { id: 'maintenance', labelEn: 'Maintenance', labelHi: 'रखरखाव (Maint)', shortEn: 'Maint', isMachineDept: false },
  { id: 'accounts_admin', labelEn: 'Accounts & Office', labelHi: 'अकाउंट्स व ऑफिस', shortEn: 'Office', isMachineDept: false },
];

export const STAFF_SHIFTS: {
  id: StaffShift;
  labelEn: string;
  labelHi: string;
}[] = [
  { id: 'day', labelEn: 'Day Shift', labelHi: 'दिन शिफ्ट' },
  { id: 'night', labelEn: 'Night Shift', labelHi: 'रात्रि शिफ्ट' },
  { id: 'general', labelEn: 'General Shift', labelHi: 'जनरल शिफ्ट' },
];

export const ATTENDANCE_STATUS_META: Record<
  AttendanceStatus,
  { short: string; labelEn: string; labelHi: string; weight: number }
> = {
  present: { short: 'P', labelEn: 'Present', labelHi: 'उपस्थित', weight: 1 },
  half_day: { short: 'HD', labelEn: 'Half Day', labelHi: 'हाफ डे', weight: 0.5 },
  absent: { short: 'A', labelEn: 'Absent', labelHi: 'अनुपस्थित', weight: 0 },
  paid_leave: { short: 'PL', labelEn: 'Paid Leave', labelHi: 'सवैतनिक अवकाश', weight: 1 },
  week_off: { short: 'WO', labelEn: 'Week Off', labelHi: 'साप्ताहिक अवकाश', weight: 1 },
};

export function getDepartmentLabel(dept: StaffDepartment, lang: 'en' | 'hi' = 'en'): string {
  const found = STAFF_DEPARTMENTS.find((d) => d.id === dept);
  if (!found) return dept;
  return lang === 'hi' ? found.labelHi : found.labelEn;
}

export function getShiftLabel(shift: StaffShift, lang: 'en' | 'hi' = 'en'): string {
  const found = STAFF_SHIFTS.find((s) => s.id === shift);
  if (!found) return shift;
  return lang === 'hi' ? found.labelHi : found.labelEn;
}

/**
 * Returns number of calendar days in a YYYY-MM month (e.g. '2026-12' -> 31, '2026-02' -> 28).
 */
export function getDaysInMonth(monthYm: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec(monthYm.trim());
  if (!match) return 30;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return 30;
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Days difference between two YYYY-MM-DD dates (b - a).
 */
export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

/**
 * Determines whether a staff member qualifies as "New Joined Staff" relative to an anchor date
 * (joined within the last `windowDays` days, default 30, OR within the same calendar month).
 */
export function isNewJoinedStaff(
  joiningDate: string,
  referenceDateIso: string,
  windowDays = 30
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(joiningDate) || !/^\d{4}-\d{2}-\d{2}$/.test(referenceDateIso)) {
    return false;
  }
  const delta = diffDaysIso(joiningDate, referenceDateIso);
  if (delta < 0) {
    // Future scheduled joiner within same month or upcoming onboarding
    return delta >= -15;
  }
  return delta <= windowDays || joiningDate.slice(0, 7) === referenceDateIso.slice(0, 7);
}

/**
 * Generates the next sequential Employee Code (e.g. EMP-101, EMP-111).
 */
export function generateNextEmpCode(staffList: StaffMember[]): string {
  let maxNum = 100;
  for (const s of staffList) {
    const m = /^EMP-(\d+)$/i.exec(s.empCode.trim());
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `EMP-${maxNum + 1}`;
}

export interface NewStaffDraft {
  empCode?: string;
  fullName: string;
  phone: string;
  department: StaffDepartment;
  designation: string;
  shift: StaffShift;
  joiningDate: string;
  salaryType: SalaryType;
  baseSalaryInr: number;
  overtimeRatePerHrInr: number;
  aadhaarLast4?: string;
  bankAccountLast4?: string;
  notes?: string;
}

export function validateNewStaffDraft(
  draft: NewStaffDraft,
  existingStaff: StaffMember[],
  editingStaffId?: string
): { valid: boolean; errorEn?: string; errorHi?: string } {
  const name = draft.fullName.trim();
  if (name.length < 2 || name.length > 100) {
    return {
      valid: false,
      errorEn: 'Please enter the staff member full name (2–100 characters).',
      errorHi: 'कृपया कर्मचारी का पूरा नाम दर्ज करें (2–100 अक्षर)।',
    };
  }
  const phoneClean = draft.phone.replace(/[\s\-+]/g, '');
  if (!/^\d{10,15}$/.test(phoneClean)) {
    return {
      valid: false,
      errorEn: 'Please enter a valid 10-digit mobile number.',
      errorHi: 'कृपया मान्य 10 अंकों का मोबाइल नंबर दर्ज करें।',
    };
  }
  if (!draft.designation.trim() || draft.designation.trim().length < 2) {
    return {
      valid: false,
      errorEn: 'Please enter a valid role / designation (e.g. TFO Operator).',
      errorHi: 'कृपया मान्य पद / कार्य नाम दर्ज करें (जैसे TFO ऑपरेटर)।',
    };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.joiningDate)) {
    return {
      valid: false,
      errorEn: 'Please select a valid joining date (YYYY-MM-DD).',
      errorHi: 'कृपया मान्य जॉइनिंग तारीख चुनें।',
    };
  }
  const expectedSalaryType = getSalaryTypeForDepartment(draft.department);
  if (draft.salaryType !== expectedSalaryType) {
    return {
      valid: false,
      errorEn:
        expectedSalaryType === 'production'
          ? 'Machine staff must use Production-Based (₹/kg per month) pay, not fixed salary.'
          : 'Non-machine staff must use Fixed Monthly Pay.',
      errorHi:
        expectedSalaryType === 'production'
          ? 'मशीन स्टाफ के लिए फिक्स्ड वेतन नहीं, बल्कि उत्पादन-आधारित (₹/kg प्रति माह) वेतन आवश्यक है।'
          : 'मशीन के अलावा अन्य स्टाफ के लिए फिक्स्ड मासिक वेतन आवश्यक है।',
    };
  }
  const maxRate = draft.salaryType === 'production' ? 5000 : 1000000;
  if (!Number.isFinite(draft.baseSalaryInr) || draft.baseSalaryInr <= 0 || draft.baseSalaryInr > maxRate) {
    return {
      valid: false,
      errorEn:
        draft.salaryType === 'production'
          ? 'Production rate (₹/kg) must be greater than ₹0 and at most ₹5,000/kg.'
          : 'Fixed monthly salary must be greater than ₹0.',
      errorHi:
        draft.salaryType === 'production'
          ? 'उत्पादन दर (₹/kg) ₹0 से अधिक और ₹5,000/kg तक होनी चाहिए।'
          : 'फिक्स्ड मासिक वेतन ₹0 से अधिक होना चाहिए।',
    };
  }
  if (
    !Number.isFinite(draft.overtimeRatePerHrInr) ||
    draft.overtimeRatePerHrInr < 0 ||
    draft.overtimeRatePerHrInr > 5000
  ) {
    return {
      valid: false,
      errorEn: 'Overtime hourly rate must be between ₹0 and ₹5,000.',
      errorHi: 'ओवरटाइम दर ₹0 से ₹5,000 प्रति घंटे के बीच होनी चाहिए।',
    };
  }
  if (draft.aadhaarLast4 && !/^\d{4}$/.test(draft.aadhaarLast4.trim())) {
    return {
      valid: false,
      errorEn: 'ID / Aadhaar last 4 digits must be exactly 4 numeric digits.',
      errorHi: 'आधार/आईडी के अंतिम 4 अंक केवल 4 संख्या होनी चाहिए।',
    };
  }
  if (draft.bankAccountLast4 && !/^\d{4}$/.test(draft.bankAccountLast4.trim())) {
    return {
      valid: false,
      errorEn: 'Bank account last 4 digits must be exactly 4 numeric digits.',
      errorHi: 'बैंक खाते के अंतिम 4 अंक केवल 4 संख्या होनी चाहिए।',
    };
  }
  const code = (draft.empCode || '').trim().toUpperCase();
  if (code) {
    const duplicate = existingStaff.find(
      (s) => s.empCode.toUpperCase() === code && s.id !== editingStaffId
    );
    if (duplicate) {
      return {
        valid: false,
        errorEn: `Employee code ${code} is already assigned to ${duplicate.fullName}.`,
        errorHi: `कर्मचारी कोड ${code} पहले से ${duplicate.fullName} को आवंटित है।`,
      };
    }
  }
  return { valid: true };
}

/**
 * Deterministic IDs to guarantee 1 attendance doc per staff/day and 1 salary doc per staff/month.
 */
export function buildAttendanceDocId(staffId: string, attendanceDate: string): string {
  const safeStaff = staffId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeDate = attendanceDate.replace(/[^0-9-]/g, '');
  return `att-${safeStaff}-${safeDate}`;
}

export function buildSalaryDocId(staffId: string, salaryMonth: string): string {
  const safeStaff = staffId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeMonth = salaryMonth.replace(/[^0-9-]/g, '');
  return `sal-${safeStaff}-${safeMonth}`;
}

/**
 * Computes daily attendance summary KPIs for a selected date across active staff
 * whose joining date is on or before that date.
 */
export function buildDailyAttendanceSummary(
  staffList: StaffMember[],
  attendanceRecords: AttendanceRecord[],
  dateIso: string
): StaffDailyAttendanceSummary {
  const eligibleStaff = staffList.filter(
    (s) => s.status === 'active' && s.joiningDate <= dateIso
  );
  const byStaffId = new Map<string, AttendanceRecord>();
  for (const rec of attendanceRecords) {
    if (rec.attendanceDate === dateIso) {
      byStaffId.set(rec.staffId, rec);
    }
  }

  let presentCount = 0;
  let halfDayCount = 0;
  let absentCount = 0;
  let paidLeaveCount = 0;
  let weekOffCount = 0;
  let unmarkedCount = 0;
  let totalOvertimeHours = 0;

  for (const s of eligibleStaff) {
    const rec = byStaffId.get(s.id);
    if (!rec) {
      unmarkedCount += 1;
      continue;
    }
    totalOvertimeHours += Math.max(0, rec.overtimeHours || 0);
    if (rec.status === 'present') presentCount += 1;
    else if (rec.status === 'half_day') halfDayCount += 1;
    else if (rec.status === 'absent') absentCount += 1;
    else if (rec.status === 'paid_leave') paidLeaveCount += 1;
    else if (rec.status === 'week_off') weekOffCount += 1;
  }

  const effectivePresent = presentCount + halfDayCount * 0.5;
  const scheduledWorking = Math.max(0, eligibleStaff.length - weekOffCount);
  const attendanceRatePct =
    scheduledWorking > 0 ? round2((effectivePresent / scheduledWorking) * 100) : 0;

  return {
    date: dateIso,
    totalActiveStaff: eligibleStaff.length,
    presentCount,
    halfDayCount,
    absentCount,
    paidLeaveCount,
    weekOffCount,
    unmarkedCount,
    totalOvertimeHours: round2(totalOvertimeHours),
    attendanceRatePct,
  };
}

/**
 * Calculates a single staff member's monthly payroll row from attendance records
 * and any saved salary adjustment / payment document for that month.
 */
export function calculateStaffMonthlySalary(params: {
  staff: StaffMember;
  salaryMonth: string; // YYYY-MM
  attendanceRecords: AttendanceRecord[];
  savedPayment?: SalaryPayment;
  referenceDateIso: string;
}): StaffMonthlyPayrollRow {
  const { staff, salaryMonth, attendanceRecords, savedPayment, referenceDateIso } = params;
  const daysInMonth = getDaysInMonth(salaryMonth);
  const monthStart = `${salaryMonth}-01`;
  const monthEnd = `${salaryMonth}-${String(daysInMonth).padStart(2, '0')}`;

  // Eligible days in this month respecting mid-month joining date
  let eligibleDays = daysInMonth;
  if (staff.joiningDate > monthEnd) {
    eligibleDays = 0;
  } else if (staff.joiningDate > monthStart) {
    eligibleDays = Math.max(0, diffDaysIso(staff.joiningDate, monthEnd) + 1);
  }

  const staffMonthRecords = attendanceRecords.filter(
    (r) =>
      r.staffId === staff.id &&
      r.attendanceMonth === salaryMonth &&
      r.attendanceDate >= staff.joiningDate
  );

  let presentDays = 0;
  let halfDays = 0;
  let paidLeaveDays = 0;
  let weekOffDays = 0;
  let absentDays = 0;
  let overtimeHours = 0;

  // Deduplicate by date (latest wins)
  const byDate = new Map<string, AttendanceRecord>();
  for (const rec of staffMonthRecords) {
    const prev = byDate.get(rec.attendanceDate);
    if (!prev || rec.updatedAtMs >= prev.updatedAtMs) {
      byDate.set(rec.attendanceDate, rec);
    }
  }

  for (const rec of byDate.values()) {
    overtimeHours += Math.max(0, rec.overtimeHours || 0);
    if (rec.status === 'present') presentDays += 1;
    else if (rec.status === 'half_day') halfDays += 1;
    else if (rec.status === 'paid_leave') paidLeaveDays += 1;
    else if (rec.status === 'week_off') weekOffDays += 1;
    else if (rec.status === 'absent') absentDays += 1;
  }

  // If no daily attendance exists for a historical finalized month (e.g. Nov 2026 seed)
  // fall back to the saved payment's locked day counts so past finalized payroll stays intact.
  const hasDailyRecords = byDate.size > 0;
  if (!hasDailyRecords && savedPayment) {
    presentDays = savedPayment.presentDays;
    halfDays = savedPayment.halfDays;
    paidLeaveDays = savedPayment.paidLeaveDays;
    weekOffDays = savedPayment.weekOffDays;
    absentDays = savedPayment.absentDays;
    overtimeHours = savedPayment.overtimeHours;
  }

  const markedCount = presentDays + halfDays + paidLeaveDays + weekOffDays + absentDays;
  const unmarkedDays = Math.max(0, eligibleDays - markedCount);
  const payableDays = round2(presentDays + halfDays * 0.5 + paidLeaveDays + weekOffDays);
  overtimeHours = round2(overtimeHours);

  const isMachineStaff =
    staff.salaryType === 'production' || isMachineStaffDepartment(staff.department);

  const productionKg = isMachineStaff
    ? round2(Math.max(0, savedPayment?.productionKg ?? 0))
    : 0;
  const productionRatePerKgInr = isMachineStaff
    ? round2(Math.max(0, savedPayment?.productionRatePerKgInr ?? staff.baseSalaryInr))
    : 0;

  const perDayRateInr = isMachineStaff
    ? 0
    : staff.salaryType === 'daily'
    ? round2(staff.baseSalaryInr)
    : round2(staff.baseSalaryInr / Math.max(1, daysInMonth));

  const grossEarnedInr = isMachineStaff
    ? round2(productionKg * productionRatePerKgInr)
    : staff.salaryType === 'daily'
    ? round2(staff.baseSalaryInr * payableDays)
    : round2((staff.baseSalaryInr / Math.max(1, daysInMonth)) * payableDays);

  const overtimePayInr = round2(overtimeHours * Math.max(0, staff.overtimeRatePerHrInr || 0));
  const bonusInr = round2(Math.max(0, savedPayment?.bonusInr ?? 0));
  const advanceDeductionInr = round2(Math.max(0, savedPayment?.advanceDeductionInr ?? 0));
  const otherDeductionInr = round2(Math.max(0, savedPayment?.otherDeductionInr ?? 0));

  const netPayableInr = round2(
    Math.max(0, grossEarnedInr + overtimePayInr + bonusInr - advanceDeductionInr - otherDeductionInr)
  );
  const paidAmountInr = round2(Math.max(0, savedPayment?.paidAmountInr ?? 0));
  const balanceDueInr = round2(Math.max(0, netPayableInr - paidAmountInr));

  let paymentStatus: PaymentStatus = 'pending';
  if (paidAmountInr > 0 && (balanceDueInr <= 0.01 || paidAmountInr >= netPayableInr)) {
    paymentStatus = 'paid';
  } else if (paidAmountInr > 0) {
    paymentStatus = 'partial';
  }

  return {
    staff,
    salaryMonth,
    isMachineStaff,
    daysInMonth,
    eligibleDays,
    presentDays,
    halfDays,
    paidLeaveDays,
    weekOffDays,
    absentDays,
    unmarkedDays,
    payableDays,
    overtimeHours,
    productionKg,
    productionRatePerKgInr,
    perDayRateInr,
    grossEarnedInr,
    overtimePayInr,
    bonusInr,
    advanceDeductionInr,
    otherDeductionInr,
    netPayableInr,
    paidAmountInr,
    balanceDueInr,
    paymentStatus,
    paymentMode: savedPayment?.paymentMode,
    paidDate: savedPayment?.paidDate,
    notes: savedPayment?.notes,
    isNewJoiner: isNewJoinedStaff(staff.joiningDate, referenceDateIso),
    savedRecordId: savedPayment?.id,
  };
}

/**
 * Builds the complete Monthly Payroll Summary across all eligible staff for `salaryMonth`.
 */
export function buildMonthlyPayrollSummary(params: {
  staffList: StaffMember[];
  attendanceRecords: AttendanceRecord[];
  salaryPayments: SalaryPayment[];
  salaryMonth: string;
  referenceDateIso: string;
}): MonthlyPayrollSummary {
  const { staffList, attendanceRecords, salaryPayments, salaryMonth, referenceDateIso } = params;
  const daysInMonth = getDaysInMonth(salaryMonth);
  const monthEnd = `${salaryMonth}-${String(daysInMonth).padStart(2, '0')}`;

  const paymentByStaff = new Map<string, SalaryPayment>();
  for (const p of salaryPayments) {
    if (p.salaryMonth === salaryMonth) {
      paymentByStaff.set(p.staffId, p);
    }
  }

  // Include active staff who joined on or before monthEnd, plus any inactive staff who already have a payment or attendance in that month
  const eligibleStaff = staffList.filter((s) => {
    if (s.joiningDate > monthEnd) return false;
    if (s.status === 'active') return true;
    return (
      paymentByStaff.has(s.id) ||
      attendanceRecords.some((a) => a.staffId === s.id && a.attendanceMonth === salaryMonth)
    );
  });

  const rows = eligibleStaff
    .map((staff) =>
      calculateStaffMonthlySalary({
        staff,
        salaryMonth,
        attendanceRecords,
        savedPayment: paymentByStaff.get(staff.id),
        referenceDateIso,
      })
    )
    .sort((a, b) => a.staff.empCode.localeCompare(b.staff.empCode));

  let totalProductionKg = 0;
  let totalGrossEarnedInr = 0;
  let totalOvertimePayInr = 0;
  let totalBonusInr = 0;
  let totalDeductionsInr = 0;
  let totalNetPayableInr = 0;
  let totalPaidInr = 0;
  let totalPendingInr = 0;
  let paidStaffCount = 0;
  let partialStaffCount = 0;
  let pendingStaffCount = 0;
  let newJoinersCount = 0;
  let machineStaffCount = 0;
  let fixedPayStaffCount = 0;

  for (const r of rows) {
    totalProductionKg += r.productionKg;
    totalGrossEarnedInr += r.grossEarnedInr;
    totalOvertimePayInr += r.overtimePayInr;
    totalBonusInr += r.bonusInr;
    totalDeductionsInr += r.advanceDeductionInr + r.otherDeductionInr;
    totalNetPayableInr += r.netPayableInr;
    totalPaidInr += r.paidAmountInr;
    totalPendingInr += r.balanceDueInr;
    if (r.isNewJoiner) newJoinersCount += 1;
    if (r.isMachineStaff) machineStaffCount += 1;
    else fixedPayStaffCount += 1;
    if (r.paymentStatus === 'paid') paidStaffCount += 1;
    else if (r.paymentStatus === 'partial') partialStaffCount += 1;
    else pendingStaffCount += 1;
  }

  return {
    salaryMonth,
    staffCount: rows.length,
    machineStaffCount,
    fixedPayStaffCount,
    newJoinersCount,
    totalProductionKg: round2(totalProductionKg),
    totalGrossEarnedInr: round2(totalGrossEarnedInr),
    totalOvertimePayInr: round2(totalOvertimePayInr),
    totalBonusInr: round2(totalBonusInr),
    totalDeductionsInr: round2(totalDeductionsInr),
    totalNetPayableInr: round2(totalNetPayableInr),
    totalPaidInr: round2(totalPaidInr),
    totalPendingInr: round2(totalPendingInr),
    paidStaffCount,
    partialStaffCount,
    pendingStaffCount,
    rows,
  };
}
