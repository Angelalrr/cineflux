import React, { useEffect, useState } from 'react';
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
  as?: 'h1' | 'h2' | 'h3';
}

export function MediaLogoTitle({
  tmdbId,
  mediaType,
  title,
  logoClassName = 'max-h-[120px] md:max-h-[150px] w-auto max-w-[290px] sm:max-w-[380px] object-contain object-left drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]',
  fallbackClassName = 'text-[34px] sm:text-[46px] lg:text-[56px] font-extrabold leading-[1.06] tracking-[-0.02em] text-white netflix-title-shadow text-balance',
  as = 'h1',
}: MediaLogoTitleProps) {
  const cached = getCachedMediaLogoPath(tmdbId, mediaType);
  const [logoPath, setLogoPath] = useState<string | null>(cached ?? null);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
    const existing = getCachedMediaLogoPath(tmdbId, mediaType);
    if (existing !== undefined) {
      setLogoPath(existing);
      return;
    }

    let cancelled = false;
    setLogoPath(null);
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

  if (logoUrl && !imgError) {
    return (
      <img
        src={logoUrl}
        alt={title}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={logoClassName}
      />
    );
  }

  const Tag = as;
  return <Tag className={fallbackClassName}>{title}</Tag>;
}
