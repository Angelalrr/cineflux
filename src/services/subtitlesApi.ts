import { parseSrtOrVtt, type SubtitleCue } from '../utils/subtitleParser';

export const WYZIE_API_KEY_STORAGE = 'cineflux_wyzie_api_key_v1';

export interface WyzieSubtitleTrack {
  id: string;
  url: string;
  format?: string;
  display: string;
  language: string;
  isHearingImpaired?: boolean;
  source?: string;
}

export function getStoredWyzieApiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(WYZIE_API_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function setStoredWyzieApiKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = key.trim();
    if (trimmed) {
      window.localStorage.setItem(WYZIE_API_KEY_STORAGE, trimmed);
    } else {
      window.localStorage.removeItem(WYZIE_API_KEY_STORAGE);
    }
  } catch {
    // Ignore storage quota issues cleanly
  }
}

export function buildWyzieVttUrl(rawTrackUrl: string): string {
  try {
    const url = new URL(rawTrackUrl);
    url.searchParams.set('to', 'vtt');
    return url.toString();
  } catch {
    const sep = rawTrackUrl.includes('?') ? '&' : '?';
    return `${rawTrackUrl}${sep}to=vtt`;
  }
}

export async function searchWyzieSubtitles(params: {
  imdbId?: string | null;
  tmdbId: number;
  mediaType: 'movie' | 'series';
  season?: number;
  episode?: number;
  apiKey: string;
}): Promise<WyzieSubtitleTrack[]> {
  const cleanKey = params.apiKey.trim();
  if (!cleanKey) {
    throw new Error('Ingresa tu API Key gratuita de Wyzie Subs.');
  }

  const targetId =
    params.imdbId && /^tt\d+$/.test(params.imdbId)
      ? params.imdbId
      : String(params.tmdbId);

  const url = new URL('https://sub.wyzie.io/search');
  url.searchParams.set('id', targetId);
  url.searchParams.set('language', 'es,en');
  url.searchParams.set('key', cleanKey);

  if (params.mediaType === 'series') {
    url.searchParams.set('season', String(params.season ?? 1));
    url.searchParams.set('episode', String(params.episode ?? 1));
  }

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error('API Key de Wyzie inválida o expirada.');
    }
    throw new Error(`No se pudieron buscar subtítulos (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as unknown;
  if (!Array.isArray(data)) return [];

  return data
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item && typeof item === 'object' && typeof (item as { url?: unknown }).url === 'string')
    )
    .map((item, idx) => ({
      id: String(item.id ?? `wyzie-${idx}`),
      url: String(item.url),
      format: typeof item.format === 'string' ? item.format : undefined,
      display: String(item.display ?? item.language ?? 'Subtítulo'),
      language: String(item.language ?? '').toLowerCase(),
      isHearingImpaired: Boolean(item.isHearingImpaired),
      source: typeof item.source === 'string' ? item.source : undefined,
    }));
}

export async function fetchWyzieVttCues(trackUrl: string): Promise<SubtitleCue[]> {
  const vttUrl = buildWyzieVttUrl(trackUrl);
  const res = await fetch(vttUrl, { method: 'GET' });
  if (!res.ok) {
    throw new Error(`No se pudo descargar el subtítulo (HTTP ${res.status}).`);
  }
  const text = await res.text();
  const cues = parseSrtOrVtt(text);
  if (cues.length === 0) {
    throw new Error('El archivo de subtítulos no contiene líneas válidas.');
  }
  return cues;
}
