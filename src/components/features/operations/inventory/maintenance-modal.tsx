'use client';

import * as React from 'react';
import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Wrench, AlertOctagon, CheckCircle2, Loader2, IndianRupee, Calendar } from 'lucide-react';
import { sendToMaintenanceAction, resolveMaintenanceAction } from '@/actions/inventory.actions';
import { toast } from 'sonner';
import { useTranslation } from '@/providers/i18n-context';

export interface EquipmentItemForMaintenance {
  id: string;
  name: string;
  category: string;
  serialNumber?: string | null;
  assetTag?: string | null;
  status: string;
  brand?: string | null;
  modelNumber?: string | null;
}

export interface MaintenanceRecordItem {
  id: string;
  equipmentId: string;
  vendorName: string;
  issueCategory: string;
  issueDescription?: string | null;
  actualCost?: any;
  status: string;
  sentDate: Date | string;
  returnDate?: Date | string | null;
  notes?: string | null;
  equipment: {
    id: string;
    name: string;
    assetTag?: string | null;
    serialNumber?: string | null;
  };
}

interface MaintenanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  allEquipment: EquipmentItemForMaintenance[];
  preselectedEquipmentId?: string | null;
  activeMaintenanceRecord?: MaintenanceRecordItem | null;
  mode?: 'SEND' | 'RESOLVE';
  onSuccess?: () => void;
}

const ISSUE_CATEGORIES = [
  { value: 'FUNGUS', labelKey: 'inventory.issueFungus' },
  { value: 'SENSOR', labelKey: 'inventory.issueSensor' },
  { value: 'SHUTTER', labelKey: 'inventory.issueShutter' },
  { value: 'PHYSICAL_DAMAGE', labelKey: 'inventory.issuePhysical' },
  { value: 'ELECTRONIC', labelKey: 'inventory.issueElectronic' },
  { value: 'GENERAL_SERVICE', labelKey: 'inventory.issueGeneral' },
];

