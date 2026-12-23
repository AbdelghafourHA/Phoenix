"use client";

import { Fragment, useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { extractProductId } from "@/lib/product-url";
import { sellerPath } from "@/lib/seller-url";
import { useQuery } from "@tanstack/react-query";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { apiClient } from "@/lib/api-client";
import { useTranslations } from "next-intl";
import {
  Loader2,
  PackageX,
  Star,
  Store,
  Tag,
  ShoppingCart,
  Minus,
  Plus,
  ArrowRight,
  Play,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { useLocale } from "next-intl";
import {
  productDescription,
  type ProductDescription,
} from "@/lib/product-text";
import { productName } from "@/lib/product-name";
import PriceTag from "@/components/shared/PriceTag";
import { useAddToCart } from "@/hooks/use-add-to-cart";
import { videoPlayUrl, videoPosterUrl } from "@/lib/cloudinary-video";
import ProductReviews from "@/components/product/ProductReviews";

interface Variant {
  sku: string;
  attributes: Record<string, string>;
  price: number;
  discountedPrice?: number | null;
  stock: number;
  images?: string[];
}

interface CategoryRef {
  name?: { ar?: string; fr?: string; en?: string };
  slug?: string;
}

interface Product {
  _id: string;
  name: string;
  nameTranslations?: { fr?: string; en?: string };
  description: ProductDescription;
  brand?: string;
  // The API sends the category (and sub-category) with its name and slug
  category?: CategoryRef | null;
  subCategory?: CategoryRef | null;
  images: string[];
  // One optional presentation video (shown after the photos)
  video?: { url: string; duration?: number } | null;
  basePrice: number;
  discountedPrice?: number | null;
  ratings: number;
  numReviews: number;
  sellerId: {
    _id: string;
    name: string;
  };
  options: { name: string; values: string[] }[];
  variants: Variant[];
}

export default function ProductDetailsContent({
  initialProduct,
}: {
  initialProduct?: Product;
}) {
  const params = useParams();
  // The URL part is "name-slug-<id>": the real id is the end of it
  const id = extractProductId(params.id as string) ?? "";
  const t = useTranslations("ProductDetails");
  const tFooter = useTranslations("Footer");
  const locale = useLocale();
  const addToCart = useAddToCart();

  const [activeImage, setActiveImage] = useState(0);

  const [selectedOptions, setSelectedOptions] = useState<
    Record<string, string>
  >({});
  const [quantity, setQuantity] = useState(1);

  // 1. Fetch Product Data
  const { data, isLoading, isError } = useQuery({
    queryKey: ["product", id],
    queryFn: () => apiClient(`/products/${id}`),
    initialData: initialProduct
      ? { status: "success", data: { product: initialProduct } }
      : undefined,
  });

  const product: Product = data?.data?.product;
  // The name in the visitor's language (the main name when there is no translation)
  const displayName = productName(product, locale);

  // Category and sub-category shown in the breadcrumb (when the API gave them)
  const crumbCategories = [product?.category, product?.subCategory].flatMap(
    (node) => {
      const slug = node?.slug;
      const name =
        node?.name?.[locale as "ar" | "fr" | "en"] || node?.name?.ar;
      return slug && name ? [{ slug, name }] : [];
    }
  );

  // 2. Initialize default options: start from the first IN-STOCK variant
  useEffect(() => {
    if (!product || product.options.length === 0) return;

    const startVariant =
      product.variants.find((v) => v.stock > 0) ?? product.variants[0];

    const defaultOptions: Record<string, string> = {};
    product.options.forEach((opt) => {
      defaultOptions[opt.name] =
        startVariant?.attributes[opt.name] ?? opt.values[0] ?? "";
    });
    setSelectedOptions(defaultOptions);
  }, [product]);

  // 3. Find the currently selected variant
  const currentVariant = product?.variants.find((variant) => {
    return Object.entries(selectedOptions).every(
      ([key, value]) => variant.attributes[key] === value
    );
  });

  // 4. Merge Variant Images and Main Images (Variant images first, then main)
  const variantImgs = currentVariant?.images || [];
  const mainImgs = product?.images || [];
  // Combine and remove duplicates using Set
  const currentImages = Array.from(new Set([...variantImgs, ...mainImgs]));

  // The video is the LAST item of the gallery (after the photos)
  const videoUrl = product?.video?.url ?? null;
  const galleryCount = currentImages.length + (videoUrl ? 1 : 0);
  const showingVideo = !!videoUrl && activeImage === currentImages.length;

  // 5. Reset active image to 0 when options change (to prevent out of bounds errors)
  useEffect(() => {
    setActiveImage(0);
  }, [selectedOptions]);

  // 6. Determine Price and Stock
  const currentPrice = currentVariant?.price || product?.basePrice || 0;
  // Sale price of the same source as the price above (null = no active discount)
  const currentSalePrice = currentVariant?.price
    ? currentVariant.discountedPrice ?? null
    : product?.discountedPrice ?? null;
  const currentStock = currentVariant?.stock || 0;
  const isOutOfStock = currentStock <= 0;

  // A value is available if ANY in-stock variant uses it
  const isOptionAvailable = (optionName: string, value: string) =>
    !!product?.variants.some(
      (v) => v.attributes[optionName] === value && v.stock > 0
    );

  // Does this value exist in stock TOGETHER with the user's current other choices?
  const isCombinationAvailable = (optionName: string, value: string) => {
    const hypothetical = { ...selectedOptions, [optionName]: value };
    return !!product?.variants.some(
      (v) =>
        v.stock > 0 &&
        Object.entries(hypothetical).every(
          ([k, val]) => v.attributes[k] === val
        )
    );
  };

  // 7. Handle Option Selection
  const handleOptionSelect = (optionName: string, value: string) => {
    if (!product) return;

    // In-stock variants that have the value the user just clicked
    const candidates = product.variants.filter(
      (v) => v.attributes[optionName] === value && v.stock > 0
    );
    if (candidates.length === 0) return;

    // Pick the one that keeps the MOST of the user's other current choices
    const score = (v: Variant) =>
      Object.entries(selectedOptions).filter(
        ([key, val]) => key !== optionName && v.attributes[key] === val
      ).length;

    const best = candidates.reduce((a, b) => (score(b) > score(a) ? b : a));

    const next: Record<string, string> = {};
    product.options.forEach((opt) => {
      next[opt.name] = best.attributes[opt.name] ?? selectedOptions[opt.name];
    });

    setSelectedOptions(next);
    setQuantity(1);
  };

  // 8. Handle Quantity
  const increaseQuantity = () => {
    if (quantity < currentStock) setQuantity(quantity + 1);
  };
  const decreaseQuantity = () => {
    if (quantity > 1) setQuantity(quantity - 1);
  };

  // The cart keeps the product, the chosen variant (SKU) and the quantity
  const handleAddToCart = () => {
    if (!product || !currentVariant || currentStock <= 0) return;
    addToCart({
      productId: product._id,
      sku: currentVariant.sku,
      quantity,
      stock: currentStock,
    });
  };

  // 9. Loading & Error States
  if (isLoading) {
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <Loader2 className="h-10 w-10 sm:h-12 sm:w-12 animate-spin text-primary" strokeWidth={1.8} />
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="container mx-auto px-4 py-16 sm:py-24 flex flex-col items-center justify-center text-center">
        <span className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-peach text-primary">
          <PackageX className="h-11 w-11" strokeWidth={1.6} />
        </span>
        <h1 className="text-2xl sm:text-3xl font-bold mb-2">{t("notFound")}</h1>
        <p className="text-sm sm:text-base text-muted-foreground mb-8 max-w-md">
          {t("notFoundDesc")}
        </p>
        <Link
          href="/products"
          className={buttonVariants({
            className:
              "h-11 px-6 rounded-full bg-primary hover:bg-primary/90 text-white shadow-flame",
          })}
        >
          <ArrowRight className="me-2 h-4 w-4 rtl:rotate-0 ltr:rotate-180" />
          {t("backToProducts")}
        </Link>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 md:px-6 py-6 md:py-12">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-10 lg:gap-14 items-start">
        {/* === IMAGES === */}
        <div className="anim-up flex flex-col gap-3 sm:gap-4 md:sticky md:top-24">
          {/* Main Image */}
          <div className="relative aspect-square w-full overflow-hidden rounded-[26px] sm:rounded-[32px] bg-white shadow-lift ring-1 ring-black/[0.04]">
            {showingVideo && videoUrl ? (
              <video
                key={videoUrl}
                controls
                playsInline
                preload="metadata"
                poster={videoPosterUrl(videoUrl)}
                aria-label={t("video")}
                className="h-full w-full bg-black object-contain"
              >
                <source src={videoPlayUrl(videoUrl)} type="video/mp4" />
              </video>
            ) : currentImages?.[activeImage] ? (
              <Image
                src={currentImages[activeImage]}
                alt={displayName}
                fill
                priority
                sizes="(max-width: 768px) 100vw, 50vw"
                className="object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-secondary/20">
                <PackageX className="h-16 w-16 sm:h-20 sm:w-20 text-muted-foreground" />
              </div>
            )}
          </div>

          {/* Thumbnails */}
          {galleryCount > 1 && (
            <div className="flex gap-2 sm:gap-3 overflow-x-auto p-1 -m-1 no-scrollbar">
              {currentImages.map((img, index) => (
                <button
                  key={index}
                  onClick={() => setActiveImage(index)}
                  aria-label={t("viewImage", { number: index + 1 })}
                  aria-current={activeImage === index}
                  className={`relative h-16 w-16 sm:h-20 sm:w-20 shrink-0 overflow-hidden rounded-2xl border-2 bg-white transition-all active:scale-95 ${
                    activeImage === index
                      ? "border-primary ring-2 ring-primary/25"
                      : "border-transparent opacity-70 ring-1 ring-black/[0.06] hover:opacity-100"
                  }`}
                >
                  <Image
                    src={img}
                    alt={`${displayName} - ${index}`}
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                </button>
              ))}

              {videoUrl && (
                <button
                  type="button"
                  onClick={() => setActiveImage(currentImages.length)}
                  aria-label={t("viewVideo")}
                  aria-current={showingVideo}
                  className={`relative h-16 w-16 sm:h-20 sm:w-20 shrink-0 overflow-hidden rounded-2xl border-2 bg-night transition-all active:scale-95 ${
                    showingVideo
                      ? "border-primary ring-2 ring-primary/25"
                      : "border-transparent opacity-70 ring-1 ring-black/[0.06] hover:opacity-100"
                  }`}
                >
                  <Image
                    src={videoUrl}
                    alt=""
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                    <Play
                      className="h-6 w-6 fill-white text-white"
                      aria-hidden="true"
                    />
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* === DETAILS === */}
        <div
          style={{ "--delay": "120ms" } as React.CSSProperties}
          className="anim-up flex flex-col gap-5 sm:gap-6"
        >
          {/* Seller + Title + Rating */}
          <div className="flex flex-col gap-3">
            <nav
              aria-label="Breadcrumb"
              className="text-xs sm:text-sm text-muted-foreground"
            >
              <ol className="flex flex-wrap items-center gap-2">
                <li>
                  <Link href="/" className="hover:text-primary">
                    {tFooter("home")}
                  </Link>
                </li>
                <li aria-hidden="true">/</li>
                <li>
                  <Link href="/products" className="hover:text-primary">
                    {tFooter("products")}
                  </Link>
                </li>
                {/* Category and sub-category: more links to the shop pages */}
                {crumbCategories.map((category) => (
                  <Fragment key={category.slug}>
                    <li aria-hidden="true">/</li>
                    <li>
                      <Link
                        href={`/products?category=${encodeURIComponent(
                          category.slug
                        )}`}
                        className="hover:text-primary"
                      >
                        {category.name}
                      </Link>
                    </li>
                  </Fragment>
                ))}
                <li aria-hidden="true">/</li>
                <li aria-current="page" className="max-w-[16rem] truncate text-foreground">
                  {displayName}
                </li>
              </ol>
            </nav>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex w-fit items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs sm:text-sm text-muted-foreground shadow-card ring-1 ring-black/[0.04]">
                <Store className="h-4 w-4" />
                <span>{t("seller")}:</span>
                {product.sellerId ? (
                  <Link
                    href={sellerPath(product.sellerId)}
                    className="font-semibold text-primary hover:underline"
                  >
                    {product.sellerId.name}
                  </Link>
                ) : (
                  // the seller account no longer exists: nothing to link to
                  <span className="font-semibold">{t("unknownSeller")}</span>
                )}
              </div>

              {/* Brand: links to the store filtered by this brand */}
              {product.brand && (
                <div className="inline-flex w-fit items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs sm:text-sm text-muted-foreground shadow-card ring-1 ring-black/[0.04]">
                  <Tag className="h-4 w-4" />
                  <span>{t("brand")}:</span>
                  <Link
                    href={`/products?brand=${encodeURIComponent(
                      product.brand
                    )}`}
                    className="font-semibold text-primary hover:underline"
                  >
                    {product.brand}
                  </Link>
                </div>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl lg:text-5xl font-bold leading-tight text-foreground">
              {displayName}
            </h1>

            {/* Only once there are real reviews: "0 (0 reviews)" looks broken */}
            {product.numReviews > 0 && (
              <a
                href="#reviews"
                className="flex w-fit flex-wrap items-center gap-2 transition-opacity hover:opacity-80"
              >
                <div className="flex items-center gap-1 rounded-full bg-amber/10 px-2.5 py-1 text-sm font-bold text-amber">
                  <Star className="h-4 w-4 fill-amber" />
                  <span className="tabular-nums">
                    {Math.round(product.ratings * 10) / 10}
                  </span>
                </div>
                <span className="text-sm text-muted-foreground underline-offset-4 hover:underline">
                  ({t("reviews", { count: product.numReviews })})
                </span>
              </a>
            )}
          </div>

          {/* Price */}
          <div className="rounded-3xl bg-peach px-5 py-4 sm:px-6 sm:py-5">
            <PriceTag
              price={currentPrice}
              salePrice={currentSalePrice}
              locale={locale}
              size="lg"
            />
          </div>

          {/* Options (Variants) */}
          {product.options.length > 0 && (
            <div className="flex flex-col gap-5">
              {product.options.map((option) => (
                <div key={option.name} className="flex flex-col gap-2.5">
                  <span className="text-sm sm:text-base font-semibold text-foreground">
                    {option.name}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {option.values.map((value) => {
                      const isSelected = selectedOptions[option.name] === value;
                      const inStockSomewhere = isOptionAvailable(
                        option.name,
                        value
                      );
                      const fitsCurrentChoice = isCombinationAvailable(
                        option.name,
                        value
                      );

                      return (
                        <Button
                          key={value}
                          variant={isSelected ? "default" : "outline"}
                          disabled={!inStockSomewhere}
                          onClick={() => handleOptionSelect(option.name, value)}
                          aria-disabled={!fitsCurrentChoice}
                          title={
                            !inStockSomewhere
                              ? undefined
                              : !fitsCurrentChoice
                              ? t("unavailableCombo")
                              : undefined
                          }
                          className={`h-10 min-w-[3rem] rounded-full px-4 sm:px-5 text-sm font-medium transition-all active:scale-95 ${
                            isSelected
                              ? "bg-night text-white shadow-lift hover:bg-night"
                              : !inStockSomewhere
                              ? "bg-secondary/50 text-muted-foreground border-dashed opacity-40 line-through cursor-not-allowed"
                              : !fitsCurrentChoice
                              ? "bg-white text-muted-foreground border-dashed opacity-60 line-through hover:opacity-100"
                              : "bg-white hover:border-primary hover:text-primary border-border"
                          }`}
                        >
                          {value}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Stock Status */}
          <div>
            {isOutOfStock ? (
              <Badge variant="destructive" className="h-7 rounded-full text-sm px-3.5">
                {t("outOfStock")}
              </Badge>
            ) : (
              <Badge className="h-7 rounded-full bg-green-100 text-green-800 hover:bg-green-200 text-sm px-3.5">
                {t("inStock")} ({currentStock})
              </Badge>
            )}
          </div>

          {/* Add to Cart Section */}
          <div className="flex items-stretch gap-3">
            {/* Quantity */}
            <div className="flex h-12 sm:h-14 w-32 sm:w-36 shrink-0 items-center overflow-hidden rounded-full bg-white shadow-card ring-1 ring-black/[0.06]">
              <button
                onClick={decreaseQuantity}
                aria-label={t("decreaseQty")}
                disabled={quantity <= 1 || isOutOfStock}
                className="flex h-full flex-1 items-center justify-center text-foreground transition-colors hover:bg-peach hover:text-primary active:bg-peach disabled:opacity-40 disabled:hover:bg-transparent"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-8 sm:w-10 text-center font-semibold tabular-nums">
                {quantity}
              </span>
              <button
                onClick={increaseQuantity}
                aria-label={t("increaseQty")}
                disabled={quantity >= currentStock || isOutOfStock}
                className="flex h-full flex-1 items-center justify-center text-foreground transition-colors hover:bg-peach hover:text-primary active:bg-peach disabled:opacity-40 disabled:hover:bg-transparent"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            {/* Add Button */}
            <Button
              type="button"
              onClick={handleAddToCart}
              disabled={isOutOfStock || !currentVariant}
              className="h-12 sm:h-14 min-w-0 flex-1 whitespace-normal leading-tight rounded-full bg-primary text-base sm:text-lg font-bold text-white shadow-flame transition-all hover:-translate-y-0.5 hover:bg-primary/90 active:scale-[0.98] disabled:shadow-none"
            >
              <ShoppingCart className="me-2 h-5 w-5" />
              {isOutOfStock ? t("outOfStock") : t("addToCart")}
            </Button>
          </div>

          {/* Description */}
          <div className="rounded-3xl bg-white p-5 sm:p-6 shadow-card ring-1 ring-black/[0.04]">
            <h2 className="mb-2 text-base sm:text-lg font-semibold text-foreground">
              {t("description")}
            </h2>
            <p className="whitespace-pre-line text-sm sm:text-base leading-relaxed text-muted-foreground">
              {productDescription(product.description, locale)}
            </p>
          </div>
        </div>
      </div>

      {/* Reviews: read by everybody, written by customers who got the product */}
      <ProductReviews productId={id} />
    </div>
  );
}
