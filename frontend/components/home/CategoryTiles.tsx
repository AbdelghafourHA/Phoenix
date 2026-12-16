"use client";

import {
  Baby,
  BookOpen,
  Car,
  Dumbbell,
  LayoutGrid,
  Package,
  Shirt,
  Smartphone,
  Sofa,
  Sparkles,
  Tag,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import CategorySlider from "@/components/shared/CategorySlider";
import { categoryName, type CategoryNode } from "@/lib/categories";

// An icon for each starter category (new categories get a generic tag)
const ICONS: Record<string, LucideIcon> = {
  fashion: Shirt,
  electronics: Smartphone,
  "home-garden": Sofa,
  "beauty-health": Sparkles,
  "food-grocery": UtensilsCrossed,
  "kids-baby": Baby,
  "sports-outdoor": Dumbbell,
  "books-stationery": BookOpen,
  automotive: Car,
  other: Package,
};

function Tile({
  href,
  label,
  Icon,
}: {
  href: string;
  label: string;
  Icon: LucideIcon;
}) {
  return (
    <Link
      href={href}
      className="group flex w-[84px] shrink-0 flex-col items-center gap-2.5 focus-visible:outline-none sm:w-[104px]"
    >
      <span className="flex h-[72px] w-[72px] items-center justify-center rounded-[26px] bg-white text-primary shadow-card ring-1 ring-black/5 transition-all duration-300 group-hover:-translate-y-1 group-hover:bg-primary group-hover:text-white group-hover:shadow-flame group-focus-visible:ring-2 group-focus-visible:ring-primary sm:h-[88px] sm:w-[88px] sm:rounded-[30px] motion-reduce:transition-none motion-reduce:group-hover:translate-y-0">
        <Icon
          className="h-7 w-7 sm:h-8 sm:w-8"
          strokeWidth={1.6}
          aria-hidden="true"
        />
      </span>
      <span className="line-clamp-2 text-center text-xs font-medium leading-tight text-foreground sm:text-sm">
        {label}
      </span>
    </Link>
  );
}

export default function CategoryTiles({
  categories,
}: {
  categories: CategoryNode[];
}) {
  const t = useTranslations("Home");
  const tProducts = useTranslations("Products");
  const locale = useLocale();

  if (categories.length === 0) return null;

  return (
    <section
      aria-labelledby="home-categories"
      className="container mx-auto px-3 sm:px-4 md:px-6"
    >
      <h2 id="home-categories" className="sr-only">
        {t("shopByCategory")}
      </h2>

      <CategorySlider
        label={t("shopByCategory")}
        prevLabel={tProducts("sliderPrev")}
        nextLabel={tProducts("sliderNext")}
        fadeFrom="from-background"
        innerClassName="gap-1.5 py-3 sm:gap-3 md:justify-center"
      >
        <Tile href="/products" label={t("allCategories")} Icon={LayoutGrid} />
        {categories.map((category) => (
          <Tile
            key={category._id}
            href={`/products?category=${category.slug}`}
            label={categoryName(category, locale)}
            Icon={ICONS[category.slug] ?? Tag}
          />
        ))}
      </CategorySlider>
    </section>
  );
}
