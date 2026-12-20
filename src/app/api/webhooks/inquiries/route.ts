import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { InquiryService } from '@/services/inquiry.service';
import { formatWhatsAppPhone } from '@/utils/whatsapp.utils';

interface ExtractedWebhookInquiry {
  firstName: string;
  lastName: string;
  name: string;
  phone: string;
  whatsapp: string;
  email: string | null;
  venue: string | null;
  eventDate: Date | null;
  eventType: string | null;
  preferredContactTime: string | null;
  budgetRange: string | null;
  notes: string | null;
  isGoogleAdsPayload: boolean;
  rawPayload?: any;
}

/**
 * Extracts fields from native Google Ads Lead Form Extension `user_column_data` payloads.
 */
function extractGoogleAdsData(body: any): ExtractedWebhookInquiry {
  const columns: Array<{ column_id?: string; column_name?: string; string_value?: string }> =
    Array.isArray(body?.user_column_data) ? body.user_column_data : [];

  let firstName = '';
  let lastName = '';
  let fullName = '';
  let rawPhone = '';
  let rawWhatsapp = '';
  let email: string | null = null;
  let eventDate: Date | null = null;
  let eventType: string | null = null;
  let venue: string | null = null;
  let preferredContactTime: string | null = null;
  let budgetRange: string | null = null;
  const extraQuestions: string[] = [];

  for (const col of columns) {
    const colId = (col.column_id || '').trim().toUpperCase();
    const colName = (col.column_name || '').trim().toLowerCase();
    const val = (col.string_value || '').trim();
    if (!val) continue;

    if (colId === 'FIRST_NAME' || colName === 'first name' || colName === 'first_name') {
      firstName = val;
    } else if (colId === 'LAST_NAME' || colName === 'last name' || colName === 'last_name') {
      lastName = val;
    } else if (colId === 'FULL_NAME' || colName === 'full name' || colName === 'name') {
      fullName = val;
    } else if (
      colId === 'PHONE_NUMBER' ||
      colId === 'PHONE' ||
      colName.includes('mobile') ||
      (colName.includes('phone') && !colName.includes('whatsapp'))
    ) {
      if (!rawPhone) rawPhone = val;
    } else if (colId === 'WHATSAPP' || colName.includes('whatsapp')) {
      rawWhatsapp = val;
    } else if (colId === 'EMAIL' || colId === 'WORK_EMAIL' || colName.includes('email')) {
      email = val.toLowerCase();
    } else if (colId === 'EVENT_DATE' || colId.includes('DATE') || colName.includes('date')) {
      const parsed = new Date(val);
      if (!isNaN(parsed.getTime()) && !eventDate) {
        eventDate = parsed;
      } else {
        extraQuestions.push(`${col.column_name || colId}: ${val}`);
      }
    } else if (colId === 'EVENT_TYPE' || colName.includes('event') || colName.includes('service') || colName.includes('shoot')) {
      if (!eventType) eventType = val;
      else extraQuestions.push(`${col.column_name || colId}: ${val}`);
    } else if (colId === 'CITY' || colId === 'VENUE' || colId === 'LOCATION' || colName.includes('venue') || colName.includes('city') || colName.includes('location')) {
      if (!venue) venue = val;
      else extraQuestions.push(`${col.column_name || colId}: ${val}`);
    } else if (colId === 'BUDGET' || colName.includes('budget') || colName.includes('price') || colName.includes('package')) {
      if (!budgetRange) budgetRange = val;
      else extraQuestions.push(`${col.column_name || colId}: ${val}`);
    } else if (colName.includes('time') || colName.includes('call')) {
      if (!preferredContactTime) preferredContactTime = val;
      else extraQuestions.push(`${col.column_name || colId}: ${val}`);
    } else {
      extraQuestions.push(`${col.column_name || colId}: ${val}`);
    }
  }

  if (!firstName && fullName) {
    const parts = fullName.trim().split(/\s+/);
    firstName = parts[0] || 'Client';
    lastName = lastName || parts.slice(1).join(' ');
  }
  firstName = firstName || 'Google';
  const combinedName = fullName || [firstName, lastName].filter(Boolean).join(' ').trim() || 'Google Lead';

  const effectiveRawPhone = rawPhone || rawWhatsapp;
  const phone = formatWhatsAppPhone(effectiveRawPhone) || effectiveRawPhone;
  const whatsapp = rawWhatsapp ? formatWhatsAppPhone(rawWhatsapp) || phone : phone;

  const metaLines: string[] = [];
  if (body.campaign_id || body.adgroup_id || body.lead_id) {
    metaLines.push(
      `[Google Ads Lead Form | Campaign ID: ${body.campaign_id || 'N/A'} | AdGroup ID: ${body.adgroup_id || 'N/A'} | Lead ID: ${body.lead_id || 'N/A'}]`
    );
  }
  if (extraQuestions.length > 0) {
    metaLines.push(...extraQuestions.map((q) => `• ${q}`));
  }

  return {
    firstName,
    lastName,
    name: combinedName,
    phone,
    whatsapp,
    email,
    venue,
    eventDate,
    eventType,
    preferredContactTime,
    budgetRange,
    notes: metaLines.length > 0 ? metaLines.join('\n') : null,
    isGoogleAdsPayload: true,
    rawPayload: body,
  };
}

