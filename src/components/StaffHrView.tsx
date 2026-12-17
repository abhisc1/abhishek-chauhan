import React, { useMemo, useState } from 'react';
import {
  CheckCheck,
  Download,
  FileText,
  Pencil,
  Search,
  UserPlus,
} from 'lucide-react';
import type {
  AttendanceRecord,
  AttendanceStatus,
  Language,
  SalaryPayment,
  StaffDepartment,
  StaffMember,
  StaffMonthlyPayrollRow,
  StaffShift,
  UserRole,
} from '../types/textile';
import { t } from '../i18n/translations';
import { formatCurrencyInr, round2 } from '../utils/yarnMath';
import {
  ATTENDANCE_STATUS_META,
  buildDailyAttendanceSummary,
  buildMonthlyPayrollSummary,
  diffDaysIso,
  getDepartmentLabel,
  getShiftLabel,
  isMachineStaffDepartment,
  isNewJoinedStaff,
  STAFF_DEPARTMENTS,
  STAFF_SHIFTS,
  type NewStaffDraft,
} from '../utils/staffPayroll';
import { NewStaffModal } from './NewStaffModal';
import { SalaryPayModal, type SalaryAdjustmentPayload } from './SalaryPayModal';

type StaffHrTab = 'attendance' | 'salary' | 'newStaff';

interface StaffHrViewProps {
  staffMembers: StaffMember[];
  attendanceRecords: AttendanceRecord[];
  salaryPayments: SalaryPayment[];
  todayIso: string;
  activeRole: UserRole;
  lang: Language;
  onAddOrUpdateStaff: (draft: NewStaffDraft, editingId?: string) => boolean;
  onToggleStaffStatus: (staffId: string, nextStatus: 'active' | 'inactive') => void;
  onMarkAttendance: (
    staff: StaffMember,
    attendanceDate: string,
    status: AttendanceStatus,
    overtimeHours: number
  ) => void;
  onBulkMarkPresent: (dateIso: string, staffList: StaffMember[]) => void;
  onUpdateStaffProductionKg: (row: StaffMonthlyPayrollRow, productionKg: number) => void;
  onSaveSalaryPayment: (row: StaffMonthlyPayrollRow, payload: SalaryAdjustmentPayload) => void;
  onExportPayrollExcel: (monthYm: string) => void;
  onExportSalarySlipPdf: (row: StaffMonthlyPayrollRow) => void;
}

const ATTENDANCE_BUTTONS: {
  status: AttendanceStatus;
  short: string;
  activeCls: string;
}[] = [
  { status: 'present', short: 'P', activeCls: 'bg-emerald-700 text-white border-emerald-700' },
  { status: 'half_day', short: 'HD', activeCls: 'bg-amber-600 text-white border-amber-600' },
  { status: 'absent', short: 'A', activeCls: 'bg-rose-700 text-white border-rose-700' },
  { status: 'paid_leave', short: 'PL', activeCls: 'bg-blue-700 text-white border-blue-700' },
  { status: 'week_off', short: 'WO', activeCls: 'bg-slate-700 text-white border-slate-700' },
];

