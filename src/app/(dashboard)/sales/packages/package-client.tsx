'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Edit, Trash2, Copy, Power, PowerOff, Eye } from 'lucide-react';
import { 
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow 
} from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { clonePackageAction, activatePackageAction, deactivatePackageAction, deletePackageAction } from '@/actions/package.actions';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTranslation } from '@/providers/i18n-context';

export function PackageClient({ initialData, total }: { initialData: any[], total: number }) {
  const { t } = useTranslation();
  const [data, setData] = React.useState(initialData);
  const [search, setSearch] = React.useState('');
  const router = useRouter();

  const handleSearch = () => {
    router.push(`/sales/packages?search=${search}`);
  };

  const handleClone = async (id: string) => {
    if (!confirm(t('packages.tooltipClonePackage') + '?')) return;
    try {
      const res = await clonePackageAction(id);
      if (res) {
        toast.success(t('packages.toastCloned', { name: res.name || '' }));
        router.refresh();
      }
    } catch (err: any) {
      toast.error(err.message || t('packages.toastCloneFailed'));
    }
  };

  const handleToggleActive = async (id: string, isActive: boolean) => {
    try {
      if (isActive) {
        await deactivatePackageAction(id);
        toast.success(t('packages.toastUpdatedStatus'));
      } else {
        await activatePackageAction(id);
        toast.success(t('packages.toastUpdatedStatus'));
      }
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || t('packages.toastStatusFailed'));
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(t('packages.toastDeleteConfirm'))) return;
    try {
      await deletePackageAction(id);
      toast.success(t('packages.toastDeleted'));
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || t('packages.toastStatusFailed'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Input 
          placeholder={t('packages.searchSalesPlaceholder')} 
          className="max-w-sm" 
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
        />
        <Button onClick={handleSearch}>{t('common.search')}</Button>
        <Link href="/sales/packages/create">
          <Button variant="default">{t('packages.createPackageBtn')}</Button>
        </Link>
      </div>

      <div className="border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('reports.colCode')}</TableHead>
              <TableHead>{t('packages.colName')}</TableHead>
              <TableHead>{t('reports.colCategory')}</TableHead>
              <TableHead>{t('packages.colBasePrice')}</TableHead>
              <TableHead>{t('packages.colItems')}</TableHead>
              <TableHead>{t('quotations.colStatus')}</TableHead>
              <TableHead className="w-[150px]">{t('common.actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-6 text-muted-foreground">
                  {t('packages.noSalesPackagesFound')}
                </TableCell>
              </TableRow>
            )}
            {data.map(item => (
              <TableRow key={item.id}>
                <TableCell className="font-mono text-xs">
                  <Link href={`/sales/packages/${item.id}`} className="text-blue-600 hover:underline">
                    {item.packageCode}
                  </Link>
                </TableCell>
                <TableCell className="font-medium">{item.name}</TableCell>
                <TableCell>{item.category?.name}</TableCell>
                <TableCell>₹{Number(item.basePrice).toFixed(2)}</TableCell>
                <TableCell>{t('packages.itemsCountLabel', { count: item._count?.items || 0 })}</TableCell>
                <TableCell>
                  <span className={`px-2 py-1 rounded-full text-xs font-semibold ${item.isActive ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
                    {item.isActive ? t('common.status.active') : t('packages.statusInactive')}
                  </span>
                </TableCell>
                <TableCell className="flex gap-1">
                  <Link href={`/sales/packages/${item.id}`}>
                    <Button variant="ghost" size="icon" title={t('customers.viewBtn')}>
                      <Eye className="w-4 h-4 text-blue-500" />
                    </Button>
                  </Link>
                  <Button variant="ghost" size="icon" onClick={() => handleClone(item.id)} title={t('packages.tooltipClonePackage')}>
                    <Copy className="w-4 h-4 text-purple-500" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => handleToggleActive(item.id, item.isActive)} title={item.isActive ? t('packages.tooltipDeactivate') : t('packages.tooltipActivate')}>
                    {item.isActive ? <PowerOff className="w-4 h-4 text-orange-500" /> : <Power className="w-4 h-4 text-green-500" />}
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => handleDelete(item.id)} title={t('common.delete')}>
                    <Trash2 className="w-4 h-4 text-red-500" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
