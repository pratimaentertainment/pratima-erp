import * as React from 'react';
import { MoneyDisplay } from './MoneyDisplay';
import { TaxSummary } from './TaxSummary';
import { DiscountSummary } from './DiscountSummary';

interface PricingSummaryProps {
  subtotal: number;
  totalDiscount?: number;
  totalTax?: number;
  roundOff?: number;
  grandTotal: number;
  currency?: string;
  pricingMode?: string;
}

export function PricingSummary({
  subtotal,
  totalDiscount = 0,
  totalTax = 0,
  roundOff = 0,
  grandTotal,
  currency,
  pricingMode,
}: PricingSummaryProps) {
  const isLumpSum = String(pricingMode || '').toUpperCase() === 'LUMP_SUM';
  const taxableAmount = Math.max(0, subtotal - totalDiscount);

  return (
    <div className="w-full max-w-sm ml-auto space-y-3">
      <div className="flex justify-between items-center text-sm text-muted-foreground">
        <span>{isLumpSum ? 'Package Amount (Lump-Sum)' : 'Subtotal'}</span>
        <MoneyDisplay amount={subtotal} currency={currency} />
      </div>
      <DiscountSummary discountAmount={totalDiscount} currency={currency} />
      {totalDiscount > 0 && totalTax > 0 && (
        <div className="flex justify-between items-center text-xs text-muted-foreground">
          <span>Taxable Value</span>
          <MoneyDisplay amount={taxableAmount} currency={currency} />
        </div>
      )}
      <TaxSummary taxAmount={totalTax} currency={currency} />
      {roundOff !== 0 && (
        <div className="flex justify-between items-center text-xs text-muted-foreground">
          <span>Round Off</span>
          <span className="font-mono">
            {roundOff > 0 ? `+${roundOff.toFixed(2)}` : roundOff.toFixed(2)}
          </span>
        </div>
      )}
      <div className="flex justify-between items-center font-bold text-base pt-3 border-t border-border">
        <span>{isLumpSum ? 'Package Total' : 'Total'}</span>
        <MoneyDisplay amount={grandTotal} currency={currency} className="text-xl" />
      </div>
    </div>
  );
}
