'use client';

import * as React from 'react';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  Package,
  Tag,
  Plus,
  Trash2,
  Copy,
  Power,
  PowerOff,
  Eye,
  Send,
  Sparkles,
  Percent,
  Calendar,
  Layers,
  FileCheck,
  CheckCircle2,
  ExternalLink,
  MessageSquare,
  Search,
  IndianRupee,
  Clock,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  createPackageAction,
  clonePackageAction,
  activatePackageAction,
  deactivatePackageAction,
  deletePackageAction,
} from '@/actions/package.actions';
import {
  createPromotionalOfferAction,
  deletePromotionalOfferAction,
  broadcastOfferToCustomersAction,
} from '@/actions/offer.actions';
import { DiscountType } from '@prisma/client';
import { useTranslation } from '@/providers/i18n-context';

interface DeliverableRow {
  itemName: string;
  quantity: number;
}

interface PackageItemRecord {
  id: string;
  packageCode: string;
  name: string;
  categoryName?: string | null;
  category?: { name: string } | null;
  basePrice: number | string;
  advancePercentage?: number;
  notes?: string | null;
  isActive: boolean;
  deliverables?: Array<{ id: string; itemName: string; quantity: number }>;
  _count?: { deliverables?: number; items?: number };
}

interface PromotionalOfferRecord {
  id: string;
  title: string;
  description?: string | null;
  discountType: DiscountType;
  discountValue: number | string;
  validUntil: string | Date;
  isActive: boolean;
  createdAt: string | Date;
}

interface BroadcastResultData {
  success: boolean;
  offerId: string;
  offerTitle: string;
  totalEligible: number;
  dispatchedCount: number;
  integrationConnected: boolean;
  recipients: Array<{
    customerId: string;
    customerName: string;
    phone: string;
    directWhatsAppUrl: string;
    status: string;
  }>;
}

interface PackagesClientProps {
  initialPackages: PackageItemRecord[];
  initialOffers: PromotionalOfferRecord[];
  totalPackages: number;
}

const DEFAULT_DELIVERABLES: DeliverableRow[] = [
  { itemName: 'Candid Photography Coverage (2 Photographers)', quantity: 1 },
  { itemName: 'Cinematic 4K Wedding Teaser (3-5 Minutes)', quantity: 1 },
  { itemName: 'Full Length Traditional Film (30-45 Minutes)', quantity: 1 },
  { itemName: 'Handcrafted Premium Flushmount Photobook (40 Sheets)', quantity: 1 },
  { itemName: 'Aerial Drone 4K Cinematography', quantity: 1 },
];

