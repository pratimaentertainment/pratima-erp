import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getStudioPaymentDetailsAction } from '@/actions/payment-settings.actions';
import { PaymentSettingsClient } from './payment-settings-client';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Bank & UPI Payment Details | FRAMIQ',
  description: 'Configure your studio bank transfer and UPI QR details shown to clients on quotations, invoices, and the client portal.',
};

export default async function PaymentSettingsPage() {
  const session = await auth();
  if (!session?.user) {
    redirect('/login');
  }

  const res = await getStudioPaymentDetailsAction();

  if (!res.success || !res.data) {
    return (
      <div className="p-6 max-w-3xl mx-auto space-y-4">
        <Link
          href="/settings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Settings</span>
        </Link>

        <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-6 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h1 className="text-base font-bold text-foreground">Access Restricted</h1>
            <p className="text-xs text-muted-foreground">
              {res.error || 'Only Studio Owners, Admins, or Finance Managers can access payment receiving settings.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="space-y-1">
        <Link
          href="/settings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Settings</span>
        </Link>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Studio Receiving Bank &amp; UPI Details
        </h1>
        <p className="text-sm text-muted-foreground">
          Where your clients send advance and balance payments — displayed cleanly on Quotations, Invoices, and the Client Portal.
        </p>
      </div>

      <PaymentSettingsClient
        studioName={res.data.studioName}
        initialDetails={res.data.paymentDetails}
      />
    </div>
  );
}
