import type { Request, Response, NextFunction } from "express";
import { revalidateTags, TAGS } from "../utils/revalidate";

// Watches every request that CHANGES data. When one succeeds and it was made by
// a seller or the admin, the website is told which cached pages are now old
// (see utils/revalidate.ts), and the API's own short caches are emptied.
//
// Doing it here, in ONE place, means no controller can forget it.
//
// Customers are ignored on purpose: a customer must not be able to empty the
// caches (and force the database to work) by saving his profile again and again.
// Orders are handled inside the order controller, because only it knows which
// products' stock changed.

const CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const OBJECT_ID = /^[a-f\d]{24}$/i;

const tagsFor = (method: string, path: string): string[] => {
  const parts = path.split("/").filter(Boolean); // ["api", "products", "<id>"]
  if (parts[0] !== "api") return [];
  const area = parts[1];

  if (area === "products") {
    const id = parts[2];
    // One product (edit, stock, featured, delete)
    if (id && OBJECT_ID.test(id)) {
      return [TAGS.product(id), TAGS.products, TAGS.sellers];
    }
    // Bulk delete / bulk status / discounts / CSV import
    return [TAGS.products, TAGS.productPages, TAGS.sellers];
  }

  if (area === "categories") {
    return [
      TAGS.categories,
      TAGS.products,
      TAGS.productPages,
      TAGS.sellers,
    ];
  }

  if (area === "hero") return [TAGS.hero];

  // Seller profile (name, photo), enabling / disabling / featuring a seller...
  // Login and logout are not data changes.
  if (area === "auth" && method !== "POST") {
    return [TAGS.sellers, TAGS.products, TAGS.productPages];
  }

  return [];
};

export const changeWatcher = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (!CHANGING.has(req.method)) {
    next();
    return;
  }

  // originalUrl keeps the full path even inside app.use("/api", ...)
  const path = req.originalUrl.split("?")[0];

  res.once("finish", () => {
    if (res.statusCode >= 400) return;

    const role = (req as Request & { user?: { role?: string } }).user?.role;
    if (role !== "seller" && role !== "super-admin") return;

    const tags = tagsFor(req.method, path);
    if (tags.length > 0) revalidateTags(...tags);
  });

  next();
};