/**
 * Normalizes varied webhook payloads from Zapier, Pabbly Connect, Make, Google Ads, or Custom Webhooks.
 * (Note: Meta Lead Ads uses the dedicated /api/webhooks/meta endpoint).
 */
function extractInquiryData(body: any): ExtractedWebhookInquiry {
  if (!body || typeof body !== 'object') {
    return {
      firstName: '',
      lastName: '',
      name: '',
      phone: '',
      whatsapp: '',
      email: null,
      venue: null,
      eventDate: null,
      eventType: null,
      preferredContactTime: null,
      budgetRange: null,
      notes: null,
      isGoogleAdsPayload: false,
    };
  }

  if (Array.isArray(body.user_column_data)) {
    return extractGoogleAdsData(body);
  }

  // Look into common nested wrapper keys (e.g. data, payload, form_data)
  const source = body.data || body.payload || body.form_data || body;

  // Separate First & Last Name resolution
  let firstName = (source.firstName || source.first_name || '').toString().trim();
  let lastName = (source.lastName || source.last_name || '').toString().trim();

  const rawCombinedName = (
    source.name ||
    source.clientName ||
    source.customerName ||
    source.fullName ||
    source.full_name ||
    source.contact_name ||
    source.lead_name ||
    ''
  )
    .toString()
    .trim();

  if (!firstName && rawCombinedName) {
    const parts = rawCombinedName.split(/\s+/);
    firstName = parts[0] || 'Client';
    lastName = lastName || parts.slice(1).join(' ');
  }

  const name =
    rawCombinedName || [firstName, lastName].filter(Boolean).join(' ').trim() || '';

  // Phone & WhatsApp resolution
  const rawPhone = (
    source.phone ||
    source.clientPhone ||
    source.customerPhone ||
    source.phoneNumber ||
    source.phone_number ||
    source.mobile ||
    source.contact ||
    source.whatsapp ||
    ''
  )
    .toString()
    .trim();

  const phone = formatWhatsAppPhone(rawPhone) || rawPhone;
  const rawWhatsapp = (source.whatsapp || source.customerWhatsapp || '').toString().trim();
  const whatsapp = rawWhatsapp ? formatWhatsAppPhone(rawWhatsapp) || phone : phone;

  // Email resolution
  const rawEmail =
    source.email ||
    source.clientEmail ||
    source.customerEmail ||
    source.emailAddress ||
    source.email_address ||
    null;
  const email = rawEmail ? rawEmail.toString().trim().toLowerCase() : null;

  // Event Date resolution
  let eventDate: Date | null = null;
  const rawDate =
    source.eventDate || source.event_date || source.shootDate || source.date || source.booking_date;
  if (rawDate) {
    const parsed = new Date(rawDate);
    if (!isNaN(parsed.getTime())) {
      eventDate = parsed;
    }
  }

  // Event Type resolution
  const eventType =
    source.eventType ||
    source.event_type ||
    source.service ||
    source.category ||
    source.package ||
    source.shoot_type ||
    null;

  // Preferred Contact Time
  const preferredContactTime =
    source.preferredContactTime ||
    source.preferred_contact_time ||
    source.callTime ||
    source.call_time ||
    source.time ||
    null;

  // Budget Range
  const budgetRange =
    source.budgetRange ||
    source.budget_range ||
    source.budget ||
    source.packageBudget ||
    null;

  // Venue / City resolution
  const rawVenue =
    source.venue ||
    source.eventVenue ||
    source.event_venue ||
    source.city ||
    source.location ||
    source.eventLocation ||
    source.event_location ||
    null;
  const venue = rawVenue ? rawVenue.toString().trim() || null : null;

  // Notes / Message resolution
  const notes =
    source.notes ||
    source.message ||
    source.comments ||
    source.details ||
    source.description ||
    source.vision ||
    null;

  return {
    firstName: firstName || 'Online',
    lastName: lastName || (firstName ? '' : 'Lead'),
    name: name || 'Online Lead',
    phone,
    whatsapp,
    email,
    venue,
    eventDate,
    eventType,
    preferredContactTime,
    budgetRange,
    notes,
    isGoogleAdsPayload: false,
    rawPayload: body,
  };
}

