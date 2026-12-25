'use client';

import * as React from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import {
  Calendar,
  MapPin,
  ArrowRight,
  Clock,
  Sparkles,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { DirectBookingTrigger } from '@/features/operations/components/DirectBookingTrigger';
import { RecordBookingPaymentTrigger } from '@/features/operations/components/RecordBookingPaymentTrigger';
import { useTranslation } from '@/providers/i18n-context';

export interface BookingsListClientProps {
  bookings: any[];
  isAllBranches: boolean;
  activeBranchName?: string | null;
}

export function BookingsListClient({
  bookings,
  isAllBranches,
  activeBranchName,
}: BookingsListClientProps) {
  const { t } = useTranslation();

  return (
    <div className="flex-1 space-y-6 p-8 pt-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 mb-1">
            <Link href="/dashboard" className="hover:underline">
              {t('nav.dashboard')}
            </Link>
            <span>/</span>
            <span>{t('nav.bookingsAndProjects')}</span>
          </div>
          <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t('nav.bookingsAndProjects')}
          </h2>
          <p className="text-muted-foreground text-sm mt-0.5">
            {t('bookings.pageSubtitlePrefix')} <strong>{t('bookings.manageProjectBold')}</strong>{' '}
            {t('bookings.pageSubtitleMid')}
            {isAllBranches
              ? t('bookings.consolidatedAllBranches')
              : t('bookings.forBranch', { branch: activeBranchName || t('bookings.activeBranch') })}
            .
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <DirectBookingTrigger buttonText={t('bookings.directBookingBtn')} />
        </div>
      </div>

      {/* Metric Highlights */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="shadow-xs border-slate-200 dark:border-slate-800">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              {t('bookings.totalBookings')}
            </CardTitle>
            <Calendar className="h-4 w-4 text-indigo-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{bookings.length}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {t('bookings.confirmedPipeline')}
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-xs border-slate-200 dark:border-slate-800">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              {t('bookings.upcomingThisMonth')}
            </CardTitle>
            <Clock className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {bookings.filter((b) => new Date(b.startDate) >= new Date()).length}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {t('bookings.shootsAhead')}
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-xs border-slate-200 dark:border-slate-800">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              {t('bookings.postProdActive')}
            </CardTitle>
            <Sparkles className="h-4 w-4 text-purple-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {bookings.filter((b) => b.postProductionJob).length}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {t('bookings.trackedKanban')}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Bookings Table / List */}
      <Card className="shadow-xs border-slate-200 dark:border-slate-800">
        <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
          <CardTitle className="text-base font-bold">{t('bookings.allBookings')}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {bookings.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="w-12 h-12 bg-indigo-50 dark:bg-indigo-950/60 rounded-full flex items-center justify-center text-indigo-600 dark:text-indigo-400 mx-auto">
                <Calendar className="w-6 h-6" />
              </div>
              <h3 className="font-semibold text-base text-slate-800 dark:text-slate-200">
                {t('bookings.noBookingsYet')}
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {t('bookings.noBookingsDesc')}
              </p>
              <div className="pt-2">
                <DirectBookingTrigger buttonText={t('bookings.createFirstBooking')} />
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50/75 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4">{t('bookings.colBookingNumber')}</th>
                    {isAllBranches && <th className="py-3 px-4">{t('bookings.colBranch')}</th>}
                    <th className="py-3 px-4">{t('bookings.colEventTitle')}</th>
                    <th className="py-3 px-4">{t('bookings.colClient')}</th>
                    <th className="py-3 px-4">{t('bookings.colDates')}</th>
                    <th className="py-3 px-4">{t('bookings.colVenue')}</th>
                    <th className="py-3 px-4">{t('bookings.colFinancials')}</th>
                    <th className="py-3 px-4">{t('bookings.colStage')}</th>
                    <th className="py-3 px-4 text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {bookings.map((booking) => {
                    const clientName =
                      [booking.customer?.firstName, booking.customer?.lastName]
                        .filter(Boolean)
                        .join(' ')
                        .trim() || t('bookings.clientLabel');

                    const startDateFormatted = format(new Date(booking.startDate), 'dd MMM yyyy');
                    const endDateFormatted = format(new Date(booking.endDate), 'dd MMM yyyy');
                    const isSameDay = startDateFormatted === endDateFormatted;

                    const totalAgreed = booking.invoice
                      ? Number(booking.invoice.grandTotal)
                      : booking.quotation
                      ? Number(booking.quotation.totalAmount || 0)
                      : 0;

                    const paidAmount = booking.invoice ? Number(booking.invoice.paidAmount) : 0;
                    const balanceDue = booking.invoice
                      ? Number(booking.invoice.balanceDue)
                      : totalAgreed;

                    return (
                      <tr
                        key={booking.id}
                        className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                          {booking.bookingNumber}
                        </td>
                        {isAllBranches && (
                          <td className="py-3 px-4">
                            <Badge
                              variant="outline"
                              className="text-[10px] font-medium bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                            >
                              {booking.branch?.name || t('bookings.mainBranch')}
                            </Badge>
                          </td>
                        )}
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                          {booking.title}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {clientName}
                          </div>
                          {booking.customer?.phone && (
                            <div className="text-[11px] text-slate-500">
                              {booking.customer.phone}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          <div>{startDateFormatted}</div>
                          {!isSameDay && (
                            <div className="text-[11px] text-slate-400">
                              {t('bookings.dateTo', { date: endDateFormatted })}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                          {booking.location ? (
                            <div className="flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="truncate max-w-[150px]">{booking.location}</span>
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">{t('bookings.unspecified')}</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {booking.invoice ? (
                            <div className="space-y-0.5">
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                ₹{totalAgreed.toLocaleString('en-IN')}
                              </div>
                              <div className="flex items-center gap-1.5">
                                {booking.invoice.status === 'PAID' ? (
                                  <Badge
                                    variant="outline"
                                    className="text-[9px] px-1.5 py-0 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                                  >
                                    {booking.invoice.status}
                                  </Badge>
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className="text-[9px] px-1.5 py-0 bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                                  >
                                    {t('bookings.duePrefix', {
                                      amount: `₹${balanceDue.toLocaleString('en-IN')}`,
                                    })}
                                  </Badge>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="text-[11px] text-muted-foreground italic">
                              {totalAgreed > 0
                                ? t('bookings.quotedPrefix', {
                                    amount: `₹${totalAgreed.toLocaleString('en-IN')}`,
                                  })
                                : t('bookings.pendingInvoice')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <Badge
                            variant="outline"
                            className="text-[10px] px-2 py-0.5 capitalize border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300"
                          >
                            {booking.journeyStatus.toLowerCase().replace(/_/g, ' ')}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <RecordBookingPaymentTrigger
                              bookingId={booking.id}
                              bookingNumber={booking.bookingNumber}
                              clientName={clientName}
                              totalAmount={totalAgreed}
                              paidAmount={paidAmount}
                              balanceDue={balanceDue}
                              hasInvoice={Boolean(booking.invoice)}
                              invoiceNumber={booking.invoice?.invoiceNumber || null}
                              buttonText={t('bookings.payBtn')}
                              size="sm"
                              className="text-[11px] h-7 px-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:border-emerald-500/40"
                            />
                            <Link
                              href={`/operations/bookings/${booking.id}`}
                              title={t('bookings.manageProjectTooltip')}
                              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 flex items-center gap-1 hover:underline"
                            >
                              {t('bookings.manageProject')} <ArrowRight className="w-3 h-3" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
