'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Plus, Building } from 'lucide-react';
import { BranchDrawer } from './branch-drawer';
import { useTranslation } from '@/providers/i18n-context';

export function BranchTable({ data }: { data: any[] }) {
  const { t } = useTranslation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedBranch, setSelectedBranch] = useState<any>(null);

  const openCreate = () => {
    setSelectedBranch(null);
    setDrawerOpen(true);
  };

  const openEdit = (branch: any) => {
    setSelectedBranch(branch);
    setDrawerOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" /> {t('settings.branches.addBranchBtn')}
        </Button>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('settings.branches.branchNameLabel')}</TableHead>
              <TableHead>{t('settings.branches.colCode')}</TableHead>
              <TableHead>{t('settings.tenant.city')}</TableHead>
              <TableHead>{t('quotations.colStatus')}</TableHead>
              <TableHead className="text-right">{t('common.actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center">{t('settings.branches.noBranches')}</TableCell>
              </TableRow>
            ) : (
              data.map((branch) => (
                <TableRow key={branch.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center space-x-2">
                      {branch.isHeadOffice && <Building className="h-4 w-4 text-primary" />}
                      <span>{branch.name}</span>
                      {branch.isHeadOffice && <Badge variant="outline" className="ml-2">{t('settings.branches.headOfficeTitle')}</Badge>}
                    </div>
                  </TableCell>
                  <TableCell>{branch.code || '-'}</TableCell>
                  <TableCell>{branch.city || '-'}</TableCell>
                  <TableCell>
                    <Badge variant={branch.isActive ? 'default' : 'secondary'}>
                      {branch.isActive ? t('common.status.active') : t('settings.branches.inactiveBadge')}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" onClick={() => openEdit(branch)}>
                      {t('common.edit')}
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <BranchDrawer 
        open={drawerOpen} 
        onOpenChange={setDrawerOpen} 
        branch={selectedBranch} 
      />
    </div>
  );
}