/**
 * GET: Webhook verification / health check endpoint for third-party platforms (Zapier, Pabbly, Google Ads, Custom).
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);

    // If Meta challenge is mistakenly sent to this endpoint, instruct developer
    if (url.searchParams.get('hub.challenge')) {
      return NextResponse.json(
        { error: 'Meta Lead Ads webhooks must be routed to /api/webhooks/meta' },
        { status: 400 }
      );
    }

    const key =
      url.searchParams.get('key') ||
      request.headers.get('x-api-key') ||
      (request.headers.get('authorization')?.startsWith('Bearer ')
        ? request.headers.get('authorization')?.split(' ')[1]
        : null);

    if (!key) {
      return NextResponse.json(
        { error: 'Unauthorized: Missing API key (?key=... query parameter required)' },
        { status: 401 }
      );
    }

    const integration = await prisma.tenantIntegration.findUnique({
      where: { apiKey: key },
      include: {
        tenant: {
          select: { id: true, name: true, slug: true },
        },
      },
    });

    if (!integration || !integration.isActive) {
      return NextResponse.json(
        { error: 'Unauthorized: Invalid or deactivated integration API key' },
        { status: 401 }
      );
    }

    return NextResponse.json({
      status: 'active',
      provider: integration.provider,
      name: integration.name,
      studio: integration.tenant.name,
      verifiedAt: new Date().toISOString(),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Verification failed' }, { status: 500 });
  }
}

/**
 * POST: Omnichannel Inbound Lead Ingestion for Native Google Ads, Zapier, Pabbly, Make, and Custom Webhooks.
 */
