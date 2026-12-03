import "../config/env";
import mongoose from "mongoose";
import Product from "../models/Product";

// Run ONCE, from the backend folder:
//   npx ts-node-dev --transpile-only scripts/migrateDescriptions.ts
//
// Turns the old description (plain text) into { ar, fr, en }.
// The old text becomes the Arabic description. Products that were already
// migrated are not touched, so running it twice is safe.

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI as string);

  // Raw collection access: Mongoose would try to cast the old text to an object
  const result = await Product.collection.updateMany(
    { description: { $type: "string" } },
    [{ $set: { description: { ar: "$description", fr: "", en: "" } } }]
  );

  console.log(`Done: ${result.modifiedCount} products migrated.`);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
