"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Loader2, Upload, X } from "lucide-react";
import Image from "next/image";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { makeProductSchema, ProductValues } from "@/lib/validations/product";
import {
  AUDIENCES,
  categoryName,
  type CategoryNode,
} from "@/lib/categories";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import {
  IMAGE_ACCEPT,
  uploadImage,
  validateImageFile,
  deleteUploadedImage,
} from "@/lib/upload";
import VariantManager, { makeSku } from "@/components/dashboard/VariantManager";
import AiProductWriter from "@/components/dashboard/AiProductWriter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";

const MAX_IMAGES = 5;

// The description has one tab per language (Arabic is required)
const DESCRIPTION_TABS = [
  { lang: "ar", required: true, dir: "rtl" },
  { lang: "fr", required: false, dir: "ltr" },
  { lang: "en", required: false, dir: "ltr" },
] as const;

const emptyValues = (): ProductValues => ({
  name: "",
  nameTranslations: { fr: "", en: "" },
  description: { ar: "", fr: "", en: "" },
  category: "",
  subCategory: null,
  audience: null,
  brand: "",
  basePrice: 0,
  images: [],
  options: [],
  // a simple product always has exactly one variant without attributes
  variants: [
    { sku: makeSku(), attributes: {}, price: 0, stock: 0, images: [] },
  ],
  status: "active",
});

// Cleans the values right before they are sent to the backend
function normalize(values: ProductValues): ProductValues {
  const options = values.options
    .map((o) => ({
      name: o.name.trim(),
      values: o.values.map((v) => v.trim()).filter(Boolean),
    }))
    .filter((o) => o.values.length > 0);

  // No options: one simple variant that uses the base price
  if (options.length === 0) {
    const first = values.variants[0];
    return {
      ...values,
      options,
      variants: [
        {
          sku: first?.sku || makeSku(),
          attributes: {},
          price: values.basePrice,
          stock: first?.stock ?? 0,
          images: first?.images ?? [],
        },
      ],
    };
  }

  return { ...values, options };
}

// Finds the first readable error message inside react-hook-form's errors
function firstErrorMessage(errors: any): string | null {
  for (const key of Object.keys(errors ?? {})) {
    const value = errors[key];
    if (!value || key === "ref") continue;
    if (typeof value.message === "string") return value.message;
    const nested = firstErrorMessage(value);
    if (nested) return nested;
  }
  return null;
}

interface ProductFormProps {
  initialValues?: ProductValues;
  title: string;
  subtitle: string;
  submitLabel: string;
  // Should THROW if saving fails (the form shows the error as a toast)
  onSubmit: (values: ProductValues) => Promise<void>;
}

