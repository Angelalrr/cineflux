import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Images, Lock, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import {
  ANIMALS_3D_AVATARS,
  AVAILABLE_FAVORITE_GENRES,
  MAX_PROFILES,
  type AvatarOption,
  type Profile,
  type ProfileLanguage,
} from '../types/profile';
import {
  isValidProfilePin,
  resolveAvatarBgColor,
  toggleFavoriteGenre,
} from '../utils/profileHelpers';
import { AvatarGalleryScreen } from './AvatarGalleryScreen';
import { CinefluxLogo } from './NetflixBrand';
import { ProfilePinModal } from './ProfilePinModal';

interface WhoIsWatchingProps {
  profiles: Profile[];
  heroBackdropUrl?: string | null;
  initialManageMode?: boolean;
  initialEditProfileId?: string | null;
  onSelectProfile: (id: string) => void;
  onSaveProfile: (profile: Profile) => void;
  onDeleteProfile: (id: string) => void;
  onExitEditToCatalog?: () => void;
}

const SCREEN_SLIDE_VARIANTS = {
  enter: (dir: number) => ({
    opacity: 0,
    x: dir > 0 ? 60 : -60,
  }),
  center: {
    opacity: 1,
    x: 0,
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir > 0 ? -60 : 60,
  }),
};

export function ProfileAvatarImg({
  src,
  name,
  bgColor,
  isPortrait = false,
  className,
  onImageError,
}: {
  src: string;
  name: string;
  bgColor?: string;
  isPortrait?: boolean;
  className?: string;
  onImageError?: () => void;
}) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  const resolvedBg = resolveAvatarBgColor(src, bgColor);

  if (errored || !src) {
    return (
      <div
        className="w-full h-full flex items-center justify-center text-white font-extrabold text-2xl select-none"
        style={{
          background:
            resolvedBg || 'linear-gradient(135deg, #0071EB 0%, #004CA3 100%)',
        }}
      >
        {name.slice(0, 2).toUpperCase()}
      </div>
    );
  }

  const imgClasses =
    className ??
    (resolvedBg && !isPortrait
      ? 'w-full h-full object-contain p-1.5 drop-shadow-[0_4px_8px_rgba(0,0,0,0.35)]'
      : 'w-full h-full object-cover object-top');

  return (
    <div
      className="w-full h-full flex items-center justify-center overflow-hidden"
      style={resolvedBg ? { background: resolvedBg } : undefined}
    >
      <img
        src={src}
        alt={name}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => {
          setErrored(true);
          onImageError?.();
        }}
        className={imgClasses}
      />
    </div>
  );
}

