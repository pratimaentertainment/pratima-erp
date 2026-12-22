import { prisma } from '@/lib/prisma';
import {
  Prisma,
  InvoiceStatus,
  EntryType,
  VoucherType,
  AccountType,
  PaymentMethod,
  PaymentStatus,
} from '@prisma/client';
import { auth } from '@/auth';
import { getActiveContext } from '@/lib/context';
import { NumberSeriesService } from '@/services/number-series.service';
import { AccountingService } from '@/services/accounting.service';
import { AccountingSyncService } from '@/services/accounting-sync.service';
import { serializePrisma } from '@/lib/serialize';
import { calculateDocumentPricing } from '@/lib/finance/pricing-calculator';

export class InvoiceService {
  private static async validateSession() {
    const session = await auth();
    const user = session?.user as any;
    if (!user?.tenantId) throw new Error('Unauthorized');

    const context = await getActiveContext();
    return {
      tenantId: user.tenantId as string,
      userId: user.id as string,
      branchId: (context?.activeBranch?.id as string) || user.branchId,
    };
  }

  /**
   * Auto-generates an official Invoice from an accepted/approved quotation.
   * Copies quotation revision items to invoice line items and calculates totals atomically.
   */
  static async generateInvoiceFromQuotation(
    quotationId: string,
    explicitTenantId?: string,
    explicitBranchId?: string,
    explicitUserId?: string
  ) {
    let tenantId = explicitTenantId;
    let userId = explicitUserId;
    let branchId = explicitBranchId;

    if (!tenantId) {
      const session = await this.validateSession();
      tenantId = session.tenantId;
      userId = userId || session.userId;
      branchId = branchId || session.branchId;
    }

    return await prisma.$transaction(async (tx) => {
      // 1. Fetch quotation with lead, customer, and latest revisions
      const quotation = await tx.quotation.findFirst({
        where: { id: quotationId, lead: { tenantId } },
        include: {
          lead: {
            include: {
              customer: {
                include: {
                  state: true,
                },
              },
              inquiry: true,
            },
          },
          quotationRevisions: {
            orderBy: { revisionNumber: 'desc' },
            take: 1,
            include: {
              items: true,
            },
          },
          invoice: true,
        },
      });

      if (!quotation) {
        throw new Error('Quotation not found');
      }

      // Check for existing invoice (idempotent)
      if (quotation.invoice) {
        return serializePrisma(quotation.invoice);
      }

      const lead = quotation.lead;
      if (!lead) {
        throw new Error('Associated lead not found for this quotation');
      }

      const customer = lead.customer;
      if (!customer) {
        throw new Error('Customer record not found for this quotation lineage');
      }

      // 2. Fetch Tenant and Branch to verify GST registration and Place of Supply
      const tenant = await tx.tenant.findUnique({
        where: { id: tenantId },
      });

      const effectiveBranchId = branchId || lead.branchId;
      const branch = effectiveBranchId
        ? await tx.branch.findFirst({
            where: { id: effectiveBranchId, tenantId },
          })
        : null;

      const isGstRegistered = Boolean(tenant?.isGstRegistered);

      // Place of supply and state determination
      const customerStateName = (customer.state?.name || '').trim();
      const customerStateCode = customer.stateCode || customer.state?.code || '';
      const supplierState = (branch?.state || tenant?.state || 'Maharashtra').trim().toLowerCase();
      const customerState = customerStateName.toLowerCase();
      const isInterState = isGstRegistered && Boolean(customerState && customerState !== supplierState);

      const placeOfSupply = customerStateCode
        ? `${customerStateCode}-${customerStateName || supplierState}`
        : (customerStateName || branch?.state || '27-Maharashtra');

      const customerGstin = customer.gstin || null;
      const customerTradeName = customer.companyName || `${customer.firstName} ${customer.lastName || ''}`.trim();

      // 3. Line Items & GST Calculation (SAC 998382 for photography)
      const latestRev = quotation.quotationRevisions[0];
      const items = latestRev?.items || [];
      const isLumpSum = (latestRev?.pricingMode || quotation.pricingMode) === 'LUMP_SUM';

      let subtotal = latestRev?.subtotal ?? quotation.totalAmount;
      let discountAmount = latestRev?.discountAmount ?? new Prisma.Decimal(0);
      let totalCgst = new Prisma.Decimal(0);
      let totalSgst = new Prisma.Decimal(0);
      let totalIgst = new Prisma.Decimal(0);
      let invoiceTaxAmount = new Prisma.Decimal(0);
      let grandTotal = subtotal.minus(discountAmount);
      let preparedItems: Array<Record<string, any>> = [];

      if (isLumpSum) {
        const lumpBase =
          latestRev?.lumpSumAmount != null
            ? Number(latestRev.lumpSumAmount)
            : Number(latestRev?.grandTotal ?? quotation.totalAmount ?? 0);
        const existingTaxNum = Number(latestRev?.taxAmount ?? 0);
        const existingDiscNum = Number(latestRev?.discountAmount ?? 0);
        const effectiveTaxRate = isGstRegistered
          ? lumpBase > 0 && existingTaxNum > 0
            ? Number(((existingTaxNum * 100) / Math.max(1, lumpBase - existingDiscNum)).toFixed(2))
            : 18.0
          : 0;

        const computed = calculateDocumentPricing({
          mode: 'LUMP_SUM',
          items: items.map((it) => ({
            quantity: it.quantity || 1,
            unitPrice: 0,
            isBillable: it.lineItemType !== 'INFORMATION',
          })),
          lumpSumAmount: lumpBase,
          discountType: latestRev?.discountType || 'NONE',
          discountValue: latestRev?.discountValue ? Number(latestRev.discountValue) : 0,
          taxRate: effectiveTaxRate,
          isInterState,
          roundToNearestInt: true,
        });

        subtotal = new Prisma.Decimal(computed.subtotal);
        discountAmount = new Prisma.Decimal(computed.discountAmount);
        totalCgst = new Prisma.Decimal(computed.cgstAmount);
        totalSgst = new Prisma.Decimal(computed.sgstAmount);
        totalIgst = new Prisma.Decimal(computed.igstAmount);
        invoiceTaxAmount = new Prisma.Decimal(computed.taxAmount);
        grandTotal = new Prisma.Decimal(computed.grandTotal);

        preparedItems = items.map((item) => ({
          tenantId,
          itemType: item.lineItemType,
          name: item.itemName,
          description: item.description,
          sacCode: '998382',
          quantity: item.quantity || 1,
          unitPrice: new Prisma.Decimal(0),
          gstRate: new Prisma.Decimal(0),
          cgstRate: new Prisma.Decimal(0),
          cgstAmount: new Prisma.Decimal(0),
          sgstRate: new Prisma.Decimal(0),
          sgstAmount: new Prisma.Decimal(0),
          igstRate: new Prisma.Decimal(0),
          igstAmount: new Prisma.Decimal(0),
          taxAmount: new Prisma.Decimal(0),
          discountAmount: new Prisma.Decimal(0),
          totalPrice: new Prisma.Decimal(0),
        }));
      } else {
        preparedItems = items.map((item) => {
          const sacCode = '998382';
          const itemQty = item.quantity || 1;
          const unitPriceDec = item.unitPrice;
          const discDec = item.calculatedDiscountAmount ?? new Prisma.Decimal(0);
          const baseLineTotal = unitPriceDec.mul(itemQty).minus(discDec);

          let gstRate = new Prisma.Decimal(0);
          let cgstRate = new Prisma.Decimal(0);
          let cgstAmount = new Prisma.Decimal(0);
          let sgstRate = new Prisma.Decimal(0);
          let sgstAmount = new Prisma.Decimal(0);
          let igstRate = new Prisma.Decimal(0);
          let igstAmount = new Prisma.Decimal(0);
          let lineTax = new Prisma.Decimal(0);

          if (isGstRegistered) {
            const standardGst = 18.0;
            gstRate = new Prisma.Decimal(standardGst);

            if (isInterState) {
              igstRate = gstRate;
              igstAmount = item.calculatedTaxAmount && !item.calculatedTaxAmount.isZero()
                ? item.calculatedTaxAmount
                : baseLineTotal.mul(0.18).toDecimalPlaces(2);
              lineTax = igstAmount;
              totalIgst = totalIgst.plus(igstAmount);
            } else {
              cgstRate = new Prisma.Decimal(standardGst / 2);
              sgstRate = new Prisma.Decimal(standardGst / 2);
              const halfTax = item.calculatedTaxAmount && !item.calculatedTaxAmount.isZero()
                ? item.calculatedTaxAmount.div(2).toDecimalPlaces(2)
                : baseLineTotal.mul(0.09).toDecimalPlaces(2);
              cgstAmount = halfTax;
              sgstAmount = halfTax;
              lineTax = cgstAmount.plus(sgstAmount);
              totalCgst = totalCgst.plus(cgstAmount);
              totalSgst = totalSgst.plus(sgstAmount);
            }
          }

          const lineTotal = baseLineTotal.plus(lineTax);

          return {
            tenantId,
            itemType: item.lineItemType,
            name: item.itemName,
            description: item.description,
            sacCode,
            quantity: itemQty,
            unitPrice: unitPriceDec,
            gstRate,
            cgstRate,
            cgstAmount,
            sgstRate,
            sgstAmount,
            igstRate,
            igstAmount,
            taxAmount: lineTax,
            discountAmount: discDec,
            totalPrice: lineTotal,
          };
        });

        invoiceTaxAmount = isGstRegistered
          ? totalCgst.plus(totalSgst).plus(totalIgst)
          : new Prisma.Decimal(0);
        grandTotal = subtotal.minus(discountAmount).plus(invoiceTaxAmount);
      }

      // 4. Generate sequential Invoice Number
      const invoiceNumber = await NumberSeriesService.getNextNumber(tx, tenantId, 'INVOICE');

      // Due date: default 14 days from issueDate or quotation validUntil
      const issueDate = new Date();
      const dueDate = quotation.validUntil || new Date(issueDate.getTime() + 14 * 24 * 60 * 60 * 1000);

      // 5. Create Invoice Record
      const invoice = await tx.invoice.create({
        data: {
          tenantId,
          branchId: effectiveBranchId,
          customerId: customer.id,
          leadId: lead.id,
          quotationId: quotation.id,
          invoiceNumber,
          status: InvoiceStatus.UNPAID,
          subtotal,
          taxAmount: invoiceTaxAmount,
          discountAmount,
          grandTotal,
          paidAmount: new Prisma.Decimal(0),
          balanceDue: grandTotal,
          placeOfSupply,
          isInterState,
          cgstAmount: totalCgst,
          sgstAmount: totalSgst,
          igstAmount: totalIgst,
          customerGstin,
          customerTradeName,
          issueDate,
          dueDate,
          notes: isGstRegistered
            ? `Auto-generated from quotation ${quotation.id.slice(0, 8)}`
            : `Bill of Supply - Unregistered under GST. Auto-generated from quotation ${quotation.id.slice(0, 8)}`,
          createdById: userId,
          items: {
            create: preparedItems as Prisma.InvoiceItemUncheckedCreateWithoutInvoiceInput[],
          },
        },
        include: {
          items: true,
          customer: true,
          lead: true,
          quotation: true,
        },
      });

      // 6. CRUCIAL DOUBLE-ENTRY MERCANTILE ACCRUAL VOUCHER (Idempotent, Integer-Paise Exact)
      await AccountingSyncService.syncInvoiceRevenueToAccounts({
        invoiceId: invoice.id,
        tenantId,
        userId,
        tx,
      });

      // 7. ADVANCE RECONCILIATION: Query for existing advance credits (2030) linked to this booking/lead
      const existingBooking = await tx.eventBooking.findFirst({
        where: {
          tenantId,
          deletedAt: null,
          OR: [
            { quotationId: quotation.id },
            ...(lead ? [{ leadId: lead.id }] : []),
          ],
        },
      });

      let totalAdvanceAvailable = new Prisma.Decimal(0);
      let advanceRefVoucher = '';

      if (existingBooking) {
        const advVoucher = await tx.financialVoucher.findFirst({
          where: {
            tenantId,
            referenceId: `BKG-ADV-${existingBooking.id}`,
            isVoided: false,
            deletedAt: null,
          },
          include: { entries: true },
        });

        if (advVoucher) {
          const creditEntry = advVoucher.entries.find((e) => e.type === EntryType.CREDIT);
          if (creditEntry) {
            totalAdvanceAvailable = totalAdvanceAvailable.plus(creditEntry.amount);
            advanceRefVoucher = advVoucher.voucherNumber;
          }
        }
      }

      // Check if lead had an advance voucher if booking did not
      if (totalAdvanceAvailable.isZero() && lead) {
        const leadAdvVoucher = await tx.financialVoucher.findFirst({
          where: {
            tenantId,
            referenceId: `LEAD-ADV-${lead.id}`,
            isVoided: false,
            deletedAt: null,
          },
          include: { entries: true },
        });

        if (leadAdvVoucher) {
          const creditEntry = leadAdvVoucher.entries.find((e) => e.type === EntryType.CREDIT);
          if (creditEntry) {
            totalAdvanceAvailable = totalAdvanceAvailable.plus(creditEntry.amount);
            advanceRefVoucher = leadAdvVoucher.voucherNumber;
          }
        }
      }

      let reconciledAmount = new Prisma.Decimal(0);
      let finalInvoice = invoice;

      if (totalAdvanceAvailable.greaterThan(0)) {
        reconciledAmount = Prisma.Decimal.min(totalAdvanceAvailable, grandTotal);

        if (reconciledAmount.greaterThan(0)) {
          // Resolve AR (1100) and Advance account (2030)
          const [arAccount, advanceAccount] = await Promise.all([
            AccountingSyncService.getOrCreateTargetAccount(
              tenantId,
              { code: '1100', preferredNameKeyword: 'Accounts Receivable' },
              AccountType.ASSET,
              tx
            ),
            AccountingSyncService.getOrCreateTargetAccount(
              tenantId,
              { code: '2030', preferredNameKeyword: 'Client Booking Advances' },
              AccountType.LIABILITY,
              tx
            ),
          ]);

          // Post Reconciliation Journal: DEBIT Advance (2030), CREDIT AR (1100)
          await AccountingService.createVoucher({
            tenantId,
            userId,
            type: VoucherType.JOURNAL,
            date: new Date(),
            referenceId: `ADV-REC-${invoice.id}`,
            narration: `Advance Reconciliation for Invoice #${invoiceNumber}: Setting off ₹${reconciledAmount.toString()} from Client Booking Advances against Accounts Receivable.`,
            entries: [
              {
                accountId: advanceAccount.id,
                type: EntryType.DEBIT,
                amount: Number(reconciledAmount.toFixed(2)),
              },
              {
                accountId: arAccount.id,
                type: EntryType.CREDIT,
                amount: Number(reconciledAmount.toFixed(2)),
              },
            ],
            tx,
          });

          // Update Invoice balances and status
          const updatedPaid = reconciledAmount;
          const updatedBalance = grandTotal.minus(reconciledAmount);
          const updatedStatus = updatedBalance.lessThanOrEqualTo(0)
            ? InvoiceStatus.PAID
            : InvoiceStatus.PARTIALLY_PAID;

          finalInvoice = await tx.invoice.update({
            where: { id: invoice.id },
            data: {
              paidAmount: updatedPaid,
              balanceDue: updatedBalance.lessThan(0) ? new Prisma.Decimal(0) : updatedBalance,
              status: updatedStatus,
            },
            include: {
              items: true,
              customer: true,
              lead: true,
              quotation: true,
              payments: true,
            },
          });

          // Create an applied payment receipt record for audit
          const advanceReceiptNum = await NumberSeriesService.getNextNumber(tx, tenantId, 'PAYMENT');
          await tx.payment.create({
            data: {
              tenantId,
              branchId: effectiveBranchId,
              invoiceId: invoice.id,
              customerId: customer.id,
              receiptNumber: advanceReceiptNum,
              amount: reconciledAmount,
              paymentMethod: PaymentMethod.BANK_TRANSFER,
              paymentDate: new Date(),
              status: PaymentStatus.SUCCESS,
              notes: `Advance deposit of ₹${reconciledAmount.toString()} reconciled against invoice #${invoiceNumber} (Ref Voucher: ${advanceRefVoucher || 'BKG-ADV'}).`,
              createdById: userId,
            },
          });

          // Link booking to invoice
          if (existingBooking) {
            await tx.eventBooking.update({
              where: { id: existingBooking.id },
              data: {
                invoiceId: invoice.id,
              },
            });
          }
        }
      }

      // 8. Log Activity Timeline
      await tx.activityTimeline.create({
        data: {
          tenantId,
          entityType: 'LEAD',
          entityId: lead.id,
          action: 'INVOICE_GENERATED',
          notes: `Invoice ${invoiceNumber} created with Grand Total: ₹${grandTotal.toString()} (${
            isGstRegistered ? (isInterState ? 'IGST 18%' : 'CGST 9% + SGST 9%') : 'Bill of Supply'
          }).${reconciledAmount.greaterThan(0) ? ` Advance deposit of ₹${reconciledAmount.toString()} set-off.` : ''}`,
          createdById: userId,
        },
      });

      return serializePrisma(finalInvoice);
    });
  }

