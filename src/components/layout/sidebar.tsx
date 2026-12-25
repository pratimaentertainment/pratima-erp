'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useOptionalAppContext } from '@/providers/app-context';
import { PlanFeatureKey } from '@/lib/constants/plan-features';
import { useTranslation } from '@/providers/i18n-context';
import type { TranslationKey } from '@/lib/i18n/types';
import {
  LayoutDashboard,
  Users,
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
  ChevronDown,
  ChevronRight,
  Wrench,
  Calculator,
  LifeBuoy,
} from 'lucide-react';

interface AuthContext {
  isOwnerOrAdmin: boolean;
  allRoles: string[];
  isFinanceAuthorized: boolean;
  isFranchisor: boolean;
}

interface NavItem {
  labelKey: TranslationKey;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredFeature?: PlanFeatureKey;
  isItemAuthorized?: (context: AuthContext) => boolean;
}

interface NavGroup {
  titleKey: TranslationKey;
  items: NavItem[];
  isAuthorized?: (context: AuthContext) => boolean;
}

const topDashboardItem: NavItem = {
  labelKey: 'nav.dashboard',
  href: '/dashboard',
  icon: LayoutDashboard,
};

const dailyNavGroups: NavGroup[] = [
  {
    titleKey: 'nav.clientsAndSales',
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
      {
        labelKey: 'nav.inquiries',
        href: '/inquiries',
        icon: Users,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'SALES_MANAGER', 'SALES'].includes(r)),
      },
      {
        labelKey: 'nav.leads',
        href: '/leads',
        icon: Users,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'SALES_MANAGER', 'SALES'].includes(r)),
      },
      {
        labelKey: 'nav.followUps',
        href: '/operations/follow-ups',
        icon: Clock,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER', 'SALES_MANAGER'].includes(r)),
      },
      {
        labelKey: 'nav.quotations',
        href: '/sales/quotations',
        icon: FileSpreadsheet,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'SALES_MANAGER', 'SALES'].includes(r)),
      },
      {
        labelKey: 'nav.customers',
        href: '/customers',
        icon: Building2,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER', 'SALES_MANAGER'].includes(r)),
      },
    ],
  },
  {
    titleKey: 'nav.projectsAndWork',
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
          'EDITOR',
          'DESIGNER',
        ].includes(r)
      ),
    items: [
      {
        labelKey: 'nav.bookingsAndProjects',
        href: '/operations/bookings',
        icon: CalendarCheck,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER', 'SALES_MANAGER'].includes(r)),
      },
      {
        labelKey: 'nav.shootCalendar',
        href: '/operations/calendar',
        icon: Calendar,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER'].includes(r)),
      },
      {
        labelKey: 'nav.photoProofing',
        href: '/operations/selections',
        icon: Sparkles,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) =>
            ['BRANCH_MANAGER', 'PROJECT_MANAGER', 'EDITOR', 'DESIGNER'].includes(r)
          ),
      },
      {
        labelKey: 'nav.postProduction',
        href: '/operations/post-production',
        icon: Film,
        isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
          isOwnerOrAdmin ||
          allRoles.some((r) =>
            ['BRANCH_MANAGER', 'PROJECT_MANAGER', 'EDITOR', 'DESIGNER'].includes(r)
          ),
      },
    ],
  },
  {
    titleKey: 'nav.finance',
    isAuthorized: ({ isFinanceAuthorized }) => isFinanceAuthorized,
    items: [
      { labelKey: 'nav.invoicesAndPayments', href: '/finance/invoices', icon: Receipt },
      { labelKey: 'nav.crewPayouts', href: '/finance/payouts', icon: Banknote },
    ],
  },
];

