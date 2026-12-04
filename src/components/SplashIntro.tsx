import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { CinefluxCMark } from './NetflixBrand';

interface SplashIntroProps {
  onDismiss: () => void;
}

export function SplashIntro({ onDismiss }: SplashIntroProps) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 800);
    return () => window.clearTimeout(timer);
  }, [onDismiss]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      onClick={onDismiss}
      role="status"
      aria-label="Cargando CINEFLUX"
      className="fixed inset-0 z-[100] bg-black flex items-center justify-center cursor-pointer select-none"
    >
      <motion.div
        initial={{ scale: 0.82, opacity: 0 }}
        animate={{
          scale: [0.82, 1.08, 1],
          opacity: [0, 1, 1],
        }}
        transition={{
          duration: 0.65,
          ease: [0.22, 1, 0.36, 1],
        }}
        className="flex flex-col items-center gap-4"
      >
        <div className="relative flex items-center justify-center">
          <CinefluxCMark className="w-16 h-22 drop-shadow-[0_0_28px_rgba(229,9,20,0.45)]" />
        </div>
      </motion.div>
    </motion.div>
  );
}
