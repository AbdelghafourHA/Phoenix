import { Request, Response } from "express";
import { sendError, AppError } from "../middlewares/errorHandler";
import Product from "../models/Product";
import User from "../models/User";
import Category from "../models/Category";
import { isValidObjectId } from "../middlewares/validateObjectId";
import { Types, PipelineStage } from "mongoose";
import { buildSearchKey, normalizeSearchText } from "../utils/searchText";
import { categoryFilterFromSlug } from "../utils/categoryFilter";
import {
  deleteImagesFromCloudinary,
  isOwnUpload,
} from "../utils/cloudinaryImages";
import { getStatusFromStock } from "../utils/stockStatus";
import {
  calculateDiscountedPrice,
  getDiscountStatus,
  type DiscountInfo,
} from "../utils/pricing";
import { expandSearchQuery } from "../utils/aiSearch";
import { isGeminiConfigured } from "../utils/gemini";
import { getDisabledSellerIds } from "../utils/disabledSellers";
import { inspectVideo } from "../utils/productMedia";
import { deleteReviewsOfProducts } from "../utils/reviews";

// Every image a product uses: its main images + the images of all its variants.
const collectImages = (product: {
  images?: string[];
  variants?: { images?: string[] }[];
}): Set<string> => {
  const all = new Set<string>();
  product.images?.forEach((img) => all.add(img));
  product.variants?.forEach((v) => v.images?.forEach((img) => all.add(img)));
  return all;
};

// Everything a product keeps on Cloudinary: its images AND its video.
// Used to clean Cloudinary up when a product (or a file) is removed.
const collectMedia = (product: {
  images?: string[];
  variants?: { images?: string[] }[];
  video?: { url?: string } | null;
}): string[] => {
  const all = collectImages(product);
  if (product.video?.url) all.add(product.video.url);
  return [...all];
};

// Returns the first image that was NOT uploaded by one of these users
// (another seller's image, an external site...), or undefined if all are fine.
export const findForeignImage = (
  images: Iterable<string>,
  ownerIds: string[],
): string | undefined =>
  [...images].find((img) => !ownerIds.some((id) => isOwnUpload(img, id)));

const FOREIGN_IMAGE_MESSAGE =
  "Product images must be uploaded from your dashboard";

const AUDIENCES = ["men", "women", "kids", "unisex"];

// A 100% discount would give the product away for free
const MAX_PERCENTAGE = 99;

// "Low stock" means a variant with 1 to this many units left
const LOW_STOCK_LIMIT = 5;

// A product counts as "new" for 14 days after it was created
const NEW_PRODUCT_DAYS = 14;

const isNewProduct = (createdAt?: Date | string): boolean =>
  !!createdAt &&
  Date.now() - new Date(createdAt).getTime() <
    NEW_PRODUCT_DAYS * 24 * 60 * 60 * 1000;

// A product WITHOUT options has exactly one variant, so the product card can
// add it to the cart in one click: it needs that variant's sku and stock.
// Products with options (or unexpected data) give null: the buyer chooses
// the variant on the product page.
const getQuickAdd = (
  options?: unknown[],
  variants?: { sku: string; stock: number }[],
): { sku: string; stock: number } | null =>
  (options?.length ?? 0) === 0 && variants && variants.length === 1
    ? { sku: variants[0].sku, stock: variants[0].stock }
    : null;

const enrichProductWithDiscount = <
  T extends {
    basePrice: number;
    discount?: DiscountInfo | null;
    variants?: { price: number; [key: string]: any }[];
  },
>(
  product: T,
) => {
  const discountStatus = getDiscountStatus(product.discount);
  const isDiscountActive = discountStatus === "active";

  return {
    ...product,
    discountStatus,
    isDiscountActive,
    discountedPrice:
      isDiscountActive && product.discount
        ? calculateDiscountedPrice(product.basePrice, product.discount)
        : null,
    variants: product.variants?.map((variant) => ({
      ...variant,
      discountedPrice:
        isDiscountActive && product.discount
          ? calculateDiscountedPrice(variant.price, product.discount)
          : null,
    })),
  };
};

// Checks the chosen category / sub-category. Returns an error message, or null if all is fine.
//  - the category must be an active MAIN category
//  - if it has active sub-categories, one of them must be chosen
//  - the sub-category must be active and belong to that category
const checkCategories = async (
  categoryId: string,
  subCategoryId?: string | null,
): Promise<string | null> => {
  const main = await Category.findOne({
    _id: categoryId,
    isActive: true,
    parent: null,
  }).lean();
  if (!main) return "Category not found";

  if (subCategoryId) {
    const sub = await Category.findOne({
      _id: subCategoryId,
      isActive: true,
      parent: categoryId,
    }).lean();
    if (!sub) return "The sub-category does not belong to this category";
  } else if (await Category.exists({ parent: categoryId, isActive: true })) {
    return "Please choose a sub-category";
  }

  return null;
};

