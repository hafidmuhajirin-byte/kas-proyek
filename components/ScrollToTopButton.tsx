"use client";

import { useEffect, useState } from "react";

const SCROLL_THRESHOLD = 280;

export function ScrollToTopButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > SCROLL_THRESHOLD);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      aria-label="Kembali ke atas"
      title="Kembali ke atas"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      className="fixed right-4 z-[35] flex h-11 w-11 items-center justify-center rounded-full border border-[var(--line-soft)] bg-[#fffcf7]/95 text-lg font-semibold text-[var(--accent)] shadow-md backdrop-blur transition hover:border-[var(--accent)]/30 hover:bg-white print:hidden bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] lg:right-6 lg:bottom-20"
    >
      ↑
    </button>
  );
}
