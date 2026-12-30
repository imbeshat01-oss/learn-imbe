import React from 'react';

interface ImbeLoaderProps {
  label?: string;
  fullscreen?: boolean;
  compact?: boolean;
}

/** Minimalist Linear/Apple-inspired "Loading IMBE" wordmark shimmer & hairline track. */
export function ImbeLoader({
  label = 'Loading IMBE',
  fullscreen = false,
  compact = false
}: ImbeLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={
        fullscreen
          ? 'min-h-screen bg-void flex flex-col items-center justify-center p-xl relative overflow-hidden imbe-enter'
          : 'rounded-hero glass-elevated px-2xl py-xl flex flex-col items-center justify-center gap-md relative overflow-hidden imbe-enter'
      }
    >
      {fullscreen && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute w-72 h-72 rounded-pill bg-electric-blue/15 blur-3xl imbe-aurora-float"
        />
      )}

      <div className="relative flex flex-col items-center gap-md select-none">
        {/* Crisp centered geometric IMBE wordmark with letter-clipped specular light sweep */}
        <svg
          className={compact ? 'w-[126px] h-[34px]' : 'w-[156px] h-[42px]'}
          viewBox="0 0 142 40"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="imbeWordGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#6CE0FF" />
              <stop offset="55%" stopColor="#43D9FF" />
              <stop offset="100%" stopColor="#286BFF" />
            </linearGradient>
            <linearGradient id="imbeSweepGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(255,255,255,0)" />
              <stop offset="50%" stopColor="rgba(255,255,255,0.88)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0)" />
            </linearGradient>
            <clipPath id="imbeLettersClip">
              <rect x="10" y="7" width="6.5" height="26" rx="3.25" />
              <path d="M28 33V16.5C28 11.25 32.1 7.2 37.2 7.2C40.7 7.2 43.7 9 45.2 11.8C46.7 9 49.7 7.2 53.2 7.2C58.3 7.2 62.4 11.25 62.4 16.5V33H56V16.8C56 14.3 54.1 12.6 51.8 12.6C49.5 12.6 47.9 14.3 47.9 16.8V33H42.5V16.8C42.5 14.3 40.9 12.6 38.6 12.6C36.3 12.6 34.4 14.3 34.4 16.8V33H28Z" />
              <path d="M72.5 7.5H88.2C93.8 7.5 97.6 10.7 97.6 15.1C97.6 17.8 96.1 19.8 93.7 20.8C96.7 21.8 98.5 24.2 98.5 27.3C98.5 31.8 94.5 33 88.6 33H72.5V7.5ZM78.8 12.6V18.3H87.3C90 18.3 91.5 17.1 91.5 15.4C91.5 13.7 90 12.6 87.3 12.6H78.8ZM78.8 23.1V28.1H88C90.8 28.1 92.3 26.9 92.3 25.6C92.3 24.1 90.8 23.1 88 23.1H78.8Z" />
              <path d="M126.5 7.5C129.6 7.5 131.5 8.8 131.5 10.3C131.5 11.8 129.6 12.9 126.5 12.9H116.5C113.5 12.9 111.7 14.7 111.5 17.6H126.5C129.2 17.6 130.9 18.8 130.9 20.2C130.9 21.7 129.2 22.8 126.5 22.8H111.5C111.8 25.8 113.7 27.6 116.7 27.6H126.5C129.6 27.6 131.5 28.7 131.5 30.3C131.5 31.9 129.6 33 126.5 33H116.2C109 33 105 28.3 105 20.2C105 12.2 109 7.5 116.2 7.5H126.5Z" />
            </clipPath>
          </defs>

          <g clipPath="url(#imbeLettersClip)">
            <rect x="0" y="0" width="142" height="40" fill="url(#imbeWordGrad)" />
            <rect
              x="0"
              y="-6"
              width="48"
              height="52"
              transform="skewX(-16)"
              fill="url(#imbeSweepGrad)"
              className="imbe-wordmark-sweep"
            />
          </g>
        </svg>

        {/* Hairline optical light track */}
        <div className={`${compact ? 'w-32' : 'w-40'} h-[2px] rounded-pill bg-white/[0.08] overflow-hidden relative`}>
          <div className="absolute inset-y-0 left-0 w-1/2 rounded-pill bg-gradient-to-r from-transparent via-cyan to-electric-blue imbe-track-glide" />
        </div>

        <span className="font-label text-label-md tracking-[0.06em] text-secondary-text imbe-soft-pulse">
          {label}
        </span>
      </div>
    </div>
  );
}