export const createProduct = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const sellerId = (req as any).user.id;
    const productData = { ...req.body };

    // Discounts must only be managed through the dedicated seller discount endpoint.
    delete productData.discount;

    // Every image (main + variants) must be one this user uploaded
    if (findForeignImage(collectImages(productData), [sellerId])) {
      res.status(400).json({ status: "error", message: FOREIGN_IMAGE_MESSAGE });
      return;
    }

    const categoryError = await checkCategories(
      productData.category,
      productData.subCategory,
    );
    if (categoryError) {
      res.status(400).json({ status: "error", message: categoryError });
      return;
    }

    if (productData.brand) {
      productData.brand = await canonicalBrand(productData.brand);
    }

    // The optional video: Cloudinary tells us its real size and length
    productData.video = productData.video?.url
      ? await inspectVideo(productData.video.url, [sellerId])
      : null;

    const product = await Product.create({
      ...productData,
      subCategory: productData.subCategory || null,
      audience: productData.audience || null,
      status: getStatusFromStock(
        productData.status ?? "active",
        productData.variants,
      ),
      sellerId,
    });

    res.status(201).json({
      status: "success",
      message: "Product created successfully",
      data: { product },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ********
const escapeRegex = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Case-insensitive "exactly this brand" matcher
const brandRegex = (brand: string) =>
  new RegExp(`^${escapeRegex(brand)}$`, "i");

// "nike", "NIKE" and "Nike" must be ONE brand. If the brand already exists
// (in another product) with a different spelling, reuse that spelling.
export const canonicalBrand = async (
  brand: string,
  excludeProductId?: string,
): Promise<string> => {
  const existing = await Product.findOne({
    brand: brandRegex(brand),
    ...(excludeProductId ? { _id: { $ne: excludeProductId } } : {}),
  })
    .select("brand")
    .lean();
  return existing?.brand || brand;
};

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------
const MAX_SEARCH_WORDS = 6;

// Category names (ar + fr + en, normalized), kept for one minute so a search
// does not have to read the categories every time.
let categoryNamesCache: {
  at: number;
  items: { id: any; isSub: boolean; key: string }[];
} | null = null;

const getCategoryNames = async () => {
  if (categoryNamesCache && Date.now() - categoryNamesCache.at < 60_000) {
    return categoryNamesCache.items;
  }
  const categories = await Category.find({ isActive: true })
    .select("name parent")
    .lean();
  const items = categories.map((category) => ({
    id: category._id,
    isSub: !!category.parent,
    key: normalizeSearchText(
      `${category.name.ar} ${category.name.fr} ${category.name.en}`,
    ),
  }));
  categoryNamesCache = { at: Date.now(), items };
  return items;
};

// "nike shoes" finds "Shoes by Nike": EVERY word must match, in any order.
// A word matches the product text (name, brand, descriptions) OR the name of
// its category. A search by the seller's name works too.
const buildSearchCondition = async (raw: string) => {
  const phrase = raw.trim().slice(0, 100);
  const words = [
    ...new Set(normalizeSearchText(phrase).split(" ").filter(Boolean)),
  ].slice(0, MAX_SEARCH_WORDS);
  if (words.length === 0) return null; // e.g. only punctuation: no filter

  const categoryNames = await getCategoryNames();

  const wordConditions = words.map((word) => {
    const matched = categoryNames.filter((c) => c.key.includes(word));
    const options: any[] = [{ searchKey: { $regex: escapeRegex(word) } }];

    const mainIds = matched.filter((c) => !c.isSub).map((c) => c.id);
    const subIds = matched.filter((c) => c.isSub).map((c) => c.id);
    if (mainIds.length) options.push({ category: { $in: mainIds } });
    if (subIds.length) options.push({ subCategory: { $in: subIds } });

    return { $or: options };
  });

  const sellers = await User.find({
    role: "seller",
    name: { $regex: new RegExp(escapeRegex(phrase), "i") },
  })
    .select("_id")
    .lean();

  return {
    $or: [
      { $and: wordConditions },
      ...(sellers.length
        ? [{ sellerId: { $in: sellers.map((seller) => seller._id) } }]
        : []),
    ],
  };
};

// The price a customer really pays RIGHT NOW: the sale price while the
// discount is active, otherwise the base price. Same rules as
// getDiscountStatus + calculateDiscountedPrice above. Math.round(x) is written
// as floor(x + 0.5): MongoDB's $round sends .5 to the even number instead.
const effectivePriceStage = (now: Date): PipelineStage => ({
  $addFields: {
    effectivePrice: {
      $cond: [
        {
          $and: [
            { $ne: [{ $ifNull: ["$discount", null] }, null] },
            {
              $or: [
                { $eq: [{ $ifNull: ["$discount.startsAt", null] }, null] },
                { $lte: ["$discount.startsAt", now] },
              ],
            },
            {
              $or: [
                { $eq: [{ $ifNull: ["$discount.endsAt", null] }, null] },
                { $gt: ["$discount.endsAt", now] },
              ],
            },
          ],
        },
        {
          $max: [
            0,
            {
              $floor: {
                $add: [
                  {
                    $cond: [
                      { $eq: ["$discount.type", "percentage"] },
                      {
                        $multiply: [
                          "$basePrice",
                          {
                            $subtract: [
                              1,
                              { $divide: ["$discount.value", 100] },
                            ],
                          },
                        ],
                      },
                      { $subtract: ["$basePrice", "$discount.value"] },
                    ],
                  },
                  0.5,
                ],
              },
            },
          ],
        },
        "$basePrice",
      ],
    },
  },
});

// The fields a product list sends (never searchKey)
const LIST_FIELDS = {
  name: 1,
  nameTranslations: 1,
  brand: 1,
  images: 1,
  basePrice: 1,
  discount: 1,
  ratings: 1,
  numReviews: 1,
  category: 1,
  subCategory: 1,
  audience: 1,
  sellerId: 1,
  status: 1,
  isFeatured: 1,
  createdAt: 1,
  updatedAt: 1,
  // Only used to build "quickAdd" (see getQuickAdd): they are not sent as they are
  options: 1,
  "variants.sku": 1,
  "variants.stock": 1,
};

// Price sorts use the REAL price (sale price when a discount is active)
const SORT_MAP: Record<string, Record<string, 1 | -1>> = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  price_asc: { effectivePrice: 1, _id: 1 },
  price_desc: { effectivePrice: -1, _id: 1 },
  rating: { ratings: -1, _id: 1 },
  name_asc: { name: 1, _id: 1 },
};

// An aggregation does not convert strings to ObjectIds like find() does
const toObjectId = (id: unknown) => new Types.ObjectId(String(id));

export const getAllProducts = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Math.floor(Number(req.query.limit)) || 15),
    );
    const skip = (page - 1) * limit;

    // Validate list filters up front: a bad value is a 400, not a 500
    if (req.query.sellerId && !isValidObjectId(req.query.sellerId)) {
      throw new AppError("Invalid sellerId", 400);
    }
    const minPrice =
      req.query.minPrice !== undefined && req.query.minPrice !== ""
        ? Number(req.query.minPrice)
        : undefined;
    const maxPrice =
      req.query.maxPrice !== undefined && req.query.maxPrice !== ""
        ? Number(req.query.maxPrice)
        : undefined;
    if (
      (minPrice !== undefined && !Number.isFinite(minPrice)) ||
      (maxPrice !== undefined && !Number.isFinite(maxPrice))
    ) {
      throw new AppError("minPrice and maxPrice must be numbers", 400);
    }

    // ?stock=in | out | low
    const stockFilter = req.query.stock ? String(req.query.stock) : "";
    if (stockFilter && !["in", "out", "low"].includes(stockFilter)) {
      throw new AppError('stock must be "in", "out" or "low"', 400);
    }

    const filter: any = {};
    // Conditions that use $or are collected here so they never overwrite each other
    const andConditions: any[] = [];

    // Status + seller visibility: WHO is asking decides what they can see
    const user = (req as any).user as { id: string; role: string } | undefined;
    const requestedStatus = req.query.status
      ? String(req.query.status)
      : "active";
    const requestedSellerId = req.query.sellerId
      ? toObjectId(req.query.sellerId)
      : null;

    if (requestedStatus === "visible") {
      // Storefront: in-stock AND sold-out products (drafts stay hidden)
      filter.status = { $in: ["active", "out_of_stock"] };
      if (requestedSellerId) filter.sellerId = requestedSellerId;
    } else if (requestedStatus === "active") {
      // Public view: active products (optionally of one seller)
      filter.status = "active";
      if (requestedSellerId) filter.sellerId = requestedSellerId;
    } else if (user?.role === "super-admin") {
      // Admin: any status, any seller
      if (requestedStatus !== "all") filter.status = requestedStatus;
      if (requestedSellerId) filter.sellerId = requestedSellerId;
    } else if (user?.role === "seller") {
      // Seller: any status, but ONLY his own products
      if (requestedStatus !== "all") filter.status = requestedStatus;
      filter.sellerId = toObjectId(user.id);
    } else {
      // Guests and customers: active products only (drafts stay private)
      filter.status = "active";
      if (requestedSellerId) filter.sellerId = requestedSellerId;
    }

    // Products of a DISABLED seller are not for sale: only the admin still sees them
    if (user?.role !== "super-admin") {
      const disabledSellers = await getDisabledSellerIds();
      if (disabledSellers.length > 0) {
        andConditions.push({ sellerId: { $nin: disabledSellers } });
      }
    }

    // Simple filters (cast to string to block object injection like ?category[$ne]=x)
    // ?category=<slug> works for a main category AND for a sub-category
    if (req.query.category) {
      Object.assign(
        filter,
        await categoryFilterFromSlug(String(req.query.category)),
      );
    }
    if (req.query.audience && AUDIENCES.includes(String(req.query.audience))) {
      const audience = String(req.query.audience);
      // Unisex products fit both men and women, so they appear in both filters
      filter.audience =
        audience === "men" || audience === "women"
          ? { $in: [audience, "unisex"] }
          : audience;
    }
    // ?brand=Nike (case-insensitive, whole name)
    const brandQuery = String(req.query.brand ?? "")
      .trim()
      .slice(0, 60);
    if (brandQuery) filter.brand = brandRegex(brandQuery);

    if (req.query.isFeatured === "true") {
      filter.isFeatured = true;
    }

    // One "now" for the whole request: the onSale filter and the real price
    // must agree on which discounts are active
    const now = new Date();

    // ?onSale=true: products whose discount is active RIGHT NOW
    // (same rule as getDiscountStatus: started, and not ended yet)
    if (req.query.onSale === "true") {
      andConditions.push(
        { discount: { $ne: null } },
        // Redundant on purpose: it lets MongoDB use the "on sale" index
        { "discount.type": { $in: ["percentage", "fixed"] } },
        {
          $or: [
            { "discount.startsAt": null },
            { "discount.startsAt": { $lte: now } },
          ],
        },
        {
          $or: [
            { "discount.endsAt": null },
            { "discount.endsAt": { $gt: now } },
          ],
        },
      );
    }

    // ?stock=in | out | low  (based on the variants)
    if (stockFilter === "in") {
      andConditions.push({ variants: { $elemMatch: { stock: { $gt: 0 } } } });
    } else if (stockFilter === "out") {
      andConditions.push({
        variants: { $not: { $elemMatch: { stock: { $gt: 0 } } } },
      });
    } else if (stockFilter === "low") {
      andConditions.push({
        variants: {
          $elemMatch: { stock: { $gt: 0, $lte: LOW_STOCK_LIMIT } },
        },
      });
    }

    // Search: every word must match, ignoring accents, case and Arabic letter variants
    if (req.query.search) {
      const rawSearch = String(req.query.search);
      const searchCondition = await buildSearchCondition(rawSearch);

      if (searchCondition) {
        let finalCondition: any = searchCondition;

        // Nothing matches (dialect, French, Latin-script Arabic...)? Ask the AI
        // for other words for the same thing. Cached, so every page of the
        // same search gets the same answer.
        if (isGeminiConfigured()) {
          const found = await Product.exists({
            ...filter,
            $and: [...andConditions, searchCondition],
          });
          if (!found) {
            const alternatives = await expandSearchQuery(rawSearch, req.ip);
            if (alternatives.length > 0) {
              const extra = (
                await Promise.all(
                  alternatives.map((phrase) => buildSearchCondition(phrase)),
                )
              ).filter((condition) => condition !== null);
              if (extra.length > 0) {
                finalCondition = { $or: [searchCondition, ...extra] };
              }
            }
          }
        }

        andConditions.push(finalCondition);
      }
    }

    if (andConditions.length > 0) filter.$and = andConditions;

    // Price range: on the REAL price, like the price sort
    const priceRange: Record<string, number> = {};
    if (minPrice !== undefined) priceRange.$gte = minPrice;
    if (maxPrice !== undefined) priceRange.$lte = maxPrice;

    // Sorting (whitelist + _id tie-breaker for stable pagination)
    const sortOptions = SORT_MAP[String(req.query.sort)] || SORT_MAP.newest;

    const usesPrice =
      Object.keys(priceRange).length > 0 || "effectivePrice" in sortOptions;

    let items: any[];
    let totalProducts: number;

    if (usesPrice) {
      // Price filter or price sort: the real price must be computed first
      const pipeline: PipelineStage[] = [
        { $match: filter },
        effectivePriceStage(now),
        ...(Object.keys(priceRange).length > 0
          ? [{ $match: { effectivePrice: priceRange } } as PipelineStage]
          : []),
        {
          $facet: {
            items: [
              { $sort: sortOptions },
              { $skip: skip },
              { $limit: limit },
              { $project: LIST_FIELDS },
            ],
            total: [{ $count: "count" }],
          },
        },
      ];

      const [result] = await Product.aggregate(pipeline).allowDiskUse(true);
      totalProducts = result?.total?.[0]?.count ?? 0;
      items = result?.items ?? [];
    } else {
      // Everything else: the sort and the page come straight from an index,
      // and the price is never computed for the products we skip
      [items, totalProducts] = await Promise.all([
        Product.aggregate([
          { $match: filter },
          { $sort: sortOptions },
          { $skip: skip },
          { $limit: limit },
          { $project: LIST_FIELDS },
        ]),
        Product.countDocuments(filter),
      ]);
    }
    const products: any[] = await Product.populate(items, [
      { path: "sellerId", select: "name", options: { lean: true } },
      { path: "category", select: "name slug", options: { lean: true } },
      { path: "subCategory", select: "name slug", options: { lean: true } },
    ]);

    // options and variants are taken out here: the list only sends quickAdd
    const productsWithDiscounts = products.map(
      ({ options, variants, ...product }) => ({
        ...enrichProductWithDiscount(product),
        isNew: isNewProduct(product.createdAt),
        quickAdd: getQuickAdd(options, variants),
        // Total units over all variants (the seller's table shows it)
        totalStock: (variants ?? []).reduce(
          (sum: number, variant: { stock: number }) => sum + variant.stock,
          0,
        ),
      }),
    );

    const totalPages = Math.ceil(totalProducts / limit);

    res.status(200).json({
      status: "success",
      results: products.length,
      pagination: {
        total: totalProducts,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: { products: productsWithDiscounts },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ********

// GET /products/brands?category=<slug>
// The brands of the products people can see in the store, for the filter and
// for the suggestions in the product form. "nike" and "Nike" count as one.
export const getBrands = async (req: Request, res: Response): Promise<void> => {
  try {
    const match: any = {
      status: { $in: ["active", "out_of_stock"] },
      brand: { $nin: ["", null] },
    };
    // ?sellerId=<id>: only the brands of ONE store (the store page)
    if (req.query.sellerId) {
      if (!isValidObjectId(req.query.sellerId)) {
        throw new AppError("Invalid sellerId", 400);
      }
      match.sellerId = new Types.ObjectId(String(req.query.sellerId));
    }
    if (req.query.category) {
      Object.assign(
        match,
        await categoryFilterFromSlug(String(req.query.category)),
      );
    }

    const disabledSellers = await getDisabledSellerIds();
    if (disabledSellers.length > 0) {
      match.sellerId = {
        ...(match.sellerId ? { $eq: match.sellerId } : {}),
        $nin: disabledSellers,
      };
    }

    const brands = await Product.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $toLower: "$brand" },
          name: { $first: "$brand" },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 200 },
      { $project: { _id: 0, name: 1, count: 1 } },
    ]);

    res.status(200).json({ status: "success", data: { brands } });
  } catch (error) {
    sendError(res, error);
  }
};

