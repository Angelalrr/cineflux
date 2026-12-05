import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  ListVideo,
  Play,
  Plus,
  ThumbsUp,
  X,
} from 'lucide-react';
import type { MediaItem, RowVariant } from '../types/tmdb';
import {
  fetchAlternateBackdrop,
  getImageUrl,
  prefetchMediaBundle,
} from '../services/tmdb';
import {
  getCardEditorialBadge,
  getTop10CardHeightPx,
} from '../utils/cardBadges';
import {
  computeMatchScore,
  getAgeRating,
  getMediaTitle,
  inferMediaType,
  resolveGenreNames,
} from '../utils/mediaHelpers';
import {
  formatRemainingMinutes,
  type WatchProgressItem,
} from '../utils/watchProgressHelpers';
import { CinefluxCMark, Top10NumberSvg } from './NetflixBrand';

interface MovieCardProps {
  item: MediaItem;
  variant: RowVariant;
  rank?: number;
  index: number;
  total: number;
  genreMap: Record<number, string>;
  inMyList: boolean;
  eager?: boolean;
  progressItem?: WatchProgressItem;
  onRemoveProgress?: (tmdbId: number, mediaType?: 'movie' | 'tv') => void;
  onToggleMyList: (item: MediaItem) => void;
  onPlay: (item: MediaItem) => void;
  onMoreInfo: (item: MediaItem) => void;
  onOpenEpisodes?: (item: MediaItem) => void;
}