  static async findById(id: string) {
    const { tenantId } = await this.validateSession();
    const invoice = await prisma.invoice.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        items: true,
        payments: {
          orderBy: { paymentDate: 'desc' },
        },
        customer: true,
        lead: true,
        quotation: true,
        eventBookings: true,
      },
    });

    if (!invoice) return null;
    return serializePrisma(invoice);
  }

  static async findAll(filters?: any, pagination?: { take?: number; skip?: number }) {
    const { tenantId, branchId } = await this.validateSession();
    const take = pagination?.take ?? 50;
    const skip = pagination?.skip ?? 0;

    const invoices = await prisma.invoice.findMany({
      where: {
        tenantId,
        ...(branchId ? { branchId } : {}),
        deletedAt: null,
        ...filters,
      },
      include: {
        customer: true,
        payments: true,
        lead: true,
      },
      orderBy: { createdAt: 'desc' },
      take,
      skip,
    });

    return serializePrisma(invoices);
  }

  /**
   * Enterprise paginated invoices retrieval with strict take/skip memory guards.
   */
  static async getInvoices(params?: {
    page?: number;
    pageSize?: number;
    filters?: any;
  }) {
    const { tenantId, branchId } = await this.validateSession();
    const page = Math.max(1, params?.page || 1);
    const take = Math.min(Math.max(1, params?.pageSize || 50), 100);
    const skip = (page - 1) * take;

    const where = {
      tenantId,
      ...(branchId ? { branchId } : {}),
      deletedAt: null,
      ...(params?.filters || {}),
    };

    const [invoices, totalCount] = await Promise.all([
      prisma.invoice.findMany({
        where,
        include: {
          customer: true,
          payments: {
            where: { deletedAt: null },
            orderBy: { paymentDate: 'desc' },
          },
          lead: true,
          quotation: true,
        },
        orderBy: { createdAt: 'desc' },
        take,
        skip,
      }),
      prisma.invoice.count({ where }),
    ]);

    return {
      invoices: serializePrisma(invoices),
      totalCount,
      page,
      pageSize: take,
      totalPages: Math.ceil(totalCount / take),
    };
  }

  static async findByLeadId(leadId: string) {
    const { tenantId } = await this.validateSession();
    const invoices = await prisma.invoice.findMany({
      where: {
        OR: [
          { leadId },
          { quotation: { leadId } },
        ],
        tenantId,
        deletedAt: null,
      },
      include: {
        items: true,
        payments: {
          where: { deletedAt: null },
          orderBy: { paymentDate: 'desc' },
        },
        quotation: true,
        customer: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return serializePrisma(invoices);
  }

  static async getRecentInvoices(limit: number = 5) {
    const { tenantId } = await this.validateSession();
    const invoices = await prisma.invoice.findMany({
      where: {
        tenantId,
        deletedAt: null,
      },
      include: {
        customer: true,
        payments: {
          orderBy: { paymentDate: 'desc' },
        },
        lead: true,
        quotation: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return serializePrisma(invoices);
  }
}
