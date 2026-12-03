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
      className="group flex w-[76px] shrink-0 flex-col items-center gap-2 focus-visible:outline-none sm:w-24"
    >
      <span className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-secondary text-primary ring-1 ring-border transition-colors group-hover:bg-primary group-hover:text-white group-focus-visible:ring-2 group-focus-visible:ring-primary sm:h-20 sm:w-20">
        <Icon className="h-7 w-7 sm:h-8 sm:w-8" aria-hidden="true" />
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
        innerClassName="gap-2 sm:gap-4 md:justify-center"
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
