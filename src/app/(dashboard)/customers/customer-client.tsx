'use client';

import * as React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Plus, Edit, Trash2, Eye } from 'lucide-react';
import { 
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow 
} from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { createCustomer, updateCustomer, deleteCustomer } from '@/actions/customer.actions';
import { toast } from 'sonner';
import { useTranslation } from '@/providers/i18n-context';

export function CustomerClient({ initialData, states, cities }: { initialData: any[], states: any[], cities: any[] }) {
  const { t } = useTranslation();
  const [data, setData] = React.useState(initialData);
  const [prevInitialData, setPrevInitialData] = React.useState(initialData);
  if (initialData !== prevInitialData) {
    setPrevInitialData(initialData);
    setData(initialData);
  }
  const [isDialogOpen, setIsDialogOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [formData, setFormData] = React.useState<Record<string, any>>({});
  const [loading, setLoading] = React.useState(false);

  const handleOpenDialog = (record?: any) => {
    if (record) {
      setEditingId(record.id);
      setFormData(record);
    } else {
      setEditingId(null);
      setFormData({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        stateId: '',
        cityId: ''
      });
    }
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    setLoading(true);
    try {
      if (editingId) {
        const res = await updateCustomer(editingId, formData);
        if (res.success) {
          toast.success(t('customers.toastUpdated'));
          setData(data.map(item => item.id === editingId ? res.data : item));
        } else {
          toast.error(res.error || t('customers.toastSaveFailed'));
        }
      } else {
        const res = await createCustomer(formData);
        if (res.success) {
          toast.success(t('customers.toastCreated'));
          setData([res.data, ...data]);
        } else {
          toast.error(res.error || t('customers.toastSaveFailed'));
        }
      }
      setIsDialogOpen(false);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(t('customers.confirmDelete'))) return;
    const res = await deleteCustomer(id);
    if (res.success) {
      toast.success(t('customers.toastDeleted'));
      setData(data.filter(item => item.id !== id));
    } else {
      toast.error(res.error || t('customers.toastDeleteFailed'));
    }
  };

  // Filter cities by selected state
  const availableCities = formData.stateId 
    ? cities.filter(c => c.stateId === formData.stateId) 
    : cities;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t('customers.pageTitle')}</h1>
          <p className="text-muted-foreground mt-2">{t('customers.pageSubtitle')}</p>
        </div>
        <Button onClick={() => handleOpenDialog()}>
          <Plus className="w-4 h-4 mr-2" /> {t('customers.addCustomer')}
        </Button>
      </div>

      <div className="border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('reports.colCode')}</TableHead>
              <TableHead>{t('customers.colName')}</TableHead>
              <TableHead>{t('common.email')}</TableHead>
              <TableHead>{t('common.phone')}</TableHead>
              <TableHead>{t('customers.colLocation')}</TableHead>
              <TableHead>{t('customers.colPortalAccess')}</TableHead>
              <TableHead className="w-[100px] text-right">{t('common.actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-6 text-muted-foreground">
                  {t('customers.noCustomersFound')}
                </TableCell>
              </TableRow>
            )}
            {data.map(item => (
              <TableRow key={item.id}>
                <TableCell className="font-mono text-xs font-medium">
                  <Link
                    href={`/customers/${item.id}`}
                    className="hover:underline text-primary font-semibold"
                  >
                    {item.customerCode}
                  </Link>
                </TableCell>
                <TableCell className="font-medium">
                  <Link
                    href={`/customers/${item.id}`}
                    className="hover:underline hover:text-primary transition-colors flex items-center gap-1.5"
                  >
                    {item.firstName} {item.lastName}
                  </Link>
                </TableCell>
                <TableCell>{item.email || 'N/A'}</TableCell>
                <TableCell>{item.phone || 'N/A'}</TableCell>
                <TableCell>
                  {item.city?.name} {item.state?.name ? `, ${item.state.name}` : ''}
                </TableCell>
                <TableCell>
                  {item.portalAccessGranted ? (
                    <div>
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        {t('common.status.active')}
                      </span>
                      {item.portalAccessCode && (
                        <div className="font-mono text-[10px] text-muted-foreground mt-0.5">
                          {item.portalAccessCode}
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-muted text-muted-foreground">
                      {t('customers.portalPending')}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Link href={`/customers/${item.id}`} title={t('customers.tooltipView360')}>
                      <Button variant="ghost" size="icon" type="button">
                        <Eye className="w-4 h-4 text-primary" />
                      </Button>
                    </Link>
                    <Button variant="ghost" size="icon" onClick={() => handleOpenDialog(item)} title={t('customers.tooltipEditDetails')}>
                      <Edit className="w-4 h-4 text-blue-500" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => handleDelete(item.id)} title={t('customers.tooltipDeleteCustomer')}>
                      <Trash2 className="w-4 h-4 text-red-500" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingId ? t('customers.modalEditTitle') : t('customers.modalAddTitle')}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="firstName">{t('customers.firstNameRequired')}</Label>
              <Input 
                id="firstName"
                value={formData.firstName || ''}
                onChange={(e) => setFormData({...formData, firstName: e.target.value})}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName">{t('customers.lastNameRequired')}</Label>
              <Input 
                id="lastName"
                value={formData.lastName || ''}
                onChange={(e) => setFormData({...formData, lastName: e.target.value})}
              />
            </div>
            <div className="space-y-2 col-span-2">
              <Label htmlFor="email">{t('customers.emailAddress')}</Label>
              <Input 
                id="email"
                type="email"
                value={formData.email || ''}
                onChange={(e) => setFormData({...formData, email: e.target.value})}
              />
            </div>
            <div className="space-y-2 col-span-2">
              <Label htmlFor="phone">{t('customers.phoneNumber')}</Label>
              <Input 
                id="phone"
                value={formData.phone || ''}
                onChange={(e) => setFormData({...formData, phone: e.target.value})}
              />
            </div>
            
            <div className="space-y-2">
              <Label>{t('customers.stateLabel')}</Label>
              <Select 
                value={formData.stateId || ''} 
                onValueChange={(val) => setFormData({...formData, stateId: val, cityId: ''})}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t('customers.selectState')} />
                </SelectTrigger>
                <SelectContent>
                  {states.map(s => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t('customers.cityLabel')}</Label>
              <Select 
                value={formData.cityId || ''} 
                onValueChange={(val) => setFormData({...formData, cityId: val})}
                disabled={!formData.stateId}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t('customers.selectCity')} />
                </SelectTrigger>
                <SelectContent>
                  {availableCities.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>{t('common.cancel')}</Button>
            <Button onClick={handleSave} disabled={loading || !formData.firstName || !formData.lastName}>
              {loading ? t('common.saving') : t('common.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
