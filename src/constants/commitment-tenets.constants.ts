export interface CommitmentTenet {
  title: string;
  description: string;
}

export const DEFAULT_COMMITMENT_TENETS: CommitmentTenet[] = [
  {
    title: 'Cinematic Master Craft',
    description: 'Filmed on Sony FX3 & A7IV cinema cameras with prime G-Master optics.',
  },
  {
    title: 'Fine-Art Retouching',
    description: 'Color-calibrated laboratory printing with lifetime archival binding.',
  },
  {
    title: 'Express Highlight Reel',
    description: '48-hour social teaser delivered to relive the magic instantly.',
  },
  {
    title: 'Unobtrusive Documentary',
    description: 'Candid storytelling that preserves genuine emotions without interrupting your moments.',
  },
];

function parseSingleTenet(raw: unknown): CommitmentTenet | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const colonIndex = trimmed.indexOf(':');
    if (colonIndex > 0 && colonIndex < 80) {
      const title = trimmed.slice(0, colonIndex).trim();
      const description = trimmed.slice(colonIndex + 1).trim();
      if (title && description) {
        return { title, description };
      }
    }
    return { title: trimmed, description: '' };
  }

  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const description = typeof obj.description === 'string' ? obj.description.trim() : '';
    if (title || description) {
      return {
        title: title || 'Studio Commitment',
        description,
      };
    }
  }

  return null;
}

export function normalizeCommitmentTenets(raw: unknown): CommitmentTenet[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(parseSingleTenet)
    .filter((item): item is CommitmentTenet => item !== null);
}

export function resolveCommitmentTenets(options: {
  quotationTenets?: unknown;
  tenantTenets?: unknown;
  legacyWhyChooseUs?: unknown;
  fallbackToDefaults?: boolean;
}): CommitmentTenet[] {
  const fromQuotation = normalizeCommitmentTenets(options.quotationTenets);
  if (fromQuotation.length > 0) return fromQuotation;

  const fromTenant = normalizeCommitmentTenets(options.tenantTenets);
  if (fromTenant.length > 0) return fromTenant;

  const fromLegacy = normalizeCommitmentTenets(options.legacyWhyChooseUs);
  if (fromLegacy.length > 0) return fromLegacy;

  return options.fallbackToDefaults === false ? [] : DEFAULT_COMMITMENT_TENETS;
}
