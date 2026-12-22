"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import {
  ChevronDown,
  ChevronUp,
  Edit,
  Eye,
  EyeOff,
  Images,
  Loader2,
  MoreHorizontal,
  Plus,
  Trash2,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { categoryName, type CategoryNode } from "@/lib/categories";
import { pickText } from "@/lib/hero";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import HeroSlideDialog, {
  type AdminHeroSlide,
  type HeroCategoryOption,
} from "@/components/dashboard/HeroSlideDialog";

const DEFAULT_SECONDS = 4;

export default function AdminHeroPage() {
  const t = useTranslations("Dashboard.hero");
  const tc = useTranslations("Dashboard.common");
  const locale = useLocale();
  const queryClient = useQueryClient();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AdminHeroSlide | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminHeroSlide | null>(null);
  const [seconds, setSeconds] = useState(String(DEFAULT_SECONDS));

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ["admin-hero"],
    queryFn: () => apiClient("/hero/manage"),
  });

  const slides: AdminHeroSlide[] = data?.data?.slides ?? [];
  const maxSlides: number = data?.data?.maxSlides ?? 8;
  const savedSeconds: number = data?.data?.autoplaySeconds ?? DEFAULT_SECONDS;
  const isFull = slides.length >= maxSlides;

  // The categories a button can open (main categories and their sub-categories)
  const { data: categoriesData } = useQuery({
    queryKey: ["hero-categories"],
    queryFn: () => apiClient("/categories"),
  });

  const categoryOptions: HeroCategoryOption[] = (
    (categoriesData?.data?.categories ?? []) as CategoryNode[]
  ).flatMap((main) => [
    { slug: main.slug, label: categoryName(main, locale) },
    ...(main.children ?? []).map((child) => ({
      slug: child.slug,
      label: `${categoryName(main, locale)} › ${categoryName(child, locale)}`,
    })),
  ]);

  // Show the saved speed in the field (also after it was saved)
  useEffect(() => {
    setSeconds(String(savedSeconds));
  }, [savedSeconds]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-hero"] });
  };

  const reorderMutation = useMutation({
    mutationFn: (ids: string[]) =>
      apiClient("/hero/reorder", {
        method: "PATCH",
        body: JSON.stringify({ ids }),
      }),
    onSuccess: refresh,
    onError: (error: any) => {
      refresh();
      toast.error(error.message || tc("error"));
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (slide: AdminHeroSlide) =>
      apiClient(`/hero/${slide._id}`, {
        method: "PUT",
        body: JSON.stringify({ isActive: !slide.isActive }),
      }),
    onSuccess: () => {
      refresh();
      toast.success(t("statusUpdated"));
    },
    onError: (error: any) => toast.error(error.message || tc("error")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient(`/hero/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      setDeleteTarget(null);
      toast.success(t("deleted"));
    },
    onError: (error: any) => {
      setDeleteTarget(null);
      toast.error(error.message || tc("error"));
    },
  });

  const speedMutation = useMutation({
    mutationFn: (value: number) =>
      apiClient("/hero/settings", {
        method: "PUT",
        body: JSON.stringify({ autoplaySeconds: value }),
      }),
    onSuccess: () => {
      refresh();
      toast.success(t("speedSaved"));
    },
    onError: (error: any) => toast.error(error.message || tc("error")),
  });

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= slides.length) return;
    const ids = slides.map((slide) => slide._id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    reorderMutation.mutate(ids);
  };

  const saveSpeed = () => {
    const value = Number(seconds);
    if (!Number.isInteger(value) || value < 2 || value > 15) {
      toast.error(t("speedRange"));
      return;
    }
    speedMutation.mutate(value);
  };

  const openCreate = () => {
    setEditing(null);
    setIsDialogOpen(true);
  };

  const openEdit = (slide: AdminHeroSlide) => {
    setEditing(slide);
    setIsDialogOpen(true);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>

        <Button
          onClick={openCreate}
          disabled={isFull || isLoading}
          className="h-10 bg-primary px-4 text-white hover:bg-primary/90"
        >
          <Plus className="me-2 h-4 w-4" />
          {t("addSlide")}
        </Button>
      </div>

      <div className="rounded-xl border border-border bg-white p-4 text-sm text-muted-foreground shadow-sm">
        <p>{t("notice")}</p>
        {isFull && (
          <p className="mt-2 font-medium text-foreground">
            {t("limitReached", { max: maxSlides })}
          </p>
        )}
      </div>

      {/* Slide speed */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-white p-4 shadow-sm sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-semibold">{t("speedTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("speedHint")}</p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            min={2}
            max={15}
            inputMode="numeric"
            aria-label={t("speedTitle")}
            value={seconds}
            onChange={(e) => setSeconds(e.target.value)}
            className="w-24"
          />
          <span className="text-sm text-muted-foreground">{t("seconds")}</span>
          <Button
            onClick={saveSpeed}
            disabled={
              speedMutation.isPending || seconds === String(savedSeconds)
            }
            className="bg-primary text-white hover:bg-primary/90"
          >
            {speedMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            {tc("save")}
          </Button>
        </div>
      </div>

      {/* Slides */}
      {isLoading ? (
        <div className="flex h-64 flex-col items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="mt-2 text-sm text-muted-foreground">{t("loading")}</p>
        </div>
      ) : isError ? (
        <div className="flex h-64 items-center justify-center text-destructive">
          {tc("loadError")}
        </div>
      ) : slides.length === 0 ? (
        <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-white text-center text-muted-foreground">
          <Images className="mb-4 h-12 w-12 text-secondary-foreground/50" />
          <p className="text-lg font-medium text-foreground">{t("empty")}</p>
          <p className="mt-1 max-w-md px-4 text-sm">{t("emptyHint")}</p>
        </div>
      ) : (
        <ul
          className={`flex flex-col gap-3 ${
            isFetching ? "opacity-60 transition-opacity" : ""
          }`}
        >
          {slides.map((slide, index) => {
            const second = pickText(slide.secondary?.label, locale);

            return (
              <li
                key={slide._id}
                className="flex flex-col gap-4 rounded-xl border border-border bg-white p-3 shadow-sm sm:flex-row sm:items-center"
              >
                <div className="relative aspect-[16/7] w-full shrink-0 overflow-hidden rounded-lg bg-night sm:w-56">
                  <Image
                    src={slide.image}
                    alt=""
                    fill
                    unoptimized
                    sizes="224px"
                    className={`object-cover ${
                      slide.isActive ? "" : "opacity-40"
                    }`}
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {t("position", { n: index + 1 })}
                    </span>
                    {slide.isActive ? (
                      <Badge className="bg-green-100 text-green-700 hover:bg-green-100">
                        {t("visible")}
                      </Badge>
                    ) : (
                      <Badge variant="secondary">{t("hidden")}</Badge>
                    )}
                  </div>
                  <p className="truncate text-base font-bold">
                    {pickText(slide.title, locale)}
                  </p>
                  <p
                    className="truncate text-xs text-muted-foreground"
                    dir="ltr"
                  >
                    {slide.title.ar} · {slide.title.fr} · {slide.title.en}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {t("buttons", {
                      first: pickText(slide.primary?.label, locale),
                      second: second || "—",
                    })}
                  </p>
                </div>

                <div className="flex items-center gap-1 self-end sm:self-center">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={t("moveUp")}
                    disabled={index === 0 || reorderMutation.isPending}
                    onClick={() => move(index, -1)}
                  >
                    <ChevronUp className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={t("moveDown")}
                    disabled={
                      index === slides.length - 1 || reorderMutation.isPending
                    }
                    onClick={() => move(index, 1)}
                  >
                    <ChevronDown className="h-4 w-4" />
                  </Button>

                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label={tc("actions")}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                    >
                      <MoreHorizontal className="h-5 w-5" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52">
                      <DropdownMenuItem
                        className="cursor-pointer"
                        onClick={() => openEdit(slide)}
                      >
                        <Edit className="me-2 h-4 w-4" />
                        {tc("edit")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="cursor-pointer"
                        onClick={() => toggleMutation.mutate(slide)}
                        disabled={toggleMutation.isPending}
                      >
                        {slide.isActive ? (
                          <EyeOff className="me-2 h-4 w-4" />
                        ) : (
                          <Eye className="me-2 h-4 w-4" />
                        )}
                        {slide.isActive ? t("hide") : t("show")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive"
                        onClick={() => setDeleteTarget(slide)}
                      >
                        <Trash2 className="me-2 h-4 w-4" />
                        {tc("delete")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <HeroSlideDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        slide={editing}
        categories={categoryOptions}
        onSaved={() => {
          refresh();
          setIsDialogOpen(false);
        }}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("deleteTitle")}
        description={t("deleteDescription", {
          name: deleteTarget ? pickText(deleteTarget.title, locale) : "",
        })}
        confirmText={tc("delete")}
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget._id)}
      />
    </div>
  );
}
