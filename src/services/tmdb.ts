import { AVAILABLE_FAVORITE_GENRES } from '../types/profile';
import type {
  CollectionDetails,
  CrewMember,
  ExternalIdsResponse,
  Genre,
  MediaDetails,
  MediaItem,
  MediaType,
  PersonDetails,
  SeasonDetailsResponse,
  TmdbImageLogo,
  VideoResult,
} from '../types/tmdb';
import { filterValidMedia, pickBestTrailer } from '../utils/mediaHelpers';
import { filterKidsMedia } from '../utils/profileHelpers';
import { selectBestTmdbLogo } from '../utils/subtitleParser';
import {
  filterLocalItemsByQuery,
  matchGenresFromQuery,
  mergeAndRankSearchResults,
  normalizeText,
  resolveKeywordSearchTerms,
} from '../utils/searchHelpers';

export const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
export const TMDB_READ_TOKEN =
  'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJmMmExMjZjYmM4NTM0YWVmMGI3MmYwYmJhZDRlNDM3YyIsIm5iZiI6MTc2Njk3NjE3Mi4yNTEwMDAyLCJzdWIiOiI2OTUxZWFhYzliMjc2MzE0MTJjYmQxYTQiLCJzY29wZXMiOlsiYXBpX3JlYWQiXSwidmVyc2lvbiI6MX0.I1sHOJ_mi5tf2fXPfir4vNXR-uWv2zwEQQpHUxN31d4';
export const TMDB_LANG = 'es-MX';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

const DEFAULT_GENRE_FALLBACK: Record<number, string> = {
  28: 'Acción',
  12: 'Aventura',
  16: 'Animación',
  35: 'Comedia',
  80: 'Crimen',
  99: 'Documental',
  18: 'Drama',
  10751: 'Familia',
  14: 'Fantasía',
  36: 'Historia',
  27: 'Terror',
  10402: 'Música',
  9648: 'Misterio',
  10749: 'Romance',
  878: 'Ciencia ficción',
  10770: 'Película de TV',
  53: 'Suspenso',
  10752: 'Bélica',
  37: 'Western',
  10759: 'Acción y Aventura',
  10762: 'Infantil',
  10763: 'Noticias',
  10764: 'Reality',
  10765: 'Sci-Fi & Fantasía',
  10766: 'Telenovela',
  10767: 'Talk Show',
  10768: 'Guerra y Política',
};

const memoryCache = new Map<string, unknown>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const detailsCache = new Map<string, MediaDetails>();
const trailerCache = new Map<string, VideoResult | null>();
const altBackdropCache = new Map<string, string | null>();
const logoPathCache = new Map<string, string | null>();
const collectionCache = new Map<number, CollectionDetails>();
const personCache = new Map<number, PersonDetails>();
const keywordIdsCache = new Map<string, number[]>();
const imdbIdCache = new Map<string, string | null>();
const seasonCache = new Map<string, SeasonDetailsResponse>();

async function tmdbFetch<T>(
  path: string,
  params: Record<string, string | number> = {},
  overrideLang?: string
): Promise<T> {
  const url = new URL(`${TMDB_BASE_URL}${path}`);
  if (overrideLang !== '') {
    url.searchParams.set('language', overrideLang ?? TMDB_LANG);
  }
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }

  const cacheKey = url.toString();
  if (memoryCache.has(cacheKey)) {
    return memoryCache.get(cacheKey) as T;
  }
  if (inFlightRequests.has(cacheKey)) {
    return inFlightRequests.get(cacheKey) as Promise<T>;
  }

  const request = fetch(cacheKey, {
    method: 'GET',
    headers: {
      accept: 'application/json',
      Authorization: 'Bearer ' + TMDB_READ_TOKEN,
    },
  })
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`TMDB HTTP ${response.status}: ${response.statusText}`);
      }
      const data = (await response.json()) as T;
      memoryCache.set(cacheKey, data);
      return data;
    })
    .finally(() => {
      inFlightRequests.delete(cacheKey);
    });

  inFlightRequests.set(cacheKey, request);
  return request;
}

