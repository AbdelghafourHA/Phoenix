// Finds photos and videos that are on Cloudinary but used by NOTHING: a seller
// uploaded them, then closed the page without saving. They cost storage for
// nothing. Direct uploads make this possible, so run this now and then
// (for example once a week).
//
//   npx ts-node scripts/cleanupOrphanUploads.ts            -> only LISTS them
//   npx ts-node scripts/cleanupOrphanUploads.ts --delete   -> deletes them
//
// Safety:
//  - only files inside phoenix_mall/products/ are looked at
//  - a file younger than 48 hours is never touched (a seller may still be
//    filling the form)
//  - a file used by a product, a variant, a product video, a seller logo or a
//    home slide is never touched
import "../config/env";
import mongoose from "mongoose";
import cloudinary from "../config/cloudinary";
import Product from "../models/Product";
import User from "../models/User";
import HeroSlide from "../models/HeroSlide";
import { UPLOADS_FOLDER, publicIdFromUrl } from "../utils/cloudinaryImages";

const MIN_AGE_MS = 48 * 60 * 60 * 1000;

export type CloudFile = { public_id: string; created_at: string };

// Pure function (tested): which of the files are unused AND old enough
export const findOrphans = (
  files: CloudFile[],
  usedIds: Set<string>,
  now = Date.now()
): CloudFile[] =>
  files.filter(
    (file) =>
      file.public_id.startsWith(`${UPLOADS_FOLDER}/`) &&
      !file.public_id.includes("..") &&
      !usedIds.has(file.public_id) &&
      now - new Date(file.created_at).getTime() >= MIN_AGE_MS
  );

const listAll = async (
  resourceType: "image" | "video"
): Promise<CloudFile[]> => {
  const all: CloudFile[] = [];
  let cursor: string | undefined;
  do {
    const page: any = await cloudinary.api.resources({
      type: "upload",
      resource_type: resourceType,
      prefix: `${UPLOADS_FOLDER}/`,
      max_results: 500,
      next_cursor: cursor,
    });
    for (const file of page.resources ?? []) {
      all.push({ public_id: file.public_id, created_at: file.created_at });
    }
    cursor = page.next_cursor;
  } while (cursor);
  return all;
};

const collectUsedIds = async (): Promise<Set<string>> => {
  const used = new Set<string>();
  const add = (url?: string | null) => {
    if (!url) return;
    const id = publicIdFromUrl(url);
    if (id) used.add(id);
  };

  const products = Product.find({})
    .select("images variants.images video")
    .lean()
    .cursor();
  for await (const product of products as any) {
    (product.images ?? []).forEach(add);
    (product.variants ?? []).forEach((v: any) => (v.images ?? []).forEach(add));
    add(product.video?.url);
  }

  const users = User.find({ image: { $nin: ["", null] } })
    .select("image")
    .lean()
    .cursor();
  for await (const user of users as any) add(user.image);

  const slides = HeroSlide.find({}).select("image").lean().cursor();
  for await (const slide of slides as any) add(slide.image);

  return used;
};

const run = async () => {
  const reallyDelete = process.argv.includes("--delete");

  await mongoose.connect(process.env.MONGO_URI as string);
  const used = await collectUsedIds();
  console.log(`Files used by the website: ${used.size}`);

  let total = 0;
  for (const resourceType of ["image", "video"] as const) {
    const files = await listAll(resourceType);
    const orphans = findOrphans(files, used);
    console.log(
      `${resourceType}s on Cloudinary: ${files.length}, unused: ${orphans.length}`
    );
    total += orphans.length;

    if (!reallyDelete) {
      orphans.slice(0, 20).forEach((file) => console.log("  ", file.public_id));
      if (orphans.length > 20) console.log(`   ... and ${orphans.length - 20} more`);
      continue;
    }

    // 100 at a time (the limit of one request)
    for (let i = 0; i < orphans.length; i += 100) {
      const ids = orphans.slice(i, i + 100).map((file) => file.public_id);
      await cloudinary.api.delete_resources(ids, {
        resource_type: resourceType,
        invalidate: true,
      });
      console.log(`  deleted ${Math.min(i + 100, orphans.length)}/${orphans.length}`);
    }
  }

  console.log(
    reallyDelete
      ? `Done: ${total} unused files deleted.`
      : `Nothing was deleted. Add --delete to remove the ${total} unused files.`
  );
  await mongoose.disconnect();
};

// Only runs when started from the terminal (not when imported by a test)
if (require.main === module) {
  run().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
