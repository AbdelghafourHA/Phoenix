import "../config/env";
import mongoose from "mongoose";
import Product from "../models/Product";
import { buildSearchKey } from "../utils/searchText";

// Run ONCE, from the backend folder:
//   npx ts-node-dev --transpile-only scripts/migrateSearchKey.ts
//
// Builds the search text (searchKey) of every EXISTING product.
// IMPORTANT: until this has run, old products will NOT be found by the search.
// Safe to run more than once.

const BATCH_SIZE = 200;

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI as string);

  // Raw collection: we also want deleted/draft products to be searchable in the dashboards
  const cursor = Product.collection.find(
    {},
    { projection: { name: 1, brand: 1, description: 1 } }
  );

  let batch: any[] = [];
  let total = 0;

  const flush = async () => {
    if (batch.length === 0) return;
    await Product.collection.bulkWrite(batch);
    total += batch.length;
    batch = [];
  };

  for await (const product of cursor) {
    // Very old products may still have a plain-text description
    const description =
      typeof product.description === "string"
        ? { ar: product.description }
        : product.description;

    batch.push({
      updateOne: {
        filter: { _id: product._id },
        update: {
          $set: {
            searchKey: buildSearchKey({
              name: product.name,
              brand: product.brand,
              description,
            }),
          },
        },
      },
    });
    if (batch.length >= BATCH_SIZE) await flush();
  }
  await flush();

  console.log(`Done: ${total} products indexed for search.`);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
