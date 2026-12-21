export type ServiceQuotationStatus = 
  | 'DRAFT' 
  | 'SENT' 
  | 'VIEWED' 
  | 'APPROVED' 
  | 'ACCEPTED'
  | 'REJECTED' 
  | 'CONVERTED' 
  | 'EXPIRED';

export const QUOTATION_STATUS_TRANSITIONS: Record<ServiceQuotationStatus, ServiceQuotationStatus[]> = {
  DRAFT: ['SENT', 'APPROVED', 'ACCEPTED', 'EXPIRED'],
  SENT: ['VIEWED', 'APPROVED', 'ACCEPTED', 'REJECTED', 'EXPIRED'],
  VIEWED: ['APPROVED', 'ACCEPTED', 'REJECTED', 'SENT', 'EXPIRED'],
  APPROVED: ['CONVERTED', 'ACCEPTED', 'EXPIRED'],
  REJECTED: ['SENT', 'EXPIRED'],
  ACCEPTED: [],
  CONVERTED: [],
  EXPIRED: [],
};

// If a revision is in any of these states, it is considered immutable.
export const IMMUTABLE_REVISION_STATUSES: ServiceQuotationStatus[] = [
  'SENT',
  'VIEWED',
  'APPROVED',
  'ACCEPTED',
  'REJECTED',
  'CONVERTED',
  'EXPIRED',
];

export const DEFAULT_CURRENCY = 'INR';
