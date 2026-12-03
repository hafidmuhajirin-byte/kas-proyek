"use client";

import { useEffect, useRef, useState } from "react";

export function SiteVideoPlayer({
  src,
  className = "aspect-video w-full bg-black",
}: {
  src: string;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setLoaded(false);
  }, [src]);

  useEffect(() => {
    if (!loaded) return;
    const video = videoRef.current;
    if (!video) return;
    void video.play().catch(() => {
      // Autoplay after click may still fail on some browsers; controls remain usable.
    });
  }, [loaded]);

  if (!loaded) {
    return (
      <div className={`relative ${className}`}>
        <button
          type="button"
          onClick={() => setLoaded(true)}
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black text-white"
          aria-label="Putar video"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-12 w-12 fill-current opacity-90"
            aria-hidden
          >
            <path d="M8 5v14l11-7z" />
          </svg>
          <span className="text-sm opacity-80">Putar</span>
        </button>
      </div>
    );
  }

  return (
    <video
      ref={videoRef}
      src={src}
      controls
      playsInline
      preload="none"
      className={className}
    />
  );
}
