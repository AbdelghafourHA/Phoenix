// The home slider is managed by the super admin (GET /api/hero).
// This file turns what the API sends into what the slider shows.

export type HeroText = { ar: string; fr: string; en: string };

export const HERO_TARGET_KINDS = [
  "products",
  "category",
  "sellers",
  "contact",
  "path",
] as const;

export type HeroTargetKind = (typeof HERO_TARGET_KINDS)[number];

export type HeroTarget = { kind: HeroTargetKind; value?: string };

export type HeroButton = { label: HeroText; target: HeroTarget };

// One slide as the API sends it
export type HeroSlideData = {
  _id: string;
  image: string;
  badge?: HeroText;
  title: HeroText;
  subtitle?: HeroText;
  primary: HeroButton;
  secondary?: HeroButton;
};

export type HeroData = {
  slides: HeroSlideData[];
  autoplaySeconds: number;
};

// One slide as the slider shows it (already in the visitor's language)
export type HeroSlideView = {
  key: string;
  image: string;
  badge: string;
  title: string;
  subtitle: string;
  cta: string;
  href: string;
  // empty = the slide has only one button
  secondaryLabel: string;
  secondaryHref: string;
};

// The text in the visitor's language. If it is missing, Arabic (the main
// language of the site) and then the others are used, so nothing stays empty.
export const pickText = (text: HeroText | undefined, locale: string): string =>
  text?.[locale as keyof HeroText] || text?.ar || text?.fr || text?.en || "";

// Same rule as the backend (validators/heroValidator.ts): a page of this site,
// one "/" at the start, and no language in it (the link adds the language).
export const HERO_PATH_REGEX = /^\/(?!\/|(?:ar|fr|en)(?:[/?#]|$))[^\s\\]*$/;

// A button that points to a deleted or hidden category opens the whole store
export const heroHref = (
  target: HeroTarget | undefined,
  categorySlugs: string[]
): string => {
  if (!target) return "/products";

  switch (target.kind) {
    case "category":
      return target.value && categorySlugs.includes(target.value)
        ? `/products?category=${encodeURIComponent(target.value)}`
        : "/products";
    case "sellers":
      return "/sellers";
    case "contact":
      return "/contact";
    case "path":
      return target.value && HERO_PATH_REGEX.test(target.value)
        ? target.value
        : "/products";
    default:
      return "/products";
  }
};

export const toHeroViews = (
  slides: HeroSlideData[],
  locale: string,
  categorySlugs: string[]
): HeroSlideView[] =>
  slides.map((slide) => ({
    key: slide._id,
    image: slide.image,
    badge: pickText(slide.badge, locale),
    title: pickText(slide.title, locale),
    subtitle: pickText(slide.subtitle, locale),
    cta: pickText(slide.primary?.label, locale),
    href: heroHref(slide.primary?.target, categorySlugs),
    secondaryLabel: pickText(slide.secondary?.label, locale),
    secondaryHref: heroHref(slide.secondary?.target, categorySlugs),
  }));