export function PackagesClient({
  initialPackages,
  initialOffers,
  totalPackages,
}: PackagesClientProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const trCategory = (raw?: string | null) => {
    if (!raw) return t('packages.generalFallback');
    const map: Record<string, string> = {
      Wedding: t('packages.categories.wedding'),
      'Pre-Wedding': t('packages.categories.preWedding'),
      Engagement: t('packages.categories.engagement'),
      Reception: t('packages.categories.reception'),
      'Maternity & Baby': t('packages.categories.maternityBaby'),
      'Corporate & Commercial': t('packages.categories.corporateCommercial'),
      'Fashion & Editorial': t('packages.categories.fashionEditorial'),
      'Birthday & Anniversaries': t('packages.categories.birthdayAnniversary'),
      General: t('packages.generalFallback'),
    };
    return map[raw] ?? raw;
  };

  // Active Tab
  const [activeTab, setActiveTab] = useState<'packages' | 'offers'>('packages');

  // Search
  const [packageSearch, setPackageSearch] = useState('');
  const [offerSearch, setOfferSearch] = useState('');

  // Packages state
  const [packages, setPackages] = useState<PackageItemRecord[]>(initialPackages);

  // Offers state
  const [offers, setOffers] = useState<PromotionalOfferRecord[]>(initialOffers);

  // Modal 1: Package Builder Modal
  const [isPackageModalOpen, setIsPackageModalOpen] = useState(false);
  const [isSubmittingPackage, setIsSubmittingPackage] = useState(false);
  const [packageName, setPackageName] = useState('');
  const [packageCategory, setPackageCategory] = useState('Wedding');
  const [packageBasePrice, setPackageBasePrice] = useState<string>('75000');
  const [packageAdvancePercent, setPackageAdvancePercent] = useState<string>('25');
  const [packageNotes, setPackageNotes] = useState('');
  const [deliverables, setDeliverables] = useState<DeliverableRow[]>([
    { itemName: 'Candid Photography Coverage (2 Photographers)', quantity: 1 },
    { itemName: 'Cinematic 4K Highlights Film (3-5 Mins)', quantity: 1 },
    { itemName: 'Premium Flushmount Wedding Album (40 Sheets)', quantity: 1 },
  ]);

  // Modal 2: View Deliverables Modal
  const [selectedPackageForView, setSelectedPackageForView] = useState<PackageItemRecord | null>(null);
  const [isViewDeliverablesOpen, setIsViewDeliverablesOpen] = useState(false);

  // Modal 3: Create Promotional Offer Modal
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);
  const [isSubmittingOffer, setIsSubmittingOffer] = useState(false);
  const [offerTitle, setOfferTitle] = useState('');
  const [offerDescription, setOfferDescription] = useState('');
  const [offerDiscountType, setOfferDiscountType] = useState<DiscountType>(DiscountType.PERCENTAGE);
  const [offerDiscountValue, setOfferDiscountValue] = useState<string>('15');
  const [offerValidUntil, setOfferValidUntil] = useState<string>('');
  const [offerIsActive, setOfferIsActive] = useState<boolean>(true);

  // Modal 4: Broadcast WhatsApp Results Modal
  const [isBroadcastModalOpen, setIsBroadcastModalOpen] = useState(false);
  const [broadcastingOfferId, setBroadcastingOfferId] = useState<string | null>(null);
  const [broadcastResult, setBroadcastResult] = useState<BroadcastResultData | null>(null);

  // ----------------------------------------------------
  // PACKAGE BUILDER HANDLERS
  // ----------------------------------------------------
  const handleOpenPackageModal = () => {
    setPackageName('');
    setPackageCategory('Wedding');
    setPackageBasePrice('75000');
    setPackageAdvancePercent('25');
    setPackageNotes('');
    setDeliverables([
      { itemName: 'Candid Photography Coverage (2 Photographers)', quantity: 1 },
      { itemName: 'Cinematic 4K Highlights Film (3-5 Mins)', quantity: 1 },
      { itemName: 'Premium Flushmount Wedding Album (40 Sheets)', quantity: 1 },
    ]);
    setIsPackageModalOpen(true);
  };

  const handleAddDeliverableRow = () => {
    setDeliverables((prev) => [...prev, { itemName: '', quantity: 1 }]);
  };

  const handleRemoveDeliverableRow = (index: number) => {
    setDeliverables((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateDeliverable = (
    index: number,
    field: keyof DeliverableRow,
    value: any
  ) => {
    setDeliverables((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const handleApplyPresetDeliverables = () => {
    setDeliverables(DEFAULT_DELIVERABLES);
    toast.success(t('packages.toastPresetLoaded'));
  };

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!packageName.trim()) {
      toast.error(t('packages.toastEnterPkgName'));
      return;
    }

    const price = Number(packageBasePrice);
    if (isNaN(price) || price <= 0) {
      toast.error(t('packages.toastEnterBasePrice'));
      return;
    }

    const advance = Number(packageAdvancePercent);
    if (isNaN(advance) || advance < 0 || advance > 100) {
      toast.error(t('packages.toastPctOver100'));
      return;
    }

    // Filter non-empty deliverables
    const validDeliverables = deliverables
      .filter((d) => d.itemName.trim().length > 0)
      .map((d) => ({
        itemName: d.itemName.trim(),
        quantity: Math.max(1, Number(d.quantity) || 1),
      }));

    if (validDeliverables.length === 0) {
      toast.error(t('packages.toastAddDeliverable'));
      return;
    }

    setIsSubmittingPackage(true);
    try {
      const newPkg = await createPackageAction({
        name: packageName.trim(),
        categoryName: packageCategory,
        basePrice: price,
        advancePercentage: advance,
        notes: packageNotes.trim() || undefined,
        isActive: true,
        deliverables: validDeliverables,
      });

      toast.success(t('packages.toastCreatedSuccess'));
      setIsPackageModalOpen(false);

      // Optimistically update or refresh
      startTransition(() => {
        router.refresh();
      });
      setPackages((prev) => [newPkg as any, ...prev]);
    } catch (err: any) {
      toast.error(err.message || t('packages.toastCreateFailed'));
    } finally {
      setIsSubmittingPackage(false);
    }
  };

  const handleClone = async (id: string) => {
    if (!confirm(`${t('packages.tooltipClonePackage')}?`)) return;
    try {
      const res = await clonePackageAction(id);
      if (res) {
        toast.success(t('packages.toastCloned', { name: res.name || '' }));
        startTransition(() => {
          router.refresh();
        });
      }
    } catch (err: any) {
      toast.error(err.message || t('packages.toastCloneFailed'));
    }
  };

  const handleToggleActive = async (id: string, isActive: boolean) => {
    try {
      if (isActive) {
        await deactivatePackageAction(id);
        toast.success(t('packages.toastUpdatedStatus'));
      } else {
        await activatePackageAction(id);
        toast.success(t('packages.toastUpdatedStatus'));
      }
      setPackages((prev) =>
        prev.map((p) => (p.id === id ? { ...p, isActive: !isActive } : p))
      );
      startTransition(() => {
        router.refresh();
      });
    } catch (err: any) {
      toast.error(err.message || t('packages.toastStatusFailed'));
    }
  };

  const handleDeletePackage = async (id: string) => {
    if (!confirm(t('packages.toastDeleteConfirm'))) return;
    try {
      await deletePackageAction(id);
      toast.success(t('packages.toastDeleted'));
      setPackages((prev) => prev.filter((p) => p.id !== id));
      startTransition(() => {
        router.refresh();
      });
    } catch (err: any) {
      toast.error(err.message || t('packages.toastStatusFailed'));
    }
  };

  // ----------------------------------------------------
  // PROMOTIONAL OFFER HANDLERS
  // ----------------------------------------------------
  const handleOpenOfferModal = () => {
    setOfferTitle('');
    setOfferDescription('');
    setOfferDiscountType(DiscountType.PERCENTAGE);
    setOfferDiscountValue('15');
    setOfferValidUntil(
      new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    );
    setOfferIsActive(true);
    setIsOfferModalOpen(true);
  };

  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerTitle.trim()) {
      toast.error(t('packages.toastNeedOfferTitleValue'));
      return;
    }

    const discountNum = Number(offerDiscountValue);
    if (isNaN(discountNum) || discountNum <= 0) {
      toast.error(t('packages.toastNeedOfferTitleValue'));
      return;
    }

    if (offerDiscountType === DiscountType.PERCENTAGE && discountNum > 100) {
      toast.error(t('packages.toastPctOver100'));
      return;
    }

    if (!offerValidUntil) {
      toast.error(t('packages.validUntilOptional'));
      return;
    }

    setIsSubmittingOffer(true);
    try {
      const res = await createPromotionalOfferAction({
        title: offerTitle.trim(),
        description: offerDescription.trim() || undefined,
        discountType: offerDiscountType,
        discountValue: discountNum,
        validUntil: offerValidUntil,
        isActive: offerIsActive,
      });

      if (!res.success || !res.data) {
        toast.error(res.error || t('packages.toastOfferCreateFailed'));
        return;
      }

      toast.success(t('packages.toastOfferCreated'));
      setIsOfferModalOpen(false);
      setOffers((prev) => [res.data as any, ...prev]);
      startTransition(() => {
        router.refresh();
      });
    } catch (err: any) {
      toast.error(err.message || t('packages.toastOfferCreateFailed'));
    } finally {
      setIsSubmittingOffer(false);
    }
  };

  const handleDeleteOffer = async (offerId: string) => {
    if (!confirm(t('packages.toastDeleteOfferConfirm'))) return;
    try {
      const res = await deletePromotionalOfferAction(offerId);
      if (res.success) {
        toast.success(t('packages.toastOfferDeleted'));
        setOffers((prev) => prev.filter((o) => o.id !== offerId));
      } else {
        toast.error(res.error || t('packages.toastOfferCreateFailed'));
      }
    } catch (err: any) {
      toast.error(err.message || t('packages.toastOfferCreateFailed'));
    }
  };

  const handleBroadcastWhatsApp = async (offerId: string, _offerTitleStr: string) => {
    setBroadcastingOfferId(offerId);
    try {
      const res = await broadcastOfferToCustomersAction(offerId);

      if (!res.success || !res.data) {
        toast.error(res.error || t('packages.toastBroadcastFailed'));
        return;
      }

      setBroadcastResult(res.data as BroadcastResultData);
      setIsBroadcastModalOpen(true);
      toast.success(
        res.data.integrationConnected
          ? t('packages.toastBroadcastApiSent', { count: res.data.dispatchedCount })
          : t('packages.toastBroadcastLinksReady', { count: res.data.dispatchedCount })
      );
    } catch (err: any) {
      toast.error(err.message || t('packages.toastBroadcastFailed'));
    } finally {
      setBroadcastingOfferId(null);
    }
  };

  // Filter packages
  const filteredPackages = packages.filter((p) => {
    const q = packageSearch.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.packageCode.toLowerCase().includes(q) ||
      (p.categoryName && p.categoryName.toLowerCase().includes(q)) ||
      (p.category?.name && p.category.name.toLowerCase().includes(q))
    );
  });

  // Filter offers
  const filteredOffers = offers.filter((o) => {
    const q = offerSearch.toLowerCase();
    return (
      o.title.toLowerCase().includes(q) ||
      (o.description && o.description.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-card border rounded-xl p-6 shadow-xs">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-primary/10 text-primary">
              <Package className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{t('packages.pageTitle')}</h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                {t('packages.pageSubtitle')}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {activeTab === 'packages' ? (
            <Button
              onClick={handleOpenPackageModal}
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-medium shadow-xs"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              {t('packages.packageBuilderBtn')}
            </Button>
          ) : (
            <Button
              onClick={handleOpenOfferModal}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-xs"
            >
              <Sparkles className="h-4 w-4 mr-1.5" />
              {t('packages.createOfferCampaignBtn')}
            </Button>
          )}
        </div>
      </div>

      {/* Tabs Navigation */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as 'packages' | 'offers')}
        className="space-y-4"
      >
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-b pb-3">
          <TabsList className="grid grid-cols-2 w-full sm:w-80">
            <TabsTrigger value="packages" className="flex items-center gap-2">
              <Layers className="h-4 w-4" />
              <span>{t('packages.tabMasterPackages')}</span>
              <Badge variant="secondary" className="ml-1 text-xs">
                {packages.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="offers" className="flex items-center gap-2">
              <Tag className="h-4 w-4" />
              <span>{t('packages.tabPromotionalOffers')}</span>
              <Badge variant="secondary" className="ml-1 text-xs">
                {offers.length}
              </Badge>
            </TabsTrigger>
          </TabsList>

          {/* Search Inputs */}
          {activeTab === 'packages' ? (
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={t('packages.searchPackagesPlaceholder')}
                value={packageSearch}
                onChange={(e) => setPackageSearch(e.target.value)}
                className="pl-8 text-sm"
              />
            </div>
          ) : (
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={t('packages.searchOffersPlaceholder')}
                value={offerSearch}
                onChange={(e) => setOfferSearch(e.target.value)}
                className="pl-8 text-sm"
              />
            </div>
          )}
        </div>

        {/* TAB 1: MASTER PACKAGES */}
        <TabsContent value="packages" className="space-y-4">
          <Card className="border rounded-xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead className="w-[120px]">{t('reports.colCode')}</TableHead>
                    <TableHead>{t('packages.colPackageName')}</TableHead>
                    <TableHead>{t('reports.colCategory')}</TableHead>
                    <TableHead className="text-right">{t('packages.colBaseInvestment')}</TableHead>
                    <TableHead className="text-center">{t('packages.colAdvanceReq')}</TableHead>
                    <TableHead className="text-center">{t('packages.colDeliverables')}</TableHead>
                    <TableHead className="text-center">{t('quotations.colStatus')}</TableHead>
                    <TableHead className="text-right w-[150px]">{t('common.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPackages.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                        <Package className="h-8 w-8 mx-auto mb-2 opacity-40" />
                        <p className="font-medium">{t('packages.noPackagesEmpty')}</p>
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredPackages.map((pkg) => {
                      const deliverablesCount =
                        pkg.deliverables?.length ?? pkg._count?.deliverables ?? 0;
                      const displayCategory = trCategory(
                        pkg.categoryName || pkg.category?.name
                      );

                      return (
                        <TableRow key={pkg.id} className="hover:bg-muted/30">
                          <TableCell className="font-mono text-xs font-semibold text-primary">
                            {pkg.packageCode}
                          </TableCell>

                          <TableCell>
                            <div className="font-medium text-foreground">{pkg.name}</div>
                            {pkg.notes && (
                              <p className="text-xs text-muted-foreground line-clamp-1">
                                {pkg.notes}
                              </p>
                            )}
                          </TableCell>

                          <TableCell>
                            <Badge variant="outline" className="text-xs font-normal">
                              {displayCategory}
                            </Badge>
                          </TableCell>

                          <TableCell className="text-right font-medium">
                            ₹{Number(pkg.basePrice).toLocaleString('en-IN')}
                          </TableCell>

                          <TableCell className="text-center">
                            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                              {pkg.advancePercentage ?? 25}%
                            </span>
                          </TableCell>

                          <TableCell className="text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPackageForView(pkg);
                                setIsViewDeliverablesOpen(true);
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 transition-colors cursor-pointer"
                              title={t('packages.tooltipViewDeliverables')}
                            >
                              <FileCheck className="h-3 w-3" />
                              <span>{t('packages.inclusionsCount', { count: deliverablesCount })}</span>
                            </button>
                          </TableCell>

                          <TableCell className="text-center">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                                pkg.isActive
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                  : 'bg-muted text-muted-foreground border'
                              }`}
                            >
                              {pkg.isActive ? t('common.status.active') : t('packages.statusInactive')}
                            </span>
                          </TableCell>

                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => {
                                  setSelectedPackageForView(pkg);
                                  setIsViewDeliverablesOpen(true);
                                }}
                                title={t('packages.tooltipViewDeliverables')}
                                className="h-8 w-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                              >
                                <Eye className="h-4 w-4" />
                              </Button>

                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleClone(pkg.id)}
                                title={t('packages.tooltipClonePackage')}
                                className="h-8 w-8 text-purple-600 hover:text-purple-700 hover:bg-purple-50"
                              >
                                <Copy className="h-4 w-4" />
                              </Button>

                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleToggleActive(pkg.id, pkg.isActive)}
                                title={pkg.isActive ? t('packages.tooltipDeactivate') : t('packages.tooltipActivate')}
                                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                              >
                                {pkg.isActive ? (
                                  <PowerOff className="h-4 w-4 text-orange-600" />
                                ) : (
                                  <Power className="h-4 w-4 text-emerald-600" />
                                )}
                              </Button>

                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDeletePackage(pkg.id)}
                                title={t('packages.tooltipDeletePackage')}
                                className="h-8 w-8 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </TabsContent>

        {/* TAB 2: PROMOTIONAL OFFERS */}
        <TabsContent value="offers" className="space-y-4">
          <Card className="border rounded-xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead>{t('packages.colCampaignTitle')}</TableHead>
                    <TableHead>{t('packages.colPrivilegeDiscount')}</TableHead>
                    <TableHead>{t('packages.colValidUntil')}</TableHead>
                    <TableHead className="text-center">{t('quotations.colStatus')}</TableHead>
                    <TableHead className="text-right">{t('common.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredOffers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-12 text-muted-foreground">
                        <Sparkles className="h-8 w-8 mx-auto mb-2 opacity-40 text-emerald-500" />
                        <p className="font-medium">{t('packages.noOffersEmpty')}</p>
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredOffers.map((offer) => {
                      const isExpired = new Date(offer.validUntil) < new Date();
                      const expiryFormatted = new Date(offer.validUntil).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      });

                      const discountBadgeText =
                        offer.discountType === DiscountType.PERCENTAGE
                          ? t('packages.pctOffBadge', { pct: Number(offer.discountValue) })
                          : t('packages.flatOffBadge', {
                              amount: Number(offer.discountValue).toLocaleString('en-IN'),
                            });

                      return (
                        <TableRow key={offer.id} className="hover:bg-muted/30">
                          <TableCell>
                            <div className="font-semibold text-foreground flex items-center gap-2">
                              <span>{offer.title}</span>
                              <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-[10px] font-bold tracking-wider uppercase px-2">
                                {discountBadgeText}
                              </Badge>
                            </div>
                            {offer.description && (
                              <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                                {offer.description}
                              </p>
                            )}
                          </TableCell>

                          <TableCell>
                            <span className="text-sm font-medium text-foreground">
                              {offer.discountType === DiscountType.PERCENTAGE
                                ? t('packages.discountTypePercentage')
                                : t('packages.discountTypeFlat')}
                            </span>
                          </TableCell>

                          <TableCell>
                            <div className="flex items-center gap-1.5 text-xs">
                              <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                              <span className={isExpired ? 'text-rose-600 font-semibold' : 'text-foreground'}>
                                {expiryFormatted}
                              </span>
                              {isExpired && (
                                <Badge variant="destructive" className="text-[10px] py-0 px-1.5">
                                  {t('packages.expiredBadge')}
                                </Badge>
                              )}
                            </div>
                          </TableCell>

                          <TableCell className="text-center">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                                offer.isActive && !isExpired
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                  : 'bg-muted text-muted-foreground border'
                              }`}
                            >
                              {offer.isActive && !isExpired
                                ? t('common.status.active')
                                : t('packages.statusInactive')}
                            </span>
                          </TableCell>

                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              {/* 1-Click WhatsApp Broadcast */}
                              <Button
                                size="sm"
                                onClick={() => handleBroadcastWhatsApp(offer.id, offer.title)}
                                disabled={broadcastingOfferId === offer.id || !offer.isActive || isExpired}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8 px-3 shadow-xs gap-1.5"
                                title={t('packages.broadcastWhatsappBtn')}
                              >
                                {broadcastingOfferId === offer.id ? (
                                  <>
                                    <Clock className="h-3.5 w-3.5 animate-spin" />
                                    <span>{t('packages.dispatchingBtn')}</span>
                                  </>
                                ) : (
                                  <>
                                    <MessageSquare className="h-3.5 w-3.5" />
                                    <span>{t('packages.broadcastWhatsappBtn')}</span>
                                  </>
                                )}
                              </Button>

                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDeleteOffer(offer.id)}
                                title={t('packages.tooltipDeleteCampaign')}
                                className="h-8 w-8 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* -------------------------------------------------- */}
      {/* MODAL 1: ENTERPRISE PACKAGE BUILDER MODAL         */}
      {/* -------------------------------------------------- */}
      <Dialog open={isPackageModalOpen} onOpenChange={setIsPackageModalOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <form onSubmit={handleCreatePackage}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Package className="h-5 w-5 text-primary" />
                <span>{t('packages.modalBuilderTitle')}</span>
              </DialogTitle>
              <DialogDescription>
                {t('packages.modalBuilderDesc')}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              {/* Row 1: Name & Category */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="pkg-name">{t('packages.pkgNameRequired')}</Label>
                  <Input
                    id="pkg-name"
                    placeholder={t('packages.pkgNamePlaceholder')}
                    value={packageName}
                    onChange={(e) => setPackageName(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pkg-category">{t('packages.categoryLabel')}</Label>
                  <Select value={packageCategory} onValueChange={(val) => { if (val) setPackageCategory(val); }}>
                    <SelectTrigger id="pkg-category">
                      <SelectValue placeholder={t('packages.selectCategory')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Wedding">{t('packages.categories.wedding')}</SelectItem>
                      <SelectItem value="Pre-Wedding">{t('packages.categories.preWedding')}</SelectItem>
                      <SelectItem value="Engagement">{t('packages.categories.engagement')}</SelectItem>
                      <SelectItem value="Reception">{t('packages.categories.reception')}</SelectItem>
                      <SelectItem value="Maternity & Baby">{t('packages.categories.maternityBaby')}</SelectItem>
                      <SelectItem value="Corporate & Commercial">{t('packages.categories.corporateCommercial')}</SelectItem>
                      <SelectItem value="Fashion & Editorial">{t('packages.categories.fashionEditorial')}</SelectItem>
                      <SelectItem value="Birthday & Anniversaries">{t('packages.categories.birthdayAnniversary')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Row 2: Base Price & Advance Deposit */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="pkg-price">{t('packages.baseInvestmentRequired')}</Label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-muted-foreground text-sm">₹</span>
                    <Input
                      id="pkg-price"
                      type="number"
                      min="0"
                      step="1000"
                      placeholder="75000"
                      className="pl-7"
                      value={packageBasePrice}
                      onChange={(e) => setPackageBasePrice(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pkg-advance">{t('packages.advanceDepositPct')} *</Label>
                  <div className="relative">
                    <Input
                      id="pkg-advance"
                      type="number"
                      min="0"
                      max="100"
                      placeholder="25"
                      className="pr-8"
                      value={packageAdvancePercent}
                      onChange={(e) => setPackageAdvancePercent(e.target.value)}
                      required
                    />
                    <span className="absolute right-3 top-2.5 text-muted-foreground text-sm">%</span>
                  </div>
                </div>
              </div>

              {/* Row 3: Notes / Special Instructions */}
              <div className="space-y-1.5">
                <Label htmlFor="pkg-notes">{t('common.notes')}</Label>
                <Textarea
                  id="pkg-notes"
                  placeholder={t('packages.packageNotesPlaceholder')}
                  rows={2}
                  value={packageNotes}
                  onChange={(e) => setPackageNotes(e.target.value)}
                />
              </div>

              {/* DELIVERABLES REPEATER */}
              <div className="border rounded-lg p-4 bg-muted/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                      <Layers className="h-4 w-4 text-primary" />
                      <span>{t('packages.deliverablesQuantitiesLabel')}</span>
                    </h4>
                    <p className="text-xs text-muted-foreground">
                      {t('packages.deliverablesHint')}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleApplyPresetDeliverables}
                      className="text-xs h-7"
                    >
                      {t('packages.useStudioPreset')}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleAddDeliverableRow}
                      className="text-xs h-7"
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" />
                      {t('packages.addRowBtn')}
                    </Button>
                  </div>
                </div>

                <div className="space-y-2 mt-2">
                  {deliverables.map((item, index) => (
                    <div
                      key={index}
                      className="flex items-center gap-2 bg-background p-2 rounded-md border"
                    >
                      <span className="text-xs font-mono text-muted-foreground w-6 text-center">
                        {index + 1}.
                      </span>

                      <Input
                        placeholder={t('packages.itemTitlePlaceholder')}
                        value={item.itemName}
                        onChange={(e) =>
                          handleUpdateDeliverable(index, 'itemName', e.target.value)
                        }
                        className="flex-1 text-sm h-8"
                        required
                      />

                      <div className="w-24">
                        <Input
                          type="number"
                          min="1"
                          placeholder={t('quotations.colQty')}
                          value={item.quantity}
                          onChange={(e) =>
                            handleUpdateDeliverable(
                              index,
                              'quantity',
                              parseInt(e.target.value) || 1
                            )
                          }
                          className="text-sm h-8 text-center"
                          title={t('packages.colQuantity')}
                          required
                        />
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveDeliverableRow(index)}
                        disabled={deliverables.length <= 1}
                        className="h-8 w-8 text-rose-500 hover:text-rose-700 hover:bg-rose-50"
                        title={t('common.delete')}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsPackageModalOpen(false)}
                disabled={isSubmittingPackage}
              >
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={isSubmittingPackage}>
                {isSubmittingPackage ? t('packages.savingPackageBtn') : t('packages.saveMasterPackageBtn')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* -------------------------------------------------- */}
      {/* MODAL 2: VIEW DELIVERABLES BREAKDOWN               */}
      {/* -------------------------------------------------- */}
      <Dialog open={isViewDeliverablesOpen} onOpenChange={setIsViewDeliverablesOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <FileCheck className="h-5 w-5 text-amber-600" />
              <span>{selectedPackageForView?.name}</span>
            </DialogTitle>
            <DialogDescription>
              {t('packages.deliverablesModalDesc', {
                code: selectedPackageForView?.packageCode || '',
                amount: `₹${Number(selectedPackageForView?.basePrice || 0).toLocaleString('en-IN')}`,
                pct: selectedPackageForView?.advancePercentage ?? 25,
              })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-3">
            <div className="flex justify-between items-center bg-muted/40 p-3 rounded-lg text-sm">
              <div>
                <span className="text-xs text-muted-foreground block">{t('packages.colBaseInvestment')}</span>
                <span className="font-semibold text-foreground">
                  ₹{Number(selectedPackageForView?.basePrice || 0).toLocaleString('en-IN')}
                </span>
              </div>
              <div>
                <span className="text-xs text-muted-foreground block">{t('packages.advanceBookingLabel')}</span>
                <span className="font-semibold text-blue-600">
                  {selectedPackageForView?.advancePercentage ?? 25}%
                </span>
              </div>
              <div>
                <span className="text-xs text-muted-foreground block">{t('packages.categoryLabel')}</span>
                <span className="font-semibold text-foreground">
                  {trCategory(
                    selectedPackageForView?.categoryName ||
                      selectedPackageForView?.category?.name
                  )}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <h5 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {t('packages.deliverableCountTitle', {
                  count: selectedPackageForView?.deliverables?.length || 0,
                })}
              </h5>
              {(!selectedPackageForView?.deliverables ||
                selectedPackageForView.deliverables.length === 0) ? (
                <p className="text-xs text-muted-foreground italic py-3 text-center">
                  {t('packages.noDeliverablesDefined')}
                </p>
              ) : (
                <ul className="divide-y border rounded-md">
                  {selectedPackageForView.deliverables.map((del, i) => (
                    <li
                      key={del.id || i}
                      className="flex items-center justify-between p-2.5 text-sm"
                    >
                      <span className="text-foreground">{del.itemName}</span>
                      <Badge variant="secondary" className="font-mono text-xs">
                        {t('packages.qtyLabel')} {del.quantity}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {selectedPackageForView?.notes && (
              <div className="text-xs text-muted-foreground bg-muted/20 p-2.5 rounded-md">
                <span className="font-semibold block mb-0.5 text-foreground">{t('packages.termsNotesLabel')}</span>
                {selectedPackageForView.notes}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsViewDeliverablesOpen(false)}
            >
              {t('common.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* -------------------------------------------------- */}
      {/* MODAL 3: CREATE PROMOTIONAL OFFER CAMPAIGN        */}
      {/* -------------------------------------------------- */}
      <Dialog open={isOfferModalOpen} onOpenChange={setIsOfferModalOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleCreateOffer}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-emerald-600" />
                <span>{t('packages.offerModalTitle')}</span>
              </DialogTitle>
              <DialogDescription>
                {t('packages.offerModalDesc')}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-3">
              <div className="space-y-1.5">
                <Label htmlFor="offer-title">{t('packages.offerTitleRequired')}</Label>
                <Input
                  id="offer-title"
                  placeholder={t('packages.offerTitlePlaceholder')}
                  value={offerTitle}
                  onChange={(e) => setOfferTitle(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="offer-type">{t('packages.discountTypeLabel')} *</Label>
                  <Select
                    value={offerDiscountType}
                    onValueChange={(val) => { if (val) setOfferDiscountType(val as DiscountType); }}
                  >
                    <SelectTrigger id="offer-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={DiscountType.PERCENTAGE}>{t('packages.discountTypePercentage')} (%)</SelectItem>
                      <SelectItem value={DiscountType.FLAT}>{t('packages.discountTypeFlat')} (₹)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="offer-val">{t('packages.discountValueRequired')}</Label>
                  <div className="relative">
                    <Input
                      id="offer-val"
                      type="number"
                      min="1"
                      placeholder={offerDiscountType === DiscountType.PERCENTAGE ? '15' : '10000'}
                      value={offerDiscountValue}
                      onChange={(e) => setOfferDiscountValue(e.target.value)}
                      className={offerDiscountType === DiscountType.PERCENTAGE ? 'pr-8' : 'pl-7'}
                      required
                    />
                    {offerDiscountType === DiscountType.PERCENTAGE ? (
                      <span className="absolute right-3 top-2.5 text-muted-foreground text-sm">%</span>
                    ) : (
                      <span className="absolute left-3 top-2.5 text-muted-foreground text-sm">₹</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="offer-expiry">{t('packages.validUntilOptional')} *</Label>
                <Input
                  id="offer-expiry"
                  type="date"
                  value={offerValidUntil}
                  onChange={(e) => setOfferValidUntil(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="offer-desc">{t('common.notes')}</Label>
                <Textarea
                  id="offer-desc"
                  placeholder={t('packages.offerDescPlaceholder')}
                  rows={3}
                  value={offerDescription}
                  onChange={(e) => setOfferDescription(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsOfferModalOpen(false)}
                disabled={isSubmittingOffer}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={isSubmittingOffer}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {isSubmittingOffer ? t('packages.launchingBtn') : t('packages.launchCampaignBtn')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* -------------------------------------------------- */}
      {/* MODAL 4: WHATSAPP BROADCAST SUMMARY               */}
      {/* -------------------------------------------------- */}
      <Dialog open={isBroadcastModalOpen} onOpenChange={setIsBroadcastModalOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <MessageSquare className="h-5 w-5" />
              <span>{t('packages.dispatchModalTitle')}</span>
            </DialogTitle>
            <DialogDescription>
              {t('packages.campaignPrefix')} &quot;{broadcastResult?.offerTitle}&quot;
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3">
            {/* Stats Cards */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-muted/40 p-3 rounded-lg text-center">
                <span className="text-xs text-muted-foreground block">{t('packages.eligibleClientsLabel')}</span>
                <span className="text-xl font-bold text-foreground">
                  {broadcastResult?.totalEligible ?? 0}
                </span>
              </div>
              <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-3 rounded-lg text-center">
                <span className="text-xs text-emerald-700 dark:text-emerald-300 block">
                  {t('packages.dispatchedContactsLabel')}
                </span>
                <span className="text-xl font-bold text-emerald-700 dark:text-emerald-300">
                  {broadcastResult?.dispatchedCount ?? 0}
                </span>
              </div>
              <div className="bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 p-3 rounded-lg text-center">
                <span className="text-xs text-blue-700 dark:text-blue-300 block">{t('packages.gatewayLabel')}</span>
                <span className="text-xs font-semibold text-blue-700 dark:text-blue-300 block mt-1">
                  {broadcastResult?.integrationConnected
                    ? t('packages.apiConnectedBadge')
                    : t('packages.directLinkModeBadge')}
                </span>
              </div>
            </div>

            {/* Recipient list with direct 1-click open */}
            <div className="space-y-2">
              <h5 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {t('packages.clientBroadcastLinksTitle')} ({broadcastResult?.recipients.length || 0})
              </h5>

              {(!broadcastResult?.recipients || broadcastResult.recipients.length === 0) ? (
                <div className="text-xs text-muted-foreground bg-muted/20 p-4 rounded-md text-center">
                  {t('packages.noBroadcastLinks')}
                </div>
              ) : (
                <div className="max-h-60 overflow-y-auto border rounded-md divide-y">
                  {broadcastResult.recipients.map((rec) => (
                    <div
                      key={rec.customerId}
                      className="flex items-center justify-between p-2.5 text-sm hover:bg-muted/30"
                    >
                      <div>
                        <span className="font-medium text-foreground block">
                          {rec.customerName}
                        </span>
                        <span className="text-xs text-muted-foreground font-mono">
                          +{rec.phone}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className={
                            rec.status === 'DISPATCHED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-300 text-[10px]'
                              : 'bg-amber-50 text-amber-700 border-amber-300 text-[10px]'
                          }
                        >
                          {rec.status}
                        </Badge>

                        <a
                          href={rec.directWhatsAppUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-medium transition-colors"
                        >
                          <span>{t('packages.openChatBtn')}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsBroadcastModalOpen(false)}
            >
              {t('common.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
