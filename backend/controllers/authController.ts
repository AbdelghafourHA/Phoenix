import { Request, Response } from "express";
import { sendError, AppError } from "../middlewares/errorHandler";
import { isValidObjectId } from "../middlewares/validateObjectId";
import cloudinary from "../config/cloudinary";
import User from "../models/User";
import Product from "../models/Product";

import Order from "../models/Order";
import { notify, runSafely } from "../utils/notify";
import { clearDisabledSellersCache } from "../utils/disabledSellers";
import bcrypt from "bcryptjs";

import jwt from "jsonwebtoken";
import {
  deleteImagesFromCloudinary,
  isOwnUpload,
} from "../utils/cloudinaryImages";

// Used to make "unknown email" take as long as "wrong password"
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);
const generateToken = (id: string, role: string) => {
  return jwt.sign({ id, role }, process.env.JWT_SECRET as string, {
    expiresIn: "7d",
  });
};

export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, email, password } = req.body;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      res
        .status(400)
        .json({ status: "error", message: "Email is already registered" });
      return;
    }

    const user = await User.create({
      name,
      email,
      password,
      role: "customer",
    });

    const token = generateToken(user._id.toString(), user.role);

    res.status(201).json({
      status: "success",
      message: "User registered successfully",
      data: {
        token,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select("+password");

    if (!user) {
      // Same work as a real check, so the response time doesn't reveal the email
      await bcrypt.compare(String(password), DUMMY_HASH);
      res
        .status(401)
        .json({ status: "error", message: "Invalid email or password" });
      return;
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      res
        .status(401)
        .json({ status: "error", message: "Invalid email or password" });
      return;
    }

    // Only checked AFTER the password, so nobody can probe which emails exist
    if (user.isActive === false) {
      res.status(403).json({
        status: "error",
        message: "This account has been disabled. Please contact support.",
      });
      return;
    }

    const token = generateToken(user._id.toString(), user.role);

    res.status(200).json({
      status: "success",
      message: "Logged in successfully",
      data: {
        token,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          image: user.image,
        },
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const createSeller = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { name, email, password, image } = req.body;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      res
        .status(400)
        .json({ status: "error", message: "Email is already registered" });
      return;
    }

    const user = await User.create({
      name,
      email,
      password,
      image,
      role: "seller",
    });

    res.status(201).json({
      status: "success",
      message: "Seller account created successfully",
      data: {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          image: user.image,
          role: user.role,
        },
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const getAllSellers = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Math.floor(Number(req.query.limit)) || 12)
    );
    const skip = (page - 1) * limit;

    const filter: any = { role: "seller" };

    if (req.query.isFeatured === "true") {
      filter.isFeatured = true;
    }

    const [sellers, totalSellers] = await Promise.all([
      User.find(filter)
        .select("-password")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    const totalPages = Math.ceil(totalSellers / limit);

    res.status(200).json({
      status: "success",
      results: sellers.length,
      pagination: {
        total: totalSellers,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: { sellers },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const updateSeller = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const { name, email, image, password } = req.body;

    // select("+password") is not needed: we only SET it, never read it
    const seller = await User.findOne({ _id: id, role: "seller" });
    if (!seller) {
      res.status(404).json({ status: "error", message: "Seller not found" });
      return;
    }

    if (email && email !== seller.email) {
      const emailExists = await User.findOne({ email });
      if (emailExists) {
        res
          .status(400)
          .json({ status: "error", message: "Email already in use" });
        return;
      }
      seller.email = email;
    }

    if (name) seller.name = name;
    if (image !== undefined) seller.image = image;

    // Only change the password if the admin typed a new one.
    // .save() runs the pre("save") hook, which hashes it.
    if (password) {
      if (typeof password !== "string" || password.length < 6) {
        res.status(400).json({
          status: "error",
          message: "Password must be at least 6 characters",
        });
        return;
      }
      seller.password = password;
    }

    await seller.save();

    res.status(200).json({
      status: "success",
      message: "Seller updated successfully",
      data: {
        seller: {
          _id: seller._id,
          name: seller.name,
          email: seller.email,
          image: seller.image,
          role: seller.role,
          isFeatured: seller.isFeatured,
        },
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// Removes everything a seller uploaded (uploads go to phoenix_mall/products/<userId>/)
const deleteSellerImages = async (sellerIds: string[]) => {
  for (const id of sellerIds) {
    try {
      await cloudinary.api.delete_resources_by_prefix(
        `phoenix_mall/products/${id}/`
      );
    } catch (error) {
      console.error(`Failed to delete images of seller ${id}`, error);
    }
  }
};

export const deleteSeller = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;

    // The admin can never delete his own account
    if (id === (req as any).user.id) {
      res.status(400).json({
        status: "error",
        message: "You cannot delete your own account",
      });
      return;
    }

    const seller = await User.findOne({ _id: id, role: "seller" });
    if (!seller) {
      res.status(404).json({ status: "error", message: "Seller not found" });
      return;
    }

    if (await Order.exists({ "sellerGroups.seller": id })) {
      throw new AppError(
        "This seller has orders and cannot be deleted. Disable the account instead.",
        409
      );
    }

    await Product.deleteMany({ sellerId: id });
    await User.findByIdAndDelete(id);
    await deleteSellerImages([String(id)]);

    res.status(200).json({
      status: "success",
      message: "Seller and their products deleted successfully",
    });
  } catch (error) {
    sendError(res, error);
  }
};

// Delete several sellers (and their products) at once. Admin only.
export const bulkDeleteSellers = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { sellerIds } = req.body;
    const currentUserId = String((req as any).user.id);

    if (!Array.isArray(sellerIds) || sellerIds.length === 0) {
      throw new AppError("Please select at least one seller", 400);
    }

    if (sellerIds.length > 100) {
      throw new AppError("You can delete up to 100 sellers at once", 400);
    }

    if (!sellerIds.every((id: unknown) => isValidObjectId(id))) {
      throw new AppError("One or more seller IDs are invalid", 400);
    }

    const uniqueIds = [...new Set(sellerIds.map(String))];

    if (uniqueIds.length !== sellerIds.length) {
      throw new AppError("Duplicate seller IDs are not allowed", 400);
    }

    // The admin can never delete his own account
    if (uniqueIds.includes(currentUserId)) {
      throw new AppError("You cannot delete your own account", 400);
    }

    // Only real sellers can be deleted: an admin or customer ID never matches
    const sellers = await User.find({
      _id: { $in: uniqueIds },
      role: "seller",
    }).select("_id");

    if (sellers.length !== uniqueIds.length) {
      throw new AppError("Some sellers were not found", 404);
    }

    if (await Order.exists({ "sellerGroups.seller": { $in: uniqueIds } })) {
      throw new AppError(
        "Some of the selected sellers have orders and cannot be deleted. Disable them instead.",
        409
      );
    }

    await Product.deleteMany({ sellerId: { $in: uniqueIds } });
    const result = await User.deleteMany({
      _id: { $in: uniqueIds },
      role: "seller",
    });
    await deleteSellerImages(uniqueIds);

    res.status(200).json({
      status: "success",
      message: `${result.deletedCount} sellers and their products deleted successfully`,
      data: { deletedCount: result.deletedCount },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const toggleSellerFeatured = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;

    const seller = await User.findOne({ _id: id, role: "seller" });
    if (!seller) {
      res.status(404).json({ status: "error", message: "Seller not found" });
      return;
    }

    const updatedSeller = await User.findByIdAndUpdate(
      id,
      { isFeatured: !seller.isFeatured },
      { new: true }
    ).select("-password");

    res.status(200).json({
      status: "success",
      message: `Seller ${
        updatedSeller?.isFeatured ? "featured" : "unfeatured"
      } successfully`,
      data: { seller: updatedSeller },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// Returns the CURRENT logged-in user (used by the frontend to check that the
// session is still valid and to keep the role in sync). `protect` already
// rejects deleted users with 401 before we get here.
export const getMe = async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await User.findById((req as any).user.id).select(
      "name email role image"
    );

    if (!user) {
      res
        .status(401)
        .json({ status: "error", message: "User no longer exists" });
      return;
    }

    res.status(200).json({
      status: "success",
      data: {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          image: user.image,
        },
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// PUT /auth/me: a customer or a seller edits HIS OWN name, logo and password
export const updateMyProfile = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = (req as any).user.id as string;
    const { name, image, currentPassword, newPassword } = req.body;

    // +password: only needed to check the current password, never sent back
    const user = await User.findById(userId).select("+password");
    if (!user) {
      res.status(404).json({ status: "error", message: "User not found" });
      return;
    }

    if (newPassword) {
      // 400 and NOT 401 on purpose: the frontend logs the user out on any 401
      if (!(await user.comparePassword(currentPassword))) {
        res.status(400).json({
          status: "error",
          message: "Current password is incorrect",
        });
        return;
      }
      user.password = newPassword; // hashed by the pre("save") hook
    }

    // The logo: "" removes it, otherwise it must be an image HE uploaded.
    // (Only checked when it CHANGES: an old logo set by the admin stays valid.)
    let oldImage: string | undefined;
    if (image !== undefined && image !== (user.image ?? "")) {
      if (image !== "" && !isOwnUpload(image, userId)) {
        res.status(400).json({
          status: "error",
          message: "The logo must be an image uploaded from your dashboard",
        });
        return;
      }
      oldImage = user.image || undefined;
      user.image = image;
    }

    if (name !== undefined) user.name = name;

    await user.save();

    // Only after the save worked: remove the replaced logo from Cloudinary
    // (it is only touched if it lives in his own folder)
    if (oldImage) await deleteImagesFromCloudinary([oldImage], [userId]);

    res.status(200).json({
      status: "success",
      message: "Profile updated successfully",
      data: {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          image: user.image,
        },
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------- Customers (admin only): view and delete ----------
// Customers register themselves, so the admin never creates or edits them.

export const getAllCustomers = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Math.floor(Number(req.query.limit)) || 12)
    );
    const skip = (page - 1) * limit;

    const filter: any = { role: "customer" };

    // Search by name or email (special characters are escaped)
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";
    if (search) {
      const safe = search.slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { name: { $regex: safe, $options: "i" } },
        { email: { $regex: safe, $options: "i" } },
      ];
    }

    const [customers, total, totalAll] = await Promise.all([
      User.find(filter)
        .select("-password")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
      // all customers, even while searching (shown in the counter)
      User.countDocuments({ role: "customer" }),
    ]);

    const totalPages = Math.ceil(total / limit);

    res.status(200).json({
      status: "success",
      results: customers.length,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: { customers, totalCustomers: totalAll },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const deleteCustomer = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;

    // Only a real customer can be deleted: an admin or seller ID never matches
    const customer = await User.findOne({ _id: id, role: "customer" });
    if (!customer) {
      res.status(404).json({ status: "error", message: "Customer not found" });
      return;
    }

    if (await Order.exists({ customer: id })) {
      throw new AppError(
        "This customer has orders and cannot be deleted. Disable the account instead.",
        409
      );
    }

    await User.findByIdAndDelete(id);

    res.status(200).json({
      status: "success",
      message: "Customer deleted successfully",
    });
  } catch (error) {
    sendError(res, error);
  }
};

// DELETE /auth/customers/bulk
// body: { customerIds: [...] }  -> the selected customers
//    or { all: true }           -> every customer
export const bulkDeleteCustomers = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { customerIds, all } = req.body;

    if (all === true) {
      // Customers who placed orders are kept (disable them instead)
      const buyers = await Order.distinct("customer");
      const result = await User.deleteMany({
        role: "customer",
        _id: { $nin: buyers },
      });
      const skippedCount = await User.countDocuments({
        role: "customer",
        _id: { $in: buyers },
      });
      res.status(200).json({
        status: "success",
        message:
          skippedCount > 0
            ? `${result.deletedCount} customers deleted. ${skippedCount} were kept because they have orders.`
            : `${result.deletedCount} customers deleted successfully`,
        data: { deletedCount: result.deletedCount, skippedCount },
      });
      return;
    }

    if (!Array.isArray(customerIds) || customerIds.length === 0) {
      throw new AppError("Please select at least one customer", 400);
    }

    if (customerIds.length > 100) {
      throw new AppError("You can delete up to 100 customers at once", 400);
    }

    if (!customerIds.every((id: unknown) => isValidObjectId(id))) {
      throw new AppError("One or more customer IDs are invalid", 400);
    }

    const uniqueIds = [...new Set(customerIds.map(String))];

    if (uniqueIds.length !== customerIds.length) {
      throw new AppError("Duplicate customer IDs are not allowed", 400);
    }

    const found = await User.countDocuments({
      _id: { $in: uniqueIds },
      role: "customer",
    });

    if (found !== uniqueIds.length) {
      throw new AppError("Some customers were not found", 404);
    }

    if (await Order.exists({ customer: { $in: uniqueIds } })) {
      throw new AppError(
        "Some of the selected customers have orders and cannot be deleted. Disable them instead.",
        409
      );
    }

    const result = await User.deleteMany({
      _id: { $in: uniqueIds },
      role: "customer",
    });

    res.status(200).json({
      status: "success",
      message: `${result.deletedCount} customers deleted successfully`,
      data: { deletedCount: result.deletedCount },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------- Disable / enable an account (admin only) ----------
// Once an account has orders it is DISABLED instead of deleted: it can no longer
// log in (a token it already holds stops working too) and a disabled seller
// can no longer sell. Old orders keep working: they hold their own copy of the data.
const setAccountActive =
  (role: "seller" | "customer") =>
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const { isActive } = req.body as { isActive: boolean };

      const user = await User.findOneAndUpdate(
        { _id: id, role },
        { isActive },
        { new: true }
      ).select("-password");

      if (!user) {
        throw new AppError(
          role === "seller" ? "Seller not found" : "Customer not found",
          404
        );
      }

      if (role === "seller") clearDisabledSellersCache();

      // The seller is told (bell + email). Customers are not: they cannot log
      // in anyway, and we do not know their language.
      if (role === "seller") {
        runSafely("account active", () =>
          notify({
            userId: user._id,
            type: isActive ? "account_enabled" : "account_disabled",
            link: "/seller",
            mail: { lang: "ar" },
          })
        );
      }

      res.status(200).json({
        status: "success",
        message: isActive
          ? "Account enabled successfully"
          : "Account disabled successfully",
        data: { user },
      });
    } catch (error) {
      sendError(res, error);
    }
  };

export const setSellerActive = setAccountActive("seller");
export const setCustomerActive = setAccountActive("customer");
