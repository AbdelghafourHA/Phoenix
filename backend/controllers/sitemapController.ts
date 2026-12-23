import { Request, Response } from "express";
import { sendError } from "../middlewares/errorHandler";
import Product from "../models/Product";
import { getDisabledSellerIds } from "../utils/disabledSellers";

// The sitemap only needs the address and the date of each product, so this
// answer is tiny (about 130 bytes a product) compared with the full product
// list (the whole product, 100 per page). A shop with 100 000 products costs
// 50 small requests instead of 1 000 big ones.
const DEFAULT_LIMIT = 2000;
const MAX_LIMIT = 5000;

// GET /products/sitemap?page=1&limit=2000
// Products people can see in the store (in stock or sold out, never drafts,
// never the products of a disabled seller), OLDEST first: a new product goes
// to the END, so the older pages never change and Google keeps them.
export const getSitemapProducts = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const limit = Math.min(
      MAX_LIMIT,
      Math.max(1, Math.floor(Number(req.query.limit)) || DEFAULT_LIMIT)
    );

    const filter: any = {
      status: { $in: ["active", "out_of_stock"] },
    };
    const disabledSellers = await getDisabledSellerIds();
    if (disabledSellers.length > 0) {
      filter.sellerId = { $nin: disabledSellers };
    }

    const [total, products] = await Promise.all([
      Product.countDocuments(filter),
      Product.find(filter)
        .sort({ createdAt: 1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select("name updatedAt")
        .lean(),
    ]);

    res.status(200).json({
      status: "success",
      data: { products },
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};
