"use client";

import { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/i18n/navigation";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import ProductCard, { Product } from "@/components/shared/ProductCard";
import {
  PackageX,
  Search,
  X,
  ChevronRight,
  ChevronLeft,
  ArrowUpDown,
  Users,
  Tag,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTranslations, useLocale } from "next-intl";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { usePathname } from "@/i18n/navigation";
import {
  AUDIENCES,
  categoryName,
  findCategory,
  restrictCategoryTree,
  type CategoryNode,
} from "@/lib/categories";
import CategorySlider from "@/components/shared/CategorySlider";
import {
  parseListParams,
  buildListQuery,
  type ListParams,
} from "@/lib/product-list";
import Reveal from "@/components/shared/Reveal";

// Value of the "all brands" radio item (a real brand can never be named like this)
const ALL_BRANDS = "__all__";

// Builds a compact page list like: 1 … 4 5 [6] 7 8 … 20
function getPageList(current: number, total: number): (number | "dots")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | "dots")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("dots");
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < total - 1) pages.push("dots");
  pages.push(total);
  return pages;
}

// Placeholder card shown while the first page loads
function ProductSkeleton() {
  return (
    <div className="rounded-[22px] sm:rounded-3xl bg-white p-1.5 sm:p-2 shadow-card ring-1 ring-black/[0.04] animate-pulse">
      <div className="aspect-[4/5] rounded-2xl bg-secondary/60" />
      <div className="p-2.5 sm:p-3 space-y-2">
        <div className="h-3 w-1/3 rounded-full bg-secondary/60" />
        <div className="h-4 w-4/5 rounded-full bg-secondary/60" />
        <div className="h-4 w-1/2 rounded-full bg-secondary/60" />
      </div>
    </div>
  );
}

