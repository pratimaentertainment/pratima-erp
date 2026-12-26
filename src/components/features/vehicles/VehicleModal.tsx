'use client';

import * as React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/dialogs';
import { Button } from '@/components/ui/button';
import { createVehicleAction, updateVehicleAction } from '@/actions/vehicle.actions';
import { toast } from 'sonner';
import { Loader2, Car, ShieldAlert } from 'lucide-react';
import { AssetStatus } from '@prisma/client';
import { useTranslation } from '@/providers/i18n-context';

export interface VehicleModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vehicle?: any | null;
  branches: { id: string; name: string; code?: string | null }[];
  onSuccess: () => void;
}

export function VehicleModal({
  open,
  onOpenChange,
  vehicle,
  branches,
  onSuccess,
}: VehicleModalProps) {
  const { t } = useTranslation();
  const isEditing = Boolean(vehicle?.id);

  const [plateNumber, setPlateNumber] = React.useState('');
  const [makeModel, setMakeModel] = React.useState('');
  const [type, setType] = React.useState<'VAN' | 'SUV' | 'SEDAN' | 'TEMPO' | 'TRUCK'>('VAN');
  const [capacity, setCapacity] = React.useState<number>(5);
  const [fuelType, setFuelType] = React.useState<'DIESEL' | 'PETROL' | 'ELECTRIC' | 'CNG' | 'HYBRID'>('DIESEL');
  const [driverName, setDriverName] = React.useState('');
  const [driverPhone, setDriverPhone] = React.useState('');
  const [status, setStatus] = React.useState<AssetStatus>(AssetStatus.AVAILABLE);
  const [branchId, setBranchId] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      if (vehicle) {
        setPlateNumber(vehicle.plateNumber || '');
        setMakeModel(vehicle.makeModel || '');
        setType(vehicle.type || 'VAN');
        setCapacity(vehicle.capacity || 5);
        setFuelType(vehicle.fuelType || 'DIESEL');
        setDriverName(vehicle.driverName || '');
        setDriverPhone(vehicle.driverPhone || '');
        setStatus(vehicle.status || AssetStatus.AVAILABLE);
        setBranchId(vehicle.branchId || (branches[0]?.id || ''));
        setNotes(vehicle.notes || '');
      } else {
        setPlateNumber('');
        setMakeModel('');
        setType('VAN');
        setCapacity(5);
        setFuelType('DIESEL');
        setDriverName('');
        setDriverPhone('');
        setStatus(AssetStatus.AVAILABLE);
        setBranchId(branches[0]?.id || '');
        setNotes('');
      }
      setErrorMsg(null);
    });
    return () => {
      active = false;
    };
  }, [vehicle, branches, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!plateNumber.trim()) {
      setErrorMsg(t('opsHub.vehicles.errPlateReq'));
      return;
    }
    if (!makeModel.trim()) {
      setErrorMsg(t('opsHub.vehicles.errMakeModelReq'));
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEditing) {
        const res = await updateVehicleAction({
          id: vehicle.id,
          plateNumber: plateNumber.trim().toUpperCase(),
          makeModel: makeModel.trim(),
          type,
          capacity: Number(capacity) || 5,
          fuelType,
          driverName: driverName.trim() || null,
          driverPhone: driverPhone.trim() || null,
          status,
          branchId: branchId || null,
          notes: notes.trim() || null,
        });

        if (res.success) {
          toast.success(res.message || t('opsHub.vehicles.toastVehUpdated'));
          onSuccess();
          onOpenChange(false);
        } else {
          setErrorMsg(res.error || t('opsHub.vehicles.toastStatusFailed'));
          toast.error(res.error || t('opsHub.vehicles.toastStatusFailed'));
        }
      } else {
        const res = await createVehicleAction({
          plateNumber: plateNumber.trim().toUpperCase(),
          makeModel: makeModel.trim(),
          type,
          capacity: Number(capacity) || 5,
          fuelType,
          driverName: driverName.trim() || null,
          driverPhone: driverPhone.trim() || null,
          status,
          branchId: branchId || null,
          notes: notes.trim() || null,
        });

        if (res.success) {
          toast.success(res.message || t('opsHub.vehicles.toastVehAdded'));
          onSuccess();
          onOpenChange(false);
        } else {
          setErrorMsg(res.error || t('opsHub.vehicles.toastStatusFailed'));
          toast.error(res.error || t('opsHub.vehicles.toastStatusFailed'));
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || t('hr.toastUnexpectedErr'));
      toast.error(err.message || t('hr.toastUnexpectedErr'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Car className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold font-heading">
                {isEditing
                  ? t('opsHub.vehicles.modalEditTitle', { plate: vehicle.plateNumber })
                  : t('opsHub.vehicles.modalAddTitle')}
              </DialogTitle>
              <DialogDescription className="text-xs">
                {isEditing
                  ? t('opsHub.vehicles.modalEditDesc')
                  : t('opsHub.vehicles.modalAddDesc')}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Plate Number */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                {t('opsHub.vehicles.plateNumberStar')}
              </label>
              <input
                type="text"
                required
                placeholder="e.g. MH 12 AB 1234"
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                className="w-full text-xs h-9 px-3 rounded-md border bg-background font-mono font-bold text-foreground focus:ring-1 focus:ring-primary uppercase"
              />
            </div>

            {/* Make & Model */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                {t('opsHub.vehicles.makeModelStar')}
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Toyota Innova Crysta"
                value={makeModel}
                onChange={(e) => setMakeModel(e.target.value)}
                className="w-full text-xs h-9 px-3 rounded-md border bg-background text-foreground focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Vehicle Type */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                {t('opsHub.vehicles.vehicleCategoryLabel')}
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as any)}
                className="w-full text-xs h-9 px-2.5 rounded-md border bg-background text-foreground focus:ring-1 focus:ring-primary"
              >
                <option value="VAN">{t('opsHub.vehicles.types.VAN')}</option>
                <option value="SUV">{t('opsHub.vehicles.types.SUV')}</option>
                <option value="SEDAN">{t('opsHub.vehicles.types.SEDAN')}</option>
                <option value="TEMPO">{t('opsHub.vehicles.types.TEMPO')}</option>
                <option value="TRUCK">{t('opsHub.vehicles.types.TRUCK')}</option>
              </select>
            </div>

            {/* Passenger Capacity */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                {t('opsHub.vehicles.passengerCapacityLabel')}
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
                className="w-full text-xs h-9 px-3 rounded-md border bg-background text-foreground focus:ring-1 focus:ring-primary"
              />
            </div>

            {/* Fuel Type */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                {t('opsHub.vehicles.fuelTypeLabel')}
              </label>
              <select
                value={fuelType}
                onChange={(e) => setFuelType(e.target.value as any)}
                className="w-full text-xs h-9 px-2.5 rounded-md border bg-background text-foreground focus:ring-1 focus:ring-primary"
              >
                <option value="DIESEL">{t('opsHub.vehicles.fuels.DIESEL')}</option>
                <option value="PETROL">{t('opsHub.vehicles.fuels.PETROL')}</option>
                <option value="CNG">{t('opsHub.vehicles.fuels.CNG')}</option>
                <option value="ELECTRIC">{t('opsHub.vehicles.fuels.ELECTRIC')}</option>
                <option value="HYBRID">{t('opsHub.vehicles.fuels.HYBRID')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Driver Name */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                {t('opsHub.vehicles.defaultDriverLabel')}
              </label>
              <input
                type="text"
                placeholder="e.g. Ramesh Patil"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                className="w-full text-xs h-9 px-3 rounded-md border bg-background text-foreground focus:ring-1 focus:ring-primary"
              />
            </div>

            {/* Driver Phone */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                {t('opsHub.vehicles.driverPhoneLabel')}
              </label>
              <input
                type="tel"
                placeholder="e.g. +91 98765 43210"
                value={driverPhone}
                onChange={(e) => setDriverPhone(e.target.value)}
                className="w-full text-xs h-9 px-3 rounded-md border bg-background text-foreground focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Branch Assignment */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                {t('opsHub.vehicles.stationedBranchLabel')}
              </label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full text-xs h-9 px-2.5 rounded-md border bg-background text-foreground focus:ring-1 focus:ring-primary"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {b.code ? `(${b.code})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Operational Status */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                {t('opsHub.vehicles.operationalStatusLabel')}
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AssetStatus)}
                className="w-full text-xs h-9 px-2.5 rounded-md border bg-background text-foreground focus:ring-1 focus:ring-primary"
              >
                <option value={AssetStatus.AVAILABLE}>{t('opsHub.vehicles.statusOpts.AVAILABLE')}</option>
                <option value={AssetStatus.IN_USE}>{t('opsHub.vehicles.statusOpts.IN_USE')}</option>
                <option value={AssetStatus.MAINTENANCE}>{t('opsHub.vehicles.statusOpts.MAINTENANCE')}</option>
                <option value={AssetStatus.RETIRED}>{t('opsHub.vehicles.statusOpts.RETIRED')}</option>
              </select>
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-foreground">
              {t('opsHub.vehicles.fleetNotesLabel')}
            </label>
            <input
              type="text"
              placeholder={t('opsHub.vehicles.fleetNotesPlaceholder')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full text-xs h-9 px-3 rounded-md border bg-background text-foreground focus:ring-1 focus:ring-primary"
            />
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting}
              className="gap-1.5 font-semibold"
            >
              {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              <span>{isEditing ? t('common.saveChanges') : t('opsHub.vehicles.registerVehicleBtn')}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
