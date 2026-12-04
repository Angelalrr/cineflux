export interface SkipSegmentRange {
  start: number;
  end: number | null;
}

export interface SkipSegments {
  intro?: SkipSegmentRange;
  recap?: SkipSegmentRange;
  credits?: SkipSegmentRange;
  postCredits?: SkipSegmentRange;
  preview?: SkipSegmentRange;
  source?: 'theintrodb' | 'introdb' | 'merged';
}

interface TheIntroDbEntry {
  start_ms?: number | null;
  end_ms?: number | null;
  confidence?: number;
}

export interface TheIntroDbResponse {
  intro?: TheIntroDbEntry[];
  recap?: TheIntroDbEntry[];
  credits?: TheIntroDbEntry[];
  preview?: TheIntroDbEntry[];
}

interface IntroDbSegmentEntry {
  start_sec?: number | null;
  end_sec?: number | null;
  start_ms?: number | null;
  end_ms?: number | null;
}

export interface IntroDbResponse {
  intro?: IntroDbSegmentEntry | null;
  recap?: IntroDbSegmentEntry | null;
  outro?: IntroDbSegmentEntry | null;
  post_credits?: IntroDbSegmentEntry | null;
}

export interface FetchSkipSegmentsParams {
  tmdbId: number;
  imdbId?: string | null;
  mediaType: 'movie' | 'series';
  season?: number;
  episode?: number;
}

export type ActiveSkipPrompt =
  | {
      kind: 'recap' | 'intro';
      label: string;
      targetTime: number;
    }
  | {
      kind: 'postCredits';
      label: string;
      targetTime: number;
    }
  | {
      kind: 'credits';
      label: string;
      targetTime: number | null;
    };

const THEINTRODB_BASE = 'https://api.theintrodb.org/v4/media';
const INTRODB_BASE = 'https://api.introdb.app/segments';

const segmentsCache = new Map<string, SkipSegments>();
const inFlightSegments = new Map<string, Promise<SkipSegments>>();

function msToSecondsRange(
  entry?: TheIntroDbEntry | null,
  options?: { allowNullStartAsZero?: boolean; minStartSec?: number }
): SkipSegmentRange | undefined {
  if (!entry) return undefined;
  const allowNullZero = options?.allowNullStartAsZero ?? false;
  const minStartSec = options?.minStartSec ?? 0;

  let start: number;
  if (typeof entry.start_ms === 'number' && Number.isFinite(entry.start_ms)) {
    start = entry.start_ms / 1000;
  } else if (allowNullZero && entry.start_ms == null) {
    start = 0;
  } else {
    return undefined;
  }

  if (start < 0 || start < minStartSec) return undefined;
  if (!allowNullZero && start === 0) return undefined;

  const end =
    typeof entry.end_ms === 'number' && Number.isFinite(entry.end_ms)
      ? Math.max(start, entry.end_ms / 1000)
      : null;

  if (end !== null && end <= start) return undefined;
  return { start, end };
}

function pickBestTheIntroDbEntry(
  list?: TheIntroDbEntry[],
  options?: { allowNullStartAsZero?: boolean; minStartSec?: number }
): SkipSegmentRange | undefined {
  if (!Array.isArray(list) || list.length === 0) return undefined;
  const sorted = [...list].sort(
    (a, b) => (b.confidence ?? 1) - (a.confidence ?? 1)
  );
  for (const item of sorted) {
    const parsed = msToSecondsRange(item, options);
    if (parsed) return parsed;
  }
  return undefined;
}

function introDbEntryToRange(
  entry?: IntroDbSegmentEntry | null,
  options?: { allowNullStartAsZero?: boolean; minStartSec?: number }
): SkipSegmentRange | undefined {
  if (!entry) return undefined;
  const allowNullZero = options?.allowNullStartAsZero ?? false;
  const minStartSec = options?.minStartSec ?? 0;

  let start: number;
  if (typeof entry.start_sec === 'number' && Number.isFinite(entry.start_sec)) {
    start = entry.start_sec;
  } else if (typeof entry.start_ms === 'number' && Number.isFinite(entry.start_ms)) {
    start = entry.start_ms / 1000;
  } else if (allowNullZero && entry.start_sec == null && entry.start_ms == null) {
    start = 0;
  } else {
    return undefined;
  }

  if (start < 0 || start < minStartSec) return undefined;
  if (!allowNullZero && start === 0) return undefined;

  const end =
    typeof entry.end_sec === 'number' && Number.isFinite(entry.end_sec)
      ? Math.max(start, entry.end_sec)
      : typeof entry.end_ms === 'number' && Number.isFinite(entry.end_ms)
        ? Math.max(start, entry.end_ms / 1000)
        : null;

  if (end !== null && end <= start) return undefined;
  return { start, end };
}

