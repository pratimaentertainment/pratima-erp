import {
  buildAwsSigV4Headers,
  detectSupportedFaceImageFormat,
  formatAwsAmzDate,
} from './face-search-utils';

export type FaceSearchProviderName = 'AWS_REKOGNITION' | 'UNCONFIGURED';

export interface IndexedFaceRecordResult {
  providerFaceId: string;
  confidence: number;
}

export interface EnsureCollectionResult {
  ok: boolean;
  status: 'CREATED' | 'EXISTS' | 'NOT_CONFIGURED' | 'ERROR';
  collectionId: string;
  error?: string;
}

export interface IndexFacesResult {
  ok: boolean;
  status: 'INDEXED' | 'NOT_CONFIGURED' | 'ERROR';
  faces: IndexedFaceRecordResult[];
  unindexedReasons?: string[];
  error?: string;
}

export interface SearchFacesMatch {
  providerFaceId: string;
  similarity: number;
  externalImageId?: string | null;
}

export interface SearchFacesResult {
  ok: boolean;
  status: 'OK' | 'NOT_CONFIGURED' | 'COLLECTION_NOT_FOUND' | 'INVALID_IMAGE' | 'ERROR';
  matches: SearchFacesMatch[];
  error?: string;
}

export interface DeleteCollectionResult {
  ok: boolean;
  status: 'DELETED' | 'NOT_FOUND' | 'NOT_CONFIGURED' | 'ERROR';
  error?: string;
}

export interface FaceSearchProvider {
  readonly providerName: FaceSearchProviderName;
  readonly region: string;
  isConfigured(): boolean;
  ensureCollection(collectionId: string): Promise<EnsureCollectionResult>;
  indexFaces(params: {
    collectionId: string;
    imageBytes: Buffer;
    externalImageId: string;
    maxFaces?: number;
  }): Promise<IndexFacesResult>;
  searchFacesByImage(params: {
    collectionId: string;
    imageBytes: Buffer;
    threshold?: number;
    maxFaces?: number;
  }): Promise<SearchFacesResult>;
  deleteCollection(collectionId: string): Promise<DeleteCollectionResult>;
}

const DEFAULT_REKOGNITION_REGION = 'ap-south-1';
const REKOGNITION_TIMEOUT_MS = 15_000;

function extractAwsErrorCode(payload: any): string {
  const rawType = String(payload?.__type || payload?.code || '');
  const idx = rawType.indexOf('#');
  return idx >= 0 ? rawType.slice(idx + 1) : rawType;
}

function sanitizeProviderError(message: unknown, fallback: string): string {
  const text = String(message || '').trim();
  if (!text) return fallback;
  return text
    .replace(/AKIA[0-9A-Z]{16}/g, '[REDACTED_KEY]')
    .replace(/ASIA[0-9A-Z]{16}/g, '[REDACTED_KEY]')
    .replace(/Signature=[a-f0-9]+/gi, 'Signature=[REDACTED]')
    .slice(0, 240);
}

export class UnconfiguredFaceSearchProvider implements FaceSearchProvider {
  readonly providerName: FaceSearchProviderName = 'UNCONFIGURED';
  readonly region: string;

  constructor(region = DEFAULT_REKOGNITION_REGION) {
    this.region = region;
  }

  isConfigured(): boolean {
    return false;
  }

  async ensureCollection(collectionId: string): Promise<EnsureCollectionResult> {
    return {
      ok: false,
      status: 'NOT_CONFIGURED',
      collectionId,
      error:
        'AWS Rekognition credentials (AWS_REKOGNITION_ACCESS_KEY_ID / AWS_REKOGNITION_SECRET_ACCESS_KEY) are not configured.',
    };
  }

  async indexFaces(): Promise<IndexFacesResult> {
    return {
      ok: false,
      status: 'NOT_CONFIGURED',
      faces: [],
      error:
        'AWS Rekognition credentials are not configured on this server.',
    };
  }

  async searchFacesByImage(): Promise<SearchFacesResult> {
    return {
      ok: false,
      status: 'NOT_CONFIGURED',
      matches: [],
      error:
        'Face search is not enabled yet on this server (missing AWS Rekognition configuration).',
    };
  }

