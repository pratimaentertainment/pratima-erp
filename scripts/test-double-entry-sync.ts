import assert from 'node:assert/strict';
import { EntryType } from '@prisma/client';
import { buildInvoiceRevenueJournalPlan } from '../src/lib/finance/double-entry';
import { evaluateDoubleEntryReconciliation } from '../src/lib/finance/reconciliation';
import {
  canAccessSensitiveBankDetails,
  maskBankAccountNumber,
  maskUpiId,
  sanitizeFreelancerBankFields,
} from '../src/lib/finance/bank-rbac';
import { toPaise } from '../src/lib/finance/pricing-calculator';

function runTests() {
  let passed = 0;

  // 1. ITEMIZED invoice with GST splits balances to exact 0 paise
  {
    const plan = buildInvoiceRevenueJournalPlan({
      id: 'inv-itemized-1',
      invoiceNumber: 'INV-0001',
      status: 'UNPAID',
      grandTotal: 118000,
      taxAmount: 18000,
      cgstAmount: 9000,
      sgstAmount: 9000,
      igstAmount: 0,
    });
    assert.equal(plan.action, 'POST');
    if (plan.action === 'POST') {
      assert.equal(plan.referenceId, 'INV-inv-itemized-1');
      assert.equal(plan.grandTotalPaise, 11800000);
      assert.equal(plan.taxableRevenuePaise, 10000000);
      assert.equal(plan.totalTaxPaise, 1800000);

      const debit = plan.legs
        .filter((l) => l.entryType === EntryType.DEBIT)
        .reduce((s, l) => s + l.amountPaise, 0);
      const credit = plan.legs
        .filter((l) => l.entryType === EntryType.CREDIT)
        .reduce((s, l) => s + l.amountPaise, 0);
      assert.equal(debit, credit);
      assert.equal(plan.legs.find((l) => l.role === 'REVENUE')?.amount, 100000);
      assert.equal(plan.legs.find((l) => l.role === 'CGST')?.amount, 9000);
      assert.equal(plan.legs.find((l) => l.role === 'SGST')?.amount, 9000);
    }
    passed += 1;
  }

  // 2. LUMP_SUM invoice ignores line items & recognizes ONLY authoritative grandTotal - taxAmount (₹5,000)
  {
    const plan = buildInvoiceRevenueJournalPlan({
      id: 'inv-lumpsum-5k',
      invoiceNumber: 'INV-0002',
      status: 'PAID',
      grandTotal: 5000,
      taxAmount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
    });
    assert.equal(plan.action, 'POST');
    if (plan.action === 'POST') {
      assert.equal(plan.taxableRevenuePaise, toPaise(5000));
      assert.equal(plan.legs.length, 2);
      assert.equal(plan.legs[0].amount, 5000);
      assert.equal(plan.legs[1].amount, 5000);
    }

    const draftSkip = buildInvoiceRevenueJournalPlan({
      id: 'inv-draft',
      invoiceNumber: 'INV-0003',
      status: 'DRAFT',
      grandTotal: 25000,
    });
    assert.equal(draftSkip.action, 'SKIP');

    const cancelledSkip = buildInvoiceRevenueJournalPlan({
      id: 'inv-cancelled',
      invoiceNumber: 'INV-0004',
      status: 'CANCELLED',
      grandTotal: 25000,
    });
    assert.equal(cancelledSkip.action, 'SKIP');
    passed += 1;
  }

  // 3. End-to-End Advance + Invoice REVENUE + Receipt settlement recognizes Revenue ONLY ONCE
  {
    const revenuePlan = buildInvoiceRevenueJournalPlan({
      id: 'inv-e2e',
      invoiceNumber: 'INV-0010',
      status: 'PARTIALLY_PAID',
      grandTotal: 100000,
      taxAmount: 0,
    });
    assert.equal(revenuePlan.action, 'POST');
    if (revenuePlan.action === 'POST') {
      // Simulates Invoice REVENUE (DR AR 1L, CR Rev 1L) + Receipt (DR Bank 20k, CR AR 20k)
      const recon = evaluateDoubleEntryReconciliation({
        vouchers: [
          {
            id: 'v1',
            voucherNumber: 'JRN-0001',
            type: 'JOURNAL',
            referenceId: revenuePlan.referenceId,
            entries: [
              { type: 'DEBIT', amount: 100000 },
              { type: 'CREDIT', amount: 100000 },
            ],
          },
          {
            id: 'v2',
            voucherNumber: 'REC-0001',
            type: 'RECEIPT',
            referenceId: 'PMT-pmt-1',
            entries: [
              { type: 'DEBIT', amount: 20000 },
              { type: 'CREDIT', amount: 20000 },
            ],
          },
        ],
        invoices: [
          { id: 'inv-e2e', invoiceNumber: 'INV-0010', status: 'PARTIALLY_PAID', grandTotal: 100000 },
        ],
        payments: [
          {
            id: 'pmt-1',
            receiptNumber: 'RCPT-0001',
            invoiceId: 'inv-e2e',
            status: 'SUCCESS',
            amount: 20000,
          },
        ],
        assignments: [],
      });

      assert.equal(recon.isHealthy, true);
      assert.equal(recon.trialBalance.isBalanced, true);
      assert.equal(recon.trialBalance.differencePaise, 0);
      assert.equal(recon.counts.invoicesMissingRevenueVoucher, 0);
      assert.equal(recon.counts.paymentsMissingReceiptVoucher, 0);
    }
    passed += 1;
  }

  // 4. Reconciliation catches unbalanced voucher, duplicate ref, missing invoice/payment/payout vouchers
  {
    const broken = evaluateDoubleEntryReconciliation({
      vouchers: [
        {
          id: 'v-bad',
          voucherNumber: 'JRN-BAD',
          type: 'JOURNAL',
          referenceId: 'DUP-REF',
          entries: [
            { type: 'DEBIT', amount: 5000 },
            { type: 'CREDIT', amount: 4500 },
          ],
        },
        {
          id: 'v-dup',
          voucherNumber: 'JRN-DUP',
          type: 'JOURNAL',
          referenceId: 'DUP-REF',
          entries: [
            { type: 'DEBIT', amount: 1000 },
            { type: 'CREDIT', amount: 1000 },
          ],
        },
      ],
      invoices: [
        { id: 'inv-missing', invoiceNumber: 'INV-9001', status: 'UNPAID', grandTotal: 45000 },
      ],
      payments: [
        { id: 'pmt-missing', receiptNumber: 'RCPT-9001', status: 'SUCCESS', amount: 15000 },
      ],
      assignments: [
        {
          id: 'asg-missing',
          kind: 'STAFF',
          payoutStatus: 'ELIGIBLE_FOR_PAYMENT',
          amount: 4000,
          voucherId: null,
        },
      ],
    });

    assert.equal(broken.isHealthy, false);
    assert.equal(broken.trialBalance.isBalanced, false);
    assert.equal(broken.trialBalance.differencePaise, 50000);
    assert.equal(broken.counts.unbalancedVouchers, 1);
    assert.equal(broken.counts.duplicateReferenceKeys, 1);
    assert.equal(broken.counts.invoicesMissingRevenueVoucher, 1);
    assert.equal(broken.counts.paymentsMissingReceiptVoucher, 1);
    assert.equal(broken.counts.assignmentsMissingAccrualVoucher, 1);
    passed += 1;
  }

  // 5. Freelancer Bank/UPI RBAC masking for Coordinator vs Owner/Finance
  {
    assert.equal(canAccessSensitiveBankDetails({ roleNames: ['STUDIO_OWNER'] }), true);
    assert.equal(canAccessSensitiveBankDetails({ roleNames: ['ACCOUNTANT'] }), true);
    assert.equal(canAccessSensitiveBankDetails({ roleNames: ['SHOOT_COORDINATOR'] }), false);
    assert.equal(
      canAccessSensitiveBankDetails({
        roleNames: ['OPERATIONS'],
        permissionModules: ['OPERATIONS', 'PROJECT'],
      }),
      false
    );

    assert.equal(maskBankAccountNumber('123456789012'), '••••9012');
    assert.equal(maskUpiId('vikram@okaxis'), 'vi•••@okaxis');

    const rawFreelancer = {
      id: 'fl-1',
      name: 'Vikram Rao',
      phone: '9876543210',
      specialty: 'Candid Photographer',
      panNumber: 'ABCDE1234F',
      bankAccountNumber: '123456789012',
      bankIfsc: 'HDFC0001234',
      bankName: 'HDFC Bank',
      accountHolderName: 'Vikram Rao',
      upiId: 'vikram@okaxis',
    };

    const forOwner = sanitizeFreelancerBankFields(rawFreelancer, true);
    assert.equal(forOwner.canViewBankDetails, true);
    assert.equal(forOwner.bankAccountNumber, '123456789012');
    assert.equal(forOwner.upiId, 'vikram@okaxis');

    const forCoordinator = sanitizeFreelancerBankFields(rawFreelancer, false);
    assert.equal(forCoordinator.canViewBankDetails, false);
    assert.equal(forCoordinator.hasBankDetails, true);
    assert.equal(forCoordinator.bankAccountNumber, null);
    assert.equal(forCoordinator.bankIfsc, null);
    assert.equal(forCoordinator.bankName, null);
    assert.equal(forCoordinator.accountHolderName, null);
    assert.equal(forCoordinator.panNumber, null);
    assert.equal(forCoordinator.upiId, null);
    assert.equal(forCoordinator.maskedBankSummary, 'A/C ••••9012 • UPI vi•••@okaxis');
    passed += 1;
  }

  console.log(`PASS: ${passed}/5 double-entry sync & bank RBAC test suites passed.`);
}

runTests();
