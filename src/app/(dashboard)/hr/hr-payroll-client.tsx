'use client';

import * as React from 'react';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Calendar,
  Clock,
  UserCheck,
  UserX,
  FileText,
  AlertCircle,
  Plus,
  CheckCircle2,
  XCircle,
  CreditCard,
  Building2,
  Search,
  Filter,
  RefreshCw,
  Printer,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  Wallet,
  IndianRupee,
  Layers,
  Edit2,
  Send,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { formatMoney } from '@/lib/currency';
import { SalarySlipModal } from './salary-slip-modal';
import {
  getDailyAttendance,
  markStaffAttendance,
  getLeaveRequests,
  createLeaveRequest,
  updateLeaveRequestStatus,
  getMonthlyPayroll,
  generateMonthlyPayroll,
  markPayrollPaid,
  updateStaffSalary,
} from '@/actions/hr-payroll.actions';
import { useTranslation } from '@/providers/i18n-context';

interface HrPayrollClientProps {
  initialAttendance: any;
  initialLeaves: any[];
  initialPayroll: any;
  tenant: any;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export function HrPayrollClient({
  initialAttendance,
  initialLeaves,
  initialPayroll,
  tenant,
}: HrPayrollClientProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Primary Workspace Tab State
  const [activeTab, setActiveTab] = useState<'attendance' | 'leaves' | 'payroll'>('attendance');

  // ==========================================
  // TAB 1: ATTENDANCE STATE
  // ==========================================
  const [selectedDate, setSelectedDate] = useState<string>(
    () => initialAttendance?.date || new Date().toISOString().split('T')[0]
  );
  const [attendanceData, setAttendanceData] = useState<any>(initialAttendance);
  const [attendanceSearch, setAttendanceSearch] = useState('');
  const [updatingStaffId, setUpdatingStaffId] = useState<string | null>(null);

  // Quick Salary Edit Dialog
  const [salaryDialogOpen, setSalaryDialogOpen] = useState(false);
  const [salaryTargetStaff, setSalaryTargetStaff] = useState<any>(null);
  const [newSalaryInput, setNewSalaryInput] = useState('');

  // ==========================================
  // TAB 2: LEAVE DESK STATE
  // ==========================================
  const [leaveRequests, setLeaveRequests] = useState<any[]>(initialLeaves || []);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [selectedLeaveStaffId, setSelectedLeaveStaffId] = useState('');
  const [leaveType, setLeaveType] = useState<'SICK' | 'CASUAL' | 'ANNUAL' | 'MATERNITY'>('CASUAL');
  const [leaveStartDate, setLeaveStartDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [leaveEndDate, setLeaveEndDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);

  // ==========================================
  // TAB 3: PAYROLL STATE
  // ==========================================
  const [payrollMonth, setPayrollMonth] = useState<number>(
    () => initialPayroll?.month || new Date().getMonth() + 1
  );
  const [payrollYear, setPayrollYear] = useState<number>(
    () => initialPayroll?.year || new Date().getFullYear()
  );
  const [payrollData, setPayrollData] = useState<any>(initialPayroll);
  const [payrollSearch, setPayrollSearch] = useState('');

  // Mark Paid Dialog State
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [targetPayrollRecord, setTargetPayrollRecord] = useState<any>(null);
  const [paymentMode, setPaymentMode] = useState('BANK_TRANSFER');
  const [transactionRef, setTransactionRef] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');

  // Printable Payslip Modal State
  const [slipModalOpen, setSlipModalOpen] = useState(false);
  const [selectedSlipPayroll, setSelectedSlipPayroll] = useState<any>(null);

  // ==========================================
  // HANDLERS: ATTENDANCE
  // ==========================================

  const loadAttendanceForDate = async (newDate: string) => {
    setSelectedDate(newDate);
    startTransition(async () => {
      const res = await getDailyAttendance(newDate);
      if (res.success && res.data) {
        setAttendanceData(res.data);
      } else {
        toast.error(res.error || t('hr.toastAttendanceFailed'));
      }
    });
  };

  const handleShiftDate = (days: number) => {
    const cur = new Date(selectedDate);
    cur.setDate(cur.getDate() + 1 * days);
    const dateStr = cur.toISOString().split('T')[0];
    loadAttendanceForDate(dateStr);
  };

  const handleQuickMarkAttendance = async (
    userId: string,
    status: 'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'LEAVE'
  ) => {
    setUpdatingStaffId(userId);
    try {
      const res = await markStaffAttendance({
        userId,
        date: selectedDate,
        status,
        clockInTime: status === 'PRESENT' || status === 'HALF_DAY' ? '09:30' : null,
      });

      if (res.success) {
        toast.success(res.message);
        // Refresh local daily state
        const ref = await getDailyAttendance(selectedDate);
        if (ref.success && ref.data) {
          setAttendanceData(ref.data);
        }
      } else {
        toast.error(res.error || t('hr.toastUpdateAttendanceFailed'));
      }
    } catch {
      toast.error(t('hr.toastUnexpectedErr'));
    } finally {
      setUpdatingStaffId(null);
    }
  };

  const handleSaveSalary = async () => {
    if (!salaryTargetStaff) return;
    const salaryVal = Number(newSalaryInput);
    if (isNaN(salaryVal) || salaryVal < 0) {
      toast.error(t('hr.toastInvalidSalary'));
      return;
    }

    startTransition(async () => {
      const res = await updateStaffSalary({
        userId: salaryTargetStaff.userId,
        monthlySalary: salaryVal,
      });
      if (res.success) {
        toast.success(res.message);
        setSalaryDialogOpen(false);
        // Reload attendance and payroll
        const attRef = await getDailyAttendance(selectedDate);
        if (attRef.success) setAttendanceData(attRef.data);
      } else {
        toast.error(res.error);
      }
    });
  };

  // ==========================================
  // HANDLERS: LEAVE
  // ==========================================

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLeaveStaffId) {
      toast.error(t('hr.toastSelectEmployee'));
      return;
    }

    setLeaveSubmitting(true);
    try {
      const res = await createLeaveRequest({
        userId: selectedLeaveStaffId,
        type: leaveType,
        startDate: leaveStartDate,
        endDate: leaveEndDate,
        reason: leaveReason,
      });

      if (res.success) {
        toast.success(res.message);
        setLeaveModalOpen(false);
        setLeaveReason('');
        const updatedList = await getLeaveRequests();
        if (updatedList.success && updatedList.data) {
          setLeaveRequests(updatedList.data);
        }
      } else {
        toast.error(res.error);
      }
    } finally {
      setLeaveSubmitting(false);
    }
  };

