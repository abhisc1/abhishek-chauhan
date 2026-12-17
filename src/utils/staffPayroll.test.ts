import test from 'node:test';
import assert from 'node:assert/strict';
import type { AttendanceRecord, SalaryPayment, StaffMember } from '../types/textile';
import {
  buildDailyAttendanceSummary,
  buildMonthlyPayrollSummary,
  calculateStaffMonthlySalary,
  generateNextEmpCode,
  getDaysInMonth,
  getSalaryTypeForDepartment,
  isMachineStaffDepartment,
  isNewJoinedStaff,
  validateNewStaffDraft,
} from './staffPayroll';

const SAMPLE_STAFF: StaffMember[] = [
  {
    id: 'staff-machine-1',
    empCode: 'EMP-101',
    fullName: 'Mahesh Solanki',
    phone: '9825111001',
    department: 'tfo_floor',
    designation: 'TFO Shift Master',
    shift: 'day',
    joiningDate: '2024-03-10',
    salaryType: 'production',
    baseSalaryInr: 4.0, // ₹4.00 / kg monthly production pay
    overtimeRatePerHrInr: 125,
    status: 'active',
    createdBy: 'admin',
    createdByName: 'Admin',
    createdAtMs: 1000,
    updatedAtMs: 1000,
  },
  {
    id: 'staff-fixed-1',
    empCode: 'EMP-102',
    fullName: 'Kiran Desai',
    phone: '9825111002',
    department: 'quality_lab',
    designation: 'Quality Control Inspector',
    shift: 'general',
    joiningDate: '2024-01-10',
    salaryType: 'monthly',
    baseSalaryInr: 31000, // ₹1,000/day in 31-day December (Fixed Pay)
    overtimeRatePerHrInr: 100,
    status: 'active',
    createdBy: 'admin',
    createdByName: 'Admin',
    createdAtMs: 1500,
    updatedAtMs: 1500,
  },
  {
    id: 'staff-machine-new',
    empCode: 'EMP-103',
    fullName: 'Ajay Parmar',
    phone: '9825111003',
    department: 'winding_packing',
    designation: 'Cone Winder',
    shift: 'night',
    joiningDate: '2026-12-05', // New joined mid-month!
    salaryType: 'production',
    baseSalaryInr: 2.5, // ₹2.50 / kg
    overtimeRatePerHrInr: 80,
    status: 'active',
    createdBy: 'admin',
    createdByName: 'Admin',
    createdAtMs: 2000,
    updatedAtMs: 2000,
  },
];

function makeAtt(
  staff: StaffMember,
  date: string,
  status: AttendanceRecord['status'],
  overtimeHours = 0
): AttendanceRecord {
  return {
    id: `att-${staff.id}-${date}`,
    staffId: staff.id,
    staffName: staff.fullName,
    empCode: staff.empCode,
    department: staff.department,
    attendanceDate: date,
    attendanceMonth: date.slice(0, 7),
    shift: staff.shift,
    status,
    overtimeHours,
    markedBy: 'admin',
    markedByName: 'Admin',
    createdAtMs: 1000,
    updatedAtMs: 1000,
  };
}

test('isMachineStaffDepartment and getSalaryTypeForDepartment enforce mill pay policy', () => {
  assert.equal(isMachineStaffDepartment('tfo_floor'), true);
  assert.equal(isMachineStaffDepartment('combinator_sz'), true);
  assert.equal(isMachineStaffDepartment('winding_packing'), true);
  assert.equal(isMachineStaffDepartment('quality_lab'), false);
  assert.equal(isMachineStaffDepartment('maintenance'), false);
  assert.equal(isMachineStaffDepartment('accounts_admin'), false);

  assert.equal(getSalaryTypeForDepartment('tfo_floor'), 'production');
  assert.equal(getSalaryTypeForDepartment('combinator_sz'), 'production');
  assert.equal(getSalaryTypeForDepartment('winding_packing'), 'production');
  assert.equal(getSalaryTypeForDepartment('quality_lab'), 'monthly');
  assert.equal(getSalaryTypeForDepartment('maintenance'), 'monthly');
  assert.equal(getSalaryTypeForDepartment('accounts_admin'), 'monthly');
});

test('getDaysInMonth handles 31, 30, 28, and leap-year 29 days', () => {
  assert.equal(getDaysInMonth('2026-12'), 31);
  assert.equal(getDaysInMonth('2026-11'), 30);
  assert.equal(getDaysInMonth('2026-02'), 28);
  assert.equal(getDaysInMonth('2024-02'), 29);
});

