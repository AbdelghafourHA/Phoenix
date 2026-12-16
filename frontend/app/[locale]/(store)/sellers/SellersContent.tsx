"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { ArrowUpDown, LayoutGrid, Search, Store, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter, usePathname } from "@/i18n/navigation";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import SellerCard, { type SellerSummary } from "@/components/shared/SellerCard";
import Pagination from "@/components/shared/Pagination";
import {
  categoryName,
  findCategory,
  type CategoryNode,
} from "@/lib/categories";
import {
  parseSellerParams,
  buildSellerQuery,
  type SellerListParams,
} from "@/lib/seller-list";
import Reveal from "@/components/shared/Reveal";

// Placeholder card shown while the first page loads
function SellerSkeleton() {
  return (
    <div className="flex flex-col items-center rounded-[22px] sm:rounded-3xl bg-white p-6 shadow-card ring-1 ring-black/[0.04] animate-pulse">
      <div className="mb-4 h-20 w-20 rounded-full bg-secondary/60" />
      <div className="mb-3 h-5 w-2/3 rounded-full bg-secondary/60" />
      <div className="h-4 w-1/2 rounded-full bg-secondary/60" />
    </div>
  );
}

export default function SellersContent({
  initialParams,
  initialData,
  initialCategories,
}: {
  initialParams?: SellerListParams;
  initialData?: any;
  initialCategories?: CategoryNode[];
}) {
  const t = useTranslations("Sellers");
  const tp = useTranslations("Products"); // pagination labels are shared
  const locale = useLocale();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  // 1. Read + validate values from the URL
  const {
    category: urlCategory,
    sort: urlSort,
    search: urlSearch,
    page: currentPage,
  } = parseSellerParams((key) => searchParams.get(key));

  // 2. Local state for the search input, kept in sync with the URL (back/forward)
  const [searchInput, setSearchInput] = useState(urlSearch);
  useEffect(() => {
    setSearchInput(urlSearch);
  }, [urlSearch]);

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

  // The timer below must always use the LATEST updateParams. A timer started
  // before another change (like "Reset filters") would otherwise rebuild the
  // URL from an outdated copy and bring the old filters back.
  const updateParamsRef = useRef(updateParams);
  useEffect(() => {
    updateParamsRef.current = updateParams;
  });

  // 3. Debounce: push the search to the URL after 500ms
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === urlSearch) return;
    const timer = setTimeout(() => {
      updateParamsRef.current({ search: trimmed || null }, true, true);
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  // 4. Fetch sellers (the query is driven only by the URL values).
  // Server data is only valid for the URL the server rendered.
  const matchesServer =
    !!initialParams &&
    initialParams.category === urlCategory &&
    initialParams.sort === urlSort &&
    initialParams.search === urlSearch &&
    initialParams.page === currentPage;

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ["store-sellers", urlCategory, urlSearch, urlSort, currentPage],
    queryFn: () =>
      apiClient(
        `/sellers?${buildSellerQuery({
          category: urlCategory,
          sort: urlSort,
          search: urlSearch,
          page: currentPage,
        })}`
      ),
    initialData: matchesServer ? initialData : undefined,
    placeholderData: keepPreviousData,
  });

  const sellers: SellerSummary[] = data?.data?.sellers || [];
  const pagination = data?.pagination;

  // Categories (the server page already passed them in)
  const { data: categoriesData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiClient("/categories"),
    staleTime: 5 * 60 * 1000,
    initialData: initialCategories?.length
      ? { data: { categories: initialCategories } }
      : undefined,
  });
  const categoryTree: CategoryNode[] = categoriesData?.data?.categories ?? [];

  // 5. Handlers
  const handleCategoryChange = (value: string) =>
    updateParams({ category: value === "all" ? null : value });

  const handleSortChange = (value: string) =>
    updateParams({ sort: value === "featured" ? null : value });

  const handlePageChange = (newPage: number) => {
    updateParams({ page: newPage === 1 ? null : String(newPage) }, false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const clearSearch = () => {
    setSearchInput("");
    updateParams({ search: null });
  };

  const sortOptions = [
    { id: "featured", label: t("sort.featured") },
    { id: "products", label: t("sort.products") },
    { id: "newest", label: t("sort.newest") },
    { id: "rating", label: t("sort.rating") },
  ];

  const isSortActive = urlSort !== "featured";
  const hasFilters = urlCategory !== "all" || !!urlSearch;

  // Name of the chosen category (or sub-category) for the chip
  const found =
    urlCategory !== "all" ? findCategory(categoryTree, urlCategory) : null;
  const activeCategoryName = found
    ? categoryName(found.sub ?? found.main, locale)
    : urlCategory;

  return (
    <div className="container mx-auto px-4 md:px-6 py-6 md:py-12 min-h-[60vh]">
      {/* Header */}
      <div className="anim-up flex flex-col gap-2 mb-6 md:mb-8">
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-foreground">
          {t("title")}
        </h1>
        <p className="max-w-xl text-sm sm:text-base text-muted-foreground">
          {t("subtitle")}
        </p>
      </div>

      {/* Toolbar card: search + category + sort */}

      <div
        style={{ "--delay": "80ms" } as React.CSSProperties}
        className="anim-up mb-6 md:mb-8 rounded-[26px] md:rounded-[32px] bg-white shadow-card ring-1 ring-black/[0.04] p-3 sm:p-5 flex flex-col gap-3"
      >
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

          {/* Category (icon only) */}
          {categoryTree.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={t("category.title")}
                    title={t("category.title")}
                    className="relative h-11 w-11 sm:h-12 sm:w-12 shrink-0 rounded-full border-border bg-white"
                  />
                }
              >
                <LayoutGrid className="h-5 w-5" />
                {urlCategory !== "all" && (
                  <span className="absolute top-1 end-1 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-white" />
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="min-w-[200px] max-h-72 overflow-y-auto"
              >
                <DropdownMenuRadioGroup
                  value={urlCategory}
                  onValueChange={handleCategoryChange}
                >
                  <DropdownMenuRadioItem value="all">
                    {t("category.all")}
                  </DropdownMenuRadioItem>
                  {categoryTree.map((main) => (
                    <Fragment key={main._id}>
                      <DropdownMenuRadioItem value={main.slug}>
                        {categoryName(main, locale)}
                      </DropdownMenuRadioItem>
                      {main.children?.map((sub) => (
                        <DropdownMenuRadioItem key={sub._id} value={sub.slug}>
                          {/* Indented with a logical padding: correct in RTL and LTR */}
                          <span className="ps-4 text-muted-foreground">
                            {categoryName(sub, locale)}
                          </span>
                        </DropdownMenuRadioItem>
                      ))}
                    </Fragment>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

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
        </div>

        {/* The chosen category, with a button to remove it */}
        {urlCategory !== "all" && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCategoryChange("all")}
              aria-label={t("category.remove")}
              className="inline-flex items-center gap-1.5 rounded-full bg-peach px-3 py-1 text-xs sm:text-sm font-medium text-primary transition-colors hover:bg-primary/15"
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              {t("category.title")}: {activeCategoryName}
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Results */}
      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 md:gap-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <SellerSkeleton key={i} />
          ))}
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center justify-center py-16 sm:py-24 px-4 text-center bg-destructive/5 rounded-[28px] border border-dashed border-destructive/20">
          <Store className="h-12 w-12 text-destructive mb-4" />
          <p className="text-base sm:text-lg font-medium text-destructive">
            {t("errorLoading")}
          </p>
        </div>
      ) : sellers.length > 0 ? (
        <>
          {pagination && (
            <p
              className="mb-4 text-sm text-muted-foreground"
              aria-live="polite"
            >
              {t("results", { count: pagination.total })}
            </p>
          )}

          <Reveal delay={80}>
            <div
              className={`grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 md:gap-6 transition-opacity duration-200 ${
                isFetching ? "opacity-60" : "opacity-100"
              }`}
            >
              {sellers.map((seller) => (
                <SellerCard key={seller._id} seller={seller} />
              ))}
            </div>
          </Reveal>

          {pagination && (
            <Pagination
              page={currentPage}
              totalPages={pagination.totalPages}
              onPageChange={handlePageChange}
              labels={{
                nav: tp("pagination"),
                previous: tp("previousPage"),
                next: tp("nextPage"),
              }}
            />
          )}
        </>
      ) : (
        <div className="flex flex-col items-center justify-center py-16 sm:py-24 px-4 bg-white rounded-[28px] shadow-card ring-1 ring-black/[0.04] text-center">
          <span className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-peach text-primary">
            <Store className="h-9 w-9" strokeWidth={1.6} />
          </span>
          <h3 className="text-lg sm:text-xl font-bold text-foreground mb-2">
            {t("noSellers")}
          </h3>
          <p className="text-sm sm:text-base text-muted-foreground">
            {t("noSellersDesc")}
          </p>
          {hasFilters && (
            <Button
              variant="outline"
              onClick={() => {
                setSearchInput("");
                router.push(pathname, { scroll: false });
              }}
              className="mt-5 rounded-full"
            >
              {t("resetFilters")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
