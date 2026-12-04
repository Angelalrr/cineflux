import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Film, X } from 'lucide-react';
import type { MediaItem, VideoResult } from '../types/tmdb';
import { fetchTrailerVideo, getImageUrl } from '../services/tmdb';
import {
  getMediaTitle,
  getReleaseYear,
  inferMediaType,
} from '../utils/mediaHelpers';

interface TrailerModalProps {
  item: MediaItem;
  isMuted?: boolean;
  onClose: () => void;
}

export function TrailerModal({
  item,
  isMuted = false,
  onClose,
}: TrailerModalProps) {
  const [video, setVideo] = useState<VideoResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const mediaType = inferMediaType(item);

    fetchTrailerVideo(item.id, mediaType)
      .then((res) => {
        if (!cancelled) {
          setVideo(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setVideo(null);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [item]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const title = getMediaTitle(item);
  const year = getReleaseYear(item);
  const backdropUrl = getImageUrl(
    item.backdrop_path || item.poster_path,
    'w1280'
  );

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`Reproductor de tráiler: ${title}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4 md:p-8"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 12 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[1000px] bg-[#141414] rounded-[6px] overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.95)] ring-1 ring-white/15 will-change-transform"
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#181818] border-b border-white/10">
          <div className="min-w-0 pr-4">
            <h2 className="text-[16px] md:text-[18px] font-bold text-white truncate">
              {title}
            </h2>
            <p className="text-[12px] text-[#B3B3B3]">
              {video ? video.name : `Vista previa · ${year}`}
            </p>
          </div>
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={onClose}
            aria-label="Cerrar reproductor"
            className="w-9 h-9 rounded-full bg-[#222222] hover:bg-[#333333] text-white flex items-center justify-center cursor-pointer transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="w-5 h-5" />
          </motion.button>
        </div>

        {/* Video Area */}
        <div className="relative w-full aspect-video bg-black">
          {loading ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-[#141414]">
              <div className="w-10 h-10 rounded-full border-3 border-[#E50914] border-t-transparent animate-spin" />
              <span className="text-sm text-[#B3B3B3]">
                Cargando avance oficial...
              </span>
            </div>
          ) : video ? (
            <iframe
              src={`https://www.youtube.com/embed/${video.key}?autoplay=1&mute=${
                isMuted ? 1 : 0
              }&rel=0&hl=es`}
              title={`Tráiler de ${title}`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="w-full h-full border-0"
            />
          ) : (
            <div className="relative w-full h-full overflow-hidden flex items-end p-8">
              {backdropUrl && (
                <img
                  src={backdropUrl}
                  alt={title}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-55 animate-ken-burns"
                />
              )}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(20,20,20,0.3) 0%, rgba(20,20,20,0.88) 75%, #141414 100%)',
                }}
              />
              <div className="relative z-10 max-w-xl space-y-3">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#E50914]">
                  <Film className="w-4 h-4" />
                  <span>Avance cinematográfico</span>
                </div>
                <h3 className="text-2xl md:text-3xl font-extrabold text-white">
                  {title}
                </h3>
                <p className="text-sm md:text-base text-[#E5E5E5] line-clamp-3">
                  {item.overview ||
                    'Este título aún no cuenta con un tráiler oficial disponible en YouTube desde TMDB.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
