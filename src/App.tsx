import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Check } from 'lucide-react';
import {
  fetchDiscoverByGenre,
  fetchDiscoverPage,
  fetchGenreCatalog,
  fetchKidsHighlights,
  fetchNetflixOriginals,
  fetchNowPlayingMovies,
  fetchPersonalizedForProfile,
  fetchPopularMovies,
  fetchTop10PopularSeries,
  fetchTopRatedMovies,
  fetchTopRatedSeries,
  fetchTrendingAll,
  fetchUpcomingMovies,
  getImageUrl,
  searchHybrid,
  type GenreCatalog,
  type PersonalizedCatalogBundle,
} from './services/tmdb';
import type { MediaItem, MediaType, NavSection, PlaybackTarget } from './types/tmdb';
import type { Profile } from './types/profile';
import { useMyList } from './hooks/useMyList';
import { useProfiles } from './hooks/useProfiles';
import { useReminders } from './hooks/useReminders';
import { useWatchProgress } from './hooks/useWatchProgress';
import { castService } from './services/castService';
import {
  DEFAULT_AMBIENT_RGB,
  formatAmbientRgba,
  type AmbientRgb,
} from './utils/ambientColor';
import { getMediaTitle, inferMediaType } from './utils/mediaHelpers';
import {
  buildRelatedSearchSuggestions,
  filterKidsMedia,
  getGenreDisplayLabel,
  isValidProfilePin,
} from './utils/profileHelpers';
import { pickSmartShuffleItem } from './utils/shuffleHelpers';
import { getWatchProgressKey } from './utils/watchProgressHelpers';
import { Navbar } from './components/Navbar';
import { HeroBillboard, HeroErrorState } from './components/HeroBillboard';
import { RowCarousel } from './components/RowCarousel';
import { CatalogGridView } from './components/CatalogGridView';
import { InfiniteCatalogGrid } from './components/InfiniteCatalogGrid';
import { MyCinefluxHub } from './components/MyCinefluxHub';
import { NovedadesPopularView } from './components/NovedadesPopularView';
import { DetailModal } from './components/DetailModal';
import { TrailerModal } from './components/TrailerModal';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { SplashIntro } from './components/SplashIntro';
import { ProfileSwitchIntro } from './components/ProfileSwitchIntro';
import { ProfilePinModal } from './components/ProfilePinModal';
import { WhoIsWatching } from './components/WhoIsWatching';

interface HomeCatalogState {
  trending: MediaItem[];
  popularMovies: MediaItem[];
  top10Series: MediaItem[];
  netflixOriginals: MediaItem[];
  topRatedMovies: MediaItem[];
  topRatedSeries: MediaItem[];
  nowPlaying: MediaItem[];
  upcoming: MediaItem[];
  personalized: PersonalizedCatalogBundle;
}

interface DynamicGenreRow {
  key: string;
  title: string;
  items: MediaItem[];
}

interface GenreQueueEntry {
  key: string;
  title: string;
  mediaType: MediaType;
  genreId: number;
}

const EMPTY_PERSONALIZED: PersonalizedCatalogBundle = {
  recommended: [],
  top10ForProfile: [],
  primaryGenreItems: [],
  personalizedSeries: [],
  personalizedMovies: [],
};

const EMPTY_CATALOG: HomeCatalogState = {
  trending: [],
  popularMovies: [],
  top10Series: [],
  netflixOriginals: [],
  topRatedMovies: [],
  topRatedSeries: [],
  nowPlaying: [],
  upcoming: [],
  personalized: EMPTY_PERSONALIZED,
};

const KIDS_FRIENDLY_GENRE_IDS = new Set([16, 10751, 10762, 12, 35, 14]);

const SECTION_TRANSITION_VARIANTS = {
  initial: { opacity: 0, y: 18, scale: 0.99 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] as const },
  },
  exit: {
    opacity: 0,
    y: -12,
    scale: 0.99,
    transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const },
  },
};

function buildGenreQueue(
  section: NavSection,
  genreCatalog: GenreCatalog | null,
  kidsMode: boolean
): GenreQueueEntry[] {
  if (!genreCatalog) return [];
  const movieGenres = kidsMode
    ? genreCatalog.movieGenres.filter((g) => KIDS_FRIENDLY_GENRE_IDS.has(g.id))
    : genreCatalog.movieGenres;
  const tvGenres = kidsMode
    ? genreCatalog.tvGenres.filter((g) => KIDS_FRIENDLY_GENRE_IDS.has(g.id))
    : genreCatalog.tvGenres;

  const movies = movieGenres.map((g) => ({
    key: `movie-${g.id}`,
    title:
      section === 'peliculas'
        ? g.name
        : `Películas de ${g.name.toLowerCase()}`,
    mediaType: 'movie' as const,
    genreId: g.id,
  }));
  const tvs = tvGenres.map((g) => ({
    key: `tv-${g.id}`,
    title:
      section === 'series' ? g.name : `Series de ${g.name.toLowerCase()}`,
    mediaType: 'tv' as const,
    genreId: g.id,
  }));

  if (section === 'series') return tvs;
  if (section === 'peliculas') return movies;

  const interleaved: GenreQueueEntry[] = [];
  const maxLen = Math.max(movies.length, tvs.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (movies[i]) interleaved.push(movies[i]);
    if (tvs[i]) interleaved.push(tvs[i]);
  }
  return interleaved;
}

interface SectionSeedBuffer {
  dynamicRows: DynamicGenreRow[];
  genreCursor: number;
  exploreItems: MediaItem[];
  explorePage: number;
  exploreHasMore: boolean;
}

const PRELOAD_GENRE_ROW_COUNT = 6;
const PRELOAD_EXPLORE_PAGES = [1, 2, 3] as const;