const moreToolsItems: NavItem[] = [
  {
    labelKey: 'nav.packages',
    href: '/packages',
    icon: Package,
    isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
      isOwnerOrAdmin ||
      allRoles.some((r) => ['BRANCH_MANAGER', 'SALES_MANAGER'].includes(r)),
  },
  {
    labelKey: 'nav.aiMarketingHub',
    href: '/dashboard/marketing',
    icon: Sparkles,
    isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
      isOwnerOrAdmin ||
      allRoles.some((r) => ['BRANCH_MANAGER', 'SALES_MANAGER'].includes(r)),
  },
  {
    labelKey: 'nav.equipmentAndGear',
    href: '/operations/inventory',
    icon: Boxes,
    isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
      isOwnerOrAdmin ||
      allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER'].includes(r)),
  },
  {
    labelKey: 'nav.vehicleFleet',
    href: '/operations/vehicles',
    icon: Car,
    isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
      isOwnerOrAdmin ||
      allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER'].includes(r)),
  },
  {
    labelKey: 'nav.hrAndPayroll',
    href: '/hr',
    icon: BadgeIndianRupee,
    isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
      isOwnerOrAdmin ||
      allRoles.some((r) =>
        ['SUPER_ADMIN', 'TENANT_OWNER', 'ADMIN', 'STUDIO_OWNER', 'BRANCH_MANAGER'].includes(r)
      ),
  },
  {
    labelKey: 'nav.crewAndGearSchedule',
    href: '/operations/dispatch',
    icon: Truck,
    isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
      isOwnerOrAdmin ||
      allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER'].includes(r)),
  },
  {
    labelKey: 'nav.rawDataLog',
    href: '/operations/data-ingestion',
    icon: HardDrive,
    isItemAuthorized: ({ isOwnerOrAdmin, allRoles }) =>
      isOwnerOrAdmin ||
      allRoles.some((r) => ['BRANCH_MANAGER', 'PROJECT_MANAGER'].includes(r)),
  },
  {
    labelKey: 'nav.franchiseNetwork',
    href: '/franchise',
    icon: Network,
    requiredFeature: 'FRANCHISE_NETWORK',
    isItemAuthorized: ({ isFranchisor }) => isFranchisor,
  },
];

const accountingItems: NavItem[] = [
  { labelKey: 'nav.vouchersAndDaybook', href: '/finance/vouchers', icon: FileText },
  { labelKey: 'nav.chartOfAccounts', href: '/finance/ledgers', icon: Landmark },
  { labelKey: 'nav.caFinancialReports', href: '/finance/reports', icon: FileSpreadsheet },
];

