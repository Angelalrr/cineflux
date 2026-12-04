import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Info,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { MediaItem } from '../types/tmdb';
import { fetchTrailerVideo, getImageUrl } from '../services/tmdb';
import {
  getAgeRating,
  getMediaTitle,
  inferMediaType,
} from '../utils/mediaHelpers';
import { CinefluxCMark } from './NetflixBrand';
import { MediaLogoTitle } from './MediaLogoTitle';

interface HeroBillboardProps {
  items: MediaItem[];
  loading: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
  pauseAutoSlide?: boolean;
  autoplayPreviews?: boolean;
  onPlay: (item: MediaItem) => void;
  onMoreInfo: (item: MediaItem) => void;
}

const HERO_SLIDE_VARIANTS = {
  enter: (direction: number) => ({
    x: direction >= 0 ? '100%' : '-100%',
    opacity: 0.45,
  }),
  center: {
    x: '0%',
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction >= 0 ? '-100%' : '100%',
    opacity: 0.45,
  }),
};

const HERO_STAGGER_CONTAINER = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.06,
      delayChildren: 0.08,
    },
  },
};

const HERO_STAGGER_ITEM = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.42,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  },
};

export function HeroBillboard({
  items,
  loading,
  isMuted,
  onToggleMute,
  pauseAutoSlide = false,
  autoplayPreviews = true,
  onPlay,
  onMoreInfo,
}: HeroBillboardProps) {
  const featuredItems = items.slice(0, 6);
  const [[activeIndex, direction], setSlide] = useState<[number, number]>([0, 1]);
  const [imgError, setImgError] = useState(false);
  const [trailerKey, setTrailerKey] = useState<string | null>(null);
  const [previewActive, setPreviewActive] = useState(false);
  const [slideDurationMs, setSlideDurationMs] = useState(7000);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const safeIndex =
    featuredItems.length > 0 ? activeIndex % featuredItems.length : 0;
  const activeItem = featuredItems[safeIndex] ?? null;

  const listSignature = featuredItems.map((i) => i.id).join('-');

  // Reset to first slide whenever section/profile featured list changes
  useEffect(() => {
    setSlide([0, 1]);
    setImgError(false);
    setTrailerKey(null);
    setPreviewActive(false);
    setSlideDurationMs(7000);
  }, [listSignature]);

  const goToNext = useCallback(() => {
    if (featuredItems.length <= 1) return;
    setSlide(([prev]) => [(prev + 1) % featuredItems.length, 1]);
  }, [featuredItems.length]);

  const goToPrev = useCallback(() => {
    if (featuredItems.length <= 1) return;
    setSlide(([prev]) => [
      (prev - 1 + featuredItems.length) % featuredItems.length,
      -1,
    ]);
  }, [featuredItems.length]);

  const goToIndex = useCallback(
    (targetIdx: number) => {
      if (targetIdx === safeIndex || targetIdx >= featuredItems.length) return;
      setSlide([targetIdx, targetIdx > safeIndex ? 1 : -1]);
    },
    [featuredItems.length, safeIndex]
  );

  // After 1.5s on active slide, fetch TMDB /videos; play trailer for 12s if found, else 7s slide
  useEffect(() => {
    if (!activeItem || loading || pauseAutoSlide) {
      setPreviewActive(false);
      return;
    }

    let cancelled = false;
    setImgError(false);
    setTrailerKey(null);
    setPreviewActive(false);
    setSlideDurationMs(7000);

    if (!autoplayPreviews) {
      return;
    }

    const fetchTimer = window.setTimeout(() => {
      const mediaType = inferMediaType(activeItem);
      fetchTrailerVideo(activeItem.id, mediaType)
        .then((video) => {
          if (cancelled) return;
          if (video?.key) {
            setTrailerKey(video.key);
            // 1.5s lead-in + 12s background trailer playback
            setSlideDurationMs(13500);
          } else {
            setSlideDurationMs(7000);
          }
        })
        .catch(() => {
          if (!cancelled) setSlideDurationMs(7000);
        });
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(fetchTimer);
    };
  }, [activeItem?.id, safeIndex, loading, pauseAutoSlide, autoplayPreviews]);

  // Auto-advance timer (paused only if a modal is open or single slide)
  useEffect(() => {
    if (featuredItems.length <= 1 || pauseAutoSlide || loading) {
      return;
    }

    const advanceTimer = window.setTimeout(() => {
      goToNext();
    }, slideDurationMs);

    return () => window.clearTimeout(advanceTimer);
  }, [
    featuredItems.length,
    goToNext,
    loading,
    pauseAutoSlide,
    safeIndex,
    slideDurationMs,
  ]);

  // Sync mute state with active YouTube iframe without reloading
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !previewActive) return;
    try {
      iframe.contentWindow?.postMessage(
        JSON.stringify({
          event: 'command',
          func: isMuted ? 'mute' : 'unMute',
          args: [],
        }),
        '*'
      );
    } catch {
      // Ignore cross-origin postMessage restrictions
    }
  }, [isMuted, previewActive]);

  if (loading) {
    return (
      <section
        aria-label="Cargando título destacado"
        className="relative w-full h-[85vh] min-h-[580px] bg-[#141414] overflow-hidden"
      >
        <div className="absolute inset-0 netflix-shimmer" />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, hsla(0,0%,8%,0) 0%, hsla(0,0%,8%,0.58) 55%, #141414 85%, #141414 100%)',
          }}
        />
        <div className="relative z-10 h-full flex flex-col justify-center px-[4%] max-w-[650px] pt-10">
          <div className="h-5 w-28 bg-[#2E2E2E] rounded netflix-shimmer mb-4" />
          <div className="h-14 w-3/4 bg-[#2E2E2E] rounded netflix-shimmer mb-4" />
          <div className="h-4 w-full bg-[#2E2E2E] rounded netflix-shimmer mb-2" />
          <div className="h-4 w-5/6 bg-[#2E2E2E] rounded netflix-shimmer mb-6" />
          <div className="flex gap-3">
            <div className="h-11 w-36 bg-[#2E2E2E] rounded netflix-shimmer" />
            <div className="h-11 w-44 bg-[#2E2E2E] rounded netflix-shimmer" />
          </div>
        </div>
      </section>
    );
  }

  if (!activeItem) {
    return null;
  }

  const backdropUrl = getImageUrl(activeItem.backdrop_path, 'original');
  const title = getMediaTitle(activeItem);
  const mediaType = inferMediaType(activeItem);
  const ageRating = getAgeRating(activeItem);
  const typeLabel = mediaType === 'tv' ? 'S E R I E' : 'P E L Í C U L A';

  return (
    <section
      aria-label={`Destacado: ${title}`}
      className="group/hero relative w-full h-[85vh] min-h-[580px] max-h-[960px] bg-[#141414] overflow-hidden select-none"
    >
      {/* Horizontal Sliding Backdrop + Live Muted Trailer Layer */}
      <AnimatePresence custom={direction} initial={false} mode="sync">
        <motion.div
          key={`slide-${activeItem.id}-${safeIndex}`}
          custom={direction}
          variants={HERO_SLIDE_VARIANTS}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0 overflow-hidden will-change-transform"
        >
          {backdropUrl && !imgError ? (
            <img
              src={backdropUrl}
              alt={title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover object-center animate-ken-burns"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#2a1012] via-[#181818] to-[#141414]" />
          )}

          {/* Muted YouTube Auto-Preview Crossfade */}
          {trailerKey && !pauseAutoSlide && autoplayPreviews && (
            <div
              className={`absolute inset-0 pointer-events-none overflow-hidden transition-opacity duration-1000 ${
                previewActive ? 'opacity-80' : 'opacity-0'
              }`}
            >
              <iframe
                ref={iframeRef}
                src={`https://www.youtube.com/embed/${trailerKey}?autoplay=1&mute=${
                  isMuted ? 1 : 0
                }&controls=0&showinfo=0&rel=0&modestbranding=1&loop=1&playlist=${trailerKey}&enablejsapi=1`}
                title={`Vista previa de ${title}`}
                allow="autoplay; encrypted-media"
                onLoad={() => setPreviewActive(true)}
                className="w-[120%] h-[120%] -ml-[10%] -mt-[6%] border-0 scale-110"
              />
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Double Gradient Scrim */}
      <div
        className="absolute inset-0 pointer-events-none z-[1]"
        style={{
          background:
            'linear-gradient(77deg, rgba(0,0,0,0.72) 0%, transparent 85%)',
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none z-[1]"
        style={{
          background:
            'linear-gradient(180deg, hsla(0,0%,8%,0) 0%, hsla(0,0%,8%,0.15) 15%, hsla(0,0%,8%,0.35) 29%, hsla(0,0%,8%,0.58) 44%, #141414 72%, #141414 100%)',
        }}
      />

      {/* Left/Right Discreet Carousel Arrows */}
      {featuredItems.length > 1 && (
        <>
          <button
            type="button"
            onClick={goToPrev}
            aria-label="Título destacado anterior"
            className="hidden sm:flex items-center justify-center absolute left-1.5 top-1/2 -translate-y-1/2 z-20 w-8 h-12 rounded-[4px] bg-black/35 hover:bg-black/75 text-white/80 hover:text-white opacity-0 group-hover/hero:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={goToNext}
            aria-label="Siguiente título destacado"
            className="hidden sm:flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 z-20 w-8 h-12 rounded-[4px] bg-black/35 hover:bg-black/75 text-white/80 hover:text-white opacity-0 group-hover/hero:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}

      {/* Left Information Block with Staggered Entrance */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`hero-copy-${activeItem.id}-${safeIndex}`}
          variants={HERO_STAGGER_CONTAINER}
          initial="hidden"
          animate="visible"
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
          className="relative z-10 h-full flex flex-col justify-center px-[4.5%] pb-16 md:pb-24 max-w-[660px]"
        >
          {/* Red C + Type Kicker */}
          <motion.div
            variants={HERO_STAGGER_ITEM}
            className="flex items-center gap-2.5 mb-2.5"
          >
            <CinefluxCMark className="w-[17px] h-[26px]" />
            <span className="text-[12px] md:text-[13px] font-bold tracking-[0.28em] text-[#E5E5E5] uppercase">
              {typeLabel}
            </span>
          </motion.div>

          {/* Official Transparent PNG Title Logo with Cinematic Typography Fallback */}
          <motion.div variants={HERO_STAGGER_ITEM} className="mb-3.5">
            <MediaLogoTitle
              tmdbId={activeItem.id}
              mediaType={mediaType}
              title={title}
              as="h1"
              logoClassName="max-h-[120px] md:max-h-[150px] w-auto max-w-[290px] sm:max-w-[400px] object-contain object-left drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]"
              fallbackClassName="text-[34px] sm:text-[46px] lg:text-[56px] font-extrabold leading-[1.06] tracking-[-0.02em] text-white netflix-title-shadow text-balance"
            />
          </motion.div>

          {/* Red TOP 10 Badge */}
          <motion.div
            variants={HERO_STAGGER_ITEM}
            className="flex items-center gap-2.5 mb-3.5"
          >
            <div className="w-[28px] h-[28px] rounded-[3px] bg-[#E50914] flex flex-col items-center justify-center leading-none shadow-md shrink-0">
              <span className="text-[7px] font-black tracking-wider text-white">
                TOP
              </span>
              <span className="text-[12px] font-black text-white -mt-0.5">
                10
              </span>
            </div>
            <span className="text-[15px] md:text-[18px] font-bold text-white netflix-title-shadow">
              N.º {safeIndex + 1} en tendencias hoy
            </span>
          </motion.div>

          {/* 3-line Truncated Overview */}
          <motion.p
            variants={HERO_STAGGER_ITEM}
            className="text-[14px] md:text-[16px] lg:text-[17px] leading-[1.4] text-white/95 netflix-title-shadow line-clamp-3 mb-6 max-w-[540px]"
          >
            {activeItem.overview ||
              'Disponible ahora en CINEFLUX con calidad HD y audio en español.'}
          </motion.p>

          {/* Action Buttons */}
          <motion.div
            variants={HERO_STAGGER_ITEM}
            className="flex items-center gap-3 flex-wrap"
          >
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => onPlay(activeItem)}
              className="inline-flex items-center justify-center gap-2.5 bg-white hover:bg-white/80 text-black font-bold text-[15px] md:text-[17px] px-6 md:px-7 py-2.5 rounded-[4px] cursor-pointer transition-colors duration-150 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Play className="w-5 h-5 fill-black text-black" />
              <span>Reproducir</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => onMoreInfo(activeItem)}
              className="inline-flex items-center justify-center gap-2.5 bg-[#6D6D6E]/70 hover:bg-[#6D6D6E]/45 backdrop-blur-xs text-white font-bold text-[15px] md:text-[17px] px-6 md:px-7 py-2.5 rounded-[4px] cursor-pointer transition-colors duration-150 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Info className="w-5 h-5" />
              <span>Más información</span>
            </motion.button>
          </motion.div>
        </motion.div>
      </AnimatePresence>

      {/* Bottom-Right Audio + Age Rating + Slide Indicator Bars */}
      <div className="absolute right-0 bottom-[26%] md:bottom-[28%] z-10 flex flex-col items-end gap-3">
        <div className="flex items-center gap-3.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={onToggleMute}
            aria-label={
              isMuted
                ? 'Activar audio de vista previa'
                : 'Silenciar vista previa'
            }
            title={isMuted ? 'Activar audio' : 'Silenciar'}
            className="w-9 h-9 md:w-10 md:h-10 rounded-full border border-white/70 bg-black/35 hover:bg-white/15 flex items-center justify-center text-white cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4 md:w-5 md:h-5" />
            ) : (
              <Volume2 className="w-4 h-4 md:w-5 md:h-5" />
            )}
          </motion.button>

          <div
            className="flex items-center h-8 md:h-9 pl-3 pr-7 md:pr-10 border-l-[3px] border-[#DCDCDC] text-[14px] md:text-[15px] font-medium text-white"
            style={{ backgroundColor: 'rgba(51, 51, 51, 0.6)' }}
          >
            {ageRating}
          </div>
        </div>

        {/* 6 Slide Indicator Bars with Discrete Progress */}
        {featuredItems.length > 1 && (
          <div
            role="tablist"
            aria-label="Destacados del carrusel"
            className="flex items-center gap-1.5 pr-[4vw]"
          >
            {featuredItems.map((item, idx) => {
              const isCurrent = idx === safeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  aria-label={`Ir al destacado ${idx + 1}: ${getMediaTitle(item)}`}
                  onClick={() => goToIndex(idx)}
                  className="relative h-[3px] w-6 md:w-8 bg-white/30 hover:bg-white/55 overflow-hidden rounded-full cursor-pointer transition-colors"
                >
                  {isCurrent && !pauseAutoSlide && (
                    <motion.span
                      key={`progress-${safeIndex}-${slideDurationMs}`}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{
                        duration: slideDurationMs / 1000,
                        ease: 'linear',
                      }}
                      style={{ transformOrigin: 'left center' }}
                      className="absolute inset-0 bg-[#E50914]"
                    />
                  )}
                  {isCurrent && pauseAutoSlide && (
                    <span className="absolute inset-0 bg-[#E50914]" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

export function HeroErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="relative w-full h-[65vh] min-h-[440px] bg-[#141414] flex flex-col items-center justify-center px-6 text-center">
      <h1 className="text-2xl md:text-3xl font-bold text-white mb-2">
        No pudimos conectar con el catálogo de TMDB
      </h1>
      <p className="text-sm md:text-base text-[#B3B3B3] mb-6 max-w-md">
        Verifica tu conexión a internet e intenta cargar los títulos nuevamente.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-2 bg-[#E50914] hover:bg-[#B20710] text-white font-semibold px-6 py-2.5 rounded-[4px] cursor-pointer transition-colors"
      >
        <RotateCcw className="w-4 h-4" />
        <span>Reintentar</span>
      </button>
    </section>
  );
}
