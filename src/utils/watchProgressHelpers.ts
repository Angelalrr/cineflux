import type { MediaItem } from '../types/tmdb';
import { getMediaTitle, inferMediaType } from './mediaHelpers';

export interface EpisodeProgressEntry {
  currentTime: number;
  duration: number;
  progressPercent: number;
  completed?: boolean;
  updatedAt: number;
}

export interface WatchProgressItem {
  tmdbId: number;
  imdbId?: string | null;
  mediaType: 'movie' | 'tv';
  title: string;
  backdrop_path: string | null;
  poster_path: string | null;
  vote_average: number;
  genre_ids: number[];
  currentTime: number;
  duration: number;
  progressPercent: number;
  season?: number;
  episode?: number;
  episodeName?: string;
  updatedAt: number;
  episodeProgress?: Record<string, EpisodeProgressEntry>;
}

export type WatchProgressMap = Record<string, WatchProgressItem>;

export interface SaveProgressPayload {
  item: MediaItem;
  imdbId?: string | null;
  mediaType: 'movie' | 'series';
  currentTime: number;
  duration: number;
  season?: number;
  episode?: number;
  episodeName?: string;
  nextEpisode?: {
    season: number;
    episode: number;
    episodeName?: string;
  } | null;
  now?: number;
}

export const COMPLETION_THRESHOLD_PERCENT = 94;
export const MIN_RESUME_SECONDS = 10;

export function getWatchProgressStorageKey(profileId: string | null): string {
  return profileId ? `cineflux_progress_${profileId}` : 'cineflux_progress_default';
}

export function getWatchProgressKey(
  tmdbId: number,
  mediaType: 'movie' | 'tv'
): string {
  return `${mediaType}-${tmdbId}`;
}

export function getEpisodeKey(season: number, episode: number): string {
  return `${season}:${episode}`;
}

export function computeProgressPercent(
  currentTime: number,
  duration: number
): number {
  if (
    !Number.isFinite(currentTime) ||
    !Number.isFinite(duration) ||
    duration <= 0
  ) {
    return 0;
  }
  const pct = (Math.max(0, currentTime) / duration) * 100;
  return Math.max(0, Math.min(100, Math.round(pct * 10) / 10));
}

