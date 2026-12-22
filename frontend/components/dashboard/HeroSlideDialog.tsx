"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import { Loader2, Upload } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { useForm, type FieldPath, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import {
  IMAGE_ACCEPT,
  deleteUploadedImage,
  uploadImage,
  validateImageFile,
} from "@/lib/upload";
import {
  HERO_PATH_REGEX,
  HERO_TARGET_KINDS,
  type HeroButton,
  type HeroTargetKind,
  type HeroText,
} from "@/lib/hero";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// A slide as the admin API sends it (GET /api/hero/manage)
export type AdminHeroSlide = {
  _id: string;
  image: string;
  badge?: HeroText;
  title: HeroText;
  subtitle?: HeroText;
  primary: HeroButton;
  secondary?: HeroButton;
  order: number;
  isActive: boolean;
};

export type HeroCategoryOption = { slug: string; label: string };

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// The messages come from the translations, so the schema is built per language
type SchemaMessages = {
  required: string;
  max: (n: number) => string;
  allThree: string;
  category: string;
  path: string;
};

const makeSchema = (m: SchemaMessages) => {
  const required = (max: number) =>
    z.string().trim().min(1, m.required).max(max, m.max(max));
  const optional = (max: number) => z.string().trim().max(max, m.max(max));

  return z
    .object({
      titleAr: required(80),
      titleFr: required(80),
      titleEn: required(80),
      badgeAr: optional(40),
      badgeFr: optional(40),
      badgeEn: optional(40),
      subtitleAr: optional(200),
      subtitleFr: optional(200),
      subtitleEn: optional(200),
      primaryAr: required(30),
      primaryFr: required(30),
      primaryEn: required(30),
      primaryKind: z.enum(HERO_TARGET_KINDS),
      primaryValue: z.string().trim().max(200),
      secondaryAr: optional(30),
      secondaryFr: optional(30),
      secondaryEn: optional(30),
      secondaryKind: z.enum(HERO_TARGET_KINDS),
      secondaryValue: z.string().trim().max(200),
      isActive: z.boolean(),
    })
    .superRefine((v, ctx) => {
      // An optional text is empty in the three languages, or filled in all three
      for (const base of ["badge", "subtitle", "secondary"] as const) {
        const keys = [`${base}Ar`, `${base}Fr`, `${base}En`] as const;
        const filled = keys.filter((key) => v[key] !== "").length;
        if (filled > 0 && filled < 3) {
          for (const key of keys) {
            if (v[key] === "") {
              ctx.addIssue({ code: "custom", path: [key], message: m.allThree });
            }
          }
        }
      }

      const checkTarget = (
        kind: HeroTargetKind,
        value: string,
        field: "primaryValue" | "secondaryValue"
      ) => {
        if (kind === "category" && !SLUG_REGEX.test(value)) {
          ctx.addIssue({ code: "custom", path: [field], message: m.category });
        }
        if (kind === "path" && !HERO_PATH_REGEX.test(value)) {
          ctx.addIssue({ code: "custom", path: [field], message: m.path });
        }
      };

      checkTarget(v.primaryKind, v.primaryValue, "primaryValue");
      // The second button only exists when it has a text
      if (v.secondaryAr || v.secondaryFr || v.secondaryEn) {
        checkTarget(v.secondaryKind, v.secondaryValue, "secondaryValue");
      }
    });
};

type HeroFormValues = z.infer<ReturnType<typeof makeSchema>>;

const EMPTY_VALUES: HeroFormValues = {
  titleAr: "",
  titleFr: "",
  titleEn: "",
  badgeAr: "",
  badgeFr: "",
  badgeEn: "",
  subtitleAr: "",
  subtitleFr: "",
  subtitleEn: "",
  primaryAr: "",
  primaryFr: "",
  primaryEn: "",
  primaryKind: "products",
  primaryValue: "",
  secondaryAr: "",
  secondaryFr: "",
  secondaryEn: "",
  secondaryKind: "products",
  secondaryValue: "",
  isActive: true,
};

