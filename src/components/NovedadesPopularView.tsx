import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  CalendarClock,
  Check,
  Flame,
  Info,
  Play,
  Plus,
  Trophy,
  Tv,
} from 'lucide-react';
import type { MediaItem, MediaType } from '../types/tmdb';
import {
  fetchPopularMovies,
  fetchTop10PopularSeries,
  fetchTrendingAll,
  fetchUpcomingMovies,
  fetchUpcomingTvOnTheAir,
  getImageUrl,
} from '../services/tmdb';
import {
  getMediaTitle,
  inferMediaType,
  resolveGenreNames,
} from '../utils/mediaHelpers';
import { filterKidsMedia } from '../utils/profileHelpers';
import { MediaLogoTitle } from './MediaLogoTitle';
import { Top10NumberSvg } from './NetflixBrand';

type NovedadesTab = 'upcoming' | 'everyone' | 'top10_movies' | 'top10_series';

interface NovedadesPopularViewProps {
  kidsMode: boolean;
  genreMap: Record<number, string>;
  isInMyList: (id: number, mediaType?: MediaType) => boolean;
  onToggleMyList: (item: MediaItem) => void;
  hasReminder: (id: number, mediaType: MediaType) => boolean;
  onToggleReminder: (id: number, mediaType: MediaType) => void;
  onPlay: (item: MediaItem) => void;
  onMoreInfo: (item: MediaItem) => void;
}

const SPANISH_MONTHS_SHORT = [
  'ENE',
  'FEB',
  'MAR',
  'ABR',
  'MAY',
  'JUN',
  'JUL',
  'AGO',
  'SEP',
  'OCT',
  'NOV',
  'DIC',
];

function parseTimelineDateParts(dateStr?: string): {
  month: string;
  day: string;
  formatted: string;
} {
  if (!dateStr) {
    return { month: 'PRÓX', day: '--', formatted: 'Próximo estreno' };
  }
  const parsed = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return { month: 'PRÓX', day: '--', formatted: 'Próximo estreno' };
  }
  const monthIdx = parsed.getMonth();
  const day = String(parsed.getDate()).padStart(2, '0');
  const formatted = parsed.toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return {
    month: SPANISH_MONTHS_SHORT[monthIdx] ?? 'PRÓX',
    day,
    formatted: `Estreno: ${formatted}`,
  };
}