  const handleUpdateLeaveStatus = async (
    leaveId: string,
    status: 'APPROVED' | 'REJECTED'
  ) => {
    startTransition(async () => {
      const res = await updateLeaveRequestStatus({ leaveId, status });
      if (res.success) {
        toast.success(res.message);
        const updatedList = await getLeaveRequests();
        if (updatedList.success && updatedList.data) {
          setLeaveRequests(updatedList.data);
        }
        // Also refresh daily attendance
        const attRef = await getDailyAttendance(selectedDate);
        if (attRef.success) setAttendanceData(attRef.data);
      } else {
        toast.error(res.error);
      }
    });
  };

  // ==========================================
  // HANDLERS: PAYROLL
  // ==========================================

  const loadPayroll = async (m: number, y: number) => {
    setPayrollMonth(m);
    setPayrollYear(y);
    startTransition(async () => {
      const res = await getMonthlyPayroll(m, y);
      if (res.success && res.data) {
        setPayrollData(res.data);
      } else {
        toast.error(res.error || t('hr.toastPayrollLoadFailed'));
      }
    });
  };

  const handleGeneratePayroll = async () => {
    startTransition(async () => {
      const res = await generateMonthlyPayroll(payrollMonth, payrollYear);
      if (res.success) {
        toast.success(res.message);
        const ref = await getMonthlyPayroll(payrollMonth, payrollYear);
        if (ref.success && ref.data) {
          setPayrollData(ref.data);
        }
      } else {
        toast.error(res.error || t('hr.toastPayrollGenFailed'));
      }
    });
  };

  const handleConfirmPayment = async () => {
    if (!targetPayrollRecord) return;
    startTransition(async () => {
      const res = await markPayrollPaid({
        payrollId: targetPayrollRecord.id,
        paymentMode,
        transactionRef,
        notes: paymentNotes,
      });

      if (res.success) {
        toast.success(res.message);
        setPayModalOpen(false);
        setTransactionRef('');
        setPaymentNotes('');
        const ref = await getMonthlyPayroll(payrollMonth, payrollYear);
        if (ref.success && ref.data) {
          setPayrollData(ref.data);
        }
      } else {
        toast.error(res.error);
      }
    });
  };

  // Filtered rosters
  const filteredRoster = (attendanceData?.roster || []).filter((s: any) =>
    s.name.toLowerCase().includes(attendanceSearch.toLowerCase()) ||
    s.employeeCode.toLowerCase().includes(attendanceSearch.toLowerCase()) ||
    s.designation.toLowerCase().includes(attendanceSearch.toLowerCase())
  );

