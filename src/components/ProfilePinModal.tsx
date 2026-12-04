import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Lock, X } from 'lucide-react';
import type { Profile } from '../types/profile';
import { verifyProfilePin } from '../utils/profileHelpers';
import { ProfileAvatarImg } from './WhoIsWatching';

interface ProfilePinModalProps {
  profile: Profile;
  onSuccess: () => void;
  onCancel: () => void;
}

export function ProfilePinModal({
  profile,
  onSuccess,
  onCancel,
}: ProfilePinModalProps) {
  const [digits, setDigits] = useState<string[]>(['', '', '', '']);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRefs.current[0]?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [profile.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const validateDigits = (nextDigits: string[]) => {
    const joined = nextDigits.join('');
    if (joined.length !== 4) return;

    if (verifyProfilePin(profile, joined)) {
      setErrorMsg(null);
      onSuccess();
    } else {
      setErrorMsg('PIN incorrecto. Inténtalo de nuevo.');
      setShakeKey((k) => k + 1);
      setDigits(['', '', '', '']);
      window.setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 40);
    }
  };

  const handleDigitChange = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[index] = clean;
    setDigits(next);
    setErrorMsg(null);

    if (clean && index < 3) {
      inputRefs.current[index + 1]?.focus();
    }

    if (clean && index === 3) {
      validateDigits(next);
    } else if (next.every((d) => d.length === 1)) {
      validateDigits(next);
    }
  };

  const handleKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      const next = [...digits];
      next[index - 1] = '';
      setDigits(next);
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`Bloqueo de perfil para ${profile.name}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onCancel}
      className="fixed inset-0 z-[160] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[420px] bg-[#181818] border border-white/15 rounded-[6px] p-7 sm:p-8 text-center shadow-[0_24px_64px_rgba(0,0,0,0.95)]"
      >
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancelar ingreso de PIN"
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-[#B3B3B3] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="mx-auto w-16 h-16 rounded-[4px] overflow-hidden bg-[#222222] mb-4 shadow-md">
          <ProfileAvatarImg
            src={profile.avatarUrl}
            name={profile.name}
            bgColor={profile.avatarBg}
          />
        </div>

        <div className="inline-flex items-center justify-center gap-1.5 text-xs uppercase tracking-[0.16em] text-[#B3B3B3] mb-1.5">
          <Lock className="w-3.5 h-3.5 text-[#E50914]" />
          <span>Perfil protegido</span>
        </div>

        <h2 className="text-[20px] sm:text-[22px] font-bold text-white mb-2">
          Ingresa tu PIN para {profile.name}
        </h2>
        <p className="text-[13px] text-[#A3A3A3] mb-6">
          Introduce los 4 dígitos de seguridad para acceder a este perfil.
        </p>

        <motion.div
          key={shakeKey}
          animate={
            shakeKey > 0
              ? { x: [0, -10, 10, -8, 8, -4, 4, 0] }
              : { x: 0 }
          }
          transition={{ duration: 0.38 }}
          className="flex items-center justify-center gap-3 mb-4"
        >
          {digits.map((val, idx) => (
            <input
              key={idx}
              ref={(el) => {
                inputRefs.current[idx] = el;
              }}
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={1}
              autoComplete="one-time-code"
              aria-label={`Dígito ${idx + 1} del PIN`}
              value={val}
              onChange={(e) => handleDigitChange(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              className={`w-13 h-14 text-center text-2xl font-bold rounded-[4px] bg-[#242424] text-white border-2 focus:outline-none transition-colors ${
                errorMsg
                  ? 'border-[#E50914] shadow-[0_0_12px_rgba(229,9,20,0.45)]'
                  : 'border-white/25 focus:border-white'
              }`}
            />
          ))}
        </motion.div>

        {errorMsg && (
          <p
            role="alert"
            className="text-[13px] font-semibold text-[#E50914] mb-4"
          >
            {errorMsg}
          </p>
        )}

        <button
          type="button"
          onClick={onCancel}
          className="mt-2 inline-flex items-center justify-center border border-[#808080] hover:border-white text-[#CCCCCC] hover:text-white text-[14px] font-medium px-6 py-2 rounded-[4px] cursor-pointer transition-colors"
        >
          Cancelar
        </button>
      </motion.div>
    </motion.div>
  );
}