export function Sidebar() {
  const pathname = usePathname();
  const appContext = useOptionalAppContext();
  const { t } = useTranslation();
  const [openAccordions, setOpenAccordions] = React.useState<Record<string, boolean>>({});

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

  const isAccountantRole = allRoles.some((r) =>
    ['ACCOUNTANT', 'FINANCE', 'FINANCE_MANAGER'].includes(r)
  );

  const isFranchisor = Boolean(
    appContext?.currentTenant?.isFranchisor ||
    allRoles.includes('SUPER_ADMIN')
  );

  const isSettingsAuthorized =
    isOwnerOrAdmin ||
    allRoles.some((r) =>
      ['ADMIN', 'SUPER_ADMIN', 'TENANT_OWNER', 'STUDIO_OWNER'].includes(r)
    );

  const authContext: AuthContext = { isOwnerOrAdmin, allRoles, isFinanceAuthorized, isFranchisor };

  const isSuperAdmin = allRoles.includes('SUPER_ADMIN');
  const tenantFeatures = (appContext?.currentTenant?.features || []) as string[];

  const isFeatureLocked = (requiredFeature?: PlanFeatureKey) => {
    if (!requiredFeature) return false;
    if (isSuperAdmin) return false;
    return !tenantFeatures.includes(requiredFeature);
  };

  const isPathMatch = (href: string) =>
    pathname === href || (href !== '/' && pathname.startsWith(`${href}/`));

  const filterAuthorizedItems = (items: NavItem[]) =>
    items.filter((item) => {
      if (!item.isItemAuthorized) return true;
      // Preserve explicit franchisor gate even for owners
      if (item.href === '/franchise') {
        return item.isItemAuthorized(authContext);
      }
      if (isOwnerOrAdmin || isSuperAdmin) return true;
      return item.isItemAuthorized(authContext);
    });

  const visibleDailyGroups = dailyNavGroups
    .filter((group) => {
      if (!group.isAuthorized) return true;
      if (!currentUser && !isOwnerOrAdmin) return false;
      return group.isAuthorized(authContext);
    })
    .map((group) => ({
      ...group,
      items: filterAuthorizedItems(group.items),
    }))
    .filter((group) => group.items.length > 0);

  const visibleMoreTools = filterAuthorizedItems(moreToolsItems);
  const visibleAccounting = isFinanceAuthorized ? accountingItems : [];

  const isPathInMoreTools = visibleMoreTools.some((item) => isPathMatch(item.href));
  const isPathInAccounting = visibleAccounting.some((item) => isPathMatch(item.href));

  const isMoreToolsOpen = openAccordions.moreTools ?? isPathInMoreTools;
  const isAccountingOpen = openAccordions.accounting ?? (isPathInAccounting || isAccountantRole);

  const isSettingsActive =
    pathname === '/settings' ||
    pathname.startsWith('/settings/') ||
    pathname === '/masters' ||
    pathname.startsWith('/masters/');

  const renderNavItem = (item: NavItem, activeOverride?: boolean) => {
    const isActive = activeOverride ?? isPathMatch(item.href);
    const isLocked = isFeatureLocked(item.requiredFeature);

    return (
      <li key={item.href}>
        <Link
          href={item.href}
          className={`flex items-center justify-between px-3 py-2 rounded-lg transition-colors ${
            isActive
              ? 'bg-sidebar-accent text-sidebar-accent-foreground font-semibold'
              : 'text-sidebar-foreground/85 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground font-medium'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <item.icon className="h-4 w-4 opacity-80 shrink-0" />
            <span className="text-sm truncate">{t(item.labelKey)}</span>
          </div>
          {isLocked && (
            <span
              title={t('nav.proTooltip')}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20 shrink-0 ml-1"
            >
              <Lock className="h-2.5 w-2.5" />
              <span>{t('common.proBadge')}</span>
            </span>
          )}
        </Link>
      </li>
    );
  };

  return (
    <aside className="w-64 bg-sidebar text-sidebar-foreground flex flex-col h-screen border-r border-sidebar-border print:hidden">
      <div className="h-14 flex items-center px-6 border-b border-sidebar-border shrink-0">
        <div className="flex flex-col">
          <h1 className="text-lg font-black tracking-tight text-sidebar-primary leading-none">FRAMIQ</h1>
          <span className="text-[10px] text-sidebar-foreground/60 font-medium tracking-tight mt-0.5">
            {t('nav.brandSubtitle')}
          </span>
        </div>
      </div>

      <nav className="flex-1 py-4 px-3 overflow-y-auto space-y-5">
        {/* Top Standalone Daily Entry: Dashboard */}
        <ul className="space-y-1">{renderNavItem(topDashboardItem)}</ul>

        {/* Always-Visible Daily Groups (Clients & Sales, Projects & Work, Finance) */}
        {visibleDailyGroups.map((group) => (
          <div key={group.titleKey}>
            <div className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-sidebar-foreground/55">
              {t(group.titleKey)}
            </div>
            <ul className="space-y-1">
              {group.items.map((item) => renderNavItem(item))}
            </ul>
          </div>
        ))}

        {/* Collapsed Accordion 1: More Tools */}
        {visibleMoreTools.length > 0 && (
          <div className="pt-1 border-t border-sidebar-border/60">
            <button
              type="button"
              aria-expanded={isMoreToolsOpen}
              onClick={() =>
                setOpenAccordions((prev) => ({
                  ...prev,
                  moreTools: !(prev.moreTools ?? isPathInMoreTools),
                }))
              }
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground transition-colors"
            >
              <span className="flex items-center gap-3">
                <Wrench className="h-4 w-4 opacity-75 shrink-0" />
                <span>{t('nav.moreTools')}</span>
              </span>
              {isMoreToolsOpen ? (
                <ChevronDown className="h-4 w-4 opacity-60 shrink-0" />
              ) : (
                <ChevronRight className="h-4 w-4 opacity-60 shrink-0" />
              )}
            </button>

            {isMoreToolsOpen && (
              <ul className="mt-1 space-y-1 pl-2">
                {visibleMoreTools.map((item) => renderNavItem(item))}
              </ul>
            )}
          </div>
        )}

        {/* Collapsed Accordion 2: Accounting (CA) */}
        {visibleAccounting.length > 0 && (
          <div>
            <button
              type="button"
              aria-expanded={isAccountingOpen}
              onClick={() =>
                setOpenAccordions((prev) => ({
                  ...prev,
                  accounting: !(prev.accounting ?? (isPathInAccounting || isAccountantRole)),
                }))
              }
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground transition-colors"
            >
              <span className="flex items-center gap-3">
                <Calculator className="h-4 w-4 opacity-75 shrink-0" />
                <span>{t('nav.accountingCa')}</span>
              </span>
              {isAccountingOpen ? (
                <ChevronDown className="h-4 w-4 opacity-60 shrink-0" />
              ) : (
                <ChevronRight className="h-4 w-4 opacity-60 shrink-0" />
              )}
            </button>

            {isAccountingOpen && (
              <ul className="mt-1 space-y-1 pl-2">
                {visibleAccounting.map((item) => renderNavItem(item))}
              </ul>
            )}
          </div>
        )}

        {/* Bottom Links: Settings & Help & Support */}
        <div className="pt-2 border-t border-sidebar-border/60">
          <ul className="space-y-1">
            {isSettingsAuthorized &&
              renderNavItem(
                { labelKey: 'nav.settings', href: '/settings', icon: Settings },
                isSettingsActive
              )}
            {renderNavItem(
              { labelKey: 'nav.helpAndSupport', href: '/support', icon: LifeBuoy },
              pathname === '/support' || pathname.startsWith('/support/')
            )}
          </ul>
        </div>
      </nav>

      <div className="p-4 border-t border-sidebar-border text-center shrink-0">
        <div className="text-[11px] text-sidebar-foreground/50 font-medium">{t('nav.brandFooter')}</div>
      </div>
    </aside>
  );
}