  const filteredPayroll = (payrollData?.records || []).filter((p: any) =>
    p.staffName.toLowerCase().includes(payrollSearch.toLowerCase()) ||
    p.employeeCode.toLowerCase().includes(payrollSearch.toLowerCase()) ||
    p.designation.toLowerCase().includes(payrollSearch.toLowerCase())
  );

  const getLocalizedMonth = (monthNum: number) =>
    t(`hr.months.m${monthNum}`, {
      defaultValue: MONTH_NAMES[(monthNum || 1) - 1] || '',
    });

  return (
    <div className="space-y-6">
      {/* Top Header & Tab Navigation */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Layers className="h-6 w-6 text-primary" />
            {t('hr.pageTitle')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t('hr.pageDesc')}
          </p>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-1.5 p-1 bg-muted/60 rounded-xl border">
          <Button
            variant={activeTab === 'attendance' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('attendance')}
            className="gap-2 text-xs font-semibold rounded-lg"
          >
            <Calendar className="w-4 h-4" />
            {t('hr.tabAttendance')}
          </Button>
          <Button
            variant={activeTab === 'leaves' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('leaves')}
            className="gap-2 text-xs font-semibold rounded-lg"
          >
            <Clock className="w-4 h-4" />
            {t('hr.tabLeaves')}
            {leaveRequests.filter((l) => l.status === 'PENDING').length > 0 && (
              <span className="ml-1 px-1.5 py-0.2 bg-rose-500 text-white rounded-full text-[10px]">
                {leaveRequests.filter((l) => l.status === 'PENDING').length}
              </span>
            )}
          </Button>
          <Button
            variant={activeTab === 'payroll' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('payroll')}
            className="gap-2 text-xs font-semibold rounded-lg"
          >
            <IndianRupee className="w-4 h-4" />
            {t('hr.tabPayroll')}
          </Button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: DAILY ATTENDANCE REGISTER */}
      {/* ========================================================================= */}
      {activeTab === 'attendance' && (
        <div className="space-y-6">
          {/* Attendance Controls & Date Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border bg-card shadow-2xs">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                onClick={() => handleShiftDate(-1)}
                disabled={isPending}
                className="h-9 w-9"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Input
                type="date"
                value={selectedDate}
                onChange={(e) => loadAttendanceForDate(e.target.value)}
                className="w-44 font-semibold text-xs h-9"
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => handleShiftDate(1)}
                disabled={isPending}
                className="h-9 w-9"
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => loadAttendanceForDate(new Date().toISOString().split('T')[0])}
                className="text-xs text-primary font-medium"
              >
                {t('common.today')}
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-muted-foreground" />
                <Input
                  placeholder={t('hr.searchStaffPlaceholder')}
                  value={attendanceSearch}
                  onChange={(e) => setAttendanceSearch(e.target.value)}
                  className="pl-8 text-xs h-9"
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadAttendanceForDate(selectedDate)}
                disabled={isPending}
                className="gap-1.5 text-xs h-9"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isPending ? 'animate-spin' : ''}`} />
                {t('opsHub.ingestion.refreshBtn')}
              </Button>
            </div>
          </div>

          {/* Daily Attendance KPI Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <Card className="border shadow-2xs">
              <CardContent className="p-3 text-center">
                <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider block">
                  {t('hr.kpiTotalStaff')}
                </span>
                <span className="text-xl font-bold text-foreground">
                  {attendanceData?.stats?.totalStaff || 0}
                </span>
              </CardContent>
            </Card>

            <Card className="border border-emerald-500/20 bg-emerald-500/5 shadow-2xs">
              <CardContent className="p-3 text-center">
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 uppercase tracking-wider block">
                  {t('hr.kpiPresent')}
                </span>
                <span className="text-xl font-bold text-emerald-700 dark:text-emerald-300">
                  {attendanceData?.stats?.presentCount || 0}
                </span>
              </CardContent>
            </Card>

            <Card className="border border-amber-500/20 bg-amber-500/5 shadow-2xs">
              <CardContent className="p-3 text-center">
                <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 uppercase tracking-wider block">
                  {t('hr.kpiHalfDay')}
                </span>
                <span className="text-xl font-bold text-amber-700 dark:text-amber-300">
                  {attendanceData?.stats?.halfDayCount || 0}
                </span>
              </CardContent>
            </Card>

            <Card className="border border-rose-500/20 bg-rose-500/5 shadow-2xs">
              <CardContent className="p-3 text-center">
                <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400 uppercase tracking-wider block">
                  {t('hr.kpiAbsent')}
                </span>
                <span className="text-xl font-bold text-rose-700 dark:text-rose-300">
                  {attendanceData?.stats?.absentCount || 0}
                </span>
              </CardContent>
            </Card>

            <Card className="border border-blue-500/20 bg-blue-500/5 shadow-2xs">
              <CardContent className="p-3 text-center">
                <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400 uppercase tracking-wider block">
                  {t('hr.kpiOnLeave')}
                </span>
                <span className="text-xl font-bold text-blue-700 dark:text-blue-300">
                  {attendanceData?.stats?.leaveCount || 0}
                </span>
              </CardContent>
            </Card>

            <Card className="border border-slate-500/20 bg-muted/30 shadow-2xs">
              <CardContent className="p-3 text-center">
                <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider block">
                  {t('hr.kpiUnmarked')}
                </span>
                <span className="text-xl font-bold text-foreground">
                  {attendanceData?.stats?.unmarkedCount || 0}
                </span>
              </CardContent>
            </Card>
          </div>

          {/* Staff Roster Table */}
          <Card className="border shadow-2xs overflow-hidden">
            <CardHeader className="p-4 border-b bg-muted/20">
              <CardTitle className="text-sm font-semibold flex items-center justify-between">
                <span>{t('hr.rosterCardTitle', { date: selectedDate })}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {t('hr.showingEmployeesCount', { count: filteredRoster.length })}
                </span>
              </CardTitle>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/40 text-muted-foreground uppercase text-[10px] tracking-wider border-b font-medium">
                  <tr>
                    <th className="p-3.5 pl-4">{t('hr.colStaffMember')}</th>
                    <th className="p-3.5">{t('hr.colDesignation')}</th>
                    <th className="p-3.5">{t('hr.colBaseSalary')}</th>
                    <th className="p-3.5 text-center">{t('hr.colCurrentStatus')}</th>
                    <th className="p-3.5">{t('hr.colLogNotes')}</th>
                    <th className="p-3.5 text-right pr-4">{t('hr.colQuickAction')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredRoster.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-muted-foreground">
                        {t('hr.noStaffFound')}
                      </td>
                    </tr>
                  ) : (
                    filteredRoster.map((staff: any) => {
                      const isUpdating = updatingStaffId === staff.userId;
                      return (
                        <tr key={staff.userId} className="hover:bg-muted/30 transition-colors">
                          <td className="p-3.5 pl-4">
                            <div className="font-semibold text-foreground">{staff.name}</div>
                            <div className="text-[11px] text-muted-foreground font-mono">
                              {staff.employeeCode}
                            </div>
                          </td>
                          <td className="p-3.5">
                            <span className="font-medium text-foreground">{staff.designation}</span>
                            <div className="text-[10px] text-muted-foreground">{staff.department}</div>
                          </td>
                          <td className="p-3.5">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-foreground">
                                {staff.monthlySalary > 0
                                  ? formatMoney(staff.monthlySalary)
                                  : t('hr.salaryNotSet')}
                              </span>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => {
                                  setSalaryTargetStaff(staff);
                                  setNewSalaryInput(staff.monthlySalary?.toString() || '');
                                  setSalaryDialogOpen(true);
                                }}
                                className="h-6 w-6 text-muted-foreground hover:text-primary"
                                title={t('hr.editSalaryTooltip')}
                              >
                                <Edit2 className="w-3 h-3" />
                              </Button>
                            </div>
                          </td>
                          <td className="p-3.5 text-center">
                            {staff.status === 'PRESENT' && (
                              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                                {t('hr.badgePresent')}
                              </Badge>
                            )}
                            {staff.status === 'HALF_DAY' && (
                              <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30">
                                {t('hr.badgeHalfDay')}
                              </Badge>
                            )}
                            {staff.status === 'ABSENT' && (
                              <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30">
                                {t('hr.badgeAbsent')}
                              </Badge>
                            )}
                            {staff.status === 'LEAVE' && (
                              <Badge className="bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30">
                                {t('hr.badgeLeave', {
                                  type: staff.leaveType || t('hr.approvedFallback'),
                                })}
                              </Badge>
                            )}
                            {staff.status === 'UNMARKED' && (
                              <Badge variant="outline" className="text-muted-foreground">
                                {t('hr.unmarkedBadge')}
                              </Badge>
                            )}
                          </td>
                          <td className="p-3.5 text-muted-foreground max-w-xs truncate">
                            {staff.notes ||
                              (staff.clockIn
                                ? t('hr.clockInPrefix', {
                                    time: new Date(staff.clockIn).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    }),
                                  })
                                : '-')}
                          </td>
                          <td className="p-3.5 text-right pr-4">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                size="sm"
                                variant={staff.status === 'PRESENT' ? 'default' : 'outline'}
                                onClick={() => handleQuickMarkAttendance(staff.userId, 'PRESENT')}
                                disabled={isUpdating}
                                className="h-7 px-2.5 text-[11px] gap-1 bg-emerald-600 hover:bg-emerald-700 text-white border-none"
                              >
                                P
                              </Button>
                              <Button
                                size="sm"
                                variant={staff.status === 'HALF_DAY' ? 'default' : 'outline'}
                                onClick={() => handleQuickMarkAttendance(staff.userId, 'HALF_DAY')}
                                disabled={isUpdating}
                                className="h-7 px-2.5 text-[11px] gap-1 bg-amber-600 hover:bg-amber-700 text-white border-none"
                              >
                                HD
                              </Button>
                              <Button
                                size="sm"
                                variant={staff.status === 'ABSENT' ? 'default' : 'outline'}
                                onClick={() => handleQuickMarkAttendance(staff.userId, 'ABSENT')}
                                disabled={isUpdating}
                                className="h-7 px-2.5 text-[11px] gap-1 bg-rose-600 hover:bg-rose-700 text-white border-none"
                              >
                                A
                              </Button>
                              <Button
                                size="sm"
                                variant={staff.status === 'LEAVE' ? 'default' : 'outline'}
                                onClick={() => handleQuickMarkAttendance(staff.userId, 'LEAVE')}
                                disabled={isUpdating}
                                className="h-7 px-2.5 text-[11px] gap-1 bg-blue-600 hover:bg-blue-700 text-white border-none"
                              >
                                L
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: LEAVE DESK */}
      {/* ========================================================================= */}
      {activeTab === 'leaves' && (
        <div className="space-y-6">
          {/* Header Action Bar */}
          <div className="flex items-center justify-between p-4 rounded-xl border bg-card shadow-2xs">
            <div>
              <h3 className="font-semibold text-foreground text-sm">{t('hr.leaveHeaderTitle')}</h3>
              <p className="text-xs text-muted-foreground">
                {t('hr.leaveHeaderDesc')}
              </p>
            </div>
            <Button
              size="sm"
              onClick={() => setLeaveModalOpen(true)}
              className="gap-2 text-xs"
            >
              <Plus className="w-4 h-4" />
              {t('hr.applyLeaveBtn')}
            </Button>
          </div>

          {/* Leave Requests Table */}
          <Card className="border shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/40 text-muted-foreground uppercase text-[10px] tracking-wider border-b font-medium">
                  <tr>
                    <th className="p-3.5 pl-4">{t('hr.colStaffMember')}</th>
                    <th className="p-3.5">{t('hr.colLeaveType')}</th>
                    <th className="p-3.5">{t('hr.colDuration')}</th>
                    <th className="p-3.5">{t('hr.colDateRange')}</th>
                    <th className="p-3.5">{t('hr.colReason')}</th>
                    <th className="p-3.5 text-center">{t('quotations.colStatus')}</th>
                    <th className="p-3.5 text-right pr-4">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {leaveRequests.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-muted-foreground">
                        {t('hr.noLeaveRequests')}
                      </td>
                    </tr>
                  ) : (
                    leaveRequests.map((leave: any) => {
                      const start = new Date(leave.startDate);
                      const end = new Date(leave.endDate);
                      const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 3600 * 24)) + 1;

                      return (
                        <tr key={leave.id} className="hover:bg-muted/30 transition-colors">
                          <td className="p-3.5 pl-4">
                            <div className="font-semibold text-foreground">{leave.user?.name}</div>
                            <div className="text-[11px] text-muted-foreground font-mono">
                              {leave.user?.employeeCode || `EMP-${leave.userId?.slice(0, 6)}`}
                            </div>
                          </td>
                          <td className="p-3.5">
                            <Badge variant="outline" className="font-medium text-[11px]">
                              {leave.type}
                            </Badge>
                          </td>
                          <td className="p-3.5 font-semibold text-foreground">
                            {diffDays} {diffDays === 1 ? t('hr.daySingle') : t('hr.dayPlural')}
                          </td>
                          <td className="p-3.5 text-muted-foreground">
                            {start.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} &ndash;{' '}
                            {end.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </td>
                          <td className="p-3.5 max-w-xs truncate text-muted-foreground">
                            {leave.reason || t('hr.personalReasonsFallback')}
                          </td>
                          <td className="p-3.5 text-center">
                            {leave.status === 'APPROVED' && (
                              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                                {t('hr.leaveApprovedBadge')}
                              </Badge>
                            )}
                            {leave.status === 'PENDING' && (
                              <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30">
                                {t('common.status.pending')}
                              </Badge>
                            )}
                            {leave.status === 'REJECTED' && (
                              <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30">
                                {t('hr.leaveRejectedBadge')}
                              </Badge>
                            )}
                          </td>
                          <td className="p-3.5 text-right pr-4">
                            {leave.status === 'PENDING' ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  onClick={() => handleUpdateLeaveStatus(leave.id, 'APPROVED')}
                                  disabled={isPending}
                                  className="h-7 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                                >
                                  {t('hr.approveBtn')}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => handleUpdateLeaveStatus(leave.id, 'REJECTED')}
                                  disabled={isPending}
                                  className="h-7 px-2.5 text-xs"
                                >
                                  {t('hr.rejectBtn')}
                                </Button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">{t('hr.processedText')}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: MONTHLY PAYROLL & SALARY SLIPS */}
      {/* ========================================================================= */}
      {activeTab === 'payroll' && (
        <div className="space-y-6">
          {/* Payroll Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border bg-card shadow-2xs">
            <div className="flex items-center gap-2">
              <select
                value={payrollMonth}
                onChange={(e) => loadPayroll(Number(e.target.value), payrollYear)}
                className="h-9 px-3 text-xs font-semibold rounded-lg border bg-background text-foreground"
              >
                {MONTH_NAMES.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {getLocalizedMonth(idx + 1)}
                  </option>
                ))}
              </select>

              <select
                value={payrollYear}
                onChange={(e) => loadPayroll(payrollMonth, Number(e.target.value))}
                className="h-9 px-3 text-xs font-semibold rounded-lg border bg-background text-foreground"
              >
                {[2024, 2025, 2026, 2027, 2028].map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <Button
                variant="default"
                size="sm"
                onClick={handleGeneratePayroll}
                disabled={isPending}
                className="gap-2 text-xs font-semibold h-9"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isPending ? 'animate-spin' : ''}`} />
                {t('hr.generateRecalcBtn')}
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-muted-foreground" />
                <Input
                  placeholder={t('hr.searchPayrollPlaceholder')}
                  value={payrollSearch}
                  onChange={(e) => setPayrollSearch(e.target.value)}
                  className="pl-8 text-xs h-9"
                />
              </div>
            </div>
          </div>

          {/* Monthly Payroll KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Card className="border shadow-2xs">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
                    {t('hr.kpiTotalPayroll')}
                  </span>
                  <Wallet className="w-4 h-4 text-primary" />
                </div>
                <div className="text-2xl font-bold mt-1 text-foreground">
                  {formatMoney(payrollData?.metrics?.totalPayrollCost || 0)}
                </div>
                <span className="text-[11px] text-muted-foreground mt-0.5 block">
                  {t('hr.staffMembersCount', { count: payrollData?.records?.length || 0 })}
                </span>
              </CardContent>
            </Card>

            <Card className="border border-emerald-500/20 bg-emerald-500/5 shadow-2xs">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                    {t('hr.kpiDisbursedPaid')}
                  </span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="text-2xl font-bold mt-1 text-emerald-700 dark:text-emerald-300">
                  {formatMoney(payrollData?.metrics?.totalPaid || 0)}
                </div>
                <span className="text-[11px] text-emerald-600/80 mt-0.5 block">
                  {t('hr.paidVouchersCount', { count: payrollData?.metrics?.paidCount || 0 })}
                </span>
              </CardContent>
            </Card>

            <Card className="border border-amber-500/20 bg-amber-500/5 shadow-2xs">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                    {t('hr.kpiPendingDisbursal')}
                  </span>
                  <Clock className="w-4 h-4 text-amber-600" />
                </div>
                <div className="text-2xl font-bold mt-1 text-amber-700 dark:text-amber-300">
                  {formatMoney(payrollData?.metrics?.totalPending || 0)}
                </div>
                <span className="text-[11px] text-amber-600/80 mt-0.5 block">
                  {t('hr.awaitingPaymentCount', { count: payrollData?.metrics?.draftCount || 0 })}
                </span>
              </CardContent>
            </Card>

            <Card className="border shadow-2xs">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
                    {t('hr.kpiCurrentCycle')}
                  </span>
                  <Calendar className="w-4 h-4 text-muted-foreground" />
                </div>
                <div className="text-xl font-bold mt-1 text-foreground">
                  {getLocalizedMonth(payrollMonth)} {payrollYear}
                </div>
                <span className="text-[11px] text-muted-foreground mt-0.5 block">
                  {t('hr.proratedFormulaSub')}
                </span>
              </CardContent>
            </Card>
          </div>

          {/* Monthly Payroll Records Table */}
          <Card className="border shadow-2xs overflow-hidden">
            <CardHeader className="p-4 border-b bg-muted/20">
              <CardTitle className="text-sm font-semibold flex items-center justify-between">
                <span>
                  {t('hr.salaryRegisterTitle', {
                    month: getLocalizedMonth(payrollMonth),
                    year: payrollYear,
                  })}
                </span>
                <span className="text-xs font-normal text-muted-foreground">
                  {t('hr.recordsProcessedCount', { count: filteredPayroll.length })}
                </span>
              </CardTitle>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/40 text-muted-foreground uppercase text-[10px] tracking-wider border-b font-medium">
                  <tr>
                    <th className="p-3.5 pl-4">{t('hr.colStaffMember')}</th>
                    <th className="p-3.5">{t('hr.colBaseSalary')}</th>
                    <th className="p-3.5">{t('hr.colAttendanceBreakdown')}</th>
                    <th className="p-3.5">{t('hr.colDeductions')}</th>
                    <th className="p-3.5">{t('hr.colNetPayable')}</th>
                    <th className="p-3.5 text-center">{t('quotations.colStatus')}</th>
                    <th className="p-3.5 text-right pr-4">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredPayroll.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-muted-foreground">
                        {t('hr.noPayrollGenerated', {
                          month: getLocalizedMonth(payrollMonth),
                          year: payrollYear,
                        })}
                      </td>
                    </tr>
                  ) : (
                    filteredPayroll.map((payroll: any) => (
                      <tr key={payroll.id} className="hover:bg-muted/30 transition-colors">
                        <td className="p-3.5 pl-4">
                          <div className="font-semibold text-foreground">{payroll.staffName}</div>
                          <div className="text-[11px] text-muted-foreground font-mono">
                            {payroll.employeeCode} &bull; {payroll.designation}
                          </div>
                        </td>
                        <td className="p-3.5 font-semibold text-foreground">
                          {formatMoney(payroll.baseSalary)}
                        </td>
                        <td className="p-3.5">
                          <div className="flex items-center gap-1.5 text-[11px]">
                            <span className="text-emerald-600 font-semibold">{payroll.presentDays}P</span>
                            <span className="text-muted-foreground">&bull;</span>
                            <span className="text-amber-600 font-semibold">{payroll.halfDays}HD</span>
                            <span className="text-muted-foreground">&bull;</span>
                            <span className="text-rose-600 font-semibold">{payroll.absentDays}A</span>
                            <span className="text-muted-foreground">&bull;</span>
                            <span className="text-blue-600 font-semibold">{payroll.leaveDays}L</span>
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {t('hr.ofWorkingDays', { days: payroll.totalWorkingDays })}
                          </div>
                        </td>
                        <td className="p-3.5 font-medium text-rose-600 dark:text-rose-400">
                          {payroll.deductions > 0 ? `-${formatMoney(payroll.deductions)}` : '₹0.00'}
                        </td>
                        <td className="p-3.5 font-bold text-foreground text-sm">
                          {formatMoney(payroll.netPay)}
                        </td>
                        <td className="p-3.5 text-center">
                          {payroll.status === 'PAID' ? (
                            <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                              {t('hr.paidWithModeBadge', {
                                mode: payroll.paymentMode || t('hr.directModeFallback'),
                              })}
                            </Badge>
                          ) : (
                            <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30">
                              {t('hr.draftDueBadge')}
                            </Badge>
                          )}
                        </td>
                        <td className="p-3.5 text-right pr-4">
                          <div className="flex items-center justify-end gap-1.5">
                            {payroll.status !== 'PAID' && (
                              <Button
                                size="sm"
                                onClick={() => {
                                  setTargetPayrollRecord(payroll);
                                  setPayModalOpen(true);
                                }}
                                className="h-7 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                              >
                                {t('hr.markPaidBtn')}
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedSlipPayroll(payroll);
                                setSlipModalOpen(true);
                              }}
                              className="h-7 px-2.5 text-xs gap-1"
                            >
                              <Printer className="w-3 h-3" />
                              {t('hr.payslipBtn')}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* DIALOG 1: APPLY LEAVE MODAL */}
      {/* ========================================================================= */}
      <Dialog open={leaveModalOpen} onOpenChange={setLeaveModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('hr.applyLeaveTitle')}</DialogTitle>
            <DialogDescription className="text-xs">
              {t('hr.applyLeaveDesc')}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitLeave} className="space-y-4 text-xs">
            <div>
              <Label className="text-xs">{t('hr.employeeLabel')}</Label>
              <select
                value={selectedLeaveStaffId}
                onChange={(e) => setSelectedLeaveStaffId(e.target.value)}
                required
                className="w-full mt-1 h-9 px-3 border rounded-lg bg-background text-foreground text-xs"
              >
                <option value="">{t('hr.selectEmployeeOpt')}</option>
                {(attendanceData?.roster || []).map((s: any) => (
                  <option key={s.userId} value={s.userId}>
                    {s.name} ({s.employeeCode})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Label className="text-xs">{t('hr.colLeaveType')}</Label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as any)}
                className="w-full mt-1 h-9 px-3 border rounded-lg bg-background text-foreground text-xs"
              >
                <option value="CASUAL">{t('hr.leaveTypeCasual')}</option>
                <option value="SICK">{t('hr.leaveTypeSick')}</option>
                <option value="ANNUAL">{t('hr.leaveTypeAnnual')}</option>
                <option value="MATERNITY">{t('hr.leaveTypeMaternity')}</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">{t('hr.startDateLabel')}</Label>
                <Input
                  type="date"
                  value={leaveStartDate}
                  onChange={(e) => setLeaveStartDate(e.target.value)}
                  required
                  className="mt-1 h-9 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">{t('hr.endDateLabel')}</Label>
                <Input
                  type="date"
                  value={leaveEndDate}
                  onChange={(e) => setLeaveEndDate(e.target.value)}
                  required
                  className="mt-1 h-9 text-xs"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">{t('hr.reasonNoteLabel')}</Label>
              <Input
                placeholder={t('hr.reasonPlaceholder')}
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                className="mt-1 h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setLeaveModalOpen(false)}
              >
                {t('common.cancel')}
              </Button>
              <Button type="submit" size="sm" disabled={leaveSubmitting}>
                {leaveSubmitting ? t('hr.submittingBtn') : t('hr.submitLeaveBtn')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* DIALOG 2: MARK PAYROLL AS PAID */}
      {/* ========================================================================= */}
      <Dialog open={payModalOpen} onOpenChange={setPayModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('hr.disburseModalTitle')}</DialogTitle>
            <DialogDescription className="text-xs">
              {t('hr.disburseModalDesc', {
                name: targetPayrollRecord?.staffName || '',
                month: getLocalizedMonth(payrollMonth),
                year: payrollYear,
              })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            <div className="p-3 bg-muted/30 border rounded-lg flex items-center justify-between">
              <span className="text-muted-foreground">{t('hr.netAmountToPay')}</span>
              <span className="text-lg font-bold text-foreground">
                {formatMoney(targetPayrollRecord?.netPay)}
              </span>
            </div>

            <div>
              <Label className="text-xs">{t('hr.paymentModeLabel')}</Label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value)}
                className="w-full mt-1 h-9 px-3 border rounded-lg bg-background text-foreground text-xs"
              >
                <option value="BANK_TRANSFER">{t('hr.modeBankTransfer')}</option>
                <option value="UPI">{t('hr.modeUpi')}</option>
                <option value="CHEQUE">{t('hr.modeCheque')}</option>
                <option value="CASH">{t('hr.modeCash')}</option>
              </select>
            </div>

            <div>
              <Label className="text-xs">{t('hr.txRefLabel')}</Label>
              <Input
                placeholder={t('hr.txRefPlaceholder')}
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                className="mt-1 h-9 text-xs"
              />
            </div>

            <div>
              <Label className="text-xs">{t('hr.paymentNotesOptional')}</Label>
              <Input
                placeholder={t('hr.remarksPlaceholder')}
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                className="mt-1 h-9 text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPayModalOpen(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleConfirmPayment}
              disabled={isPending}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {isPending ? t('inventory.processingBtn') : t('hr.confirmDisbursalBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* DIALOG 3: QUICK SALARY CONFIGURATION */}
      {/* ========================================================================= */}
      <Dialog open={salaryDialogOpen} onOpenChange={setSalaryDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('hr.updateSalaryTitle')}</DialogTitle>
            <DialogDescription className="text-xs">
              {t('hr.updateSalaryDesc', { name: salaryTargetStaff?.name || '' })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs">{t('hr.monthlyBaseSalaryLabel')}</Label>
              <Input
                type="number"
                min="0"
                step="500"
                placeholder="e.g. 25000"
                value={newSalaryInput}
                onChange={(e) => setNewSalaryInput(e.target.value)}
                className="mt-1 h-9 text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSalaryDialogOpen(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button size="sm" onClick={handleSaveSalary} disabled={isPending}>
              {t('hr.saveSalaryBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* SALARY SLIP PRINTABLE MODAL */}
      {/* ========================================================================= */}
      <SalarySlipModal
        isOpen={slipModalOpen}
        onClose={() => setSlipModalOpen(false)}
        payroll={selectedSlipPayroll}
        tenant={tenant}
      />
    </div>
  );
}