export function MaintenanceModal({
  isOpen,
  onClose,
  allEquipment,
  preselectedEquipmentId,
  activeMaintenanceRecord,
  mode = 'SEND',
  onSuccess,
}: MaintenanceModalProps) {
  const { t } = useTranslation();
  const [equipmentId, setEquipmentId] = useState<string>('');
  const [vendorName, setVendorName] = useState<string>('');
  const [issueCategory, setIssueCategory] = useState<string>('SENSOR');
  const [issueDescription, setIssueDescription] = useState<string>('');
  const [cost, setCost] = useState<string>('');
  const [returnDate, setReturnDate] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      if (mode === 'RESOLVE' && activeMaintenanceRecord) {
        setEquipmentId(activeMaintenanceRecord.equipmentId);
        setVendorName(activeMaintenanceRecord.vendorName);
        setIssueCategory(activeMaintenanceRecord.issueCategory);
        setIssueDescription(activeMaintenanceRecord.issueDescription || '');
        setCost(activeMaintenanceRecord.actualCost ? String(activeMaintenanceRecord.actualCost) : '');
        setNotes('');
      } else {
        const initialEqId = preselectedEquipmentId || (allEquipment.length > 0 ? allEquipment[0].id : '');
        setEquipmentId(initialEqId);
        setVendorName('');
        setIssueCategory('SENSOR');
        setIssueDescription('');
        setCost('');
        setReturnDate('');
        setNotes('');
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen, mode, preselectedEquipmentId, activeMaintenanceRecord, allEquipment]);

  const selectedEquipment = allEquipment.find((e) => e.id === equipmentId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (mode === 'SEND') {
      if (!equipmentId) {
        toast.error(t('inventory.toastSelectEquip'));
        return;
      }
      if (!vendorName.trim()) {
        toast.error(t('inventory.toastEnterVendor'));
        return;
      }

      setIsSubmitting(true);
      try {
        const res = await sendToMaintenanceAction({
          equipmentId,
          vendorName: vendorName.trim(),
          issueCategory,
          issueDescription: issueDescription.trim() || undefined,
          estimatedCost: cost ? Number(cost) : undefined,
          expectedReturnDate: returnDate ? new Date(returnDate) : undefined,
          notes: notes.trim() || undefined,
        });

        if (!res.success) {
          toast.error(res.error || t('inventory.toastSendMaintFailed'));
          return;
        }

        toast.success(res.message || t('inventory.toastSendMaintSuccess'));
        onClose();
        if (onSuccess) onSuccess();
      } catch (err: any) {
        toast.error(err?.message || t('inventory.toastSendMaintFailed'));
      } finally {
        setIsSubmitting(false);
      }
    } else {
      // Resolve mode
      if (!activeMaintenanceRecord?.id) {
        toast.error(t('inventory.toastMaintIdReq'));
        return;
      }

      setIsSubmitting(true);
      try {
        const res = await resolveMaintenanceAction({
          maintenanceId: activeMaintenanceRecord.id,
          actualCost: cost ? Number(cost) : undefined,
          notes: notes.trim() || undefined,
        });

        if (!res.success) {
          toast.error(res.error || t('inventory.toastResolveFailed'));
          return;
        }

        toast.success(res.message || t('inventory.toastResolveSuccess'));
        onClose();
        if (onSuccess) onSuccess();
      } catch (err: any) {
        toast.error(err?.message || t('inventory.toastResolveFailed'));
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto p-6">
        <DialogHeader className="space-y-2">
          <div className="flex items-center gap-2">
            <div
              className={`p-2.5 rounded-xl ${
                mode === 'SEND'
                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {mode === 'SEND' ? (
                <Wrench className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </div>
            <div>
              <DialogTitle className="text-xl font-bold tracking-tight">
                {mode === 'SEND'
                  ? t('inventory.maintSendTitle')
                  : t('inventory.maintResolveTitle')}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {mode === 'SEND'
                  ? t('inventory.maintSendDesc')
                  : t('inventory.maintResolveDesc')}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {mode === 'SEND' ? (
            <>
              {/* Select Equipment */}
              <div className="space-y-1.5">
                <Label htmlFor="eqSelect" className="text-xs font-semibold">
                  {t('inventory.selectEquipItemLabel')}
                </Label>
                <select
                  id="eqSelect"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
                  value={equipmentId}
                  onChange={(e) => setEquipmentId(e.target.value)}
                >
                  <option value="">{t('inventory.chooseEquipOpt')}</option>
                  {allEquipment.map((eq) => (
                    <option key={eq.id} value={eq.id} disabled={eq.status === 'IN_USE'}>
                      {eq.name} ({eq.assetTag || t('inventory.noTag')}) — [{t(`dispatch.assetStatuses.${eq.status}`, { defaultValue: eq.status })}]
                      {eq.status === 'IN_USE' ? ` ${t('inventory.inUseShootSuffix')}` : ''}
                    </option>
                  ))}
                </select>
                {selectedEquipment && (
                  <div className="p-2.5 rounded-lg bg-muted/40 border text-xs flex items-center justify-between">
                    <span>
                      {t('inventory.serialCatMeta', {
                        serial: selectedEquipment.serialNumber || 'N/A',
                        cat: t(`dispatch.equipmentCategories.${selectedEquipment.category}`, {
                          defaultValue: selectedEquipment.category,
                        }),
                      })}
                    </span>
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {selectedEquipment.assetTag || t('inventory.untagged')}
                    </Badge>
                  </div>
                )}
              </div>

              {/* Vendor & Category */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="vendor" className="text-xs font-semibold">
                    {t('inventory.vendorLabStar')} <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="vendor"
                    placeholder={t('inventory.vendorLabPlaceholder')}
                    value={vendorName}
                    onChange={(e) => setVendorName(e.target.value)}
                    className="text-xs"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="category" className="text-xs font-semibold">
                    {t('inventory.issueCatStar')} <span className="text-red-500">*</span>
                  </Label>
                  <select
                    id="category"
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring h-9"
                    value={issueCategory}
                    onChange={(e) => setIssueCategory(e.target.value)}
                  >
                    {ISSUE_CATEGORIES.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {t(cat.labelKey)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Cost & Expected Return Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cost" className="text-xs font-semibold flex items-center gap-1">
                    <IndianRupee className="w-3.5 h-3.5 text-muted-foreground" />
                    {t('inventory.estServiceCostLabel')}
                  </Label>
                  <Input
                    id="cost"
                    type="number"
                    min="0"
                    placeholder="e.g. 4500"
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                    className="text-xs font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="returnDate" className="text-xs font-semibold flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                    {t('inventory.expectedReturnDateLabel')}
                  </Label>
                  <Input
                    id="returnDate"
                    type="date"
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    className="text-xs"
                  />
                </div>
              </div>

              {/* Problem Description */}
              <div className="space-y-1.5">
                <Label htmlFor="desc" className="text-xs font-semibold">
                  {t('inventory.problemDescLabel')}
                </Label>
                <Textarea
                  id="desc"
                  placeholder={t('inventory.problemDescPlaceholder')}
                  value={issueDescription}
                  onChange={(e) => setIssueDescription(e.target.value)}
                  className="text-xs min-h-[70px]"
                />
              </div>
            </>
          ) : (
            // RESOLVE MODE
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-muted/40 border text-xs space-y-1.5">
                <div className="flex items-center justify-between font-bold">
                  <span>{activeMaintenanceRecord?.equipment?.name}</span>
                  <Badge variant="outline" className="font-mono">
                    {activeMaintenanceRecord?.equipment?.assetTag}
                  </Badge>
                </div>
                <p className="text-muted-foreground">
                  {t('inventory.resolveVendorCatMeta', {
                    vendor: activeMaintenanceRecord?.vendorName || '',
                    cat: activeMaintenanceRecord?.issueCategory || '',
                  })}
                </p>
                {activeMaintenanceRecord?.issueDescription && (
                  <p className="text-muted-foreground italic text-[11px]">
                    &ldquo;{activeMaintenanceRecord.issueDescription}&rdquo;
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="actualCost" className="text-xs font-semibold flex items-center gap-1">
                  <IndianRupee className="w-3.5 h-3.5 text-muted-foreground" />
                  {t('inventory.finalInvoiceCostLabel')}
                </Label>
                <Input
                  id="actualCost"
                  type="number"
                  min="0"
                  placeholder="e.g. 5200"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  className="text-xs font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="resNotes" className="text-xs font-semibold">
                  {t('inventory.resolutionNotesLabel')}
                </Label>
                <Textarea
                  id="resNotes"
                  placeholder={t('inventory.resolutionNotesPlaceholder')}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="text-xs min-h-[70px]"
                />
              </div>
            </div>
          )}

          <DialogFooter className="pt-2 border-t gap-2 sm:gap-0">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting || (mode === 'SEND' && !equipmentId)}
              className={
                mode === 'SEND'
                  ? 'bg-amber-600 hover:bg-amber-700 text-white font-semibold'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white font-semibold'
              }
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  {t('common.saving')}
                </>
              ) : mode === 'SEND' ? (
                t('inventory.quarantineSubmitBtn')
              ) : (
                t('inventory.confirmResolveBtn')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
