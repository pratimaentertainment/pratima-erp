'use client';

import * as React from 'react';
import QRCode from 'react-qr-code';
import { Copy, Check, Landmark, QrCode, Smartphone, Info } from 'lucide-react';
import { toast } from 'sonner';
import {
  normalizePaymentDetails,
  hasPaymentDetails,
  buildUpiPayUri,
} from '@/lib/validations/payment-details.schema';

export interface StudioPaymentDetailsCardProps {
  bankDetails: unknown;
  studioName: string;
  amount?: number | null;
  amountLabel?: string;
  referenceNote?: string;
  visibilityContext?: 'quotation' | 'invoice' | 'portal' | 'preview';
  compact?: boolean;
  printFriendly?: boolean;
  className?: string;
}

export function StudioPaymentDetailsCard({
  bankDetails,
  studioName,
  amount,
  amountLabel = 'Amount Payable',
  referenceNote,
  visibilityContext = 'preview',
  compact = false,
  printFriendly = false,
  className = '',
}: StudioPaymentDetailsCardProps) {
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const details = normalizePaymentDetails(bankDetails);
  const configured = hasPaymentDetails(bankDetails);

  if (!configured && visibilityContext !== 'preview') {
    return null;
  }

  if (visibilityContext === 'quotation' && !details.showOnQuotations) {
    return null;
  }
  if (visibilityContext === 'invoice' && !details.showOnInvoices) {
    return null;
  }
  if (visibilityContext === 'portal' && !details.showOnClientPortal) {
    return null;
  }

  const hasBankFields = Boolean(
    details.accountHolderName || details.bankName || details.accountNumber || details.ifscCode
  );
  const upiUri = buildUpiPayUri({
    upiId: details.upiId,
    payeeName: details.accountHolderName || studioName,
    amount,
    note: referenceNote,
  });

  const handleCopy = async (value: string, label: string, key: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(value);
        setCopiedKey(key);
        toast.success(`${label} copied!`);
        setTimeout(() => setCopiedKey(null), 2000);
      }
    } catch {
      toast.error(`Could not copy ${label}`);
    }
  };

  if (!configured && visibilityContext === 'preview') {
    return (
      <div className={`rounded-2xl border border-dashed p-5 text-center text-xs text-muted-foreground space-y-1.5 ${className}`}>
        <QrCode className="w-7 h-7 mx-auto opacity-50" />
        <p className="font-semibold text-foreground">No Studio Bank or UPI Details Configured Yet</p>
        <p>Enter your studio bank account or UPI ID on the left to see the live client payment box and QR code.</p>
      </div>
    );
  }

  const showQrBlock = Boolean(details.upiQrImageUrl || upiUri);

  return (
    <div
      className={`rounded-2xl border ${
        printFriendly
          ? 'bg-slate-50/90 border-slate-200 text-slate-900 print:bg-white print:border-slate-300 print:break-inside-avoid'
          : 'bg-card border-border text-card-foreground'
      } ${compact ? 'p-3.5 space-y-3' : 'p-4 sm:p-5 space-y-3.5'} ${className}`}
      style={printFriendly ? { WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' } : undefined}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-current/10">
        <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider">
          <Landmark className="w-4 h-4 text-primary shrink-0" />
          <span>Bank Transfer &amp; UPI Payment Details</span>
        </div>
        {amount !== undefined && amount !== null && Number(amount) > 0 && (
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
            {amountLabel}: ₹{Number(amount).toLocaleString('en-IN')}
          </span>
        )}
      </div>

      {/* Main Content Grid */}
      <div className={`grid grid-cols-1 ${showQrBlock ? 'sm:grid-cols-12' : ''} gap-4 items-start`}>
        {/* Left: Bank Details + UPI ID */}
        <div className={`${showQrBlock ? 'sm:col-span-7' : ''} space-y-2.5 text-xs`}>
          {hasBankFields && (
            <div className="space-y-1.5">
              {details.accountHolderName && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">A/C Name</span>
                  <span className="font-semibold text-right">{details.accountHolderName}</span>
                </div>
              )}
              {details.bankName && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Bank</span>
                  <span className="font-semibold text-right">
                    {details.bankName}
                    {details.branchName ? ` (${details.branchName})` : ''}
                  </span>
                </div>
              )}
              {details.accountNumber && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    A/C No ({details.accountType === 'SAVINGS' ? 'Savings' : 'Current'})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold tracking-wide">{details.accountNumber}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(details.accountNumber!, 'Account Number', 'acc')}
                      className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground print:hidden"
                      title="Copy Account Number"
                    >
                      {copiedKey === 'acc' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    </button>
                  </div>
                </div>
              )}
              {details.ifscCode && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">IFSC Code</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold tracking-wider">{details.ifscCode}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(details.ifscCode!, 'IFSC Code', 'ifsc')}
                      className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground print:hidden"
                      title="Copy IFSC Code"
                    >
                      {copiedKey === 'ifsc' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {details.upiId && (
            <div className={`${hasBankFields ? 'pt-2 border-t border-current/10' : ''} space-y-2`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-muted-foreground">UPI ID</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-bold px-2 py-0.5 rounded bg-background border text-xs">
                    {details.upiId}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(details.upiId!, 'UPI ID', 'upi')}
                    className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground print:hidden"
                    title="Copy UPI ID"
                  >
                    {copiedKey === 'upi' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
              </div>

              {upiUri && (
                <a
                  href={upiUri}
                  className="inline-flex sm:hidden items-center justify-center gap-1.5 w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs print:hidden"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>
                    {amount && Number(amount) > 0
                      ? `Pay ₹${Number(amount).toLocaleString('en-IN')} via UPI App`
                      : 'Pay via UPI App'}
                  </span>
                </a>
              )}
            </div>
          )}
        </div>

        {/* Right: Dynamic QR or Custom HTTPS QR */}
        {showQrBlock && (
          <div className="sm:col-span-5 flex flex-col items-center justify-center text-center space-y-1.5">
            <div className="p-2.5 bg-white rounded-xl border border-slate-200 shadow-2xs inline-flex items-center justify-center">
              {details.upiQrImageUrl ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={details.upiQrImageUrl}
                    alt="Studio UPI QR Code"
                    className={compact ? 'w-24 h-24 object-contain' : 'w-28 h-28 object-contain'}
                  />
                </>
              ) : upiUri ? (
                <QRCode
                  value={upiUri}
                  size={compact ? 96 : 112}
                  level="M"
                  style={{ height: 'auto', maxWidth: '100%' }}
                  viewBox="0 0 256 256"
                />
              ) : null}
            </div>
            <span className="text-[10px] font-medium text-muted-foreground">
              Scan with GPay, PhonePe, Paytm or BHIM
            </span>
            {upiUri && (
              <a
                href={upiUri}
                className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline print:hidden"
              >
                <Smartphone className="w-3 h-3" />
                <span>Open UPI App</span>
              </a>
            )}
          </div>
        )}
      </div>

      {/* Payment Instructions */}
      {details.paymentInstructions && (
        <div className="pt-2 border-t border-current/10 flex items-start gap-2 text-[11px] text-muted-foreground">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-primary" />
          <span>{details.paymentInstructions}</span>
        </div>
      )}
    </div>
  );
}
