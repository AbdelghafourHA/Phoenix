import "../config/env";
import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import User from "../models/User";
import Category from "../models/Category";
import Product from "../models/Product";
import { getStatusFromStock } from "../utils/stockStatus";

// Adds the demo products from scripts/seed-products.json to the database.
//
// Run it from the backend folder (the seller email is required):
//   npx ts-node-dev --transpile-only scripts/seedProducts.ts seller@example.com
//
// - Categories are found by their slug (run seedCategories.ts first).
// - Running it twice is safe: products that already exist are skipped.
// - To use your own placeholder images, set SEED_IMAGES (comma-separated URLs).

type SeedProduct = {
  name: string;
  description: string;
  category: string; // main category slug
  subCategory?: string | null; // sub-category slug
  audience?: "men" | "women" | "kids" | "unisex" | null;
  brand?: string;
  basePrice: number;
  options?: { name: string; values: string[] }[];
  stock?: number; // stock of EVERY variant (default 20)
  status?: "active" | "draft" | "out_of_stock";
  isFeatured?: boolean;
  ratings?: number;
  numReviews?: number;
};

const DEFAULT_IMAGES = [
  "sample.jpg",
  "cld-sample.jpg",
  "cld-sample-2.jpg",
  "cld-sample-3.jpg",
  "cld-sample-4.jpg",
  "cld-sample-5.jpg",
].map((file) => `https://res.cloudinary.com/demo/image/upload/${file}`);

const imagePool = process.env.SEED_IMAGES
  ? process.env.SEED_IMAGES.split(",")
      .map((url) => url.trim())
      .filter(Boolean)
  : DEFAULT_IMAGES;

// Every combination of the options: Size S/M + Color red/blue = 4 variants
const buildVariants = (product: SeedProduct, index: number) => {
  const options = product.options ?? [];
  const stock = product.stock ?? 20;

  let combinations: Record<string, string>[] = [{}];
  for (const option of options) {
    combinations = combinations.flatMap((combination) =>
      option.values.map((value) => ({ ...combination, [option.name]: value }))
    );
  }

  return combinations.map((attributes, i) => ({
    sku: `SEED-${index + 1}-${i + 1}`,
    attributes,
    price: product.basePrice,
    stock,
    images: [] as string[],
  }));
};

const run = async () => {
  const sellerEmail = (process.argv[2] || process.env.SEED_SELLER_EMAIL || "")
    .trim()
    .toLowerCase();

  await mongoose.connect(process.env.MONGO_URI as string);

  if (!sellerEmail) {
    const sellers = await User.find({
      role: { $in: ["seller", "super-admin"] },
    })
      .select("email role")
      .lean();
    console.log("Please give the seller's email, for example:");
    console.log(
      "  npx ts-node-dev --transpile-only scripts/seedProducts.ts seller@example.com"
    );
    console.log("\nAccounts you can use:");
    sellers.forEach((u) => console.log(`  ${u.email}  (${u.role})`));
    await mongoose.disconnect();
    return;
  }

  const seller = await User.findOne({ email: sellerEmail }).select("_id email");
  if (!seller) {
    console.error(`No user found with the email "${sellerEmail}".`);
    await mongoose.disconnect();
    process.exit(1);
  }

  const file = path.resolve(process.cwd(), "scripts", "seed-products.json");
  const products: SeedProduct[] = JSON.parse(fs.readFileSync(file, "utf-8"));

  const categories = await Category.find().lean();
  const bySlug = new Map(categories.map((c) => [c.slug, c]));

  let created = 0;
  let skipped = 0;

  for (const [index, item] of products.entries()) {
    const main = bySlug.get(item.category);
    const sub = item.subCategory ? bySlug.get(item.subCategory) : null;

    if (!main || main.parent) {
      console.warn(
        `SKIP "${item.name}": main category "${item.category}" not found`
      );
      skipped++;
      continue;
    }
    if (item.subCategory && (!sub || String(sub.parent) !== String(main._id))) {
      console.warn(
        `SKIP "${item.name}": "${item.subCategory}" is not a sub-category of "${item.category}"`
      );
      skipped++;
      continue;
    }

    const exists = await Product.exists({
      sellerId: seller._id,
      name: item.name,
      isDeleted: { $ne: true },
    });
    if (exists) {
      skipped++;
      continue;
    }

    const variants = buildVariants(item, index);

    await Product.create({
      name: item.name,
      description: { ar: item.description, fr: "", en: "" },
      category: main._id,
      subCategory: sub ? sub._id : null,
      audience: item.audience ?? null,
      brand: item.brand,
      images: [
        imagePool[index % imagePool.length],
        imagePool[(index + 1) % imagePool.length],
      ],
      basePrice: item.basePrice,
      sellerId: seller._id,
      options: item.options ?? [],
      variants,
      status: getStatusFromStock(item.status ?? "active", variants),
      isFeatured: item.isFeatured ?? false,
      ratings: item.ratings ?? 0,
      numReviews: item.numReviews ?? 0,
    });
    created++;
  }

  console.log(
    `Done: ${created} products created for ${seller.email}, ${skipped} skipped.`
  );
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