export function normalizeTheIntroDbResponse(
  data: TheIntroDbResponse | null | undefined
): SkipSegments {
  if (!data || typeof data !== 'object') return {};
  const intro = pickBestTheIntroDbEntry(data.intro, { allowNullStartAsZero: true });
  const recap = pickBestTheIntroDbEntry(data.recap, { allowNullStartAsZero: true });
  const credits = pickBestTheIntroDbEntry(data.credits, {
    allowNullStartAsZero: false,
    minStartSec: 120.001,
  });
  const preview = pickBestTheIntroDbEntry(data.preview, {
    allowNullStartAsZero: false,
    minStartSec: 120.001,
  });

  const out: SkipSegments = {};
  if (intro) out.intro = intro;
  if (recap) out.recap = recap;
  if (credits) out.credits = credits;
  if (preview) out.preview = preview;
  if (intro || recap || credits || preview) {
    out.source = 'theintrodb';
  }
  return out;
}

export function normalizeIntroDbResponse(
  data: IntroDbResponse | null | undefined
): SkipSegments {
  if (!data || typeof data !== 'object') return {};
  const intro = introDbEntryToRange(data.intro, { allowNullStartAsZero: true });
  const recap = introDbEntryToRange(data.recap, { allowNullStartAsZero: true });
  const credits = introDbEntryToRange(data.outro, {
    allowNullStartAsZero: false,
    minStartSec: 120.001,
  });
  const postCredits = introDbEntryToRange(data.post_credits, {
    allowNullStartAsZero: false,
    minStartSec: 120.001,
  });

  const out: SkipSegments = {};
  if (intro) out.intro = intro;
  if (recap) out.recap = recap;
  if (credits) out.credits = credits;
  if (postCredits) out.postCredits = postCredits;
  if (intro || recap || credits || postCredits) {
    out.source = 'introdb';
  }
  return out;
}

export function mergeSkipSegments(
  primary: SkipSegments,
  fallback: SkipSegments
): SkipSegments {
  const merged: SkipSegments = {
    intro: primary.intro ?? fallback.intro,
    recap: primary.recap ?? fallback.recap,
    credits: primary.credits ?? fallback.credits,
    postCredits: primary.postCredits ?? fallback.postCredits,
    preview: primary.preview ?? fallback.preview,
  };

  const hasPrimary = Boolean(
    primary.intro || primary.recap || primary.credits || primary.preview
  );
  const hasFallback = Boolean(
    fallback.intro || fallback.recap || fallback.credits || fallback.postCredits
  );

  if (hasPrimary && hasFallback) merged.source = 'merged';
  else if (hasPrimary) merged.source = primary.source ?? 'theintrodb';
  else if (hasFallback) merged.source = fallback.source ?? 'introdb';

  return merged;
}

export function hasUsableSkipSegments(segments: SkipSegments): boolean {
  return Boolean(
    segments.intro || segments.recap || segments.credits || segments.postCredits
  );
}

export function getActiveSkipPrompt(
  segments: SkipSegments,
  currentTime: number,
  mediaType: 'movie' | 'series'
): ActiveSkipPrompt | null {
  if (!Number.isFinite(currentTime) || currentTime < 0) return null;

  if (
    segments.recap &&
    segments.recap.end !== null &&
    currentTime >= segments.recap.start &&
    currentTime <= segments.recap.end - 1
  ) {
    return {
      kind: 'recap',
      label: 'Omitir resumen',
      targetTime: segments.recap.end,
    };
  }

  if (
    segments.intro &&
    segments.intro.end !== null &&
    currentTime >= segments.intro.start &&
    currentTime <= segments.intro.end - 1
  ) {
    return {
      kind: 'intro',
      label: 'Omitir intro',
      targetTime: segments.intro.end,
    };
  }

  if (mediaType === 'movie') {
    if (
      segments.credits &&
      currentTime >= segments.credits.start &&
      (segments.credits.end === null || currentTime < segments.credits.end - 1)
    ) {
      if (
        segments.postCredits &&
        segments.postCredits.start > currentTime + 1
      ) {
        return {
          kind: 'postCredits',
          label: 'Saltar créditos',
          targetTime: segments.postCredits.start,
        };
      }
      return {
        kind: 'credits',
        label: 'Saltar créditos',
        targetTime: segments.credits.end,
      };
    }
  }

  return null;
}