export function parseWatchProgressStorage(
  raw: string | null
): WatchProgressMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: WatchProgressMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!value || typeof value !== 'object') continue;
      const entry = value as Partial<WatchProgressItem>;
      if (
        typeof entry.tmdbId === 'number' &&
        (entry.mediaType === 'movie' || entry.mediaType === 'tv') &&
        typeof entry.title === 'string' &&
        typeof entry.updatedAt === 'number'
      ) {
        clean[key] = {
          tmdbId: entry.tmdbId,
          imdbId: entry.imdbId ?? null,
          mediaType: entry.mediaType,
          title: entry.title,
          backdrop_path: entry.backdrop_path ?? null,
          poster_path: entry.poster_path ?? null,
          vote_average:
            typeof entry.vote_average === 'number' ? entry.vote_average : 0,
          genre_ids: Array.isArray(entry.genre_ids) ? entry.genre_ids : [],
          currentTime:
            typeof entry.currentTime === 'number' &&
            Number.isFinite(entry.currentTime)
              ? Math.max(0, entry.currentTime)
              : 0,
          duration:
            typeof entry.duration === 'number' && Number.isFinite(entry.duration)
              ? Math.max(0, entry.duration)
              : 0,
          progressPercent:
            typeof entry.progressPercent === 'number' &&
            Number.isFinite(entry.progressPercent)
              ? Math.max(0, Math.min(100, entry.progressPercent))
              : 0,
          season: entry.season,
          episode: entry.episode,
          episodeName: entry.episodeName,
          updatedAt: entry.updatedAt,
          episodeProgress: entry.episodeProgress,
        };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function upsertWatchProgress(
  map: WatchProgressMap,
  payload: SaveProgressPayload
): WatchProgressMap {
  const tmdbType: 'movie' | 'tv' =
    payload.mediaType === 'series' ? 'tv' : 'movie';
  const key = getWatchProgressKey(payload.item.id, tmdbType);
  const existing = map[key];
  const now = payload.now ?? Date.now();
  const safeDuration =
    Number.isFinite(payload.duration) && payload.duration > 0
      ? payload.duration
      : 0;
  const safeTime =
    Number.isFinite(payload.currentTime) && payload.currentTime >= 0
      ? payload.currentTime
      : 0;

  if (safeDuration <= 0) {
    return map;
  }

  const percent = computeProgressPercent(safeTime, safeDuration);

  // Movie finished (>94%): remove from Continuar viendo
  if (tmdbType === 'movie') {
    if (percent > COMPLETION_THRESHOLD_PERCENT) {
      if (!existing) return map;
      const next = { ...map };
      delete next[key];
      return next;
    }

    if (safeTime < 2 && !existing) {
      return map;
    }

    const updatedItem: WatchProgressItem = {
      tmdbId: payload.item.id,
      imdbId: payload.imdbId ?? existing?.imdbId ?? null,
      mediaType: 'movie',
      title: getMediaTitle(payload.item),
      backdrop_path: payload.item.backdrop_path ?? existing?.backdrop_path ?? null,
      poster_path: payload.item.poster_path ?? existing?.poster_path ?? null,
      vote_average: payload.item.vote_average ?? existing?.vote_average ?? 0,
      genre_ids: payload.item.genre_ids ?? existing?.genre_ids ?? [],
      currentTime: safeTime,
      duration: safeDuration,
      progressPercent: percent,
      updatedAt: now,
    };

    return {
      ...map,
      [key]: updatedItem,
    };
  }

  // Series handling
  const season = payload.season ?? 1;
  const episode = payload.episode ?? 1;
  const epKey = getEpisodeKey(season, episode);
  const isCompleted = percent > COMPLETION_THRESHOLD_PERCENT;

  const updatedEpisodes: Record<string, EpisodeProgressEntry> = {
    ...(existing?.episodeProgress ?? {}),
    [epKey]: {
      currentTime: isCompleted ? safeDuration : safeTime,
      duration: safeDuration,
      progressPercent: isCompleted ? 100 : percent,
      completed: isCompleted,
      updatedAt: now,
    },
  };

  if (isCompleted) {
    if (payload.nextEpisode) {
      const nextEpKey = getEpisodeKey(
        payload.nextEpisode.season,
        payload.nextEpisode.episode
      );
      const existingNextEp = updatedEpisodes[nextEpKey];
      const nextEpDuration = existingNextEp?.duration ?? safeDuration;
      const updatedItem: WatchProgressItem = {
        tmdbId: payload.item.id,
        imdbId: payload.imdbId ?? existing?.imdbId ?? null,
        mediaType: 'tv',
        title: getMediaTitle(payload.item),
        backdrop_path:
          payload.item.backdrop_path ?? existing?.backdrop_path ?? null,
        poster_path: payload.item.poster_path ?? existing?.poster_path ?? null,
        vote_average: payload.item.vote_average ?? existing?.vote_average ?? 0,
        genre_ids: payload.item.genre_ids ?? existing?.genre_ids ?? [],
        currentTime: 0,
        duration: nextEpDuration,
        progressPercent: 0,
        season: payload.nextEpisode.season,
        episode: payload.nextEpisode.episode,
        episodeName: payload.nextEpisode.episodeName,
        updatedAt: now,
        episodeProgress: updatedEpisodes,
      };
      return {
        ...map,
        [key]: updatedItem,
      };
    }

    // No next episode (series finale completed): keep completed episode history or remove from active bar
    if (!existing) return map;
    const next = { ...map };
    delete next[key];
    return next;
  }

  if (safeTime < 2 && !existing) {
    return map;
  }

  const updatedItem: WatchProgressItem = {
    tmdbId: payload.item.id,
    imdbId: payload.imdbId ?? existing?.imdbId ?? null,
    mediaType: 'tv',
    title: getMediaTitle(payload.item),
    backdrop_path: payload.item.backdrop_path ?? existing?.backdrop_path ?? null,
    poster_path: payload.item.poster_path ?? existing?.poster_path ?? null,
    vote_average: payload.item.vote_average ?? existing?.vote_average ?? 0,
    genre_ids: payload.item.genre_ids ?? existing?.genre_ids ?? [],
    currentTime: safeTime,
    duration: safeDuration,
    progressPercent: percent,
    season,
    episode,
    episodeName: payload.episodeName ?? existing?.episodeName,
    updatedAt: now,
    episodeProgress: updatedEpisodes,
  };

  return {
    ...map,
    [key]: updatedItem,
  };
}

export function removeWatchProgressEntry(
  map: WatchProgressMap,
  tmdbId: number,
  mediaType?: 'movie' | 'tv'
): WatchProgressMap {
  const next = { ...map };
  if (mediaType) {
    delete next[getWatchProgressKey(tmdbId, mediaType)];
  } else {
    delete next[getWatchProgressKey(tmdbId, 'movie')];
    delete next[getWatchProgressKey(tmdbId, 'tv')];
  }
  return next;
}

export function getSortedContinueWatching(
  map: WatchProgressMap,
  kidsMode = false
): WatchProgressItem[] {
  const items = Object.values(map).filter((entry) => {
    if (kidsMode) {
      const blocked = new Set([27, 53, 80, 10752, 10768]);
      if ((entry.genre_ids ?? []).some((id) => blocked.has(id))) {
        return false;
      }
    }
    if (entry.mediaType === 'movie') {
      return entry.progressPercent <= COMPLETION_THRESHOLD_PERCENT && entry.currentTime > 0;
    }
    return Boolean(entry.season && entry.episode);
  });

  return items.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function watchProgressToMediaItem(entry: WatchProgressItem): MediaItem {
  return {
    id: entry.tmdbId,
    media_type: entry.mediaType,
    title: entry.mediaType === 'movie' ? entry.title : undefined,
    name: entry.mediaType === 'tv' ? entry.title : undefined,
    overview: '',
    backdrop_path: entry.backdrop_path,
    poster_path: entry.poster_path,
    vote_average: entry.vote_average,
    genre_ids: entry.genre_ids,
  };
}

export function findWatchProgressForItem(
  map: WatchProgressMap,
  item: MediaItem
): WatchProgressItem | null {
  const type = inferMediaType(item);
  return map[getWatchProgressKey(item.id, type)] ?? null;
}

export function shouldAutoResume(
  saved: WatchProgressItem | null | undefined,
  mediaType: 'movie' | 'series',
  season?: number,
  episode?: number
): boolean {
  if (!saved) return false;
  if (saved.duration <= 0) return false;
  if (saved.currentTime <= MIN_RESUME_SECONDS) return false;
  if (saved.currentTime >= saved.duration * (COMPLETION_THRESHOLD_PERCENT / 100)) {
    return false;
  }

  if (mediaType === 'series') {
    if (
      saved.season !== undefined &&
      saved.episode !== undefined &&
      (saved.season !== (season ?? 1) || saved.episode !== (episode ?? 1))
    ) {
      return false;
    }
  }

  return true;
}

export function formatTimeMmSs(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatRemainingMinutes(
  currentTime: number,
  duration: number
): string | null {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const remainingSec = Math.max(0, duration - Math.max(0, currentTime));
  if (remainingSec < 60 && currentTime === 0) {
    return `${Math.max(1, Math.round(duration / 60))} min`;
  }
  const mins = Math.max(1, Math.ceil(remainingSec / 60));
  return `${mins} min restantes`;
}

export function formatResumeToastMessage(
  saved: WatchProgressItem
): string {
  const timeLabel = formatTimeMmSs(saved.currentTime);
  if (saved.mediaType === 'tv' && saved.season && saved.episode) {
    return `Reanudando T${saved.season}:E${saved.episode} desde ${timeLabel}`;
  }
  return `Reanudando desde ${timeLabel}`;
}
