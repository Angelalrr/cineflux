import React from 'react';
import { motion } from 'motion/react';
import type { MediaItem } from '../types/tmdb';
import { inferMediaType } from '../utils/mediaHelpers';
import { MovieCard } from './MovieCard';

interface InfiniteCatalogGridProps {
  items: MediaItem[];
  genreMap: Record<number, string>;
  isInMyList: (id: number, mediaType?: 'movie' | 'tv') => boolean;
  onToggleMyList: (item: MediaItem) => void;
  onPlay: (item: MediaItem) => void;
  onMoreInfo: (item: MediaItem) => void;
  onOpenEpisodes?: (item: MediaItem) => void;
}

function InfiniteCatalogGridBase({
  items,
  genreMap,
  isInMyList,
  onToggleMyList,
  onPlay,
  onMoreInfo,
  onOpenEpisodes,
}: InfiniteCatalogGridProps) {
  if (items.length === 0) return null;

  return (
    <section
      aria-label="Explorar todo el catálogo"
      className="px-[4%] pt-4 pb-4"
    >
      <div className="flex items-baseline justify-between mb-4">
        <h2 className="text-[18px] md:text-[22px] font-bold text-[#E5E5E5] tracking-[-0.02em]">
          Explorar todo el catálogo
        </h2>
        <span className="text-[12px] text-[#808080] tabular-nums">
          {items.length} títulos
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-2.5 gap-y-8 md:gap-y-12">
        {items.map((item, idx) => {
          const mediaType = inferMediaType(item);
          return (
            <motion.div
              key={`explore-${mediaType}-${item.id}`}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.1 }}
              transition={{
                duration: 0.28,
                delay: (idx % 5) * 0.035,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="[&>div]:!w-full hover:z-40 focus-within:z-40"
            >
              <MovieCard
                item={item}
                variant="landscape"
                index={idx % 5}
                total={5}
                genreMap={genreMap}
                inMyList={isInMyList(item.id, mediaType)}
                eager={idx < 10}
                onToggleMyList={onToggleMyList}
                onPlay={onPlay}
                onMoreInfo={onMoreInfo}
                onOpenEpisodes={onOpenEpisodes}
              />
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}

export const InfiniteCatalogGrid = React.memo(InfiniteCatalogGridBase);
