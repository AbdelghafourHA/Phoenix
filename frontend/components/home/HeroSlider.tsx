"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import useEmblaCarousel from "embla-carousel-react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { HeroSlideView } from "@/lib/hero";

// DEFAULT slides: shown only while the super admin has not added any slide
// (dashboard > Home hero). Every button opens the matching category. If that
// category was renamed, hidden or deleted, the button opens the whole store.
// The second button of the first slide opens the list of shops (the slide is
// about "40+ shops"); the others open the whole store.
const SLIDES: {
  image: string;
  category?: string;
  secondary: "sellers" | "products";
}[] = [
  { image: "/placeholder-hero-1.jpg", secondary: "sellers" },
  {
    image: "/placeholder-hero-2.jpg",
    category: "electronics",
    secondary: "products",
  },
  {
    image: "/placeholder-hero-3.jpg",
    category: "beauty-health",
    secondary: "products",
  },
  {
    image: "/placeholder-hero-4.jpg",
    category: "home-garden",
    secondary: "products",
  },
];

// Time each slide stays on screen when the admin did not choose one
const DEFAULT_AUTOPLAY_MS = 4000;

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
  slides: managedSlides,
  autoplayMs = DEFAULT_AUTOPLAY_MS,
}: {
  // Slugs of the categories that exist right now (from the home page)
  categorySlugs?: string[];
  // The slides chosen by the super admin. Empty = the default slides above.
  slides?: HeroSlideView[];
  // Time each slide stays on screen
  autoplayMs?: number;
}) {
  const t = useTranslations("Home.hero");
  const tNavbar = useTranslations("Navbar");

  const slideHref = (category?: string) =>
    category && categorySlugs.includes(category)
      ? `/products?category=${category}`
      : "/products";
  const isRtl = useLocale() === "ar";
  const texts = t.raw("slides") as SlideText[];

  const defaultSlides: HeroSlideView[] = SLIDES.flatMap((slide, i) => {
    const text = texts[i];
    if (!text) return [];
    return [
      {
        key: slide.image,
        image: slide.image,
        badge: text.badge,
        title: text.title,
        subtitle: text.subtitle,
        cta: text.cta,
        href: slideHref(slide.category),
        secondaryLabel:
          slide.secondary === "sellers"
            ? tNavbar("sellers.our")
            : t("secondaryCta"),
        secondaryHref: slide.secondary === "sellers" ? "/sellers" : "/products",
      },
    ];
  });

  const slides =
    managedSlides && managedSlides.length > 0 ? managedSlides : defaultSlides;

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
      timer = window.setTimeout(() => emblaApi.scrollNext(), autoplayMs);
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
  }, [emblaApi, autoplayMs]);

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t("region")}
      className="container mx-auto px-3 pt-3 sm:px-4 md:px-6 md:pt-5"
    >
      <div className="group/hero relative">
        <div
          ref={emblaRef}
          className="overflow-hidden rounded-[28px] shadow-lift md:rounded-[36px]"
        >
          <div className="flex">
            {slides.map((slide, index) => {
              const Title = index === 0 ? "h1" : "h2";

              return (
                <div
                  key={slide.key}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${index + 1} / ${slides.length}`}
                  // the text animation plays when this becomes the active slide
                  data-active={index === selected}
                  // slides that are not on screen can't be tabbed into
                  inert={index !== selected}
                  className="hero-slide relative h-[440px] min-w-0 shrink-0 grow-0 basis-full overflow-hidden sm:h-[480px] lg:h-[560px]"
                >
                  <Image
                    src={slide.image}
                    alt=""
                    fill
                    priority={index === 0}
                    quality={70}
                    sizes="(min-width: 1280px) 1240px, 100vw"
                    className="hero-photo object-cover"
                  />

                  {/* Night gradient: the text stays readable on ANY photo.
                      Bottom-up on phones, from the text side on large screens. */}
                  <div className="absolute inset-0 bg-linear-to-t from-night/90 via-night/45 to-night/5 md:bg-linear-to-r md:rtl:bg-linear-to-l md:from-night/85 md:via-night/45 md:to-transparent" />

                  <div className="relative z-10 flex h-full flex-col justify-end gap-3 p-6 pb-8 text-white sm:p-10 sm:pb-10 md:max-w-[58%] md:justify-center md:gap-5 md:pb-10 lg:p-16">
                    {slide.badge && (
                      <span
                        style={delay(80)}
                        className="hero-anim inline-flex w-fit items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white ring-1 ring-white/25 backdrop-blur-md sm:text-sm"
                      >
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-amber"
                        />
                        {slide.badge}
                      </span>
                    )}

                    <Title
                      style={delay(180)}
                      className="hero-anim max-w-xl text-3xl font-bold leading-[1.15] sm:text-4xl md:text-5xl lg:text-6xl"
                    >
                      {slide.title}
                    </Title>

                    {slide.subtitle && (
                      <p
                        style={delay(300)}
                        className="hero-anim line-clamp-3 max-w-md text-[15px] leading-relaxed text-white/80 md:text-lg"
                      >
                        {slide.subtitle}
                      </p>
                    )}

                    <div
                      style={delay(420)}
                      className="hero-anim mt-1 flex w-full flex-wrap gap-3 sm:w-auto md:mt-2"
                    >
                      <Link
                        href={slide.href}
                        className={buttonVariants({
                          size: "lg",
                          className:
                            "h-12 flex-1 rounded-full bg-primary px-8 text-base font-semibold text-white shadow-flame hover:bg-primary/90 active:scale-[0.98] sm:flex-none md:h-14 md:px-10 md:text-lg",
                        })}
                      >
                        {slide.cta}
                      </Link>
                      {slide.secondaryLabel && (
                        <Link
                          href={slide.secondaryHref}
                          className={buttonVariants({
                            variant: "outline",
                            size: "lg",
                            className:
                              "h-12 flex-1 rounded-full border-white/30 bg-white/10 px-7 text-base font-medium text-white backdrop-blur-md hover:bg-white/20 hover:text-white active:scale-[0.98] sm:flex-none md:h-14 md:px-8 md:text-lg",
                          })}
                        >
                          {slide.secondaryLabel}
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Slide controls in one glass pill: dots, and arrows on large screens
            (phones swipe). Top corner on phones, bottom corner on desktop, so
            they never sit on top of the text. */}
        {slides.length > 1 && (
          <div className="absolute end-4 top-4 flex items-center gap-2 rounded-full bg-night/35 px-2 py-1 backdrop-blur-md md:bottom-8 md:end-10 md:top-auto md:gap-3 md:px-3 md:py-1.5">
            <div className="flex items-center">
              {slides.map((slide, index) => (
                <button
                  key={slide.key}
                  type="button"
                  onClick={() => emblaApi?.scrollTo(index)}
                  aria-label={t("goTo", { n: index + 1 })}
                  aria-current={index === selected}
                  className="p-1.5"
                >
                  <span
                    className={cn(
                      "block h-1.5 rounded-full transition-all duration-300",
                      index === selected ? "w-7 bg-white" : "w-1.5 bg-white/45"
                    )}
                  />
                </button>
              ))}
            </div>

            <div className="hidden items-center gap-1 md:flex">
              <button
                type="button"
                onClick={() => emblaApi?.scrollPrev()}
                aria-label={t("prev")}
                className="flex h-9 w-9 items-center justify-center rounded-full text-white transition hover:bg-white/20 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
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
                className="flex h-9 w-9 items-center justify-center rounded-full text-white transition hover:bg-white/20 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <ChevronRight
                  className="h-5 w-5 rtl:rotate-180"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
