import React, { useCallback, useEffect, useRef, useState } from 'react';

/** Return false when Android native splash already handles cold launch or reduced-motion is set. */
export function shouldShowWebStartupSplash(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.userAgent.includes('LearnImbeNativeSplash')) {
    return false;
  }
  if (window.location.hostname === 'learnimbe.local') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  return true;
}

export function StartupSplash({ onFinish }: { onFinish: () => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dismissedRef = useRef(false);
  const [fadingOut, setFadingOut] = useState(false);

  const dismiss = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    try {
      videoRef.current?.pause();
    } catch {
      // ignore pause errors during teardown
    }
    setFadingOut(true);
    window.setTimeout(onFinish, 320);
  }, [onFinish]);

  useEffect(() => {
    const failsafe = window.setTimeout(dismiss, 3500);
    const vid = videoRef.current;
    if (vid) {
      vid.muted = true;
      void vid.play().catch(() => {
        dismiss();
      });
    }
    return () => {
      window.clearTimeout(failsafe);
    };
  }, [dismiss]);

  return (
    <div
      role="presentation"
      aria-label="Learn Imbe startup animation"
      className={`fixed inset-0 z-[100] bg-[#02091E] flex items-center justify-center transition-opacity duration-300 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <video
        ref={videoRef}
        src="/media/startup-intro.mp4"
        muted
        autoPlay
        playsInline
        preload="auto"
        onEnded={dismiss}
        onError={dismiss}
        className="w-full h-full sm:w-auto sm:h-[90vh] sm:max-h-[900px] sm:rounded-hero object-cover sm:object-contain pointer-events-none select-none shadow-[0_24px_64px_rgba(0,0,0,0.65)]"
        style={{
          WebkitMaskImage:
            'radial-gradient(ellipse 92% 94% at 50% 50%, black 72%, transparent 100%)',
          maskImage:
            'radial-gradient(ellipse 92% 94% at 50% 50%, black 72%, transparent 100%)'
        }}
      />

      <button
        type="button"
        onClick={dismiss}
        className="fixed bottom-6 right-6 px-lg py-xs rounded-pill glass-primary font-label text-label-md text-primary-text hover:bg-white/[0.14]"
      >
        Skip
      </button>
    </div>
  );
}
