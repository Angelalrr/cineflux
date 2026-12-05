import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { MediaItem, RowVariant } from '../types/tmdb';
import { inferMediaType } from '../utils/mediaHelpers';
import {
  getWatchProgressKey,
  type WatchProgressMap,
} from '../utils/watchProgressHelpers';
import { MovieCard } from './MovieCard';

interface RowCarouselProps {
  title: string;
  items: MediaItem[];
  variant: RowVariant;
  loading: boolean;
  genreMap: Record<number, string>;
  progressMap?: WatchProgressMap;
  onRemoveProgress?: (tmdbId: number, mediaType?: 'movie' | 'tv') => void;
  isInMyList: (id: number, mediaType?: 'movie' | 'tv') => boolean;
  onToggleMyList: (item: MediaItem) => void;
  onPlay: (item: MediaItem) => void;
  onMoreInfo: (item: MediaItem) => void;
  onOpenEpisodes?: (item: MediaItem) => void;
}

function RowCarouselBase({
  title,
  items,
  variant,
  loading,
  genreMap,
  progressMap,
  onRemoveProgress,
  isInMyList,
  onToggleMyList,
  onPlay,
  onMoreInfo,
  onOpenEpisodes,
}: RowCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [activePage, setActivePage] = useState(0);

  const updatePagination = useCallback(() => {
    const el = trackRef.current;
    if (!el || el.clientWidth <= 0) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 12) {
      setTotalPages(1);
      setActivePage(0);
      return;
    }
    const pages = Math.max(
      2,
      Math.min(6, Math.ceil(el.scrollWidth / (el.clientWidth * 0.85)))
    );
    const ratio = el.scrollLeft / maxScroll;
    const current = Math.min(pages - 1, Math.round(ratio * (pages - 1)));
    setTotalPages(pages);
    setActivePage(current);
  }, []);

  useEffect(() => {
    updatePagination();
    window.addEventListener('resize', updatePagination, { passive: true });
    return () => window.removeEventListener('resize', updatePagination);
  }, [items.length, loading, updatePagination]);

  const handleScroll = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const distance = Math.max(420, Math.round(el.clientWidth * 0.82));
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  const skeletonCount = 7;
  const isPortrait = variant === 'top10' || variant === 'netflix-original';

  return (
    <motion.section
      aria-label={title}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="relative mb-8 md:mb-10 group/row z-10 hover:z-40 focus-within:z-40"
    >
      {/* Row Header + Pagination Indicator Bars */}
      <div className="px-[4%] flex items-end justify-between mb-2.5">
        <h2 className="text-[17px] md:text-[20px] font-bold text-[#E5E5E5] group-hover/row:text-white transition-colors tracking-[-0.02em]">
          {title}
        </h2>

        {!loading && totalPages > 1 && (
          <div
            aria-hidden="true"
            className="hidden sm:flex items-center gap-[2px] opacity-0 group-hover/row:opacity-100 transition-opacity duration-200 pb-1"
          >
            {Array.from({ length: totalPages }).map((_, idx) => (
              <span
                key={idx}
                className={`h-[2px] w-3.5 transition-colors duration-200 ${
                  idx === activePage ? 'bg-[#E5E5E5]' : 'bg-[#4D4D4D]'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      <div className="relative">
        {/* Left Scroll Gradient Arrow */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.94 }}
          onClick={() => handleScroll('left')}
          aria-label={`Desplazar ${title} a la izquierda`}
          className="hidden md:flex items-center justify-center absolute left-0 top-0 bottom-0 w-[4.5%] min-w-[48px] z-30 bg-gradient-to-r from-[#141414]/90 via-[#141414]/45 to-transparent text-white/85 hover:text-white opacity-0 group-hover/row:opacity-100 transition-opacity duration-200 cursor-pointer group/arrow"
        >
          <ChevronLeft className="w-8 h-8 transition-transform duration-150 group-hover/arrow:scale-125 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]" />
        </motion.button>

        {/* Scroll Track with horizontal edge mask */}
        <div
          ref={trackRef}
          onScroll={updatePagination}
          className="flex items-stretch gap-2 md:gap-2.5 overflow-x-auto no-scrollbar px-[4%] py-28 -my-28 scroll-smooth carousel-edge-mask"
        >
          {loading
            ? Array.from({ length: skeletonCount }).map((_, idx) => (
                <div
                  key={idx}
                  className={`shrink-0 rounded-[8px] netflix-shimmer ${
                    isPortrait
                      ? 'w-[155px] sm:w-[175px] md:w-[196px] aspect-[2/3]'
                      : 'w-[215px] sm:w-[235px] md:w-[260px] aspect-video'
                  }`}
                />
              ))
            : items.map((item, idx) => {
                const mediaType = inferMediaType(item);
                const progressItem =
                  variant === 'continue' && progressMap
                    ? progressMap[getWatchProgressKey(item.id, mediaType)]
                    : undefined;
                return (
                  <MovieCard
                    key={`${mediaType}-${item.id}`}
                    item={item}
                    variant={variant}
                    rank={variant === 'top10' ? idx + 1 : undefined}
                    index={idx}
                    total={items.length}
                    genreMap={genreMap}
                    progressItem={progressItem}
                    onRemoveProgress={onRemoveProgress}
                    inMyList={isInMyList(item.id, mediaType)}
                    onToggleMyList={onToggleMyList}
                    onPlay={onPlay}
                    onMoreInfo={onMoreInfo}
                    onOpenEpisodes={onOpenEpisodes}
                  />
                );
              })}
        </div>

        {/* Right Scroll Gradient Arrow */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.94 }}
          onClick={() => handleScroll('right')}
          aria-label={`Desplazar ${title} a la derecha`}
          className="hidden md:flex items-center justify-center absolute right-0 top-0 bottom-0 w-[4.5%] min-w-[48px] z-30 bg-gradient-to-l from-[#141414]/90 via-[#141414]/45 to-transparent text-white/85 hover:text-white opacity-0 group-hover/row:opacity-100 transition-opacity duration-200 cursor-pointer group/arrow"
        >
          <ChevronRight className="w-8 h-8 transition-transform duration-150 group-hover/arrow:scale-125 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]" />
        </motion.button>
      </div>
    </motion.section>
  );
}

export const RowCarousel = React.memo(RowCarouselBase);
