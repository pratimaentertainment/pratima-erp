import { z } from 'zod';

const preprocessNumber = (defaultVal: number = 0) =>
  z.preprocess((val) => {
    if (val === '' || val === null || val === undefined) return defaultVal;
    const num = Number(val);
    return isNaN(num) ? defaultVal : num;
  }, z.number());

const preprocessOptionalNumber = () =>
  z.preprocess((val) => {
    if (val === '' || val === null || val === undefined) return null;
    const num = Number(val);
    return isNaN(num) ? null : num;
  }, z.number().nullable().optional());

export const quotationSubjectSchema = z.object({
  id: z.string().optional(),
  role: z.string().min(1, 'Role is required').default('Bride'),
  name: z.string().min(1, 'Name is required'),
  phone: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  birthDate: z.string().optional().nullable(),
  anniversaryDate: z.string().optional().nullable(),
});

export const quotationFunctionSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1, 'Function name is required'),
  date: z.string().optional().nullable(),
  venue: z.string().optional().nullable(),
});

export const quotationDeliverableSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1, 'Deliverable name is required'),
  itemType: z.string().default('ALBUM'),
  quantity: preprocessNumber(1).refine((n) => n >= 1, 'Quantity must be at least 1'),
  basePageLimit: preprocessOptionalNumber(),
});

export const commitmentTenetSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(120),
  description: z.string().trim().max(400).default(''),
});

export const quotationItemSchema = z.object({
  id: z.string().optional(),
  packageId: z.string().optional().nullable(),
  quotationFunctionId: z.string().optional().nullable(),
  itemName: z.string().trim().min(1, 'Enter a service / item title (or remove this blank row)'),
  description: z.string().optional().nullable(),
  quantity: preprocessNumber(1).refine((n) => n >= 1, 'Quantity must be at least 1'),
  unitPrice: preprocessOptionalNumber().refine(
    (n) => n === null || n === undefined || n >= 0,
    'Unit price cannot be negative'
  ),
  discountType: z.enum(['PERCENTAGE', 'FIXED', 'NONE']).default('NONE'),
  discountValue: preprocessOptionalNumber().refine(
    (n) => n === null || n === undefined || n >= 0,
    'Discount value cannot be negative'
  ),
});

export const quotationFormSchema = z.object({
  leadId: z.string().min(1, 'Lead ID is required'),
  tenantId: z.string().optional().nullable(),
  branchId: z.string().optional().nullable(),
  customerId: z.string().optional().nullable(),
  customerName: z.string().optional().nullable(),
  customerPhone: z.string().optional().nullable(),
  customerEmail: z.string().optional().nullable(),
  title: z.string().trim().min(1, 'Quotation subject / title is required'),
  validUntil: z.string().optional().nullable(),
  eventDate: z.string().optional().nullable(),

  subjects: z.array(quotationSubjectSchema).optional().default([]),
  functions: z.array(quotationFunctionSchema).optional().default([]),
  deliverables: z.array(quotationDeliverableSchema).optional().default([]),

  items: z.array(quotationItemSchema).min(1, 'At least one line item is required'),
  pricingMode: z.enum(['ITEMIZED', 'LUMP_SUM']).default('ITEMIZED'),
  lumpSumAmount: preprocessOptionalNumber().refine(
    (n) => n === null || n === undefined || n >= 0,
    'Package amount cannot be negative'
  ),
  discountType: z.enum(['PERCENTAGE', 'FIXED', 'NONE']).default('NONE'),
  discountValue: preprocessOptionalNumber().refine(
    (n) => n === null || n === undefined || n >= 0,
    'Discount value cannot be negative'
  ),
  taxRate: preprocessNumber(0).refine((n) => n >= 0 && n <= 100, 'Tax rate must be between 0% and 100%'),
  advanceRequired: preprocessOptionalNumber(),
  commitmentTenets: z.array(commitmentTenetSchema).max(10).optional().default([]),
  showCommitmentTenets: z.boolean().optional().default(true),
  termsAndConditions: z.string().optional().nullable(),
  terms: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
}).superRefine((data, ctx) => {
  if (data.pricingMode === 'ITEMIZED') {
    data.items.forEach((item, index) => {
      if (item.unitPrice === null || item.unitPrice === undefined || Number.isNaN(Number(item.unitPrice))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, 'unitPrice'],
          message: 'Enter rate (or 0 if complimentary)',
        });
      }
    });
  } else if (data.pricingMode === 'LUMP_SUM') {
    if (
      data.lumpSumAmount === null ||
      data.lumpSumAmount === undefined ||
      Number.isNaN(Number(data.lumpSumAmount)) ||
      Number(data.lumpSumAmount) <= 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lumpSumAmount'],
        message: 'Enter the total agreed package amount',
      });
    }
  }
});

export type QuotationFormValues = z.infer<typeof quotationFormSchema>;
export type QuotationItemFormValues = z.infer<typeof quotationItemSchema>;
export type QuotationSubjectFormValues = z.infer<typeof quotationSubjectSchema>;
export type QuotationFunctionFormValues = z.infer<typeof quotationFunctionSchema>;
export type QuotationDeliverableFormValues = z.infer<typeof quotationDeliverableSchema>;
