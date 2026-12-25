'use client';

import * as React from 'react';
import { useState, useMemo, useTransition } from 'react';
import { toast } from 'sonner';
import { formatDate } from '@/lib/date';
import {
  Banknote,
  Search,
  Building,
  Wallet,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  CreditCard,
  QrCode,
  Calendar,
  User,
  ArrowUpRight,
  Receipt,
  Percent,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { TdsSection, AccountType } from '@prisma/client';
import { useTranslation } from '@/providers/i18n-context';
import { calculateTdsBreakdownPaise } from '@/lib/finance/pricing-calculator';
import {
  PendingPayoutItem,
  disburseFreelancerPayoutAction,
  getPendingFreelancerPayoutsAction,
} from '@/actions/payout.actions';

interface FreelancerPayoutWorkbenchProps {
  initialPendingPayouts: PendingPayoutItem[];
  initialSourceAccounts: Array<{ id: string; name: string; code: string | null; type: AccountType }>;
  isTdsEnabled: boolean;
}

export function FreelancerPayoutWorkbench({
  initialPendingPayouts,
  initialSourceAccounts,
  isTdsEnabled,
}: FreelancerPayoutWorkbenchProps) {
  const { t } = useTranslation();
  const defaultCashNote = t('payouts.defaultCashCounterNote');
  const [payouts, setPayouts] = useState<PendingPayoutItem[]>(initialPendingPayouts);
  const [sourceAccounts, setSourceAccounts] = useState(initialSourceAccounts);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [isRefreshing, startTransition] = useTransition();

  // Disbursement Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedPayout, setSelectedPayout] = useState<PendingPayoutItem | null>(null);
  const [selectedTdsSection, setSelectedTdsSection] = useState<TdsSection>(TdsSection.NONE);
  const [paymentMode, setPaymentMode] = useState<'BANK' | 'CASH' | 'UPI'>('BANK');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [referenceNumber, setReferenceNumber] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // INR Formatter
  const formatINR = (amount: number | null | undefined) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(amount || 0);
  };

  // Distinct roles for filter
  const distinctRoles = useMemo(() => {
    const set = new Set<string>();
    payouts.forEach((p) => {
      if (p.role) set.add(p.role);
    });
    return Array.from(set);
  }, [payouts]);

  // Filtered payouts
  const filteredPayouts = useMemo(() => {
    return payouts.filter((p) => {
      if (roleFilter !== 'ALL' && p.role !== roleFilter) return false;
      if (!searchQuery.trim()) return true;

      const q = searchQuery.toLowerCase();
      return (
        p.user.name.toLowerCase().includes(q) ||
        (p.user.email && p.user.email.toLowerCase().includes(q)) ||
        (p.user.phone && p.user.phone.toLowerCase().includes(q)) ||
        p.role.toLowerCase().includes(q) ||
        p.bookingTitle.toLowerCase().includes(q) ||
        p.bookingNumber.toLowerCase().includes(q)
      );
    });
  }, [payouts, roleFilter, searchQuery]);

  // Total gross amount pending
  const totalPendingGross = useMemo(() => {
    return payouts.reduce((sum, p) => sum + (p.grossAmount || 0), 0);
  }, [payouts]);

  // Refresh data
  const handleRefresh = () => {
    startTransition(async () => {
      try {
        const res = await getPendingFreelancerPayoutsAction();
        if (res.success && res.data) {
          setPayouts(res.data.pendingPayouts);
          setSourceAccounts(res.data.sourceAccounts);
          toast.success(t('payouts.toastRefreshed'));
        } else {
          toast.error(res.error || t('payouts.toastRefreshFailed'));
        }
      } catch (err: any) {
        toast.error(err.message || t('payouts.toastRefreshError'));
      }
    });
  };

  // Open Disbursement Modal
  const handleOpenDisburse = (payout: PendingPayoutItem) => {
    setSelectedPayout(payout);
    setSelectedTdsSection(isTdsEnabled ? TdsSection.SEC_194J_PROFESSIONAL : TdsSection.NONE);
    setPaymentMode('BANK');
    setReferenceNumber('');

    // Pre-select primary bank account if available, else first source account
    const defaultBank =
      sourceAccounts.find((a) => a.code === '1030' || a.name.toLowerCase().includes('bank')) ||
      sourceAccounts[0];
    setSelectedAccountId(defaultBank?.id || '');

    setIsModalOpen(true);
  };

  // Change payment mode and smart-select corresponding ledger account
  const handleModeChange = (mode: 'BANK' | 'CASH' | 'UPI') => {
    setPaymentMode(mode);
    if (mode === 'CASH') {
      const cashAcc =
        sourceAccounts.find((a) => a.code === '1010' || a.name.toLowerCase().includes('cash')) ||
        sourceAccounts[0];
      if (cashAcc) setSelectedAccountId(cashAcc.id);
      if (!referenceNumber) setReferenceNumber(defaultCashNote);
    } else {
      const bankAcc =
        sourceAccounts.find((a) => a.code === '1030' || a.name.toLowerCase().includes('bank')) ||
        sourceAccounts[0];
      if (bankAcc) setSelectedAccountId(bankAcc.id);
      if (referenceNumber === defaultCashNote) setReferenceNumber('');
    }
  };

  // Real-time TDS & Net Amount Calculation
  const calculation = useMemo(() => {
    if (!selectedPayout) {
      return { gross: 0, tdsRate: 0, tdsAmount: 0, netPayable: 0, isMissingPan: false };
    }

    const gross = selectedPayout.grossAmount;
    const hasPan = Boolean(
      selectedPayout.user.panNumber && selectedPayout.user.panNumber.trim().length === 10
    );

    if (!isTdsEnabled || selectedTdsSection === TdsSection.NONE) {
      return { gross, tdsRate: 0, tdsAmount: 0, netPayable: gross, isMissingPan: !hasPan };
    }

    let rate = 0;
    if (!hasPan) {
      // Section 206AA penalty rate
      rate = 20.0;
    } else {
      switch (selectedTdsSection) {
        case TdsSection.SEC_194J_PROFESSIONAL:
          rate = 10.0;
          break;
        case TdsSection.SEC_194J_TECHNICAL:
          rate = 2.0;
          break;
        case TdsSection.SEC_194C_CONTRACTOR:
          rate = 1.0;
          break;
        default:
          rate = 0;
      }
    }

    const breakdown = calculateTdsBreakdownPaise({ grossAmount: gross, tdsRate: rate });

    return {
      gross: breakdown.grossAmount,
      tdsRate: breakdown.tdsRate,
      tdsAmount: breakdown.tdsAmount,
      netPayable: breakdown.netPayableAmount,
      isMissingPan: !hasPan,
    };
  }, [selectedPayout, selectedTdsSection, isTdsEnabled]);

  // Execute disbursement
  const handleSubmitDisbursement = async () => {
    if (!selectedPayout) return;
    if (!selectedAccountId) {
      toast.error(t('payouts.toastNeedSourceAccount'));
      return;
    }
    if (!referenceNumber.trim()) {
      toast.error(t('payouts.toastNeedRefNote'));
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await disburseFreelancerPayoutAction({
        assignmentId: selectedPayout.id,
        assignmentType: selectedPayout.assignmentType,
        tdsSection: selectedTdsSection,
        paymentMethod: paymentMode,
        sourceAccountId: selectedAccountId,
        referenceNumber: referenceNumber.trim(),
      });

      if (res.success) {
        toast.success(res.message || t('payouts.toastDisbursed'));
        setIsModalOpen(false);
        // Refresh local list
        setPayouts((prev) => prev.filter((p) => p.id !== selectedPayout.id));
      } else {
        toast.error(res.error || t('payouts.toastDisburseFailed'));
      }
    } catch (err: any) {
      toast.error(err.message || t('payouts.toastDisburseError'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-3xl font-bold tracking-tight">{t('payouts.pageTitle')}</h2>
            <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary ring-1 ring-inset ring-primary/20">
              {t('payouts.engineBadge')}
            </span>
          </div>
          <p className="text-muted-foreground text-sm mt-1">
            {t('payouts.pageSubtitle')}
          </p>
        </div>
      </div>

      {/* Top Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-border bg-card">
          <CardHeader className="pb-1 pt-4 px-4">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase flex items-center justify-between">
              <span>{t('payouts.kpiPendingDisbursements')}</span>
              <Banknote className="h-4 w-4 text-primary" />
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4 px-4">
            <div className="text-2xl font-bold text-foreground font-mono">
              {payouts.length}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('payouts.awaitingPaymentSub')}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardHeader className="pb-1 pt-4 px-4">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase flex items-center justify-between">
              <span>{t('payouts.kpiGrossLiability')}</span>
              <Building className="h-4 w-4 text-amber-500" />
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4 px-4">
            <div className="text-2xl font-bold text-foreground font-mono">
              {formatINR(totalPendingGross)}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('payouts.accruedLedgerSub')}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardHeader className="pb-1 pt-4 px-4">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase flex items-center justify-between">
              <span>{t('payouts.kpiTdsStatus')}</span>
              {isTdsEnabled ? (
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-muted-foreground" />
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4 px-4">
            <div className="flex items-center gap-2">
              <Badge
                variant={isTdsEnabled ? 'default' : 'secondary'}
                className={isTdsEnabled ? 'bg-emerald-600 text-white text-xs' : 'text-xs'}
              >
                {isTdsEnabled ? t('payouts.tdsEnabledBadge') : t('payouts.tdsDisabledBadge')}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-1.5">
              {isTdsEnabled
                ? t('payouts.tdsEnabledSub')
                : t('payouts.tdsDisabledSub')}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex flex-1 items-center gap-2 max-w-lg">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t('payouts.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 text-xs"
            />
          </div>

          <Select value={roleFilter} onValueChange={(val) => setRoleFilter(val || 'ALL')}>
            <SelectTrigger className="w-[160px] text-xs">
              <SelectValue placeholder={t('payouts.allRoles')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">{t('payouts.allRoles')}</SelectItem>
              {distinctRoles.map((role) => (
                <SelectItem key={role} value={role}>
                  {role}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="gap-1.5 text-xs shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          {t('payouts.refreshQueue')}
        </Button>
      </div>

      {/* Payouts Table */}
      <Card className="border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-56">{t('payouts.colFreelancer')}</TableHead>
              <TableHead className="w-40">{t('payouts.colRoleScope')}</TableHead>
              <TableHead>{t('payouts.colBookingAssignment')}</TableHead>
              <TableHead className="w-48">{t('payouts.colBankingUpi')}</TableHead>
              <TableHead className="text-right w-32">{t('payouts.colGrossPayable')}</TableHead>
              <TableHead className="text-right w-36">{t('payouts.colAction')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredPayouts.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <CheckCircle2 className="h-8 w-8 text-emerald-500/80" />
                    <p className="text-sm font-medium">{t('payouts.emptyTitle')}</p>
                    <p className="text-xs text-muted-foreground">
                      {t('payouts.emptyDesc')}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredPayouts.map((payout) => {
                const hasPan = Boolean(
                  payout.user.panNumber && payout.user.panNumber.trim().length === 10
                );

                return (
                  <TableRow key={`${payout.assignmentType}-${payout.id}`} className="hover:bg-muted/30">
                    <TableCell>
                      <div className="space-y-1">
                        <div className="font-semibold text-foreground text-xs flex items-center gap-1.5">
                          <span>{payout.user.name}</span>
                          {hasPan ? (
                            <Badge
                              variant="outline"
                              className="text-[9px] bg-emerald-500/10 text-emerald-600 border-emerald-500/30 px-1 py-0 h-4 font-mono font-normal"
                              title={t('payouts.verifiedPanTooltip', { pan: payout.user.panNumber || '' })}
                            >
                              PAN: {payout.user.panNumber}
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="text-[9px] bg-amber-500/10 text-amber-600 border-amber-500/30 px-1 py-0 h-4 font-normal"
                              title={t('payouts.noPanTooltip')}
                            >
                              {t('payouts.noPanBadge')}
                            </Badge>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {payout.user.phone || payout.user.email || t('payouts.noContactProvided')}
                        </div>
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="space-y-1">
                        <Badge variant="secondary" className="text-[11px] font-medium">
                          {payout.role}
                        </Badge>
                        <div className="text-[10px] text-muted-foreground font-mono">
                          {payout.assignmentType === 'STAFF' ? t('payouts.subEventCrew') : t('payouts.eventBookingScope')}
                        </div>
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="space-y-0.5 max-w-sm">
                        <div className="text-xs font-medium text-foreground truncate">
                          {payout.bookingTitle}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                          <span className="font-mono">#{payout.bookingNumber}</span>
                          {payout.eventDate && (
                            <>
                              <span>•</span>
                              <span>{formatDate(payout.eventDate, 'dd MMM yyyy')}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="space-y-0.5 text-xs">
                        {payout.user.bankAccountNumber ? (
                          <div className="font-mono text-[11px] text-foreground">
                            A/C: ••••{payout.user.bankAccountNumber.slice(-4)}
                            <div className="text-[10px] text-muted-foreground">
                              {payout.user.bankIfsc || 'IFSC N/A'}
                            </div>
                          </div>
                        ) : payout.user.upiId ? (
                          <div className="text-[11px] font-mono text-purple-600 dark:text-purple-400">
                            UPI: {payout.user.upiId}
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground italic">
                            {t('payouts.cashCounter')}
                          </span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="font-mono font-bold text-sm text-foreground">
                        {formatINR(payout.grossAmount)}
                      </div>
                    </TableCell>

                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        onClick={() => handleOpenDisburse(payout)}
                        className="gap-1.5 text-xs h-8"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {t('payouts.disburseBtn')}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>

      {/* DISBURSEMENT MODAL */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-xs text-primary">
                {t('payouts.modalHeaderTag')}
              </span>
              <Badge variant="outline" className="text-xs font-semibold">
                {selectedPayout?.role}
              </Badge>
            </div>
            <DialogTitle className="text-lg">
              {t('payouts.modalTitle', { name: selectedPayout?.user.name || '' })}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t('payouts.modalDesc', {
                title: selectedPayout?.bookingTitle || '',
                number: selectedPayout?.bookingNumber || '',
              })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Calculation & TDS Breakdown Card */}
            <div className="p-3.5 rounded-lg border bg-muted/40 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{t('payouts.agreedGrossAmount')}</span>
                <span className="font-mono font-bold text-sm text-foreground">
                  {formatINR(calculation.gross)}
                </span>
              </div>

              {isTdsEnabled ? (
                <div className="space-y-2 pt-2 border-t border-border">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="tdsSection" className="text-xs font-semibold flex items-center gap-1">
                      <span>{t('payouts.tdsSectionLabel')}</span>
                      <Percent className="h-3 w-3 text-muted-foreground" />
                    </Label>
                    <Select
                      value={selectedTdsSection}
                      onValueChange={(val) => {
                        if (val) setSelectedTdsSection(val as TdsSection);
                      }}
                    >
                      <SelectTrigger className="w-[200px] h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={TdsSection.NONE}>{t('payouts.tdsNone')}</SelectItem>
                        <SelectItem value={TdsSection.SEC_194J_PROFESSIONAL}>
                          {t('payouts.tds194jProf')}
                        </SelectItem>
                        <SelectItem value={TdsSection.SEC_194J_TECHNICAL}>
                          {t('payouts.tds194jTech')}
                        </SelectItem>
                        <SelectItem value={TdsSection.SEC_194C_CONTRACTOR}>
                          {t('payouts.tds194cCont')}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {calculation.isMissingPan && selectedTdsSection !== TdsSection.NONE && (
                    <div className="p-2 rounded bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-[11px] flex items-start gap-1.5">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>
                        <strong>{t('payouts.sec206aaNoticeTitle')}</strong> {t('payouts.sec206aaNoticeBody')}
                      </span>
                    </div>
                  )}

                  {calculation.tdsAmount > 0 && (
                    <div className="flex items-center justify-between text-xs text-rose-600 dark:text-rose-400">
                      <span>{t('payouts.tdsDeductedLabel', { rate: calculation.tdsRate })}</span>
                      <span className="font-mono font-semibold">
                        -{formatINR(calculation.tdsAmount)}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-muted-foreground pt-1 border-t border-border">
                  {t('payouts.tdsDisabledNote')}
                </div>
              )}

              {/* Net Amount Banner */}
              <div className="p-2.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-400 uppercase tracking-wide">
                    {t('payouts.netCashOutflow')}
                  </span>
                  <div className="text-[10px] text-muted-foreground">
                    {t('payouts.actualDisbursementSub')}
                  </div>
                </div>
                <div className="text-lg font-bold font-mono text-emerald-700 dark:text-emerald-400">
                  {formatINR(calculation.netPayable)}
                </div>
              </div>
            </div>

            {/* Payment Mode Selector */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{t('payouts.disbursementMode')}</Label>
              <div className="grid grid-cols-3 gap-2">
                <Button
                  type="button"
                  variant={paymentMode === 'BANK' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => handleModeChange('BANK')}
                  className="text-xs h-8 gap-1.5"
                >
                  <Building className="h-3.5 w-3.5" />
                  {t('invoices.creditNote.modeBank')}
                </Button>
                <Button
                  type="button"
                  variant={paymentMode === 'UPI' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => handleModeChange('UPI')}
                  className="text-xs h-8 gap-1.5"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  {t('payouts.modeUpiPayment')}
                </Button>
                <Button
                  type="button"
                  variant={paymentMode === 'CASH' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => handleModeChange('CASH')}
                  className="text-xs h-8 gap-1.5"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  {t('payouts.modeCashOutflow')}
                </Button>
              </div>
            </div>

            {/* Source Ledger Account */}
            <div className="space-y-1.5">
              <Label htmlFor="sourceAccount" className="text-xs font-semibold">
                {t('payouts.sourceAccountAsset')} <span className="text-destructive">*</span>
              </Label>
              <Select value={selectedAccountId} onValueChange={(val) => setSelectedAccountId(val || '')}>
                <SelectTrigger id="sourceAccount" className="text-xs h-9">
                  <SelectValue placeholder={t('invoices.creditNote.selectSourcePlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  {sourceAccounts.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id} className="text-xs">
                      {acc.code ? `[${acc.code}] ` : ''}{acc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Reference Number / UTR / Cash Note */}
            <div className="space-y-1.5">
              <Label htmlFor="referenceNumber" className="text-xs font-semibold">
                {paymentMode === 'CASH'
                  ? t('payouts.cashNoteLabel')
                  : t('payouts.bankUtrLabel')}{' '}
                <span className="text-destructive">*</span>
              </Label>
              <Input
                id="referenceNumber"
                placeholder={
                  paymentMode === 'CASH'
                    ? t('payouts.cashNotePlaceholder')
                    : t('payouts.bankUtrPlaceholder')
                }
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                className="text-xs h-9 font-mono"
              />
            </div>

            {/* Recipient Account Snapshot */}
            {paymentMode !== 'CASH' && (
              <div className="p-2.5 rounded border bg-muted/20 text-[11px] space-y-1">
                <span className="text-muted-foreground font-semibold">{t('payouts.beneficiaryDetails')}</span>
                {selectedPayout?.user.bankAccountNumber ? (
                  <div className="font-mono text-foreground">
                    {t('payouts.bankSnapshot', {
                      bank: selectedPayout.user.bankName || 'N/A',
                      acc: selectedPayout.user.bankAccountNumber,
                      ifsc: selectedPayout.user.bankIfsc || 'N/A',
                    })}
                  </div>
                ) : selectedPayout?.user.upiId ? (
                  <div className="font-mono text-foreground">
                    {t('payouts.upiVpaSnapshot', { upi: selectedPayout.user.upiId })}
                  </div>
                ) : (
                  <div className="text-amber-600 dark:text-amber-400">
                    {t('payouts.noBankWarning')}
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsModalOpen(false)}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              onClick={handleSubmitDisbursement}
              disabled={isSubmitting || !referenceNumber.trim()}
              className="gap-1.5"
            >
              <CheckCircle2 className="h-4 w-4" />
              {isSubmitting ? t('payouts.postingVoucher') : t('payouts.confirmDisburseBtn', { amount: formatINR(calculation.netPayable) })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
