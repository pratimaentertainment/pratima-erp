import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getStudioPaymentDetailsAction } from '@/actions/payment-settings.actions';
import { getTenantGuestPaymentSettingsAction } from '@/actions/guest-payment.actions';
import { PaymentSettingsClient } from './payment-settings-client';
import { PaymentSettingsRestrictedView, PaymentSettingsShell } from './payment-settings-shell';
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

  const [res, gatewayRes] = await Promise.all([
    getStudioPaymentDetailsAction(),
    getTenantGuestPaymentSettingsAction(),
  ]);

  if (!res.success || !res.data) {
    return <PaymentSettingsRestrictedView errorMessage={res.error} />;
  }

  return (
    <PaymentSettingsShell>
      <PaymentSettingsClient
        studioName={res.data.studioName}
        initialDetails={res.data.paymentDetails}
        initialGatewaySettings={gatewayRes.success && gatewayRes.data ? gatewayRes.data : null}
      />
    </PaymentSettingsShell>
  );
}