function MovieCardBase({
  item,
  variant,
  rank,
  index,
  total,
  genreMap,
  inMyList,
  eager = false,
  progressItem,
  onRemoveProgress,
  onToggleMyList,
  onPlay,
  onMoreInfo,
  onOpenEpisodes,
}: MovieCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isPreviewScene, setIsPreviewScene] = useState(false);
  const [altBackdropPath, setAltBackdropPath] = useState<string | null>(null);
  const [isLiked, setIsLiked] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [origin, setOrigin] = useState<'left center' | 'center center' | 'right center'>(
    'center center'
  );

  const hoverTimerRef = useRef<number | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const baseImgRef = useRef<HTMLImageElement>(null);

  const title = getMediaTitle(item);
  const mediaType = inferMediaType(item);
  const matchScore = computeMatchScore(item.vote_average, item.id);
  const ageRating = getAgeRating(item);
  const genres = resolveGenreNames(item, genreMap, undefined, 3);
  const editorialBadge =
    variant === 'continue' ? null : getCardEditorialBadge(item);
  const progress = progressItem ? progressItem.progressPercent : 0;
  const remainingLabel = progressItem
    ? formatRemainingMinutes(progressItem.currentTime, progressItem.duration)
    : null;
  const episodeBadge =
    progressItem?.mediaType === 'tv' &&
    progressItem.season &&
    progressItem.episode
      ? `T${progressItem.season} · E${progressItem.episode}`
      : null;

  const isPortrait = variant === 'top10' || variant === 'netflix-original';

  // Use w500 across all carousel & infinite grid cards
  const primaryImagePath = isPortrait
    ? item.poster_path || item.backdrop_path
    : item.backdrop_path || item.poster_path;
  const primaryImageUrl = getImageUrl(primaryImagePath, 'w500');

  // Expanded hover card uses w500 (never original)
  const hoverBackdropUrl =
    getImageUrl(item.backdrop_path || item.poster_path, 'w500') ||
    primaryImageUrl;
  const altBackdropUrl = altBackdropPath
    ? getImageUrl(altBackdropPath, 'w500')
    : null;

  useEffect(() => {
    const img = baseImgRef.current;
    if (img?.complete && img.naturalWidth > 0) {
      setImgLoaded(true);
    } else {
      setImgLoaded(false);
    }
  }, [primaryImageUrl]);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
      if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
    };
  }, []);

  const computeSmartOrigin = () => {
    if (index === 0) return 'left center';
    if (index === total - 1) return 'right center';
    const el = cardRef.current;
    if (el && typeof window !== 'undefined') {
      const rect = el.getBoundingClientRect();
      const vw = window.innerWidth;
      if (rect.left < vw * 0.14) return 'left center';
      if (rect.right > vw * 0.86) return 'right center';
    }
    return 'center center';
  };

  const clearTimers = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  };

  const handleMouseEnter = () => {
    if (typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches) {
      return;
    }
    setOrigin(computeSmartOrigin());

    // 250ms hover intent gate + background prefetch of details/trailers/alt backdrop
    hoverTimerRef.current = window.setTimeout(() => {
      setIsExpanded(true);
      prefetchMediaBundle(item.id, mediaType, item.backdrop_path);
    }, 250);

    // >800ms extended hover switches to alternate scene / Vista previa badge
    previewTimerRef.current = window.setTimeout(() => {
      fetchAlternateBackdrop(item.id, mediaType, item.backdrop_path).then(
        (altPath) => {
          if (altPath) setAltBackdropPath(altPath);
        }
      );
      setIsPreviewScene(true);
    }, 800);
  };

  const handleMouseLeave = () => {
    clearTimers();
    if (isExpanded) setIsExpanded(false);
    if (isPreviewScene) setIsPreviewScene(false);
  };

  const widthClass =
    variant === 'top10'
      ? 'w-[225px] sm:w-[250px] md:w-[272px]'
      : variant === 'netflix-original'
        ? 'w-[155px] sm:w-[175px] md:w-[196px]'
        : 'w-[215px] sm:w-[235px] md:w-[260px]';

  const top10DesktopHeight =
    variant === 'top10' && rank !== undefined
      ? getTop10CardHeightPx(rank, true)
      : 220;

  return (
    <div
      ref={cardRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative shrink-0 will-change-transform ${widthClass} ${
        isExpanded ? 'z-40' : 'z-10'
      }`}
    >
      {/* Base Card Slot */}
      {variant === 'top10' && rank !== undefined ? (
        <div
          onClick={() => onMoreInfo(item)}
          className="flex items-end h-[220px] cursor-pointer group"
        >
          <div className="w-[46%] h-full flex items-end justify-end -mr-3.5 z-0">
            <Top10NumberSvg rank={rank} />
          </div>
          <div
            style={{ height: `${top10DesktopHeight}px` }}
            className={`relative w-[58%] rounded-[8px] overflow-hidden bg-[#222222] ring-1 ring-white/10 group-hover:ring-white/25 z-10 shadow-[0_14px_32px_rgba(0,0,0,0.8)] transition-all duration-300 ${
              !imgLoaded && !imgError && primaryImageUrl ? 'netflix-shimmer' : ''
            }`}
          >
            {primaryImageUrl && !imgError ? (
              <img
                ref={baseImgRef}
                src={primaryImageUrl}
                alt={title}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onLoad={() => setImgLoaded(true)}
                onError={() => setImgError(true)}
                className={`w-full h-full object-cover transition-all duration-500 ease-out ${
                  imgLoaded
                    ? 'blur-0 scale-100 opacity-100'
                    : 'blur-[6px] scale-[1.03] opacity-0'
                }`}
              />
            ) : (
              <div className="w-full h-full flex items-end p-2.5 bg-gradient-to-t from-black via-[#222222] to-[#2c2c2c]">
                <span className="text-xs font-semibold text-white line-clamp-2">
                  {title}
                </span>
              </div>
            )}

            {/* Folded Red TOP 10 Corner Ribbon */}
            <div
              aria-hidden="true"
              className="absolute top-0 right-0 bg-[#E50914] text-white px-1.5 py-1 rounded-bl-[6px] shadow-[0_4px_12px_rgba(0,0,0,0.75)] flex flex-col items-center leading-none"
            >
              <span className="text-[7px] font-black tracking-wider">TOP</span>
              <span className="text-[11px] font-black tabular-nums -mt-0.5">
                10
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div
          onClick={() => onMoreInfo(item)}
          className={`relative w-full overflow-hidden rounded-[8px] bg-[#222222] ring-1 ring-white/10 group-hover:ring-white/25 shadow-[0_10px_28px_rgba(0,0,0,0.55)] cursor-pointer group transition-shadow duration-300 ${
            variant === 'netflix-original' ? 'aspect-[2/3]' : 'aspect-video'
          } ${!imgLoaded && !imgError && primaryImageUrl ? 'netflix-shimmer' : ''}`}
        >
          {primaryImageUrl && !imgError ? (
            <img
              ref={baseImgRef}
              src={primaryImageUrl}
              alt={title}
              loading={eager ? 'eager' : 'lazy'}
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgError(true)}
              className={`w-full h-full object-cover transition-all duration-500 ease-out ${
                imgLoaded
                  ? 'blur-0 scale-100 opacity-100'
                  : 'blur-[6px] scale-[1.03] opacity-0'
              }`}
            />
          ) : (
            <div className="w-full h-full flex items-end p-3 bg-gradient-to-t from-black via-[#222222] to-[#2b2b2b]">
              <span className="text-xs font-semibold text-white line-clamp-2">
                {title}
              </span>
            </div>
          )}

          {/* CINEFLUX Originals Top-Left C Emblem */}
          {variant === 'netflix-original' && (
            <div className="absolute top-2 left-2 z-10 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]">
              <CinefluxCMark className="w-4 h-6" />
            </div>
          )}

          {/* Clean Rectangular Zero-Emoji Editorial Status Tag */}
          {editorialBadge && (
            <span
              className={`absolute top-2 z-10 px-1.5 py-[2px] rounded-[3px] text-[9px] font-bold tracking-wider uppercase shadow-[0_4px_10px_rgba(0,0,0,0.65)] pointer-events-none ${
                variant === 'netflix-original' ? 'right-2' : 'left-2'
              } ${
                editorialBadge.kind === 'popular'
                  ? 'bg-black/75 backdrop-blur-xs text-white/95 ring-1 ring-white/15'
                  : 'bg-[#E50914] text-white'
              }`}
            >
              {editorialBadge.label}
            </span>
          )}

          {/* Subtle Bottom Title Scrim for Landscape & Continue Thumbnails */}
          {(variant === 'landscape' || variant === 'continue') && (
            <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black via-black/65 to-transparent flex flex-col justify-end px-2.5 pb-2.5 pointer-events-none">
              {variant === 'continue' && (episodeBadge || remainingLabel) && (
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-white mb-0.5 tabular-nums">
                  {episodeBadge && (
                    <span className="px-1.5 py-[1px] rounded-[3px] bg-black/80 border border-white/20 text-white">
                      {episodeBadge}
                    </span>
                  )}
                  {remainingLabel && (
                    <span className="truncate text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] ml-auto">
                      {remainingLabel}
                    </span>
                  )}
                </div>
              )}
              <span className="text-[12px] font-semibold text-white truncate drop-shadow">
                {title}
              </span>
            </div>
          )}

          {/* Remove from Continuar viendo button on base card */}
          {variant === 'continue' && onRemoveProgress && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemoveProgress(item.id, mediaType);
              }}
              aria-label={`Quitar ${title} de Continuar viendo`}
              title="Quitar de Continuar viendo"
              className="absolute top-2 right-2 z-20 w-7 h-7 rounded-full bg-black/75 hover:bg-black border border-white/30 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Continue Watching Real Progress Bar */}
          {variant === 'continue' && (
            <div className="absolute bottom-0 inset-x-0 px-2.5 pb-1 bg-gradient-to-t from-black/95 to-transparent pointer-events-none">
              <div className="w-full h-[3px] bg-[#5B5B5B] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#E50914] transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Expanded 1:1 Netflix Hover Overlay with Motion Physics */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ opacity: 0, scale: 1 }}
            animate={{ opacity: 1, scale: 1.32 }}
            exit={{ opacity: 0, scale: 1 }}
            transition={{
              duration: 0.22,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{ transformOrigin: origin }}
            className="absolute top-[-16%] left-0 right-0 z-50 rounded-[8px] bg-[#181818] shadow-[0_24px_60px_rgba(0,0,0,0.92)] overflow-hidden ring-1 ring-white/20 will-change-transform"
          >
            {/* Hover Artwork Header (16:9) */}
            <div
              onClick={() => onMoreInfo(item)}
              className="relative w-full aspect-video bg-[#222222] cursor-pointer overflow-hidden"
            >
              {hoverBackdropUrl && !imgError ? (
                <img
                  src={hoverBackdropUrl}
                  alt={title}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-[#222222]" />
              )}

              {/* Smooth crossfade to alternate scene backdrop on >800ms hover */}
              {isPreviewScene && altBackdropUrl && (
                <motion.img
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.55 }}
                  src={altBackdropUrl}
                  alt={`${title} vista previa`}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}

              <div className="absolute inset-0 bg-gradient-to-t from-[#181818] via-transparent to-black/25" />

              {/* Extended Hover "Vista previa" indicator */}
              <AnimatePresence>
                {isPreviewScene && (
                  <motion.span
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="absolute top-2 right-2 px-1.5 py-0.5 rounded-[3px] bg-black/75 backdrop-blur-xs text-[9px] font-semibold tracking-wider uppercase text-white/90 ring-1 ring-white/15"
                  >
                    Vista previa
                  </motion.span>
                )}
              </AnimatePresence>

              <div className="absolute bottom-2 left-3 right-3 flex items-center gap-1.5">
                {variant === 'netflix-original' && (
                  <CinefluxCMark className="w-3 h-4 shrink-0" />
                )}
                <span className="text-[12px] font-bold text-white truncate drop-shadow">
                  {title}
                </span>
              </div>
            </div>

            {/* Hover Metadata Drawer */}
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, delay: 0.04 }}
              className="p-3 space-y-2.5 bg-[#181818]"
            >
              {/* Action Buttons with spring physics */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.08 }}
                    whileTap={{ scale: 0.9 }}
                    transition={{ type: 'spring', stiffness: 450, damping: 22 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlay(item);
                    }}
                    aria-label={`Reproducir ${title}`}
                    className="w-7 h-7 rounded-full bg-white hover:bg-white/85 text-black flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
                  </motion.button>

                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.08 }}
                    whileTap={{ scale: 0.9 }}
                    transition={{ type: 'spring', stiffness: 450, damping: 22 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleMyList(item);
                    }}
                    aria-label={
                      inMyList
                        ? `Quitar ${title} de Mi lista`
                        : `Agregar ${title} a Mi lista`
                    }
                    title={inMyList ? 'Quitar de Mi lista' : 'Agregar a Mi lista'}
                    className="w-7 h-7 rounded-full border border-white/60 hover:border-white bg-[#2A2A2A]/75 text-white flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      {inMyList ? (
                        <motion.span
                          key="check"
                          initial={{ rotate: -90, scale: 0.6, opacity: 0 }}
                          animate={{ rotate: 0, scale: 1, opacity: 1 }}
                          exit={{ rotate: 90, scale: 0.6, opacity: 0 }}
                          transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                          className="flex items-center justify-center"
                        >
                          <Check className="w-3.5 h-3.5 text-white" />
                        </motion.span>
                      ) : (
                        <motion.span
                          key="plus"
                          initial={{ rotate: 90, scale: 0.6, opacity: 0 }}
                          animate={{ rotate: 0, scale: 1, opacity: 1 }}
                          exit={{ rotate: -90, scale: 0.6, opacity: 0 }}
                          transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                          className="flex items-center justify-center"
                        >
                          <Plus className="w-3.5 h-3.5 text-white" />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.button>

                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.08 }}
                    whileTap={{ scale: 0.88 }}
                    animate={isLiked ? { scale: [1, 1.25, 1] } : { scale: 1 }}
                    transition={{ duration: 0.22 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsLiked((prev) => !prev);
                    }}
                    aria-label={`Me gusta ${title}`}
                    title="Me gusta"
                    className={`w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                      isLiked
                        ? 'border-white bg-white/25 text-white'
                        : 'border-white/60 hover:border-white bg-[#2A2A2A]/75 text-white'
                    }`}
                  >
                    <ThumbsUp
                      className={`w-3 h-3 ${isLiked ? 'fill-white' : ''}`}
                    />
                  </motion.button>
                </div>

                <div className="flex items-center gap-1">
                  {mediaType === 'tv' && onOpenEpisodes && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.08 }}
                      whileTap={{ scale: 0.9 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenEpisodes(item);
                      }}
                      aria-label={`Episodios de ${title}`}
                      title="Episodios"
                      className="w-7 h-7 rounded-full border border-white/60 hover:border-white bg-[#2A2A2A]/75 text-white flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <ListVideo className="w-3.5 h-3.5" />
                    </motion.button>
                  )}

                  {variant === 'continue' && onRemoveProgress && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.08 }}
                      whileTap={{ scale: 0.9 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveProgress(item.id, mediaType);
                      }}
                      aria-label={`Quitar ${title} de Continuar viendo`}
                      title="Quitar de Continuar viendo"
                      className="w-7 h-7 rounded-full border border-white/60 hover:border-white bg-[#2A2A2A]/75 text-white flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </motion.button>
                  )}

                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.08 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMoreInfo(item);
                    }}
                    aria-label={`Más información de ${title}`}
                    title="Más información"
                    className="w-7 h-7 rounded-full border border-white/60 hover:border-white bg-[#2A2A2A]/75 text-white flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </motion.button>
                </div>
              </div>

              {/* Match % + Rating + HD */}
              <div className="flex items-center gap-1.5 text-[11px] flex-wrap leading-none">
                <span className="font-bold text-[#46D369] tabular-nums">
                  {matchScore}% de coincidencia
                </span>
                <span className="border border-white/40 text-[#BCBCBC] px-1 py-[1px] text-[9px] font-medium tabular-nums">
                  {ageRating}
                </span>
                <span className="border border-white/40 text-[#BCBCBC] px-1 py-[1px] text-[8px] font-semibold tracking-wide">
                  HD
                </span>
                <span className="text-[#808080] text-[10px]">
                  {mediaType === 'tv' ? 'Serie' : 'Película'}
                </span>
              </div>

              {/* Genres separated by • */}
              {genres.length > 0 && (
                <div className="flex items-center flex-wrap gap-1 text-[10px] text-white/90 leading-tight">
                  {genres.map((genre, idx) => (
                    <React.Fragment key={genre}>
                      {idx > 0 && (
                        <span className="text-[#666666]" aria-hidden="true">
                          •
                        </span>
                      )}
                      <span>{genre}</span>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export const MovieCard = React.memo(MovieCardBase);