const valuesFromSlide = (slide: AdminHeroSlide): HeroFormValues => ({
  titleAr: slide.title?.ar ?? "",
  titleFr: slide.title?.fr ?? "",
  titleEn: slide.title?.en ?? "",
  badgeAr: slide.badge?.ar ?? "",
  badgeFr: slide.badge?.fr ?? "",
  badgeEn: slide.badge?.en ?? "",
  subtitleAr: slide.subtitle?.ar ?? "",
  subtitleFr: slide.subtitle?.fr ?? "",
  subtitleEn: slide.subtitle?.en ?? "",
  primaryAr: slide.primary?.label?.ar ?? "",
  primaryFr: slide.primary?.label?.fr ?? "",
  primaryEn: slide.primary?.label?.en ?? "",
  primaryKind: slide.primary?.target?.kind ?? "products",
  primaryValue: slide.primary?.target?.value ?? "",
  secondaryAr: slide.secondary?.label?.ar ?? "",
  secondaryFr: slide.secondary?.label?.fr ?? "",
  secondaryEn: slide.secondary?.label?.en ?? "",
  secondaryKind: slide.secondary?.target?.kind ?? "products",
  secondaryValue: slide.secondary?.target?.value ?? "",
  isActive: slide.isActive,
});

const targetBody = (kind: HeroTargetKind, value: string) =>
  kind === "category" || kind === "path"
    ? { kind, value: value.trim() }
    : { kind };

const buildBody = (v: HeroFormValues, image: string) => {
  const hasSecondary = !!(v.secondaryAr || v.secondaryFr || v.secondaryEn);

  return {
    image,
    badge: { ar: v.badgeAr, fr: v.badgeFr, en: v.badgeEn },
    title: { ar: v.titleAr, fr: v.titleFr, en: v.titleEn },
    subtitle: { ar: v.subtitleAr, fr: v.subtitleFr, en: v.subtitleEn },
    primary: {
      label: { ar: v.primaryAr, fr: v.primaryFr, en: v.primaryEn },
      target: targetBody(v.primaryKind, v.primaryValue),
    },
    secondary: {
      label: { ar: v.secondaryAr, fr: v.secondaryFr, en: v.secondaryEn },
      target: hasSecondary
        ? targetBody(v.secondaryKind, v.secondaryValue)
        : { kind: "products" as const },
    },
    isActive: v.isActive,
  };
};

const LANGS = [
  { code: "Ar", dir: "rtl" },
  { code: "Fr", dir: "ltr" },
  { code: "En", dir: "ltr" },
] as const;

type TextBase = "title" | "badge" | "subtitle" | "primary" | "secondary";

// One text, written in the three languages of the site
function TripleField({
  form,
  base,
  label,
  hint,
  multiline = false,
}: {
  form: UseFormReturn<HeroFormValues>;
  base: TextBase;
  label: string;
  hint?: string;
  multiline?: boolean;
}) {
  const t = useTranslations("Dashboard.hero");
  const langLabel = {
    Ar: t("langAr"),
    Fr: t("langFr"),
    En: t("langEn"),
  };

  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {LANGS.map((lang) => (
          <FormField
            key={lang.code}
            control={form.control}
            name={`${base}${lang.code}` as FieldPath<HeroFormValues>}
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs font-normal text-muted-foreground">
                  {langLabel[lang.code]}
                </FormLabel>
                <FormControl>
                  {multiline ? (
                    <Textarea
                      rows={3}
                      dir={lang.dir}
                      name={field.name}
                      ref={field.ref}
                      value={String(field.value ?? "")}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                    />
                  ) : (
                    <Input
                      dir={lang.dir}
                      name={field.name}
                      ref={field.ref}
                      value={String(field.value ?? "")}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                    />
                  )}
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        ))}
      </div>
    </div>
  );
}

