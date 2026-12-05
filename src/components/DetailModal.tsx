import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Film,
  ListVideo,
  Play,
  Plus,
  Star,
  ThumbsUp,
  X,
} from 'lucide-react';
import type {
  CollectionDetails,
  EpisodeItem,
  MediaDetails,
  MediaItem,
  PersonDetails,
  PlaybackTarget,
  SeasonSummary,
} from '../types/tmdb';
import {
  fetchCollectionDetails,
  fetchImdbId,
  fetchMediaDetails,
  fetchPersonWithCredits,
  fetchTvSeasonDetails,
  getCachedMediaDetails,
  getCachedTvSeasonDetails,
  getImageUrl,
} from '../services/tmdb';
import {
  extractDominantColor,
  formatAmbientRgba,
  getFallbackAmbientColor,
  type AmbientRgb,
} from '../utils/ambientColor';
import {
  computeMatchScore,
  formatRuntime,
  getAgeRating,
  getMediaTitle,
  getReleaseYear,
  inferMediaType,
} from '../utils/mediaHelpers';
import {
  formatRemainingMinutes,
  getEpisodeKey,
  type WatchProgressItem,
} from '../utils/watchProgressHelpers';
import { MediaLogoTitle } from './MediaLogoTitle';
import { CinefluxCMark } from './NetflixBrand';

interface DetailModalProps {
  item: MediaItem;
  genreMap: Record<number, string>;
  savedProgress?: WatchProgressItem | null;
  initialScrollToEpisodes?: boolean;
  inMyList: boolean;
  onToggleMyList: (item: MediaItem) => void;
  onSelectMediaItem?: (nextItem: MediaItem) => void;
  onPlay: (target: PlaybackTarget) => void;
  onPlayTrailer: (item: MediaItem) => void;
  onClose: () => void;
}

