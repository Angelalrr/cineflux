import React, { useId } from 'react';

export function CinefluxLogo({ className = 'h-6 w-auto' }: { className?: string }) {
  const maskId = useId();
  return (
    <svg
      viewBox="0 0 184 44"
      className={className}
      fill="#E50914"
      aria-label="CINEFLUX"
      role="img"
    >
      <defs>
        <mask id={maskId}>
          <rect x="0" y="0" width="184" height="44" fill="#FFFFFF" />
          {/* Classic streaming bottom concave arch */}
          <path d="M -4 44 Q 92 31 188 44 L 188 48 L -4 48 Z" fill="#000000" />
        </mask>
      </defs>
      <text
        x="92"
        y="39"
        textAnchor="middle"
        fill="#E50914"
        mask={`url(#${maskId})`}
        style={{
          fontFamily: "'Bebas Neue', 'Oswald', 'Impact', 'Arial Narrow', sans-serif",
          fontWeight: 700,
          fontSize: '46px',
          letterSpacing: '0.03em',
        }}
      >
        CINEFLUX
      </text>
    </svg>
  );
}

export function CinefluxCMark({ className = 'w-4 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 44" className={className} aria-hidden="true">
      <path
        d="M27 9.5C24.1 6.7 20.3 5.2 16 5.2C8.3 5.2 2.5 11.4 2.5 22C2.5 32.6 8.3 38.8 16 38.8C20.4 38.8 24.2 37.2 27.1 34.4L22.5 28.6C20.7 30.4 18.6 31.3 16.2 31.3C12.1 31.3 9.8 28 9.8 22C9.8 16 12.1 12.7 16.2 12.7C18.5 12.7 20.6 13.6 22.4 15.3L27 9.5Z"
        fill="#B20710"
        transform="translate(1.5, 1.5)"
      />
      <path
        d="M27 9.5C24.1 6.7 20.3 5.2 16 5.2C8.3 5.2 2.5 11.4 2.5 22C2.5 32.6 8.3 38.8 16 38.8C20.4 38.8 24.2 37.2 27.1 34.4L22.5 28.6C20.7 30.4 18.6 31.3 16.2 31.3C12.1 31.3 9.8 28 9.8 22C9.8 16 12.1 12.7 16.2 12.7C18.5 12.7 20.6 13.6 22.4 15.3L27 9.5Z"
        fill="#E50914"
      />
    </svg>
  );
}

// Keep backward-compatible aliases for any internal references
export const NetflixLogo = CinefluxLogo;
export const NetflixNMark = CinefluxCMark;

export function Top10NumberSvg({ rank }: { rank: number }) {
  const isDoubleDigit = rank >= 10;
  return (
    <svg
      viewBox={isDoubleDigit ? '0 0 185 180' : '0 0 130 180'}
      className="h-full w-auto shrink-0 select-none pointer-events-none"
      aria-hidden="true"
    >
      <text
        x={isDoubleDigit ? '92' : '68'}
        y="162"
        textAnchor="middle"
        fill="#000000"
        stroke="#595959"
        strokeWidth="4.5"
        strokeLinejoin="round"
        style={{
          fontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif",
          fontWeight: 900,
          fontSize: '185px',
          letterSpacing: isDoubleDigit ? '-14px' : '-4px',
        }}
      >
        {rank}
      </text>
    </svg>
  );
}
