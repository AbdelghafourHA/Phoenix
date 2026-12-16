import { Request, Response } from "express";
import { Types } from "mongoose";
import { sendError } from "../middlewares/errorHandler";
import Product from "../models/Product";
import { getUnitPrice } from "../utils/pricing";

// POST /cart/check   body: { items: [{ productId, sku }] }
//
// The cart lives in the buyer's browser (product + SKU + quantity only).
// This route gives back the CURRENT truth for each item, in the same order:
//  - "ok"           : buyable, with its current price and stock
//  - "out_of_stock" : still exists, but the variant has no stock left
//  - "removed"      : gone (deleted, draft, variant deleted, seller deleted)
// It is public: guests have a cart too. It only reads, it never changes data.
export const checkCart = async (req: Request, res: Response): Promise<void> => {
  try {
    const items = req.body.items as { productId: string; sku: string }[];

    const productIds = [
      ...new Set(items.map((item) => item.productId.toLowerCase())),
    ];

    // Drafts and deleted products are invisible to buyers: same rule as the store
    const products = await Product.find({
      _id: { $in: productIds },

      status: { $in: ["active", "out_of_stock"] },
    })
      .select("name nameTranslations images discount sellerId variants")
      .populate("sellerId", "name isActive")
      .lean();

    const productById = new Map(
      products.map((product) => [String(product._id), product])
    );

    const lines = items.map(({ productId, sku }) => {
      const product = productById.get(productId.toLowerCase());
      const variant = product?.variants.find((v) => v.sku === sku);
      // populate() gives null when the seller account no longer exists
      const seller = product?.sellerId as unknown as {
        _id: Types.ObjectId;
        name: string;
        isActive?: boolean;
      } | null;

      // A deleted or DISABLED seller cannot sell anymore
      if (!product || !variant || !seller || seller.isActive === false) {
        return { productId, sku, status: "removed" as const };
      }

      return {
        productId,
        sku,
        status: variant.stock > 0 ? ("ok" as const) : ("out_of_stock" as const),
        name: product.name,
        // The French / English names (the page shows the visitor's language)
        nameTranslations: {
          fr: product.nameTranslations?.fr ?? "",
          en: product.nameTranslations?.en ?? "",
        },
        // The variant's own photo first, like the product page does
        image: variant.images?.[0] ?? product.images[0] ?? null,
        attributes: variant.attributes,
        originalPrice: variant.price,
        // Price after the discount (the same rules as the product page)
        unitPrice: getUnitPrice(variant.price, product.discount),
        stock: variant.stock,
        seller: { _id: String(seller._id), name: seller.name },
      };
    });

    res.set("Cache-Control", "no-store");
    res.status(200).json({ status: "success", data: { items: lines } });
  } catch (error) {
    sendError(res, error);
  }
};
