export const AUTHORIZED_BANK_DETAIL_ROLES = new Set([
  'SUPER_ADMIN',
  'TENANT_OWNER',
  'STUDIO_OWNER',
  'OWNER',
  'TENANT_ADMIN',
  'ADMIN',
  'FINANCE',
  'FINANCE_MANAGER',
  'ACCOUNTANT',
]);

export function normalizeRbacRoleKey(role: string | null | undefined): string {
  return String(role || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
}

export function canAccessSensitiveBankDetails(params: {
  roleNames: Array<string | null | undefined>;
  isSystemRole?: boolean;
  permissionModules?: Array<string | null | undefined>;
}): boolean {
  if (params.isSystemRole) return true;

  for (const role of params.roleNames) {
    if (AUTHORIZED_BANK_DETAIL_ROLES.has(normalizeRbacRoleKey(role))) {
      return true;
    }
  }

  for (const mod of params.permissionModules || []) {
    if (
      ['finance', 'payouts', 'payout', 'vouchers', 'accounting'].includes(
        String(mod || '').trim().toLowerCase()
      )
    ) {
      return true;
    }
  }

  return false;
}

export function maskBankAccountNumber(raw?: string | null): string | null {
  const cleaned = (raw || '').trim();
  if (!cleaned) return null;
  if (cleaned.length <= 4) return '••••';
  return `••••${cleaned.slice(-4)}`;
}

export function maskUpiId(raw?: string | null): string | null {
  const cleaned = (raw || '').trim();
  if (!cleaned) return null;
  const atIdx = cleaned.indexOf('@');
  if (atIdx <= 0) return '••••';
  const handle = cleaned.slice(0, atIdx);
  const provider = cleaned.slice(atIdx);
  const visible = handle.length <= 2 ? handle.charAt(0) : handle.slice(0, 2);
  return `${visible}•••${provider}`;
}

export interface FreelancerBankFields {
  panNumber?: string | null;
  bankAccountNumber?: string | null;
  bankIfsc?: string | null;
  bankName?: string | null;
  accountHolderName?: string | null;
  upiId?: string | null;
}

export function sanitizeFreelancerBankFields<T extends FreelancerBankFields>(
  freelancer: T,
  canViewBank: boolean
): Omit<T, keyof FreelancerBankFields> &
  FreelancerBankFields & {
    canViewBankDetails: boolean;
    hasBankDetails: boolean;
    maskedBankSummary: string | null;
  } {
  const hasBankDetails = Boolean(
    freelancer.bankAccountNumber?.trim() ||
      freelancer.upiId?.trim() ||
      freelancer.bankIfsc?.trim()
  );

  const maskedAcc = maskBankAccountNumber(freelancer.bankAccountNumber);
  const maskedUpi = maskUpiId(freelancer.upiId);
  const maskedBankSummary =
    [maskedAcc ? `A/C ${maskedAcc}` : null, maskedUpi ? `UPI ${maskedUpi}` : null]
      .filter(Boolean)
      .join(' • ') || null;

  if (canViewBank) {
    return {
      ...freelancer,
      canViewBankDetails: true,
      hasBankDetails,
      maskedBankSummary,
    };
  }

  return {
    ...freelancer,
    panNumber: null,
    bankAccountNumber: null,
    bankIfsc: null,
    bankName: null,
    accountHolderName: null,
    upiId: null,
    canViewBankDetails: false,
    hasBankDetails,
    maskedBankSummary,
  };
}
