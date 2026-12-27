'use client';

import { ColumnDef } from '@tanstack/react-table';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { MoreHorizontal } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, DropdownMenuGroup } from '@/components/ui/dropdown-menu';
import type { I18nContextValue } from '@/providers/i18n-context';

export type RoleColumnData = {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  _count: { permissions: number; users: number };
};

export function createRoleColumns(t: I18nContextValue['t']): ColumnDef<RoleColumnData>[] {
  return [
    {
      accessorKey: 'name',
      header: t('settings.roles.colRoleName'),
      cell: ({ row }) => {
        return (
          <div className="flex flex-col">
            <span className="font-medium">{row.getValue('name')}</span>
            {row.original.isSystem && (
              <Badge variant="secondary" className="w-fit mt-1 text-xs">
                {t('settings.roles.systemRoleBadge')}
              </Badge>
            )}
          </div>
        );
      },
    },
    {
      accessorKey: 'description',
      header: t('settings.roles.colDescription'),
    },
    {
      id: 'users',
      header: t('settings.roles.colAssignedUsers'),
      cell: ({ row }) => row.original._count.users,
    },
    {
      id: 'permissions',
      header: t('settings.roles.colPermissions'),
      cell: ({ row }) => row.original._count.permissions,
    },
    {
      id: 'actions',
      cell: ({ row, table }) => {
        const role = row.original;
        const meta = table.options.meta as {
          onEdit: (role: RoleColumnData) => void;
          onClone: (role: RoleColumnData) => void;
          onDelete: (roleId: string) => void;
          onNavigate: (path: string) => void;
        };

        return (
          <DropdownMenu>
            <DropdownMenuTrigger className={buttonVariants({ variant: 'ghost', className: 'h-8 w-8 p-0' })}>
              <span className="sr-only">{t('bookings.tasks.openMenuSr')}</span>
              <MoreHorizontal className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>{t('common.actions')}</DropdownMenuLabel>
                {!role.isSystem && (
                  <>
                    <DropdownMenuItem onClick={() => meta?.onEdit(role)}>
                      {t('settings.roles.editDetailsItem')}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => meta?.onNavigate(`/roles/${role.id}`)}>
                      {t('settings.roles.managePermissionsItem')}
                    </DropdownMenuItem>
                  </>
                )}
                {role.isSystem && (
                  <DropdownMenuItem onClick={() => meta?.onNavigate(`/roles/${role.id}`)}>
                    {t('settings.roles.viewPermissionsItem')}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => meta?.onClone(role)}>
                  {t('settings.roles.cloneRoleItem')}
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              {!role.isSystem && (
                <DropdownMenuItem
                  onClick={() => meta?.onDelete(role.id)}
                  className="text-destructive focus:bg-destructive/10"
                >
                  {t('common.delete')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];
}

export const columns: ColumnDef<RoleColumnData>[] = createRoleColumns(((key: string) => key) as I18nContextValue['t']);
