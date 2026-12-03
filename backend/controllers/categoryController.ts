import { Request, Response } from "express";
import { sendError } from "../middlewares/errorHandler";
import Category from "../models/Category";
import Product from "../models/Product";

// "Home & Garden!" -> "home-garden"
const slugify = (text: string): string =>
  text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

// Turns the flat list into: main categories, each with its `children`.
// A sub-category whose main category is missing from the list (for example
// because it is inactive) is left out automatically.
const buildTree = (list: any[]) => {
  const childrenByParent = new Map<string, any[]>();
  const mainCategories: any[] = [];

  for (const category of list) {
    if (category.parent) {
      const key = String(category.parent);
      childrenByParent.set(key, [
        ...(childrenByParent.get(key) ?? []),
        category,
      ]);
    } else {
      mainCategories.push(category);
    }
  }

  return mainCategories.map((category) => ({
    ...category,
    children: childrenByParent.get(String(category._id)) ?? [],
  }));
};

// PUBLIC: active categories as a tree (menus, filters, product form)
export const getCategoryTree = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const categories = await Category.find({ isActive: true })
      .sort({ order: 1, createdAt: 1 })
      .select("name slug parent order")
      .lean();

    // The tree rarely changes: let browsers keep it for 1 minute
    res.set("Cache-Control", "public, max-age=60");
    res.status(200).json({
      status: "success",
      data: { categories: buildTree(categories) },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ADMIN: every category, including inactive ones
export const getCategoryTreeAdmin = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const categories = await Category.find()
      .sort({ order: 1, createdAt: 1 })
      .select("name slug parent order isActive")
      .lean();

    res.status(200).json({
      status: "success",
      data: { categories: buildTree(categories) },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const createCategory = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { name, parent, order, isActive } = req.body;
    const slug: string = req.body.slug || slugify(name.en);

    if (!slug) {
      res.status(400).json({
        status: "error",
        message:
          "Could not build a slug from the English name, please type one",
      });
      return;
    }

    if (await Category.exists({ slug })) {
      res.status(409).json({
        status: "error",
        message: "A category with this slug already exists",
      });
      return;
    }

    if (parent) {
      const parentDoc = await Category.findById(parent);
      if (!parentDoc) {
        res
          .status(400)
          .json({ status: "error", message: "Parent category not found" });
        return;
      }
      if (parentDoc.parent) {
        res.status(400).json({
          status: "error",
          message:
            "Only 2 levels are allowed: choose a main category as the parent",
        });
        return;
      }
    }

    const category = await Category.create({
      name,
      slug,
      parent: parent || null,
      order,
      isActive,
    });

    res.status(201).json({
      status: "success",
      message: "Category created successfully",
      data: { category },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const updateCategory = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const { name, slug, parent, order, isActive } = req.body;

    const category = await Category.findById(id);
    if (!category) {
      res.status(404).json({ status: "error", message: "Category not found" });
      return;
    }
    const oldParentId = category.parent ? String(category.parent) : null;

    if (name) category.name = name;

    if (slug && slug !== category.slug) {
      if (await Category.exists({ slug, _id: { $ne: id } })) {
        res.status(409).json({
          status: "error",
          message: "A category with this slug already exists",
        });
        return;
      }
      category.slug = slug;
    }

    if (order !== undefined) category.order = order;
    if (isActive !== undefined) category.isActive = isActive;

    // `parent` can be null (make it a main category) or an id (make it a sub-category)
    if (parent !== undefined) {
      if (parent === null) {
        category.parent = null;
      } else {
        if (parent === id) {
          res.status(400).json({
            status: "error",
            message: "A category cannot be its own parent",
          });
          return;
        }

        const parentDoc = await Category.findById(parent);
        if (!parentDoc) {
          res
            .status(400)
            .json({ status: "error", message: "Parent category not found" });
          return;
        }
        if (parentDoc.parent) {
          res.status(400).json({
            status: "error",
            message:
              "Only 2 levels are allowed: choose a main category as the parent",
          });
          return;
        }
        // A category that has sub-categories cannot become a sub-category itself
        if (await Category.exists({ parent: id })) {
          res.status(400).json({
            status: "error",
            message:
              "This category has sub-categories, so it cannot become a sub-category",
          });
          return;
        }
        category.parent = parentDoc._id as any;
      }
    }

    await category.save();

    // Keep the products consistent when the parent changed
    const newParentId = category.parent ? String(category.parent) : null;
    if (oldParentId !== newParentId) {
      if (!oldParentId && newParentId) {
        // main -> sub: its products move under the new main category
        await Product.updateMany(
          { category: id },
          { category: newParentId, subCategory: id }
        );
      } else if (oldParentId && !newParentId) {
        // sub -> main: its products now belong directly to it
        await Product.updateMany(
          { subCategory: id },
          { category: id, subCategory: null }
        );
      } else {
        // sub moved to another main category
        await Product.updateMany(
          { subCategory: id },
          { category: newParentId }
        );
      }
    }

    res.status(200).json({
      status: "success",
      message: "Category updated successfully",
      data: { category },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const deleteCategory = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;

    if (await Category.exists({ parent: id })) {
      res.status(409).json({
        status: "error",
        message: "Delete or move its sub-categories first",
      });
      return;
    }

    // A category that still has products cannot be deleted (hide it instead)
    if (
      await Product.exists({
        isDeleted: { $ne: true },
        $or: [{ category: id }, { subCategory: id }],
      })
    ) {
      res.status(409).json({
        status: "error",
        message:
          "This category still has products. Hide it instead, or move its products first",
      });
      return;
    }

    const deleted = await Category.findByIdAndDelete(id);
    if (!deleted) {
      res.status(404).json({ status: "error", message: "Category not found" });
      return;
    }

    res.status(200).json({
      status: "success",
      message: "Category deleted successfully",
    });
  } catch (error) {
    sendError(res, error);
  }
};
