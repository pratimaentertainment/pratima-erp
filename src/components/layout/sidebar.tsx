'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useOptionalAppContext } from '@/providers/app-context';
import { PlanFeatureKey } from '@/lib/constants/plan-features';
import {
  LayoutDashboard,
  Users,
  FolderKanban,
  Settings,
  Building2,
  Package,
  FileText,
  Calendar,
  CalendarCheck,
  Film,
  Landmark,
  Receipt,
  FileSpreadsheet,
  Banknote,
  Boxes,
  Sparkles,
  Clock,
  BadgeIndianRupee,
  Car,
  Network,
  HardDrive,
  Lock,
  Truck,
  Store,
} from 'lucide-react';

interface AuthContext {
  isOwnerOrAdmin: boolean;
  allRoles: string[];
  isFinanceAuthorized: boolean;
  isFranchisor: boolean;
}

interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredFeature?: PlanFeatureKey;
  isItemAuthorized?: (context: AuthContext) => boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
  isAuthorized?: (context: AuthContext) => boolean;
}

const navGroups: NavGroup[] = [
  {
    title: 'Core Pipeline',
    isAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
      isOwnerOrAdmin ||
      allRoles.some((r) =>
        [
          'SUPER_ADMIN',
          'TENANT_OWNER',
          'ADMIN',
          'STUDIO_OWNER',
          'BRANCH_MANAGER',
          'PROJECT_MANAGER',
          'SALES_MANAGER',
          'SALES',
        ].includes(r)
      ),
    items: [
      { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
      {
        name: 'Inquiries',
        href: '/inquiries',
        icon: Users,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'SALES_MANAGER', 'SALES'].includes(r)),
      },
      {
        name: 'Leads',
        href: '/leads',
        icon: Users,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'SALES_MANAGER', 'SALES'].includes(r)),
      },
      {
        name: 'Quotations',
        href: '/sales/quotations',
        icon: FileSpreadsheet,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'SALES_MANAGER', 'SALES'].includes(r)),
      },
      {
        name: 'Bookings & Projects',
        href: '/operations/bookings',
        icon: CalendarCheck,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER', 'SALES_MANAGER'].includes(r)),
      },
      {
        name: 'Follow-ups',
        href: '/operations/follow-ups',
        icon: Clock,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER', 'SALES_MANAGER'].includes(r)),
      },
      {
        name: 'Customers',
        href: '/customers',
        icon: Building2,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER', 'SALES_MANAGER'].includes(r)),
      },
      {
        name: 'Packages',
        href: '/packages',
        icon: Package,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'SALES_MANAGER'].includes(r)),
      },
      {
        name: 'AI Marketing Hub',
        href: '/dashboard/marketing',
        icon: Sparkles,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'SALES_MANAGER'].includes(r)),
      },
    ],
  },
  {
    title: 'Production & Delivery',
    isAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
      isOwnerOrAdmin ||
      allRoles.some((r) =>
        [
          'SUPER_ADMIN',
          'TENANT_OWNER',
          'ADMIN',
          'STUDIO_OWNER',
          'BRANCH_MANAGER',
          'PROJECT_MANAGER',
          'EDITOR',
          'DESIGNER',
        ].includes(r)
      ),
    items: [
      {
        name: 'Shoot Calendar',
        href: '/operations/calendar',
        icon: Calendar,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER'].includes(r)),
      },
      {
        name: 'Photo Proofing',
        href: '/operations/selections',
        icon: Sparkles,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) =>
            ['BRANCH_MANAGER', 'PROJECT_MANAGER', 'EDITOR', 'DESIGNER'].includes(r)
          ),
      },
      {
        name: 'Post-Production',
        href: '/operations/post-production',
        icon: Film,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) =>
            ['BRANCH_MANAGER', 'PROJECT_MANAGER', 'EDITOR', 'DESIGNER'].includes(r)
          ),
      },
      {
        name: 'Equipment & Gear',
        href: '/operations/inventory',
        icon: Boxes,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER'].includes(r)),
      },
      {
        name: 'Vehicle Fleet',
        href: '/operations/vehicles',
        icon: Car,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER'].includes(r)),
      },
      {
        name: 'Crew & Gear Schedule',
        href: '/operations/dispatch',
        icon: Truck,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER'].includes(r)),
      },
      {
        name: 'Raw Data Log',
        href: '/operations/data-ingestion',
        icon: HardDrive,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER'].includes(r)),
      },
      {
        name: 'Operations Summary',
        href: '/operations',
        icon: FolderKanban,
      },
    ],
  },
  {
    title: 'Finance & Accounts',
    isAuthorized: ({ isFinanceAuthorized }) => isFinanceAuthorized,
    items: [
      { name: 'Invoices & Receivables', href: '/finance/invoices', icon: Receipt },
      { name: 'Vouchers & Daybook', href: '/finance/vouchers', icon: FileText },
      { name: 'Crew Payouts & TDS', href: '/finance/payouts', icon: Banknote },
      { name: 'Chart of Accounts', href: '/finance/ledgers', icon: Landmark },
      {
        name: 'CA Financial Reports',
        href: '/finance/reports',
        icon: FileSpreadsheet,
      },
    ],
  },
  {
    title: 'Enterprise & Network',
    isAuthorized: ({ isFranchisor }) => isFranchisor,
    items: [
      {
        name: 'Franchise Network',
        href: '/franchise',
        icon: Network,
        requiredFeature: 'FRANCHISE_NETWORK',
      },
    ],
  },
  {
    title: 'Team & Administration',
    isAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
      isOwnerOrAdmin ||
      allRoles.some((r) =>
        ['ADMIN', 'SUPER_ADMIN', 'TENANT_OWNER', 'STUDIO_OWNER', 'BRANCH_MANAGER'].includes(r)
      ),
    items: [
      {
        name: 'HR & Payroll',
        href: '/hr',
        icon: BadgeIndianRupee,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) =>
            ['SUPER_ADMIN', 'TENANT_OWNER', 'ADMIN', 'STUDIO_OWNER', 'BRANCH_MANAGER'].includes(r)
          ),
      },
      {
        name: 'Team & Staff Roster',
        href: '/settings/team',
        icon: Users,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['ADMIN', 'SUPER_ADMIN', 'TENANT_OWNER', 'STUDIO_OWNER'].includes(r)),
      },
      {
        name: 'Storefront',
        href: '/settings/storefront',
        icon: Store,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['ADMIN', 'SUPER_ADMIN', 'TENANT_OWNER', 'STUDIO_OWNER'].includes(r)),
      },
      {
        name: 'Studio Profile & GMB',
        href: '/settings/tenant',
        icon: Building2,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['ADMIN', 'SUPER_ADMIN', 'TENANT_OWNER', 'STUDIO_OWNER'].includes(r)),
      },
      {
        name: 'Cloud Storage (BYOS)',
        href: '/settings/storage',
        icon: HardDrive,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['ADMIN', 'SUPER_ADMIN', 'TENANT_OWNER', 'STUDIO_OWNER'].includes(r)),
      },
      {
        name: 'Master Data',
        href: '/masters',
        icon: Settings,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['ADMIN', 'SUPER_ADMIN', 'TENANT_OWNER', 'STUDIO_OWNER'].includes(r)),
      },
      {
        name: 'Settings',
        href: '/settings',
        icon: Settings,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['ADMIN', 'SUPER_ADMIN', 'TENANT_OWNER', 'STUDIO_OWNER'].includes(r)),
      },
    ],
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const appContext = useOptionalAppContext();

  const isOwnerOrAdmin = Boolean(appContext?.isOwnerOrAdmin);
  const currentUser = appContext?.currentUser;
  const userSystemRole = (currentUser?.role || '').toUpperCase();
  const userAssignedRoles = (currentUser?.roles || []).map((r) => r.toUpperCase());
  const allRoles = [userSystemRole, ...userAssignedRoles].filter(Boolean);

  const isFinanceAuthorized =
    isOwnerOrAdmin ||
    allRoles.some((r) =>
      [
        'SUPER_ADMIN',
        'TENANT_OWNER',
        'ADMIN',
        'STUDIO_OWNER',
        'ACCOUNTANT',
        'FINANCE',
        'FINANCE_MANAGER',
      ].includes(r)
    );

  const isFranchisor = Boolean(
    appContext?.currentTenant?.isFranchisor ||
    allRoles.includes('SUPER_ADMIN')
  );

  const authContext: AuthContext = { isOwnerOrAdmin, allRoles, isFinanceAuthorized, isFranchisor };

  const isSuperAdmin = allRoles.includes('SUPER_ADMIN');
  const tenantFeatures = (appContext?.currentTenant?.features || []) as string[];

  const isFeatureLocked = (requiredFeature?: PlanFeatureKey) => {
    if (!requiredFeature) return false;
    if (isSuperAdmin) return false;
    return !tenantFeatures.includes(requiredFeature);
  };

  const visibleGroups = navGroups
    .filter((group) => {
      if (!group.isAuthorized) return true;
      if (!currentUser && !isOwnerOrAdmin) return false;
      return group.isAuthorized(authContext);
    })
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!item.isItemAuthorized) return true;
        if (isOwnerOrAdmin || isSuperAdmin) return true;
        return item.isItemAuthorized(authContext);
      }),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <aside className="w-64 bg-sidebar text-sidebar-foreground flex flex-col h-screen border-r border-sidebar-border print:hidden">
      <div className="h-14 flex items-center px-6 border-b border-sidebar-border">
        <div className="flex flex-col">
          <h1 className="text-lg font-black tracking-tight text-sidebar-primary leading-none">FRAMIQ</h1>
          <span className="text-[9px] text-sidebar-foreground/60 font-medium tracking-tight mt-0.5">by Pratima Tech</span>
        </div>
      </div>
      <nav className="flex-1 py-3 overflow-y-auto space-y-4">
        {visibleGroups.map((group) => (
          <div key={group.title} className="px-3">
            <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-sidebar-foreground/50">
              {group.title}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href !== '/' &&
                    item.href !== '/operations' &&
                    item.href !== '/settings' &&
                    pathname.startsWith(`${item.href}/`)) ||
                  (item.href === '/settings' &&
                    pathname.startsWith('/settings/') &&
                    !pathname.startsWith('/settings/storefront') &&
                    !pathname.startsWith('/settings/tenant') &&
                    !pathname.startsWith('/settings/storage') &&
                    !pathname.startsWith('/settings/team'));
                const isLocked = isFeatureLocked(item.requiredFeature);

                return (
                  <li key={item.name}>
                    <Link
                      href={item.href}
                      className={`flex items-center justify-between px-3 py-2 rounded-md transition-colors ${
                        isActive
                          ? 'bg-sidebar-accent text-sidebar-accent-foreground font-medium'
                          : 'text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <item.icon className="h-4 w-4 opacity-80 shrink-0" />
                        <span className="text-sm truncate">{item.name}</span>
                      </div>
                      {isLocked && (
                        <span
                          title="Premium feature (Upgrade required)"
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20 shrink-0 ml-1"
                        >
                          <Lock className="h-2.5 w-2.5" />
                          <span>PRO</span>
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="p-4 border-t border-sidebar-border text-center">
        <div className="text-[11px] text-sidebar-foreground/50 font-medium">FRAMIQ by Pratima Entertainment &amp; Technology</div>
      </div>
    </aside>
  );
}
