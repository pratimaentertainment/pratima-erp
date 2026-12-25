'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { createFollowUp } from '@/actions/follow-up.actions';
import { toast } from 'sonner';
import { useTranslation } from '@/providers/i18n-context';

export function FollowUpDialog({ leadId, onClose }: { leadId: string, onClose: () => void }) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    type: 'CALL',
    followUpDate: '',
    followUpTime: '',
    reminderDate: '',
    reminderTime: '',
    priority: 'MEDIUM',
    notes: ''
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSelectChange = (name: string, value: string | null | undefined) => {
    if (value) {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (!formData.followUpDate || !formData.followUpTime) {
        throw new Error(t('leads.dialogDateRequired'));
      }

      const dateTime = new Date(`${formData.followUpDate}T${formData.followUpTime}`);
      let remDateTime = null;
      
      if (formData.reminderDate && formData.reminderTime) {
        remDateTime = new Date(`${formData.reminderDate}T${formData.reminderTime}`);
      }

      const payload = {
        leadId,
        type: formData.type,
        priority: formData.priority,
        notes: formData.notes,
        followUpDate: dateTime.toISOString(),
        reminderDate: remDateTime ? remDateTime.toISOString() : null,
      };

      const result = await createFollowUp(payload);
      
      if (result.success) {
        toast.success(t('leads.dialogScheduledToast'));
        onClose();
      } else {
        toast.error(result.error);
      }
    } catch (error: any) {
      toast.error(error.message || t('leads.dialogScheduleError'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <Card className="w-full max-w-lg shadow-lg">
        <CardHeader>
          <CardTitle>{t('leads.scheduleFollowUp')}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('leads.dialogType')}</Label>
                <Select value={formData.type} onValueChange={(val) => handleSelectChange('type', val)}>
                  <SelectTrigger>
                    <SelectValue placeholder={t('leads.dialogSelectType')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CALL">{t('followUps.types.call')}</SelectItem>
                    <SelectItem value="WHATSAPP">{t('followUps.types.whatsapp')}</SelectItem>
                    <SelectItem value="EMAIL">{t('followUps.types.email')}</SelectItem>
                    <SelectItem value="MEETING">{t('followUps.types.meeting')}</SelectItem>
                    <SelectItem value="VIDEO_CALL">{t('followUps.types.videoCall')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{t('common.priority.label')}</Label>
                <Select value={formData.priority} onValueChange={(val) => handleSelectChange('priority', val)}>
                  <SelectTrigger>
                    <SelectValue placeholder={t('leads.dialogSelectPriority')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LOW">{t('common.priority.low')}</SelectItem>
                    <SelectItem value="MEDIUM">{t('common.priority.medium')}</SelectItem>
                    <SelectItem value="HIGH">{t('common.priority.high')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('leads.dialogDate')}</Label>
                <Input type="date" name="followUpDate" value={formData.followUpDate} onChange={handleChange} required />
              </div>
              <div className="space-y-2">
                <Label>{t('leads.dialogTime')}</Label>
                <Input type="time" name="followUpTime" value={formData.followUpTime} onChange={handleChange} required />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('leads.dialogReminderDate')}</Label>
                <Input type="date" name="reminderDate" value={formData.reminderDate} onChange={handleChange} />
              </div>
              <div className="space-y-2">
                <Label>{t('leads.dialogReminderTime')}</Label>
                <Input type="time" name="reminderTime" value={formData.reminderTime} onChange={handleChange} />
              </div>
            </div>

            <div className="space-y-2">
              <Label>{t('common.notes')}</Label>
              <Textarea 
                name="notes" 
                value={formData.notes} 
                onChange={handleChange} 
                placeholder={t('leads.dialogNotesPlaceholder')} 
                rows={3}
              />
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={loading}>
                {loading ? t('leads.dialogScheduling') : t('leads.scheduleFollowUp')}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
