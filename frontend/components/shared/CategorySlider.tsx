"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale } from "next-intl";
import { cn } from "@/lib/utils";

interface CategorySliderProps {
  children: React.ReactNode;
  // changes when the selected pill changes, so we can scroll it into view
  activeKey?: string;
  label?: string;
  prevLabel: string;
  nextLabel: string;
  className?: string;
  innerClassName?: string;
  // the fade must match the background behind the slider
  fadeFrom?: string;
}

export default function CategorySlider({
  children,
  activeKey,
  label,
  prevLabel,
  nextLabel,
  className,
  innerClassName,
  fadeFrom = "from-white",
}: CategorySliderProps) {
  const isRtl = useLocale() === "ar";
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ atStart: true, atEnd: true });

  // In RTL, scrollLeft is 0 at the start and goes NEGATIVE toward the end,
  // so we work with its absolute value: "distance from the start edge".
  const update = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const pos = Math.abs(el.scrollLeft);
    const next = { atStart: pos <= 2, atEnd: pos >= max - 2 };
    setEdges((prev) =>
      prev.atStart === next.atStart && prev.atEnd === next.atEnd ? prev : next
    );
  }, []);

  useEffect(() => {
    const scroller = scrollRef.current;
    const inner = innerRef.current;
    if (!scroller || !inner) return;

    // Fires once on start, and again when the box or its content changes size
    const observer = new ResizeObserver(update);
    observer.observe(scroller);
    observer.observe(inner);
    scroller.addEventListener("scroll", update, { passive: true });

    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", update);
    };
  }, [update]);

  // Bring the selected pill into view
  useEffect(() => {
    const active = scrollRef.current?.querySelector<HTMLElement>(
      '[data-active="true"]'
    );
    active?.scrollIntoView({
      inline: "center",
      block: "nearest",
      behavior: "smooth",
    });
  }, [activeKey]);

  const scrollToward = (direction: "start" | "end") => {
    const el = scrollRef.current;
    if (!el) return;
    const sign = (direction === "end" ? 1 : -1) * (isRtl ? -1 : 1);
    el.scrollBy({ left: sign * el.clientWidth * 0.7, behavior: "smooth" });
  };

  const arrowClass =
    "hidden md:flex h-7 w-7 items-center justify-center rounded-full border border-border bg-white text-foreground shadow-sm transition-colors hover:text-primary";

  return (
    <div className={cn("relative", className)}>
      <div
        ref={scrollRef}
        role="group"
        aria-label={label}
        className="overflow-x-auto no-scrollbar"
      >
        <div
          ref={innerRef}
          className={cn(
            "flex w-max min-w-full items-center",
            innerClassName ?? "gap-2 py-1"
          )}
        >
          {children}
        </div>
      </div>

      {/* Start edge: fade + arrow */}
      <div
        className={cn(
          "pointer-events-none absolute inset-y-0 start-0 flex w-14 items-center justify-start to-transparent transition-opacity duration-200 ltr:bg-linear-to-r rtl:bg-linear-to-l",
          fadeFrom,
          edges.atStart ? "opacity-0" : "opacity-100"
        )}
      >
        <button
          type="button"
          aria-label={prevLabel}
          aria-hidden={edges.atStart}
          tabIndex={edges.atStart ? -1 : 0}
          onClick={() => scrollToward("start")}
          className={cn(arrowClass, !edges.atStart && "pointer-events-auto")}
        >
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
        </button>
      </div>

      {/* End edge: fade + arrow */}
      <div
        className={cn(
          "pointer-events-none absolute inset-y-0 end-0 flex w-14 items-center justify-end to-transparent transition-opacity duration-200 ltr:bg-linear-to-l rtl:bg-linear-to-r",
          fadeFrom,
          edges.atEnd ? "opacity-0" : "opacity-100"
        )}
      >
        <button
          type="button"
          aria-label={nextLabel}
          aria-hidden={edges.atEnd}
          tabIndex={edges.atEnd ? -1 : 0}
          onClick={() => scrollToward("end")}
          className={cn(arrowClass, !edges.atEnd && "pointer-events-auto")}
        >
          <ChevronRight className="h-4 w-4 rtl:rotate-180" />
        </button>
      </div>
    </div>
  );
}