test('isNewJoinedStaff identifies staff joined within 30 days or current month', () => {
  assert.equal(isNewJoinedStaff('2026-12-05', '2026-12-08'), true);
  assert.equal(isNewJoinedStaff('2026-11-15', '2026-12-08'), true);
  assert.equal(isNewJoinedStaff('2026-08-01', '2026-12-08'), false);
  assert.equal(isNewJoinedStaff('2024-03-10', '2026-12-08'), false);
});

test('generateNextEmpCode increments highest EMP-NNN code', () => {
  assert.equal(generateNextEmpCode(SAMPLE_STAFF), 'EMP-104');
  assert.equal(generateNextEmpCode([]), 'EMP-101');
});

test('calculateStaffMonthlySalary computes machine staff salary strictly from monthly production (kg × ₹/kg)', () => {
  const attendance: AttendanceRecord[] = [
    makeAtt(SAMPLE_STAFF[0], '2026-12-01', 'present', 2),
    makeAtt(SAMPLE_STAFF[0], '2026-12-02', 'present', 0),
    makeAtt(SAMPLE_STAFF[0], '2026-12-03', 'half_day', 1),
    makeAtt(SAMPLE_STAFF[0], '2026-12-04', 'absent', 0),
  ];

  const savedPayment: SalaryPayment = {
    id: 'sal-staff-machine-1-2026-12',
    staffId: 'staff-machine-1',
    staffName: 'Mahesh Solanki',
    empCode: 'EMP-101',
    department: 'tfo_floor',
    salaryMonth: '2026-12',
    daysInMonth: 31,
    presentDays: 2,
    halfDays: 1,
    paidLeaveDays: 0,
    weekOffDays: 0,
    absentDays: 1,
    payableDays: 2.5,
    overtimeHours: 3,
    productionKg: 2500,
    productionRatePerKgInr: 4.0,
    grossEarnedInr: 10000,
    overtimePayInr: 375,
    bonusInr: 500,
    advanceDeductionInr: 2000,
    otherDeductionInr: 0,
    netPayableInr: 8875,
    paidAmountInr: 3000,
    paymentStatus: 'partial',
    paymentMode: 'upi',
    paidDate: '2026-12-08',
    updatedBy: 'admin',
    updatedByName: 'Admin',
    createdAtMs: 1000,
    updatedAtMs: 1000,
  };

  const row = calculateStaffMonthlySalary({
    staff: SAMPLE_STAFF[0],
    salaryMonth: '2026-12',
    attendanceRecords: attendance,
    savedPayment,
    referenceDateIso: '2026-12-08',
  });

  assert.equal(row.isMachineStaff, true);
  assert.equal(row.productionKg, 2500);
  assert.equal(row.productionRatePerKgInr, 4.0);
  assert.equal(row.perDayRateInr, 0); // No fixed daily pro-rata
  // Gross earned = 2500 kg × ₹4.00/kg = ₹10,000 (not attendance-based)
  assert.equal(row.grossEarnedInr, 10000);
  // OT = 3 hrs × ₹125 = ₹375
  assert.equal(row.overtimePayInr, 375);
  // Net = 10000 + 375 + 500 - 2000 = 8875
  assert.equal(row.netPayableInr, 8875);
  assert.equal(row.paidAmountInr, 3000);
  assert.equal(row.balanceDueInr, 5875);
  assert.equal(row.paymentStatus, 'partial');
});

test('calculateStaffMonthlySalary computes non-machine staff fixed monthly salary pro-rated by attendance', () => {
  const attendance: AttendanceRecord[] = [
    makeAtt(SAMPLE_STAFF[1], '2026-12-01', 'present', 2),
    makeAtt(SAMPLE_STAFF[1], '2026-12-02', 'present', 0),
    makeAtt(SAMPLE_STAFF[1], '2026-12-03', 'half_day', 1),
    makeAtt(SAMPLE_STAFF[1], '2026-12-04', 'paid_leave', 0),
    makeAtt(SAMPLE_STAFF[1], '2026-12-05', 'week_off', 0),
    makeAtt(SAMPLE_STAFF[1], '2026-12-06', 'absent', 0),
  ];

  const row = calculateStaffMonthlySalary({
    staff: SAMPLE_STAFF[1],
    salaryMonth: '2026-12',
    attendanceRecords: attendance,
    referenceDateIso: '2026-12-08',
  });

  assert.equal(row.isMachineStaff, false);
  assert.equal(row.productionKg, 0);
  assert.equal(row.payableDays, 4.5);
  assert.equal(row.perDayRateInr, 1000);
  assert.equal(row.grossEarnedInr, 4500);
  assert.equal(row.overtimePayInr, 300);
  assert.equal(row.netPayableInr, 4800);
  assert.equal(row.balanceDueInr, 4800);
  assert.equal(row.paymentStatus, 'pending');
});