export function DetailModal({
  item,
  genreMap,
  savedProgress,
  initialScrollToEpisodes = false,
  inMyList,
  onToggleMyList,
  onSelectMediaItem,
  onPlay,
  onPlayTrailer,
  onClose,
}: DetailModalProps) {
  const mediaType = inferMediaType(item);
  const cachedInitial = getCachedMediaDetails(item.id, mediaType) ?? null;
  const [details, setDetails] = useState<MediaDetails | null>(cachedInitial);
  const [loading, setLoading] = useState(!cachedInitial);
  const [isLiked, setIsLiked] = useState(false);

  const initialSeason =
    mediaType === 'tv' && savedProgress?.season ? savedProgress.season : 1;
  const [selectedSeason, setSelectedSeason] = useState<number>(initialSeason);
  const [episodes, setEpisodes] = useState<EpisodeItem[]>(() => {
    if (mediaType !== 'tv') return [];
    return getCachedTvSeasonDetails(item.id, initialSeason)?.episodes ?? [];
  });
  const [loadingEpisodes, setLoadingEpisodes] = useState(mediaType === 'tv');
  const [showAllEpisodes, setShowAllEpisodes] = useState(false);

  // Collections & Person Filmography nested drawer state
  const [collection, setCollection] = useState<CollectionDetails | null>(null);
  const [selectedPersonId, setSelectedPersonId] = useState<number | null>(null);
  const [personDetails, setPersonDetails] = useState<PersonDetails | null>(null);
  const [loadingPerson, setLoadingPerson] = useState(false);
  const [ambientRgb, setAmbientRgb] = useState<AmbientRgb>(() =>
    getFallbackAmbientColor(item.genre_ids)
  );

  const episodesSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedPersonId(null);
    setPersonDetails(null);
    setShowAllEpisodes(false);
    setCollection(null);
  }, [item.id, mediaType]);

  useEffect(() => {
    const fallback = getFallbackAmbientColor(item.genre_ids);
    setAmbientRgb(fallback);
    const sampleUrl = getImageUrl(item.backdrop_path || item.poster_path, 'w300');
    let cancelled = false;
    extractDominantColor(sampleUrl, item.genre_ids).then((rgb) => {
      if (!cancelled) setAmbientRgb(rgb);
    });
    return () => {
      cancelled = true;
    };
  }, [item.id, item.backdrop_path, item.poster_path]);

  useEffect(() => {
    if (initialScrollToEpisodes && mediaType === 'tv' && !selectedPersonId) {
      const t = window.setTimeout(() => {
        episodesSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 220);
      return () => window.clearTimeout(t);
    }
  }, [initialScrollToEpisodes, mediaType, selectedPersonId]);

  useEffect(() => {
    void fetchImdbId(item.id, mediaType);

    const existing = getCachedMediaDetails(item.id, mediaType);
    if (existing) {
      setDetails(existing);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    fetchMediaDetails(item.id, mediaType)
      .then((res) => {
        if (!cancelled) {
          setDetails(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDetails(null);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [item.id, mediaType]);

  // Fetch Collection / Saga when belongs_to_collection is present
  useEffect(() => {
    const collectionId = details?.belongs_to_collection?.id;
    if (!collectionId || mediaType !== 'movie') {
      setCollection(null);
      return;
    }

    let cancelled = false;
    fetchCollectionDetails(collectionId)
      .then((res) => {
        if (!cancelled && res.parts.length > 1) {
          setCollection(res);
        }
      })
      .catch(() => {
        if (!cancelled) setCollection(null);
      });

    return () => {
      cancelled = true;
    };
  }, [details?.belongs_to_collection?.id, mediaType]);

  // Fetch Person Bio & Combined Credits when clicking an actor or director
  useEffect(() => {
    if (!selectedPersonId) {
      setPersonDetails(null);
      return;
    }

    let cancelled = false;
    setLoadingPerson(true);
    fetchPersonWithCredits(selectedPersonId)
      .then((res) => {
        if (!cancelled) {
          setPersonDetails(res);
          setLoadingPerson(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPersonDetails(null);
          setLoadingPerson(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedPersonId]);

  const seasonsList: SeasonSummary[] = useMemo(() => {
    if (mediaType !== 'tv') return [];
    const real = (details?.seasons ?? []).filter((s) => s.season_number > 0);
    if (real.length > 0) return real;
    const count = details?.number_of_seasons ?? 1;
    return Array.from({ length: Math.max(1, count) }, (_, idx) => ({
      id: idx + 1,
      season_number: idx + 1,
      name: `Temporada ${idx + 1}`,
      episode_count: 0,
      poster_path: null,
    }));
  }, [details?.number_of_seasons, details?.seasons, mediaType]);

  useEffect(() => {
    if (mediaType !== 'tv' || seasonsList.length === 0) return;
    if (!seasonsList.some((s) => s.season_number === selectedSeason)) {
      setSelectedSeason(seasonsList[0].season_number);
    }
  }, [mediaType, seasonsList, selectedSeason]);

  useEffect(() => {
    if (mediaType !== 'tv') return;
    setShowAllEpisodes(false);

    const cachedSeason = getCachedTvSeasonDetails(item.id, selectedSeason);
    if (cachedSeason) {
      setEpisodes(cachedSeason.episodes ?? []);
      setLoadingEpisodes(false);
      return;
    }

    let cancelled = false;
    setLoadingEpisodes(true);
    fetchTvSeasonDetails(item.id, selectedSeason)
      .then((res) => {
        if (!cancelled) {
          setEpisodes(res.episodes ?? []);
          setLoadingEpisodes(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEpisodes([]);
          setLoadingEpisodes(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [item.id, mediaType, selectedSeason]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedPersonId) {
          setSelectedPersonId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, selectedPersonId]);

  const activeData = details || item;
  const title = getMediaTitle(activeData);
  const backdropUrl = getImageUrl(
    activeData.backdrop_path || activeData.poster_path,
    'w1280'
  );
  const year = getReleaseYear(activeData);
  const matchScore = computeMatchScore(activeData.vote_average, activeData.id);
  const ageRating = getAgeRating(activeData);
  const runtimeLabel = formatRuntime(
    details?.runtime,
    details?.episode_run_time
  );
  const seasonLabel =
    mediaType === 'tv' && details?.number_of_seasons
      ? `${details.number_of_seasons} ${
          details.number_of_seasons === 1 ? 'temporada' : 'temporadas'
        }`
      : null;

  const genreNames =
    details?.genres && details.genres.length > 0
      ? details.genres.map((g) => g.name)
      : (item.genre_ids ?? []).map((id) => genreMap[id]).filter(Boolean);

  const directorsList = useMemo(() => {
    const crew = details?.credits?.crew ?? [];
    const seen = new Set<number>();
    const out: Array<{ id: number; name: string }> = [];
    for (const member of crew) {
      if (
        (member.job === 'Director' || member.job === 'Creator') &&
        !seen.has(member.id)
      ) {
        seen.add(member.id);
        out.push({ id: member.id, name: member.name });
      }
      if (out.length >= 3) break;
    }
    return out;
  }, [details?.credits?.crew]);

  const castList = details?.credits?.cast?.slice(0, 8) ?? [];

  const personFilmography = useMemo(() => {
    if (!personDetails?.combined_credits) return [];
    const raw = [
      ...(personDetails.combined_credits.cast ?? []),
      ...(personDetails.combined_credits.crew ?? []).filter(
        (c) => c.job === 'Director' || c.job === 'Writer'
      ),
    ];
    const deduped = new Map<string, MediaItem>();
    for (const credit of raw) {
      if (credit.media_type !== 'movie' && credit.media_type !== 'tv') continue;
      if (!credit.poster_path && !credit.backdrop_path) continue;
      const k = `${credit.media_type}-${credit.id}`;
      if (!deduped.has(k)) deduped.set(k, credit);
    }
    return Array.from(deduped.values())
      .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))
      .slice(0, 18);
  }, [personDetails]);

  const hasSavedProgress = Boolean(
    savedProgress &&
      (savedProgress.currentTime > 0 ||
        (mediaType === 'tv' && savedProgress.season && savedProgress.episode))
  );

  const resumeSeason = savedProgress?.season ?? selectedSeason;
  const resumeEpisode =
    savedProgress?.episode ?? episodes[0]?.episode_number ?? 1;
  const primaryPlayLabel = hasSavedProgress
    ? mediaType === 'tv'
      ? `Reanudar T${resumeSeason}:E${resumeEpisode}`
      : 'Reanudar'
    : 'Reproducir';
  const resumeRemainingLabel = savedProgress
    ? formatRemainingMinutes(savedProgress.currentTime, savedProgress.duration)
    : null;

  const visibleEpisodes = showAllEpisodes ? episodes : episodes.slice(0, 10);

  const handlePrimaryPlay = () => {
    if (mediaType === 'tv') {
      if (hasSavedProgress && savedProgress?.season && savedProgress?.episode) {
        const matchedEp =
          selectedSeason === savedProgress.season
            ? episodes.find((e) => e.episode_number === savedProgress.episode)
            : undefined;
        const epTitle = matchedEp?.name ?? savedProgress.episodeName;
        onPlay({
          item,
          mediaType: 'series',
          season: savedProgress.season,
          episode: savedProgress.episode,
          subtitle: epTitle
            ? `T${savedProgress.season}:E${savedProgress.episode} - ${epTitle}`
            : `T${savedProgress.season}:E${savedProgress.episode}`,
        });
        return;
      }

      const firstEp = episodes[0];
      const epNumber = firstEp?.episode_number ?? 1;
      onPlay({
        item,
        mediaType: 'series',
        season: selectedSeason,
        episode: epNumber,
        subtitle: firstEp
          ? `T${selectedSeason}:E${epNumber} - ${firstEp.name}`
          : `T${selectedSeason}:E${epNumber}`,
      });
    } else {
      onPlay({
        item,
        mediaType: 'movie',
      });
    }
  };

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`Detalles de ${title}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm overflow-y-auto px-4 py-8 md:py-12 flex justify-center items-start"
    >
      <div className="relative w-full max-w-[860px]">
        {/* Ambilight Soft Halo Behind Modal */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-6 rounded-[24px] blur-[90px] opacity-35 transition-colors duration-700"
          style={{
            background: `radial-gradient(ellipse 80% 55% at 50% 18%, ${formatAmbientRgba(
              ambientRgb,
              0.95
            )}, transparent 75%)`,
          }}
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.92, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 12 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28 }}
          onClick={(e) => e.stopPropagation()}
          className="relative w-full bg-[#181818] rounded-[8px] ring-1 ring-white/15 overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.92)] will-change-transform"
        >
        {selectedPersonId ? (
          /* Nested Person Bio & Filmography View */
          <div className="p-6 md:p-10 space-y-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
              <button
                type="button"
                onClick={() => setSelectedPersonId(null)}
                className="inline-flex items-center gap-2 text-[14px] font-semibold text-white hover:text-[#E50914] cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
                <span>Volver a {title}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar ventana de detalles"
                className="w-9 h-9 rounded-full bg-[#242424] hover:bg-[#333333] text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingPerson ? (
              <div className="space-y-4">
                <div className="flex gap-5">
                  <div className="w-28 h-36 rounded-[6px] netflix-shimmer shrink-0" />
                  <div className="flex-1 space-y-3">
                    <div className="h-7 w-1/2 rounded netflix-shimmer" />
                    <div className="h-4 w-full rounded netflix-shimmer" />
                    <div className="h-4 w-5/6 rounded netflix-shimmer" />
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-4">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="aspect-video rounded-[4px] netflix-shimmer"
                    />
                  ))}
                </div>
              </div>
            ) : personDetails ? (
              <>
                <div className="flex flex-col sm:flex-row gap-5 items-start">
                  {personDetails.profile_path ? (
                    <img
                      src={getImageUrl(personDetails.profile_path, 'w300') ?? ''}
                      alt={personDetails.name}
                      referrerPolicy="no-referrer"
                      className="w-28 h-36 sm:w-32 sm:h-44 rounded-[6px] object-cover bg-[#242424] shrink-0 shadow-lg"
                    />
                  ) : (
                    <div className="w-28 h-36 sm:w-32 sm:h-44 rounded-[6px] bg-[#242424] flex items-center justify-center text-2xl font-bold text-[#808080] shrink-0">
                      {personDetails.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="space-y-2.5 min-w-0">
                    <h2 className="text-[24px] sm:text-[30px] font-extrabold text-white leading-tight">
                      {personDetails.name}
                    </h2>
                    <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#B3B3B3]">
                      {personDetails.known_for_department && (
                        <span className="px-2 py-0.5 rounded-[3px] bg-white/10 text-white font-semibold">
                          {personDetails.known_for_department}
                        </span>
                      )}
                      {personDetails.place_of_birth && (
                        <span>{personDetails.place_of_birth}</span>
                      )}
                    </div>
                    <p className="text-[14px] text-[#D2D2D2] leading-relaxed line-clamp-5">
                      {personDetails.biography ||
                        'Biografía no disponible en español.'}
                    </p>
                  </div>
                </div>

                {personFilmography.length > 0 && (
                  <div className="pt-4 border-t border-white/10">
                    <h3 className="text-[18px] font-bold text-white mb-4">
                      Filmografía destacada
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                      {personFilmography.map((credit) => {
                        const creditType = inferMediaType(credit);
                        const creditTitle = getMediaTitle(credit);
                        const thumbUrl = getImageUrl(
                          credit.backdrop_path || credit.poster_path,
                          'w500'
                        );
                        return (
                          <div
                            key={`${creditType}-${credit.id}`}
                            className="group bg-[#222222] rounded-[4px] overflow-hidden border border-white/10 hover:border-white/30 transition-colors flex flex-col"
                          >
                            <div
                              onClick={() => {
                                if (onSelectMediaItem) {
                                  onSelectMediaItem(credit);
                                } else {
                                  onPlay({
                                    item: credit,
                                    mediaType:
                                      creditType === 'tv' ? 'series' : 'movie',
                                  });
                                }
                              }}
                              className="relative aspect-video bg-[#2A2A2A] cursor-pointer overflow-hidden"
                            >
                              {thumbUrl && (
                                <img
                                  src={thumbUrl}
                                  alt={creditTitle}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              )}
                            </div>
                            <div className="p-2.5 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-[13px] font-semibold text-white truncate">
                                  {creditTitle}
                                </p>
                                <p className="text-[11px] text-[#999999]">
                                  {getReleaseYear(credit) ||
                                    (creditType === 'tv' ? 'Serie' : 'Película')}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  onPlay({
                                    item: credit,
                                    mediaType:
                                      creditType === 'tv' ? 'series' : 'movie',
                                  })
                                }
                                aria-label={`Reproducir ${creditTitle}`}
                                className="w-8 h-8 rounded-full bg-white hover:bg-white/85 text-black flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                              >
                                <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-[#B3B3B3]">
                No se pudo cargar la información de esta persona.
              </p>
            )}
          </div>
        ) : (
          <>
            {/* Top Banner (w1280) */}
            <div className="relative w-full aspect-video bg-[#222222]">
              {backdropUrl ? (
                <img
                  src={backdropUrl}
                  alt={title}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#2a1214] to-[#181818]" />
              )}

              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(0,0,0,0.2) 0%, rgba(24,24,24,0.1) 45%, #181818 100%)',
                }}
              />

              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={onClose}
                aria-label="Cerrar ventana de detalles"
                className="absolute top-4 right-4 z-20 w-9 h-9 rounded-full bg-[#181818]/90 hover:bg-[#2a2a2a] text-white flex items-center justify-center cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <X className="w-5 h-5" />
              </motion.button>

              {/* Title Logo & Action Overlay */}
              <div className="absolute bottom-6 left-6 md:left-10 right-6 z-10">
                <div className="flex items-center gap-2 mb-2">
                  <CinefluxCMark className="w-4 h-5" />
                  <span className="text-[11px] font-bold tracking-[0.26em] text-[#E5E5E5] uppercase">
                    {mediaType === 'tv' ? 'S E R I E' : 'P E L Í C U L A'}
                  </span>
                </div>

                <div className="mb-4">
                  <MediaLogoTitle
                    tmdbId={item.id}
                    mediaType={mediaType}
                    title={title}
                    as="h2"
                    wrapperClassName="min-h-[85px] md:min-h-[120px] flex items-end"
                    logoClassName="max-h-[86px] sm:max-h-[116px] w-auto max-w-[270px] sm:max-w-[360px] object-contain object-left drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]"
                    fallbackClassName="text-[26px] sm:text-[34px] md:text-[42px] font-extrabold text-white leading-tight netflix-title-shadow text-balance"
                  />
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                    onClick={handlePrimaryPlay}
                    className="inline-flex items-center gap-2 bg-white hover:bg-white/90 text-black font-bold text-[15px] px-6 py-2 rounded-[6px] cursor-pointer transition-colors"
                  >
                    <Play className="w-4 h-4 fill-black text-black" />
                    <span>{primaryPlayLabel}</span>
                  </motion.button>

                  {mediaType === 'tv' && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.04 }}
                      whileTap={{ scale: 0.94 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                      onClick={() =>
                        episodesSectionRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        })
                      }
                      className="inline-flex items-center gap-2 bg-[#2A2A2A]/85 hover:bg-[#3A3A3A] ring-1 ring-white/25 text-white font-semibold text-[14px] px-4 py-2 rounded-[6px] cursor-pointer transition-colors"
                    >
                      <ListVideo className="w-4 h-4" />
                      <span>Episodios</span>
                    </motion.button>
                  )}

                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                    onClick={() => onPlayTrailer(item)}
                    className="inline-flex items-center gap-2 bg-[#2A2A2A]/85 hover:bg-[#3A3A3A] ring-1 ring-white/25 text-white font-semibold text-[14px] px-4 py-2 rounded-[6px] cursor-pointer transition-colors"
                  >
                    <Film className="w-4 h-4" />
                    <span>Ver Tráiler</span>
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    onClick={() => onToggleMyList(item)}
                    aria-label={
                      inMyList ? 'Quitar de Mi lista' : 'Agregar a Mi lista'
                    }
                    title={inMyList ? 'En Mi lista' : 'Agregar a Mi lista'}
                    className="w-10 h-10 rounded-full border-2 border-white/60 hover:border-white bg-[#2A2A2A]/70 text-white flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      {inMyList ? (
                        <motion.span
                          key="check"
                          initial={{ rotate: -90, scale: 0.6, opacity: 0 }}
                          animate={{ rotate: 0, scale: 1, opacity: 1 }}
                          exit={{ rotate: 90, scale: 0.6, opacity: 0 }}
                          transition={{ duration: 0.18 }}
                        >
                          <Check className="w-5 h-5" />
                        </motion.span>
                      ) : (
                        <motion.span
                          key="plus"
                          initial={{ rotate: 90, scale: 0.6, opacity: 0 }}
                          animate={{ rotate: 0, scale: 1, opacity: 1 }}
                          exit={{ rotate: -90, scale: 0.6, opacity: 0 }}
                          transition={{ duration: 0.18 }}
                        >
                          <Plus className="w-5 h-5" />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.88 }}
                    animate={isLiked ? { scale: [1, 1.25, 1] } : { scale: 1 }}
                    transition={{ duration: 0.22 }}
                    onClick={() => setIsLiked((prev) => !prev)}
                    aria-label="Me gusta"
                    className={`w-10 h-10 rounded-full border-2 flex items-center justify-center cursor-pointer transition-colors ${
                      isLiked
                        ? 'border-white bg-white/25 text-white'
                        : 'border-white/60 hover:border-white bg-[#2A2A2A]/70 text-white'
                    }`}
                  >
                    <ThumbsUp
                      className={`w-4 h-4 ${isLiked ? 'fill-white' : ''}`}
                    />
                  </motion.button>
                </div>

                {hasSavedProgress && savedProgress && (
                  <div className="mt-3 flex items-center gap-3 max-w-[320px]">
                    <div className="flex-1 h-[3px] bg-[#5B5B5B] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#E50914]"
                        style={{
                          width: `${Math.min(100, Math.max(0, savedProgress.progressPercent))}%`,
                        }}
                      />
                    </div>
                    {resumeRemainingLabel && (
                      <span className="text-[11px] font-medium text-[#D4D4D4] shrink-0">
                        {resumeRemainingLabel}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Body Details */}
            <div className="px-6 md:px-10 pt-2 pb-8 grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="md:col-span-2 space-y-4">
                <div className="flex items-center flex-wrap gap-2.5 text-[14px]">
                  <span className="font-bold text-[#46D369] tabular-nums">
                    {matchScore}% para ti
                  </span>
                  <span className="text-[#B3B3B3] tabular-nums">{year}</span>
                  <span className="border border-white/40 px-1.5 py-[1px] text-[12px] text-[#E5E5E5]">
                    {ageRating}
                  </span>
                  {(seasonLabel || runtimeLabel) && (
                    <span className="text-[#B3B3B3]">
                      {seasonLabel || runtimeLabel}
                    </span>
                  )}
                  <span className="border border-white/40 px-1.5 py-[1px] text-[10px] font-semibold text-[#E5E5E5]">
                    HD
                  </span>
                  {activeData.vote_average > 0 && (
                    <span className="inline-flex items-center gap-1 text-[#B3B3B3] text-[13px] tabular-nums">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <span>{activeData.vote_average.toFixed(1)}</span>
                    </span>
                  )}
                </div>

                {details?.tagline && (
                  <p className="text-[14px] italic text-[#B3B3B3]">
                    “{details.tagline}”
                  </p>
                )}

                <p className="text-[15px] leading-[1.55] text-white/95">
                  {activeData.overview ||
                    'Sinopsis no disponible en español para este título.'}
                </p>
              </div>

              <div className="space-y-3 text-[13px] leading-[1.5]">
                {loading ? (
                  <div className="space-y-2.5">
                    <div className="h-4 w-full rounded netflix-shimmer" />
                    <div className="h-4 w-4/5 rounded netflix-shimmer" />
                    <div className="h-4 w-3/4 rounded netflix-shimmer" />
                  </div>
                ) : (
                  <>
                    {directorsList.length > 0 && (
                      <p>
                        <span className="text-[#777777]">Dirección: </span>
                        {directorsList.map((dir, dIdx) => (
                          <React.Fragment key={dir.id}>
                            {dIdx > 0 && (
                              <span className="text-[#E5E5E5]">, </span>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedPersonId(dir.id)}
                              className="text-[#E5E5E5] hover:text-white hover:underline cursor-pointer"
                            >
                              {dir.name}
                            </button>
                          </React.Fragment>
                        ))}
                      </p>
                    )}

                    {castList.length > 0 && (
                      <p>
                        <span className="text-[#777777]">Elenco: </span>
                        {castList.map((actor, aIdx) => (
                          <React.Fragment key={actor.id}>
                            {aIdx > 0 && (
                              <span className="text-[#E5E5E5]">, </span>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedPersonId(actor.id)}
                              className="text-[#E5E5E5] hover:text-white hover:underline cursor-pointer"
                            >
                              {actor.name}
                            </button>
                          </React.Fragment>
                        ))}
                      </p>
                    )}

                    {genreNames.length > 0 && (
                      <p>
                        <span className="text-[#777777]">Géneros: </span>
                        <span className="text-[#E5E5E5]">
                          {genreNames.join(', ')}
                        </span>
                      </p>
                    )}

                    <p>
                      <span className="text-[#777777]">Idioma original: </span>
                      <span className="text-[#E5E5E5] uppercase">
                        {activeData.original_language || 'ES'}
                      </span>
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* 1:1 Netflix Episodes & Season Selector for Series */}
            {mediaType === 'tv' && (
              <div
                ref={episodesSectionRef}
                id="detail-episodes-section"
                className="px-6 md:px-10 pb-8 border-t border-white/10 pt-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                  <h3 className="text-[24px] font-bold text-white">
                    Episodios
                  </h3>

                  {seasonsList.length > 0 && (
                    <select
                      aria-label="Seleccionar temporada"
                      value={selectedSeason}
                      onChange={(e) => setSelectedSeason(Number(e.target.value))}
                      className="bg-[#242424] border border-[#4D4D4D] text-white text-[14px] font-semibold px-4 py-2 rounded-[4px] focus:outline-none focus:border-white cursor-pointer"
                    >
                      {seasonsList.map((season) => (
                        <option
                          key={season.season_number}
                          value={season.season_number}
                        >
                          {season.name || `Temporada ${season.season_number}`}
                          {season.episode_count > 0
                            ? ` (${season.episode_count} episodios)`
                            : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {loadingEpisodes ? (
                  <div className="space-y-3">
                    {Array.from({ length: 4 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="h-24 w-full rounded-[4px] netflix-shimmer"
                      />
                    ))}
                  </div>
                ) : episodes.length === 0 ? (
                  <p className="text-sm text-[#808080] py-4">
                    No hay información de episodios disponible para esta
                    temporada.
                  </p>
                ) : (
                  <div className="relative">
                    <div>
                      {visibleEpisodes.map((ep, epIdx) => {
                        const stillUrl =
                          getImageUrl(ep.still_path, 'w300') || backdropUrl;
                        const epProgress =
                          savedProgress?.episodeProgress?.[
                            getEpisodeKey(selectedSeason, ep.episode_number)
                          ];
                        return (
                          <motion.button
                            key={ep.id}
                            type="button"
                            initial={{ opacity: 0, y: 12 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true, amount: 0.1 }}
                            transition={{
                              duration: 0.28,
                              delay: epIdx < 6 ? epIdx * 0.03 : 0,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            onClick={() =>
                              onPlay({
                                item,
                                mediaType: 'series',
                                season: selectedSeason,
                                episode: ep.episode_number,
                                subtitle: `T${selectedSeason}:E${ep.episode_number} - ${ep.name}`,
                              })
                            }
                            className="group w-full text-left p-4 border-b border-[#404040] rounded-[6px] hover:bg-[#333333]/60 transition-colors cursor-pointer flex flex-col sm:flex-row items-start sm:items-center gap-4"
                          >
                            <span className="hidden sm:inline-block w-8 text-center text-2xl font-normal text-[#D2D2D2] group-hover:text-white tabular-nums shrink-0">
                              {ep.episode_number}
                            </span>

                            <div className="relative w-full sm:w-[130px] sm:h-[74px] aspect-video sm:aspect-auto rounded-[6px] overflow-hidden bg-[#2A2A2A] shrink-0">
                              {stillUrl && (
                                <img
                                  src={stillUrl}
                                  alt={ep.name}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              )}
                              <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <div className="w-9 h-9 rounded-full border-2 border-white bg-black/60 flex items-center justify-center">
                                  <Play className="w-4 h-4 fill-white text-white ml-0.5" />
                                </div>
                              </div>
                              {epProgress && epProgress.progressPercent > 0 && (
                                <div className="absolute bottom-0 inset-x-0 h-[3px] bg-white/30">
                                  <div
                                    className="h-full bg-[#E50914]"
                                    style={{
                                      width: `${Math.min(100, Math.max(0, epProgress.progressPercent))}%`,
                                    }}
                                  />
                                </div>
                              )}
                            </div>

                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <h4 className="text-[15px] font-bold text-white truncate">
                                  <span className="sm:hidden text-[#D2D2D2] mr-1.5 tabular-nums">
                                    {ep.episode_number}.
                                  </span>
                                  {ep.name}
                                </h4>
                                {ep.runtime ? (
                                  <span className="text-[13px] text-[#D2D2D2] shrink-0 tabular-nums">
                                    {ep.runtime} min
                                  </span>
                                ) : null}
                              </div>
                              <p className="text-[14px] text-[#D2D2D2] line-clamp-2 leading-[1.45]">
                                {ep.overview || 'Sinopsis no disponible.'}
                              </p>
                            </div>
                          </motion.button>
                        );
                      })}
                    </div>

                    {/* Centered circular expand/collapse toggle when > 10 episodes */}
                    {episodes.length > 10 && (
                      <div className="relative flex justify-center -mt-4 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowAllEpisodes((prev) => !prev)}
                          aria-label={
                            showAllEpisodes
                              ? 'Mostrar menos episodios'
                              : `Mostrar todos los episodios (${episodes.length})`
                          }
                          title={
                            showAllEpisodes
                              ? 'Mostrar menos'
                              : `Ver todos (${episodes.length})`
                          }
                          className="w-10 h-10 rounded-full border border-white/60 hover:border-white bg-[#181818] hover:bg-[#2A2A2A] text-white flex items-center justify-center cursor-pointer shadow-lg transition-colors"
                        >
                          {showAllEpisodes ? (
                            <ChevronUp className="w-5 h-5" />
                          ) : (
                            <ChevronDown className="w-5 h-5" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Collection / Saga Section */}
            {collection && collection.parts.length > 1 && (
              <div className="px-6 md:px-10 pb-8 border-t border-white/10 pt-6">
                <h3 className="text-[20px] font-bold text-white mb-4">
                  Más de esta colección
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                  {collection.parts.map((part) => {
                    const partTitle = getMediaTitle(part);
                    const partYear = getReleaseYear(part);
                    const partThumb = getImageUrl(
                      part.backdrop_path || part.poster_path,
                      'w500'
                    );
                    const isCurrent = part.id === item.id;
                    return (
                      <div
                        key={part.id}
                        className={`rounded-[4px] overflow-hidden border transition-colors bg-[#222222] ${
                          isCurrent
                            ? 'border-[#E50914] ring-1 ring-[#E50914]/50'
                            : 'border-white/10 hover:border-white/30'
                        }`}
                      >
                        <div
                          onClick={() => {
                            if (!isCurrent && onSelectMediaItem) {
                              onSelectMediaItem(part);
                            } else {
                              onPlay({ item: part, mediaType: 'movie' });
                            }
                          }}
                          className="relative aspect-video bg-[#2A2A2A] cursor-pointer overflow-hidden group"
                        >
                          {partThumb && (
                            <img
                              src={partThumb}
                              alt={partTitle}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          )}
                          {isCurrent && (
                            <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-[2px] bg-[#E50914] text-[10px] font-bold text-white uppercase">
                              Actual
                            </span>
                          )}
                        </div>
                        <div className="p-3 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[13px] font-bold text-white truncate">
                              {partTitle}
                            </p>
                            {partYear && (
                              <p className="text-[11px] text-[#999999] tabular-nums">
                                {partYear}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onPlay({ item: part, mediaType: 'movie' })
                            }
                            aria-label={`Reproducir ${partTitle}`}
                            className="w-8 h-8 rounded-full bg-white hover:bg-white/85 text-black flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                          >
                            <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Clickable Cast Strip */}
            {castList.length > 0 && (
              <div className="px-6 md:px-10 pb-8 border-t border-white/10 pt-6">
                <h3 className="text-[16px] font-bold text-white mb-4">
                  Reparto principal
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {castList.slice(0, 4).map((member) => {
                    const profileUrl = getImageUrl(member.profile_path, 'w300');
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => setSelectedPersonId(member.id)}
                        className="flex items-center gap-2.5 bg-[#222222]/70 hover:bg-[#303030] border border-transparent hover:border-white/20 rounded-[4px] p-2 text-left cursor-pointer transition-colors"
                      >
                        {profileUrl ? (
                          <img
                            src={profileUrl}
                            alt={member.name}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-full object-cover shrink-0 bg-[#333333]"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-[#333333] flex items-center justify-center text-xs font-bold text-[#B3B3B3] shrink-0">
                            {member.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-[12px] font-semibold text-white truncate">
                            {member.name}
                          </p>
                          <p className="text-[11px] text-[#808080] truncate">
                            {member.character || 'Reparto'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
        </motion.div>
      </div>
    </motion.div>
  );
}
