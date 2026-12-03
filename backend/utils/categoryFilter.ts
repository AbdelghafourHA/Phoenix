import Category from "../models/Category";

// Turns ?category=<slug> into a product filter.
// The slug can be a main category OR a sub-category.
export const categoryFilterFromSlug = async (slug: string) => {
  const chosen = await Category.findOne({
    slug: slug.toLowerCase(),
    isActive: true,
  })
    .select("_id parent")
    .lean();

  if (!chosen) return { _id: { $in: [] } }; // unknown category: no results
  return chosen.parent ? { subCategory: chosen._id } : { category: chosen._id };
};
