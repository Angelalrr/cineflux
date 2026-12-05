export interface AmbientRgb {
  r: number;
  g: number;
  b: number;
}

export const GENRE_AMBIENT_COLORS: Record<number, AmbientRgb> = {
  28: { r: 196, g: 46, b: 38 }, // Acción
  12: { r: 46, g: 132, b: 102 }, // Aventura
  16: { r: 42, g: 142, b: 184 }, // Animación
  35: { r: 190, g: 122, b: 34 }, // Comedia
  80: { r: 48, g: 94, b: 112 }, // Crimen
  99: { r: 54, g: 122, b: 92 }, // Documental
  18: { r: 62, g: 96, b: 152 }, // Drama
  10751: { r: 48, g: 130, b: 202 }, // Familia
  14: { r: 116, g: 58, b: 176 }, // Fantasía
  36: { r: 146, g: 102, b: 54 }, // Historia
  27: { r: 152, g: 24, b: 38 }, // Terror
  10402: { r: 172, g: 58, b: 128 }, // Música
  9648: { r: 68, g: 82, b: 148 }, // Misterio
  10749: { r: 174, g: 52, b: 96 }, // Romance
  878: { r: 36, g: 112, b: 188 }, // Ciencia ficción
  10770: { r: 96, g: 104, b: 142 }, // Película de TV
  53: { r: 134, g: 38, b: 58 }, // Suspenso
  10752: { r: 126, g: 84, b: 48 }, // Bélica
  37: { r: 164, g: 98, b: 42 }, // Western
  10759: { r: 190, g: 58, b: 36 }, // Acción y Aventura TV
  10762: { r: 48, g: 148, b: 196 }, // Infantil TV
  10765: { r: 78, g: 86, b: 182 }, // Sci-Fi & Fantasía TV
};

export const DEFAULT_AMBIENT_RGB: AmbientRgb = { r: 188, g: 32, b: 42 };

const ambientColorCache = new Map<string, AmbientRgb>();

function clampChannel(val: number, min = 24, max = 220): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function getFallbackAmbientColor(genreIds?: number[]): AmbientRgb {
  if (genreIds && genreIds.length > 0) {
    for (const gid of genreIds) {
      const match = GENRE_AMBIENT_COLORS[gid];
      if (match) return match;
    }
  }
  return DEFAULT_AMBIENT_RGB;
}

export function formatAmbientRgb(rgb: AmbientRgb): string {
  return `rgb(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)})`;
}

export function formatAmbientRgba(rgb: AmbientRgb, alpha: number): string {
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  return `rgba(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)}, ${safeAlpha})`;
}

/**
 * Computes a lush atmospheric dominant RGB color from an RGBA pixel buffer (e.g. 8x8 canvas sample).
 */
export function computeDominantRgbFromPixels(
  data: ArrayLike<number>,
  fallbackIds?: number[]
): AmbientRgb {
  if (!data || data.length < 4) {
    return getFallbackAmbientColor(fallbackIds);
  }

  let totalWeight = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;

  let neutralWeight = 0;
  let nRSum = 0;
  let nGSum = 0;
  let nBSum = 0;

  for (let i = 0; i + 3 < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    if (a < 64) continue;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const delta = maxC - minC;

    // Track moderate-luminance pixels as fallback for monochrome imagery
    if (maxC >= 28 && minC <= 228) {
      neutralWeight += 1;
      nRSum += r;
      nGSum += g;
      nBSum += b;
    }

    // Filter out pitch-black shadows and blown-out highlights
    if (maxC < 26 || minC > 228) continue;

    const saturation = maxC > 0 ? delta / maxC : 0;
    const weight = 0.25 + saturation * 1.8;

    totalWeight += weight;
    rSum += r * weight;
    gSum += g * weight;
    bSum += b * weight;
  }

  if (totalWeight > 0) {
    return {
      r: clampChannel(rSum / totalWeight, 30, 215),
      g: clampChannel(gSum / totalWeight, 30, 215),
      b: clampChannel(bSum / totalWeight, 30, 215),
    };
  }

  if (neutralWeight > 0) {
    return {
      r: clampChannel(nRSum / neutralWeight, 36, 190),
      g: clampChannel(nGSum / neutralWeight, 36, 190),
      b: clampChannel(nBSum / neutralWeight, 36, 190),
    };
  }

  return getFallbackAmbientColor(fallbackIds);
}

/**
 * Safely samples an image URL via an 8x8 offscreen canvas with CORS isolation,
 * falling back to genre palette if CORS or loading fails. Never touches <video>.
 */
export async function extractDominantColor(
  imageUrl: string | null | undefined,
  genreIds?: number[]
): Promise<AmbientRgb> {
  const fallback = getFallbackAmbientColor(genreIds);
  if (!imageUrl || typeof window === 'undefined' || typeof document === 'undefined') {
    return fallback;
  }

  const cached = ambientColorCache.get(imageUrl);
  if (cached) return cached;

  return new Promise<AmbientRgb>((resolve) => {
    let settled = false;
    const finish = (rgb: AmbientRgb) => {
      if (settled) return;
      settled = true;
      ambientColorCache.set(imageUrl, rgb);
      resolve(rgb);
    };

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';

      const timer = window.setTimeout(() => finish(fallback), 2500);

      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 8;
          canvas.height = 8;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) {
            finish(fallback);
            return;
          }
          ctx.drawImage(img, 0, 0, 8, 8);
          const { data } = ctx.getImageData(0, 0, 8, 8);
          finish(computeDominantRgbFromPixels(data, genreIds));
        } catch {
          finish(fallback);
        }
      };

      img.onerror = () => {
        window.clearTimeout(timer);
        finish(fallback);
      };

      const separator = imageUrl.includes('?') ? '&' : '?';
      img.src = `${imageUrl}${separator}cineflux_ambient=1`;
    } catch {
      finish(fallback);
    }
  });
}