async function fetchExplorePageBundle(
  section: NavSection,
  page: number,
  kidsMode: boolean
): Promise<{ items: MediaItem[]; hasMore: boolean }> {
  if (section === 'series') {
    const res = await fetchDiscoverPage('tv', page, kidsMode);
    return { items: res.items, hasMore: page < res.totalPages };
  }
  if (section === 'peliculas') {
    const res = await fetchDiscoverPage('movie', page, kidsMode);
    return { items: res.items, hasMore: page < res.totalPages };
  }
  const [movieRes, tvRes] = await Promise.all([
    fetchDiscoverPage('movie', page, kidsMode),
    fetchDiscoverPage('tv', page, kidsMode),
  ]);
  const combined: MediaItem[] = [];
  const maxLen = Math.max(movieRes.items.length, tvRes.items.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (movieRes.items[i]) combined.push(movieRes.items[i]);
    if (tvRes.items[i]) combined.push(tvRes.items[i]);
  }
  return {
    items: combined,
    hasMore: page < Math.max(movieRes.totalPages, tvRes.totalPages),
  };
}

async function fetchSectionSeedBundle(
  section: NavSection,
  genres: GenreCatalog,
  kidsMode: boolean
): Promise<SectionSeedBuffer> {
  const queue = buildGenreQueue(section, genres, kidsMode);
  const initialGenreEntries = queue.slice(0, PRELOAD_GENRE_ROW_COUNT);

  const [genreSettled, exploreSettled] = await Promise.all([
    Promise.allSettled(
      initialGenreEntries.map(async (entry) => ({
        key: entry.key,
        title: entry.title,
        items: await fetchDiscoverByGenre(entry.mediaType, entry.genreId, 1, kidsMode),
      }))
    ),
    Promise.allSettled(
      PRELOAD_EXPLORE_PAGES.map((page) =>
        fetchExplorePageBundle(section, page, kidsMode)
      )
    ),
  ]);

  const dynamicRows: DynamicGenreRow[] = [];
  for (const res of genreSettled) {
    if (res.status === 'fulfilled' && res.value.items.length > 0) {
      dynamicRows.push(res.value);
    }
  }

  const seen = new Set<string>();
  const exploreItems: MediaItem[] = [];
  let hasMore = false;
  for (const res of exploreSettled) {
    if (res.status === 'fulfilled') {
      hasMore = res.value.hasMore;
      for (const item of res.value.items) {
        const key = `${inferMediaType(item)}-${item.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          exploreItems.push(item);
        }
      }
    }
  }

  return {
    dynamicRows,
    genreCursor: initialGenreEntries.length,
    exploreItems,
    explorePage: PRELOAD_EXPLORE_PAGES.length + 1,
    exploreHasMore: hasMore,
  };
}

export default function App() {
  const [showSplash, setShowSplash] = useState(() => {
    if (typeof window === 'undefined') return false;
    return !new URLSearchParams(window.location.search).has('autostart');
  });

  const {
    profiles,
    activeProfile,
    selectProfile,
    signOutProfile,
    saveProfile,
    deleteProfile,
  } = useProfiles();

  const [managingProfilesOverlay, setManagingProfilesOverlay] = useState(false);
  const [showProfileIntro, setShowProfileIntro] = useState(false);
  const [pendingPinSwitchProfile, setPendingPinSwitchProfile] =
    useState<Profile | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('inicio');
  const [heroAmbientRgb, setHeroAmbientRgb] = useState<AmbientRgb>(
    DEFAULT_AMBIENT_RGB
  );
  const [catalog, setCatalog] = useState<HomeCatalogState>(EMPTY_CATALOG);
  const [genreCatalog, setGenreCatalog] = useState<GenreCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // Infinite Scroll & Preload Buffer State
  const [dynamicRows, setDynamicRows] = useState<DynamicGenreRow[]>([]);
  const [genreCursor, setGenreCursor] = useState(0);
  const [exploreItems, setExploreItems] = useState<MediaItem[]>([]);
  const [explorePage, setExplorePage] = useState(1);
  const [exploreHasMore, setExploreHasMore] = useState(true);
  const [loadingInfinite, setLoadingInfinite] = useState(false);
  const loadingInfiniteRef = useRef(false);
  const infiniteSentinelRef = useRef<HTMLDivElement>(null);
  const exploreSeenKeysRef = useRef<Set<string>>(new Set());
  const sectionPreloadCacheRef = useRef<Map<string, SectionSeedBuffer>>(
    new Map()
  );

  // Search State
  const [isMuted, setIsMuted] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MediaItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const [searchPage, setSearchPage] = useState(1);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const searchLoadingMoreRef = useRef(false);

  const [detailItem, setDetailItem] = useState<MediaItem | null>(null);
  const [detailOpenEpisodes, setDetailOpenEpisodes] = useState(false);
  const [trailerItem, setTrailerItem] = useState<MediaItem | null>(null);
  const [playerTarget, setPlayerTarget] = useState<PlaybackTarget | null>(null);
  const shuffleHistoryRef = useRef<Set<string>>(new Set());

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [castDeviceName, setCastDeviceName] = useState<string | null>(
    () => castService.getSnapshot().deviceName
  );

  useEffect(() => {
    return castService.subscribe((snap) => {
      setCastDeviceName(snap.isConnected ? snap.deviceName || 'Televisor' : null);
    });
  }, []);

  const { myList, isInMyList, toggleMyList } = useMyList(
    activeProfile?.id ?? null
  );
  const { reminderKeys, hasReminder, toggleReminder } = useReminders(
    activeProfile?.id ?? null
  );

  const kidsMode = Boolean(activeProfile?.isKids);
  const favoriteGenresKey = (activeProfile?.favoriteGenres ?? []).join(',');
  const genreMap = genreCatalog?.genreMap ?? {};

  const {
    progressMap,
    continueWatchingItems,
    saveProgress,
    removeProgress,
    getProgressForItem,
  } = useWatchProgress(activeProfile?.id ?? null, kidsMode);

  const localCatalogPool = useMemo(() => {
    const all = [
      ...catalog.personalized.recommended,
      ...catalog.personalized.primaryGenreItems,
      ...catalog.trending,
      ...catalog.popularMovies,
      ...catalog.top10Series,
      ...catalog.netflixOriginals,
      ...catalog.topRatedMovies,
      ...catalog.topRatedSeries,
      ...catalog.nowPlaying,
      ...catalog.upcoming,
      ...dynamicRows.flatMap((r) => r.items),
      ...exploreItems,
    ];
    const deduped = new Map<string, MediaItem>();
    for (const item of all) {
      const key = `${inferMediaType(item)}-${item.id}`;
      if (!deduped.has(key)) deduped.set(key, item);
    }
    return Array.from(deduped.values());
  }, [catalog, dynamicRows, exploreItems]);

  const localPoolRef = useRef<MediaItem[]>([]);
  useEffect(() => {
    localPoolRef.current = localCatalogPool;
  }, [localCatalogPool]);

  const applySeedBufferToState = useCallback((seed: SectionSeedBuffer) => {
    setDynamicRows(seed.dynamicRows);
    setGenreCursor(seed.genreCursor);
    setExploreItems(seed.exploreItems);
    setExplorePage(seed.explorePage);
    setExploreHasMore(seed.exploreHasMore);
    exploreSeenKeysRef.current = new Set(
      seed.exploreItems.map((item) => `${inferMediaType(item)}-${item.id}`)
    );
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(false);
    const favGenres = favoriteGenresKey
      ? favoriteGenresKey.split(',').map(Number).filter(Boolean)
      : [28, 878, 53];

    try {
      const [
        genres,
        trending,
        popularMovies,
        top10Series,
        netflixOriginals,
        topRatedMovies,
        topRatedSeries,
        nowPlaying,
        upcoming,
        personalized,
        kidsHighlights,
      ] = await Promise.all([
        fetchGenreCatalog(),
        fetchTrendingAll(),
        fetchPopularMovies(),
        fetchTop10PopularSeries(),
        fetchNetflixOriginals(),
        fetchTopRatedMovies(),
        fetchTopRatedSeries(),
        fetchNowPlayingMovies(),
        fetchUpcomingMovies(),
        fetchPersonalizedForProfile(favGenres, kidsMode),
        kidsMode ? fetchKidsHighlights() : Promise.resolve(null),
      ]);

      setGenreCatalog(genres);

      // Aggressive parallel startup preloading: 12+ rows + 3 pages of Explore catalog ready immediately
      const homeSeedPromise = fetchSectionSeedBundle('inicio', genres, kidsMode);

      if (kidsMode && kidsHighlights) {
        setCatalog({
          trending: [
            ...kidsHighlights.movies.slice(0, 6),
            ...kidsHighlights.series.slice(0, 6),
          ],
          popularMovies: kidsHighlights.movies,
          top10Series: kidsHighlights.series.slice(0, 10),
          netflixOriginals: filterKidsMedia(netflixOriginals),
          topRatedMovies: kidsHighlights.topRated,
          topRatedSeries: kidsHighlights.series,
          nowPlaying: filterKidsMedia(nowPlaying),
          upcoming: filterKidsMedia(upcoming),
          personalized,
        });
      } else {
        setCatalog({
          trending,
          popularMovies,
          top10Series,
          netflixOriginals,
          topRatedMovies,
          topRatedSeries,
          nowPlaying,
          upcoming,
          personalized,
        });
      }

      const homeSeed = await homeSeedPromise;
      sectionPreloadCacheRef.current.set(`inicio-${kidsMode}`, homeSeed);
      applySeedBufferToState(homeSeed);

      // Warm Series & Películas caches quietly in the background
      const warmOtherSections = () => {
        void Promise.allSettled([
          fetchSectionSeedBundle('series', genres, kidsMode).then((buf) => {
            sectionPreloadCacheRef.current.set(`series-${kidsMode}`, buf);
          }),
          fetchSectionSeedBundle('peliculas', genres, kidsMode).then((buf) => {
            sectionPreloadCacheRef.current.set(`peliculas-${kidsMode}`, buf);
          }),
        ]);
      };
      if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(warmOtherSections);
      } else {
        globalThis.setTimeout(warmOtherSections, 350);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [applySeedBufferToState, favoriteGenresKey, kidsMode]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Hydrate or aggressively preload section buffer when switching sections / kidsMode
  useEffect(() => {
    if (
      !genreCatalog ||
      activeSection === 'mi-lista' ||
      activeSection === 'novedades'
    ) {
      return;
    }

    const cacheKey = `${activeSection}-${kidsMode}`;
    const cached = sectionPreloadCacheRef.current.get(cacheKey);
    if (cached) {
      applySeedBufferToState(cached);
      loadingInfiniteRef.current = false;
      setLoadingInfinite(false);
      return;
    }

    let cancelled = false;
    setDynamicRows([]);
    setGenreCursor(0);
    setExploreItems([]);
    setExplorePage(1);
    setExploreHasMore(true);
    exploreSeenKeysRef.current.clear();
    loadingInfiniteRef.current = true;
    setLoadingInfinite(true);

    fetchSectionSeedBundle(activeSection, genreCatalog, kidsMode)
      .then((seed) => {
        if (cancelled) return;
        sectionPreloadCacheRef.current.set(cacheKey, seed);
        applySeedBufferToState(seed);
      })
      .finally(() => {
        if (!cancelled) {
          loadingInfiniteRef.current = false;
          setLoadingInfinite(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeSection, activeProfile?.id, applySeedBufferToState, genreCatalog, kidsMode]);

  const genreQueue = useMemo(
    () => buildGenreQueue(activeSection, genreCatalog, kidsMode),
    [activeSection, genreCatalog, kidsMode]
  );

  // Infinite Scroll Loader
  const loadNextInfiniteBatch = useCallback(async () => {
    if (
      !activeProfile ||
      managingProfilesOverlay ||
      loading ||
      error ||
      loadingInfiniteRef.current ||
      activeSection === 'mi-lista' ||
      activeSection === 'novedades' ||
      searchQuery.trim().length > 0 ||
      !genreCatalog
    ) {
      return;
    }

    loadingInfiniteRef.current = true;
    setLoadingInfinite(true);

    try {
      if (genreCursor < genreQueue.length) {
        const batch = genreQueue.slice(genreCursor, genreCursor + 2);
        const results = await Promise.all(
          batch.map(async (entry) => ({
            key: entry.key,
            title: entry.title,
            items: await fetchDiscoverByGenre(
              entry.mediaType,
              entry.genreId,
              1,
              kidsMode
            ),
          }))
        );
        const nonEmpty = results.filter((r) => r.items.length > 0);
        setDynamicRows((prev) => {
          const existingKeys = new Set(prev.map((r) => r.key));
          return [...prev, ...nonEmpty.filter((r) => !existingKeys.has(r.key))];
        });
        setGenreCursor((prev) => prev + batch.length);
      } else if (exploreHasMore) {
        const page = explorePage;
        const { items: incoming, hasMore: more } = await fetchExplorePageBundle(
          activeSection,
          page,
          kidsMode
        );

        const uniqueIncoming: MediaItem[] = [];
        for (const item of incoming) {
          const key = `${inferMediaType(item)}-${item.id}`;
          if (!exploreSeenKeysRef.current.has(key)) {
            exploreSeenKeysRef.current.add(key);
            uniqueIncoming.push(item);
          }
        }

        if (uniqueIncoming.length > 0) {
          setExploreItems((prev) => [...prev, ...uniqueIncoming]);
        }
        setExplorePage((prev) => prev + 1);
        setExploreHasMore(more);
      }
    } catch {
      // Fail gracefully
    } finally {
      loadingInfiniteRef.current = false;
      setLoadingInfinite(false);
    }
  }, [
    activeProfile,
    activeSection,
    error,
    exploreHasMore,
    explorePage,
    genreCatalog,
    genreCursor,
    genreQueue,
    kidsMode,
    loading,
    managingProfilesOverlay,
    searchQuery,
  ]);

  // Background idle prefetch for next batch & next Explore page
  useEffect(() => {
    if (
      !activeProfile ||
      loading ||
      loadingInfinite ||
      !genreCatalog ||
      activeSection === 'mi-lista' ||
      activeSection === 'novedades' ||
      searchQuery.trim()
    ) {
      return;
    }

    const prefetchUpcoming = () => {
      if (genreCursor < genreQueue.length) {
        const nextEntries = genreQueue.slice(genreCursor, genreCursor + 2);
        nextEntries.forEach((entry) => {
          void fetchDiscoverByGenre(entry.mediaType, entry.genreId, 1, kidsMode);
        });
      } else if (exploreHasMore) {
        void fetchExplorePageBundle(activeSection, explorePage, kidsMode);
      }
    };

    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(prefetchUpcoming);
      return () => {
        window.cancelIdleCallback?.(id);
      };
    }

    const timer = globalThis.setTimeout(prefetchUpcoming, 280);
    return () => globalThis.clearTimeout(timer);
  }, [
    activeProfile,
    activeSection,
    exploreHasMore,
    explorePage,
    genreCatalog,
    genreCursor,
    genreQueue,
    kidsMode,
    loading,
    loadingInfinite,
    searchQuery,
  ]);

  // Predictive IntersectionObserver 2 screens ahead (rootMargin: 1600px 0px)
  useEffect(() => {
    const node = infiniteSentinelRef.current;
    if (
      !node ||
      !activeProfile ||
      managingProfilesOverlay ||
      loading ||
      activeSection === 'mi-lista' ||
      activeSection === 'novedades' ||
      searchQuery.trim()
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadNextInfiniteBatch();
        }
      },
      { rootMargin: '1600px 0px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [
    activeProfile,
    activeSection,
    loadNextInfiniteBatch,
    loading,
    managingProfilesOverlay,
    searchQuery,
    dynamicRows.length,
    exploreItems.length,
  ]);

  // 350ms debounce for live search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Execute Hybrid TMDB + Local Search (Page 1)
  useEffect(() => {
    const trimmed = debouncedQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearchLoading(false);
      setSearchPage(1);
      setSearchHasMore(false);
      return;
    }

    let cancelled = false;
    setSearchLoading(true);
    setSearchPage(1);

    searchHybrid(
      trimmed,
      1,
      localPoolRef.current,
      genreCatalog ?? undefined,
      kidsMode
    )
      .then((res) => {
        if (!cancelled) {
          setSearchResults(res.items);
          setSearchHasMore(res.hasMore);
          setSearchLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSearchResults([]);
          setSearchHasMore(false);
          setSearchLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, genreCatalog, kidsMode]);

  // Search Infinite Scroll Next Page
  const handleLoadMoreSearch = useCallback(async () => {
    const trimmed = debouncedQuery.trim();
    if (!trimmed || !searchHasMore || searchLoadingMoreRef.current) return;

    searchLoadingMoreRef.current = true;
    setSearchLoadingMore(true);
    const nextPage = searchPage + 1;

    try {
      const res = await searchHybrid(
        trimmed,
        nextPage,
        localPoolRef.current,
        genreCatalog ?? undefined,
        kidsMode
      );
      setSearchResults((prev) => {
        const seen = new Set(
          prev.map((item) => `${inferMediaType(item)}-${item.id}`)
        );
        const fresh = res.items.filter((item) => {
          const k = `${inferMediaType(item)}-${item.id}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        return [...prev, ...fresh];
      });
      setSearchPage(nextPage);
      setSearchHasMore(res.hasMore);
    } catch {
      setSearchHasMore(false);
    } finally {
      searchLoadingMoreRef.current = false;
      setSearchLoadingMore(false);
    }
  }, [debouncedQuery, genreCatalog, kidsMode, searchHasMore, searchPage]);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMessage(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  const handleDismissSplash = useCallback(() => {
    setShowSplash(false);
  }, []);

  const handleSelectProfile = useCallback(
    (id: string) => {
      selectProfile(id);
      setManagingProfilesOverlay(false);
      setPendingPinSwitchProfile(null);
      setActiveSection('inicio');
      setSearchQuery('');
      shuffleHistoryRef.current.clear();
      setShowProfileIntro(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [selectProfile]
  );

  const handleSwitchProfileFromNavbar = useCallback(
    (id: string) => {
      const target = profiles.find((p) => p.id === id);
      if (!target) return;
      if (isValidProfilePin(target.pin)) {
        setPendingPinSwitchProfile(target);
        return;
      }
      handleSelectProfile(id);
    },
    [handleSelectProfile, profiles]
  );

  const handleSelectSection = useCallback((section: NavSection) => {
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const handlePlay = useCallback(
    (item: MediaItem) => {
      const tmdbType = inferMediaType(item);
      const saved = getProgressForItem(item);
      if (tmdbType === 'tv') {
        const s = saved?.season ?? 1;
        const e = saved?.episode ?? 1;
        setPlayerTarget({
          item,
          mediaType: 'series',
          season: s,
          episode: e,
          subtitle: saved?.episodeName
            ? `T${s}:E${e} - ${saved.episodeName}`
            : `T${s}:E${e}`,
        });
      } else {
        setPlayerTarget({
          item,
          mediaType: 'movie',
        });
      }
    },
    [getProgressForItem]
  );

  const launchShufflePlayback = useCallback(
    (excludeCurrent = false) => {
      if (!activeProfile) return;
      if (excludeCurrent && playerTarget) {
        const curType = inferMediaType(playerTarget.item);
        shuffleHistoryRef.current.add(
          getWatchProgressKey(playerTarget.item.id, curType)
        );
      }

      let picked = pickSmartShuffleItem({
        pool: localPoolRef.current,
        favoriteGenres: activeProfile.favoriteGenres,
        kidsMode,
        progressMap,
        excludeKeys: shuffleHistoryRef.current,
      });

      if (!picked && shuffleHistoryRef.current.size > 0) {
        shuffleHistoryRef.current.clear();
        picked = pickSmartShuffleItem({
          pool: localPoolRef.current,
          favoriteGenres: activeProfile.favoriteGenres,
          kidsMode,
          progressMap,
          excludeKeys: shuffleHistoryRef.current,
        });
      }

      if (!picked) {
        showToast('Cargando recomendaciones para reproducir...');
        return;
      }

      const tmdbType = inferMediaType(picked);
      shuffleHistoryRef.current.add(getWatchProgressKey(picked.id, tmdbType));
      const saved = getProgressForItem(picked);
      if (tmdbType === 'tv') {
        const s = saved?.season ?? 1;
        const e = saved?.episode ?? 1;
        setPlayerTarget({
          item: picked,
          mediaType: 'series',
          season: s,
          episode: e,
          subtitle: saved?.episodeName
            ? `T${s}:E${e} - ${saved.episodeName}`
            : `T${s}:E${e}`,
          shuffleMode: true,
        });
      } else {
        setPlayerTarget({
          item: picked,
          mediaType: 'movie',
          shuffleMode: true,
        });
      }
    },
    [
      activeProfile,
      getProgressForItem,
      kidsMode,
      playerTarget,
      progressMap,
      showToast,
    ]
  );

  const handleMoreInfo = useCallback((item: MediaItem) => {
    setDetailOpenEpisodes(false);
    setDetailItem(item);
  }, []);

  const handleOpenEpisodes = useCallback((item: MediaItem) => {
    setDetailOpenEpisodes(true);
    setDetailItem(item);
  }, []);

  const handleToggleMyList = useCallback(
    (item: MediaItem) => {
      const mediaType = inferMediaType(item);
      const alreadyInList = isInMyList(item.id, mediaType);
      toggleMyList(item);
      const title = getMediaTitle(item);
      showToast(
        alreadyInList ? `Quitado de Mi lista: ${title}` : 'Agregado a Mi lista'
      );
    },
    [isInMyList, showToast, toggleMyList]
  );

  const handleToggleReminder = useCallback(
    (itemId: number, mediaType: MediaType) => {
      const already = hasReminder(itemId, mediaType);
      toggleReminder(itemId, mediaType);
      showToast(
        already
          ? 'Recordatorio desactivado'
          : 'Recordatorio activado para el estreno'
      );
    },
    [hasReminder, showToast, toggleReminder]
  );

  const heroItems = useMemo(() => {
    const pickTop6 = (pool: MediaItem[]) => {
      const seen = new Set<string>();
      const out: MediaItem[] = [];
      for (const item of pool) {
        if (!item.backdrop_path) continue;
        const k = `${inferMediaType(item)}-${item.id}`;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(item);
        if (out.length >= 6) break;
      }
      return out;
    };

    if (activeSection === 'series') {
      const pool = kidsMode
        ? catalog.top10Series
        : catalog.personalized.personalizedSeries.length > 0
          ? [...catalog.personalized.personalizedSeries, ...catalog.netflixOriginals]
          : catalog.netflixOriginals;
      return pickTop6(pool);
    }

    if (activeSection === 'peliculas') {
      const pool = kidsMode
        ? catalog.popularMovies
        : catalog.personalized.personalizedMovies.length > 0
          ? [...catalog.personalized.personalizedMovies, ...catalog.popularMovies]
          : catalog.popularMovies;
      return pickTop6(pool);
    }

    const homePool =
      catalog.personalized.recommended.length > 0
        ? [...catalog.personalized.recommended, ...catalog.trending]
        : catalog.trending;
    return pickTop6(homePool);
  }, [activeSection, catalog, kidsMode]);

  const primaryGenreLabel = useMemo(() => {
    const firstId = activeProfile?.favoriteGenres?.[0] ?? 28;
    return getGenreDisplayLabel(firstId, genreMap);
  }, [activeProfile?.favoriteGenres, genreMap]);

  const relatedSuggestions = useMemo(
    () =>
      buildRelatedSearchSuggestions(debouncedQuery || searchQuery, searchResults, genreMap),
    [debouncedQuery, genreMap, searchQuery, searchResults]
  );

  const isSearching = searchQuery.trim().length > 0;
  const anyModalOpen = Boolean(
    detailItem ||
      trailerItem ||
      playerTarget ||
      pendingPinSwitchProfile ||
      showProfileIntro
  );

  const currentViewKey = !activeProfile
    ? 'who-is-watching'
    : managingProfilesOverlay
      ? 'manage-profiles'
      : isSearching
        ? `search-${activeProfile.id}`
        : `${activeSection}-${activeProfile.id}`;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#141414] text-white flex flex-col">
        <AnimatePresence>
          {showSplash && <SplashIntro onDismiss={handleDismissSplash} />}
        </AnimatePresence>

        <AnimatePresence>
          {showProfileIntro && (
            <ProfileSwitchIntro onFinish={() => setShowProfileIntro(false)} />
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {!activeProfile || managingProfilesOverlay ? (
            <motion.div
              key={currentViewKey}
              initial={{ opacity: 0, scale: 1.02 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            >
              <WhoIsWatching
                profiles={profiles}
                heroBackdropUrl={getImageUrl(
                  catalog.trending[0]?.backdrop_path,
                  'w1280'
                )}
                initialManageMode={managingProfilesOverlay}
                onSelectProfile={handleSelectProfile}
                onSaveProfile={saveProfile}
                onDeleteProfile={deleteProfile}
                onExitEditToCatalog={
                  activeProfile
                    ? () => setManagingProfilesOverlay(false)
                    : undefined
                }
              />
            </motion.div>
          ) : (
            <motion.div
              key={`shell-${activeProfile.id}`}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              className="min-h-screen flex flex-col"
            >
              <Navbar
                activeSection={activeSection}
                onSelectSection={handleSelectSection}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                myListCount={myList.length}
                remindersCount={reminderKeys.length}
                profiles={profiles}
                activeProfile={activeProfile}
                onSwitchProfile={handleSwitchProfileFromNavbar}
                onManageProfiles={() => setManagingProfilesOverlay(true)}
                onShufflePlay={() => launchShufflePlayback(false)}
                castDeviceName={castDeviceName}
                onCastBadgeClick={() => {
                  if (continueWatchingItems[0]) {
                    handlePlay(continueWatchingItems[0]);
                  } else {
                    castService.disconnect();
                    showToast('Transmisión en TV detenida');
                  }
                }}
                onSignOut={() => {
                  setSearchQuery('');
                  setManagingProfilesOverlay(false);
                  setPendingPinSwitchProfile(null);
                  signOutProfile();
                }}
              />

              <main className="flex-1">
                <AnimatePresence mode="wait">
                  {isSearching ? (
                    <motion.div
                      key={`search-view-${activeProfile.id}`}
                      variants={SECTION_TRANSITION_VARIANTS}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                    >
                      <CatalogGridView
                        title={`Resultados para "${searchQuery.trim()}"`}
                        isSearchView
                        searchQuery={searchQuery}
                        relatedSuggestions={relatedSuggestions}
                        onSelectSuggestion={(term) => setSearchQuery(term)}
                        items={searchResults}
                        loading={searchLoading || searchQuery !== debouncedQuery}
                        loadingMore={searchLoadingMore}
                        hasMore={searchHasMore}
                        onLoadMore={handleLoadMoreSearch}
                        emptyTitle="No encontramos coincidencias"
                        emptyDescription=""
                        genreMap={genreMap}
                        isInMyList={isInMyList}
                        onToggleMyList={handleToggleMyList}
                        onPlay={handlePlay}
                        onMoreInfo={handleMoreInfo}
                        onOpenEpisodes={handleOpenEpisodes}
                      />
                    </motion.div>
                  ) : activeSection === 'mi-lista' ? (
                    <motion.div
                      key={`mi-lista-${activeProfile.id}`}
                      variants={SECTION_TRANSITION_VARIANTS}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                    >
                      <MyCinefluxHub
                        profile={activeProfile}
                        myList={myList}
                        continueWatchingItems={continueWatchingItems}
                        progressMap={progressMap}
                        reminderKeys={reminderKeys}
                        catalogPool={localCatalogPool}
                        recommendedItems={
                          catalog.personalized.recommended.length > 0
                            ? catalog.personalized.recommended
                            : catalog.trending
                        }
                        genreMap={genreMap}
                        isInMyList={isInMyList}
                        onToggleMyList={handleToggleMyList}
                        onToggleReminder={handleToggleReminder}
                        onRemoveProgress={removeProgress}
                        onPlay={handlePlay}
                        onMoreInfo={handleMoreInfo}
                        onOpenEpisodes={handleOpenEpisodes}
                        onBackHome={() => handleSelectSection('inicio')}
                      />
                    </motion.div>
                  ) : activeSection === 'novedades' ? (
                    <motion.div
                      key={`novedades-${activeProfile.id}`}
                      variants={SECTION_TRANSITION_VARIANTS}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                    >
                      <NovedadesPopularView
                        kidsMode={kidsMode}
                        genreMap={genreMap}
                        isInMyList={isInMyList}
                        onToggleMyList={handleToggleMyList}
                        hasReminder={hasReminder}
                        onToggleReminder={handleToggleReminder}
                        onPlay={handlePlay}
                        onMoreInfo={handleMoreInfo}
                      />
                    </motion.div>
                  ) : error ? (
                    <motion.div
                      key="error-view"
                      variants={SECTION_TRANSITION_VARIANTS}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                    >
                      <HeroErrorState onRetry={loadCatalog} />
                    </motion.div>
                  ) : (
                    <motion.div
                      key={`section-${activeSection}-${activeProfile.id}`}
                      variants={SECTION_TRANSITION_VARIANTS}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                      className="relative"
                    >
                      {/* Extended Soft Ambient Backdrop Behind Hero & Top Rows */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute top-[65vh] inset-x-0 h-[560px] z-0"
                        style={{
                          transition: 'background 1.2s ease',
                          background: `radial-gradient(ellipse 85% 65% at 50% 0%, ${formatAmbientRgba(
                            heroAmbientRgb,
                            0.18
                          )} 0%, ${formatAmbientRgba(
                            heroAmbientRgb,
                            0.06
                          )} 45%, #141414 88%)`,
                        }}
                      />

                      <HeroBillboard
                        items={heroItems}
                        loading={loading}
                        isMuted={isMuted}
                        onToggleMute={handleToggleMute}
                        pauseAutoSlide={anyModalOpen}
                        autoplayPreviews={activeProfile.autoplayPreviews}
                        onAmbientColorChange={setHeroAmbientRgb}
                        onPlay={handlePlay}
                        onMoreInfo={handleMoreInfo}
                      />

                      <div className="-mt-20 md:-mt-28 relative z-20">
                        {activeSection === 'inicio' && (
                          kidsMode ? (
                            <>
                              {continueWatchingItems.length > 0 && (
                                <RowCarousel
                                  title="Continuar viendo"
                                  items={continueWatchingItems}
                                  variant="continue"
                                  loading={false}
                                  genreMap={genreMap}
                                  progressMap={progressMap}
                                  onRemoveProgress={removeProgress}
                                  isInMyList={isInMyList}
                                  onToggleMyList={handleToggleMyList}
                                  onPlay={handlePlay}
                                  onMoreInfo={handleMoreInfo}
                                />
                              )}
                              <RowCarousel
                                title="Dibujos animados populares"
                                items={catalog.popularMovies}
                                variant="landscape"
                                loading={loading}
                                genreMap={genreMap}
                                isInMyList={isInMyList}
                                onToggleMyList={handleToggleMyList}
                                onPlay={handlePlay}
                                onMoreInfo={handleMoreInfo}
                              />
                              <RowCarousel
                                title="Aventuras en familia"
                                items={
                                  catalog.personalized.primaryGenreItems.length > 0
                                    ? catalog.personalized.primaryGenreItems
                                    : catalog.trending
                                }
                                variant="landscape"
                                loading={loading}
                                genreMap={genreMap}
                                isInMyList={isInMyList}
                                onToggleMyList={handleToggleMyList}
                                onPlay={handlePlay}
                                onMoreInfo={handleMoreInfo}
                                onOpenEpisodes={handleOpenEpisodes}
                              />
                              <RowCarousel
                                title="Las 10 series animadas más populares"
                                items={catalog.top10Series}
                                variant="top10"
                                loading={loading}
                                genreMap={genreMap}
                                isInMyList={isInMyList}
                                onToggleMyList={handleToggleMyList}
                                onPlay={handlePlay}
                                onMoreInfo={handleMoreInfo}
                                onOpenEpisodes={handleOpenEpisodes}
                              />
                              <RowCarousel
                                title="Solo en CINEFLUX"
                                items={catalog.netflixOriginals}
                                variant="netflix-original"
                                loading={loading}
                                genreMap={genreMap}
                                isInMyList={isInMyList}
                                onToggleMyList={handleToggleMyList}
                                onPlay={handlePlay}
                                onMoreInfo={handleMoreInfo}
                                onOpenEpisodes={handleOpenEpisodes}
                              />
                              <RowCarousel
                                title="Películas animadas favoritas"
                                items={catalog.topRatedMovies}
                                variant="landscape"
                                loading={loading}
                                genreMap={genreMap}
                                isInMyList={isInMyList}
                                onToggleMyList={handleToggleMyList}
                                onPlay={handlePlay}
                                onMoreInfo={handleMoreInfo}
                              />
                            </>
                          ) : (
                            <>
                              {continueWatchingItems.length > 0 && (
                                <RowCarousel
                                  title="Continuar viendo"
                                  items={continueWatchingItems}
                                  variant="continue"
                                  loading={false}
                                  genreMap={genreMap}
                                  progressMap={progressMap}
                                  onRemoveProgress={removeProgress}
                                  isInMyList={isInMyList}
                                  onToggleMyList={handleToggleMyList}
                                  onPlay={handlePlay}
                                  onMoreInfo={handleMoreInfo}
                                  onOpenEpisodes={handleOpenEpisodes}
                                />
                              )}
                              <RowCarousel
                                title={`Recomendado para ${activeProfile.name}`}
                                items={
                                  catalog.personalized.recommended.length > 0
                                    ? catalog.personalized.recommended
                                    : catalog.trending
                                }
                                variant="landscape"
                                loading={loading}
                                genreMap={genreMap}
                                isInMyList={isInMyList}
                                onToggleMyList={handleToggleMyList}
                                onPlay={handlePlay}
                                onMoreInfo={handleMoreInfo}
                                onOpenEpisodes={handleOpenEpisodes}
                              />
                              <RowCarousel
                                title={`Porque te gusta ${primaryGenreLabel}`}
                                items={
                                  catalog.personalized.primaryGenreItems.length > 0
                                    ? catalog.personalized.primaryGenreItems
                                    : catalog.popularMovies
                                }
                                variant="landscape"
                                loading={loading}
                                genreMap={genreMap}
                                isInMyList={isInMyList}
                                onToggleMyList={handleToggleMyList}
                                onPlay={handlePlay}
                                onMoreInfo={handleMoreInfo}
                                onOpenEpisodes={handleOpenEpisodes}
                              />
                              <RowCarousel
                                title={`Top 10 elegido para ${activeProfile.name}`}
                                items={
                                  catalog.personalized.top10ForProfile.length > 0
                                    ? catalog.personalized.top10ForProfile
                                    : catalog.top10Series
                                }
                                variant="top10"
                                loading={loading}
                                genreMap={genreMap}
                                isInMyList={isInMyList}
                                onToggleMyList={handleToggleMyList}
                                onPlay={handlePlay}
                                onMoreInfo={handleMoreInfo}
                                onOpenEpisodes={handleOpenEpisodes}
                              />
                              <RowCarousel
                                title="Solo en CINEFLUX"
                                items={catalog.netflixOriginals}
                                variant="netflix-original"
                                loading={loading}
                                genreMap={genreMap}
                                isInMyList={isInMyList}
                                onToggleMyList={handleToggleMyList}
                                onPlay={handlePlay}
                                onMoreInfo={handleMoreInfo}
                                onOpenEpisodes={handleOpenEpisodes}
                              />
                              <RowCarousel
                                title="Tendencias ahora"
                                items={catalog.trending}
                                variant="landscape"
                                loading={loading}
                                genreMap={genreMap}
                                isInMyList={isInMyList}
                                onToggleMyList={handleToggleMyList}
                                onPlay={handlePlay}
                                onMoreInfo={handleMoreInfo}
                                onOpenEpisodes={handleOpenEpisodes}
                              />
                              <RowCarousel
                                title="Aclamadas por la crítica"
                                items={catalog.topRatedMovies}
                                variant="landscape"
                                loading={loading}
                                genreMap={genreMap}
                                isInMyList={isInMyList}
                                onToggleMyList={handleToggleMyList}
                                onPlay={handlePlay}
                                onMoreInfo={handleMoreInfo}
                              />
                            </>
                          )
                        )}

                        {activeSection === 'series' && (
                          <>
                            <RowCarousel
                              title="Solo en CINEFLUX"
                              items={catalog.netflixOriginals}
                              variant="netflix-original"
                              loading={loading}
                              genreMap={genreMap}
                              isInMyList={isInMyList}
                              onToggleMyList={handleToggleMyList}
                              onPlay={handlePlay}
                              onMoreInfo={handleMoreInfo}
                              onOpenEpisodes={handleOpenEpisodes}
                            />
                            <RowCarousel
                              title="Las 10 series más populares hoy"
                              items={catalog.top10Series}
                              variant="top10"
                              loading={loading}
                              genreMap={genreMap}
                              isInMyList={isInMyList}
                              onToggleMyList={handleToggleMyList}
                              onPlay={handlePlay}
                              onMoreInfo={handleMoreInfo}
                              onOpenEpisodes={handleOpenEpisodes}
                            />
                            <RowCarousel
                              title="Series aclamadas por la crítica"
                              items={catalog.topRatedSeries}
                              variant="landscape"
                              loading={loading}
                              genreMap={genreMap}
                              isInMyList={isInMyList}
                              onToggleMyList={handleToggleMyList}
                              onPlay={handlePlay}
                              onMoreInfo={handleMoreInfo}
                              onOpenEpisodes={handleOpenEpisodes}
                            />
                          </>
                        )}

                        {activeSection === 'peliculas' && (
                          <>
                            <RowCarousel
                              title="Películas populares ahora"
                              items={catalog.popularMovies}
                              variant="landscape"
                              loading={loading}
                              genreMap={genreMap}
                              isInMyList={isInMyList}
                              onToggleMyList={handleToggleMyList}
                              onPlay={handlePlay}
                              onMoreInfo={handleMoreInfo}
                            />
                            <RowCarousel
                              title="Aclamadas por la crítica"
                              items={catalog.topRatedMovies}
                              variant="landscape"
                              loading={loading}
                              genreMap={genreMap}
                              isInMyList={isInMyList}
                              onToggleMyList={handleToggleMyList}
                              onPlay={handlePlay}
                              onMoreInfo={handleMoreInfo}
                            />
                            <RowCarousel
                              title="En cartelera"
                              items={catalog.nowPlaying}
                              variant="landscape"
                              loading={loading}
                              genreMap={genreMap}
                              isInMyList={isInMyList}
                              onToggleMyList={handleToggleMyList}
                              onPlay={handlePlay}
                              onMoreInfo={handleMoreInfo}
                            />
                          </>
                        )}

                        {/* Phase 1: Dynamic Genre Rows */}
                        {dynamicRows.map((row) => (
                          <RowCarousel
                            key={row.key}
                            title={row.title}
                            items={row.items}
                            variant="landscape"
                            loading={false}
                            genreMap={genreMap}
                            isInMyList={isInMyList}
                            onToggleMyList={handleToggleMyList}
                            onPlay={handlePlay}
                            onMoreInfo={handleMoreInfo}
                            onOpenEpisodes={handleOpenEpisodes}
                          />
                        ))}

                        {/* Phase 2: Endless Explore Grid */}
                        <InfiniteCatalogGrid
                          items={exploreItems}
                          genreMap={genreMap}
                          isInMyList={isInMyList}
                          onToggleMyList={handleToggleMyList}
                          onPlay={handlePlay}
                          onMoreInfo={handleMoreInfo}
                          onOpenEpisodes={handleOpenEpisodes}
                        />

                        {/* Infinite Scroll Sentinel */}
                        {(genreCursor < genreQueue.length || exploreHasMore) && (
                          <div
                            ref={infiniteSentinelRef}
                            aria-hidden="true"
                            className="w-full py-10 flex items-center justify-center"
                          >
                            {loadingInfinite && (
                              <div className="w-8 h-8 rounded-full border-[3px] border-[#E50914] border-t-transparent animate-spin" />
                            )}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </main>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Modals */}
        <AnimatePresence>
          {pendingPinSwitchProfile && (
            <ProfilePinModal
              profile={pendingPinSwitchProfile}
              onSuccess={() => handleSelectProfile(pendingPinSwitchProfile.id)}
              onCancel={() => setPendingPinSwitchProfile(null)}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {detailItem && (
            <DetailModal
              key={`detail-${inferMediaType(detailItem)}-${detailItem.id}`}
              item={detailItem}
              genreMap={genreMap}
              savedProgress={getProgressForItem(detailItem)}
              initialScrollToEpisodes={detailOpenEpisodes}
              inMyList={isInMyList(detailItem.id, inferMediaType(detailItem))}
              onToggleMyList={handleToggleMyList}
              onSelectMediaItem={(nextItem) => {
                setDetailOpenEpisodes(false);
                setDetailItem(nextItem);
              }}
              onPlay={(target) => {
                setDetailItem(null);
                setDetailOpenEpisodes(false);
                setPlayerTarget(target);
              }}
              onPlayTrailer={(item) => {
                setDetailItem(null);
                setDetailOpenEpisodes(false);
                setTrailerItem(item);
              }}
              onClose={() => {
                setDetailItem(null);
                setDetailOpenEpisodes(false);
              }}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {playerTarget && (
            <VideoPlayerModal
              key={`player-${playerTarget.mediaType}-${playerTarget.item.id}-${playerTarget.season ?? 0}-${playerTarget.episode ?? 0}`}
              target={playerTarget}
              savedProgress={getProgressForItem(playerTarget.item)}
              onSaveProgress={saveProgress}
              onTargetChange={setPlayerTarget}
              onShuffleNext={
                playerTarget.shuffleMode
                  ? () => launchShufflePlayback(true)
                  : undefined
              }
              onClose={() => setPlayerTarget(null)}
              onWatchTrailer={() => {
                const item = playerTarget.item;
                setPlayerTarget(null);
                setTrailerItem(item);
              }}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {trailerItem && (
            <TrailerModal
              key={`trailer-${inferMediaType(trailerItem)}-${trailerItem.id}`}
              item={trailerItem}
              isMuted={isMuted}
              onClose={() => setTrailerItem(null)}
            />
          )}
        </AnimatePresence>

        {/* Discrete Bottom Toast */}
        <AnimatePresence>
          {toastMessage && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.96 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-[#181818] border border-white/15 px-4 py-2.5 rounded-[4px] shadow-[0_12px_32px_rgba(0,0,0,0.85)] flex items-center gap-2 text-[13px] font-medium text-white pointer-events-none"
            >
              <Check className="w-4 h-4 text-[#46D369] shrink-0" />
              <span>{toastMessage}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