test('calculateStaffMonthlySalary handles mid-month new joiner machine staff with 0 production initially and ignores pre-joining attendance', () => {
  const attendance: AttendanceRecord[] = [
    makeAtt(SAMPLE_STAFF[2], '2026-12-04', 'present', 2), // Pre-joining ignored
    makeAtt(SAMPLE_STAFF[2], '2026-12-05', 'present', 2),
    makeAtt(SAMPLE_STAFF[2], '2026-12-06', 'present', 0),
  ];

  const row = calculateStaffMonthlySalary({
    staff: SAMPLE_STAFF[2],
    salaryMonth: '2026-12',
    attendanceRecords: attendance,
    referenceDateIso: '2026-12-08',
  });

  assert.equal(row.isMachineStaff, true);
  assert.equal(row.eligibleDays, 27);
  assert.equal(row.payableDays, 2);
  assert.equal(row.productionKg, 0);
  assert.equal(row.grossEarnedInr, 0);
  assert.equal(row.overtimePayInr, 160);
  assert.equal(row.netPayableInr, 160);
  assert.equal(row.isNewJoiner, true);
});

test('buildDailyAttendanceSummary counts statuses and excludes staff not yet joined', () => {
  const attendance: AttendanceRecord[] = [
    makeAtt(SAMPLE_STAFF[0], '2026-12-04', 'present', 2),
    makeAtt(SAMPLE_STAFF[1], '2026-12-04', 'present', 0),
    makeAtt(SAMPLE_STAFF[0], '2026-12-08', 'present', 1),
    makeAtt(SAMPLE_STAFF[1], '2026-12-08', 'present', 0),
    makeAtt(SAMPLE_STAFF[2], '2026-12-08', 'half_day', 0),
  ];

  // On Dec 4, only 2 staff had joined
  const dec4 = buildDailyAttendanceSummary(SAMPLE_STAFF, attendance, '2026-12-04');
  assert.equal(dec4.totalActiveStaff, 2);
  assert.equal(dec4.presentCount, 2);
  assert.equal(dec4.attendanceRatePct, 100);

  // On Dec 8, all 3 staff joined: 2 present + 1 half-day = 2.5 / 3 = 83.33%
  const dec8 = buildDailyAttendanceSummary(SAMPLE_STAFF, attendance, '2026-12-08');
  assert.equal(dec8.totalActiveStaff, 3);
  assert.equal(dec8.presentCount, 2);
  assert.equal(dec8.halfDayCount, 1);
  assert.equal(dec8.totalOvertimeHours, 1);
  assert.equal(dec8.attendanceRatePct, 83.33);
});

