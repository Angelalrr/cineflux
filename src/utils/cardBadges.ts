import type { MediaItem } from '../types/tmdb';
import { inferMediaType } from './mediaHelpers';

export type CardEditorialBadgeKind = 'new-season' | 'recently-added' | 'popular';

export interface CardEditorialBadge {
  kind: CardEditorialBadgeKind;
  label: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const TOP10_SCALE_STEPS = [
  1.0,
  0.93,
  0.87,
  0.81,
  0.76,
  0.71,
  0.66,
  0.62,
  0.58,
  0.54,
] as const;

/**
 * Classifies clean editorial status badges strictly from TMDB metadata without emojis.
 */
export function getCardEditorialBadge(
  item: MediaItem,
  nowMs = Date.now()
): CardEditorialBadge | null {
  const mediaType = inferMediaType(item);
  const rawDate = item.release_date || item.first_air_date;
  const parsedMs = rawDate ? Date.parse(`${rawDate}T12:00:00Z`) : Number.NaN;

  if (Number.isFinite(parsedMs)) {
    const ageDays = (nowMs - parsedMs) / DAY_MS;
    if (ageDays >= -7 && ageDays <= 45) {
      return mediaType === 'tv'
        ? { kind: 'new-season', label: 'Nueva temporada' }
        : { kind: 'recently-added', label: 'Recién agregada' };
    }
    if (
      mediaType === 'tv' &&
      ageDays > 45 &&
      ageDays <= 180 &&
      (item.popularity ?? 0) >= 60
    ) {
      return { kind: 'new-season', label: 'Nueva temporada' };
    }
  }

  if (
    (item.popularity ?? 0) >= 320 ||
    ((item.vote_count ?? 0) >= 8500 && (item.vote_average ?? 0) >= 8.2)
  ) {
    return { kind: 'popular', label: 'Muy vista' };
  }

  return null;
}

/**
 * Returns progressive descending scale factors for Top 10 ranks (#1 monumental -> #10 compact).
 */
export function getTop10ScaleFactor(rank: number): number {
  if (!Number.isFinite(rank) || rank < 1) return TOP10_SCALE_STEPS[0];
  const idx = Math.min(TOP10_SCALE_STEPS.length - 1, Math.floor(rank) - 1);
  return TOP10_SCALE_STEPS[idx];
}

/**
 * Returns stepped poster container height in pixels for Top 10 ranks aligned at bottom.
 */
export function getTop10CardHeightPx(rank: number, isDesktop = true): number {
  const baseMax = isDesktop ? 220 : 174;
  return Math.round(baseMax * getTop10ScaleFactor(rank));
}
