'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/providers/i18n-context';

export function PackageDetailClient({ pkg }: { pkg: any }) {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t('packages.detailPageTitle')}</h1>
        <p className="text-muted-foreground">{t('packages.detailPageSubtitle')}</p>
      </div>

      <div className="flex gap-4 mb-4">
        <Button variant="outline" onClick={() => router.push('/sales/packages')}>{t('packages.backToPackagesBtn')}</Button>
      </div>

      <div className="grid grid-cols-2 gap-6">
        <div className="border rounded-md p-6 bg-white shadow-sm space-y-4">
          <h2 className="text-xl font-semibold border-b pb-2">{t('packages.pkgInfoTitle')}</h2>
          <div className="grid grid-cols-2 gap-y-4 text-sm">
            <div>
              <p className="text-muted-foreground">{t('reports.colCode')}</p>
              <p className="font-medium">{pkg.packageCode}</p>
            </div>
            <div>
              <p className="text-muted-foreground">{t('packages.colName')}</p>
              <p className="font-medium">{pkg.name}</p>
            </div>
            <div>
              <p className="text-muted-foreground">{t('reports.colCategory')}</p>
              <p className="font-medium">{pkg.category?.name}</p>
            </div>
            <div>
              <p className="text-muted-foreground">{t('quotations.colStatus')}</p>
              <span className={`px-2 py-1 rounded-full text-xs font-semibold ${pkg.isActive ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
                {pkg.isActive ? t('common.status.active') : t('packages.statusInactive')}
              </span>
            </div>
            <div>
              <p className="text-muted-foreground">{t('packages.versionLabel')}</p>
              <p className="font-medium">{t('packages.versionValue', { version: pkg.version })}</p>
            </div>
            <div>
              <p className="text-muted-foreground">{t('packages.taxRateLabel')}</p>
              <p className="font-medium">{pkg.taxRate ? `${pkg.taxRate.name} (${Number(pkg.taxRate.rate)}%)` : t('packages.noTaxOption')}</p>
            </div>
            <div className="col-span-2">
              <p className="text-muted-foreground">{t('common.notes')}</p>
              <p className="font-medium whitespace-pre-line">{pkg.notes || t('common.none')}</p>
            </div>
          </div>
        </div>

        <div className="border rounded-md p-6 bg-white shadow-sm flex flex-col justify-center items-center text-center space-y-4">
          <h2 className="text-xl font-semibold border-b pb-2 w-full text-left">{t('packages.summaryTitle')}</h2>
          <div className="flex justify-between w-full px-8 py-2">
            <span className="text-muted-foreground">{t('packages.basePriceFixedLabel')}</span>
            <span className="font-medium">₹{Number(pkg.basePrice).toFixed(2)}</span>
          </div>
          <div className="flex justify-between w-full px-8 py-2 border-t">
            <span className="text-muted-foreground">{t('packages.itemsSubtotalLabel')}</span>
            <span className="font-medium">₹{Number(pkg.totals.subtotal).toFixed(2)}</span>
          </div>
          <div className="flex justify-between w-full px-8 py-2">
            <span className="text-muted-foreground">{t('packages.taxAmountLabel')}</span>
            <span className="font-medium">₹{Number(pkg.totals.taxAmount).toFixed(2)}</span>
          </div>
          <div className="flex justify-between w-full px-8 py-4 bg-gray-50 border rounded-md">
            <span className="font-bold text-lg">{t('packages.totalAmountLabel')}</span>
            <span className="font-bold text-lg text-blue-700">₹{Number(pkg.totals.totalAmount).toFixed(2)}</span>
          </div>
        </div>
      </div>

      <div className="border rounded-md bg-white shadow-sm">
        <div className="p-4 border-b bg-gray-50">
          <h2 className="text-lg font-semibold">{t('packages.serviceComponentsHeading')}</h2>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('packages.colServiceComponent')}</TableHead>
              <TableHead>{t('packages.colDescription')}</TableHead>
              <TableHead className="text-right">{t('packages.colQuantity')}</TableHead>
              <TableHead className="text-right">{t('packages.colEffectiveUnitPrice')}</TableHead>
              <TableHead className="text-right font-bold">{t('packages.colLineTotal')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pkg.items.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-4 text-muted-foreground">
                  {t('packages.noComponentsConfigured')}
                </TableCell>
              </TableRow>
            )}
            {pkg.items.map((item: any) => (
              <TableRow key={item.id}>
                <TableCell className="font-medium">{item.serviceComponent?.name}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{item.description || '-'}</TableCell>
                <TableCell className="text-right">{item.quantity}</TableCell>
                <TableCell className="text-right">
                  ₹{Number(item.effectivePrice).toFixed(2)}
                  {item.priceOverride !== null && <span className="ml-2 text-xs text-orange-500 font-semibold">{t('packages.overrideTag')}</span>}
                </TableCell>
                <TableCell className="text-right font-bold">₹{Number(item.lineTotal).toFixed(2)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

    </div>
  );
}
