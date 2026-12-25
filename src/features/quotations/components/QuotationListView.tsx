'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Download, Printer } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import { Button } from '@/components/buttons/Button';
import { EntityListPage } from '@/components/crud/EntityListPage';
import { useDataGrid } from '@/components/datagrid';
import { formatMoney } from '@/lib/currency';
import { useTranslation } from '@/providers/i18n-context';
import { QuotationStatusBadge } from './QuotationStatusBadge';
import { QUOTATION_ROUTES } from '../navigation';
import type { QuotationDto } from '../types';

interface QuotationListViewProps {
  data: QuotationDto[];
  totalRows: number;
}

export function QuotationListView({ data, totalRows }: QuotationListViewProps) {
  const router = useRouter();
  const { t } = useTranslation();

  const columns = React.useMemo<ColumnDef<QuotationDto>[]>(
    () => [
      {
        accessorKey: 'quoteNumber',
        header: t('quotations.colQuoteNumber'),
        cell: ({ row }) => <span className="font-medium text-foreground">{row.getValue('quoteNumber')}</span>,
        meta: { mobileLabel: t('quotations.colQuoteNumber') },
      },
      {
        accessorKey: 'customerName',
        header: t('quotations.colCustomer'),
        meta: { mobileLabel: t('quotations.colCustomer') },
      },
      {
        accessorKey: 'issueDate',
        header: t('quotations.colIssueDate'),
        cell: ({ row }) => new Date(row.getValue('issueDate')).toLocaleDateString('en-IN'),
        meta: { mobileLabel: t('quotations.colIssueDate') },
      },
      {
        accessorKey: 'status',
        header: t('quotations.colStatus'),
        cell: ({ row }) => <QuotationStatusBadge status={row.getValue('status')} />,
        meta: { mobileLabel: t('quotations.colStatus') },
      },
      {
        accessorKey: 'grandTotal',
        header: t('quotations.colTotal'),
        cell: ({ row }) => {
          const amount = parseFloat(row.getValue('grandTotal'));
          return <div className="font-medium text-right font-mono">{formatMoney(amount, 'INR')}</div>;
        },
        meta: { mobileLabel: t('quotations.colTotal') },
      },
    ],
    [t]
  );

  const filters = React.useMemo(
    () => [
      {
        id: 'status',
        label: t('quotations.filterStatus'),
        type: 'status' as const,
        options: [
          { label: t('quotations.statuses.draft'), value: 'DRAFT' },
          { label: t('quotations.statuses.sent'), value: 'SENT' },
          { label: t('quotations.statuses.viewed'), value: 'VIEWED' },
          { label: t('quotations.statuses.negotiation'), value: 'NEGOTIATION' },
          { label: t('quotations.statuses.approved'), value: 'APPROVED' },
          { label: t('quotations.statuses.rejected'), value: 'REJECTED' },
          { label: t('quotations.statuses.expired'), value: 'EXPIRED' },
          { label: t('quotations.statuses.converted'), value: 'CONVERTED' },
        ],
      },
    ],
    [t]
  );

  const {
    table,
    globalFilter,
  } = useDataGrid({
    data,
    totalRows,
    columns,
    enableRowSelection: true,
    syncUrlParams: true,
  });

  const stats = [
    {
      id: 'total-quotes',
      title: t('quotations.totalQuotes'),
      value: totalRows.toString(),
    },
    {
      id: 'pending-approval',
      title: t('quotations.pendingApproval'),
      value: data.filter(q => q.status === 'SENT').length.toString(),
    },
    {
      id: 'converted',
      title: t('quotations.converted'),
      value: data.filter(q => q.status === 'CONVERTED').length.toString(),
    }
  ];

  return (
    <EntityListPage
      header={{
        title: t('nav.quotations'),
        subtitle: t('quotations.subtitle'),
        primaryAction: (
          <Button onClick={() => router.push(QUOTATION_ROUTES.CREATE)}>
            <Plus className="mr-2 h-4 w-4" />
            {t('dashboard.newQuotation')}
          </Button>
        ),
      }}
      stats={stats}
      toolbar={{
        searchPlaceholder: t('quotations.searchPlaceholder'),
        exportAction: (
          <Button variant="outline" size="sm">
            <Download className="mr-2 h-4 w-4" />
            {t('quotations.exportBtn')}
          </Button>
        ),
        filters,
      }}
      table={table}
      globalFilter={globalFilter}
      setGlobalFilter={table.setGlobalFilter}
      actionsHeader={t('common.actions')}
      rowActions={[
        {
          id: 'view',
          label: t('quotations.viewDetails'),
          onClick: (row) => router.push(QUOTATION_ROUTES.DETAIL(row.id)),
        },
        {
          id: 'edit',
          label: t('quotations.editDraft'),
          onClick: (row) => router.push(QUOTATION_ROUTES.EDIT(row.id)),
          show: (row) => row.status === 'DRAFT',
        },
        {
          id: 'print',
          label: t('quotations.printPdf'),
          icon: <Printer className="h-4 w-4" />,
          onClick: (row) => router.push(QUOTATION_ROUTES.PRINT(row.id)),
        },
        {
          id: 'delete',
          label: t('common.delete'),
          isDestructive: true,
          onClick: (row) => console.log('Delete', row.id),
        },
      ]}
    />
  );
}
