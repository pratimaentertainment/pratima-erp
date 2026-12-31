'use client';

import {
  buildDerivativeFilename,
  computeScaledDimensions,
  isImageMimeOrName,
} from '@/lib/storage/derivative-utils';

export interface GeneratedDerivativeBlob {
  blob: Blob;
  fileName: string;
  mimeType: string;
  ext: 'webp' | 'jpg';
  width: number;
  height: number;
}

export type ClientDerivativeGenerationResult =
  | {
      skipped: true;
      reason: string;
    }
  | {
      skipped: false;
      originalWidth: number;
      originalHeight: number;
      aspectRatio: number;
      preview: GeneratedDerivativeBlob;
      watermarked: GeneratedDerivativeBlob;
    };

function encodeCanvasBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/jpeg' | 'image/webp',
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function canvasToBlobWithFallback(
  canvas: HTMLCanvasElement,
  quality: number,
  preferredFormat: 'jpeg' | 'webp' = 'webp'
): Promise<{ blob: Blob; ext: 'webp' | 'jpg'; mimeType: string }> {
  if (preferredFormat === 'jpeg') {
    const jpegBlob = await encodeCanvasBlob(canvas, 'image/jpeg', quality);
    if (jpegBlob && jpegBlob.size > 0) {
      return { blob: jpegBlob, ext: 'jpg', mimeType: 'image/jpeg' };
    }
    const webpFallback = await encodeCanvasBlob(canvas, 'image/webp', quality);
    if (webpFallback && webpFallback.size > 0) {
      return { blob: webpFallback, ext: 'webp', mimeType: 'image/webp' };
    }
    throw new Error('Canvas failed to encode derivative image blob.');
  }

  const webpBlob = await encodeCanvasBlob(canvas, 'image/webp', quality);
  if (webpBlob && webpBlob.size > 0 && webpBlob.type === 'image/webp') {
    return { blob: webpBlob, ext: 'webp', mimeType: 'image/webp' };
  }
  const jpegFallback = await encodeCanvasBlob(canvas, 'image/jpeg', quality);
  if (jpegFallback && jpegFallback.size > 0) {
    return { blob: jpegFallback, ext: 'jpg', mimeType: 'image/jpeg' };
  }
  throw new Error('Canvas failed to encode derivative image blob.');
}

function drawRepeatingStudioWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  watermarkText: string
) {
  const cleanLabel = (watermarkText || 'STUDIO PROOF').trim().slice(0, 48).toUpperCase();
  const baseFontSize = Math.max(16, Math.round(Math.min(width, height) * 0.032));
  const stepX = Math.max(240, baseFontSize * 12);
  const stepY = Math.max(180, baseFontSize * 8);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-Math.PI / 6);

  ctx.font = `700 ${baseFontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const diagonalSpan = Math.ceil(Math.hypot(width, height));
  for (let y = -diagonalSpan; y <= diagonalSpan; y += stepY) {
    for (let x = -diagonalSpan; x <= diagonalSpan; x += stepX) {
      ctx.lineWidth = Math.max(2, Math.round(baseFontSize * 0.14));
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.strokeText(cleanLabel, x, y);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.fillText(cleanLabel, x, y);
    }
  }

  ctx.restore();
}

async function decodeImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => {
        try {
          bitmap.close();
        } catch {
          // ignore cleanup failure
        }
      },
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Browser could not decode image element.'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Generates both a clean ~1600px `preview/` derivative and a burned-in `watermarked/`
 * derivative purely inside the browser using Canvas, releasing bitmap & canvas memory immediately.
 */
export async function generateClientImageDerivatives(
  file: File,
  options: {
    watermarkText: string;
    maxDimension?: number;
    quality?: number;
  }
): Promise<ClientDerivativeGenerationResult> {
  if (!isImageMimeOrName(file.type, file.name)) {
    return {
      skipped: true,
      reason: 'Non-raster or RAW media file skipped for Canvas derivative generation.',
    };
  }

  const maxDimension = options.maxDimension ?? 1600;
  const quality = options.quality ?? 0.82;
  let decoded: Awaited<ReturnType<typeof decodeImageSource>> | null = null;
  let canvas: HTMLCanvasElement | null = null;

  try {
    decoded = await decodeImageSource(file);
    const { width: origW, height: origH } = decoded;
    if (!origW || !origH) {
      return { skipped: true, reason: 'Decoded image has empty dimensions.' };
    }

    const scaled = computeScaledDimensions(origW, origH, maxDimension);
    canvas = document.createElement('canvas');
    canvas.width = scaled.width;
    canvas.height = scaled.height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { skipped: true, reason: '2D canvas context unavailable.' };
    }

    // Pass 1: Clean preview in JPEG (0.84) for direct AWS Rekognition compatibility
    ctx.drawImage(decoded.source, 0, 0, scaled.width, scaled.height);
    const previewQuality = Math.min(0.95, Math.max(0.5, options.quality ?? 0.84));
    const previewEncoded = await canvasToBlobWithFallback(canvas, previewQuality, 'jpeg');

    // Pass 2: Compact burned-in watermark copy in WebP (with JPEG fallback)
    drawRepeatingStudioWatermark(ctx, scaled.width, scaled.height, options.watermarkText);
    const watermarkedEncoded = await canvasToBlobWithFallback(canvas, quality, 'webp');

    return {
      skipped: false,
      originalWidth: origW,
      originalHeight: origH,
      aspectRatio: Number((origW / origH).toFixed(3)),
      preview: {
        blob: previewEncoded.blob,
        fileName: buildDerivativeFilename(file.name, 'preview', previewEncoded.ext),
        mimeType: previewEncoded.mimeType,
        ext: previewEncoded.ext,
        width: scaled.width,
        height: scaled.height,
      },
      watermarked: {
        blob: watermarkedEncoded.blob,
        fileName: buildDerivativeFilename(file.name, 'watermarked', watermarkedEncoded.ext),
        mimeType: watermarkedEncoded.mimeType,
        ext: watermarkedEncoded.ext,
        width: scaled.width,
        height: scaled.height,
      },
    };
  } catch (err: any) {
    return {
      skipped: true,
      reason: err?.message || 'Unable to decode image for Canvas derivative generation.',
    };
  } finally {
    decoded?.cleanup();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
