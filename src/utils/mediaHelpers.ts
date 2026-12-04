import type { Genre, MediaItem, MediaType, VideoResult } from '../types/tmdb';

export function inferMediaType(item: MediaItem, fallback: MediaType = 'movie'): MediaType {
  if (item.media_type === 'tv' || item.media_type === 'movie') {
    return item.media_type;
  }
  if (item.first_air_date !== undefined && item.release_date === undefined) {
    return 'tv';
  }
  if (item.name !== undefined && item.title === undefined) {
    return 'tv';
  }
  return fallback;
}

export function getMediaTitle(item: MediaItem): string {
  return (
    item.title ||
    item.name ||
    item.original_title ||
    item.original_name ||
    'Título disponible en Netflix'
  );
}

export function getReleaseYear(item: MediaItem): string {
  const rawDate = item.release_date || item.first_air_date || '';
  if (rawDate.length >= 4) {
    return rawDate.slice(0, 4);
  }
  return '2025';
}

export function computeMatchScore(voteAverage: number, id = 0): number {
  if (!Number.isFinite(voteAverage) || voteAverage <= 0) {
    return 88 + (Math.abs(id) % 10);
  }
  const scaled = Math.round(voteAverage * 10 + 12);
  return Math.max(72, Math.min(99, scaled));
}

export function getAgeRating(item: MediaItem): string {
  if (item.adult) return '18+';
  const genres = item.genre_ids ?? [];
  // Crime (80), Horror (27), War (10752), Thriller (53) -> 16+ or 18+
  if (genres.includes(27)) return '18+';
  if (genres.includes(80) || genres.includes(53) || genres.includes(10752)) return '16+';
  if (genres.includes(10751) || genres.includes(16)) return '7+';
  return '13+';
}

export function getProgressPercent(id: number): number {
  const raw = ((Math.abs(id) * 37) % 68) + 18;
  return Math.min(88, Math.max(18, raw));
}

export function resolveGenreNames(
  item: MediaItem,
  genreMap: Record<number, string>,
  fallbackGenres?: Genre[],
  limit = 3
): string[] {
  if (fallbackGenres && fallbackGenres.length > 0) {
    return fallbackGenres.slice(0, limit).map((g) => g.name);
  }
  const ids = item.genre_ids ?? [];
  const resolved: string[] = [];
  for (const id of ids) {
    const name = genreMap[id];
    if (name && !resolved.includes(name)) {
      resolved.push(name);
    }
    if (resolved.length >= limit) break;
  }
  return resolved;
}

export function filterValidMedia(
  items: MediaItem[],
  requireBothImages = false
): MediaItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!item || item.media_type === 'person') return false;
    const hasBackdrop = Boolean(item.backdrop_path);
    const hasPoster = Boolean(item.poster_path);
    if (requireBothImages ? !(hasBackdrop && hasPoster) : !(hasBackdrop || hasPoster)) {
      return false;
    }
    const type = inferMediaType(item);
    const key = `${type}-${item.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function pickBestTrailer(videos: VideoResult[]): VideoResult | null {
  if (!videos || videos.length === 0) return null;
  const youtubeVideos = videos.filter(
    (v) => v.site?.toLowerCase() === 'youtube' && Boolean(v.key)
  );
  if (youtubeVideos.length === 0) return null;

  const scored = [...youtubeVideos].sort((a, b) => {
    const score = (v: VideoResult) => {
      let pts = 0;
      if (v.type === 'Trailer') pts += 40;
      else if (v.type === 'Teaser') pts += 25;
      else if (v.type === 'Clip') pts += 10;
      if (v.official) pts += 15;
      if (v.iso_639_1 === 'es') pts += 10;
      return pts;
    };
    return score(b) - score(a);
  });

  return scored[0] ?? null;
}

export function formatRuntime(minutes?: number, episodeRunTimes?: number[]): string | null {
  const mins = minutes && minutes > 0 ? minutes : episodeRunTimes?.[0];
  if (!mins || mins <= 0) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}
