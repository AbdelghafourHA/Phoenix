import { ClientSession, Types } from "mongoose";
import Product from "../models/Product";
import { getStatusFromStock } from "./stockStatus";

// A product is "out_of_stock" when ALL its variants are at 0 (draft stays
// draft). After the stock changes, bring that status back in line.
// Always called INSIDE the same transaction that changed the stock.
export const syncProductStatuses = async (
  productIds: (string | Types.ObjectId)[],
  session: ClientSession
): Promise<void> => {
  if (productIds.length === 0) return;

  const products = await Product.find({ _id: { $in: productIds } })
    .select("status variants.stock")
    .session(session)
    .lean();

  for (const product of products) {
    const status = getStatusFromStock(product.status, product.variants);
    if (status !== product.status) {
      await Product.updateOne(
        { _id: product._id },
        { $set: { status } },
        { session }
      );
    }
  }
};

// A cancelled order gives its units back. If the product (or that variant) no
// longer exists, there is nothing to restore: the update simply matches nothing.
export const restoreStock = async (
  items: { product: Types.ObjectId; sku: string; quantity: number }[],
  session: ClientSession
): Promise<void> => {
  for (const item of items) {
    await Product.updateOne(
      { _id: item.product, "variants.sku": item.sku },
      { $inc: { "variants.$.stock": item.quantity } },
      { session }
    );
  }

  await syncProductStatuses(
    [...new Set(items.map((item) => String(item.product)))],
    session
  );
};