export const getSingleProduct = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;

    const product = await Product.findOne({ _id: id })
      .populate("sellerId", "name")
      .populate("category", "name slug")
      .populate("subCategory", "name slug")
      .lean();

    if (!product) {
      res.status(404).json({ status: "error", message: "Product not found" });
      return;
    }

    // A disabled seller's products are not for sale: only the admin can open them
    const productOwnerId = String(
      (product.sellerId as any)?._id ?? product.sellerId,
    );
    const reqUser = (req as any).user as { role: string } | undefined;
    if (reqUser?.role !== "super-admin") {
      const disabledSellers = await getDisabledSellerIds();
      if (disabledSellers.some((id) => String(id) === productOwnerId)) {
        res.status(404).json({ status: "error", message: "Product not found" });
        return;
      }
    }

    // Drafts are private: only the owner and the admin can open them.
    // Everyone else gets 404 so they can't even tell the product exists.
    if (product.status === "draft") {
      const user = (req as any).user as
        | { id: string; role: string }
        | undefined;
      const ownerId = String(
        (product.sellerId as any)?._id ?? product.sellerId,
      );
      const canSee =
        !!user && (user.role === "super-admin" || user.id === ownerId);

      if (!canSee) {
        res.status(404).json({ status: "error", message: "Product not found" });
        return;
      }
    }

    const productWithDiscount = enrichProductWithDiscount(product);

    res.status(200).json({
      status: "success",
      data: { product: productWithDiscount },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const updateProduct = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;

    const product = await Product.findOne({ _id: id });

    if (!product) {
      res.status(404).json({ status: "error", message: "Product not found" });
      return;
    }

    const currentUserId = (req as any).user.id;
    const isSuperAdmin = (req as any).user.role === "super-admin";

    if (!isSuperAdmin && product.sellerId.toString() !== currentUserId) {
      res.status(403).json({
        status: "error",
        message: "Unauthorized: You can only edit your own products",
      });
      return;
    }

    const updates = { ...req.body };
    // Discounts must not be modified through the regular product update endpoint.
    delete updates.discount;
    delete updates.sellerId;
    delete updates.ratings;
    delete updates.numReviews;
    delete updates.isFeatured;
    delete updates._id;

    // Same spelling for the same brand (an empty string removes the brand)
    if (updates.brand) {
      updates.brand = await canonicalBrand(updates.brand, String(id));
    }

    // The video: absent = keep it, null = remove it, {url} = a new one.
    // The same address as now is not checked again.
    if (updates.video !== undefined) {
      if (updates.video === null) {
        updates.video = null;
      } else if (updates.video.url === product.video?.url) {
        delete updates.video;
      } else {
        updates.video = await inspectVideo(updates.video.url, [
          product.sellerId.toString(),
          currentUserId,
        ]);
      }
    }

    // Same for the translated names: sending only the English name must not
    // erase the French one
    if (updates.nameTranslations) {
      for (const [lang, text] of Object.entries(updates.nameTranslations)) {
        updates[`nameTranslations.${lang}`] = text;
      }
      delete updates.nameTranslations;
    }

    // Update ONE language at a time: sending only the English description
    // must not erase the Arabic and French ones
    if (updates.description) {
      for (const [lang, text] of Object.entries(updates.description)) {
        updates[`description.${lang}`] = text;
      }
      delete updates.description;
    }

    // Rebuild the search text when something it is made of changes
    if (
      updates.name !== undefined ||
      updates.brand !== undefined ||
      Object.keys(updates).some(
        (key) =>
          key.startsWith("description.") || key.startsWith("nameTranslations."),
      )
    ) {
      updates.searchKey = buildSearchKey({
        name: updates.name ?? product.name,
        nameTranslations: {
          fr: updates["nameTranslations.fr"] ?? product.nameTranslations?.fr,
          en: updates["nameTranslations.en"] ?? product.nameTranslations?.en,
        },
        brand: updates.brand ?? product.brand,
        description: {
          ar: updates["description.ar"] ?? product.description?.ar,
          fr: updates["description.fr"] ?? product.description?.fr,
          en: updates["description.en"] ?? product.description?.en,
        },
      });
    }

    // Category rules are checked only when the category or sub-category CHANGES,
    // so a product in a category that was hidden later can still be edited.
    if (updates.category !== undefined || updates.subCategory !== undefined) {
      const newCategory: string =
        updates.category ?? product.category.toString();
      // Changing the main category without sending a sub-category resets it
      const newSub: string | null =
        updates.subCategory !== undefined
          ? updates.subCategory
          : updates.category !== undefined &&
              updates.category !== product.category.toString()
            ? null
            : (product.subCategory?.toString() ?? null);

      const categoryChanged =
        newCategory !== product.category.toString() ||
        (newSub ?? null) !== (product.subCategory?.toString() ?? null);

      if (categoryChanged) {
        const categoryError = await checkCategories(newCategory, newSub);
        if (categoryError) {
          res.status(400).json({ status: "error", message: categoryError });
          return;
        }
      }
      updates.category = newCategory;
      updates.subCategory = newSub;
    }

    // A fixed discount must stay lower than every price of the product,
    // otherwise lowering a price here would make the sale price 0 or negative.
    if (
      product.discount?.type === "fixed" &&
      (updates.basePrice !== undefined || updates.variants !== undefined)
    ) {
      const fixedValue = product.discount.value;
      const prices: number[] = [
        updates.basePrice ?? product.basePrice,
        ...(updates.variants ?? product.variants).map(
          (variant: { price: number }) => variant.price,
        ),
      ];
      if (prices.some((price) => fixedValue >= price)) {
        res.status(400).json({
          status: "error",
          message:
            "A price cannot be lower than the product's fixed discount. Remove or lower the discount first.",
        });
        return;
      }
    }

    // Customers lower the stock while the seller is editing. The form sends the
    // stock the seller SAW (stockBase) and the stock they WANT: only the
    // difference is applied on top of the live stock, so those orders are kept.
    if (updates.variants) {
      const liveStock = new Map<string, number>(
        product.variants.map((v) => [v.sku, v.stock] as [string, number]),
      );
      updates.variants = updates.variants.map((variant: any) => {
        const { stockBase, ...rest } = variant;
        const live = liveStock.get(variant.sku);
        if (live === undefined || stockBase === undefined) return rest;
        return {
          ...rest,
          stock: Math.max(0, live + (variant.stock - stockBase)),
        };
      });
    }

    // Status follows the stock (draft stays draft)
    updates.status = getStatusFromStock(
      updates.status ?? product.status,
      updates.variants ?? product.variants,
    );

    // A product without any image (e.g. created by a CSV import) stays a draft
    if (
      updates.status !== "draft" &&
      (updates.images ?? product.images).length === 0
    ) {
      res.status(400).json({
        status: "error",
        message: "Add at least one image before publishing",
      });
      return;
    }

    // Remember every image the product has BEFORE the update
    const imagesBefore = collectImages(product);

    // Images the product already had stay valid. Every NEW image must be
    // uploaded by the product's seller (or by the admin who is editing it).
    const newImages = [
      ...collectImages({ images: updates.images, variants: updates.variants }),
    ].filter((img) => !imagesBefore.has(img));
    if (
      findForeignImage(newImages, [product.sellerId.toString(), currentUserId])
    ) {
      res.status(400).json({ status: "error", message: FOREIGN_IMAGE_MESSAGE });
      return;
    }

    // 1. Update the database FIRST. If validation fails here, nothing was
    //    deleted from Cloudinary and the product is still intact.
    // The filter on updatedAt makes sure nothing (e.g. an order) changed the
    // product between our read and this write.
    const updatedProduct = await Product.findOneAndUpdate(
      { _id: id, updatedAt: (product as any).updatedAt },
      { $set: updates },
      { new: true, runValidators: true },
    ).lean();

    if (!updatedProduct) {
      const stillExists = await Product.exists({
        _id: id,
      });
      res.status(stillExists ? 409 : 404).json({
        status: "error",
        message: stillExists
          ? "The product changed while you were saving. Please try again."
          : "Product not found",
      });
      return;
    }

    // 2. Only now delete the images that are no longer used. We compare with
    //    what is REALLY saved (not with req.body), so fields the request did
    //    not send (e.g. variants) keep their images.
    const imagesAfter = collectImages(updatedProduct);
    const removedImages = [...imagesBefore].filter(
      (img) => !imagesAfter.has(img),
    );
    // A replaced or removed video is deleted as well
    if (product.video?.url && product.video.url !== updatedProduct.video?.url) {
      removedImages.push(product.video.url);
    }
    await deleteImagesFromCloudinary(removedImages, [
      product.sellerId.toString(),
      currentUserId,
    ]);

    res.status(200).json({
      status: "success",
      message: "Product updated successfully",
      data: { product: updatedProduct },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// Quick stock adjustment: add or remove units of one or more variants without
// opening the full edit page. Body: { adjustments: [{ sku, delta }] }
export const adjustProductStock = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;
    const { adjustments } = req.body as {
      adjustments: { sku: string; delta: number }[];
    };

    const product = await Product.findOne({ _id: id })
      .select("sellerId variants.sku")
      .lean();

    if (!product) {
      throw new AppError("Product not found", 404);
    }

    const currentUserId = (req as any).user.id;
    const isSuperAdmin = (req as any).user.role === "super-admin";

    if (!isSuperAdmin && product.sellerId.toString() !== currentUserId) {
      throw new AppError(
        "Unauthorized: You can only edit your own products",
        403,
      );
    }

    const knownSkus = new Set(product.variants.map((variant) => variant.sku));
    if (adjustments.some((adjustment) => !knownSkus.has(adjustment.sku))) {
      throw new AppError("One or more variants were not found", 404);
    }

    // ONE atomic update for all the variants: it is applied completely or not
    // at all. Removing units only matches if that variant still has enough
    // stock, so the stock can never go below 0 (even if orders arrive at the
    // same moment).
    const result = await Product.updateOne(
      {
        _id: id,
        $and: adjustments.map(({ sku, delta }) => ({
          variants: {
            $elemMatch: delta < 0 ? { sku, stock: { $gte: -delta } } : { sku },
          },
        })),
      },
      {
        $inc: Object.fromEntries(
          adjustments.map(({ delta }, index) => [
            `variants.$[v${index}].stock`,
            delta,
          ]),
        ),
      },
      {
        arrayFilters: adjustments.map(({ sku }, index) => ({
          [`v${index}.sku`]: sku,
        })),
      },
    );

    if (result.matchedCount === 0) {
      // The product exists and the SKUs are known, so the stock must have
      // changed (an order, another tab) and is now too low for this removal
      throw new AppError(
        "Not enough stock to remove that amount. Please refresh and try again.",
        409,
      );
    }

    // Bring the status back in line with the new stock (draft stays draft).
    // The status in the filter makes sure we never overwrite a change made at
    // the same moment: in that case we simply read again.
    let saved: {
      status: "active" | "draft" | "out_of_stock";
      variants: { sku: string; stock: number }[];
    } | null = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      saved = await Product.findOne({ _id: id })
        .select("status variants.sku variants.stock")
        .lean();
      if (!saved) break;

      const status = getStatusFromStock(saved.status, saved.variants);
      if (status === saved.status) break;

      const changed = await Product.updateOne(
        { _id: id, status: saved.status },
        { $set: { status } },
      );
      if (changed.modifiedCount === 1) {
        saved = { ...saved, status };
        break;
      }
    }

    res.status(200).json({
      status: "success",
      message: "Stock updated successfully",
      data: {
        product: {
          _id: id,
          status: saved?.status,
          variants: saved?.variants.map(({ sku, stock }) => ({ sku, stock })),
        },
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const deleteProduct = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;

    const product = await Product.findOne({
      _id: id,
    });

    if (!product) {
      res.status(404).json({ status: "error", message: "Product not found" });
      return;
    }

    const currentUserId = (req as any).user.id;
    const isSuperAdmin = (req as any).user.role === "super-admin";

    if (!isSuperAdmin && product.sellerId.toString() !== currentUserId) {
      res.status(403).json({
        status: "error",
        message: "Unauthorized: You can only delete your own products",
      });
      return;
    }

    // Delete from the database FIRST, then clean up Cloudinary.
    // If Cloudinary fails we only keep a stray image, never a product with broken images.
    await Product.findByIdAndDelete(id);
    await deleteReviewsOfProducts([product._id]);
    await deleteImagesFromCloudinary(collectMedia(product), [
      product.sellerId.toString(),
      currentUserId,
    ]);

    res.status(200).json({
      status: "success",
      message: "Product deleted successfully",
      data: null,
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const bulkDeleteProducts = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { productIds, categoryId, all } = req.body;

    const currentUserId = (req as any).user.id;
    const isSuperAdmin = (req as any).user.role === "super-admin";

    const hasProductIds = Array.isArray(productIds);
    const hasCategoryId = categoryId !== undefined;
    const hasAll = all !== undefined;

    if ([hasProductIds, hasCategoryId, hasAll].filter(Boolean).length !== 1) {
      throw new AppError(
        "Provide exactly one of: productIds, categoryId or all",
        400,
      );
    }

    const filter: any = {};

    // A seller can only ever reach his own products. The admin reaches everyone's.
    if (!isSuperAdmin) filter.sellerId = currentUserId;

    // For a selection we know how many products we must find
    let expectedCount: number | null = null;

    if (hasProductIds) {
      if (productIds.length === 0) {
        throw new AppError("Please select at least one product", 400);
      }

      if (productIds.length > 100) {
        throw new AppError("You can delete up to 100 products at once", 400);
      }

      if (!productIds.every((id: unknown) => isValidObjectId(id))) {
        throw new AppError("One or more product IDs are invalid", 400);
      }

      const uniqueIds = [...new Set(productIds)];

      if (uniqueIds.length !== productIds.length) {
        throw new AppError("Duplicate product IDs are not allowed", 400);
      }

      filter._id = { $in: uniqueIds };
      expectedCount = uniqueIds.length;
    } else if (hasCategoryId) {
      if (!isValidObjectId(categoryId)) {
        throw new AppError("Invalid category ID", 400);
      }

      // Products of this main category or of this sub-category
      filter.$or = [{ category: categoryId }, { subCategory: categoryId }];
    } else if (all !== true) {
      throw new AppError('"all" must be true', 400);
    }

    const products = await Product.find(filter)
      .select("sellerId images variants.images video")
      .lean();

    if (products.length === 0) {
      throw new AppError("No matching products were found", 404);
    }

    if (expectedCount !== null && products.length !== expectedCount) {
      throw new AppError(
        "Some products were not found, are not yours, or were already deleted",
        404,
      );
    }

    // Delete exactly the products we found
    const result = await Product.deleteMany({
      _id: { $in: products.map((product) => product._id) },
    });
    await deleteReviewsOfProducts(products.map((product) => product._id));

    // Collect all main and variant images
    const images = new Set<string>();
    products.forEach((product) => {
      collectMedia(product).forEach((image) => images.add(image));
    });

    // Cleanup is allowed only inside the folders of these products' sellers
    const allowedUserIds = new Set<string>([
      currentUserId,
      ...products.map((product) => product.sellerId.toString()),
    ]);

    // Return promptly; Cloudinary cleanup is best-effort background work.
    const imageList = [...images];
    const userIdList = [...allowedUserIds];

    setImmediate(() => {
      deleteImagesFromCloudinary(imageList, userIdList).catch((error) => {
        console.error("Bulk-delete Cloudinary cleanup failed:", error);
      });
    });

    res.status(200).json({
      status: "success",
      message: `${result.deletedCount} products deleted successfully`,
      data: { deletedCount: result.deletedCount },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// Publish (active) or hide (draft) several products at once.
// Sellers can only change their own products; the admin can change any.
export const bulkUpdateProductStatus = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { productIds, status } = req.body;

    if (status !== "active" && status !== "draft") {
      throw new AppError('Status must be "active" or "draft"', 400);
    }

    if (!Array.isArray(productIds) || productIds.length === 0) {
      throw new AppError("Please select at least one product", 400);
    }

    if (productIds.length > 100) {
      throw new AppError("You can update up to 100 products at once", 400);
    }

    if (!productIds.every((id: unknown) => isValidObjectId(id))) {
      throw new AppError("One or more product IDs are invalid", 400);
    }

    const uniqueIds = [...new Set(productIds)];

    if (uniqueIds.length !== productIds.length) {
      throw new AppError("Duplicate product IDs are not allowed", 400);
    }

    const currentUserId = (req as any).user.id;
    const isSuperAdmin = (req as any).user.role === "super-admin";

    const products = await Product.find({
      _id: { $in: uniqueIds },
    }).select("sellerId variants.stock images");

    if (products.length !== uniqueIds.length) {
      throw new AppError(
        "Some products were not found or have been deleted",
        404,
      );
    }

    if (
      !isSuperAdmin &&
      products.some((product) => product.sellerId.toString() !== currentUserId)
    ) {
      throw new AppError("You can only update your own products", 403);
    }

    if (status === "active" && products.some((p) => p.images.length === 0)) {
      throw new AppError("Add at least one image before publishing", 400);
    }

    if (status === "draft") {
      await Product.updateMany(
        { _id: { $in: uniqueIds } },
        { $set: { status: "draft" } },
      );
    } else {
      // Publishing a product with no stock makes it "out_of_stock", not "active"
      const inStockIds: (typeof products)[number]["_id"][] = [];
      const outOfStockIds: (typeof products)[number]["_id"][] = [];
      products.forEach((product) => {
        (product.variants.some((variant) => variant.stock > 0)
          ? inStockIds
          : outOfStockIds
        ).push(product._id);
      });

      await Promise.all([
        Product.updateMany(
          { _id: { $in: inStockIds } },
          { $set: { status: "active" } },
        ),
        Product.updateMany(
          { _id: { $in: outOfStockIds } },
          { $set: { status: "out_of_stock" } },
        ),
      ]);
    }

    res.status(200).json({
      status: "success",
      message:
        status === "active"
          ? `${products.length} products published`
          : `${products.length} products moved to draft`,
      data: { affectedCount: products.length },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const applyDiscount = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const sellerId = (req as any).user.id;
    const { productIds, categoryId, all, discount } = req.body;

    // The seller must target exactly one of: selected products, one category, all
    const hasProductIds = Array.isArray(productIds);
    const hasCategoryId = categoryId !== undefined;
    const hasAll = all !== undefined;

    if ([hasProductIds, hasCategoryId, hasAll].filter(Boolean).length !== 1) {
      throw new AppError(
        "Provide exactly one of: productIds, categoryId or all",
        400,
      );
    }

    // Only the seller's own products, whatever the target is
    const filter: any = {
      sellerId,
    };

    if (hasProductIds) {
      if (
        productIds.length === 0 ||
        productIds.length > 100 ||
        !productIds.every((id: unknown) => isValidObjectId(id))
      ) {
        throw new AppError("Invalid product selection (1–100 products)", 400);
      }

      const uniqueIds = [...new Set(productIds)];

      if (uniqueIds.length !== productIds.length) {
        throw new AppError("Duplicate product IDs are not allowed", 400);
      }

      filter._id = { $in: uniqueIds };
    } else if (hasCategoryId) {
      if (!isValidObjectId(categoryId)) {
        throw new AppError("Invalid category ID", 400);
      }

      // Includes products assigned to this main category or sub-category.
      filter.$or = [{ category: categoryId }, { subCategory: categoryId }];
    } else if (all !== true) {
      throw new AppError('"all" must be true', 400);
    }

    // null means remove the discount.
    let cleanDiscount: DiscountInfo | null = null;

    if (discount !== null) {
      if (
        !discount ||
        !["percentage", "fixed"].includes(discount.type) ||
        typeof discount.value !== "number" ||
        !Number.isFinite(discount.value) ||
        discount.value <= 0
      ) {
        throw new AppError("Invalid discount details", 400);
      }

      if (discount.type === "percentage" && discount.value > MAX_PERCENTAGE) {
        throw new AppError(
          `Percentage discount cannot exceed ${MAX_PERCENTAGE}%`,
          400,
        );
      }

      const startsAt =
        discount.startsAt == null || discount.startsAt === ""
          ? null
          : new Date(discount.startsAt);

      const endsAt =
        discount.endsAt == null || discount.endsAt === ""
          ? null
          : new Date(discount.endsAt);

      if (
        (startsAt && Number.isNaN(startsAt.getTime())) ||
        (endsAt && Number.isNaN(endsAt.getTime()))
      ) {
        throw new AppError("Invalid discount dates", 400);
      }

      if (startsAt && endsAt && endsAt <= startsAt) {
        throw new AppError(
          "Discount end date must be after its start date",
          400,
        );
      }

      // A discount that is already over would be saved but never shown
      if (endsAt && endsAt.getTime() <= Date.now()) {
        throw new AppError("Discount end date must be in the future", 400);
      }

      // Build a clean object: nothing else from the request body is saved
      cleanDiscount = {
        type: discount.type,
        value: discount.value,
        startsAt,
        endsAt,
      };
    }

    const products = await Product.find(filter).select(
      "_id basePrice variants.price",
    );

    if (products.length === 0) {
      throw new AppError("No matching products were found", 404);
    }

    if (cleanDiscount?.type === "fixed") {
      const fixedValue = cleanDiscount.value;

      const invalidProduct = products.some((product) => {
        const prices = [
          product.basePrice,
          ...(product.variants || []).map((variant) => variant.price),
        ];

        return prices.some((price) => fixedValue >= price);
      });

      if (invalidProduct) {
        throw new AppError(
          "The fixed discount must be lower than every affected product and variant price",
          400,
        );
      }
    }

    await Product.updateMany(
      { _id: { $in: products.map((product) => product._id) }, sellerId },
      { $set: { discount: cleanDiscount } },
      { runValidators: true },
    );

    res.status(200).json({
      status: "success",
      message: cleanDiscount
        ? "Discount applied successfully"
        : "Discount removed successfully",
      data: { affectedCount: products.length },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const toggleProductFeatured = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;

    const product = await Product.findOne({
      _id: id,
    });
    if (!product) {
      res.status(404).json({ status: "error", message: "Product not found" });
      return;
    }

    const updatedProduct = await Product.findByIdAndUpdate(
      id,
      { isFeatured: !product.isFeatured },
      { new: true },
    );

    res.status(200).json({
      status: "success",
      message: `Product ${
        updatedProduct?.isFeatured ? "featured" : "unfeatured"
      } successfully`,
      data: { product: updatedProduct },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// GET /products/my-categories (seller)
// The ids of the main and sub-categories the seller has products in (drafts
// included). The discount dialog only offers these categories.
export const getMyCategoryIds = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const match = {
      sellerId: toObjectId((req as any).user.id),
    };

    const [categories, subCategories] = await Promise.all([
      Product.distinct("category", match),
      Product.distinct("subCategory", match),
    ]);

    const categoryIds = [...categories, ...subCategories]
      .filter(Boolean)
      .map(String);

    res.status(200).json({ status: "success", data: { categoryIds } });
  } catch (error) {
    sendError(res, error);
  }
};
