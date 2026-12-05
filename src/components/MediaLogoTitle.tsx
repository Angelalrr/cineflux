import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import type { MediaType } from '../types/tmdb';
import {
  fetchMediaLogoPath,
  getCachedMediaLogoPath,
  getImageUrl,
} from '../services/tmdb';

interface MediaLogoTitleProps {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  logoClassName?: string;
  fallbackClassName?: string;
  wrapperClassName?: string;
  as?: 'h1' | 'h2' | 'h3';
}

export function MediaLogoTitle({
  tmdbId,
  mediaType,
  title,
  logoClassName = 'max-h-[120px] md:max-h-[150px] w-auto max-w-[290px] sm:max-w-[380px] object-contain object-left drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]',
  fallbackClassName = 'text-[34px] sm:text-[46px] lg:text-[56px] font-extrabold leading-[1.06] tracking-[-0.025em] text-white netflix-title-shadow text-balance',
  wrapperClassName = 'min-h-[85px] md:min-h-[120px] flex items-end',
  as = 'h1',
}: MediaLogoTitleProps) {
  const cached = getCachedMediaLogoPath(tmdbId, mediaType);
  const [logoPath, setLogoPath] = useState<string | null | undefined>(cached);
  const [imgError, setImgError] = useState(false);
  const [isLogoLoaded, setIsLogoLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setImgError(false);
    setIsLogoLoaded(false);
    const existing = getCachedMediaLogoPath(tmdbId, mediaType);
    if (existing !== undefined) {
      setLogoPath(existing);
      return;
    }

    let cancelled = false;
    setLogoPath(undefined);
    fetchMediaLogoPath(tmdbId, mediaType)
      .then((path) => {
        if (!cancelled) setLogoPath(path);
      })
      .catch(() => {
        if (!cancelled) setLogoPath(null);
      });

    return () => {
      cancelled = true;
    };
  }, [mediaType, tmdbId]);

  const logoUrl = logoPath ? getImageUrl(logoPath, 'w500') : null;

  useEffect(() => {
    const img = imgRef.current;
    if (logoUrl && img?.complete && img.naturalWidth > 0) {
      setIsLogoLoaded(true);
    } else {
      setIsLogoLoaded(false);
    }
  }, [logoUrl]);

  const Tag = as;

  return (
    <div className={wrapperClassName}>
      {logoUrl && !imgError ? (
        <motion.img
          ref={imgRef}
          key={logoUrl}
          src={logoUrl}
          alt={title}
          decoding="async"
          referrerPolicy="no-referrer"
          initial={{ opacity: 0, scale: 0.9, y: 14, filter: 'blur(10px)' }}
          animate={
            isLogoLoaded
              ? { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }
              : { opacity: 0, scale: 0.9, y: 14, filter: 'blur(10px)' }
          }
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          onLoad={() => setIsLogoLoaded(true)}
          onError={() => setImgError(true)}
          className={`${logoClassName} will-change-[transform,opacity,filter]`}
        />
      ) : logoPath === null || imgError ? (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        >
          <Tag className={fallbackClassName}>{title}</Tag>
        </motion.div>
      ) : null}
    </div>
  );
}
