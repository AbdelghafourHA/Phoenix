"use client";

import { useEffect, useState } from "react";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { BadgeCheck, Loader2, MessageSquare, Star, Trash2 } from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { apiClient } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import { useHydrated } from "@/hooks/use-hydrated";
import { useAuthStore } from "@/store/authStore";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { cn } from "@/lib/utils";

// Keep in step with backend/models/Review.ts (MAX_REVIEW_COMMENT)
const MAX_COMMENT = 1000;
const PAGE_SIZE = 10;
const LINK_PATTERN = /(https?:\/\/|www\.)/i;

type Sort = "newest" | "highest" | "lowest";

interface Review {
  _id: string;
  userName: string;
  rating: number;
  comment: string;
  createdAt: string;
  edited: boolean;
}

interface Summary {
  average: number;
  count: number;
  distribution: Record<"1" | "2" | "3" | "4" | "5", number>;
}

interface ReviewsPage {
  data: { reviews: Review[]; summary: Summary };
  pagination: { page: number; totalPages: number };
}

// ---------------------------------------------------------------------------
// Stars: the filled part is a width, so 4.3 shows 4 stars and a bit. The fill
// starts on the reading side ("start"), so it is right in Arabic too.
// ---------------------------------------------------------------------------
function Stars({ value, className }: { value: number; className?: string }) {
  const percent = Math.max(0, Math.min(100, (value / 5) * 100));
  const row = (filled: boolean) =>
    [1, 2, 3, 4, 5].map((n) => (
      <Star
        key={n}
        className={cn(
          "aspect-square h-full w-auto shrink-0",
          filled ? "fill-amber text-amber" : "text-border",
        )}
        aria-hidden="true"
      />
    ));

  return (
    <span
      className={cn("relative inline-flex h-4 shrink-0", className)}
      aria-hidden="true"
    >
      <span className="flex h-full gap-0.5">{row(false)}</span>
      <span
        className="absolute inset-y-0 start-0 flex gap-0.5 overflow-hidden"
        style={{ width: `${percent}%` }}
      >
        {row(true)}
      </span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// The five stars the customer taps. A radio group: one tab stop, arrow keys
// change the value, every star has a spoken name.
// ---------------------------------------------------------------------------
function StarPicker({
  value,
  onChange,
  label,
  starLabel,
  rtl,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  starLabel: (count: number) => string;
  rtl: boolean;
}) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;

  const onKeyDown = (event: React.KeyboardEvent) => {
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const backward = rtl ? "ArrowRight" : "ArrowLeft";
    let next = value;
    if (event.key === forward || event.key === "ArrowUp") {
      next = Math.min(5, (value || 0) + 1);
    } else if (event.key === backward || event.key === "ArrowDown") {
      next = Math.max(1, (value || 2) - 1);
    } else if (event.key === "Home") {
      next = 1;
    } else if (event.key === "End") {
      next = 5;
    } else {
      return;
    }
    event.preventDefault();
    onChange(next);
    // Move the focus to the star that became the choice
    const group = event.currentTarget as HTMLElement;
    requestAnimationFrame(() =>
      group.querySelector<HTMLElement>(`[data-star="${next}"]`)?.focus(),
    );
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      onMouseLeave={() => setHover(0)}
      className="flex items-center gap-1"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          data-star={n}
          aria-checked={value === n}
          aria-label={starLabel(n)}
          tabIndex={value === n || (!value && n === 1) ? 0 : -1}
          onClick={() => onChange(n)}
          onMouseEnter={() => setHover(n)}
          className="rounded-md p-0.5 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 active:scale-90"
        >
          <Star
            className={cn(
              "h-8 w-8 transition-colors",
              n <= shown ? "fill-amber text-amber" : "text-border",
            )}
            aria-hidden="true"
          />
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// One review in the list
// ---------------------------------------------------------------------------
function ReviewItem({
  review,
  canModerate,
  onModerate,
}: {
  review: Review;
  canModerate: boolean;
  onModerate: (id: string) => void;
}) {
  const t = useTranslations("Reviews");
  const initial = Array.from(review.userName.trim())[0]?.toUpperCase() ?? "?";

  return (
    <li className="flex gap-3 border-b border-border/70 py-5 last:border-b-0">
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-peach text-sm font-bold text-primary"
        aria-hidden="true"
      >
        {initial}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-sm font-semibold text-foreground">
            {review.userName}
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700">
            <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {t("verified")}
          </span>
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <Stars value={review.rating} />
          <span className="sr-only">
            {t("starsOf", { count: review.rating })}
          </span>
          <time
            dateTime={review.createdAt}
            className="text-xs text-muted-foreground"
          >
            {formatDate(review.createdAt)}
          </time>
          {review.edited && (
            <span className="text-xs text-muted-foreground">
              ({t("edited")})
            </span>
          )}
        </div>

        {review.comment && (
          <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-foreground/90">
            {review.comment}
          </p>
        )}
      </div>

      {canModerate && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0 text-muted-foreground hover:text-destructive"
          aria-label={t("deleteReview")}
          onClick={() => onModerate(review._id)}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </li>
  );
}

function ReviewsSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex gap-3">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The whole section: summary, list, and the form for who may review
// ---------------------------------------------------------------------------
export default function ProductReviews({ productId }: { productId: string }) {
  const t = useTranslations("Reviews");
  const locale = useLocale();
  const rtl = locale === "ar";
  const pathname = usePathname();
  const queryClient = useQueryClient();

  // The login is remembered in the browser: wait for it, so the first render
  // is the same as the server's
  const hydrated = useHydrated();
  const user = useAuthStore((s) => s.user);
  const role = hydrated ? user?.role : undefined;
  const isCustomer = role === "customer";
  const isAdmin = role === "super-admin";

  // Opened with /products/...#reviews (the "Rate this product" link): the page
  // grows while its images load, which pushes the section down after the
  // browser scrolled to it. Scroll once more when the page is ready, unless the
  // visitor already scrolled by himself.
  useEffect(() => {
    if (window.location.hash !== "#reviews") return;

    let touched = false;
    const markTouched = () => {
      touched = true;
    };
    const goToReviews = () => {
      if (!touched) {
        document.getElementById("reviews")?.scrollIntoView({ block: "start" });
      }
    };

    const events = ["wheel", "touchstart", "keydown", "mousedown"] as const;
    events.forEach((name) =>
      window.addEventListener(name, markTouched, { passive: true }),
    );
    const timer = window.setTimeout(goToReviews, 700);
    window.addEventListener("load", goToReviews, { once: true });

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("load", goToReviews);
      events.forEach((name) => window.removeEventListener(name, markTouched));
    };
  }, []);

  const [sort, setSort] = useState<Sort>("newest");
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [formError, setFormError] = useState("");
  const [confirmMine, setConfirmMine] = useState(false);
  const [moderateId, setModerateId] = useState<string | null>(null);

  // --- The list (10 at a time, "show more") ---------------------------------
  const list = useInfiniteQuery<ReviewsPage>({
    queryKey: ["reviews", productId, sort],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      apiClient(
        `/products/${productId}/reviews?page=${pageParam}&limit=${PAGE_SIZE}&sort=${sort}`,
      ),
    getNextPageParam: (last) =>
      last.pagination.page < last.pagination.totalPages
        ? last.pagination.page + 1
        : undefined,
    staleTime: 30_000,
    // Changing the sort keeps the old list on screen until the new one arrives
    placeholderData: keepPreviousData,
  });

  const summary = list.data?.pages[0]?.data.summary;
  const reviews = list.data?.pages.flatMap((p) => p.data.reviews) ?? [];

  // --- Mine: may I review? what did I write? --------------------------------
  const mine = useQuery<{
    data: { canReview: boolean; review: Review | null };
  }>({
    queryKey: ["review-mine", productId, user?.id],
    queryFn: () => apiClient(`/products/${productId}/reviews/mine`),
    enabled: isCustomer,
    staleTime: 60_000,
  });
  const myReview = mine.data?.data.review ?? null;
  const canReview = mine.data?.data.canReview ?? false;

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["reviews", productId] });
    queryClient.invalidateQueries({ queryKey: ["review-mine", productId] });
    // The stars next to the title
    queryClient.invalidateQueries({ queryKey: ["product", productId] });
  };

  const closeForm = () => {
    setEditing(false);
    setRating(0);
    setComment("");
    setFormError("");
  };

  const save = useMutation({
    mutationFn: (body: { rating: number; comment: string }) =>
      apiClient(`/products/${productId}/reviews${myReview ? "/mine" : ""}`, {
        method: myReview ? "PUT" : "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      toast.success(myReview ? t("updated") : t("added"));
      closeForm();
      refreshAll();
    },
    onError: (error: Error) => {
      toast.error(error.message);
      // Maybe the review exists already (another tab): show the real state
      refreshAll();
    },
  });

  const removeMine = useMutation({
    mutationFn: () =>
      apiClient(`/products/${productId}/reviews/mine`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("deleted"));
      setConfirmMine(false);
      closeForm();
      refreshAll();
    },
    onError: (error: Error) => {
      setConfirmMine(false);
      toast.error(error.message);
    },
  });

  const removeAsAdmin = useMutation({
    mutationFn: (reviewId: string) =>
      apiClient(`/products/${productId}/reviews/${reviewId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      toast.success(t("deleted"));
      setModerateId(null);
      refreshAll();
    },
    onError: (error: Error) => {
      setModerateId(null);
      toast.error(error.message);
    },
  });

  const startEdit = () => {
    if (!myReview) return;
    setRating(myReview.rating);
    setComment(myReview.comment);
    setFormError("");
    setEditing(true);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (save.isPending) return;

    const text = comment.trim();
    if (rating < 1) return setFormError(t("ratingRequired"));
    if (text.length > MAX_COMMENT) return setFormError(t("tooLong"));
    if (LINK_PATTERN.test(text)) return setFormError(t("noLinks"));

    setFormError("");
    save.mutate({ rating, comment: text });
  };

  const starLabel = (count: number) => t("starsOf", { count });
  const showForm = isCustomer && canReview && (!myReview || editing);
  const loginHref = `/login?redirect=${encodeURIComponent(
    `${pathname}#reviews`,
  )}`;

  // The left column (summary / invitation) exists only when it has something
  // to show; otherwise the form and the list use the whole width
  const showSummary = Boolean(summary && summary.count > 0);
  const showHint =
    (hydrated && !user) ||
    (isCustomer && mine.isSuccess && !canReview && !myReview);
  const hasSidebar = list.isLoading || showSummary || showHint;

  return (
    <section
      id="reviews"
      aria-labelledby="reviews-title"
      className="mt-10 scroll-mt-24 border-t border-border/70 pt-8 md:mt-14 md:pt-10"
    >
      <h2
        id="reviews-title"
        className="text-xl font-bold text-foreground sm:text-2xl"
      >
        {t("title")}
      </h2>

      <div
        className={cn(
          "mt-6 grid gap-8",
          hasSidebar && "lg:grid-cols-[18rem_1fr] lg:gap-12",
        )}
      >
        {/* ---------------- Summary + who may write ---------------- */}
        {hasSidebar && (
          <div className="space-y-6">
            {list.isLoading ? (
              <Skeleton className="h-32 w-full rounded-3xl" />
            ) : summary && summary.count > 0 ? (
              <div className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-black/[0.04]">
                <div className="flex items-end gap-3">
                  <span className="text-5xl font-bold leading-none tabular-nums text-foreground">
                    {summary.average.toFixed(1)}
                  </span>
                  <div className="pb-1">
                    <Stars value={summary.average} className="h-5" />
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("basedOn", { count: summary.count })}
                    </p>
                  </div>
                </div>

                <ul className="mt-5 space-y-1.5" aria-label={t("distribution")}>
                  {([5, 4, 3, 2, 1] as const).map((star) => {
                    const n = summary.distribution[String(star) as "1"] ?? 0;
                    const width = summary.count ? (n / summary.count) * 100 : 0;
                    return (
                      <li
                        key={star}
                        className="flex items-center gap-2 text-xs text-muted-foreground"
                      >
                        <span className="flex w-6 shrink-0 items-center gap-0.5 tabular-nums">
                          {star}
                          <Star
                            className="h-3 w-3 fill-amber text-amber"
                            aria-hidden="true"
                          />
                        </span>
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
                          <span
                            className="block h-full rounded-full bg-amber"
                            style={{ width: `${width}%` }}
                          />
                        </span>
                        <span className="w-7 shrink-0 text-end tabular-nums">
                          {n}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {/* The invitation, by who is looking */}
            {hydrated && !user && (
              <p className="rounded-2xl bg-peach px-4 py-3 text-sm text-foreground/80">
                {t("onlyBuyers")}{" "}
                <Link
                  href={loginHref}
                  className="font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {t("login")}
                </Link>
              </p>
            )}
            {isCustomer && mine.isSuccess && !canReview && !myReview && (
              <p className="rounded-2xl bg-peach px-4 py-3 text-sm text-foreground/80">
                {t("onlyBuyers")}
              </p>
            )}
          </div>
        )}

        {/* ---------------- Form, own review, list ---------------- */}
        <div className="min-w-0">
          {showForm && (
            <form
              onSubmit={submit}
              noValidate
              className="mb-8 rounded-3xl bg-white p-5 shadow-card ring-1 ring-black/[0.04] sm:p-6"
            >
              <h3 className="text-base font-semibold text-foreground">
                {myReview ? t("editTitle") : t("writeTitle")}
              </h3>

              <div className="mt-4">
                <StarPicker
                  value={rating}
                  onChange={(value) => {
                    setRating(value);
                    setFormError("");
                  }}
                  label={t("ratingLabel")}
                  starLabel={starLabel}
                  rtl={rtl}
                />
              </div>

              <div className="mt-4">
                <label
                  htmlFor="review-comment"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  {t("commentLabel")}
                </label>
                <Textarea
                  id="review-comment"
                  value={comment}
                  onChange={(e) => {
                    setComment(e.target.value);
                    setFormError("");
                  }}
                  rows={4}
                  maxLength={MAX_COMMENT + 200}
                  placeholder={t("commentPlaceholder")}
                  aria-invalid={Boolean(formError) || undefined}
                  aria-describedby="review-comment-help"
                  className="min-h-28 rounded-2xl bg-white px-4 py-3"
                />
                <div
                  id="review-comment-help"
                  className="mt-1.5 flex items-start justify-between gap-3 text-xs"
                >
                  <span
                    role={formError ? "alert" : undefined}
                    className={formError ? "text-destructive" : "invisible"}
                  >
                    {formError || "."}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 tabular-nums",
                      comment.length > MAX_COMMENT
                        ? "text-destructive"
                        : "text-muted-foreground",
                    )}
                  >
                    {comment.length}/{MAX_COMMENT}
                  </span>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  type="submit"
                  disabled={save.isPending}
                  className="h-11 rounded-full bg-primary px-6 font-semibold text-white shadow-flame hover:bg-primary/90"
                >
                  {save.isPending && (
                    <Loader2 className="me-2 h-4 w-4 animate-spin" />
                  )}
                  {myReview ? t("update") : t("submit")}
                </Button>
                {myReview && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={save.isPending}
                    onClick={closeForm}
                    className="h-11 rounded-full px-6"
                  >
                    {t("cancel")}
                  </Button>
                )}
              </div>
            </form>
          )}

          {/* My review (when I am not editing it) */}
          {isCustomer && myReview && !editing && (
            <div className="mb-8 rounded-3xl bg-peach p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-foreground">
                  {t("yourReview")}
                </h3>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-full bg-white"
                    onClick={startEdit}
                  >
                    {t("edit")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-full bg-white text-destructive hover:text-destructive"
                    onClick={() => setConfirmMine(true)}
                  >
                    {t("delete")}
                  </Button>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <Stars value={myReview.rating} />
                <span className="sr-only">
                  {t("starsOf", { count: myReview.rating })}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatDate(myReview.createdAt)}
                </span>
              </div>
              {myReview.comment && (
                <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-foreground/90">
                  {myReview.comment}
                </p>
              )}
            </div>
          )}

          {/* The list */}
          {list.isLoading ? (
            <ReviewsSkeleton />
          ) : list.isError ? (
            <div className="rounded-2xl bg-secondary/60 p-5 text-sm">
              <p className="text-muted-foreground">{t("loadError")}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 rounded-full"
                onClick={() => list.refetch()}
              >
                {t("retry")}
              </Button>
            </div>
          ) : reviews.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-3xl bg-secondary/40 px-6 py-12 text-center">
              <MessageSquare
                className="h-8 w-8 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-foreground">
                {t("empty")}
              </p>
              <p className="max-w-xs text-xs text-muted-foreground">
                {t("emptyHint")}
              </p>
            </div>
          ) : (
            <>
              <div className="mb-1 flex items-center justify-end gap-2">
                <label
                  htmlFor="reviews-sort"
                  className="text-xs text-muted-foreground"
                >
                  {t("sortLabel")}
                </label>
                <select
                  id="reviews-sort"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as Sort)}
                  className="h-9 rounded-full border border-border bg-white px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  <option value="newest">{t("sortNewest")}</option>
                  <option value="highest">{t("sortHighest")}</option>
                  <option value="lowest">{t("sortLowest")}</option>
                </select>
              </div>

              <ul aria-busy={list.isFetching && !list.isFetchingNextPage}>
                {reviews.map((review) => (
                  <ReviewItem
                    key={review._id}
                    review={review}
                    canModerate={isAdmin}
                    onModerate={setModerateId}
                  />
                ))}
              </ul>

              {list.hasNextPage && (
                <div className="mt-4 flex justify-center">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={list.isFetchingNextPage}
                    onClick={() => list.fetchNextPage()}
                    className="h-11 rounded-full px-8"
                  >
                    {list.isFetchingNextPage && (
                      <Loader2 className="me-2 h-4 w-4 animate-spin" />
                    )}
                    {t("loadMore")}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmMine}
        onOpenChange={setConfirmMine}
        title={t("deleteTitle")}
        description={t("deleteDesc")}
        confirmText={t("delete")}
        loading={removeMine.isPending}
        onConfirm={() => removeMine.mutate()}
      />
      <ConfirmDialog
        open={moderateId !== null}
        onOpenChange={(open) => !open && setModerateId(null)}
        title={t("deleteTitle")}
        description={t("deleteAdminDesc")}
        confirmText={t("delete")}
        loading={removeAsAdmin.isPending}
        onConfirm={() => moderateId && removeAsAdmin.mutate(moderateId)}
      />
    </section>
  );
}
