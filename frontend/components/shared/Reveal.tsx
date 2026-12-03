"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

type Variant = "up" | "fade" | "scale";

// ONE observer shared by every <Reveal> on the page (cheaper than one each)
const callbacks = new WeakMap<Element, () => void>();
let sharedObserver: IntersectionObserver | null = null;

function getObserver() {
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          sharedObserver?.unobserve(entry.target);
          callbacks.get(entry.target)?.();
          callbacks.delete(entry.target);
        }
      },
      { rootMargin: "0px 0px -15% 0px" }
    );
  }
  return sharedObserver;
}

// ONE shared entrance animation for whole SECTIONS (never for every card).
// - Already on screen when the page opens -> not animated (no flash).
// - Below the fold -> fades in and rises when you reach it.
// - Nothing happens for people who asked for reduced motion.
export default function Reveal({
  children,
  className,
  variant = "up",
  delay = 100,
}: {
  children: React.ReactNode;
  className?: string;
  variant?: Variant;
  delay?: number; // ms, to stagger neighbouring sections
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!("IntersectionObserver" in window)) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.85) return;

    el.dataset.reveal = "hidden";
    const observer = getObserver();
    callbacks.set(el, () => {
      el.dataset.reveal = "shown";
    });
    observer.observe(el);

    return () => {
      observer.unobserve(el);
      callbacks.delete(el);
      // never leave a section invisible if the effect is cleaned up
      if (el.dataset.reveal === "hidden") delete el.dataset.reveal;
    };
  }, []);

  return (
    <div
      ref={ref}
      data-variant={variant}
      style={{ "--delay": `${delay}ms` } as React.CSSProperties}
      className={cn(className)}
    >
      {children}
    </div>
  );
}