export function WhoIsWatching({
  profiles,
  heroBackdropUrl = null,
  initialManageMode = false,
  initialEditProfileId = null,
  onSelectProfile,
  onSaveProfile,
  onDeleteProfile,
  onExitEditToCatalog,
}: WhoIsWatchingProps) {
  const [manageMode, setManageMode] = useState(initialManageMode);
  const [editingProfile, setEditingProfile] = useState<Profile | null>(() => {
    if (!initialEditProfileId) return null;
    return profiles.find((p) => p.id === initialEditProfileId) ?? null;
  });
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [pinEnabled, setPinEnabled] = useState(() =>
    isValidProfilePin(
      initialEditProfileId
        ? profiles.find((p) => p.id === initialEditProfileId)?.pin
        : undefined
    )
  );
  const [pinDigits, setPinDigits] = useState<string[]>(['', '', '', '']);
  const [pinFormError, setPinFormError] = useState<string | null>(null);
  const [pendingPinProfile, setPendingPinProfile] = useState<Profile | null>(null);

  const openEditorForExisting = (profile: Profile) => {
    setEditingProfile({
      ...profile,
      favoriteGenres: [...(profile.favoriteGenres ?? [28, 878, 53])],
    });
    const hasPin = isValidProfilePin(profile.pin);
    setPinEnabled(hasPin);
    setPinDigits(hasPin && profile.pin ? profile.pin.split('') : ['', '', '', '']);
    setPinFormError(null);
    setIsCreatingNew(false);
    setSlideDir(1);
    setGalleryOpen(false);
  };

  const openEditorForNew = () => {
    const unusedAvatar =
      ANIMALS_3D_AVATARS.find(
        (opt) => !profiles.some((p) => p.avatarUrl === opt.url)
      ) ?? ANIMALS_3D_AVATARS[0];

    setEditingProfile({
      id: `profile-${Date.now()}`,
      name: '',
      avatarUrl: unusedAvatar.url,
      avatarBg: unusedAvatar.bgColor,
      language: 'Español',
      isKids: false,
      pin: undefined,
      favoriteGenres: [28, 35, 12],
      autoplayNext: true,
      autoplayPreviews: true,
    });
    setPinEnabled(false);
    setPinDigits(['', '', '', '']);
    setPinFormError(null);
    setIsCreatingNew(true);
    setSlideDir(1);
    setGalleryOpen(false);
  };

  const openAvatarGallery = () => {
    setSlideDir(1);
    setGalleryOpen(true);
  };

  const closeAvatarGallery = () => {
    setSlideDir(-1);
    setGalleryOpen(false);
  };

  const handleSelectGalleryAvatar = (avatar: AvatarOption) => {
    setEditingProfile((prev) =>
      prev
        ? {
            ...prev,
            avatarUrl: avatar.url,
            avatarBg: avatar.bgColor,
          }
        : prev
    );
    closeAvatarGallery();
  };

  const handleUseCustomUrl = (url: string) => {
    setEditingProfile((prev) =>
      prev
        ? {
            ...prev,
            avatarUrl: url,
            avatarBg: undefined,
          }
        : prev
    );
    closeAvatarGallery();
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfile) return;

    const joinedPin = pinDigits.join('');
    if (pinEnabled && !isValidProfilePin(joinedPin)) {
      setPinFormError('Ingresa los 4 dígitos numéricos para activar el PIN.');
      return;
    }

    onSaveProfile({
      ...editingProfile,
      name: editingProfile.name.trim() || 'Nuevo perfil',
      pin: pinEnabled ? joinedPin : undefined,
      favoriteGenres:
        editingProfile.favoriteGenres.length > 0
          ? editingProfile.favoriteGenres
          : editingProfile.isKids
            ? [16, 10751]
            : [28, 18, 35],
    });
    setEditingProfile(null);
    setIsCreatingNew(false);
    setGalleryOpen(false);
    setPinFormError(null);
  };

  const handleDeleteCurrent = () => {
    if (!editingProfile || profiles.length <= 1 || isCreatingNew) return;
    onDeleteProfile(editingProfile.id);
    setEditingProfile(null);
    setGalleryOpen(false);
  };

  const canDelete = !isCreatingNew && profiles.length > 1;
  const isGalleryScreen = Boolean(editingProfile && galleryOpen);

  return (
    <div className="relative min-h-screen bg-[#141414] text-white flex flex-col overflow-x-hidden">
      {/* Cinematic Blurred Trending #1 Backdrop */}
      {heroBackdropUrl && !editingProfile && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
        >
          <img
            src={heroBackdropUrl}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover blur-xl scale-105 opacity-30"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, rgba(20,20,20,0.42) 0%, rgba(20,20,20,0.88) 58%, #141414 95%)',
            }}
          />
        </div>
      )}

      {/* Top Bar Brand */}
      <header className="relative z-10 h-[68px] px-[4%] flex items-center justify-between shrink-0">
        <CinefluxLogo className="h-[26px] md:h-[30px] w-auto" />
        {onExitEditToCatalog && !editingProfile && (
          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.94 }}
            onClick={onExitEditToCatalog}
            className="text-sm text-[#B3B3B3] hover:text-white cursor-pointer transition-colors"
          >
            Volver al catálogo
          </motion.button>
        )}
      </header>

      {/* Main Content */}
      <main
        className={`relative z-10 flex-1 flex justify-center px-6 ${
          isGalleryScreen ? 'items-start py-2' : 'items-center py-8'
        }`}
      >
        <AnimatePresence mode="wait" custom={slideDir}>
          {editingProfile && galleryOpen ? (
            <motion.div
              key={`avatar-gallery-${editingProfile.id}`}
              custom={slideDir}
              variants={SCREEN_SLIDE_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="w-full"
            >
              <AvatarGalleryScreen
                profile={editingProfile}
                onBack={closeAvatarGallery}
                onSelectAvatar={handleSelectGalleryAvatar}
                onUseCustomUrl={handleUseCustomUrl}
              />
            </motion.div>
          ) : editingProfile ? (
            <motion.div
              key={`edit-profile-${editingProfile.id}`}
              custom={slideDir}
              variants={SCREEN_SLIDE_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-[780px]"
            >
              <h1 className="text-[32px] md:text-[46px] font-normal text-white pb-3 border-b border-white/15 mb-6">
                {isCreatingNew ? 'Agregar perfil' : 'Editar perfil'}
              </h1>

              <form onSubmit={handleSaveEditor} className="space-y-6">
                <div className="flex flex-col sm:flex-row gap-6 pb-6 border-b border-white/15">
                  {/* Left: Large Avatar + Pencil Button + Explorar galería de avatares */}
                  <div className="shrink-0 flex flex-col items-start">
                    <div className="relative w-[124px] h-[124px] md:w-[144px] md:h-[144px] rounded-[4px] overflow-hidden bg-[#222222] shadow-lg">
                      <ProfileAvatarImg
                        src={editingProfile.avatarUrl}
                        name={editingProfile.name || 'Perfil'}
                        bgColor={editingProfile.avatarBg}
                      />
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.9 }}
                        onClick={openAvatarGallery}
                        aria-label="Cambiar avatar"
                        title="Elegir avatar"
                        className="absolute bottom-2 left-2 w-8 h-8 rounded-full bg-black/80 hover:bg-black border border-white/80 text-white flex items-center justify-center cursor-pointer transition-colors shadow-md"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </motion.button>
                    </div>
                    <button
                      type="button"
                      onClick={openAvatarGallery}
                      className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#CCCCCC] hover:text-white hover:underline cursor-pointer transition-colors"
                    >
                      <Images className="w-3.5 h-3.5 text-[#E5E5E5]" />
                      <span>Explorar galería de avatares</span>
                    </button>
                  </div>

                  {/* Right: Name, Language, Kids Mode, Favorite Genres, Autoplay */}
                  <div className="flex-1 space-y-5 min-w-0">
                    <div>
                      <label htmlFor="profile-name-input" className="sr-only">
                        Nombre del perfil
                      </label>
                      <input
                        id="profile-name-input"
                        type="text"
                        maxLength={24}
                        required
                        value={editingProfile.name}
                        onChange={(e) =>
                          setEditingProfile((prev) =>
                            prev ? { ...prev, name: e.target.value } : prev
                          )
                        }
                        placeholder="Nombre"
                        className="w-full bg-[#666666]/40 border border-transparent focus:border-white px-3.5 py-2 text-[16px] text-white placeholder-[#B3B3B3] focus:outline-none rounded-[2px]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-6">
                      <div>
                        <label
                          htmlFor="profile-lang-select"
                          className="block text-[13px] text-[#B3B3B3] mb-1.5"
                        >
                          Idioma:
                        </label>
                        <select
                          id="profile-lang-select"
                          value={editingProfile.language}
                          onChange={(e) =>
                            setEditingProfile((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    language: e.target.value as ProfileLanguage,
                                  }
                                : prev
                            )
                          }
                          className="bg-black border border-white/60 text-white text-[14px] px-3 py-1.5 rounded-[2px] focus:outline-none focus:border-white cursor-pointer"
                        >
                          <option value="Español">Español</option>
                          <option value="English">English</option>
                          <option value="Português">Português</option>
                        </select>
                      </div>

                      {/* Kids Profile Toggle */}
                      <div className="pt-4">
                        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={editingProfile.isKids}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setEditingProfile((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      isKids: checked,
                                      favoriteGenres: checked
                                        ? [16, 10751]
                                        : prev.favoriteGenres,
                                    }
                                  : prev
                              );
                            }}
                            className="w-5 h-5 accent-[#E50914] cursor-pointer rounded-none"
                          />
                          <span className="text-[15px] text-white font-medium">
                            ¿Perfil para Niños?
                          </span>
                          <span className="px-1.5 py-0.5 text-[10px] font-black tracking-wider bg-gradient-to-r from-[#00A8E8] to-[#0071EB] text-white rounded-[2px]">
                            NIÑOS
                          </span>
                        </label>
                      </div>
                    </div>

                    {/* Favorite Genres Chip Selector (up to 3) */}
                    <div className="pt-3 border-t border-white/10">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[13px] text-[#B3B3B3]">
                          Géneros favoritos (elige hasta 3 para personalizar tu inicio):
                        </span>
                        <span className="text-[12px] font-semibold text-white tabular-nums">
                          {editingProfile.favoriteGenres.length}/3
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {AVAILABLE_FAVORITE_GENRES.map((genre) => {
                          const isSelected =
                            editingProfile.favoriteGenres.includes(genre.id);
                          return (
                            <button
                              key={genre.id}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() =>
                                setEditingProfile((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        favoriteGenres: toggleFavoriteGenre(
                                          prev.favoriteGenres,
                                          genre.id,
                                          3
                                        ),
                                      }
                                    : prev
                                )
                              }
                              className={`px-3 py-1.5 text-[12px] font-medium rounded-[3px] border cursor-pointer transition-colors duration-150 whitespace-nowrap ${
                                isSelected
                                  ? 'bg-[#E50914] border-[#E50914] text-white shadow-sm'
                                  : 'bg-[#222222] border-white/20 text-[#CCCCCC] hover:border-white/60 hover:text-white'
                              }`}
                            >
                              {genre.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Autoplay Checkboxes */}
                    <div className="pt-3 border-t border-white/10 space-y-2">
                      <p className="text-[13px] text-[#B3B3B3]">
                        Controles de reproducción automática:
                      </p>
                      <label className="flex items-center gap-2.5 cursor-pointer text-[13px] text-[#E5E5E5] select-none">
                        <input
                          type="checkbox"
                          checked={editingProfile.autoplayNext}
                          onChange={(e) =>
                            setEditingProfile((prev) =>
                              prev
                                ? { ...prev, autoplayNext: e.target.checked }
                                : prev
                            )
                          }
                          className="w-4 h-4 accent-[#E50914] cursor-pointer"
                        />
                        <span>
                          Reproducción automática del siguiente episodio en una serie.
                        </span>
                      </label>
                      <label className="flex items-center gap-2.5 cursor-pointer text-[13px] text-[#E5E5E5] select-none">
                        <input
                          type="checkbox"
                          checked={editingProfile.autoplayPreviews}
                          onChange={(e) =>
                            setEditingProfile((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    autoplayPreviews: e.target.checked,
                                  }
                                : prev
                            )
                          }
                          className="w-4 h-4 accent-[#E50914] cursor-pointer"
                        />
                        <span>
                          Vista previa automática de tráilers al explorar el catálogo.
                        </span>
                      </label>
                    </div>

                    {/* 4-Digit PIN Lock (Parental Control) */}
                    <div className="pt-3 border-t border-white/10 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2.5 cursor-pointer text-[13px] text-[#E5E5E5] select-none">
                          <input
                            type="checkbox"
                            checked={pinEnabled}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setPinEnabled(checked);
                              setPinFormError(null);
                              if (!checked) {
                                setPinDigits(['', '', '', '']);
                              }
                            }}
                            className="w-4 h-4 accent-[#E50914] cursor-pointer"
                          />
                          <ShieldCheck className="w-4 h-4 text-[#B3B3B3]" />
                          <span className="font-medium text-white">
                            Bloqueo de perfil (PIN)
                          </span>
                        </label>
                      </div>

                      {pinEnabled && (
                        <div className="pl-6 space-y-2">
                          <p className="text-[12px] text-[#A3A3A3]">
                            Define un PIN de 4 dígitos para proteger este perfil:
                          </p>
                          <div className="flex items-center gap-2.5">
                            {pinDigits.map((digit, idx) => (
                              <input
                                key={idx}
                                type="password"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                maxLength={1}
                                aria-label={`Dígito ${idx + 1} del PIN de bloqueo`}
                                value={digit}
                                onChange={(e) => {
                                  const clean = e.target.value
                                    .replace(/\D/g, '')
                                    .slice(-1);
                                  const next = [...pinDigits];
                                  next[idx] = clean;
                                  setPinDigits(next);
                                  setPinFormError(null);
                                  if (clean && idx < 3) {
                                    const nextInput = e.currentTarget
                                      .nextElementSibling as HTMLInputElement | null;
                                    nextInput?.focus();
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (
                                    e.key === 'Backspace' &&
                                    !pinDigits[idx] &&
                                    idx > 0
                                  ) {
                                    const prevInput = e.currentTarget
                                      .previousElementSibling as HTMLInputElement | null;
                                    prevInput?.focus();
                                  }
                                }}
                                className="w-11 h-11 text-center text-lg font-bold bg-[#242424] border border-white/30 focus:border-white rounded-[4px] text-white focus:outline-none"
                              />
                            ))}
                          </div>
                          {pinFormError && (
                            <p className="text-[12px] font-medium text-[#E50914]">
                              {pinFormError}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bottom Actions */}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="submit"
                    className="bg-white hover:bg-[#E50914] text-black hover:text-white font-bold text-[15px] px-7 py-2 cursor-pointer transition-colors duration-150"
                  >
                    Guardar
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingProfile(null);
                      setIsCreatingNew(false);
                      setGalleryOpen(false);
                    }}
                    className="border border-[#808080] hover:border-white text-[#808080] hover:text-white font-medium text-[15px] px-6 py-2 cursor-pointer transition-colors duration-150"
                  >
                    Cancelar
                  </button>

                  {!isCreatingNew && (
                    <button
                      type="button"
                      disabled={!canDelete}
                      onClick={handleDeleteCurrent}
                      className={`ml-auto inline-flex items-center gap-1.5 border text-[14px] px-5 py-2 transition-colors duration-150 ${
                        canDelete
                          ? 'border-[#808080] text-[#808080] hover:border-[#E50914] hover:text-[#E50914] cursor-pointer'
                          : 'border-[#333333] text-[#4D4D4D] cursor-not-allowed'
                      }`}
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Eliminar perfil</span>
                    </button>
                  )}
                </div>
              </form>
            </motion.div>
          ) : (
            <motion.div
              key={manageMode ? 'manage-profiles' : 'who-is-watching'}
              initial={{ opacity: 0, y: 18, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.99 }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-[960px] flex flex-col items-center text-center"
            >
              <h1
                className="font-normal text-white mb-8 md:mb-10 tracking-[-0.01em]"
                style={{ fontSize: 'clamp(2rem, 3.5vw, 3.5rem)' }}
              >
                {manageMode
                  ? 'Administrar perfiles:'
                  : '¿Quién está viendo ahora?'}
              </h1>

              {/* Profiles Row */}
              <div className="flex flex-wrap items-start justify-center gap-5 sm:gap-7 md:gap-8 mb-12">
                {profiles.map((profile, idx) => {
                  const glowColor =
                    resolveAvatarBgColor(profile.avatarUrl, profile.avatarBg) ||
                    'rgba(229, 9, 20, 0.55)';
                  return (
                    <motion.button
                      key={profile.id}
                      type="button"
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      whileHover={{ scale: 1.04 }}
                      whileTap={{ scale: 0.95 }}
                      transition={{
                        duration: 0.28,
                        delay: idx * 0.03,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      onClick={() => {
                        if (manageMode) {
                          openEditorForExisting(profile);
                        } else if (isValidProfilePin(profile.pin)) {
                          setPendingPinProfile(profile);
                        } else {
                          onSelectProfile(profile.id);
                        }
                      }}
                      className="group relative flex flex-col items-center gap-2.5 cursor-pointer focus:outline-none"
                    >
                      {/* Colored Radial Glow Matching Avatar on Hover */}
                      <div
                        aria-hidden="true"
                        className="absolute -inset-3 rounded-[16px] blur-2xl opacity-0 group-hover:opacity-65 group-focus-visible:opacity-65 transition-opacity duration-300 pointer-events-none"
                        style={{ background: glowColor }}
                      />

                      <div className="relative w-[130px] h-[130px] md:w-[156px] md:h-[156px] rounded-[8px] overflow-hidden ring-2 ring-white/10 group-hover:ring-white group-focus-visible:ring-white transition-all duration-200 bg-[#222222] shadow-[0_18px_40px_rgba(0,0,0,0.75)] will-change-transform">
                        <ProfileAvatarImg
                          src={profile.avatarUrl}
                          name={profile.name}
                          bgColor={profile.avatarBg}
                        />

                        {profile.isKids && !manageMode && (
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 text-[9px] font-black tracking-wider bg-gradient-to-r from-[#00A8E8] to-[#0071EB] text-white rounded-[2px] shadow">
                            NIÑOS
                          </span>
                        )}

                        <AnimatePresence>
                          {manageMode && (
                            <motion.div
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.16 }}
                              className="absolute inset-0 bg-black/55 flex items-center justify-center"
                            >
                              <motion.div
                                initial={{ scale: 0.5, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.5, opacity: 0 }}
                                transition={{
                                  type: 'spring',
                                  stiffness: 360,
                                  damping: 22,
                                }}
                                className="w-11 h-11 rounded-full border-2 border-white flex items-center justify-center text-white bg-black/40"
                              >
                                <Pencil className="w-5 h-5" />
                              </motion.div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>

                      <div className="relative flex flex-col items-center gap-1">
                        <span className="text-[15px] md:text-[18px] text-[#A3A3A3] group-hover:text-white group-focus-visible:text-white transition-colors duration-150 max-w-[150px] truncate">
                          {profile.name}
                        </span>
                        {isValidProfilePin(profile.pin) && !manageMode && (
                          <Lock
                            aria-label="Perfil protegido con PIN"
                            className="w-4 h-4 text-[#808080] group-hover:text-white/80 transition-colors"
                          />
                        )}
                      </div>
                    </motion.button>
                  );
                })}

                {/* "+ Agregar perfil" in Manage Mode when < 5 */}
                {manageMode && profiles.length < MAX_PROFILES && (
                  <motion.button
                    type="button"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.95 }}
                    transition={{
                      duration: 0.25,
                      delay: profiles.length * 0.03,
                    }}
                    onClick={openEditorForNew}
                    className="group flex flex-col items-center gap-2.5 cursor-pointer focus:outline-none"
                  >
                    <div className="w-[130px] h-[130px] md:w-[156px] md:h-[156px] rounded-[8px] ring-2 ring-white/10 group-hover:ring-white group-hover:bg-[#E5E5E5] bg-black/30 backdrop-blur-xs flex items-center justify-center transition-all duration-200">
                      <div className="w-16 h-16 rounded-full bg-[#808080]/30 group-hover:bg-transparent flex items-center justify-center text-[#808080] group-hover:text-[#141414] transition-colors">
                        <Plus className="w-12 h-12" />
                      </div>
                    </div>
                    <span className="text-[15px] md:text-[18px] text-[#808080] group-hover:text-white transition-colors">
                      Agregar perfil
                    </span>
                  </motion.button>
                )}
              </div>

              {/* Bottom Toggle Button */}
              {manageMode ? (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.94 }}
                  onClick={() => {
                    if (onExitEditToCatalog) {
                      onExitEditToCatalog();
                    } else {
                      setManageMode(false);
                    }
                  }}
                  className="bg-white hover:bg-[#E50914] text-black hover:text-white font-bold text-[16px] tracking-[0.06em] px-8 py-2 rounded-[6px] cursor-pointer transition-colors duration-150"
                >
                  Listo
                </motion.button>
              ) : (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.94 }}
                  onClick={() => setManageMode(true)}
                  className="border border-[#808080] hover:border-white bg-black/30 backdrop-blur-xs text-[#B3B3B3] hover:text-white text-[15px] md:text-[17px] tracking-[0.08em] px-7 py-2 rounded-[6px] cursor-pointer transition-colors duration-150"
                >
                  Administrar perfiles
                </motion.button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <AnimatePresence>
        {pendingPinProfile && (
          <ProfilePinModal
            profile={pendingPinProfile}
            onSuccess={() => {
              const targetId = pendingPinProfile.id;
              setPendingPinProfile(null);
              onSelectProfile(targetId);
            }}
            onCancel={() => setPendingPinProfile(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
