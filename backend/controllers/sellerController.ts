import { Request, Response } from "express";
import { Types, PipelineStage } from "mongoose";
import { sendError } from "../middlewares/errorHandler";
import User from "../models/User";
import Product from "../models/Product";
import { categoryFilterFromSlug } from "../utils/categoryFilter";
import { normalizeSearchText } from "../utils/searchText";

// PUBLIC endpoint: featured sellers for the homepage.
// Anyone can call it, so it only returns fields that are safe to show
// publicly (name + image). No email, no role, no password.
export const getFeaturedSellers = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    // ?limit=4 (default 4, min 1, max 12)
    const limit = Math.min(
      12,
      Math.max(1, Math.floor(Number(req.query.limit)) || 4)
    );

    // Only sellers who have a public page (at least one visible product),
    // otherwise the homepage would link to a store page that does not exist
    const sellers = await Product.aggregate([
      ...sellerStatsStages({}),
      { $match: { isFeatured: true } },
      { $sort: { memberSince: -1, _id: 1 } },
      { $limit: limit },
      {
        $project: {
          _id: 1,
          name: 1,
          image: 1,
          isFeatured: 1,
          productCount: 1,
          reviewCount: 1,
          rating: 1,
        },
      },
    ]);

    res.status(200).json({
      status: "success",
      results: sellers.length,
      data: { sellers },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// Public sellers pages
// ---------------------------------------------------------------------------
// A seller is listed only if he has at least one product people can see.
// Everything returned here is safe to show publicly: never the email.

const VISIBLE_PRODUCTS: Record<string, any> = {
  isDeleted: { $ne: true },
  status: { $in: ["active", "out_of_stock"] },
};

const SELLERS_PER_PAGE = 12;
const MAX_SELLERS_PER_PAGE = 24;
const MAX_SEARCH_WORDS = 6;

// Sort options (every one ends with _id so pages never overlap or skip a seller)
const SELLER_SORTS: Record<string, Record<string, 1 | -1>> = {
  featured: { isFeatured: -1, productCount: -1, name: 1, _id: 1 },
  products: { productCount: -1, name: 1, _id: 1 },
  newest: { memberSince: -1, _id: 1 },
  rating: { rating: -1, reviewCount: -1, productCount: -1, _id: 1 },
};

// One row per seller, with his numbers computed from his visible products.
// "rating" is the average of his products' ratings, weighted by how many
// reviews each one has (null when he has no reviews yet).
const sellerStatsStages = (
  sellerFilter: Record<string, unknown>
): PipelineStage[] => [
  { $match: { ...VISIBLE_PRODUCTS, ...sellerFilter } },
  {
    $group: {
      _id: "$sellerId",
      productCount: { $sum: 1 },
      reviewCount: { $sum: "$numReviews" },
      ratingSum: { $sum: { $multiply: ["$ratings", "$numReviews"] } },
    },
  },
  {
    $lookup: {
      from: User.collection.name,
      localField: "_id",
      foreignField: "_id",
      as: "seller",
    },
  },
  { $unwind: "$seller" },
  { $match: { "seller.role": "seller" } }, // a deleted or changed account never shows
  // Whitelist: this is the ONLY place that decides what is public
  {
    $project: {
      _id: 1,
      name: "$seller.name",
      image: "$seller.image",
      isFeatured: "$seller.isFeatured",
      memberSince: "$seller.createdAt",
      productCount: 1,
      reviewCount: 1,
      rating: {
        $cond: [
          { $gt: ["$reviewCount", 0] },
          { $round: [{ $divide: ["$ratingSum", "$reviewCount"] }, 1] },
          null,
        ],
      },
    },
  },
];

// GET /sellers?search=&category=<slug>&sort=&page=&limit=
export const getSellers = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const limit = Math.min(
      MAX_SELLERS_PER_PAGE,
      Math.max(1, Math.floor(Number(req.query.limit)) || SELLERS_PER_PAGE)
    );
    const sort = SELLER_SORTS[String(req.query.sort)] || SELLER_SORTS.featured;

    // Filters that narrow down WHICH sellers are listed. Each filter gives a
    // list of allowed seller ids; a seller must be in ALL of the lists.
    const allowedLists: Types.ObjectId[][] = [];

    // By category: sellers who have a visible product in it
    if (req.query.category) {
      const categoryFilter = await categoryFilterFromSlug(
        String(req.query.category)
      );
      allowedLists.push(
        (await Product.distinct("sellerId", {
          ...VISIBLE_PRODUCTS,
          ...categoryFilter,
        })) as Types.ObjectId[]
      );
    }

    // By name: every word must be in the name, ignoring accents, case and
    // Arabic letter variants (same rules as the product search)
    const words = [
      ...new Set(
        normalizeSearchText(String(req.query.search ?? "").slice(0, 100))
          .split(" ")
          .filter(Boolean)
      ),
    ].slice(0, MAX_SEARCH_WORDS);

    if (words.length > 0) {
      const sellers = await User.find({ role: "seller" }).select("name").lean();
      allowedLists.push(
        sellers
          .filter((seller) => {
            const key = normalizeSearchText(seller.name);
            return words.every((word) => key.includes(word));
          })
          .map((seller) => seller._id as Types.ObjectId)
      );
    }

    const allowed = allowedLists.length
      ? allowedLists.reduce((a, b) =>
          a.filter((id) => b.some((other) => other.equals(id)))
        )
      : null; // no filter: every seller

    const [result] = await Product.aggregate([
      ...sellerStatsStages(allowed ? { sellerId: { $in: allowed } } : {}),
      {
        $facet: {
          items: [
            { $sort: sort },
            { $skip: (page - 1) * limit },
            { $limit: limit },
          ],
          total: [{ $count: "count" }],
        },
      },
    ]).collation({ locale: "en", strength: 2 }); // "adidas" and "Zara" sort naturally

    const sellers = result?.items ?? [];
    const total: number = result?.total?.[0]?.count ?? 0;
    const totalPages = Math.ceil(total / limit);

    res.status(200).json({
      status: "success",
      results: sellers.length,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: { sellers },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// GET /sellers/:id  (404 when he is not a seller or has nothing to show)
export const getSeller = async (req: Request, res: Response): Promise<void> => {
  try {
    const sellerId = new Types.ObjectId(String(req.params.id));
    const [seller] = await Product.aggregate(sellerStatsStages({ sellerId }));

    if (!seller) {
      res.status(404).json({ status: "error", message: "Seller not found" });
      return;
    }

    // The categories (main + sub) he sells in: the store page only offers these
    const [categories, subCategories] = await Promise.all([
      Product.distinct("category", { ...VISIBLE_PRODUCTS, sellerId }),
      Product.distinct("subCategory", { ...VISIBLE_PRODUCTS, sellerId }),
    ]);
    const categoryIds = [...categories, ...subCategories]
      .filter(Boolean)
      .map(String);

    res.status(200).json({
      status: "success",
      data: { seller: { ...seller, categoryIds } },
    });
  } catch (error) {
    sendError(res, error);
  }
};
