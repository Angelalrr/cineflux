import type { Genre, MediaItem, MediaType } from '../types/tmdb';
import { getMediaTitle, inferMediaType } from './mediaHelpers';

export function normalizeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const BILINGUAL_KEYWORDS: Record<string, string> = {
  navidad: 'christmas',
  navideno: 'christmas',
  navidena: 'christmas',
  navidenos: 'christmas',
  navidenas: 'christmas',
  navidades: 'holiday',
  nochebuena: 'christmas eve',
  'papa noel': 'santa claus',
  santa: 'santa claus',
  'santa claus': 'santa claus',
  halloween: 'halloween',
  brujas: 'witch',
  bruja: 'witch',
  zombis: 'zombie',
  zombie: 'zombie',
  zombies: 'zombie',
  'muertos vivientes': 'zombie',
  espacio: 'space',
  espacial: 'space',
  galaxia: 'galaxy',
  'viajes en el tiempo': 'time travel',
  'viaje en el tiempo': 'time travel',
  superheroes: 'superhero',
  superheroe: 'superhero',
  vampiros: 'vampire',
  vampiro: 'vampire',
  futbol: 'soccer',
  amor: 'love',
  guerra: 'war',
  perros: 'dog',
  perro: 'dog',
  gatos: 'cat',
  gato: 'cat',
  dinosaurios: 'dinosaur',
  dinosaurio: 'dinosaur',
  robots: 'robot',
  robot: 'robot',
  extraterrestres: 'alien',
  aliens: 'alien',
  alien: 'alien',
  magia: 'magic',
  hechicero: 'wizard',
  piratas: 'pirate',
  pirata: 'pirate',
  medieval: 'medieval',
  musica: 'music',
  cocina: 'cooking',
  chef: 'chef',
  asesino: 'serial killer',
  asesinos: 'serial killer',
  apocalipsis: 'post-apocalyptic',
  postapocaliptico: 'post-apocalyptic',
  'inteligencia artificial': 'artificial intelligence',
  policia: 'police',
  policias: 'police',
  escuela: 'high school',
  colegio: 'high school',
  deportes: 'sports',
  supervivencia: 'survival',
  mafia: 'mafia',
  dragones: 'dragon',
  dragon: 'dragon',
  fantasmas: 'ghost',
  fantasma: 'ghost',
  monstruos: 'monster',
  monstruo: 'monster',
  carrera: 'racing',
  coches: 'car',
  autos: 'car',
  boxeo: 'boxing',
  heist: 'heist',
  robo: 'heist',
  atraco: 'heist',
  espia: 'spy',
  espias: 'spy',
  prision: 'prison',
  carcel: 'prison',
  familia: 'family',
  amistad: 'friendship',
  venganza: 'revenge',
  detective: 'detective',
  adolescentes: 'teenager',
  universidad: 'college',
  hospital: 'hospital',
  medicos: 'doctor',
  abogados: 'lawyer',
};

export function resolveKeywordSearchTerms(query: string): string[] {
  const norm = normalizeText(query);
  if (!norm) return [];

  const terms = new Set<string>();

  if (BILINGUAL_KEYWORDS[norm]) {
    terms.add(BILINGUAL_KEYWORDS[norm]);
  }

  // Also check individual tokens (for multi-word queries like "peliculas de navidad")
  const tokens = norm.split(/\s+/).filter((t) => t.length >= 3);
  for (const token of tokens) {
    if (BILINGUAL_KEYWORDS[token]) {
      terms.add(BILINGUAL_KEYWORDS[token]);
    }
  }

  terms.add(norm);
  return Array.from(terms).slice(0, 3);
}

export interface GenreMatchResult {
  movieGenreIds: number[];
  tvGenreIds: number[];
  originalLanguage?: string;
}

export function matchGenresFromQuery(
  query: string,
  movieGenres: Genre[],
  tvGenres: Genre[]
): GenreMatchResult {
  const norm = normalizeText(query);
  if (!norm || norm.length < 3) {
    return { movieGenreIds: [], tvGenreIds: [] };
  }

  if (norm === 'anime' || norm.includes('anime')) {
    return {
      movieGenreIds: [16],
      tvGenreIds: [16],
      originalLanguage: 'ja',
    };
  }

  const movieGenreIds: number[] = [];
  const tvGenreIds: number[] = [];

  for (const g of movieGenres) {
    const gNorm = normalizeText(g.name);
    if (gNorm === norm || (norm.length >= 4 && gNorm.includes(norm)) || gNorm.split(/\s+/).some((w) => w === norm)) {
      movieGenreIds.push(g.id);
    }
  }

  for (const g of tvGenres) {
    const gNorm = normalizeText(g.name);
    if (gNorm === norm || (norm.length >= 4 && gNorm.includes(norm)) || gNorm.split(/\s+/).some((w) => w === norm)) {
      tvGenreIds.push(g.id);
    }
  }

  return { movieGenreIds, tvGenreIds };
}

export function filterLocalItemsByQuery(
  query: string,
  pool: MediaItem[]
): MediaItem[] {
  const norm = normalizeText(query);
  if (!norm) return [];

  return pool.filter((item) => {
    const titleNorm = normalizeText(getMediaTitle(item));
    const overviewNorm = normalizeText(item.overview || '');
    return titleNorm.includes(norm) || overviewNorm.includes(norm);
  });
}

export function mergeAndRankSearchResults(
  query: string,
  titleSourceItems: MediaItem[],
  thematicItems: MediaItem[],
  genreItems: MediaItem[],
  localItems: MediaItem[]
): MediaItem[] {
  const normQ = normalizeText(query);
  const directMatches: MediaItem[] = [];
  const thematicMatches: MediaItem[] = [];
  const seen = new Set<string>();

  const register = (item: MediaItem, isFromTitleSearch: boolean) => {
    if (!item || item.media_type === 'person') return;
    if (!(item.backdrop_path || item.poster_path)) return;

    const mediaType: MediaType = inferMediaType(item);
    const key = `${mediaType}-${item.id}`;
    if (seen.has(key)) return;
    seen.add(key);

    const normalizedItem: MediaItem = { ...item, media_type: mediaType };
    const titleNorm = normalizeText(getMediaTitle(normalizedItem));
    const hasTitleMatch = normQ.length > 0 && titleNorm.includes(normQ);

    if (hasTitleMatch || isFromTitleSearch) {
      directMatches.push(normalizedItem);
    } else {
      thematicMatches.push(normalizedItem);
    }
  };

  // Priority order for deduplication & classification
  for (const item of titleSourceItems) register(item, true);
  for (const item of localItems) register(item, false);
  for (const item of genreItems) register(item, false);
  for (const item of thematicItems) register(item, false);

  directMatches.sort((a, b) => {
    const aTitle = normalizeText(getMediaTitle(a));
    const bTitle = normalizeText(getMediaTitle(b));
    const aExact = aTitle === normQ ? 2 : aTitle.startsWith(normQ) ? 1 : 0;
    const bExact = bTitle === normQ ? 2 : bTitle.startsWith(normQ) ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;
    return (b.popularity ?? 0) - (a.popularity ?? 0);
  });

  thematicMatches.sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));

  return [...directMatches, ...thematicMatches];
}
