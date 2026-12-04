import { AVAILABLE_FAVORITE_GENRES } from '../types/profile';
import type { MediaItem } from '../types/tmdb';
import { inferMediaType } from './mediaHelpers';
import { filterKidsMedia } from './profileHelpers';
import {
  getWatchProgressKey,
  type WatchProgressMap,
} from './watchProgressHelpers';

function expandFavoriteGenreIds(favoriteGenres: number[]): Set<number> {
  const expanded = new Set<number>(favoriteGenres);
  for (const gid of favoriteGenres) {
    const spec = AVAILABLE_FAVORITE_GENRES.find((g) => g.id === gid);
    if (spec?.tvGenreId) expanded.add(spec.tvGenreId);
  }
  return expanded;
}

export function pickSmartShuffleItem(params: {
  pool: MediaItem[];
  favoriteGenres: number[];
  kidsMode: boolean;
  progressMap: WatchProgressMap;
  excludeKeys?: Set<string>;
  randomFn?: () => number;
}): MediaItem | null {
  const {
    pool,
    favoriteGenres,
    kidsMode,
    progressMap,
    excludeKeys,
    randomFn = Math.random,
  } = params;

  const base = kidsMode ? filterKidsMedia(pool) : pool;
  const deduped: MediaItem[] = [];
  const seen = new Set<string>();

  for (const item of base) {
    const type = inferMediaType(item);
    const key = getWatchProgressKey(item.id, type);
    if (seen.has(key)) continue;
    seen.add(key);

    if (excludeKeys?.has(key)) continue;
    const saved = progressMap[key];
    if (saved && saved.progressPercent >= 90) continue;
    if ((item.vote_average ?? 0) < 7.0) continue;
    if (!item.backdrop_path && !item.poster_path) continue;

    deduped.push(item);
  }

  if (deduped.length === 0) {
    return null;
  }

  const favSet = expandFavoriteGenreIds(favoriteGenres);
  const genreMatched =
    favSet.size > 0
      ? deduped.filter((item) =>
          (item.genre_ids ?? []).some((gid) => favSet.has(gid))
        )
      : [];

  const candidates = genreMatched.length > 0 ? genreMatched : deduped;
  const idx = Math.min(
    candidates.length - 1,
    Math.max(0, Math.floor(randomFn() * candidates.length))
  );
  return candidates[idx] ?? null;
}
