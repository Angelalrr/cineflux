import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Film, Play, Plus, ThumbsUp, X } from 'lucide-react';
import type {
  EpisodeItem,
  MediaDetails,
  MediaItem,
  PlaybackTarget,
  SeasonSummary,
} from '../types/tmdb';
import {
  fetchImdbId,
  fetchMediaDetails,
  fetchTvSeasonDetails,
  getCachedMediaDetails,
  getCachedTvSeasonDetails,
  getImageUrl,
} from '../services/tmdb';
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
import { CinefluxCMark } from './NetflixBrand';

interface DetailModalProps {
  item: MediaItem;
  genreMap: Record<number, string>;
  savedProgress?: WatchProgressItem | null;
  inMyList: boolean;
  onToggleMyList: (item: MediaItem) => void;
  onPlay: (target: PlaybackTarget) => void;
  onPlayTrailer: (item: MediaItem) => void;
  onClose: () => void;
}

export function DetailModal({
  item,
  genreMap,
  savedProgress,
  inMyList,
  onToggleMyList,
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
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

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

  const castList = details?.credits?.cast?.slice(0, 8) ?? [];

  const hasSavedProgress = Boolean(
    savedProgress &&
      (savedProgress.currentTime > 0 ||
        (mediaType === 'tv' && savedProgress.season && savedProgress.episode))
  );

  const resumeSeason = savedProgress?.season ?? selectedSeason;
  const resumeEpisode = savedProgress?.episode ?? episodes[0]?.episode_number ?? 1;
  const primaryPlayLabel = hasSavedProgress
    ? mediaType === 'tv'
      ? `Reanudar T${resumeSeason}:E${resumeEpisode}`
      : 'Reanudar'
    : 'Reproducir';
  const resumeRemainingLabel = savedProgress
    ? formatRemainingMinutes(savedProgress.currentTime, savedProgress.duration)
    : null;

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
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 12 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[850px] bg-[#181818] rounded-[6px] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.9)] will-change-transform"
      >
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

          {/* Title & Action Overlay */}
          <div className="absolute bottom-6 left-6 md:left-10 right-6 z-10">
            <div className="flex items-center gap-2 mb-2">
              <CinefluxCMark className="w-4 h-5" />
              <span className="text-[11px] font-bold tracking-[0.26em] text-[#E5E5E5] uppercase">
                {mediaType === 'tv' ? 'S E R I E' : 'P E L Í C U L A'}
              </span>
            </div>

            <h2 className="text-[26px] sm:text-[34px] md:text-[42px] font-extrabold text-white leading-tight netflix-title-shadow mb-4 text-balance">
              {title}
            </h2>

            <div className="flex items-center gap-2.5 flex-wrap">
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={handlePrimaryPlay}
                className="inline-flex items-center gap-2 bg-white hover:bg-white/85 text-black font-bold text-[15px] px-6 py-2 rounded-[4px] cursor-pointer transition-colors"
              >
                <Play className="w-4 h-4 fill-black text-black" />
                <span>{primaryPlayLabel}</span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => onPlayTrailer(item)}
                className="inline-flex items-center gap-2 bg-[#2A2A2A]/85 hover:bg-[#3A3A3A] border border-white/30 text-white font-semibold text-[14px] px-4 py-2 rounded-[4px] cursor-pointer transition-colors"
              >
                <Film className="w-4 h-4" />
                <span>Ver Tráiler</span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => onToggleMyList(item)}
                aria-label={inMyList ? 'Quitar de Mi lista' : 'Agregar a Mi lista'}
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
                <ThumbsUp className={`w-4 h-4 ${isLiked ? 'fill-white' : ''}`} />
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
                <span className="text-[#B3B3B3] text-[13px] tabular-nums">
                  ★ {activeData.vote_average.toFixed(1)}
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
                {castList.length > 0 && (
                  <p>
                    <span className="text-[#777777]">Elenco: </span>
                    <span className="text-[#E5E5E5]">
                      {castList.map((actor) => actor.name).join(', ')}
                    </span>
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

        {/* Netflix-style Episodes & Season Selector for Series */}
        {mediaType === 'tv' && (
          <div className="px-6 md:px-10 pb-8 border-t border-white/10 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <h3 className="text-[20px] font-bold text-white">Episodios</h3>

              {seasonsList.length > 0 && (
                <select
                  aria-label="Seleccionar temporada"
                  value={selectedSeason}
                  onChange={(e) => setSelectedSeason(Number(e.target.value))}
                  className="bg-[#242424] border border-white/25 text-white text-[14px] font-semibold px-3.5 py-2 rounded-[4px] focus:outline-none focus:border-white cursor-pointer"
                >
                  {seasonsList.map((season) => (
                    <option
                      key={season.season_number}
                      value={season.season_number}
                    >
                      {season.name || `Temporada ${season.season_number}`}
                      {season.episode_count > 0
                        ? ` (${season.episode_count} eps)`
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
                No hay información de episodios disponible para esta temporada.
              </p>
            ) : (
              <div className="divide-y divide-white/10">
                {episodes.map((ep) => {
                  const stillUrl = getImageUrl(ep.still_path, 'w300') || backdropUrl;
                  const epProgress =
                    savedProgress?.episodeProgress?.[
                      getEpisodeKey(selectedSeason, ep.episode_number)
                    ];
                  return (
                    <button
                      key={ep.id}
                      type="button"
                      onClick={() =>
                        onPlay({
                          item,
                          mediaType: 'series',
                          season: selectedSeason,
                          episode: ep.episode_number,
                          subtitle: `T${selectedSeason}:E${ep.episode_number} - ${ep.name}`,
                        })
                      }
                      className="group w-full text-left py-4 px-3 -mx-3 rounded-[4px] hover:bg-[#262626]/80 transition-colors cursor-pointer flex flex-col sm:flex-row items-start sm:items-center gap-4"
                    >
                      <span className="hidden sm:inline-block w-7 text-center text-[20px] font-semibold text-[#B3B3B3] group-hover:text-white tabular-nums shrink-0">
                        {ep.episode_number}
                      </span>

                      <div className="relative w-full sm:w-[140px] aspect-video rounded-[4px] overflow-hidden bg-[#2A2A2A] shrink-0">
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
                            <span className="sm:hidden text-[#B3B3B3] mr-1.5">
                              {ep.episode_number}.
                            </span>
                            {ep.name}
                          </h4>
                          {ep.runtime ? (
                            <span className="text-[13px] text-[#B3B3B3] shrink-0 tabular-nums">
                              {ep.runtime} min
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[13px] text-[#B3B3B3] line-clamp-2 leading-[1.45]">
                          {ep.overview || 'Sinopsis no disponible.'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Cast Strip */}
        {castList.length > 0 && (
          <div className="px-6 md:px-10 pb-8 border-t border-white/10 pt-6">
            <h3 className="text-[16px] font-bold text-white mb-4">
              Reparto principal
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {castList.slice(0, 4).map((member) => {
                const profileUrl = getImageUrl(member.profile_path, 'w300');
                return (
                  <div
                    key={member.id}
                    className="flex items-center gap-2.5 bg-[#222222]/70 rounded-[4px] p-2"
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
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