export default function ProductForm({
  initialValues,
  title,
  subtitle,
  submitLabel,
  onSubmit,
}: ProductFormProps) {
  const t = useTranslations("Dashboard.productForm");
  const tc = useTranslations("Dashboard.common");
  const tAudience = useTranslations("Products.audience");
  const locale = useLocale();

  const tabLabels = {
    ar: t("arabic"),
    fr: t("french"),
    en: t("english"),
  } as const;
  const tabPlaceholders = {
    ar: t("descriptionPlaceholder"),
    fr: t("descriptionOptional"),
    en: t("descriptionOptional"),
  } as const;
  const router = useRouter();
  const [isUploading, setIsUploading] = useState(false);
  const [defaults] = useState(() => initialValues ?? emptyValues());

  // Images uploaded during THIS visit and not saved yet.
  // If the user removes them or cancels, we delete them from Cloudinary.
  const sessionUploads = useRef<Set<string>>(new Set());

  const tv = useTranslations("Dashboard.productValidation");
  const productSchema = useMemo(() => makeProductSchema(tv), [tv]);

  const form = useForm<ProductValues>({
    resolver: zodResolver(productSchema),
    defaultValues: defaults,
  });

  const images = form.watch("images");

  // Description language tabs
  const [descLang, setDescLang] = useState<"ar" | "fr" | "en">("ar");
  const description = form.watch("description");
  const descriptionErrors = form.formState.errors.description;

  // Categories from the server (active ones only)
  const { data: categoriesData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiClient("/categories"),
    staleTime: 5 * 60 * 1000,
  });
  const categoryTree: CategoryNode[] = categoriesData?.data?.categories ?? [];

  // Brands that already exist: suggested while typing, so that the same brand
  // is always written the same way
  const { data: brandsData } = useQuery({
    queryKey: ["brands"],
    queryFn: () => apiClient("/products/brands"),
    staleTime: 5 * 60 * 1000,
  });
  const brandSuggestions: { name: string }[] = brandsData?.data?.brands ?? [];

  const selectedCategoryId = form.watch("category");
  const selectedSubCategoryId = form.watch("subCategory");
  const selectedMain = categoryTree.find((c) => c._id === selectedCategoryId);
  const subCategories = selectedMain?.children ?? [];

  // Items for the selects. If the product's current category was hidden later,
  // keep it in the list so the form can still show it.
  const categoryItems = [
    ...categoryTree.map((c) => ({ value: c._id, label: categoryName(c, locale) })),
    ...(categoriesData && selectedCategoryId && !selectedMain
      ? [{ value: selectedCategoryId, label: t("hiddenCategory") }]
      : []),
  ];
  const subCategoryItems = [
    ...subCategories.map((c) => ({ value: c._id, label: categoryName(c, locale) })),
    ...(selectedSubCategoryId &&
    !subCategories.some((c) => c._id === selectedSubCategoryId)
      ? [{ value: selectedSubCategoryId, label: t("hiddenSubCategory") }]
      : []),
  ];
  const audienceItems = [
    { value: "none", label: tc("notSpecified") },
    ...AUDIENCES.map((a) => ({ value: a, label: tAudience(a) })),
  ];

  const trackUpload = (url: string) => {
    sessionUploads.current.add(url);
  };

  const forgetAndDelete = (url: string) => {
    if (sessionUploads.current.delete(url)) {
      void deleteUploadedImage(url);
    }
  };

  const cleanupAndLeave = () => {
    sessionUploads.current.forEach((url) => void deleteUploadedImage(url));
    sessionUploads.current.clear();
    router.back();
  };

  // Several files at once, checked BEFORE uploading
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ""; // allow choosing the same file again
    if (files.length === 0) return;

    const slots = MAX_IMAGES - form.getValues("images").length;
    if (slots <= 0) return;
    if (files.length > slots) {
      toast.warning(
        t("imageSlots", { slots, max: MAX_IMAGES })
      );
    }

    const valid: File[] = [];
    for (const file of files.slice(0, slots)) {
      const problem = validateImageFile(file, tc);
      if (problem) toast.error(problem);
      else valid.push(file);
    }
    if (valid.length === 0) return;

    setIsUploading(true);
    const uploaded: string[] = [];
    for (const file of valid) {
      try {
        const url = await uploadImage(file);
        trackUpload(url);
        uploaded.push(url);
      } catch (error: any) {
        toast.error(`${file.name}: ${error.message || tc("uploadFailed")}`);
      }
    }
    if (uploaded.length > 0) {
      form.setValue("images", [...form.getValues("images"), ...uploaded], {
        shouldValidate: true,
      });
    }
    setIsUploading(false);
  };

  const removeImage = (index: number) => {
    const current = form.getValues("images");
    const removed = current[index];
    form.setValue(
      "images",
      current.filter((_, i) => i !== index),
      { shouldValidate: true }
    );
    if (removed) forgetAndDelete(removed);
  };

  const handleValid = async (values: ProductValues) => {
    // A main category that has sub-categories needs one of them
    const main = categoryTree.find((c) => c._id === values.category);
    if (main && (main.children?.length ?? 0) > 0 && !values.subCategory) {
      form.setError("subCategory", { message: t("chooseSub") });
      toast.error(t("chooseSub"));
      return;
    }

    try {
      await onSubmit(normalize(values));
      // Saved: these images now belong to the product, keep them
      sessionUploads.current.clear();
    } catch (error: any) {
      toast.error(error.message || t("saveError"));
    }
  };

  const handleInvalid = (errors: FieldErrors<ProductValues>) => {
    // Show the description tab that has the problem
    if (errors.description?.ar) setDescLang("ar");
    toast.error(firstErrorMessage(errors) || t("reviewFields"));
  };

  return (
    <div className="flex flex-col gap-6 w-full max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="flex items-center gap-4 mb-4">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("back")}
          onClick={cleanupAndLeave}
        >
          <ArrowRight className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
      </div>

      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(handleValid, handleInvalid)}
          className="space-y-8"
        >
          {/* Card 1: Basic Info */}
          <Card>
            <CardHeader>
              <CardTitle>{t("basicInfo")}</CardTitle>
              <CardDescription>{t("basicHint")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <AiProductWriter form={form} categoryTree={categoryTree} />

              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{tc("productName")}</FormLabel>
                    <FormControl>
                      <Input placeholder={t("namePlaceholder")} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="nameTranslations.fr"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("nameFr")}</FormLabel>
                      <FormControl>
                        <Input
                          dir="ltr"
                          maxLength={150}
                          placeholder={t("nameFrPlaceholder")}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="nameTranslations.en"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("nameEn")}</FormLabel>
                      <FormControl>
                        <Input
                          dir="ltr"
                          maxLength={150}
                          placeholder={t("nameEnPlaceholder")}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  {t("nameTranslationsHint")}
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-sm font-medium leading-none">{t("description")}</span>

                <div
                  className="flex flex-wrap gap-2"
                  role="tablist"
                  aria-label={t("descriptionLanguage")}
                >
                  {DESCRIPTION_TABS.map((tab) => {
                    const active = descLang === tab.lang;
                    const filled = !!description?.[tab.lang]?.trim();
                    const hasError = !!descriptionErrors?.[tab.lang];
                    return (
                      <Button
                        key={tab.lang}
                        type="button"
                        role="tab"
                        id={`description-tab-${tab.lang}`}
                        aria-controls={`description-panel-${tab.lang}`}
                        aria-selected={active}
                        size="sm"
                        variant={active ? "default" : "outline"}
                        onClick={() => setDescLang(tab.lang)}
                        className="gap-2"
                      >
                        {tabLabels[tab.lang]}
                        {tab.required && " *"}
                        {hasError ? (
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full bg-destructive"
                          />
                        ) : filled ? (
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full bg-green-500"
                          />
                        ) : null}
                      </Button>
                    );
                  })}
                </div>

                {/* All three stay mounted (so nothing is lost); only one is visible */}
                {DESCRIPTION_TABS.map((tab) => (
                  <div
                    key={tab.lang}
                    id={`description-panel-${tab.lang}`}
                    role="tabpanel"
                    aria-labelledby={`description-tab-${tab.lang}`}
                    hidden={descLang !== tab.lang}
                  >
                    <FormField
                      control={form.control}
                      name={`description.${tab.lang}` as const}
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <Textarea
                              aria-label={t("descriptionLabel", { language: tabLabels[tab.lang] })}
                              dir={tab.dir}
                              placeholder={tabPlaceholders[tab.lang]}
                              className="min-h-[120px]"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                ))}

                <p className="text-xs text-muted-foreground">
                  {t("descriptionHint")}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="category"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{tc("category")}</FormLabel>
                      <Select
                        items={categoryItems}
                        value={field.value}
                        onValueChange={(value) => {
                          field.onChange(value);
                          // a new main category means the old sub-category no longer fits
                          form.setValue("subCategory", null);
                        }}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder={tc("chooseCategory")} />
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

                {subCategories.length > 0 && (
                  <FormField
                    control={form.control}
                    name="subCategory"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("subCategory")}</FormLabel>
                        <Select
                          items={subCategoryItems}
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder={t("chooseSub")} />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {subCategoryItems.map((item) => (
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

                <FormField
                  control={form.control}
                  name="audience"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("audience")}</FormLabel>
                      <Select
                        items={audienceItems}
                        value={field.value ?? "none"}
                        onValueChange={(value) =>
                          field.onChange(value === "none" ? null : value)
                        }
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder={tc("notSpecified")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {audienceItems.map((item) => (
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

                <FormField
                  control={form.control}
                  name="brand"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("brand")}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t("brandPlaceholder")}
                          maxLength={60}
                          list="brand-suggestions"
                          autoComplete="off"
                          {...field}
                        />
                      </FormControl>
                      <datalist id="brand-suggestions">
                        {brandSuggestions.map((brand) => (
                          <option key={brand.name} value={brand.name} />
                        ))}
                      </datalist>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="basePrice"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("basePrice")}</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={1}
                          placeholder="2500"
                          name={field.name}
                          ref={field.ref}
                          onBlur={field.onBlur}
                          value={field.value || ""}
                          onChange={(e) =>
                            field.onChange(
                              e.target.value === "" ? 0 : e.target.valueAsNumber
                            )
                          }
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("productStatus")}</FormLabel>
                      <Select
                        items={[
                          { value: "active", label: t("statusActive") },
                          { value: "draft", label: t("statusDraft") },
                        ]}
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder={t("chooseStatus")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="active">{t("statusActive")}</SelectItem>
                          <SelectItem value="draft">{t("statusDraft")}</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        {t("statusHint")}
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </CardContent>
          </Card>

          {/* Card 2: Images */}
          <Card>
            <CardHeader>
              <CardTitle>{t("images")}</CardTitle>
              <CardDescription>
                {t("imagesHint", { max: MAX_IMAGES })}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-4">
                {images.map((img, index) => (
                  <div
                    key={img}
                    className="relative w-24 h-24 rounded-lg overflow-hidden border border-border group"
                  >
                    <Image
                      src={img}
                      alt={t("imageAlt", { number: index + 1 })}
                      fill
                      sizes="96px"
                      className="object-cover"
                    />
                    <button
                      type="button"
                      aria-label={t("removeImage", { number: index + 1 })}
                      onClick={() => removeImage(index)}
                      className="absolute top-1 start-1 bg-black/60 text-white rounded-full p-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}

                {images.length < MAX_IMAGES && (
                  <label className="w-24 h-24 flex flex-col items-center justify-center border-2 border-dashed border-border rounded-lg cursor-pointer hover:bg-secondary/50 transition-colors focus-within:ring-2 focus-within:ring-ring">
                    {isUploading ? (
                      <Loader2 className="h-6 w-6 text-primary animate-spin" />
                    ) : (
                      <>
                        <Upload className="h-6 w-6 text-muted-foreground mb-1" />
                        <span className="text-[10px] text-muted-foreground">
                          {t("upload")}
                        </span>
                      </>
                    )}
                    <input
                      type="file"
                      accept={IMAGE_ACCEPT}
                      multiple
                      aria-label={t("uploadLabel")}
                      className="sr-only"
                      onChange={handleImageUpload}
                      disabled={isUploading}
                    />
                  </label>
                )}
              </div>
              {form.formState.errors.images && (
                <p className="text-sm text-destructive mt-2">
                  {form.formState.errors.images.message}
                </p>
              )}
            </CardContent>
          </Card>

          <VariantManager
            options={form.watch("options")}
            variants={form.watch("variants")}
            onChange={(newOptions, newVariants) => {
              form.setValue("options", newOptions);
              form.setValue("variants", newVariants);
            }}
            onImageUploaded={trackUpload}
            onImageRemoved={forgetAndDelete}
          />

          {/* Submit */}
          <div className="flex justify-end gap-4">
            <Button type="button" variant="outline" onClick={cleanupAndLeave}>
              {tc("cancel")}
            </Button>
            <Button
              type="submit"
              className="bg-primary hover:bg-primary/90 text-white min-w-[150px]"
              disabled={form.formState.isSubmitting || isUploading}
            >
              {form.formState.isSubmitting ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                submitLabel
              )}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
