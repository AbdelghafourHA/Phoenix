"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import useEmblaCarousel from "embla-carousel-react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Every slide's button opens the matching category. If that category was
// renamed, hidden or deleted, the button opens the whole store instead.
const SLIDES: { image: string; category?: string }[] = [
  { image: "/placeholder-hero-1.jpg" },
  { image: "/placeholder-hero-2.jpg", category: "electronics" },
  { image: "/placeholder-hero-3.jpg", category: "beauty-health" },
  { image: "/placeholder-hero-4.jpg", category: "home-garden" },
];

// Time each slide stays on screen (change this number to go faster/slower)
const AUTOPLAY_MS = 4000;

// Stagger for the text animation (see .hero-anim in globals.css)
const delay = (ms: number) => ({ "--delay": `${ms}ms` } as React.CSSProperties);

type SlideText = {
  title: string;
  subtitle: string;
  cta: string;
  badge: string;
};

export default function HeroSlider({
  categorySlugs = [],
}: {
  // Slugs of the categories that exist right now (from the home page)
  categorySlugs?: string[];
}) {
  const t = useTranslations("Home.hero");

  const slideHref = (category?: string) =>
    category && categorySlugs.includes(category)
      ? `/products?category=${category}`
      : "/products";
  const isRtl = useLocale() === "ar";
  const texts = t.raw("slides") as SlideText[];
  const slides = SLIDES.filter((_, i) => texts[i]);

  const [emblaRef, emblaApi] = useEmblaCarousel({
    loop: true,
    direction: isRtl ? "rtl" : "ltr",
  });
  const [selected, setSelected] = useState(0);

  // Keep the dots in sync with the slide on screen
  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setSelected(emblaApi.selectedScrollSnap());
    onSelect();
    emblaApi.on("select", onSelect);
    emblaApi.on("reInit", onSelect);
    return () => {
      emblaApi.off("select", onSelect);
      emblaApi.off("reInit", onSelect);
    };
  }, [emblaApi]);

  // Automatic slide change.
  // - The countdown restarts after EVERY slide change (also after a swipe).
  // - Paused only while dragging, while a keyboard user is focused inside,
  //   when the slider is off screen, and when the tab is hidden.
  //   The mouse resting on the slider does NOT stop it.
  // - Off for people who asked for reduced motion.
  useEffect(() => {
    if (!emblaApi) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const root = emblaApi.rootNode();
    let timer: number | undefined;
    let dragging = false;
    let focused = false;
    let onScreen = true;

    const schedule = () => {
      window.clearTimeout(timer);
      if (dragging || focused || !onScreen || document.hidden) return;
      timer = window.setTimeout(() => emblaApi.scrollNext(), AUTOPLAY_MS);
    };

    const onFocusIn = (e: FocusEvent) => {
      // only keyboard focus pauses (a click or tap must not freeze the slider)
      focused = (e.target as HTMLElement).matches(":focus-visible");
      schedule();
    };
    const onFocusOut = () => {
      focused = false;
      schedule();
    };
    const onPointerDown = () => {
      dragging = true;
      schedule();
    };
    const onPointerUp = () => {
      dragging = false;
      schedule();
    };

    root.addEventListener("focusin", onFocusIn);
    root.addEventListener("focusout", onFocusOut);
    emblaApi.on("select", schedule);
    emblaApi.on("pointerDown", onPointerDown);
    emblaApi.on("pointerUp", onPointerUp);
    document.addEventListener("visibilitychange", schedule);

    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      schedule();
    });
    observer.observe(root);

    schedule();

    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      root.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("focusout", onFocusOut);
      emblaApi.off("select", schedule);
      emblaApi.off("pointerDown", onPointerDown);
      emblaApi.off("pointerUp", onPointerUp);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [emblaApi]);

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t("region")}
      className="container mx-auto px-3 pt-3 sm:px-4 md:px-6 md:pt-6"
    >
      <div className="group/hero relative">
        <div
          ref={emblaRef}
          className="overflow-hidden rounded-2xl md:rounded-3xl"
        >
          <div className="flex">
            {slides.map((slide, index) => {
              const text = texts[index];
              const Title = index === 0 ? "h1" : "h2";

              return (
                <div
                  key={slide.image}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${index + 1} / ${slides.length}`}
                  // the text animation plays when this becomes the active slide
                  data-active={index === selected}
                  // slides that are not on screen can't be tabbed into
                  inert={index !== selected}
                  className="hero-slide relative h-[360px] min-w-0 shrink-0 grow-0 basis-full sm:h-[440px] lg:h-[500px]"
                >
                  <Image
                    src={slide.image}
                    alt=""
                    fill
                    priority={index === 0}
                    quality={70}
                    sizes="(min-width: 1280px) 1240px, 100vw"
                    className="object-cover"
                  />

                  {/* Dark gradient: the text stays readable on ANY photo.
                      Bottom-up on phones, from the text side on large screens. */}
                  <div className="absolute inset-0 bg-linear-to-t from-black/85 via-black/35 to-black/5 md:bg-linear-to-r md:rtl:bg-linear-to-l md:from-black/75 md:via-black/40 md:to-transparent" />

                  <div className="relative z-10 flex h-full flex-col justify-end gap-2.5 p-5 pb-6 text-white sm:p-8 md:max-w-[58%] md:justify-center md:gap-4 lg:p-14">
                    <span
                      style={delay(80)}
                      className="hero-anim inline-flex w-fit items-center rounded-full bg-accent px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white sm:text-xs"
                    >
                      {text.badge}
                    </span>

                    <Title
                      style={delay(180)}
                      className="hero-anim text-2xl font-extrabold leading-tight sm:text-3xl md:text-4xl lg:text-5xl"
                    >
                      {text.title}
                    </Title>

                    <p
                      style={delay(300)}
                      className="hero-anim line-clamp-2 max-w-md text-sm text-white/90 sm:text-base md:line-clamp-3 md:text-lg"
                    >
                      {text.subtitle}
                    </p>

                    <div
                      style={delay(420)}
                      className="hero-anim mt-1 flex w-full gap-2.5 sm:w-auto md:mt-2"
                    >
                      <Link
                        href={slideHref(slide.category)}
                        className={buttonVariants({
                          size: "lg",
                          className:
                            "h-11 flex-1 rounded-xl bg-primary px-6 text-sm font-bold text-white hover:bg-primary/90 sm:flex-none sm:text-base md:h-12 md:px-8",
                        })}
                      >
                        {text.cta}
                      </Link>
                      <Link
                        href="/products"
                        className={buttonVariants({
                          variant: "outline",
                          size: "lg",
                          className:
                            "h-11 flex-1 rounded-xl border-white/60 bg-white/10 px-5 text-sm font-semibold text-white backdrop-blur-sm hover:bg-white/25 hover:text-white sm:flex-none sm:text-base md:h-12 md:px-7",
                        })}
                      >
                        {t("secondaryCta")}
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Arrows: large screens only (phones swipe). Bottom corner on the
            side without text, transparent so they never cover anything */}
        <div className="absolute bottom-5 end-5 hidden gap-2 md:flex">
          <button
            type="button"
            onClick={() => emblaApi?.scrollPrev()}
            aria-label={t("prev")}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/40 bg-white/10 text-white backdrop-blur-sm transition hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <ChevronLeft
              className="h-5 w-5 rtl:rotate-180"
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            onClick={() => emblaApi?.scrollNext()}
            aria-label={t("next")}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/40 bg-white/10 text-white backdrop-blur-sm transition hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <ChevronRight
              className="h-5 w-5 rtl:rotate-180"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Dots (below the photo, so they never cover the text) */}
      <div className="mt-2 flex justify-center">
        {slides.map((slide, index) => (
          <button
            key={slide.image}
            type="button"
            onClick={() => emblaApi?.scrollTo(index)}
            aria-label={t("goTo", { n: index + 1 })}
            aria-current={index === selected}
            className="p-1.5"
          >
            <span
              className={cn(
                "block h-2 rounded-full transition-all duration-300",
                index === selected ? "w-6 bg-primary" : "w-2 bg-border"
              )}
            />
          </button>
        ))}
      </div>
    </section>
  );
}
