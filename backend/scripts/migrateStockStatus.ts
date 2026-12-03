import "../config/env";
import mongoose from "mongoose";
import Product from "../models/Product";

// Run ONCE, from the backend folder:
//   npx ts-node-dev --transpile-only scripts/migrateStockStatus.ts
//
// Makes the status of EXISTING products follow their stock, like new edits do:
//   - active + every variant at 0 stock  -> out_of_stock
//   - out_of_stock + a variant in stock  -> active
// Drafts and deleted products are never touched. Safe to run more than once.

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI as string);

  const hasStock = { variants: { $elemMatch: { stock: { $gt: 0 } } } };
  const noStock = { variants: { $not: { $elemMatch: { stock: { $gt: 0 } } } } };

  const toOut = await Product.collection.updateMany(
    { isDeleted: { $ne: true }, status: "active", ...noStock },
    { $set: { status: "out_of_stock" } }
  );
  const toActive = await Product.collection.updateMany(
    { isDeleted: { $ne: true }, status: "out_of_stock", ...hasStock },
    { $set: { status: "active" } }
  );

  console.log(`Moved to out_of_stock: ${toOut.modifiedCount}`);
  console.log(`Moved back to active: ${toActive.modifiedCount}`);

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