export function NovedadesPopularView({
  kidsMode,
  genreMap,
  isInMyList,
  onToggleMyList,
  hasReminder,
  onToggleReminder,
  onPlay,
  onMoreInfo,
}: NovedadesPopularViewProps) {
  const [activeTab, setActiveTab] = useState<NovedadesTab>('upcoming');
  const [upcomingItems, setUpcomingItems] = useState<MediaItem[]>([]);
  const [trendingItems, setTrendingItems] = useState<MediaItem[]>([]);
  const [topMovies, setTopMovies] = useState<MediaItem[]>([]);
  const [topSeries, setTopSeries] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [shakingBellKey, setShakingBellKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    Promise.all([
      fetchUpcomingMovies().catch(() => []),
      fetchUpcomingTvOnTheAir().catch(() => []),
      fetchTrendingAll().catch(() => []),
      fetchPopularMovies().catch(() => []),
      fetchTop10PopularSeries().catch(() => []),
    ])
      .then(([moviesUp, tvOnAir, trending, popMovies, popSeries]) => {
        if (cancelled) return;
        const rawUpcoming = [...moviesUp, ...tvOnAir];
        const dedupedUpcoming = new Map<string, MediaItem>();
        for (const item of rawUpcoming) {
          const k = `${inferMediaType(item)}-${item.id}`;
          if (!dedupedUpcoming.has(k) && (item.backdrop_path || item.poster_path)) {
            dedupedUpcoming.set(k, item);
          }
        }
        const sortedUpcoming = Array.from(dedupedUpcoming.values()).sort((a, b) => {
          const da = a.release_date || a.first_air_date || '';
          const db = b.release_date || b.first_air_date || '';
          return db.localeCompare(da);
        });

        setUpcomingItems(
          kidsMode ? filterKidsMedia(sortedUpcoming) : sortedUpcoming
        );
        setTrendingItems(kidsMode ? filterKidsMedia(trending) : trending);
        setTopMovies(
          (kidsMode ? filterKidsMedia(popMovies) : popMovies).slice(0, 10)
        );
        setTopSeries(
          (kidsMode ? filterKidsMedia(popSeries) : popSeries).slice(0, 10)
        );
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [kidsMode]);

  const filterButtons: Array<{
    id: NovedadesTab;
    label: string;
    icon: React.ReactNode;
  }> = useMemo(
    () => [
      {
        id: 'upcoming',
        label: 'Próximamente',
        icon: <CalendarClock className="w-4 h-4" />,
      },
      {
        id: 'everyone',
        label: 'Todo el mundo está viendo',
        icon: <Flame className="w-4 h-4" />,
      },
      {
        id: 'top10_movies',
        label: 'Top 10 Películas',
        icon: <Trophy className="w-4 h-4" />,
      },
      {
        id: 'top10_series',
        label: 'Top 10 Series',
        icon: <Tv className="w-4 h-4" />,
      },
    ],
    []
  );

  const activeRankedList =
    activeTab === 'top10_movies'
      ? topMovies
      : activeTab === 'top10_series'
        ? topSeries
        : trendingItems;

  return (
    <section
      aria-label="Novedades populares"
      className="min-h-screen bg-[#141414] pt-[92px] pb-16 px-[4%] max-w-[1160px] mx-auto"
    >
      {/* Top Sub-Tabs with Physical Sliding layoutId Indicator */}
      <div
        role="tablist"
        aria-label="Categorías de novedades populares"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-5 mb-6 border-b border-white/10"
      >
        {filterButtons.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <motion.button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => setActiveTab(tab.id)}
              className={`relative inline-flex items-center gap-2 px-4 py-2 rounded-[8px] text-[13px] sm:text-[14px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isActive
                  ? 'text-black'
                  : 'text-[#E5E5E5] hover:text-white bg-white/[0.04] ring-1 ring-white/10'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="novedades-subtab-indicator"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-[8px] bg-white shadow-md"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-2">
                {tab.icon}
                <span>{tab.label}</span>
              </span>
            </motion.button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-8">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="flex gap-6">
              <div className="w-16 h-16 rounded-[8px] netflix-shimmer shrink-0" />
              <div className="flex-1 aspect-video max-h-[340px] rounded-[8px] netflix-shimmer" />
            </div>
          ))}
        </div>
      ) : activeTab === 'upcoming' ? (
        <div className="space-y-10">
          {upcomingItems.slice(0, 14).map((item, idx) => {
            const mediaType = inferMediaType(item);
            const title = getMediaTitle(item);
            const dateStr = item.release_date || item.first_air_date;
            const dateParts = parseTimelineDateParts(dateStr);
            const backdropUrl = getImageUrl(
              item.backdrop_path || item.poster_path,
              'w780'
            );
            const genres = resolveGenreNames(item, genreMap, undefined, 3);
            const reminded = hasReminder(item.id, mediaType);
            const bellKey = `${mediaType}-${item.id}`;
            const isShaking = shakingBellKey === bellKey;

            return (
              <motion.article
                key={bellKey}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.1 }}
                transition={{
                  duration: 0.35,
                  delay: idx < 4 ? idx * 0.04 : 0,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="flex flex-col sm:flex-row gap-4 sm:gap-7 items-start"
              >
                {/* Left Narrow Timeline Date Column */}
                <div className="w-full sm:w-20 shrink-0 flex sm:flex-col items-baseline sm:items-start gap-2 sm:gap-0.5 pt-1">
                  <span className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#B3B3B3]">
                    {dateParts.month}
                  </span>
                  <span className="text-[32px] sm:text-[38px] font-black text-white leading-none tabular-nums">
                    {dateParts.day}
                  </span>
                </div>

                {/* Right Wide Timeline Card */}
                <div className="flex-1 w-full bg-[#181818] ring-1 ring-white/10 rounded-[8px] overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
                  <div
                    onClick={() => onMoreInfo(item)}
                    className="relative w-full aspect-video max-h-[380px] bg-[#222222] cursor-pointer group overflow-hidden"
                  >
                    {backdropUrl ? (
                      <img
                        src={backdropUrl}
                        alt={title}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full bg-[#242424]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#181818] via-transparent to-black/20" />
                    <span className="absolute top-3 left-3 px-2 py-0.5 rounded-[3px] bg-black/75 ring-1 ring-white/15 text-[10px] font-bold tracking-wider uppercase text-white">
                      {mediaType === 'tv' ? 'Serie' : 'Película'}
                    </span>
                  </div>

                  <div className="p-5 sm:p-6 space-y-3.5">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <MediaLogoTitle
                          tmdbId={item.id}
                          mediaType={mediaType}
                          title={title}
                          as="h2"
                          wrapperClassName="min-h-[68px] sm:min-h-[82px] flex items-end"
                          logoClassName="max-h-[68px] sm:max-h-[82px] w-auto max-w-[240px] sm:max-w-[300px] object-contain object-left drop-shadow-[0_3px_10px_rgba(0,0,0,0.8)]"
                          fallbackClassName="text-[22px] sm:text-[26px] font-extrabold text-white leading-tight"
                        />
                        <p className="text-[12px] font-semibold text-[#B3B3B3] tabular-nums">
                          {dateParts.formatted}
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.04 }}
                          whileTap={{ scale: 0.94 }}
                          onClick={() => {
                            if (!reminded) {
                              setShakingBellKey(bellKey);
                              window.setTimeout(() => {
                                setShakingBellKey((cur) =>
                                  cur === bellKey ? null : cur
                                );
                              }, 420);
                            }
                            onToggleReminder(item.id, mediaType);
                          }}
                          className={`inline-flex items-center gap-2 px-4 py-2 rounded-[6px] text-[13px] font-semibold cursor-pointer transition-colors ring-1 ${
                            reminded
                              ? 'bg-[#46D369]/15 ring-[#46D369] text-[#46D369]'
                              : 'bg-white/10 hover:bg-white/20 ring-white/20 text-white'
                          }`}
                        >
                          <AnimatePresence mode="wait" initial={false}>
                            {reminded && !isShaking ? (
                              <motion.span
                                key="check"
                                initial={{ scale: 0.5, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.5, opacity: 0 }}
                                transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                                className="flex items-center"
                              >
                                <Check className="w-4 h-4" />
                              </motion.span>
                            ) : (
                              <motion.span
                                key="bell"
                                animate={
                                  isShaking
                                    ? { rotate: [0, -18, 18, -10, 10, 0] }
                                    : { rotate: 0 }
                                }
                                transition={{ duration: 0.38 }}
                                className="flex items-center"
                              >
                                <Bell className="w-4 h-4" />
                              </motion.span>
                            )}
                          </AnimatePresence>
                          <span>
                            {reminded ? 'Recordatorio activado' : 'Recordarme'}
                          </span>
                        </motion.button>

                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.04 }}
                          whileTap={{ scale: 0.94 }}
                          onClick={() => onMoreInfo(item)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[6px] bg-[#2B2B2B] hover:bg-[#3A3A3A] ring-1 ring-white/20 text-white text-[13px] font-semibold cursor-pointer transition-colors"
                        >
                          <Info className="w-4 h-4" />
                          <span>Info</span>
                        </motion.button>
                      </div>
                    </div>

                    <p className="text-[14px] text-[#D2D2D2] leading-relaxed line-clamp-3">
                      {item.overview ||
                        'Próximamente disponible en CINEFLUX.'}
                    </p>

                    {genres.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-medium text-white/85 pt-0.5">
                        {genres.map((g, gIdx) => (
                          <React.Fragment key={g}>
                            {gIdx > 0 && (
                              <span className="text-[#666666]" aria-hidden="true">
                                •
                              </span>
                            )}
                            <span>{g}</span>
                          </React.Fragment>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      ) : (
        <div className="space-y-6">
          {activeRankedList.map((item, idx) => {
            const mediaType = inferMediaType(item);
            const title = getMediaTitle(item);
            const backdropUrl = getImageUrl(
              item.backdrop_path || item.poster_path,
              'w780'
            );
            const genres = resolveGenreNames(item, genreMap, undefined, 3);
            const inList = isInMyList(item.id, mediaType);
            const showRank =
              activeTab === 'top10_movies' || activeTab === 'top10_series';

            return (
              <motion.article
                key={`${mediaType}-${item.id}`}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.1 }}
                transition={{
                  duration: 0.3,
                  delay: idx < 4 ? idx * 0.04 : 0,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="flex flex-col md:flex-row gap-4 md:gap-6 bg-[#181818] ring-1 ring-white/10 rounded-[8px] overflow-hidden p-4 sm:p-5 items-stretch shadow-[0_18px_40px_rgba(0,0,0,0.65)]"
              >
                {showRank && (
                  <div className="hidden md:flex items-center justify-center w-24 shrink-0">
                    <div className="h-28">
                      <Top10NumberSvg rank={idx + 1} applyDecreasingScale={false} />
                    </div>
                  </div>
                )}

                <div
                  onClick={() => onMoreInfo(item)}
                  className="relative w-full md:w-[300px] aspect-video rounded-[6px] overflow-hidden bg-[#222222] shrink-0 cursor-pointer group"
                >
                  {backdropUrl && (
                    <img
                      src={backdropUrl}
                      alt={title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  )}
                  {showRank && (
                    <span className="md:hidden absolute top-2 left-2 px-2 py-0.5 rounded-[3px] bg-[#E50914] text-xs font-black text-white tabular-nums">
                      N.º {idx + 1}
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <MediaLogoTitle
                      tmdbId={item.id}
                      mediaType={mediaType}
                      title={title}
                      as="h2"
                      wrapperClassName="min-h-[54px] flex items-end"
                      logoClassName="max-h-[54px] w-auto max-w-[230px] object-contain object-left"
                      fallbackClassName="text-[20px] sm:text-[22px] font-bold text-white"
                    />
                    <p className="text-[13px] sm:text-[14px] text-[#CCCCCC] leading-relaxed line-clamp-3">
                      {item.overview ||
                        'Disponible ahora en el catálogo de CINEFLUX.'}
                    </p>
                    {genres.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-white/80">
                        {genres.map((g, gIdx) => (
                          <React.Fragment key={g}>
                            {gIdx > 0 && (
                              <span className="text-[#666666]" aria-hidden="true">
                                •
                              </span>
                            )}
                            <span>{g}</span>
                          </React.Fragment>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 flex-wrap pt-1">
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.04 }}
                      whileTap={{ scale: 0.94 }}
                      onClick={() => onPlay(item)}
                      className="inline-flex items-center gap-2 bg-white hover:bg-white/90 text-black font-bold text-[13px] px-4 py-2 rounded-[6px] cursor-pointer transition-colors"
                    >
                      <Play className="w-4 h-4 fill-black text-black" />
                      <span>Reproducir</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.04 }}
                      whileTap={{ scale: 0.94 }}
                      onClick={() => onToggleMyList(item)}
                      className="inline-flex items-center gap-1.5 bg-[#262626] hover:bg-[#333333] ring-1 ring-white/20 text-white font-semibold text-[13px] px-3.5 py-2 rounded-[6px] cursor-pointer transition-colors"
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        {inList ? (
                          <motion.span
                            key="check"
                            initial={{ rotate: -90, scale: 0.6, opacity: 0 }}
                            animate={{ rotate: 0, scale: 1, opacity: 1 }}
                            exit={{ rotate: 90, scale: 0.6, opacity: 0 }}
                            transition={{ duration: 0.18 }}
                            className="flex items-center"
                          >
                            <Check className="w-4 h-4 text-[#46D369]" />
                          </motion.span>
                        ) : (
                          <motion.span
                            key="plus"
                            initial={{ rotate: 90, scale: 0.6, opacity: 0 }}
                            animate={{ rotate: 0, scale: 1, opacity: 1 }}
                            exit={{ rotate: -90, scale: 0.6, opacity: 0 }}
                            transition={{ duration: 0.18 }}
                            className="flex items-center"
                          >
                            <Plus className="w-4 h-4" />
                          </motion.span>
                        )}
                      </AnimatePresence>
                      <span>{inList ? 'En Mi lista' : 'Mi lista'}</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.04 }}
                      whileTap={{ scale: 0.94 }}
                      onClick={() => onMoreInfo(item)}
                      className="inline-flex items-center gap-1.5 bg-transparent hover:bg-white/10 ring-1 ring-white/20 text-white font-semibold text-[13px] px-3.5 py-2 rounded-[6px] cursor-pointer transition-colors"
                    >
                      <Info className="w-4 h-4" />
                      <span>Info</span>
                    </motion.button>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </section>
  );
}
