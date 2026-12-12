import { prisma } from '@/lib/prisma';
import { TenantUpdateInput } from '@/lib/validations/tenant.schema';

export class TenantRepository {
  static async getTenantProfile(tenantId: string) {
    return prisma.tenant.findUnique({
      where: { id: tenantId },
    });
  }

  static async updateTenantProfile(tenantId: string, data: TenantUpdateInput) {
    const { bankDetails, storefrontMedia, commitmentTenets, ...rest } = data;
    return prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...rest,
        bankDetails: bankDetails !== undefined ? (bankDetails as any) : undefined,
        storefrontMedia: storefrontMedia !== undefined ? (storefrontMedia as any) : undefined,
        commitmentTenets: commitmentTenets !== undefined ? (commitmentTenets as any) : undefined,
      },
    });
  }
}
