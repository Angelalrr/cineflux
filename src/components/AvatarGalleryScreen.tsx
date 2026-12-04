import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import type { AvatarOption, AvatarSection, Profile } from '../types/profile';
import {
  fetchAllAvatarSections,
  getInstantAvatarSections,
} from '../services/avatarSources';
import { resolveAvatarBgColor } from '../utils/profileHelpers';

interface AvatarGalleryScreenProps {
  profile: Profile;
  onBack: () => void;
  onSelectAvatar: (avatar: AvatarOption) => void;
  onUseCustomUrl: (url: string) => void;
}

function AvatarSectionRow({
  section,
  currentAvatarUrl,
  selectingId,
  failedUrls,
  onImageError,
  onSelect,
}: {
  section: AvatarSection;
  currentAvatarUrl: string;
  selectingId: string | null;
  failedUrls: Set<string>;
  onImageError: (url: string) => void;
  onSelect: (avatar: AvatarOption) => void;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const visibleItems = section.items.filter((item) => !failedUrls.has(item.url));

  if (visibleItems.length === 0) return null;

  const scrollRow = (dir: -1 | 1) => {
    const el = rowRef.current;
    if (!el) return;
    el.scrollBy({
      left: dir * Math.max(420, el.clientWidth * 0.78),
      behavior: 'smooth',
    });
  };

  return (
    <section aria-label={section.title} className="space-y-1.5">
      <h2 className="text-[18px] md:text-[22px] font-semibold text-white tracking-[-0.01em]">
        {section.title}
      </h2>

      <div className="relative group/row">
        {/* Left Arrow */}
        <button
          type="button"
          onClick={() => scrollRow(-1)}
          aria-label={`Desplazar ${section.title} a la izquierda`}
          className="hidden md:flex items-center justify-center absolute left-0 top-2.5 bottom-2.5 z-20 w-10 bg-black/70 hover:bg-black/90 text-white opacity-0 group-hover/row:opacity-100 transition-opacity duration-150 cursor-pointer rounded-r-[4px]"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>

        {/* Horizontal Carousel */}
        <div
          ref={rowRef}
          className="flex items-center gap-3 overflow-x-auto scrollbar-none scroll-smooth py-2.5 px-1"
        >
          {visibleItems.map((avatar) => {
            const isSelected = currentAvatarUrl === avatar.url;
            const isPopping = selectingId === avatar.id;
            const bg = avatar.bgColor;
            const imgClass =
              avatar.fit === 'contain'
                ? 'w-full h-full object-contain p-1.5 drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]'
                : avatar.fit === 'cover-center'
                  ? 'w-full h-full object-cover'
                  : 'w-full h-full object-cover object-top';

            return (
              <motion.button
                key={avatar.id}
                type="button"
                whileTap={{ scale: 0.93 }}
                animate={
                  isPopping
                    ? { scale: [1, 1.14, 1.06] }
                    : { scale: 1 }
                }
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                onClick={() => onSelect(avatar)}
                aria-label={avatar.label}
                title={avatar.label}
                style={bg ? { background: bg } : undefined}
                className={`relative w-[100px] h-[100px] sm:w-[114px] sm:h-[114px] shrink-0 rounded-[4px] overflow-hidden cursor-pointer border-[3px] transition-transform duration-150 will-change-transform bg-[#222222] hover:scale-[1.08] hover:z-10 ${
                  isSelected
                    ? 'border-white ring-2 ring-[#E50914]'
                    : 'border-transparent hover:border-white'
                }`}
              >
                <img
                  src={avatar.url}
                  alt={avatar.label}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    if (img.naturalWidth === 300 && img.naturalHeight === 171) {
                      onImageError(avatar.url);
                    }
                  }}
                  onError={() => onImageError(avatar.url)}
                  className={imgClass}
                />
                {isSelected && (
                  <span className="absolute bottom-1.5 right-1.5 w-5 h-5 rounded-full bg-[#E50914] flex items-center justify-center shadow">
                    <Check className="w-3 h-3 text-white" />
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>

        {/* Right Arrow */}
        <button
          type="button"
          onClick={() => scrollRow(1)}
          aria-label={`Desplazar ${section.title} a la derecha`}
          className="hidden md:flex items-center justify-center absolute right-0 top-2.5 bottom-2.5 z-20 w-10 bg-black/70 hover:bg-black/90 text-white opacity-0 group-hover/row:opacity-100 transition-opacity duration-150 cursor-pointer rounded-l-[4px]"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      </div>
    </section>
  );
}

export function AvatarGalleryScreen({
  profile,
  onBack,
  onSelectAvatar,
  onUseCustomUrl,
}: AvatarGalleryScreenProps) {
  const [sections, setSections] = useState<AvatarSection[]>(() =>
    getInstantAvatarSections()
  );
  const [loadingRemote, setLoadingRemote] = useState(true);
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set());
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [customUrlInput, setCustomUrlInput] = useState('');
  const selectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAllAvatarSections()
      .then((all) => {
        if (!cancelled) {
          setSections(all);
          setLoadingRemote(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingRemote(false);
      });

    return () => {
      cancelled = true;
      if (selectTimerRef.current) {
        window.clearTimeout(selectTimerRef.current);
      }
    };
  }, []);

  const markUrlFailed = (url: string) => {
    setFailedUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  };

  const handleSelectWithPop = (avatar: AvatarOption) => {
    if (selectTimerRef.current) {
      window.clearTimeout(selectTimerRef.current);
    }
    setSelectingId(avatar.id);
    selectTimerRef.current = window.setTimeout(() => {
      onSelectAvatar(avatar);
    }, 140);
  };

  const currentBg = resolveAvatarBgColor(profile.avatarUrl, profile.avatarBg);
  const profileLabel = profile.name.trim() || 'Perfil';

  return (
    <div className="w-full max-w-[1180px] mx-auto px-4 md:px-10 py-6 md:py-10">
      {/* Top Bar: Back Arrow + Title/Subtitle (Left) & Current Profile Name + Avatar (Right) */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/15 mb-8">
        <div className="flex items-center gap-4">
          <motion.button
            type="button"
            whileHover={{ x: -3 }}
            whileTap={{ scale: 0.92 }}
            onClick={onBack}
            aria-label="Volver a editar perfil"
            className="w-10 h-10 rounded-full hover:bg-white/10 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-7 h-7" />
          </motion.button>
          <div>
            <h1 className="text-[24px] md:text-[34px] font-bold text-white leading-tight">
              Editar perfil
            </h1>
            <p className="text-[14px] md:text-[16px] text-[#CCCCCC]">
              Elige un ícono de perfil.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[15px] md:text-[18px] font-medium text-[#E5E5E5] max-w-[180px] truncate">
            {profileLabel}
          </span>
          <div
            className="w-11 h-11 md:w-12 md:h-12 rounded-[4px] overflow-hidden border border-white/25 bg-[#222222] shadow-md flex items-center justify-center shrink-0"
            style={currentBg ? { background: currentBg } : undefined}
          >
            {profile.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profileLabel}
                referrerPolicy="no-referrer"
                className={
                  currentBg
                    ? 'w-full h-full object-contain p-1'
                    : 'w-full h-full object-cover object-top'
                }
              />
            ) : (
              <span className="text-sm font-bold text-white">
                {profileLabel.slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Single-Tab Stacked Sections */}
      <div className="space-y-8">
        {sections.map((section) => (
          <AvatarSectionRow
            key={section.id}
            section={section}
            currentAvatarUrl={profile.avatarUrl}
            selectingId={selectingId}
            failedUrls={failedUrls}
            onImageError={markUrlFailed}
            onSelect={handleSelectWithPop}
          />
        ))}

        {/* Shimmer placeholders while async open APIs load */}
        {loadingRemote && (
          <div className="space-y-6" aria-label="Cargando más universos de personajes">
            {[0, 1, 2].map((rowIdx) => (
              <div key={rowIdx} className="space-y-2.5">
                <div className="h-5 w-52 rounded-[3px] netflix-shimmer" />
                <div className="flex gap-3 overflow-hidden">
                  {Array.from({ length: 9 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="w-[100px] h-[100px] sm:w-[114px] sm:h-[114px] shrink-0 rounded-[4px] netflix-shimmer"
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Discrete Optional External URL */}
      <div className="mt-10 pt-6 border-t border-white/10">
        <p className="text-xs text-[#808080] mb-2">
          ¿Prefieres otra imagen? Pega una URL externa opcional:
        </p>
        <div className="flex flex-col sm:flex-row gap-2 max-w-[620px]">
          <input
            type="url"
            value={customUrlInput}
            onChange={(e) => setCustomUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                const trimmed = customUrlInput.trim();
                if (trimmed) {
                  onUseCustomUrl(trimmed);
                }
              }
            }}
            placeholder="https://..."
            aria-label="URL externa opcional de avatar"
            className="flex-1 bg-[#1C1C1C] border border-white/15 focus:border-white px-3 py-1.5 text-xs text-white placeholder-[#666666] rounded-[2px] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              const trimmed = customUrlInput.trim();
              if (trimmed) {
                onUseCustomUrl(trimmed);
              }
            }}
            className="px-4 py-1.5 text-xs font-semibold bg-[#2B2B2B] hover:bg-[#3A3A3A] text-white rounded-[2px] cursor-pointer transition-colors"
          >
            Usar URL
          </button>
        </div>
      </div>
    </div>
  );
}
