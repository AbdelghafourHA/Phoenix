// Categories come from the server (GET /api/categories), not from code.
export interface CategoryNode {
  _id: string;
  name: { ar: string; fr: string; en: string };
  slug: string;
  children?: CategoryNode[];
}

export type AppLocale = "ar" | "fr" | "en";

// The name of a category in the current language (falls back to Arabic)
export const categoryName = (
  category: { name: { ar: string; fr: string; en: string } },
  locale: string
): string => category.name[locale as AppLocale] ?? category.name.ar;

// Finds the main category (and the sub-category, if the slug is one) of a slug
export function findCategory(
  tree: CategoryNode[],
  slug: string
): { main: CategoryNode; sub: CategoryNode | null } | null {
  for (const main of tree) {
    if (main.slug === slug) return { main, sub: null };
    const sub = main.children?.find((child) => child.slug === slug);
    if (sub) return { main, sub };
  }
  return null;
}

// The part of the tree a store sells in: a main category stays if the store has
// a product in it, a sub-category stays if the store has a product in it.
export function restrictCategoryTree(
  tree: CategoryNode[],
  allowedIds: string[]
): CategoryNode[] {
  const allowed = new Set(allowedIds);
  return tree
    .map((main) => ({
      ...main,
      children: main.children?.filter((child) => allowed.has(child._id)),
    }))
    .filter(
      (main) => allowed.has(main._id) || (main.children?.length ?? 0) > 0
    );
}

export const AUDIENCES = ["men", "women", "kids", "unisex"] as const;
export type Audience = (typeof AUDIENCES)[number];

// Arabic labels for the dashboards (the public site uses translations)
export const AUDIENCE_LABELS_AR: Record<Audience, string> = {
  men: "رجال",
  women: "نساء",
  kids: "أطفال",
  unisex: "للجنسين",
};
