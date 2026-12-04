import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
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
      {/* Top Filter Chips */}
      <div
        role="tablist"
        aria-label="Categorías de novedades populares"
        className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-6 mb-6 border-b border-white/10"
      >
        {filterButtons.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] sm:text-[14px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isActive
                  ? 'bg-white text-black shadow-md'
                  : 'bg-[#242424] hover:bg-[#333333] text-[#E5E5E5] border border-white/15'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-8">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="flex gap-6">
              <div className="w-16 h-16 rounded-[4px] netflix-shimmer shrink-0" />
              <div className="flex-1 aspect-video max-h-[340px] rounded-[8px] netflix-shimmer" />
            </div>
          ))}
        </div>
      ) : activeTab === 'upcoming' ? (
        <div className="space-y-10">
          {upcomingItems.slice(0, 14).map((item) => {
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

            return (
              <motion.article
                key={`${mediaType}-${item.id}`}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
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
                <div className="flex-1 w-full bg-[#181818] border border-white/10 rounded-[8px] overflow-hidden shadow-[0_14px_36px_rgba(0,0,0,0.65)]">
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
                    <span className="absolute top-3 left-3 px-2 py-0.5 rounded-[3px] bg-black/75 border border-white/15 text-[10px] font-bold tracking-wider uppercase text-white">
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
                          logoClassName="max-h-[68px] sm:max-h-[82px] w-auto max-w-[240px] sm:max-w-[300px] object-contain object-left drop-shadow-[0_3px_10px_rgba(0,0,0,0.8)]"
                          fallbackClassName="text-[22px] sm:text-[26px] font-extrabold text-white leading-tight"
                        />
                        <p className="text-[12px] font-semibold text-[#B3B3B3]">
                          {dateParts.formatted}
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleReminder(item.id, mediaType)}
                          className={`inline-flex items-center gap-2 px-4 py-2 rounded-[4px] text-[13px] font-semibold cursor-pointer transition-colors border ${
                            reminded
                              ? 'bg-[#46D369]/15 border-[#46D369] text-[#46D369]'
                              : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
                          }`}
                        >
                          {reminded ? (
                            <>
                              <Check className="w-4 h-4" />
                              <span>Recordatorio activado</span>
                            </>
                          ) : (
                            <>
                              <Bell className="w-4 h-4" />
                              <span>Recordarme</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onMoreInfo(item)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] bg-[#2B2B2B] hover:bg-[#3A3A3A] border border-white/20 text-white text-[13px] font-semibold cursor-pointer transition-colors"
                        >
                          <Info className="w-4 h-4" />
                          <span>Info</span>
                        </button>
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
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: Math.min(idx * 0.03, 0.25) }}
                className="flex flex-col md:flex-row gap-4 md:gap-6 bg-[#181818] border border-white/10 rounded-[8px] overflow-hidden p-4 sm:p-5 items-stretch"
              >
                {showRank && (
                  <div className="hidden md:flex items-center justify-center w-24 shrink-0">
                    <div className="h-28">
                      <Top10NumberSvg rank={idx + 1} />
                    </div>
                  </div>
                )}

                <div
                  onClick={() => onMoreInfo(item)}
                  className="relative w-full md:w-[300px] aspect-video rounded-[4px] overflow-hidden bg-[#222222] shrink-0 cursor-pointer group"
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
                    <span className="md:hidden absolute top-2 left-2 px-2 py-0.5 rounded-[3px] bg-[#E50914] text-xs font-black text-white">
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
                    <button
                      type="button"
                      onClick={() => onPlay(item)}
                      className="inline-flex items-center gap-2 bg-white hover:bg-white/85 text-black font-bold text-[13px] px-4 py-2 rounded-[4px] cursor-pointer transition-colors"
                    >
                      <Play className="w-4 h-4 fill-black text-black" />
                      <span>Reproducir</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleMyList(item)}
                      className="inline-flex items-center gap-1.5 bg-[#262626] hover:bg-[#333333] border border-white/20 text-white font-semibold text-[13px] px-3.5 py-2 rounded-[4px] cursor-pointer transition-colors"
                    >
                      {inList ? (
                        <Check className="w-4 h-4 text-[#46D369]" />
                      ) : (
                        <Plus className="w-4 h-4" />
                      )}
                      <span>{inList ? 'En Mi lista' : 'Mi lista'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onMoreInfo(item)}
                      className="inline-flex items-center gap-1.5 bg-transparent hover:bg-white/10 border border-white/20 text-white font-semibold text-[13px] px-3.5 py-2 rounded-[4px] cursor-pointer transition-colors"
                    >
                      <Info className="w-4 h-4" />
                      <span>Info</span>
                    </button>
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