export const StaffHrView: React.FC<StaffHrViewProps> = ({
  staffMembers,
  attendanceRecords,
  salaryPayments,
  todayIso,
  activeRole,
  lang,
  onAddOrUpdateStaff,
  onToggleStaffStatus,
  onMarkAttendance,
  onBulkMarkPresent,
  onUpdateStaffProductionKg,
  onSaveSalaryPayment,
  onExportPayrollExcel,
  onExportSalarySlipPdf,
}) => {
  const defaultMonth = todayIso.slice(0, 7);
  const [activeTab, setActiveTab] = useState<StaffHrTab>('attendance');
  const [selectedMonth, setSelectedMonth] = useState<string>(defaultMonth);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [deptFilter, setDeptFilter] = useState<'all' | StaffDepartment>('all');
  const [shiftFilter, setShiftFilter] = useState<'all' | StaffShift>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [directoryScope, setDirectoryScope] = useState<'new_joined' | 'all'>('new_joined');

  const [staffModalOpen, setStaffModalOpen] = useState<boolean>(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [payingRow, setPayingRow] = useState<StaffMonthlyPayrollRow | null>(null);
  const [productionDrafts, setProductionDrafts] = useState<Record<string, string>>({});

  const canManageStaff = activeRole === 'admin' || activeRole === 'approver';
  const canSettleSalary = activeRole === 'admin' || activeRole === 'accountant';

  const commitProductionDraft = (row: StaffMonthlyPayrollRow) => {
    const key = `${row.staff.id}::${row.salaryMonth}`;
    const raw = productionDrafts[key];
    if (raw === undefined) return;
    const parsed = Math.min(1000000, Math.max(0, round2(Number(raw) || 0)));
    setProductionDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (parsed !== row.productionKg) {
      onUpdateStaffProductionKg(row, parsed);
    }
  };

  const availableMonths = useMemo(() => {
    const [yrStr, moStr] = defaultMonth.split('-');
    const yr = Number(yrStr) || 2026;
    const mo = Number(moStr) || 12;
    const prevYr = mo === 1 ? yr - 1 : yr;
    const prevMo = mo === 1 ? 12 : mo - 1;
    const prevMonth = `${prevYr}-${String(prevMo).padStart(2, '0')}`;

    const set = new Set<string>([defaultMonth, prevMonth]);
    for (const r of attendanceRecords) {
      if (r.attendanceMonth) set.add(r.attendanceMonth);
    }
    for (const p of salaryPayments) {
      if (p.salaryMonth) set.add(p.salaryMonth);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [attendanceRecords, defaultMonth, salaryPayments]);

  const activeStaffCount = useMemo(
    () => staffMembers.filter((s) => s.status === 'active').length,
    [staffMembers]
  );

  const newJoinedStaffList = useMemo(
    () =>
      staffMembers
        .filter((s) => isNewJoinedStaff(s.joiningDate, todayIso, 30))
        .sort((a, b) => b.joiningDate.localeCompare(a.joiningDate)),
    [staffMembers, todayIso]
  );

  const dailySummary = useMemo(
    () => buildDailyAttendanceSummary(staffMembers, attendanceRecords, selectedDate),
    [staffMembers, attendanceRecords, selectedDate]
  );

  const payrollSummary = useMemo(
    () =>
      buildMonthlyPayrollSummary({
        staffList: staffMembers,
        attendanceRecords,
        salaryPayments,
        salaryMonth: selectedMonth,
        referenceDateIso: todayIso,
      }),
    [staffMembers, attendanceRecords, salaryPayments, selectedMonth, todayIso]
  );

  const attendanceMapForDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const rec of attendanceRecords) {
      if (rec.attendanceDate === selectedDate) {
        map.set(rec.staffId, rec);
      }
    }
    return map;
  }, [attendanceRecords, selectedDate]);

  const matchesFilters = (s: StaffMember) => {
    if (deptFilter !== 'all' && s.department !== deptFilter) return false;
    if (shiftFilter !== 'all' && s.shift !== shiftFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.empCode.toLowerCase().includes(q) ||
        s.designation.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q)
      );
    }
    return true;
  };

  const filteredAttendanceStaff = useMemo(
    () =>
      staffMembers
        .filter((s) => s.status === 'active' && s.joiningDate <= selectedDate && matchesFilters(s))
        .sort((a, b) => a.empCode.localeCompare(b.empCode)),
    [staffMembers, selectedDate, deptFilter, shiftFilter, searchQuery]
  );

  const unmarkedVisibleStaff = useMemo(
    () => filteredAttendanceStaff.filter((s) => !attendanceMapForDate.has(s.id)),
    [filteredAttendanceStaff, attendanceMapForDate]
  );

  const filteredPayrollRows = useMemo(
    () => payrollSummary.rows.filter((r) => matchesFilters(r.staff)),
    [payrollSummary.rows, deptFilter, shiftFilter, searchQuery]
  );

  const filteredDirectoryStaff = useMemo(() => {
    const base =
      directoryScope === 'new_joined'
        ? newJoinedStaffList
        : [...staffMembers].sort((a, b) => b.joiningDate.localeCompare(a.joiningDate));
    return base.filter(matchesFilters);
  }, [directoryScope, newJoinedStaffList, staffMembers, deptFilter, shiftFilter, searchQuery]);

  const openAddStaffModal = () => {
    setEditingStaff(null);
    setStaffModalOpen(true);
  };

  const openEditStaffModal = (staff: StaffMember) => {
    setEditingStaff(staff);
    setStaffModalOpen(true);
  };

  const formatTenureText = (joiningDate: string) => {
    const days = diffDaysIso(joiningDate, todayIso);
    if (days < 0) return lang === 'hi' ? `${Math.abs(days)} दिन में जॉइन` : `Starts in ${Math.abs(days)}d`;
    if (days === 0) return lang === 'hi' ? 'आज जुड़े' : 'Joined today';
    if (days === 1) return lang === 'hi' ? '1 दिन पहले' : '1 day ago';
    if (days < 30) return lang === 'hi' ? `${days} दिन पहले` : `${days} days ago`;
    const months = Math.floor(days / 30);
    if (months < 12) return lang === 'hi' ? `${months} माह` : `${months} mo`;
    const years = Math.floor(months / 12);
    const remMo = months % 12;
    return remMo > 0 ? `${years}y ${remMo}m` : `${years}y`;
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {t(lang, 'staffHrTitle')}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">{t(lang, 'staffHrSubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label htmlFor="hr-month-select" className="sr-only">
            {t(lang, 'salaryMonthLabel')}
          </label>
          <select
            id="hr-month-select"
            data-testid="hr-month-select"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => onExportPayrollExcel(selectedMonth)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            <span>{t(lang, 'exportExcel')}</span>
          </button>

          {canManageStaff && (
            <button
              type="button"
              data-testid="open-add-staff-btn"
              onClick={openAddStaffModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{t(lang, 'addNewStaffBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Flat KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">{t(lang, 'kpiActiveStaff')}</div>
          <div
            data-testid="kpi-active-staff"
            className="mt-1.5 text-2xl font-bold font-mono text-slate-900 tabular-nums"
          >
            {activeStaffCount}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 flex items-center justify-between">
            <span>
              {newJoinedStaffList.length} {t(lang, 'newJoined30dLabel')}
            </span>
            <button
              type="button"
              onClick={() => {
                setDirectoryScope('new_joined');
                setActiveTab('newStaff');
              }}
              className="text-[#1D4ED8] font-semibold hover:underline whitespace-nowrap"
            >
              {lang === 'hi' ? 'देखें' : 'View'}
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">
            {t(lang, 'kpiTodayAttendance')} ({selectedDate})
          </div>
          <div
            data-testid="kpi-daily-attendance"
            className="mt-1.5 text-2xl font-bold font-mono text-emerald-700 tabular-nums"
          >
            {dailySummary.presentCount}
            <span className="text-sm font-semibold text-slate-400">
              {' '}
              / {dailySummary.totalActiveStaff}
            </span>
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            {dailySummary.halfDayCount} HD · {dailySummary.absentCount} A · {dailySummary.totalOvertimeHours}h OT
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">
            {t(lang, 'kpiMonthlyPayroll')} ({selectedMonth})
          </div>
          <div
            data-testid="kpi-monthly-payroll"
            className="mt-1.5 text-2xl font-bold font-mono text-slate-900 tabular-nums"
          >
            {formatCurrencyInr(payrollSummary.totalNetPayableInr)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            {payrollSummary.totalProductionKg.toLocaleString('en-IN')} kg · OT {formatCurrencyInr(payrollSummary.totalOvertimePayInr)} · Ded {formatCurrencyInr(payrollSummary.totalDeductionsInr)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">{t(lang, 'kpiSalaryDisbursed')}</div>
          <div
            data-testid="kpi-salary-paid"
            className="mt-1.5 text-2xl font-bold font-mono text-slate-900 tabular-nums"
          >
            {formatCurrencyInr(payrollSummary.totalPaidInr)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            {lang === 'hi' ? 'शेष' : 'Due'}:{' '}
            <span className={payrollSummary.totalPendingInr > 0 ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-semibold'}>
              {formatCurrencyInr(payrollSummary.totalPendingInr)}
            </span>{' '}
            · {payrollSummary.paidStaffCount}/{payrollSummary.staffCount} {lang === 'hi' ? 'पूर्ण' : 'paid'}
          </div>
        </div>
      </div>

      {/* Main Segmented Tab Container */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {/* Top Tab & Shared Filter Bar */}
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Attendance, Salary and New Joined Staff sections"
            className="flex flex-wrap sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md self-start w-full sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'attendance'}
              data-testid="tab-attendance"
              onClick={() => setActiveTab('attendance')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'attendance'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(lang, 'tabDailyAttendance')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'salary'}
              data-testid="tab-salary"
              onClick={() => setActiveTab('salary')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'salary'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(lang, 'tabMonthlySalary')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'newStaff'}
              data-testid="tab-new-staff"
              onClick={() => setActiveTab('newStaff')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'newStaff'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t(lang, 'tabNewJoinedStaff')} ({newJoinedStaffList.length})
            </button>
          </div>

          {/* Shared Filter Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search staff by name, code, or phone"
                placeholder={t(lang, 'searchStaffPlaceholder')}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <select
              aria-label="Filter by department"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value as 'all' | StaffDepartment)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
            >
              <option value="all">{lang === 'hi' ? 'सभी विभाग' : 'All Departments'}</option>
              {STAFF_DEPARTMENTS.map((d) => (
                <option key={d.id} value={d.id}>
                  {lang === 'hi' ? d.labelHi : d.labelEn}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by shift"
              value={shiftFilter}
              onChange={(e) => setShiftFilter(e.target.value as 'all' | StaffShift)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
            >
              <option value="all">{lang === 'hi' ? 'सभी शिफ्ट' : 'All Shifts'}</option>
              {STAFF_SHIFTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {lang === 'hi' ? s.labelHi : s.labelEn}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* TAB 1: DAILY ATTENDANCE */}
        {activeTab === 'attendance' && (
          <div>
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <label htmlFor="attendance-date-picker" className="font-semibold text-slate-700 whitespace-nowrap">
                    {t(lang, 'attendanceDateLabel')}
                  </label>
                  <input
                    id="attendance-date-picker"
                    data-testid="attendance-date-picker"
                    type="date"
                    value={selectedDate}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      setSelectedDate(e.target.value);
                      setSelectedMonth(e.target.value.slice(0, 7));
                    }}
                    className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <span className="text-slate-500">
                  P = Present · HD = Half Day · A = Absent · PL = Paid Leave · WO = Week Off
                </span>
              </div>

              <button
                type="button"
                data-testid="mark-remaining-present-btn"
                disabled={unmarkedVisibleStaff.length === 0}
                onClick={() => onBulkMarkPresent(selectedDate, unmarkedVisibleStaff)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>
                  {t(lang, 'markRemainingPresentBtn')} ({unmarkedVisibleStaff.length})
                </span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 text-left font-semibold">{lang === 'hi' ? 'कर्मचारी' : 'Staff Member'}</th>
                    <th className="py-2.5 px-3 text-left font-semibold">{lang === 'hi' ? 'विभाग व शिफ्ट' : 'Department & Shift'}</th>
                    <th className="py-2.5 px-3 text-left font-semibold">{lang === 'hi' ? 'उपस्थिति स्थिति' : 'Attendance Status'}</th>
                    <th className="py-2.5 px-3 text-right font-semibold">{lang === 'hi' ? 'ओवरटाइम (घंटे)' : 'OT Hours'}</th>
                    <th className="py-2.5 px-4 text-right font-semibold">{lang === 'hi' ? 'वर्तमान स्थिति' : 'Recorded'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAttendanceStaff.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 px-4 text-center text-slate-500">
                        {lang === 'hi'
                          ? 'इस तारीख और फ़िल्टर के लिए कोई सक्रिय कर्मचारी उपलब्ध नहीं है।'
                          : 'No active staff match the selected date and filters.'}
                      </td>
                    </tr>
                  ) : (
                    filteredAttendanceStaff.map((staff) => {
                      const rec = attendanceMapForDate.get(staff.id);
                      const currentStatus = rec?.status;
                      const currentOt = rec?.overtimeHours ?? 0;
                      const isNew = isNewJoinedStaff(staff.joiningDate, todayIso, 30);

                      return (
                        <tr key={staff.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4">
                            <div className="font-semibold text-slate-900 flex items-center gap-2">
                              <span>{staff.fullName}</span>
                              {isNew && (
                                <span className="text-[11px] font-semibold text-blue-700">
                                  · {lang === 'hi' ? 'नया' : 'New'}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {staff.empCode} · {staff.designation}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            <div>{getDepartmentLabel(staff.department, lang)}</div>
                            <div className="text-[11px] text-slate-500">
                              {getShiftLabel(staff.shift, lang)}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="inline-flex items-center gap-1">
                              {ATTENDANCE_BUTTONS.map((btn) => {
                                const isActive = currentStatus === btn.status;
                                return (
                                  <button
                                    key={btn.status}
                                    type="button"
                                    aria-label={`Mark ${staff.fullName} ${ATTENDANCE_STATUS_META[btn.status].labelEn}`}
                                    aria-pressed={isActive}
                                    onClick={() =>
                                      onMarkAttendance(
                                        staff,
                                        selectedDate,
                                        btn.status,
                                        btn.status === 'absent' || btn.status === 'paid_leave' || btn.status === 'week_off'
                                          ? 0
                                          : currentOt
                                      )
                                    }
                                    className={`w-9 py-1 text-[11px] font-mono font-semibold rounded border transition-colors ${
                                      isActive
                                        ? btn.activeCls
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    {btn.short}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <input
                              type="number"
                              min="0"
                              max="12"
                              step="0.5"
                              aria-label={`Overtime hours for ${staff.fullName}`}
                              value={currentOt}
                              disabled={currentStatus === 'absent' || currentStatus === 'paid_leave' || currentStatus === 'week_off'}
                              onChange={(e) => {
                                const nextOt = Math.min(12, Math.max(0, Number(e.target.value) || 0));
                                onMarkAttendance(
                                  staff,
                                  selectedDate,
                                  currentStatus ?? 'present',
                                  nextOt
                                );
                              }}
                              className="w-16 px-2 py-1 text-right text-xs font-mono tabular-nums bg-white border border-slate-300 rounded disabled:bg-slate-50 disabled:text-slate-400"
                            />
                          </td>
                          <td className="py-2.5 px-4 text-right font-medium whitespace-nowrap">
                            {currentStatus ? (
                              <span
                                className={
                                  currentStatus === 'present'
                                    ? 'text-emerald-700'
                                    : currentStatus === 'half_day'
                                    ? 'text-amber-700'
                                    : currentStatus === 'absent'
                                    ? 'text-rose-700'
                                    : 'text-slate-700'
                                }
                              >
                                {lang === 'hi'
                                  ? ATTENDANCE_STATUS_META[currentStatus].labelHi
                                  : ATTENDANCE_STATUS_META[currentStatus].labelEn}
                              </span>
                            ) : (
                              <span className="text-slate-400">
                                {lang === 'hi' ? 'अंकित नहीं' : 'Not marked'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: MONTHLY SALARY & PAYROLL */}
        {activeTab === 'salary' && (
          <div>
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                {lang === 'hi'
                  ? 'मशीन स्टाफ (TFO, कॉम्बिनेटर/S&Z, वाइंडिंग): मासिक उत्पादन (kg × ₹/kg) · अन्य स्टाफ (लैब, रखरखाव, ऑफिस): फिक्स्ड मासिक वेतन'
                  : 'Machine Staff (TFO, Combinator/S&Z, Winding): Monthly Production (kg × ₹/kg) · Other Staff (QC Lab, Maintenance, Office): Fixed Monthly Pay'}
              </span>
              <span className="font-mono text-slate-700 tabular-nums whitespace-nowrap">
                {lang === 'hi'
                  ? `मशीन: ${payrollSummary.machineStaffCount} (${payrollSummary.totalProductionKg.toLocaleString('en-IN')} kg) · फिक्स्ड: ${payrollSummary.fixedPayStaffCount}`
                  : `Machine: ${payrollSummary.machineStaffCount} (${payrollSummary.totalProductionKg.toLocaleString('en-IN')} kg) · Fixed: ${payrollSummary.fixedPayStaffCount}`}
              </span>
            </div>

            {!canSettleSalary && (
              <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
                {lang === 'hi'
                  ? 'उत्पादन kg, वेतन भुगतान और अग्रिम कटौती दर्ज करने के लिए एडमिन या अकाउंटेंट भूमिका चुनें।'
                  : 'Switch to Admin or Accountant role to enter monthly production kg, record salary payouts, and adjust advances.'}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 text-left font-semibold">{lang === 'hi' ? 'कर्मचारी' : 'Staff Member'}</th>
                    <th className="py-2.5 px-3 text-right font-semibold">{lang === 'hi' ? 'वेतन आधार / दर' : 'Pay Basis / Rate'}</th>
                    <th className="py-2.5 px-3 text-right font-semibold">{lang === 'hi' ? 'उत्पादन (kg) / देय दिन' : 'Production (kg) / Days'}</th>
                    <th className="py-2.5 px-3 text-right font-semibold">{lang === 'hi' ? 'अर्जित + OT' : 'Earned + OT'}</th>
                    <th className="py-2.5 px-3 text-right font-semibold">{lang === 'hi' ? 'बोनस / कटौती' : 'Bonus / Ded.'}</th>
                    <th className="py-2.5 px-3 text-right font-semibold">{lang === 'hi' ? 'शुद्ध देय' : 'Net Payable'}</th>
                    <th className="py-2.5 px-3 text-right font-semibold">{lang === 'hi' ? 'भुगतान / शेष' : 'Paid / Balance'}</th>
                    <th className="py-2.5 px-4 text-right font-semibold">{lang === 'hi' ? 'कार्रवाई' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPayrollRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 px-4 text-center text-slate-500">
                        {lang === 'hi'
                          ? 'इस माह के लिए कोई वेतन रिकॉर्ड उपलब्ध नहीं है।'
                          : 'No payroll records match the selected month and filters.'}
                      </td>
                    </tr>
                  ) : (
                    filteredPayrollRows.map((row) => {
                      const draftKey = `${row.staff.id}::${row.salaryMonth}`;
                      const prodInputValue =
                        productionDrafts[draftKey] !== undefined
                          ? productionDrafts[draftKey]
                          : String(row.productionKg);

                      return (
                        <tr key={row.staff.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                              <span>{row.staff.fullName}</span>
                              {row.isNewJoiner && (
                                <span className="text-[11px] font-semibold text-blue-700">
                                  · {lang === 'hi' ? 'नया' : 'New'}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              <span className="font-mono">{row.staff.empCode}</span> ·{' '}
                              {getDepartmentLabel(row.staff.department, lang)}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {row.isMachineStaff ? (
                              <>
                                <div className="font-semibold text-slate-900">
                                  ₹{row.productionRatePerKgInr.toFixed(2)}/kg
                                </div>
                                <div className="text-[11px] font-sans font-medium text-blue-700">
                                  {lang === 'hi' ? 'उत्पादन / माह' : 'Production / mo'}
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="font-semibold text-slate-900">
                                  {formatCurrencyInr(row.staff.baseSalaryInr)}/mo
                                </div>
                                <div className="text-[11px] font-sans text-slate-500">
                                  {lang === 'hi' ? 'फिक्स्ड वेतन' : 'Fixed Pay'}
                                </div>
                              </>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            {row.isMachineStaff ? (
                              <div>
                                <div className="inline-flex items-center justify-end gap-1">
                                  <input
                                    type="number"
                                    min="0"
                                    max="1000000"
                                    step="0.5"
                                    data-testid={`prod-kg-input-${row.staff.id}`}
                                    aria-label={`Monthly production kg for ${row.staff.fullName}`}
                                    disabled={!canSettleSalary}
                                    value={prodInputValue}
                                    onChange={(e) =>
                                      setProductionDrafts((prev) => ({
                                        ...prev,
                                        [draftKey]: e.target.value,
                                      }))
                                    }
                                    onBlur={() => commitProductionDraft(row)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.currentTarget.blur();
                                      }
                                    }}
                                    className="w-24 px-2 py-1 text-right text-xs font-mono font-semibold tabular-nums text-slate-900 bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
                                  />
                                  <span className="text-[11px] text-slate-500">kg</span>
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {row.presentDays}P · {row.halfDays}HD · {row.absentDays}A
                                  {row.overtimeHours > 0 ? ` · ${row.overtimeHours}h OT` : ''}
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="font-semibold text-slate-900">
                                  {row.payableDays} / {row.daysInMonth}d
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {row.presentDays}P · {row.halfDays}HD · {row.absentDays}A
                                  {row.overtimeHours > 0 ? ` · ${row.overtimeHours}h OT` : ''}
                                </div>
                              </>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="text-slate-900">{formatCurrencyInr(row.grossEarnedInr)}</div>
                            <div className="text-[11px] text-slate-500">
                              {row.isMachineStaff
                                ? `${row.productionKg.toLocaleString('en-IN')} kg · OT ${formatCurrencyInr(row.overtimePayInr)}`
                                : `OT ${formatCurrencyInr(row.overtimePayInr)}`}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="text-emerald-700">+{formatCurrencyInr(row.bonusInr)}</div>
                            <div className="text-[11px] text-rose-700">
                              -{formatCurrencyInr(row.advanceDeductionInr + row.otherDeductionInr)}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatCurrencyInr(row.netPayableInr)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <div
                              className={
                                row.paymentStatus === 'paid'
                                  ? 'font-semibold text-emerald-700'
                                  : row.paymentStatus === 'partial'
                                  ? 'font-semibold text-amber-700'
                                  : 'text-slate-600'
                              }
                            >
                              {formatCurrencyInr(row.paidAmountInr)}{' '}
                              <span className="text-[11px] font-sans uppercase">
                                ({row.paymentStatus})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {lang === 'hi' ? 'शेष' : 'Bal'}: {formatCurrencyInr(row.balanceDueInr)}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {canSettleSalary && (
                                <button
                                  type="button"
                                  aria-label={`Pay or adjust salary for ${row.staff.fullName}`}
                                  onClick={() => setPayingRow(row)}
                                  className="px-2.5 py-1 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded transition-colors whitespace-nowrap"
                                >
                                  {lang === 'hi' ? 'भुगतान / सुधार' : 'Pay / Adjust'}
                                </button>
                              )}
                              <button
                                type="button"
                                aria-label={`Download salary slip PDF for ${row.staff.fullName}`}
                                onClick={() => onExportSalarySlipPdf(row)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded transition-colors whitespace-nowrap"
                              >
                                <FileText className="w-3 h-3" />
                                <span>{lang === 'hi' ? 'स्लिप' : 'Slip PDF'}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {filteredPayrollRows.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                      <td colSpan={3} className="py-2.5 px-4 text-left">
                        {lang === 'hi'
                          ? `कुल योग (${filteredPayrollRows.length} कर्मचारी · ${round2(
                              filteredPayrollRows.reduce((acc, r) => acc + r.productionKg, 0)
                            ).toLocaleString('en-IN')} kg उत्पादन)`
                          : `Totals (${filteredPayrollRows.length} staff · ${round2(
                              filteredPayrollRows.reduce((acc, r) => acc + r.productionKg, 0)
                            ).toLocaleString('en-IN')} kg production)`}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatCurrencyInr(
                          filteredPayrollRows.reduce((acc, r) => acc + r.grossEarnedInr + r.overtimePayInr, 0)
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        -{formatCurrencyInr(
                          filteredPayrollRows.reduce(
                            (acc, r) => acc + r.advanceDeductionInr + r.otherDeductionInr,
                            0
                          )
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                        {formatCurrencyInr(
                          filteredPayrollRows.reduce((acc, r) => acc + r.netPayableInr, 0)
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatCurrencyInr(
                          filteredPayrollRows.reduce((acc, r) => acc + r.paidAmountInr, 0)
                        )}
                      </td>
                      <td className="py-2.5 px-4" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: NEW JOINED STAFF & DIRECTORY */}
        {activeTab === 'newStaff' && (
          <div>
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-md self-start">
                <button
                  type="button"
                  onClick={() => setDirectoryScope('new_joined')}
                  className={`px-3 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                    directoryScope === 'new_joined'
                      ? 'bg-[#0F172A] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang === 'hi'
                    ? `नए जुड़े (पिछले 30 दिन) (${newJoinedStaffList.length})`
                    : `New Joined (Last 30d) (${newJoinedStaffList.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => setDirectoryScope('all')}
                  className={`px-3 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                    directoryScope === 'all'
                      ? 'bg-[#0F172A] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang === 'hi'
                    ? `सभी कर्मचारी (${staffMembers.length})`
                    : `All Mill Staff (${staffMembers.length})`}
                </button>
              </div>

              <span className="text-xs text-slate-500">
                {lang === 'hi'
                  ? 'मशीन स्टाफ का वेतन मासिक उत्पादन (₹/kg) से और अन्य स्टाफ का फिक्स्ड मासिक वेतन से गणना होता है।'
                  : 'Machine staff earn monthly production pay (₹/kg); all other staff are on fixed monthly pay.'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 text-left font-semibold">{lang === 'hi' ? 'कर्मचारी व संपर्क' : 'Staff & Contact'}</th>
                    <th className="py-2.5 px-3 text-left font-semibold">{lang === 'hi' ? 'विभाग, पद व शिफ्ट' : 'Department, Role & Shift'}</th>
                    <th className="py-2.5 px-3 text-left font-semibold">{lang === 'hi' ? 'जॉइनिंग तारीख' : 'Joining Date'}</th>
                    <th className="py-2.5 px-3 text-right font-semibold">{lang === 'hi' ? 'वेतन संरचना' : 'Salary Structure'}</th>
                    <th className="py-2.5 px-3 text-left font-semibold">{lang === 'hi' ? 'ID / स्थिति' : 'Verification & Status'}</th>
                    <th className="py-2.5 px-4 text-right font-semibold">{lang === 'hi' ? 'कार्रवाई' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDirectoryStaff.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 px-4 text-center text-slate-500">
                        <div>
                          {directoryScope === 'new_joined'
                            ? lang === 'hi'
                              ? 'पिछले 30 दिनों में कोई नया कर्मचारी नहीं जुड़ा है।'
                              : 'No new staff joined in the last 30 days matching your filters.'
                            : lang === 'hi'
                            ? 'कोई कर्मचारी नहीं मिला।'
                            : 'No staff members match the current filters.'}
                        </div>
                        {canManageStaff && (
                          <button
                            type="button"
                            onClick={openAddStaffModal}
                            className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-blue-800"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>{t(lang, 'addNewStaffBtn')}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredDirectoryStaff.map((staff) => {
                      const isNew = isNewJoinedStaff(staff.joiningDate, todayIso, 30);
                      return (
                        <tr key={staff.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">
                              {staff.fullName}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {staff.empCode} · {staff.phone}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-700">
                            <div className="font-medium text-slate-900">{staff.designation}</div>
                            <div className="text-[11px] text-slate-500">
                              {getDepartmentLabel(staff.department, lang)} · {getShiftLabel(staff.shift, lang)}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-mono text-slate-900">{staff.joiningDate}</div>
                            <div
                              className={`text-[11px] ${
                                isNew ? 'font-semibold text-blue-700' : 'text-slate-500'
                              }`}
                            >
                              {formatTenureText(staff.joiningDate)}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            {isMachineStaffDepartment(staff.department) || staff.salaryType === 'production' ? (
                              <>
                                <div className="font-semibold text-slate-900">
                                  ₹{staff.baseSalaryInr.toFixed(2)}
                                  <span className="text-[11px] font-normal text-slate-500">/kg</span>
                                </div>
                                <div className="text-[11px] font-sans text-blue-700">
                                  {lang === 'hi' ? 'उत्पादन / माह' : 'Production / mo'} · OT {formatCurrencyInr(staff.overtimeRatePerHrInr)}/hr
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="font-semibold text-slate-900">
                                  {formatCurrencyInr(staff.baseSalaryInr)}
                                  <span className="text-[11px] font-normal text-slate-500">/mo</span>
                                </div>
                                <div className="text-[11px] font-sans text-slate-500">
                                  {lang === 'hi' ? 'फिक्स्ड पे' : 'Fixed Pay'} · OT {formatCurrencyInr(staff.overtimeRatePerHrInr)}/hr
                                </div>
                              </>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <div
                              className={`font-semibold ${
                                staff.status === 'active' ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {staff.status === 'active'
                                ? lang === 'hi'
                                  ? 'सक्रिय (Active)'
                                  : 'Active'
                                : lang === 'hi'
                                ? 'निष्क्रिय (Inactive)'
                                : 'Inactive'}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {staff.aadhaarLast4 ? `ID ****${staff.aadhaarLast4}` : 'ID pending'}
                              {staff.bankAccountLast4 ? ` · A/c ****${staff.bankAccountLast4}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {canManageStaff ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label={`Edit details for ${staff.fullName}`}
                                  onClick={() => openEditStaffModal(staff)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded transition-colors"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>{lang === 'hi' ? 'संपादित' : 'Edit'}</span>
                                </button>
                                <button
                                  type="button"
                                  aria-label={
                                    staff.status === 'active'
                                      ? `Mark ${staff.fullName} inactive`
                                      : `Reactivate ${staff.fullName}`
                                  }
                                  onClick={() =>
                                    onToggleStaffStatus(
                                      staff.id,
                                      staff.status === 'active' ? 'inactive' : 'active'
                                    )
                                  }
                                  className="px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-100 rounded transition-colors"
                                >
                                  {staff.status === 'active'
                                    ? lang === 'hi'
                                      ? 'निष्क्रिय'
                                      : 'Deactivate'
                                    : lang === 'hi'
                                    ? 'सक्रिय करें'
                                    : 'Activate'}
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">View only</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Staff Modal */}
      <NewStaffModal
        open={staffModalOpen}
        existingStaff={staffMembers}
        editingStaff={editingStaff}
        todayIso={todayIso}
        lang={lang}
        onClose={() => setStaffModalOpen(false)}
        onSave={onAddOrUpdateStaff}
      />

      {/* Salary Settlement / Advance Modal */}
      <SalaryPayModal
        row={payingRow}
        todayIso={todayIso}
        lang={lang}
        onClose={() => setPayingRow(null)}
        onSave={onSaveSalaryPayment}
      />
    </div>
  );
};
