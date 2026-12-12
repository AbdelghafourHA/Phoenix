"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Plus, Trash2, X, Upload, Loader2 } from "lucide-react";
import Image from "next/image";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { IMAGE_ACCEPT, uploadImage, validateImageFile } from "@/lib/upload";
import { MAX_VARIANTS, MAX_VARIANT_IMAGES } from "@/lib/validations/product";

export interface ProductOption {
  name: string;
  values: string[];
}

export interface ProductVariant {
  sku: string;
  attributes: Record<string, string>;
  price: number;
  stock: number;
  images?: string[];
}

interface VariantManagerProps {
  options: ProductOption[];
  variants: ProductVariant[];
  onChange: (options: ProductOption[], variants: ProductVariant[]) => void;
  // Lets the parent form track uploads so unsaved images can be cleaned up
  onImageUploaded?: (url: string) => void;
  onImageRemoved?: (url: string) => void;
}

export const makeSku = () =>
  `SKU-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

const makeSimpleVariant = (): ProductVariant => ({
  sku: makeSku(),
  attributes: {},
  price: 0,
  stock: 0,
  images: [],
});

const sameText = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

const areAttributesEqual = (
  attr1: Record<string, string>,
  attr2: Record<string, string>
) => {
  const keys1 = Object.keys(attr1);
  const keys2 = Object.keys(attr2);
  if (keys1.length !== keys2.length) return false;
  return keys1.every((key) => attr1[key] === attr2[key]);
};

export default function VariantManager({
  options,
  variants,
  onChange,
  onImageUploaded,
  onImageRemoved,
}: VariantManagerProps) {
  const t = useTranslations("Dashboard.variants");
  const tc = useTranslations("Dashboard.common");
  const [newOptionName, setNewOptionName] = useState("");
  // One input per option (they used to share a single value)
  const [valueInputs, setValueInputs] = useState<Record<string, string>>({});
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);

  const visibleOptions = options.filter((o) => o.values.length > 0);
  const hasValidOptions = visibleOptions.length > 0;

  // Simple product = no options: one variant with no attributes
  const simpleVariant =
    variants.find((v) => Object.keys(v.attributes).length === 0) ??
    variants[0] ??
    null;

  // Rebuilds the variants table from the options
  const generateVariants = (currentOptions: ProductOption[]): boolean => {
    const validOptions = currentOptions.filter((opt) => opt.values.length > 0);

    // No usable options: go back to a single simple variant
    if (validOptions.length === 0) {
      const simple = variants.find(
        (v) => Object.keys(v.attributes).length === 0
      );
      variants
        .filter((v) => v !== simple)
        .forEach((v) => v.images?.forEach((img) => onImageRemoved?.(img)));
      onChange(currentOptions, [simple ?? makeSimpleVariant()]);
      return true;
    }

    const total = validOptions.reduce((n, opt) => n * opt.values.length, 1);
    if (total > MAX_VARIANTS) {
      toast.error(
        t("tooManyVariants", { total, max: MAX_VARIANTS })
      );
      return false;
    }

    const combinations = validOptions.reduce(
      (acc, option) => {
        const next: Record<string, string>[] = [];
        acc.forEach((combo) => {
          option.values.forEach((value) => {
            next.push({ ...combo, [option.name]: value });
          });
        });
        return next;
      },
      [{}] as Record<string, string>[]
    );

    const kept = new Set<ProductVariant>();
    const newVariants = combinations.map((combo) => {
      const existing = variants.find((v) =>
        areAttributesEqual(v.attributes, combo)
      );
      if (existing) {
        kept.add(existing);
        return existing;
      }
      return {
        sku: makeSku(),
        attributes: combo,
        price: 0,
        stock: 0,
        images: [],
      };
    });

    // Variants that disappeared: forget their freshly uploaded images
    variants.forEach((v) => {
      if (!kept.has(v)) v.images?.forEach((img) => onImageRemoved?.(img));
    });

    onChange(currentOptions, newVariants);
    return true;
  };

  // 1. Add an option
  const addOption = () => {
    const name = newOptionName.trim();
    if (!name) return;
    if (options.some((o) => sameText(o.name, name))) {
      toast.error(t("optionExists"));
      return;
    }
    onChange([...options, { name, values: [] }], variants);
    setNewOptionName("");
  };

  // 2. Add a value to an option
  const addValueToOption = (optionName: string) => {
    const value = (valueInputs[optionName] ?? "").trim();
    if (!value) return;

    const option = options.find((o) => o.name === optionName);
    if (option?.values.some((v) => sameText(v, value))) {
      toast.error(t("valueExists"));
      return;
    }

    const newOptions = options.map((opt) =>
      opt.name === optionName ? { ...opt, values: [...opt.values, value] } : opt
    );
    if (!generateVariants(newOptions)) return; // too many variants: keep the typed value
    setValueInputs((prev) => ({ ...prev, [optionName]: "" }));
  };

  // 3. Remove a value
  const removeValue = (optionName: string, value: string) => {
    const newOptions = options.map((opt) =>
      opt.name === optionName
        ? { ...opt, values: opt.values.filter((v) => v !== value) }
        : opt
    );
    generateVariants(newOptions);
  };

  // 4. Remove an option
  const removeOption = (optionName: string) => {
    generateVariants(options.filter((opt) => opt.name !== optionName));
    setValueInputs((prev) => {
      const next = { ...prev };
      delete next[optionName];
      return next;
    });
  };

  // 5. Update variant data (price, stock, images)
  const updateVariant = (
    index: number,
    field: keyof ProductVariant,
    value: string | number | string[]
  ) => {
    const newVariants = [...variants];
    newVariants[index] = { ...newVariants[index], [field]: value };
    onChange(options, newVariants);
  };

  // 6. Stock of a simple product (no options)
  const updateSimpleStock = (stock: number) => {
    const base = simpleVariant ?? makeSimpleVariant();
    onChange(options, [{ ...base, stock }]);
  };

  // 7. Upload an image for a specific variant
  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    index: number
  ) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow choosing the same file again
    if (!file) return;

    const problem = validateImageFile(file, tc);
    if (problem) {
      toast.error(problem);
      return;
    }

    setUploadingIndex(index);
    try {
      const url = await uploadImage(file);
      onImageUploaded?.(url);
      const currentImages = variants[index].images || [];
      updateVariant(index, "images", [...currentImages, url]);
    } catch (error: any) {
      toast.error(error.message || tc("uploadFailed"));
    } finally {
      setUploadingIndex(null);
    }
  };

  // 8. Remove an image from a variant
  const removeImage = (index: number, imageUrl: string) => {
    const currentImages = variants[index].images || [];
    updateVariant(
      index,
      "images",
      currentImages.filter((img) => img !== imageUrl)
    );
    onImageRemoved?.(imageUrl);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("optionsTitle")}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t("optionsHint")}
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Add an option */}
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Label htmlFor="new-option-name">
              {t("optionName")}
            </Label>
            <Input
              id="new-option-name"
              placeholder={t("optionNamePlaceholder")}
              value={newOptionName}
              onChange={(e) => setNewOptionName(e.target.value)}
              onKeyDown={(e) => {
                // Enter must NOT submit the whole product form
                if (e.key === "Enter") {
                  e.preventDefault();
                  addOption();
                }
              }}
            />
          </div>
          <Button
            type="button"
            onClick={addOption}
            className="bg-secondary text-foreground hover:bg-secondary/80"
          >
            {t("addOption")}
          </Button>
        </div>

        {/* Options */}
        {options.map((option) => (
          <div
            key={option.name}
            className="border border-border rounded-lg p-4 bg-secondary/5"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="font-semibold text-sm">{option.name}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => removeOption(option.name)}
                className="text-destructive h-8"
              >
                <Trash2 className="h-4 w-4 me-1" /> {t("removeOption")}
              </Button>
            </div>

            <div className="flex flex-wrap gap-2 mb-3">
              {option.values.map((val) => (
                <Badge
                  key={val}
                  variant="secondary"
                  className="flex items-center gap-1"
                >
                  {val}
                  <button
                    type="button"
                    aria-label={tc("deleteItem", { name: val })}
                    onClick={() => removeValue(option.name, val)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>

            <div className="flex gap-2 max-w-sm">
              <Input
                placeholder={t("valuePlaceholder")}
                aria-label={t("newValueLabel", { option: option.name })}
                value={valueInputs[option.name] ?? ""}
                onChange={(e) =>
                  setValueInputs((prev) => ({
                    ...prev,
                    [option.name]: e.target.value,
                  }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addValueToOption(option.name);
                  }
                }}
              />
              <Button
                type="button"
                size="sm"
                aria-label={t("addValue")}
                onClick={() => addValueToOption(option.name)}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ))}

        {/* Simple product: only stock (the price is the base price) */}
        {!hasValidOptions && (
          <div className="border-2 border-dashed rounded-lg p-4 space-y-2">
            <p className="text-sm text-muted-foreground">
              {t("simpleProduct")}
            </p>
            <div className="max-w-[200px]">
              <Label htmlFor="simple-stock">{tc("stock")}</Label>
              <Input
                id="simple-stock"
                type="number"
                min={0}
                step={1}
                placeholder="0"
                value={simpleVariant?.stock || ""}
                onChange={(e) =>
                  updateSimpleStock(
                    Math.max(0, Math.floor(Number(e.target.value) || 0))
                  )
                }
              />
            </div>
          </div>
        )}

        {/* Variants table */}
        {hasValidOptions && variants.length > 0 && (
          <div className="mt-8">
            <h3 className="font-semibold text-lg mb-4">
              {t("variantsTable")}
            </h3>
            <div className="border border-border rounded-lg overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {visibleOptions.map((opt) => (
                      <TableHead key={opt.name}>{opt.name}</TableHead>
                    ))}
                    <TableHead>SKU</TableHead>
                    <TableHead>{tc("price")}</TableHead>
                    <TableHead>{tc("stock")}</TableHead>
                    <TableHead className="text-center">{t("image")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {variants.map((variant, index) => (
                    <TableRow key={variant.sku}>
                      {visibleOptions.map((opt) => (
                        <TableCell key={opt.name} className="font-medium">
                          {variant.attributes[opt.name]}
                        </TableCell>
                      ))}
                      <TableCell className="text-xs text-muted-foreground">
                        {variant.sku}
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min={1}
                          aria-label={tc("price")}
                          className="w-24 h-8"
                          value={variant.price || ""}
                          onChange={(e) =>
                            updateVariant(
                              index,
                              "price",
                              Math.max(0, Number(e.target.value) || 0)
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min={0}
                          step={1}
                          aria-label={tc("stock")}
                          className="w-20 h-8"
                          value={variant.stock || ""}
                          onChange={(e) =>
                            updateVariant(
                              index,
                              "stock",
                              Math.max(
                                0,
                                Math.floor(Number(e.target.value) || 0)
                              )
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {variant.images?.map((img) => (
                            <div
                              key={img}
                              className="relative w-8 h-8 rounded-md overflow-hidden border group"
                            >
                              <Image
                                src={img}
                                alt="Variant"
                                fill
                                sizes="32px"
                                className="object-cover"
                              />
                              <button
                                type="button"
                                aria-label={t("removeVariantImage")}
                                onClick={() => removeImage(index, img)}
                                className="absolute inset-0 bg-black/50 text-white flex items-center justify-center opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ))}

                          {(variant.images?.length ?? 0) <
                            MAX_VARIANT_IMAGES && (
                            <label className="w-8 h-8 flex items-center justify-center border-2 border-dashed rounded-md cursor-pointer hover:bg-secondary/50 focus-within:ring-2 focus-within:ring-ring">
                              {uploadingIndex === index ? (
                                <Loader2 className="h-3 w-3 animate-spin text-primary" />
                              ) : (
                                <Upload className="h-3 w-3 text-muted-foreground" />
                              )}
                              <input
                                type="file"
                                accept={IMAGE_ACCEPT}
                                aria-label={t("uploadVariantImage")}
                                className="sr-only"
                                onChange={(e) => handleImageUpload(e, index)}
                                disabled={uploadingIndex !== null}
                              />
                            </label>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
