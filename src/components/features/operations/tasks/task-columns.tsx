'use client';

import { ColumnDef } from '@tanstack/react-table';
import { WorkflowTask, TaskStatus, WorkflowType } from '@prisma/client';
import { Badge } from '@/components/ui/badge';

import { MoreHorizontal, CalendarIcon } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { format } from 'date-fns';
import { deleteTaskAction, updateTaskStatusAction } from '@/actions/task.actions';
import { toast } from 'sonner';
import { useState, useMemo } from 'react';
import { useTranslation } from '@/providers/i18n-context';

// Extend the type to include relations
export type TaskWithRelations = WorkflowTask & {
  project?: { id: string; title: string };
  user?: { id: string; name: string } | null;
  vendor?: { id: string; name: string } | null;
};

export function TaskActionCell({ task }: { task: TaskWithRelations }) {
  const { t } = useTranslation();
  const [isDeleting, setIsDeleting] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const handleDelete = async () => {
    if (!confirm(t('opsHub.tasks.confirmDeleteTask'))) return;
    setIsDeleting(true);
    const res = await deleteTaskAction(task.id);
    setIsDeleting(false);
    if (res.success) {
      toast.success(t('opsHub.tasks.toastTaskDeleted'));
    } else {
      toast.error(res.error || t('opsHub.tasks.toastDeleteFailed'));
    }
  };

  const handleStatusChange = async (status: TaskStatus) => {
    setIsUpdatingStatus(true);
    const res = await updateTaskStatusAction(task.id, { status });
    setIsUpdatingStatus(false);
    if (res.success) {
      toast.success(t('opsHub.tasks.toastStatusUpdated'));
    } else {
      toast.error(res.error || t('opsHub.tasks.toastStatusFailed'));
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50">
        <span className="sr-only">{t('opsHub.tasks.openMenuSr')}</span>
        <MoreHorizontal className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t('common.actions')}</DropdownMenuLabel>
        
        {/* We can open an edit modal here in a real implementation */}
        <DropdownMenuItem onClick={() => alert(t('opsHub.tasks.editTaskItem'))}>
          {t('opsHub.tasks.editTaskItem')}
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        
        <DropdownMenuLabel>{t('opsHub.tasks.changeStatusLabel')}</DropdownMenuLabel>
        <DropdownMenuItem onClick={() => handleStatusChange(TaskStatus.PENDING)} disabled={isUpdatingStatus}>
          {t('opsHub.tasks.markPending')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => handleStatusChange(TaskStatus.IN_PROGRESS)} disabled={isUpdatingStatus}>
          {t('opsHub.tasks.markInProgress')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => handleStatusChange(TaskStatus.REVIEW)} disabled={isUpdatingStatus}>
          {t('opsHub.tasks.markReview')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => handleStatusChange(TaskStatus.COMPLETED)} disabled={isUpdatingStatus}>
          {t('opsHub.tasks.markCompleted')}
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        <DropdownMenuItem 
          onClick={handleDelete} 
          disabled={isDeleting}
          className="text-red-600 focus:text-red-600"
        >
          {t('opsHub.tasks.deleteTaskItem')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const STATUS_COLORS: Record<TaskStatus, string> = {
  PENDING: 'bg-yellow-100 text-yellow-800',
  READY: 'bg-indigo-100 text-indigo-800',
  TODO: 'bg-slate-100 text-slate-800',
  IN_PROGRESS: 'bg-blue-100 text-blue-800',
  REVIEW: 'bg-purple-100 text-purple-800',
  IN_REVIEW: 'bg-purple-100 text-purple-800',
  CLIENT_REVIEW: 'bg-amber-100 text-amber-800',
  CHANGES_REQUESTED: 'bg-rose-100 text-rose-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  COMPLETED: 'bg-green-100 text-green-800',
  CANCELLED: 'bg-red-100 text-red-800',
};

const TASK_STATUS_KEYS: Partial<Record<TaskStatus, string>> = {
  PENDING: 'bookings.workTaskStatuses.pending',
  TODO: 'bookings.workTaskStatuses.todo',
  IN_PROGRESS: 'bookings.workTaskStatuses.inProgress',
  REVIEW: 'bookings.workTaskStatuses.review',
  IN_REVIEW: 'bookings.workTaskStatuses.review',
  CLIENT_REVIEW: 'bookings.workTaskStatuses.clientReview',
  CHANGES_REQUESTED: 'bookings.workTaskStatuses.changesRequested',
  APPROVED: 'bookings.workTaskStatuses.approved',
  COMPLETED: 'bookings.workTaskStatuses.completed',
  CANCELLED: 'common.status.cancelled',
};

export function useTaskColumns(): ColumnDef<TaskWithRelations>[] {
  const { t } = useTranslation();
  return useMemo(
    () => [
      {
        accessorKey: 'type',
        header: t('opsHub.tasks.colTaskType'),
        cell: ({ row }) => {
          const type = row.getValue('type') as string;
          return <div className="font-medium">{type.replace('_', ' ')}</div>;
        },
      },
      {
        accessorKey: 'project.title',
        header: t('opsHub.tasks.colProject'),
        cell: ({ row }) => {
          return row.original.project ? row.original.project.title : 'N/A';
        },
      },
      {
        accessorKey: 'status',
        header: t('quotations.colStatus'),
        cell: ({ row }) => {
          const status = row.getValue('status') as TaskStatus;
          const labelKey = TASK_STATUS_KEYS[status];
          const statusLabel = labelKey ? t(labelKey) : status.replace('_', ' ');

          return (
            <Badge className={`${STATUS_COLORS[status]} hover:${STATUS_COLORS[status]}`} variant="outline">
              {statusLabel}
            </Badge>
          );
        },
      },
      {
        accessorKey: 'assignedTo',
        header: t('opsHub.tasks.colAssignedTo'),
        cell: ({ row }) => {
          if (row.original.user) return row.original.user.name;
          if (row.original.vendor) return t('opsHub.tasks.vendorPrefix', { name: row.original.vendor.name });
          return <span className="text-muted-foreground">{t('common.unassigned')}</span>;
        },
      },
      {
        accessorKey: 'dueDate',
        header: t('opsHub.tasks.colDueDate'),
        cell: ({ row }) => {
          const date = row.getValue('dueDate') as Date | null;
          if (!date) return <span className="text-muted-foreground">{t('common.none')}</span>;

          return (
            <div className="flex items-center">
              <CalendarIcon className="mr-2 h-4 w-4 text-muted-foreground" />
              <span>{format(new Date(date), 'PP')}</span>
            </div>
          );
        },
      },
      {
        id: 'actions',
        cell: ({ row }) => <TaskActionCell task={row.original} />,
      },
    ],
    [t]
  );
}

export const columns: ColumnDef<TaskWithRelations>[] = [
  {
    accessorKey: 'type',
    header: 'Task Type',
    cell: ({ row }) => {
      const type = row.getValue('type') as string;
      return <div className="font-medium">{type.replace('_', ' ')}</div>;
    },
  },
  {
    accessorKey: 'project.title',
    header: 'Project',
    cell: ({ row }) => {
      return row.original.project ? row.original.project.title : 'N/A';
    },
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => {
      const status = row.getValue('status') as TaskStatus;
      return (
        <Badge className={`${STATUS_COLORS[status]} hover:${STATUS_COLORS[status]}`} variant="outline">
          {status.replace('_', ' ')}
        </Badge>
      );
    },
  },
  {
    accessorKey: 'assignedTo',
    header: 'Assigned To',
    cell: ({ row }) => {
      if (row.original.user) return row.original.user.name;
      if (row.original.vendor) return `Vendor: ${row.original.vendor.name}`;
      return <span className="text-muted-foreground">Unassigned</span>;
    },
  },
  {
    accessorKey: 'dueDate',
    header: 'Due Date',
    cell: ({ row }) => {
      const date = row.getValue('dueDate') as Date | null;
      if (!date) return <span className="text-muted-foreground">No date</span>;
      
      return (
        <div className="flex items-center">
          <CalendarIcon className="mr-2 h-4 w-4 text-muted-foreground" />
          <span>{format(new Date(date), 'PP')}</span>
        </div>
      );
    },
  },
  {
    id: 'actions',
    cell: ({ row }) => <TaskActionCell task={row.original} />,
  },
];
