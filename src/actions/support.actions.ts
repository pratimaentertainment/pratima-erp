'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { sendSupportTicketNotificationEmail } from '@/lib/mailer';
import { buildSupportWhatsAppHref } from '@/config/support';
import {
  createSupportTicketSchema,
  type CreateSupportTicketInput,
} from '@/lib/validations/support.schema';
import { reportServerError } from '@/lib/monitoring/error-reporter';

export interface SupportTicketSummary {
  id: string;
  ticketNumber: string;
  category: string;
  severity: string;
  status: string;
  subject: string;
  description: string;
  pageUrl: string | null;
  screenshotUrl: string | null;
  errorRef: string | null;
  adminNotes: string | null;
  userName: string | null;
  userEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function generateNextTicketNumber(): Promise<string> {
  const latest = await prisma.supportTicket.findFirst({
    orderBy: { createdAt: 'desc' },
    select: { ticketNumber: true },
  });

  if (!latest?.ticketNumber) {
    return 'SUP-0001';
  }

  const match = latest.ticketNumber.match(/^SUP-(\d+)/i);
  const nextNum = match ? Number.parseInt(match[1], 10) + 1 : 1;
  return `SUP-${String(nextNum).padStart(4, '0')}`;
}

export async function createSupportTicketAction(input: CreateSupportTicketInput): Promise<{
  success: boolean;
  error?: string;
  ticket?: {
    id: string;
    ticketNumber: string;
    status: string;
    createdAt: string;
  };
  whatsappHref?: string | null;
}> {
  try {
    const session = await auth();
    const sessionUser = session?.user as
      | { id?: string; tenantId?: string; email?: string | null; name?: string | null }
      | undefined;
    if (!sessionUser?.id || !sessionUser?.tenantId) {
      return { success: false, error: 'Please sign in to submit a support ticket.' };
    }

    const parsed = createSupportTicketSchema.safeParse(input);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Please check your ticket details.';
      return { success: false, error: firstIssue };
    }

    const headerStore = await headers();
    const userAgent = headerStore.get('user-agent')?.slice(0, 300) || null;

    const tenant = await prisma.tenant.findUnique({
      where: { id: sessionUser.tenantId },
      select: { name: true },
    });

    let createdTicket:
      | {
          id: string;
          ticketNumber: string;
          status: string;
          createdAt: Date;
        }
      | undefined;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const baseNumber = await generateNextTicketNumber();
      const ticketNumber =
        attempt === 0
          ? baseNumber
          : `${baseNumber}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

      try {
        createdTicket = await prisma.supportTicket.create({
          data: {
            ticketNumber,
            tenantId: sessionUser.tenantId,
            userId: sessionUser.id,
            userEmail: sessionUser.email ?? null,
            userName: sessionUser.name ?? null,
            category: parsed.data.category,
            severity: parsed.data.severity,
            status: 'OPEN',
            subject: parsed.data.subject,
            description: parsed.data.description,
            pageUrl: parsed.data.pageUrl ?? null,
            screenshotUrl: parsed.data.screenshotUrl ?? null,
            errorRef: parsed.data.errorRef ?? null,
            userAgent,
          },
          select: {
            id: true,
            ticketNumber: true,
            status: true,
            createdAt: true,
          },
        });
        break;
      } catch (createErr: unknown) {
        const prismaErr = createErr as { code?: string };
        if (prismaErr?.code === 'P2002' && attempt < 2) {
          continue;
        }
        throw createErr;
      }
    }

    if (!createdTicket) {
      return { success: false, error: 'Could not allocate a ticket number. Please try again.' };
    }

    // Fire-and-forget notification email when configured; never block or fail submission
    void sendSupportTicketNotificationEmail({
      ticketNumber: createdTicket.ticketNumber,
      tenantName: tenant?.name,
      userName: sessionUser.name ?? null,
      userEmail: sessionUser.email ?? null,
      category: parsed.data.category,
      severity: parsed.data.severity,
      subject: parsed.data.subject,
      description: parsed.data.description,
      pageUrl: parsed.data.pageUrl ?? null,
      screenshotUrl: parsed.data.screenshotUrl ?? null,
      errorRef: parsed.data.errorRef ?? null,
    }).catch(() => undefined);

    revalidatePath('/support');

    const whatsappMessage = [
      `Hi FRAMIQ Support, I logged ticket ${createdTicket.ticketNumber}.`,
      `Studio: ${tenant?.name || 'FRAMIQ Studio'}`,
      `Subject: ${parsed.data.subject}`,
      parsed.data.errorRef ? `Ref: ${parsed.data.errorRef}` : null,
      parsed.data.pageUrl ? `Page: ${parsed.data.pageUrl}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    return {
      success: true,
      ticket: {
        id: createdTicket.id,
        ticketNumber: createdTicket.ticketNumber,
        status: createdTicket.status,
        createdAt: createdTicket.createdAt.toISOString(),
      },
      whatsappHref: buildSupportWhatsAppHref(whatsappMessage),
    };
  } catch (err: unknown) {
    reportServerError(err);
    return {
      success: false,
      error: 'Unable to submit your support ticket right now. Please try again.',
    };
  }
}

export async function getMySupportTicketsAction(): Promise<{
  success: boolean;
  tickets: SupportTicketSummary[];
  error?: string;
}> {
  try {
    const session = await auth();
    const sessionUser = session?.user as
      | { id?: string; tenantId?: string }
      | undefined;
    if (!sessionUser?.id || !sessionUser?.tenantId) {
      return { success: false, tickets: [], error: 'Unauthorized' };
    }

    const rows = await prisma.supportTicket.findMany({
      where: {
        tenantId: sessionUser.tenantId,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        ticketNumber: true,
        category: true,
        severity: true,
        status: true,
        subject: true,
        description: true,
        pageUrl: true,
        screenshotUrl: true,
        errorRef: true,
        adminNotes: true,
        userName: true,
        userEmail: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return {
      success: true,
      tickets: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
    };
  } catch (err: unknown) {
    reportServerError(err);
    return {
      success: false,
      tickets: [],
      error: 'Unable to load support tickets.',
    };
  }
}
