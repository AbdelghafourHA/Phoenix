// Housekeeping for reviews. Run it now and then (for example once a month).
//
//   npx ts-node scripts/cleanupOrphanReviews.ts              -> only LISTS what it would do
//   npx ts-node scripts/cleanupOrphanReviews.ts --delete     -> deletes the reviews of products that no longer exist
//   npx ts-node scripts/cleanupOrphanReviews.ts --recompute  -> writes every product's average and count again
//
// Why: when a product (or a whole seller) is deleted, its reviews stay in the
// database. Nobody sees them (the website only shows the reviews of existing
// products), but they take space. --recompute is a repair tool: the averages are
// kept right automatically, this only makes sure.
import "../config/env";
import mongoose from "mongoose";
import Product from "../models/Product";
import Review from "../models/Review";
import { recomputeProductRating } from "../utils/reviews";

// Pure function (tested): ids that are in `used` but not in `existing`
export const findMissing = (used: string[], existing: Set<string>): string[] =>
  used.filter((id) => !existing.has(id));

const CHUNK = 500;

const run = async () => {
  const doDelete = process.argv.includes("--delete");
  const doRecompute = process.argv.includes("--recompute");

  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGO_URI is not set");
  await mongoose.connect(uri);

  const reviewed = (await Review.distinct("product")).map(String);
  console.log(`${reviewed.length} products have reviews.`);

  // Which of them still exist?
  const existing = new Set<string>();
  for (let i = 0; i < reviewed.length; i += CHUNK) {
    const rows = await Product.find({ _id: { $in: reviewed.slice(i, i + CHUNK) } })
      .select("_id")
      .lean();
    rows.forEach((row) => existing.add(String(row._id)));
  }

  const missing = findMissing(reviewed, existing);
  const orphanCount = missing.length
    ? await Review.countDocuments({ product: { $in: missing } })
    : 0;
  console.log(`${orphanCount} reviews belong to ${missing.length} deleted products.`);

  if (doDelete && missing.length) {
    const result = await Review.deleteMany({ product: { $in: missing } });
    console.log(`Deleted ${result.deletedCount} reviews.`);
  } else if (missing.length) {
    console.log("Nothing deleted. Add --delete to delete them.");
  }

  if (doRecompute) {
    let done = 0;
    for (const id of reviewed.filter((id) => existing.has(id))) {
      await recomputeProductRating(id);
      done++;
    }
    console.log(`Average and count written again for ${done} products.`);
  }

  await mongoose.disconnect();
};

// Only when started from the command line (the tests import this file)
if (require.main === module) {
  run().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