export default function ProductsContent({
  initialParams,
  initialData,
  initialCategories,
  sellerId,
  hideHeader = false,
  allowedCategoryIds,
}: {
  initialParams?: ListParams;
  initialData?: any;
  initialCategories?: CategoryNode[];
  // Store page: only the products of this seller (and only his categories/brands)
  sellerId?: string;
  // The store page has its own header
  hideHeader?: boolean;
  allowedCategoryIds?: string[];
}) {
  const t = useTranslations("Products");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const router = useRouter();

  // 1. Read + validate values from the URL
  const {
    category: urlCategory,
    audience: urlAudience,
    brand: urlBrand,
    sort: urlSort,
    search: urlSearch,
    page: currentPage,
  } = parseListParams((key) => searchParams.get(key));

  // 2. Local state for the search input
  const [searchInput, setSearchInput] = useState(urlSearch);

  // 3. Keep input in sync when URL changes (back/forward buttons)
  useEffect(() => {
    setSearchInput(urlSearch);
  }, [urlSearch]);

  const pathname = usePathname();

  // Helper: update URL params while preserving the others
  const updateParams = (
    changes: Record<string, string | null>,
    resetPage = true,
    replace = false
  ) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(changes).forEach(([key, value]) => {
      if (value === null || value === "") params.delete(key);
      else params.set(key, value);
    });
    if (resetPage) params.delete("page");
    const qs = params.toString();
    const url = `${pathname}${qs ? `?${qs}` : ""}`;
    if (replace) router.replace(url, { scroll: false });
    else router.push(url, { scroll: false });
  };

  // 4. Debounce: push the search to the URL after 500ms
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === urlSearch) return;
    const timer = setTimeout(() => {
      updateParams({ search: trimmed || null }, true, true);
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  // 5. Fetch products (query is driven only by the URL values)
  // Server data is only valid for the URL the server rendered.
  // For any other URL (page 2, other filter...) we must NOT reuse it.
  const matchesServer =
    !!initialParams &&
    initialParams.category === urlCategory &&
    initialParams.audience === urlAudience &&
    initialParams.brand === urlBrand &&
    initialParams.sort === urlSort &&
    initialParams.search === urlSearch &&
    initialParams.page === currentPage;

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: [
      "store-products",
      urlCategory,
      urlAudience,
      urlBrand,
      urlSearch,
      urlSort,
      currentPage,
      sellerId,
    ],
    queryFn: () =>
      apiClient(
        `/products?${buildListQuery(
          {
            category: urlCategory,
            audience: urlAudience,
            brand: urlBrand,
            sort: urlSort,
            search: urlSearch,
            page: currentPage,
          },
          { sellerId }
        )}`
      ),
    initialData: matchesServer ? initialData : undefined,
    placeholderData: keepPreviousData,
  });

  const products: Product[] = data?.data?.products || [];
  const pagination = data?.pagination;

  // Categories from the server (the page already passed them in)
  const { data: categoriesData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiClient("/categories"),
    staleTime: 5 * 60 * 1000,
    initialData: initialCategories?.length
      ? { data: { categories: initialCategories } }
      : undefined,
  });
  const allCategories: CategoryNode[] = categoriesData?.data?.categories ?? [];
  // On a store page, only the categories this store sells in
  const categoryTree = allowedCategoryIds
    ? restrictCategoryTree(allCategories, allowedCategoryIds)
    : allCategories;

  // Brands of the products in the current category
  const { data: brandsData } = useQuery({
    queryKey: ["store-brands", urlCategory, sellerId],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (urlCategory !== "all") qs.set("category", urlCategory);
      if (sellerId) qs.set("sellerId", sellerId);
      const query = qs.toString();
      return apiClient(`/products/brands${query ? `?${query}` : ""}`);
    },
    staleTime: 5 * 60 * 1000,
  });
  const brandNames: string[] = (brandsData?.data?.brands ?? []).map(
    (brand: { name: string }) => brand.name
  );
  // The URL may spell the brand differently ("nike"): show the real spelling
  const activeBrand =
    brandNames.find((name) => name.toLowerCase() === urlBrand.toLowerCase()) ??
    urlBrand;
  // Keep the chosen brand in the list even if it has no product in this category
  const brandOptions =
    urlBrand && !brandNames.includes(activeBrand)
      ? [activeBrand, ...brandNames]
      : brandNames;

  // The URL holds ONE slug: a main category or a sub-category
  const selected =
    urlCategory !== "all" ? findCategory(categoryTree, urlCategory) : null;
  const activeMain = selected?.main ?? null;

  const mainPills = [
    { id: "all", label: t("all") },
    ...categoryTree.map((c) => ({
      id: c.slug,
      label: categoryName(c, locale),
    })),
  ];
  const activeMainId =
    urlCategory === "all" ? "all" : activeMain ? activeMain.slug : "";

  // Sub-categories of the selected main category (first pill = the whole main category)
  const subPills =
    activeMain && (activeMain.children?.length ?? 0) > 0
      ? [
          {
            id: activeMain.slug,
            label: t("allIn", { name: categoryName(activeMain, locale) }),
          },
          ...(activeMain.children ?? []).map((c) => ({
            id: c.slug,
            label: categoryName(c, locale),
          })),
        ]
      : [];
  const activeSubId = selected?.sub ? selected.sub.slug : activeMain?.slug;

  const audienceOptions = [
    { id: "all", label: t("audience.all") },
    ...AUDIENCES.map((a) => ({ id: a, label: t(`audience.${a}`) })),
  ];

  const sortOptions = [
    { id: "newest", label: t("sortNewest") },
    { id: "price_asc", label: t("sortPriceAsc") },
    { id: "price_desc", label: t("sortPriceDesc") },
    { id: "rating", label: t("sortRating") },
    { id: "name_asc", label: t("sortNameAsc") },
  ];

  const pageList = useMemo(
    () => (pagination ? getPageList(currentPage, pagination.totalPages) : []),
    [pagination, currentPage]
  );

  // 6. Handlers
  const handleCategoryChange = (id: string) =>
    updateParams({ category: id === "all" ? null : id });

  const handleAudienceChange = (value: string) =>
    updateParams({ audience: value === "all" ? null : value });

  const handleBrandChange = (value: string) =>
    updateParams({ brand: value === ALL_BRANDS ? null : value });

  const handleSortChange = (value: string) =>
    updateParams({ sort: value === "newest" ? null : value });

  const handlePageChange = (newPage: number) => {
    updateParams({ page: newPage === 1 ? null : String(newPage) }, false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const clearSearch = () => {
    setSearchInput("");
    updateParams({ search: null });
  };

  const isSortActive = urlSort !== "newest";

  return (
    <div
      className={`container mx-auto px-4 md:px-6 min-h-[60vh] ${
        hideHeader ? "pt-4 pb-6 md:pb-12" : "py-6 md:py-12"
      }`}
    >
      {/* Header (the store page shows its own) */}
      {!hideHeader && (
        <div className="anim-up flex flex-col gap-2 mb-6 md:mb-8">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-foreground">
            {t("title")}
          </h1>
          <p className="max-w-xl text-sm sm:text-base text-muted-foreground">
            {t("subtitle")}
          </p>
        </div>
      )}

      {/* Toolbar card: search + sort on top, categories below */}
      <div
        style={{ "--delay": "80ms" } as React.CSSProperties}
        className="anim-up mb-6 md:mb-10 rounded-[26px] md:rounded-[32px] bg-white shadow-card ring-1 ring-black/[0.04] p-3 sm:p-5 flex flex-col gap-3 sm:gap-4"
      >
        {/* Row 1: Search + Sort */}
        <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap sm:gap-3">
          <div className="relative w-full flex-none sm:w-auto sm:flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground"
            />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
              className="h-11 sm:h-12 w-full ps-11 pe-10 rounded-full bg-secondary border-transparent text-sm sm:text-base transition-all focus-visible:bg-white focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15 [&::-webkit-search-cancel-button]:hidden"
            />
            {searchInput && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label={t("clearSearch")}
                className="absolute end-3 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Sort (icon only) */}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={t("sortBy")}
                  title={t("sortBy")}
                  className="relative h-11 w-11 sm:h-12 sm:w-12 shrink-0 rounded-full border-border bg-white"
                />
              }
            >
              <ArrowUpDown className="h-5 w-5" />
              {isSortActive && (
                <span className="absolute top-1 end-1 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-white" />
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[200px]">
              <DropdownMenuRadioGroup
                value={urlSort}
                onValueChange={handleSortChange}
              >
                {sortOptions.map((opt) => (
                  <DropdownMenuRadioItem key={opt.id} value={opt.id}>
                    {opt.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Audience (icon only) */}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={t("audience.title")}
                  title={t("audience.title")}
                  className="relative h-11 w-11 sm:h-12 sm:w-12 shrink-0 rounded-full border-border bg-white"
                />
              }
            >
              <Users className="h-5 w-5" />
              {urlAudience !== "all" && (
                <span className="absolute top-1 end-1 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-white" />
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[200px]">
              <DropdownMenuRadioGroup
                value={urlAudience}
                onValueChange={handleAudienceChange}
              >
                {audienceOptions.map((opt) => (
                  <DropdownMenuRadioItem key={opt.id} value={opt.id}>
                    {opt.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Brand (icon only): hidden when there are no brands at all */}
          {brandOptions.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={t("brand.title")}
                    title={t("brand.title")}
                    className="relative h-11 w-11 sm:h-12 sm:w-12 shrink-0 rounded-full border-border bg-white"
                  />
                }
              >
                <Tag className="h-5 w-5" />
                {urlBrand && (
                  <span className="absolute top-1 end-1 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-white" />
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="min-w-[200px] max-h-72 overflow-y-auto"
              >
                <DropdownMenuRadioGroup
                  value={urlBrand ? activeBrand : ALL_BRANDS}
                  onValueChange={handleBrandChange}
                >
                  <DropdownMenuRadioItem value={ALL_BRANDS}>
                    {t("brand.all")}
                  </DropdownMenuRadioItem>
                  {brandOptions.map((name) => (
                    <DropdownMenuRadioItem key={name} value={name}>
                      {name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        {/* The chosen brand, with a button to remove it */}
        {urlBrand && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleBrandChange(ALL_BRANDS)}
              aria-label={t("brand.remove")}
              className="inline-flex items-center gap-1.5 rounded-full bg-peach px-3 py-1 text-xs sm:text-sm font-medium text-primary transition-colors hover:bg-primary/15"
            >
              <Tag className="h-3.5 w-3.5" aria-hidden="true" />
              {t("brand.title")}: {activeBrand}
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Divider */}
        <div className="h-px bg-border/70" />

        {/* Row 2: main categories (scrolls horizontally on small screens) */}
        <CategorySlider
          activeKey={activeMainId}
          label={t("categories")}
          prevLabel={t("sliderPrev")}
          nextLabel={t("sliderNext")}
        >
          {mainPills.map((cat) => {
            const active = activeMainId === cat.id;
            return (
              <Button
                key={cat.id}
                data-active={active}
                variant={active ? "default" : "outline"}
                onClick={() => handleCategoryChange(cat.id)}
                aria-pressed={active}
                className={`h-9 sm:h-10 shrink-0 rounded-full px-4 sm:px-6 text-sm font-medium transition-all active:scale-95 ${
                  active
                    ? "bg-primary text-white hover:bg-primary/90 shadow-flame border-transparent"
                    : "bg-secondary border-transparent text-foreground/80 hover:bg-peach hover:text-primary"
                }`}
              >
                {cat.label}
              </Button>
            );
          })}
        </CategorySlider>

        {/* Row 3: sub-categories of the selected main category */}
        {subPills.length > 0 && (
          <CategorySlider
            activeKey={activeSubId}
            label={t("categories")}
            prevLabel={t("sliderPrev")}
            nextLabel={t("sliderNext")}
          >
            {subPills.map((cat) => {
              const active = activeSubId === cat.id;
              return (
                <Button
                  key={cat.id}
                  data-active={active}
                  variant={active ? "secondary" : "ghost"}
                  onClick={() => handleCategoryChange(cat.id)}
                  aria-pressed={active}
                  className={`h-8 shrink-0 rounded-full px-3 sm:px-4 text-xs sm:text-sm transition-all active:scale-95 ${
                    active
                      ? "bg-peach text-primary font-semibold hover:bg-peach"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }`}
                >
                  {cat.label}
                </Button>
              );
            })}
          </CategorySlider>
        )}
      </div>

      {/* Products */}
      {isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 md:gap-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <ProductSkeleton key={i} />
          ))}
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center justify-center py-16 sm:py-24 px-4 text-center bg-destructive/5 rounded-[28px] border border-dashed border-destructive/20">
          <PackageX className="h-12 w-12 text-destructive mb-4" />
          <p className="text-base sm:text-lg font-medium text-destructive">
            {t("errorLoading")}
          </p>
        </div>
      ) : products.length > 0 ? (
        <>
          <Reveal delay={80}>
            <div
              className={`grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 md:gap-5 transition-opacity duration-200 ${
                isFetching ? "opacity-60" : "opacity-100"
              }`}
            >
              {products.map((product) => (
                <ProductCard key={product._id} product={product} />
              ))}
            </div>
          </Reveal>
          {/* Pagination */}
          {pagination && pagination.totalPages > 1 && (
            <nav
              aria-label={t("pagination")}
              className="flex items-center justify-center gap-2 mt-10 md:mt-12"
            >
              <Button
                variant="outline"
                size="icon"
                aria-label={t("previousPage")}
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1}
                className="h-10 w-10 rounded-full bg-white shadow-card"
              >
                <ChevronRight className="h-5 w-5 ltr:rotate-180" />
              </Button>

              {/* Mobile: compact "2 / 8" */}
              <span className="sm:hidden min-w-[72px] text-center text-sm font-semibold text-foreground">
                {currentPage} / {pagination.totalPages}
              </span>

              {/* Tablet and up: numbered pages */}
              <div className="hidden sm:flex items-center gap-1">
                {pageList.map((page, idx) =>
                  page === "dots" ? (
                    <span
                      key={`dots-${idx}`}
                      className="px-2 text-muted-foreground"
                    >
                      …
                    </span>
                  ) : (
                    <Button
                      key={page}
                      variant={currentPage === page ? "default" : "ghost"}
                      aria-current={currentPage === page ? "page" : undefined}
                      onClick={() => handlePageChange(page)}
                      className={`h-10 w-10 rounded-full font-semibold ${
                        currentPage === page ? "bg-primary text-white shadow-flame hover:bg-primary/90" : "hover:bg-peach hover:text-primary"
                      }`}
                    >
                      {page}
                    </Button>
                  )
                )}
              </div>

              <Button
                variant="outline"
                size="icon"
                aria-label={t("nextPage")}
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === pagination.totalPages}
                className="h-10 w-10 rounded-full bg-white shadow-card"
              >
                <ChevronLeft className="h-5 w-5 ltr:rotate-180" />
              </Button>
            </nav>
          )}
        </>
      ) : (
        <div className="flex flex-col items-center justify-center py-16 sm:py-24 px-4 bg-white rounded-[28px] shadow-card ring-1 ring-black/[0.04] text-center">
          <span className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-peach text-primary">
            <PackageX className="h-9 w-9" strokeWidth={1.6} />
          </span>
          <h3 className="text-lg sm:text-xl font-bold text-foreground mb-2">
            {t("noProducts")}
          </h3>
          <p className="text-sm sm:text-base text-muted-foreground">
            {t("noProductsDesc")}
          </p>
        </div>
      )}
    </div>
  );
}