  async deleteCollection(): Promise<DeleteCollectionResult> {
    return {
      ok: false,
      status: 'NOT_CONFIGURED',
      error: 'AWS Rekognition credentials are not configured.',
    };
  }
}

export class AwsRekognitionProvider implements FaceSearchProvider {
  readonly providerName: FaceSearchProviderName = 'AWS_REKOGNITION';
  readonly region: string;
  private readonly accessKeyId: string;
  private readonly secretAccessKey: string;
  private readonly sessionToken?: string;

  constructor(config: {
    accessKeyId: string;
    secretAccessKey: string;
    region?: string;
    sessionToken?: string;
  }) {
    this.accessKeyId = config.accessKeyId.trim();
    this.secretAccessKey = config.secretAccessKey.trim();
    this.region = (config.region || DEFAULT_REKOGNITION_REGION).trim();
    this.sessionToken = config.sessionToken?.trim() || undefined;
  }

  isConfigured(): boolean {
    return Boolean(this.accessKeyId && this.secretAccessKey && this.region);
  }

  private async callRekognition(
    action:
      | 'CreateCollection'
      | 'IndexFaces'
      | 'SearchFacesByImage'
      | 'DeleteCollection',
    bodyObj: Record<string, unknown>
  ): Promise<{ ok: true; data: any } | { ok: false; code: string; message: string }> {
    const host = `rekognition.${this.region}.amazonaws.com`;
    const endpoint = `https://${host}/`;
    const payload = JSON.stringify(bodyObj);
    const headers = buildAwsSigV4Headers({
      service: 'rekognition',
      region: this.region,
      host,
      target: `RekognitionService.${action}`,
      payload,
      accessKeyId: this.accessKeyId,
      secretAccessKey: this.secretAccessKey,
      sessionToken: this.sessionToken,
      amzDate: formatAwsAmzDate(),
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REKOGNITION_TIMEOUT_MS);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: payload,
        signal: controller.signal,
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = extractAwsErrorCode(data) || `HTTP_${response.status}`;
        const message = sanitizeProviderError(
          data?.message || data?.Message,
          `AWS Rekognition ${action} failed (${response.status}).`
        );
        return { ok: false, code, message };
      }

      return { ok: true, data };
    } catch (err: any) {
      const isAbort = err?.name === 'AbortError';
      return {
        ok: false,
        code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: isAbort
          ? `AWS Rekognition ${action} timed out after ${REKOGNITION_TIMEOUT_MS / 1000}s.`
          : sanitizeProviderError(err?.message, `AWS Rekognition ${action} request failed.`),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async ensureCollection(collectionId: string): Promise<EnsureCollectionResult> {
    const res = await this.callRekognition('CreateCollection', {
      CollectionId: collectionId,
    });

    if (res.ok) {
      return { ok: true, status: 'CREATED', collectionId };
    }

    if (res.code === 'ResourceAlreadyExistsException') {
      return { ok: true, status: 'EXISTS', collectionId };
    }

    return {
      ok: false,
      status: 'ERROR',
      collectionId,
      error: res.message,
    };
  }

  async indexFaces(params: {
    collectionId: string;
    imageBytes: Buffer;
    externalImageId: string;
    maxFaces?: number;
  }): Promise<IndexFacesResult> {
    const detected = detectSupportedFaceImageFormat(params.imageBytes);
    if (!detected) {
      return {
        ok: false,
        status: 'ERROR',
        faces: [],
        error: 'Image must be a valid JPEG or PNG under 4.5 MB for face indexing.',
      };
    }

    const sanitizedExternalId = params.externalImageId
      .replace(/[^a-zA-Z0-9_.\-:]/g, '_')
      .slice(0, 255);

    const res = await this.callRekognition('IndexFaces', {
      CollectionId: params.collectionId,
      Image: {
        Bytes: params.imageBytes.toString('base64'),
      },
      ExternalImageId: sanitizedExternalId,
      DetectionAttributes: ['DEFAULT'],
      MaxFaces: Math.min(25, Math.max(1, params.maxFaces ?? 12)),
      QualityFilter: 'AUTO',
    });

    if (!res.ok) {
      return {
        ok: false,
        status: 'ERROR',
        faces: [],
        error: res.message,
      };
    }

    const records = Array.isArray(res.data?.FaceRecords) ? res.data.FaceRecords : [];
    const faces: IndexedFaceRecordResult[] = records
      .map((rec: any) => ({
        providerFaceId: String(rec?.Face?.FaceId || '').trim(),
        confidence: Number(rec?.Face?.Confidence ?? 0),
      }))
      .filter((f: IndexedFaceRecordResult) => f.providerFaceId.length > 0);

    const unindexedReasons = Array.isArray(res.data?.UnindexedFaces)
      ? res.data.UnindexedFaces.flatMap((u: any) =>
          Array.isArray(u?.Reasons) ? u.Reasons.map(String) : []
        )
      : undefined;

    return {
      ok: true,
      status: 'INDEXED',
      faces,
      ...(unindexedReasons && unindexedReasons.length > 0 ? { unindexedReasons } : {}),
    };
  }

  async searchFacesByImage(params: {
    collectionId: string;
    imageBytes: Buffer;
    threshold?: number;
    maxFaces?: number;
  }): Promise<SearchFacesResult> {
    const detected = detectSupportedFaceImageFormat(params.imageBytes);
    if (!detected) {
      return {
        ok: false,
        status: 'INVALID_IMAGE',
        matches: [],
        error: 'Reference selfie must be a valid JPEG or PNG image under 4.5 MB.',
      };
    }

    const res = await this.callRekognition('SearchFacesByImage', {
      CollectionId: params.collectionId,
      Image: {
        Bytes: params.imageBytes.toString('base64'),
      },
      FaceMatchThreshold: Math.min(99, Math.max(70, params.threshold ?? 85)),
      MaxFaces: Math.min(500, Math.max(1, params.maxFaces ?? 250)),
      QualityFilter: 'AUTO',
    });

    if (!res.ok) {
      if (res.code === 'ResourceNotFoundException') {
        return {
          ok: false,
          status: 'COLLECTION_NOT_FOUND',
          matches: [],
          error: 'Event face index has not been created yet.',
        };
      }
      if (res.code === 'InvalidImageFormatException' || res.code === 'InvalidParameterException') {
        return {
          ok: false,
          status: 'INVALID_IMAGE',
          matches: [],
          error: res.message,
        };
      }
      return {
        ok: false,
        status: 'ERROR',
        matches: [],
        error: res.message,
      };
    }

    const rawMatches = Array.isArray(res.data?.FaceMatches) ? res.data.FaceMatches : [];
    const matches: SearchFacesMatch[] = rawMatches
      .map((m: any) => ({
        providerFaceId: String(m?.Face?.FaceId || '').trim(),
        similarity: Number(m?.Similarity ?? 0),
        externalImageId: m?.Face?.ExternalImageId ? String(m.Face.ExternalImageId) : null,
      }))
      .filter((m: SearchFacesMatch) => m.providerFaceId.length > 0 && Number.isFinite(m.similarity));

    return {
      ok: true,
      status: 'OK',
      matches,
    };
  }

  async deleteCollection(collectionId: string): Promise<DeleteCollectionResult> {
    const res = await this.callRekognition('DeleteCollection', {
      CollectionId: collectionId,
    });

    if (res.ok) {
      return { ok: true, status: 'DELETED' };
    }

    if (res.code === 'ResourceNotFoundException') {
      return { ok: true, status: 'NOT_FOUND' };
    }

    return {
      ok: false,
      status: 'ERROR',
      error: res.message,
    };
  }
}

export function getFaceSearchProvider(
  env: Record<string, string | undefined> = process.env
): FaceSearchProvider {
  const configuredProvider = String(env.FACE_SEARCH_PROVIDER || 'aws-rekognition')
    .trim()
    .toLowerCase();
  const region = (env.AWS_REKOGNITION_REGION || DEFAULT_REKOGNITION_REGION).trim();
  const accessKeyId = (env.AWS_REKOGNITION_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (env.AWS_REKOGNITION_SECRET_ACCESS_KEY || '').trim();
  const sessionToken = (env.AWS_REKOGNITION_SESSION_TOKEN || '').trim() || undefined;

  if (configuredProvider === 'aws-rekognition' && accessKeyId && secretAccessKey) {
    return new AwsRekognitionProvider({
      accessKeyId,
      secretAccessKey,
      region,
      sessionToken,
    });
  }

  return new UnconfiguredFaceSearchProvider(region);
}