test('buildMonthlyPayrollSummary aggregates machine production totals and fixed pay totals accurately', () => {
  const attendance: AttendanceRecord[] = [
    makeAtt(SAMPLE_STAFF[0], '2026-12-01', 'present', 0),
    makeAtt(SAMPLE_STAFF[1], '2026-12-01', 'present', 0),
    makeAtt(SAMPLE_STAFF[2], '2026-12-05', 'present', 2),
  ];

  const payments: SalaryPayment[] = [
    {
      id: 'sal-staff-machine-1-2026-12',
      staffId: 'staff-machine-1',
      staffName: 'Mahesh Solanki',
      empCode: 'EMP-101',
      department: 'tfo_floor',
      salaryMonth: '2026-12',
      daysInMonth: 31,
      presentDays: 1,
      halfDays: 0,
      paidLeaveDays: 0,
      weekOffDays: 0,
      absentDays: 0,
      payableDays: 1,
      overtimeHours: 0,
      productionKg: 1000,
      productionRatePerKgInr: 4.0,
      grossEarnedInr: 4000,
      overtimePayInr: 0,
      bonusInr: 0,
      advanceDeductionInr: 0,
      otherDeductionInr: 0,
      netPayableInr: 4000,
      paidAmountInr: 0,
      paymentStatus: 'pending',
      updatedBy: 'admin',
      updatedByName: 'Admin',
      createdAtMs: 1000,
      updatedAtMs: 1000,
    },
    {
      id: 'sal-staff-machine-new-2026-12',
      staffId: 'staff-machine-new',
      staffName: 'Ajay Parmar',
      empCode: 'EMP-103',
      department: 'winding_packing',
      salaryMonth: '2026-12',
      daysInMonth: 31,
      presentDays: 1,
      halfDays: 0,
      paidLeaveDays: 0,
      weekOffDays: 0,
      absentDays: 0,
      payableDays: 1,
      overtimeHours: 2,
      productionKg: 400,
      productionRatePerKgInr: 2.5,
      grossEarnedInr: 1000,
      overtimePayInr: 160,
      bonusInr: 0,
      advanceDeductionInr: 0,
      otherDeductionInr: 0,
      netPayableInr: 1160,
      paidAmountInr: 0,
      paymentStatus: 'pending',
      updatedBy: 'admin',
      updatedByName: 'Admin',
      createdAtMs: 1000,
      updatedAtMs: 1000,
    },
  ];

  const summary = buildMonthlyPayrollSummary({
    staffList: SAMPLE_STAFF,
    attendanceRecords: attendance,
    salaryPayments: payments,
    salaryMonth: '2026-12',
    referenceDateIso: '2026-12-08',
  });

  assert.equal(summary.staffCount, 3);
  assert.equal(summary.machineStaffCount, 2);
  assert.equal(summary.fixedPayStaffCount, 1);
  assert.equal(summary.newJoinersCount, 1);
  assert.equal(summary.totalProductionKg, 1400);
  // Gross: 4000 (machine 1) + 1000 (fixed 1 day) + 1000 (machine new) = 6000
  assert.equal(summary.totalGrossEarnedInr, 6000);
  assert.equal(summary.totalOvertimePayInr, 160);
  assert.equal(summary.totalNetPayableInr, 6160);
});

test('validateNewStaffDraft enforces production pay for machine staff and fixed monthly pay for non-machine staff', () => {
  // Reject fixed monthly salary for machine staff (tfo_floor)
  assert.equal(
    validateNewStaffDraft(
      {
        fullName: 'Vikram Patel',
        phone: '9825109988',
        department: 'tfo_floor',
        designation: 'TFO Operator',
        shift: 'day',
        joiningDate: '2026-12-08',
        salaryType: 'monthly',
        baseSalaryInr: 18000,
        overtimeRatePerHrInr: 95,
      },
      SAMPLE_STAFF
    ).valid,
    false
  );

  // Reject production pay for non-machine staff (quality_lab)
  assert.equal(
    validateNewStaffDraft(
      {
        fullName: 'Rina Shah',
        phone: '9825109977',
        department: 'quality_lab',
        designation: 'QC Assistant',
        shift: 'general',
        joiningDate: '2026-12-08',
        salaryType: 'production',
        baseSalaryInr: 3.5,
        overtimeRatePerHrInr: 80,
      },
      SAMPLE_STAFF
    ).valid,
    false
  );

  // Reject duplicate empCode
  assert.equal(
    validateNewStaffDraft(
      {
        empCode: 'EMP-101',
        fullName: 'Vikram Patel',
        phone: '9825109988',
        department: 'tfo_floor',
        designation: 'TFO Operator',
        shift: 'day',
        joiningDate: '2026-12-08',
        salaryType: 'production',
        baseSalaryInr: 3.5,
        overtimeRatePerHrInr: 80,
      },
      SAMPLE_STAFF
    ).valid,
    false
  );

  // Accept valid machine staff with production rate ₹3.50/kg
  assert.equal(
    validateNewStaffDraft(
      {
        empCode: 'EMP-105',
        fullName: 'Vikram Patel',
        phone: '9825109988',
        department: 'tfo_floor',
        designation: 'TFO Operator',
        shift: 'day',
        joiningDate: '2026-12-08',
        salaryType: 'production',
        baseSalaryInr: 3.5,
        overtimeRatePerHrInr: 95,
        aadhaarLast4: '4821',
        bankAccountLast4: '9012',
      },
      SAMPLE_STAFF
    ).valid,
    true
  );

  // Accept valid non-machine staff with fixed monthly salary
  assert.equal(
    validateNewStaffDraft(
      {
        empCode: 'EMP-106',
        fullName: 'Rina Shah',
        phone: '9825109977',
        department: 'accounts_admin',
        designation: 'Billing Clerk',
        shift: 'general',
        joiningDate: '2026-12-08',
        salaryType: 'monthly',
        baseSalaryInr: 19500,
        overtimeRatePerHrInr: 0,
      },
      SAMPLE_STAFF
    ).valid,
    true
  );
});
