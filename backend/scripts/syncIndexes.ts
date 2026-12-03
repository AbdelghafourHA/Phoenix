import "../config/env";
import mongoose from "mongoose";
import Product from "../models/Product";
import Category from "../models/Category";

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI as string);
  const dropped = await Product.syncIndexes(); // drops indexes not in the schema, creates the new ones
  console.log("Dropped old indexes:", dropped);
  console.log(
    "Current indexes:",
    (await Product.collection.indexes()).map((i) => i.name)
  );
  await Category.syncIndexes();
  console.log(
    "Category indexes:",
    (await Category.collection.indexes()).map((i) => i.name)
  );
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