export async function POST(request: Request) {
  try {
    const url = new URL(request.url);

    // 1. Parse Incoming Payload first so native Google Ads `google_key` can be inspected
    let body: any = {};
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      body = await request.json().catch(() => ({}));
    } else if (contentType.includes('application/x-www-form-urlencoded')) {
      const formData = await request.formData();
      const formEntries: Record<string, any> = {};
      formData.forEach((val, k) => {
        formEntries[k] = val;
      });
      body = formEntries;
    } else {
      try {
        body = await request.json();
      } catch {
        body = {};
      }
    }

    // 2. Authenticate Request via ?key=, x-api-key, Bearer token, or Google Ads body.google_key
    const key =
      url.searchParams.get('key') ||
      request.headers.get('x-api-key') ||
      (request.headers.get('authorization')?.startsWith('Bearer ')
        ? request.headers.get('authorization')?.split(' ')[1]
        : null) ||
      (typeof body?.google_key === 'string' ? body.google_key.trim() : null);

    if (!key) {
      return NextResponse.json(
        {
          error:
            'Unauthorized: Missing API key. Pass via ?key= query parameter, x-api-key header, Bearer token, or google_key.',
        },
        { status: 401 }
      );
    }

    const integration = await prisma.tenantIntegration.findUnique({
      where: { apiKey: key },
      include: {
        tenant: {
          include: {
            branches: {
              where: { deletedAt: null },
              orderBy: [{ isHeadOffice: 'desc' }, { createdAt: 'asc' }],
              take: 1,
            },
          },
        },
      },
    });

    if (!integration || !integration.isActive) {
      return NextResponse.json(
        { error: 'Unauthorized: Invalid or deactivated integration API key' },
        { status: 401 }
      );
    }

    const tenantId = integration.tenantId;
    const branchId = integration.tenant.branches[0]?.id || null;

    // Direct Meta payloads sent here should be redirected
    if (body?.entry?.[0]?.changes?.[0]?.field === 'leadgen') {
      return NextResponse.json(
        { error: 'Meta Lead Ads webhooks must be routed to /api/webhooks/meta for Graph API processing.' },
        { status: 400 }
      );
    }

    const extracted = extractInquiryData(body);

    if (!extracted.name && !extracted.phone && !extracted.email) {
      return NextResponse.json(
        { error: 'Bad Request: Payload must contain at least a name, phone, or email' },
        { status: 400 }
      );
    }

    // 3. Resolve or Create LeadSource for this Tenant
    const rawSourceParam =
      url.searchParams.get('source') ||
      (extracted.isGoogleAdsPayload ? 'GOOGLE_ADS' : null) ||
      (typeof body?.source === 'string' ? body.source : null) ||
      (integration.provider === 'GOOGLE' ? 'GOOGLE_ADS' : integration.provider);

    const sourceCode: string =
      rawSourceParam
        .toString()
        .toUpperCase()
        .trim()
        .replace(/[\s-]+/g, '_')
        .replace(/[^A-Z0-9_]/g, '') || 'CUSTOM';

    const SOURCE_NAMES: Record<string, string> = {
      GOOGLE_ADS: 'Google Ads',
      GOOGLE: 'Google Ads',
      INSTAGRAM: 'Instagram',
      FACEBOOK: 'Facebook',
      META_ADS: 'Meta Lead Ads',
      ZAPIER: 'Zapier Integration',
      PABBLY: 'Pabbly Connect',
      WHATSAPP: 'WhatsApp',
      CUSTOM: 'Custom Webhook',
    };

    const sourceName =
      SOURCE_NAMES[sourceCode] ||
      `${sourceCode
        .toLowerCase()
        .split('_')
        .filter(Boolean)
        .map((w: string) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')} Lead Integration`;

    let leadSource = await prisma.leadSource.findFirst({
      where: { tenantId, code: sourceCode },
    });

    if (!leadSource) {
      leadSource = await prisma.leadSource.create({
        data: {
          tenantId,
          code: sourceCode,
          name: sourceName,
          isActive: true,
        },
      });
    }

    // 4. Resolve Primary Studio Owner / Admin for Automatic Assignment
    const primaryAdmin = await prisma.user.findFirst({
      where: {
        tenantId,
        isActive: true,
        deletedAt: null,
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });

    // 5. Persist Inquiry using InquiryService with Hidden Customer Backbone & Full Field Parity
    const combinedNotes = [
      extracted.notes,
      `[Captured via ${sourceName} (${integration.name || integration.provider})]`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const isPaidChannel = ['GOOGLE_ADS', 'GOOGLE', 'META_ADS', 'FACEBOOK', 'INSTAGRAM'].includes(
      sourceCode
    );

    const inquiry = await InquiryService.create(tenantId, branchId, {
      firstName: extracted.firstName,
      lastName: extracted.lastName,
      name: extracted.name,
      customerName: extracted.name,
      phone: extracted.phone,
      customerPhone: extracted.phone,
      whatsapp: extracted.whatsapp,
      customerWhatsapp: extracted.whatsapp,
      email: extracted.email,
      customerEmail: extracted.email,
      venue: extracted.venue,
      inquiryDate: new Date(),
      eventDate: extracted.eventDate,
      eventType: extracted.eventType,
      preferredContactTime: extracted.preferredContactTime,
      budgetRange: extracted.budgetRange,
      leadSourceId: leadSource.id,
      source: sourceCode,
      notes: combinedNotes,
      priority: isPaidChannel ? 'HIGH' : 'MEDIUM',
      assignedToId: primaryAdmin?.id || null,
      createdById: null,
    });

    // 6. Revalidate CRM Pipeline Views safely
    try {
      revalidatePath('/inquiries');
      revalidatePath('/leads');
      revalidatePath('/dashboard');
    } catch (revalErr) {
      console.warn('[WEBHOOK_INQUIRIES_REVALIDATE_WARN]', revalErr);
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Lead inquiry received and mapped successfully',
        inquiryId: inquiry.id,
        inquiryCode: inquiry.inquiryCode,
        source: sourceCode,
        provider: integration.provider,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('[WEBHOOK_INQUIRIES_ERROR]', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error processing webhook lead' },
      { status: 500 }
    );
  }
}