// Where a button opens: the whole store, a category, the shops, a page...
function TargetField({
  form,
  kindName,
  valueName,
  label,
  categories,
}: {
  form: UseFormReturn<HeroFormValues>;
  kindName: "primaryKind" | "secondaryKind";
  valueName: "primaryValue" | "secondaryValue";
  label: string;
  categories: HeroCategoryOption[];
}) {
  const t = useTranslations("Dashboard.hero");
  const kind = form.watch(kindName);
  const value = form.watch(valueName);

  const kindItems = HERO_TARGET_KINDS.map((k) => ({
    value: k,
    label: t(`target_${k}`),
  }));

  // A category that was hidden since stays visible here, so nothing is lost
  const categoryItems = [
    { value: "none", label: t("chooseCategory") },
    ...categories.map((c) => ({ value: c.slug, label: c.label })),
    ...(value && !categories.some((c) => c.slug === value)
      ? [{ value, label: value }]
      : []),
  ];

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <div className="grid gap-3 md:grid-cols-2">
        <FormField
          control={form.control}
          name={kindName}
          render={({ field }) => (
            <FormItem>
              <Select
                items={kindItems}
                value={field.value}
                onValueChange={(next) => {
                  field.onChange(next);
                  form.setValue(valueName, "");
                }}
              >
                <FormControl>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {kindItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        {kind === "category" && (
          <FormField
            control={form.control}
            name={valueName}
            render={({ field }) => (
              <FormItem>
                <Select
                  items={categoryItems}
                  value={field.value || "none"}
                  onValueChange={(next) =>
                    field.onChange(!next || next === "none" ? "" : next)
                  }
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {categoryItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        {kind === "path" && (
          <FormField
            control={form.control}
            name={valueName}
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Input
                    dir="ltr"
                    placeholder="/products?search=shoes"
                    name={field.name}
                    ref={field.ref}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                </FormControl>
                <p className="text-xs text-muted-foreground">
                  {t("pathHint")}
                </p>
                <FormMessage />
              </FormItem>
            )}
          />
        )}
      </div>
    </div>
  );
}

export default function HeroSlideDialog({
  open,
  onOpenChange,
  slide,
  categories,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // null = a new slide
  slide: AdminHeroSlide | null;
  categories: HeroCategoryOption[];
  onSaved: () => void;
}) {
  const t = useTranslations("Dashboard.hero");
  const tc = useTranslations("Dashboard.common");
  const locale = useLocale();

  const [image, setImage] = useState("");
  const [imageMissing, setImageMissing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  // Photos uploaded in this window and not saved yet: removed if it is closed
  const sessionUploads = useRef(new Set<string>());

  const schema = useMemo(
    () =>
      makeSchema({
        required: t("required"),
        max: (n) => t("max", { n }),
        allThree: t("allThree"),
        category: t("categoryRequired"),
        path: t("pathFormat"),
      }),
    [t]
  );

  const form = useForm<HeroFormValues>({
    resolver: zodResolver(schema),
    defaultValues: EMPTY_VALUES,
  });

  // Fill the form every time the window opens
  useEffect(() => {
    if (!open) return;
    form.reset(slide ? valuesFromSlide(slide) : EMPTY_VALUES);
    setImage(slide?.image ?? "");
    setImageMissing(false);
    sessionUploads.current.clear();
  }, [open, slide, form]);

  const discardUnsavedUploads = () => {
    sessionUploads.current.forEach((url) => void deleteUploadedImage(url));
    sessionUploads.current.clear();
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) discardUnsavedUploads();
    onOpenChange(next);
  };

  const handleImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow choosing the same file again
    if (!file) return;

    const problem = validateImageFile(file, tc);
    if (problem) {
      toast.error(problem);
      return;
    }

    setIsUploading(true);
    try {
      const url = await uploadImage(file);
      // The photo replaced here was uploaded in this window: it is not needed
      if (image && sessionUploads.current.delete(image)) {
        void deleteUploadedImage(image);
      }
      sessionUploads.current.add(url);
      setImage(url);
      setImageMissing(false);
    } catch (error: any) {
      toast.error(error.message || tc("uploadFailed"));
    } finally {
      setIsUploading(false);
    }
  };

  const saveMutation = useMutation({
    mutationFn: (body: ReturnType<typeof buildBody>) =>
      slide
        ? apiClient(`/hero/${slide._id}`, {
            method: "PUT",
            body: JSON.stringify(body),
          })
        : apiClient("/hero", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      // The photos now belong to the slide: keep them
      sessionUploads.current.clear();
      toast.success(slide ? t("updated") : t("created"));
      onSaved();
    },
    onError: (error: any) => toast.error(error.message || tc("error")),
  });

  const onSubmit = (values: HeroFormValues) => {
    if (!image) {
      setImageMissing(true);
      toast.error(t("imageRequired"));
      return;
    }
    saveMutation.mutate(buildBody(values, image));
  };

  // What the visitor will roughly see, in the language of the dashboard
  const langKey = locale === "fr" ? "Fr" : locale === "en" ? "En" : "Ar";
  const live = form.watch();
  const liveText = (base: TextBase) =>
    String(live[`${base}${langKey}` as keyof HeroFormValues] ?? "");

  const isSaving = saveMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{slide ? t("editSlide") : t("newSlide")}</DialogTitle>
          <DialogDescription>{t("formHint")}</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit, () =>
              toast.error(t("checkFields"))
            )}
            className="space-y-6"
          >
            {/* Photo + preview */}
            <div className="space-y-2">
              <p className="text-sm font-medium">{t("photo")}</p>
              <p className="text-xs text-muted-foreground">{t("photoHint")}</p>

              <div
                className={`relative aspect-[16/7] w-full overflow-hidden rounded-xl bg-night ${
                  imageMissing ? "ring-2 ring-destructive" : ""
                }`}
              >
                {image ? (
                  <Image
                    src={image}
                    alt=""
                    fill
                    unoptimized
                    sizes="720px"
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-white/70">
                    {t("noPhoto")}
                  </div>
                )}

                {/* Same shading and text place as the home page */}
                <div className="absolute inset-0 bg-linear-to-t from-night/90 via-night/45 to-night/5 md:bg-linear-to-r md:rtl:bg-linear-to-l md:from-night/85 md:via-night/45 md:to-transparent" />
                <div className="relative z-10 flex h-full flex-col justify-end gap-1.5 p-4 text-white md:max-w-[60%] md:justify-center md:p-6">
                  {liveText("badge") && (
                    <span className="inline-flex w-fit items-center rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-semibold ring-1 ring-white/25 sm:text-xs">
                      {liveText("badge")}
                    </span>
                  )}
                  <p className="line-clamp-2 text-lg font-bold leading-tight sm:text-2xl">
                    {liveText("title")}
                  </p>
                  {liveText("subtitle") && (
                    <p className="line-clamp-2 text-xs text-white/80 sm:text-sm">
                      {liveText("subtitle")}
                    </p>
                  )}
                  <div className="mt-1 flex flex-wrap gap-2">
                    {liveText("primary") && (
                      <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold">
                        {liveText("primary")}
                      </span>
                    )}
                    {liveText("secondary") && (
                      <span className="rounded-full bg-white/15 px-3 py-1 text-xs ring-1 ring-white/30">
                        {liveText("secondary")}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border bg-white px-3 text-sm font-medium transition-colors hover:bg-secondary/50 focus-within:ring-2 focus-within:ring-ring">
                  {isUploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  {image ? t("replacePhoto") : t("uploadPhoto")}
                  <input
                    type="file"
                    accept={IMAGE_ACCEPT}
                    className="sr-only"
                    onChange={handleImage}
                    disabled={isUploading || isSaving}
                  />
                </label>
                {imageMissing && (
                  <p className="text-sm text-destructive">
                    {t("imageRequired")}
                  </p>
                )}
              </div>
            </div>

            <TripleField form={form} base="badge" label={t("badge")} hint={t("badgeHint")} />
            <TripleField form={form} base="title" label={t("titleField")} />
            <TripleField
              form={form}
              base="subtitle"
              label={t("subtitleField")}
              multiline
            />

            <div className="space-y-4 rounded-xl border border-border p-4">
              <TripleField form={form} base="primary" label={t("primaryText")} />
              <TargetField
                form={form}
                kindName="primaryKind"
                valueName="primaryValue"
                label={t("primaryOpens")}
                categories={categories}
              />
            </div>

            <div className="space-y-4 rounded-xl border border-border p-4">
              <TripleField
                form={form}
                base="secondary"
                label={t("secondaryText")}
                hint={t("secondaryHint")}
              />
              <TargetField
                form={form}
                kindName="secondaryKind"
                valueName="secondaryValue"
                label={t("secondaryOpens")}
                categories={categories}
              />
            </div>

            <FormField
              control={form.control}
              name="isActive"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center gap-2 space-y-0">
                  <FormControl>
                    <input
                      type="checkbox"
                      checked={field.value}
                      onChange={(e) => field.onChange(e.target.checked)}
                      className="h-4 w-4 cursor-pointer accent-primary"
                    />
                  </FormControl>
                  <FormLabel className="cursor-pointer">
                    {t("showOnHome")}
                  </FormLabel>
                </FormItem>
              )}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={isSaving}
              >
                {tc("cancel")}
              </Button>
              <Button
                type="submit"
                className="bg-primary text-white hover:bg-primary/90"
                disabled={isSaving || isUploading}
              >
                {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                {slide ? tc("saveChanges") : t("addConfirm")}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
