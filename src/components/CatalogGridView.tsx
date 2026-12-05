import React, { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { Bookmark } from 'lucide-react';
import type { MediaItem } from '../types/tmdb';
import { inferMediaType } from '../utils/mediaHelpers';
import { MovieCard } from './MovieCard';

interface CatalogGridViewProps {
  title: string;
  subtitle?: string;
  items: MediaItem[];
  loading: boolean;
  loadingMore?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  isSearchView?: boolean;
  searchQuery?: string;
  relatedSuggestions?: string[];
  onSelectSuggestion?: (term: string) => void;
  emptyTitle: string;
  emptyDescription: string;
  genreMap: Record<number, string>;
  isInMyList: (id: number, mediaType?: 'movie' | 'tv') => boolean;
  onToggleMyList: (item: MediaItem) => void;
  onPlay: (item: MediaItem) => void;
  onMoreInfo: (item: MediaItem) => void;
  onOpenEpisodes?: (item: MediaItem) => void;
  onBackHome?: () => void;
}

export function CatalogGridView({
  title,
  subtitle,
  items,
  loading,
  loadingMore = false,
  hasMore = false,
  onLoadMore,
  isSearchView = false,
  searchQuery = '',
  relatedSuggestions = [],
  onSelectSuggestion,
  emptyTitle,
  emptyDescription,
  genreMap,
  isInMyList,
  onToggleMyList,
  onPlay,
  onMoreInfo,
  onOpenEpisodes,
  onBackHome,
}: CatalogGridViewProps) {
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hasMore || !onLoadMore || loading) return;
    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMore();
        }
      },
      { rootMargin: '1600px 0px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, onLoadMore, items.length]);

  return (
    <section
      aria-label={isSearchView ? `Resultados para ${searchQuery}` : title}
      className="min-h-[70vh] bg-[#141414] pt-[95px] pb-10 px-[4%]"
    >
      {/* 1:1 Netflix Search Top Suggestions Bar */}
      {isSearchView ? (
        <div className="mb-7">
          {relatedSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[14px] md:text-[15px]">
              <span className="text-[#808080]">
                Explora títulos relacionados con:
              </span>
              <div className="flex flex-wrap items-center gap-y-1">
                {relatedSuggestions.map((term, idx) => (
                  <React.Fragment key={term}>
                    {idx > 0 && (
                      <span
                        aria-hidden="true"
                        className="mx-2.5 text-[#4D4D4D] select-none"
                      >
                        |
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectSuggestion?.(term)}
                      className="text-[#E5E5E5] hover:text-white hover:underline cursor-pointer transition-colors"
                    >
                      {term}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="mb-8 flex items-baseline justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[24px] md:text-[32px] font-bold text-white tracking-tight">
              {title}
            </h1>
            {subtitle && (
              <p className="text-[14px] text-[#B3B3B3] mt-1">{subtitle}</p>
            )}
          </div>
          {!loading && items.length > 0 && (
            <span className="text-[13px] text-[#808080] tabular-nums">
              {items.length} {items.length === 1 ? 'título' : 'títulos'}
            </span>
          )}
        </div>
      )}

      {loading ? (
        <div
          className={`grid gap-x-2 gap-y-8 ${
            isSearchView
              ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
              : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'
          }`}
        >
          {Array.from({ length: 18 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-video w-full rounded-[8px] netflix-shimmer"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        isSearchView ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="py-20 flex flex-col items-center justify-center text-[#E5E5E5]"
          >
            <div className="max-w-lg text-left space-y-4 text-[14px] md:text-[15px]">
              <p>
                La búsqueda de &ldquo;{searchQuery.trim()}&rdquo; no arrojó
                coincidencias.
              </p>
              <p className="text-[#B3B3B3]">Sugerencias:</p>
              <ul className="list-disc pl-6 space-y-1.5 text-[#B3B3B3]">
                <li>Intenta con otras palabras clave</li>
                <li>¿Buscas una película o serie?</li>
                <li>
                  Prueba con el título de una película o serie, un género o una
                  temática
                </li>
              </ul>
            </div>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="py-20 flex flex-col items-center justify-center text-center max-w-md mx-auto"
          >
            <div className="w-14 h-14 rounded-full bg-[#222222] flex items-center justify-center text-[#808080] mb-4">
              <Bookmark className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{emptyTitle}</h2>
            <p className="text-sm text-[#B3B3B3] mb-6">{emptyDescription}</p>
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="bg-white hover:bg-white/85 text-black font-bold text-sm px-6 py-2.5 rounded-[4px] cursor-pointer transition-colors"
              >
                Explorar catálogo
              </button>
            )}
          </motion.div>
        )
      ) : (
        <>
          <div
            className={`grid gap-x-2 gap-y-10 md:gap-y-12 ${
              isSearchView
                ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
                : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'
            }`}
          >
            {items.map((item, idx) => {
              const mediaType = inferMediaType(item);
              const cols = isSearchView ? 6 : 5;
              return (
                <motion.div
                  key={`${mediaType}-${item.id}`}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.26,
                    delay: idx < 24 ? Math.min(idx * 0.03, 0.5) : 0,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="[&>div]:!w-full hover:z-40 focus-within:z-40"
                >
                  <MovieCard
                    item={item}
                    variant="landscape"
                    index={idx % cols}
                    total={cols}
                    genreMap={genreMap}
                    inMyList={isInMyList(item.id, mediaType)}
                    eager={idx < 18}
                    onToggleMyList={onToggleMyList}
                    onPlay={onPlay}
                    onMoreInfo={onMoreInfo}
                    onOpenEpisodes={onOpenEpisodes}
                  />
                </motion.div>
              );
            })}
          </div>

          {hasMore && (
            <div
              ref={sentinelRef}
              aria-hidden="true"
              className="w-full py-10 flex items-center justify-center"
            >
              {loadingMore && (
                <div className="w-8 h-8 rounded-full border-[3px] border-[#E50914] border-t-transparent animate-spin" />
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
