import {
  AVATAR_GALLERY,
  AVAILABLE_FAVORITE_GENRES,
  MAX_PROFILES,
  type Profile,
} from '../types/profile';
import type { MediaItem } from '../types/tmdb';
import { getMediaTitle } from './mediaHelpers';
import { normalizeText } from './searchHelpers';

const KIDS_ALLOWED_GENRES = new Set([16, 10751, 10762, 12, 14, 35]);
const KIDS_BLOCKED_GENRES = new Set([27, 80, 53, 10752, 10768]);

export function filterKidsMedia(items: MediaItem[]): MediaItem[] {
  return items.filter((item) => {
    if (item.adult) return false;
    const genres = item.genre_ids ?? [];
    if (genres.some((id) => KIDS_BLOCKED_GENRES.has(id))) {
      return false;
    }
    if (genres.length === 0) return true;
    return genres.some((id) => KIDS_ALLOWED_GENRES.has(id));
  });
}

export function toggleFavoriteGenre(
  current: number[],
  genreId: number,
  max = 3
): number[] {
  if (current.includes(genreId)) {
    return current.filter((id) => id !== genreId);
  }
  if (current.length >= max) {
    return [...current.slice(1), genreId];
  }
  return [...current, genreId];
}

export function getGenreDisplayLabel(
  genreId: number,
  genreMap?: Record<number, string>
): string {
  const fromList = AVAILABLE_FAVORITE_GENRES.find((g) => g.id === genreId)?.label;
  if (fromList) return fromList;
  return genreMap?.[genreId] ?? 'Tus favoritos';
}

export function resolveAvatarBgColor(
  avatarUrl: string,
  explicitBg?: string
): string | undefined {
  if (explicitBg) return explicitBg;
  return AVATAR_GALLERY.find((opt) => opt.url === avatarUrl)?.bgColor;
}

export function isValidProfilePin(pin?: string | null): boolean {
  return typeof pin === 'string' && /^\d{4}$/.test(pin);
}

export function verifyProfilePin(profile: Profile, enteredPin: string): boolean {
  if (!isValidProfilePin(profile.pin)) return true;
  return profile.pin === enteredPin;
}

export function addOrUpdateProfile(
  profiles: Profile[],
  candidate: Profile
): Profile[] {
  const trimmedName = candidate.name.trim() || 'Perfil';
  const normalizedGenres =
    candidate.favoriteGenres && candidate.favoriteGenres.length > 0
      ? candidate.favoriteGenres.slice(0, 3)
      : candidate.isKids
        ? [16, 10751]
        : [28, 18, 35];

  const normalized: Profile = {
    ...candidate,
    name: trimmedName,
    pin: isValidProfilePin(candidate.pin) ? candidate.pin : undefined,
    favoriteGenres: normalizedGenres,
  };
  const exists = profiles.some((p) => p.id === normalized.id);
  if (exists) {
    return profiles.map((p) => (p.id === normalized.id ? normalized : p));
  }
  if (profiles.length >= MAX_PROFILES) {
    return profiles;
  }
  return [...profiles, normalized];
}

export function removeProfileById(
  profiles: Profile[],
  profileId: string
): Profile[] {
  if (profiles.length <= 1) return profiles;
  return profiles.filter((p) => p.id !== profileId);
}

const THEMATIC_SUGGESTIONS: Record<string, string[]> = {
  navidad: [
    'Navidad',
    'Comedias navideñas',
    'Películas familiares',
    'Animación',
    'Fantasía',
    'Santa Claus',
  ],
  halloween: [
    'Halloween',
    'Terror',
    'Brujas',
    'Fantasmas',
    'Suspenso',
    'Fantasía',
  ],
  terror: [
    'Terror',
    'Suspenso',
    'Fantasmas',
    'Zombis',
    'Misterio',
    'Vampiros',
  ],
  accion: [
    'Acción',
    'Aventura',
    'Superhéroes',
    'Suspenso',
    'Ciencia ficción',
    'Crimen',
  ],
  anime: [
    'Anime',
    'Animación',
    'Fantasía',
    'Acción y Aventura',
    'Ciencia ficción',
  ],
  amor: [
    'Romance',
    'Comedia romántica',
    'Drama',
    'Familia',
  ],
};

export function buildRelatedSearchSuggestions(
  query: string,
  results: MediaItem[],
  genreMap: Record<number, string>
): string[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const normQ = normalizeText(trimmed);
  const suggestions = new Set<string>();

  suggestions.add(trimmed.charAt(0).toUpperCase() + trimmed.slice(1));

  for (const [key, list] of Object.entries(THEMATIC_SUGGESTIONS)) {
    if (normQ.includes(key)) {
      for (const s of list) suggestions.add(s);
    }
  }

  for (const item of results.slice(0, 8)) {
    for (const gid of item.genre_ids ?? []) {
      const gName = genreMap[gid];
      if (gName) suggestions.add(gName);
      if (suggestions.size >= 7) break;
    }
    if (suggestions.size >= 7) break;
  }

  for (const item of results.slice(0, 5)) {
    const title = getMediaTitle(item);
    if (title && title.length <= 28) {
      suggestions.add(title);
    }
    if (suggestions.size >= 7) break;
  }

  const fallbacks = ['Acción', 'Comedia', 'Drama', 'Ciencia ficción', 'Animación'];
  for (const fb of fallbacks) {
    if (suggestions.size >= 6) break;
    suggestions.add(fb);
  }

  return Array.from(suggestions).slice(0, 7);
}
