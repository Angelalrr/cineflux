import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { CinefluxCMark } from './NetflixBrand';

interface ProfileSwitchIntroProps {
  onFinish: () => void;
}

const LIGHT_RAYS = [
  { left: '42%', color: 'from-[#E50914]/0 via-[#E50914]/45 to-[#E50914]/0', delay: 0.05, width: 'w-3' },
  { left: '46%', color: 'from-[#F59E0B]/0 via-[#F59E0B]/35 to-[#F59E0B]/0', delay: 0.12, width: 'w-2' },
  { left: '50%', color: 'from-[#E50914]/0 via-[#E50914]/60 to-[#E50914]/0', delay: 0.02, width: 'w-5' },
  { left: '54%', color: 'from-[#00A8E8]/0 via-[#00A8E8]/35 to-[#00A8E8]/0', delay: 0.14, width: 'w-2' },
  { left: '58%', color: 'from-[#A855F7]/0 via-[#A855F7]/35 to-[#A855F7]/0', delay: 0.08, width: 'w-3' },
];

export function ProfileSwitchIntro({ onFinish }: ProfileSwitchIntroProps) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onFinish();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [onFinish]);

  return (
    <motion.div
      role="status"
      aria-label="Entrando al perfil de CINEFLUX"
      initial={{ opacity: 1 }}
      animate={{ opacity: [1, 1, 0] }}
      transition={{ duration: 0.9, times: [0, 0.78, 1], ease: 'easeInOut' }}
      className="fixed inset-0 z-[150] bg-[#000000] flex items-center justify-center overflow-hidden pointer-events-none select-none"
    >
      {/* Vertical multicolor light rays */}
      <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
        {LIGHT_RAYS.map((ray, idx) => (
          <motion.div
            key={idx}
            initial={{ opacity: 0, scaleY: 0.25 }}
            animate={{ opacity: [0, 0.9, 0.2], scaleY: [0.3, 1.4, 1.9] }}
            transition={{
              duration: 0.85,
              delay: ray.delay,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{ left: ray.left }}
            className={`absolute top-0 bottom-0 ${ray.width} bg-gradient-to-b ${ray.color} blur-xl`}
          />
        ))}
      </div>

      {/* Centered glowing red C zooming toward camera */}
      <motion.div
        initial={{ scale: 0.72, opacity: 0 }}
        animate={{
          scale: [0.72, 1.12, 3.4],
          opacity: [0, 1, 0],
        }}
        transition={{
          duration: 0.9,
          times: [0, 0.42, 1],
          ease: [0.22, 1, 0.36, 1],
        }}
        className="relative z-10 flex items-center justify-center"
      >
        <CinefluxCMark className="w-24 h-32 sm:w-28 sm:h-38 drop-shadow-[0_0_38px_rgba(229,9,20,0.85)]" />
      </motion.div>
    </motion.div>
  );
}