export function getImageUrl(
  path: string | null | undefined,
  size: 'w300' | 'w500' | 'w780' | 'w1280' | 'original' = 'w500'
): string | null {
  if (!path) return null;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

interface PaginatedResponse<T> {
  page: number;
  results: T[];
  total_pages: number;
  total_results: number;
}

export interface GenreCatalog {
  movieGenres: Genre[];
  tvGenres: Genre[];
  genreMap: Record<number, string>;
}

export async function fetchGenreCatalog(): Promise<GenreCatalog> {
  const cacheKey = 'genre-catalog-es-MX';
  if (memoryCache.has(cacheKey)) {
    return memoryCache.get(cacheKey) as GenreCatalog;
  }

  try {
    const [movieRes, tvRes] = await Promise.all([
      tmdbFetch<{ genres: Genre[] }>('/genre/movie/list'),
      tmdbFetch<{ genres: Genre[] }>('/genre/tv/list'),
    ]);
    const map: Record<number, string> = { ...DEFAULT_GENRE_FALLBACK };
    for (const g of [...movieRes.genres, ...tvRes.genres]) {
      map[g.id] = g.name;
    }
    const result: GenreCatalog = {
      movieGenres: movieRes.genres,
      tvGenres: tvRes.genres,
      genreMap: map,
    };
    memoryCache.set(cacheKey, result);
    return result;
  } catch {
    return {
      movieGenres: [],
      tvGenres: [],
      genreMap: DEFAULT_GENRE_FALLBACK,
    };
  }
}

export async function fetchTrendingAll(): Promise<MediaItem[]> {
  const data = await tmdbFetch<PaginatedResponse<MediaItem>>('/trending/all/week');
  return filterValidMedia(data.results, true);
}

export async function fetchPopularMovies(): Promise<MediaItem[]> {
  const data = await tmdbFetch<PaginatedResponse<MediaItem>>('/movie/popular');
  return filterValidMedia(
    data.results.map((item) => ({ ...item, media_type: 'movie' as const })),
    true
  );
}

export async function fetchTop10PopularSeries(): Promise<MediaItem[]> {
  const data = await tmdbFetch<PaginatedResponse<MediaItem>>('/tv/popular');
  return filterValidMedia(
    data.results.map((item) => ({ ...item, media_type: 'tv' as const })),
    true
  ).slice(0, 10);
}

export async function fetchNetflixOriginals(): Promise<MediaItem[]> {
  const data = await tmdbFetch<PaginatedResponse<MediaItem>>('/discover/tv', {
    with_networks: 213,
    sort_by: 'popularity.desc',
  });
  return filterValidMedia(
    data.results.map((item) => ({ ...item, media_type: 'tv' as const })),
    true
  );
}

export async function fetchTopRatedMovies(): Promise<MediaItem[]> {
  const data = await tmdbFetch<PaginatedResponse<MediaItem>>('/movie/top_rated');
  return filterValidMedia(
    data.results.map((item) => ({ ...item, media_type: 'movie' as const })),
    true
  );
}

export async function fetchTopRatedSeries(): Promise<MediaItem[]> {
  const data = await tmdbFetch<PaginatedResponse<MediaItem>>('/tv/top_rated');
  return filterValidMedia(
    data.results.map((item) => ({ ...item, media_type: 'tv' as const })),
    true
  );
}

export async function fetchNowPlayingMovies(): Promise<MediaItem[]> {
  const data = await tmdbFetch<PaginatedResponse<MediaItem>>('/movie/now_playing');
  return filterValidMedia(
    data.results.map((item) => ({ ...item, media_type: 'movie' as const })),
    true
  );
}

export async function fetchUpcomingMovies(): Promise<MediaItem[]> {
  const data = await tmdbFetch<PaginatedResponse<MediaItem>>('/movie/upcoming');
  return filterValidMedia(
    data.results.map((item) => ({ ...item, media_type: 'movie' as const })),
    true
  );
}

export async function fetchUpcomingTvOnTheAir(): Promise<MediaItem[]> {
  const data = await tmdbFetch<PaginatedResponse<MediaItem>>('/tv/on_the_air');
  return filterValidMedia(
    data.results.map((item) => ({ ...item, media_type: 'tv' as const })),
    true
  );
}

export async function fetchDiscoverByGenre(
  mediaType: MediaType,
  genreId: number,
  page = 1,
  kidsMode = false
): Promise<MediaItem[]> {
  const params: Record<string, string | number> = {
    with_genres: genreId,
    sort_by: 'popularity.desc',
    page,
  };
  if (kidsMode) {
    params.without_genres = '27,53,80,10752,10768';
    if (mediaType === 'movie') {
      params.certification_country = 'US';
      params['certification.lte'] = 'PG';
      params.with_genres = `${genreId},16|10751`;
    } else {
      params.with_genres = `${genreId},10751|16|10762`;
    }
  }

  const data = await tmdbFetch<PaginatedResponse<MediaItem>>(
    `/discover/${mediaType}`,
    params
  );
  const items = filterValidMedia(
    data.results.map((item) => ({ ...item, media_type: mediaType })),
    false
  );
  return kidsMode ? filterKidsMedia(items) : items;
}

export async function fetchDiscoverPage(
  mediaType: MediaType,
  page = 1,
  kidsMode = false
): Promise<{ items: MediaItem[]; totalPages: number }> {
  const params: Record<string, string | number> = {
    sort_by: 'popularity.desc',
    page,
  };
  if (kidsMode) {
    params.without_genres = '27,53,80,10752,10768';
    if (mediaType === 'movie') {
      params.certification_country = 'US';
      params['certification.lte'] = 'PG';
      params.with_genres = '16|10751';
    } else {
      params.with_genres = '16|10751|10762';
    }
  }

  const data = await tmdbFetch<PaginatedResponse<MediaItem>>(
    `/discover/${mediaType}`,
    params
  );
  const items = filterValidMedia(
    data.results.map((item) => ({ ...item, media_type: mediaType })),
    false
  );
  return {
    items: kidsMode ? filterKidsMedia(items) : items,
    totalPages: data.total_pages ?? 1,
  };
}

export async function fetchKidsHighlights(): Promise<{
  movies: MediaItem[];
  series: MediaItem[];
  topRated: MediaItem[];
  familyAdventures: MediaItem[];
}> {
  const [moviesRes, seriesRes, topRes, adventuresRes] = await Promise.all([
    tmdbFetch<PaginatedResponse<MediaItem>>('/discover/movie', {
      certification_country: 'US',
      'certification.lte': 'PG',
      with_genres: '16,10751',
      without_genres: '27,53,80,10752',
      sort_by: 'popularity.desc',
    }),
    tmdbFetch<PaginatedResponse<MediaItem>>('/discover/tv', {
      with_genres: '16,10751|10762',
      without_genres: '27,53,80,10752,10768',
      sort_by: 'popularity.desc',
    }),
    tmdbFetch<PaginatedResponse<MediaItem>>('/discover/movie', {
      certification_country: 'US',
      'certification.lte': 'PG',
      with_genres: '16',
      without_genres: '27,53,80,10752',
      sort_by: 'vote_average.desc',
      'vote_count.gte': 300,
    }),
    tmdbFetch<PaginatedResponse<MediaItem>>('/discover/movie', {
      certification_country: 'US',
      'certification.lte': 'PG',
      with_genres: '10751,12',
      without_genres: '27,53,80,10752',
      sort_by: 'popularity.desc',
    }),
  ]);

  return {
    movies: filterValidMedia(
      moviesRes.results.map((i) => ({ ...i, media_type: 'movie' as const })),
      true
    ),
    series: filterValidMedia(
      seriesRes.results.map((i) => ({ ...i, media_type: 'tv' as const })),
      true
    ),
    topRated: filterValidMedia(
      topRes.results.map((i) => ({ ...i, media_type: 'movie' as const })),
      true
    ),
    familyAdventures: filterValidMedia(
      adventuresRes.results.map((i) => ({ ...i, media_type: 'movie' as const })),
      true
    ),
  };
}

async function resolveKeywordIdsForQuery(query: string): Promise<number[]> {
  const norm = normalizeText(query);
  if (!norm) return [];
  if (keywordIdsCache.has(norm)) {
    return keywordIdsCache.get(norm) ?? [];
  }

  const terms = resolveKeywordSearchTerms(query);
  const responses = await Promise.all(
    terms.map((term) =>
      tmdbFetch<PaginatedResponse<{ id: number; name: string }>>(
        '/search/keyword',
        { query: term },
        ''
      ).catch(() => ({ page: 1, results: [], total_pages: 0, total_results: 0 }))
    )
  );

  const ids: number[] = [];
  for (const res of responses) {
    for (const kw of res.results.slice(0, 4)) {
      if (!ids.includes(kw.id)) {
        ids.push(kw.id);
      }
      if (ids.length >= 6) break;
    }
    if (ids.length >= 6) break;
  }

  keywordIdsCache.set(norm, ids);
  return ids;
}

export interface HybridSearchPageResult {
  items: MediaItem[];
  hasMore: boolean;
}

export async function searchHybrid(
  query: string,
  page = 1,
  localPool: MediaItem[] = [],
  genreCatalog?: GenreCatalog,
  kidsMode = false
): Promise<HybridSearchPageResult> {
  const trimmed = query.trim();
  if (!trimmed) return { items: [], hasMore: false };

  const catalog = genreCatalog ?? (await fetchGenreCatalog());
  const genreMatch = matchGenresFromQuery(
    trimmed,
    catalog.movieGenres,
    catalog.tvGenres
  );

  const [multiRes, keywordIds] = await Promise.all([
    tmdbFetch<PaginatedResponse<MediaItem>>('/search/multi', {
      query: trimmed,
      include_adult: 'false',
      page,
    }).catch(() => ({ page, results: [], total_pages: 0, total_results: 0 })),
    resolveKeywordIdsForQuery(trimmed),
  ]);

  const keywordPipe = keywordIds.join('|');
  const discoverPromises: Array<Promise<PaginatedResponse<MediaItem>>> = [];

  if (keywordPipe) {
    const movieParams: Record<string, string | number> = {
      with_keywords: keywordPipe,
      sort_by: 'popularity.desc',
      page,
    };
    const tvParams: Record<string, string | number> = {
      with_keywords: keywordPipe,
      sort_by: 'popularity.desc',
      page,
    };
    if (kidsMode) {
      movieParams.certification_country = 'US';
      movieParams['certification.lte'] = 'PG';
      movieParams.with_genres = '16|10751';
      movieParams.without_genres = '27,53,80,10752';
      tvParams.with_genres = '16|10751|10762';
      tvParams.without_genres = '27,53,80,10752,10768';
    }
    discoverPromises.push(
      tmdbFetch<PaginatedResponse<MediaItem>>('/discover/movie', movieParams).catch(
        () => ({ page, results: [], total_pages: 0, total_results: 0 })
      ),
      tmdbFetch<PaginatedResponse<MediaItem>>('/discover/tv', tvParams).catch(
        () => ({ page, results: [], total_pages: 0, total_results: 0 })
      )
    );
  }

  const genrePromises: Array<Promise<MediaItem[]>> = [];
  if (genreMatch.movieGenreIds.length > 0) {
    const params: Record<string, string | number> = {
      with_genres: genreMatch.movieGenreIds.join('|'),
      sort_by: 'popularity.desc',
      page,
    };
    if (genreMatch.originalLanguage) {
      params.with_original_language = genreMatch.originalLanguage;
    }
    if (kidsMode) {
      params.certification_country = 'US';
      params['certification.lte'] = 'PG';
    }
    genrePromises.push(
      tmdbFetch<PaginatedResponse<MediaItem>>('/discover/movie', params)
        .then((r) => r.results.map((item) => ({ ...item, media_type: 'movie' as const })))
        .catch(() => [])
    );
  }
  if (genreMatch.tvGenreIds.length > 0) {
    const params: Record<string, string | number> = {
      with_genres: genreMatch.tvGenreIds.join('|'),
      sort_by: 'popularity.desc',
      page,
    };
    if (genreMatch.originalLanguage) {
      params.with_original_language = genreMatch.originalLanguage;
    }
    genrePromises.push(
      tmdbFetch<PaginatedResponse<MediaItem>>('/discover/tv', params)
        .then((r) => r.results.map((item) => ({ ...item, media_type: 'tv' as const })))
        .catch(() => [])
    );
  }

  const [keywordResponses, genreResponses] = await Promise.all([
    Promise.all(discoverPromises),
    Promise.all(genrePromises),
  ]);

  const keywordItems: MediaItem[] = [];
  let maxTotalPages = multiRes.total_pages ?? 0;

  keywordResponses.forEach((res, idx) => {
    const mediaType: MediaType = idx % 2 === 0 ? 'movie' : 'tv';
    maxTotalPages = Math.max(maxTotalPages, res.total_pages ?? 0);
    for (const item of res.results) {
      keywordItems.push({ ...item, media_type: mediaType });
    }
  });

  const genreItems = genreResponses.flat();
  const localMatches = page === 1 ? filterLocalItemsByQuery(trimmed, localPool) : [];

  const merged = mergeAndRankSearchResults(
    trimmed,
    multiRes.results,
    keywordItems,
    genreItems,
    localMatches
  );

  const finalItems = kidsMode ? filterKidsMedia(merged) : merged;

  return {
    items: finalItems,
    hasMore: page < maxTotalPages && finalItems.length > 0,
  };
}

export function getCachedMediaDetails(
  id: number,
  mediaType: MediaType
): MediaDetails | undefined {
  return detailsCache.get(`${mediaType}-${id}`);
}

export async function fetchMediaDetails(
  id: number,
  mediaType: MediaType
): Promise<MediaDetails> {
  const cacheKey = `${mediaType}-${id}`;
  const cached = detailsCache.get(cacheKey);
  if (cached) return cached;

  const [details, credits, videosEs] = await Promise.all([
    tmdbFetch<MediaDetails>(`/${mediaType}/${id}`),
    tmdbFetch<{
      cast: MediaDetails['credits'] extends { cast: infer C } ? C : never;
      crew?: CrewMember[];
    }>(`/${mediaType}/${id}/credits`).catch(() => ({ cast: [], crew: [] })),
    tmdbFetch<{ results: VideoResult[] }>(`/${mediaType}/${id}/videos`).catch(() => ({
      results: [],
    })),
  ]);

  let videos = videosEs.results ?? [];
  if (!pickBestTrailer(videos)) {
    const videosEn = await tmdbFetch<{ results: VideoResult[] }>(
      `/${mediaType}/${id}/videos`,
      {},
      'en-US'
    ).catch(() => ({ results: [] }));
    videos = [...videos, ...(videosEn.results ?? [])];
  }

  const enriched: MediaDetails = {
    ...details,
    media_type: mediaType,
    credits: {
      cast: credits.cast ?? [],
      crew: credits.crew ?? [],
    },
    videos: { results: videos },
  };
  detailsCache.set(cacheKey, enriched);
  trailerCache.set(cacheKey, pickBestTrailer(videos));
  return enriched;
}

export async function fetchTrailerVideo(
  id: number,
  mediaType: MediaType
): Promise<VideoResult | null> {
  const cacheKey = `${mediaType}-${id}`;
  if (trailerCache.has(cacheKey)) {
    return trailerCache.get(cacheKey) ?? null;
  }

  const videosEs = await tmdbFetch<{ results: VideoResult[] }>(
    `/${mediaType}/${id}/videos`
  ).catch(() => ({ results: [] }));

  const matchEs = pickBestTrailer(videosEs.results ?? []);
  if (matchEs) {
    trailerCache.set(cacheKey, matchEs);
    return matchEs;
  }

  const videosEn = await tmdbFetch<{ results: VideoResult[] }>(
    `/${mediaType}/${id}/videos`,
    {},
    'en-US'
  ).catch(() => ({ results: [] }));

  const best = pickBestTrailer(videosEn.results ?? []);
  trailerCache.set(cacheKey, best);
  return best;
}

interface MediaImagesApiResponse {
  backdrops?: Array<{ file_path: string; width: number }>;
  logos?: TmdbImageLogo[];
}

export async function fetchAlternateBackdrop(
  id: number,
  mediaType: MediaType,
  currentBackdrop?: string | null
): Promise<string | null> {
  const cacheKey = `${mediaType}-${id}`;
  if (altBackdropCache.has(cacheKey)) {
    return altBackdropCache.get(cacheKey) ?? null;
  }

  try {
    const data = await tmdbFetch<MediaImagesApiResponse>(
      `/${mediaType}/${id}/images`,
      { include_image_language: 'es,en,null' },
      ''
    );
    const bestLogo = selectBestTmdbLogo(data.logos);
    logoPathCache.set(cacheKey, bestLogo?.file_path ?? null);

    const alt = data.backdrops?.find(
      (b) => b.file_path && b.file_path !== currentBackdrop
    );
    const path = alt?.file_path ?? null;
    altBackdropCache.set(cacheKey, path);
    return path;
  } catch {
    altBackdropCache.set(cacheKey, null);
    return null;
  }
}

export function getCachedMediaLogoPath(
  id: number,
  mediaType: MediaType
): string | null | undefined {
  return logoPathCache.get(`${mediaType}-${id}`);
}

export async function fetchMediaLogoPath(
  id: number,
  mediaType: MediaType
): Promise<string | null> {
  const cacheKey = `${mediaType}-${id}`;
  if (logoPathCache.has(cacheKey)) {
    return logoPathCache.get(cacheKey) ?? null;
  }

  try {
    const data = await tmdbFetch<MediaImagesApiResponse>(
      `/${mediaType}/${id}/images`,
      { include_image_language: 'es,en,null' },
      ''
    );
    const bestLogo = selectBestTmdbLogo(data.logos);
    const logoPath = bestLogo?.file_path ?? null;
    logoPathCache.set(cacheKey, logoPath);
    return logoPath;
  } catch {
    logoPathCache.set(cacheKey, null);
    return null;
  }
}

export async function fetchCollectionDetails(
  collectionId: number
): Promise<CollectionDetails> {
  const cached = collectionCache.get(collectionId);
  if (cached) return cached;

  const data = await tmdbFetch<CollectionDetails>(`/collection/${collectionId}`);
  const sortedParts = [...(data.parts ?? [])]
    .map((part) => ({ ...part, media_type: 'movie' as const }))
    .sort((a, b) => {
      const da = a.release_date || '9999-12-31';
      const db = b.release_date || '9999-12-31';
      return da.localeCompare(db);
    });

  const normalized: CollectionDetails = {
    ...data,
    parts: sortedParts,
  };
  collectionCache.set(collectionId, normalized);
  return normalized;
}

export async function fetchPersonWithCredits(
  personId: number
): Promise<PersonDetails> {
  const cached = personCache.get(personId);
  if (cached) return cached;

  const data = await tmdbFetch<PersonDetails>(`/person/${personId}`, {
    append_to_response: 'combined_credits',
  });
  personCache.set(personId, data);
  return data;
}

export function getCachedImdbId(
  id: number,
  mediaType: MediaType
): string | null | undefined {
  return imdbIdCache.get(`${mediaType}-${id}`);
}

export async function fetchImdbId(
  id: number,
  mediaType: MediaType
): Promise<string | null> {
  const cacheKey = `${mediaType}-${id}`;
  if (imdbIdCache.has(cacheKey)) {
    return imdbIdCache.get(cacheKey) ?? null;
  }

  const cachedDetails = detailsCache.get(cacheKey);
  if (cachedDetails?.external_ids?.imdb_id && /^tt\d+$/.test(cachedDetails.external_ids.imdb_id)) {
    imdbIdCache.set(cacheKey, cachedDetails.external_ids.imdb_id);
    return cachedDetails.external_ids.imdb_id;
  }

  try {
    const res = await tmdbFetch<ExternalIdsResponse>(
      `/${mediaType}/${id}/external_ids`,
      {},
      ''
    );
    const validId =
      typeof res.imdb_id === 'string' && /^tt\d+$/.test(res.imdb_id.trim())
        ? res.imdb_id.trim()
        : null;
    imdbIdCache.set(cacheKey, validId);
    return validId;
  } catch {
    imdbIdCache.set(cacheKey, null);
    return null;
  }
}

export function getCachedTvSeasonDetails(
  tvId: number,
  seasonNumber: number
): SeasonDetailsResponse | undefined {
  return seasonCache.get(`${tvId}-s${seasonNumber}`);
}

export async function fetchTvSeasonDetails(
  tvId: number,
  seasonNumber: number
): Promise<SeasonDetailsResponse> {
  const cacheKey = `${tvId}-s${seasonNumber}`;
  const cached = seasonCache.get(cacheKey);
  if (cached) return cached;

  const data = await tmdbFetch<SeasonDetailsResponse>(
    `/tv/${tvId}/season/${seasonNumber}`
  );
  seasonCache.set(cacheKey, data);
  return data;
}

export function prefetchMediaBundle(
  id: number,
  mediaType: MediaType,
  currentBackdrop?: string | null
): void {
  void Promise.allSettled([
    fetchMediaDetails(id, mediaType),
    fetchTrailerVideo(id, mediaType),
    fetchAlternateBackdrop(id, mediaType, currentBackdrop),
    fetchMediaLogoPath(id, mediaType),
    fetchImdbId(id, mediaType),
  ]);
}

function mapMovieGenreToTv(genreId: number): number {
  const match = AVAILABLE_FAVORITE_GENRES.find((g) => g.id === genreId);
  return match?.tvGenreId ?? genreId;
}

export interface PersonalizedCatalogBundle {
  recommended: MediaItem[];
  top10ForProfile: MediaItem[];
  primaryGenreItems: MediaItem[];
  personalizedSeries: MediaItem[];
  personalizedMovies: MediaItem[];
}

export async function fetchPersonalizedForProfile(
  favoriteGenres: number[],
  kidsMode: boolean
): Promise<PersonalizedCatalogBundle> {
  if (kidsMode) {
    const kids = await fetchKidsHighlights();
    const mixed: MediaItem[] = [];
    const maxLen = Math.max(kids.movies.length, kids.series.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (kids.movies[i]) mixed.push(kids.movies[i]);
      if (kids.series[i]) mixed.push(kids.series[i]);
    }
    return {
      recommended: mixed,
      top10ForProfile: kids.series.slice(0, 10),
      primaryGenreItems: kids.familyAdventures,
      personalizedSeries: kids.series,
      personalizedMovies: kids.movies,
    };
  }

  const genres = favoriteGenres.length > 0 ? favoriteGenres : [28, 878, 53];
  const moviePipe = genres.join('|');
  const tvPipe = Array.from(new Set(genres.map(mapMovieGenreToTv))).join('|');
  const primaryGenre = genres[0];

  const [moviesRes, tvRes, primaryMovieRes] = await Promise.all([
    tmdbFetch<PaginatedResponse<MediaItem>>('/discover/movie', {
      with_genres: moviePipe,
      sort_by: 'popularity.desc',
      'vote_count.gte': 80,
    }).catch(() => ({ page: 1, results: [], total_pages: 1, total_results: 0 })),
    tmdbFetch<PaginatedResponse<MediaItem>>('/discover/tv', {
      with_genres: tvPipe,
      sort_by: 'popularity.desc',
      'vote_count.gte': 40,
    }).catch(() => ({ page: 1, results: [], total_pages: 1, total_results: 0 })),
    tmdbFetch<PaginatedResponse<MediaItem>>('/discover/movie', {
      with_genres: primaryGenre,
      sort_by: 'vote_average.desc',
      'vote_count.gte': 300,
    }).catch(() => ({ page: 1, results: [], total_pages: 1, total_results: 0 })),
  ]);

  const movies = filterValidMedia(
    moviesRes.results.map((i) => ({ ...i, media_type: 'movie' as const })),
    true
  );
  const series = filterValidMedia(
    tvRes.results.map((i) => ({ ...i, media_type: 'tv' as const })),
    true
  );
  const primaryGenreItems = filterValidMedia(
    primaryMovieRes.results.map((i) => ({ ...i, media_type: 'movie' as const })),
    true
  );

  const recommended: MediaItem[] = [];
  const maxLen = Math.max(movies.length, series.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (movies[i]) recommended.push(movies[i]);
    if (series[i]) recommended.push(series[i]);
  }

  const top10ForProfile = [...recommended]
    .sort((a, b) => (b.vote_average ?? 0) - (a.vote_average ?? 0))
    .slice(0, 10);

  return {
    recommended,
    top10ForProfile,
    primaryGenreItems,
    personalizedSeries: series,
    personalizedMovies: movies,
  };
}