export function shouldShowNextEpisodeCard(
  segments: SkipSegments,
  currentTime: number,
  duration: number,
  mediaType: 'movie' | 'series',
  options?: {
    isSwappingSource?: boolean;
    endedForNext?: boolean;
  }
): boolean {
  if (mediaType !== 'series') return false;
  if (options?.isSwappingSource) return false;
  if (options?.endedForNext) return true;

  const isValidPlayback =
    Number.isFinite(duration) &&
    duration > 90 &&
    Number.isFinite(currentTime) &&
    currentTime > 60 &&
    !options?.isSwappingSource;

  if (!isValidPlayback) return false;

  const creditsStart = segments.credits?.start;
  const hasValidCredits =
    typeof creditsStart === 'number' &&
    Number.isFinite(creditsStart) &&
    creditsStart > 120 &&
    creditsStart >= duration * 0.55;

  if (hasValidCredits && creditsStart !== undefined) {
    return currentTime >= creditsStart;
  }

  return duration - currentTime <= 35 && duration - currentTime >= 0;
}

async function fetchTheIntroDb(
  params: FetchSkipSegmentsParams
): Promise<SkipSegments> {
  const url = new URL(THEINTRODB_BASE);
  if (params.tmdbId > 0) {
    url.searchParams.set('tmdb_id', String(params.tmdbId));
  } else if (params.imdbId && /^tt\d+$/.test(params.imdbId)) {
    url.searchParams.set('imdb_id', params.imdbId);
  } else {
    return {};
  }

  if (params.mediaType === 'series') {
    url.searchParams.set('season', String(params.season ?? 1));
    url.searchParams.set('episode', String(params.episode ?? 1));
  }

  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal:
        typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
          ? AbortSignal.timeout(5000)
          : undefined,
    });
    if (!res.ok) return {};
    const data = (await res.json()) as TheIntroDbResponse;
    return normalizeTheIntroDbResponse(data);
  } catch {
    return {};
  }
}

async function fetchIntroDbFallback(
  params: FetchSkipSegmentsParams
): Promise<SkipSegments> {
  if (!params.imdbId || !/^tt\d+$/.test(params.imdbId)) {
    return {};
  }

  const url = new URL(INTRODB_BASE);
  url.searchParams.set('imdb_id', params.imdbId);
  if (params.mediaType === 'series') {
    url.searchParams.set('season', String(params.season ?? 1));
    url.searchParams.set('episode', String(params.episode ?? 1));
  } else {
    url.searchParams.set('is_movie', 'true');
  }

  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal:
        typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
          ? AbortSignal.timeout(5000)
          : undefined,
    });
    if (!res.ok) return {};
    const data = (await res.json()) as IntroDbResponse;
    return normalizeIntroDbResponse(data);
  } catch {
    return {};
  }
}

export async function fetchSkipSegments(
  params: FetchSkipSegmentsParams
): Promise<SkipSegments> {
  const cacheKey = `${params.mediaType}-${params.tmdbId}-${params.imdbId ?? 'none'}-s${params.season ?? 0}-e${params.episode ?? 0}`;
  const cached = segmentsCache.get(cacheKey);
  if (cached) return cached;

  const existing = inFlightSegments.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    const primary = await fetchTheIntroDb(params);
    if (hasUsableSkipSegments(primary)) {
      segmentsCache.set(cacheKey, primary);
      return primary;
    }

    const hasImdb = Boolean(params.imdbId && /^tt\d+$/.test(params.imdbId));
    const fallback = hasImdb ? await fetchIntroDbFallback(params) : {};
    const combined = mergeSkipSegments(primary, fallback);
    segmentsCache.set(cacheKey, combined);
    return combined;
  })().finally(() => {
    inFlightSegments.delete(cacheKey);
  });

  inFlightSegments.set(cacheKey, task);
  return task;
}
