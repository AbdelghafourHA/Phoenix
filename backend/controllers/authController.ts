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
import {
  deleteImagesFromCloudinary,
  isOwnUpload,
} from "../utils/cloudinaryImages";
import { createSession, revokeUserSessions, sha256 } from "../utils/session";
import { issueAuthToken } from "../utils/authTokens";
import AuthToken from "../models/AuthToken";
import { checkSecondFactor } from "../utils/twoFactorCheck";
import {
  addHit,
  getCount,
  clearHits,
  sendTooMany,
  secondsLeft,
} from "../utils/rateLimit";
import { passwordProblem } from "../utils/password";
import { isLang } from "../utils/emailTemplates";
import { sendPasswordChangedEmail } from "../utils/authEmails";
import {
  sendVerificationFor,
  emailLang,
  passwordChangeBlocked,
  PASSWORD_CHANGE_WINDOW,
} from "./accountController";
import { deleteReviewsOfProducts } from "../utils/reviews";

// Used to make "unknown email" take as long as "wrong password"
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

// Failed logins are counted three ways (a window of 15 minutes each):
// - per IP address: stops one machine trying many accounts
// - per email + IP: stops one machine guessing one account
// - per email (all IPs): stops guessing spread over many machines
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const loginLimits = (email: string, ip: string) =>
  [
    { name: "login-ip", value: ip, limit: 40 },
    { name: "login-account-ip", value: `${email}|${ip}`, limit: 5 },
    { name: "login-email", value: email, limit: 15 },
  ] as const;

// What the frontend gets about a user (never the password or the hash)
const publicUser = (user: any) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  image: user.image,
  // Only an explicit false means "not verified yet"
  emailVerified: user.emailVerified !== false,
});

// Sellers and the admin get some emails (new order, account disabled...) while
// they are not on the site, so their language is kept on the account. It is
// refreshed at login and whenever the site checks the session (getMe), and
// written only when it really changed. NEVER blocks the request.
const rememberLocale = async (req: Request, user: any): Promise<void> => {
  try {
    if (user.role === "customer") return;
    const raw = req.headers["x-locale"];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (!isLang(value) || user.locale === value) return;
    await User.updateOne({ _id: user._id }, { $set: { locale: value } });
  } catch (error) {
    console.error("Could not save the language of a user:", error);
  }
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
      // He must confirm the address with the link we email him
      emailVerified: false,
    });

    await createSession(req, res, user._id.toString());

    // In the background: the response does not wait for the email
    const lang = emailLang(req, user.role);
    runSafely("verification email", async () => {
      await sendVerificationFor(user, lang);
    });

    res.status(201).json({
      status: "success",
      message: "User registered successfully",
      data: { user: publicUser(user) },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body;
    const ip = String(req.ip ?? "unknown");
    const limits = loginLimits(email, ip);

    // Too many failures already: refuse BEFORE doing any password work
    for (const rule of limits) {
      if ((await getCount(rule.name, rule.value)) >= rule.limit) {
        sendTooMany(
          res,
          "Too many login attempts, please try again in 15 minutes",
          await secondsLeft(rule.name, rule.value),
        );
        return;
      }
    }

    const fail = async (): Promise<void> => {
      await Promise.all(
        limits.map((rule) => addHit(rule.name, rule.value, LOGIN_WINDOW_MS)),
      );
      res
        .status(401)
        .json({ status: "error", message: "Invalid email or password" });
    };

    const user = await User.findOne({ email }).select("+password");

    if (!user) {
      // Same work as a real check, so the response time doesn't reveal the email
      await bcrypt.compare(String(password), DUMMY_HASH);
      await fail();
      return;
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      await fail();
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

    // Right password: the counter of this person on this machine starts again
    await clearHits("login-account-ip", `${email}|${ip}`);

    // The admin with two-factor on: NO session yet. The password alone is not
    // enough; he gets a short-lived challenge and must send the 6-digit code
    // with it (login2fa below).
    if (user.role === "super-admin" && user.twoFactor?.enabled === true) {
      const challenge = await issueAuthToken(
        String(user._id),
        "two_factor",
        user.email,
      );
      res.status(200).json({
        status: "success",
        message: "Enter the code from your authenticator app",
        data: { twoFactorRequired: true, challenge },
      });
      return;
    }

    await createSession(req, res, user._id.toString());
    await rememberLocale(req, user);

    res.status(200).json({
      status: "success",
      message: "Logged in successfully",
      data: { user: publicUser(user) },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// Wrong codes are counted per account and per IP (15 minutes). After too many
// the challenge is destroyed: the password step must be done again.
const TWO_FACTOR_WINDOW_MS = 15 * 60 * 1000;
const TWO_FACTOR_USER_LIMIT = 5;
const TWO_FACTOR_IP_LIMIT = 30;

const CHALLENGE_EXPIRED = "Your sign-in expired, please sign in again";

// POST /auth/login/2fa { challenge, code }: the second step of the admin login
export const login2fa = async (req: Request, res: Response): Promise<void> => {
  try {
    const { challenge, code } = req.body;
    const ip = String(req.ip ?? "unknown");

    if ((await getCount("twofactor-ip", ip)) >= TWO_FACTOR_IP_LIMIT) {
      sendTooMany(
        res,
        "Too many attempts, please try again in 15 minutes",
        await secondsLeft("twofactor-ip", ip),
      );
      return;
    }

    const tokenHash = sha256(String(challenge));
    const found = await AuthToken.findOne({
      tokenHash,
      type: "two_factor",
      expiresAt: { $gt: new Date() },
    }).lean();

    if (!found) {
      await addHit("twofactor-ip", ip, TWO_FACTOR_WINDOW_MS);
      res.status(400).json({ status: "error", message: CHALLENGE_EXPIRED });
      return;
    }
    const userId = String(found.user);

    if ((await getCount("twofactor-user", userId)) >= TWO_FACTOR_USER_LIMIT) {
      await AuthToken.deleteOne({ tokenHash });
      sendTooMany(
        res,
        "Too many attempts, please try again in 15 minutes",
        await secondsLeft("twofactor-user", userId),
      );
      return;
    }

    const user = await User.findById(userId).select(
      "name email role image emailVerified locale isActive twoFactor.enabled",
    );
    if (
      !user ||
      user.role !== "super-admin" ||
      user.twoFactor?.enabled !== true
    ) {
      await AuthToken.deleteOne({ tokenHash });
      res.status(400).json({ status: "error", message: CHALLENGE_EXPIRED });
      return;
    }
    if (user.isActive === false) {
      await AuthToken.deleteOne({ tokenHash });
      res.status(403).json({
        status: "error",
        message: "This account has been disabled. Please contact support.",
      });
      return;
    }

    const result = await checkSecondFactor(userId, code);

    if (result === "unavailable") {
      // Not the person's fault: not counted. A backup code still works.
      res.status(400).json({
        status: "error",
        message:
          "The authenticator code cannot be checked right now, use a backup code",
      });
      return;
    }
    if (result === "wrong") {
      await Promise.all([
        addHit("twofactor-user", userId, TWO_FACTOR_WINDOW_MS),
        addHit("twofactor-ip", ip, TWO_FACTOR_WINDOW_MS),
      ]);
      res.status(400).json({
        status: "error",
        message: "Invalid verification code",
      });
      return;
    }

    // The challenge is single-use: if another request used it first, stop
    const used = await AuthToken.deleteOne({ tokenHash });
    if (used.deletedCount !== 1) {
      res.status(400).json({ status: "error", message: CHALLENGE_EXPIRED });
      return;
    }

    await clearHits("twofactor-user", userId);
    await createSession(req, res, userId);
    await rememberLocale(req, user);

    const withBackup = result === "ok-backup";
    const left = withBackup
      ? ((await User.findById(userId).select("+twoFactor.backupCodes").lean())
          ?.twoFactor?.backupCodes?.length ?? 0)
      : undefined;

    res.status(200).json({
      status: "success",
      message: "Logged in successfully",
      data: {
        user: publicUser(user),
        ...(withBackup && { backupCodeUsed: true, backupCodesLeft: left }),
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

export const createSeller = async (
  req: Request,
  res: Response,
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
      // Created by the admin, who knows the person: no email link needed
      emailVerified: true,
      emailVerifiedAt: new Date(),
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
  res: Response,
): Promise<void> => {
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Math.floor(Number(req.query.limit)) || 12),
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
  res: Response,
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
      // The admin typed it himself, so it counts as confirmed
      seller.emailVerified = true;
      seller.emailVerifiedAt = new Date();
    }

    if (name) seller.name = name;
    if (image !== undefined) seller.image = image;

    // Only change the password if the admin typed a new one.
    // .save() runs the pre("save") hook, which hashes it.
    let passwordChanged = false;
    if (password) {
      const problem =
        typeof password !== "string"
          ? "Password must be at least 8 characters"
          : passwordProblem(password, {
              email: seller.email,
              name: seller.name,
            });
      if (problem) {
        res.status(400).json({ status: "error", message: problem });
        return;
      }
      seller.password = password;
      passwordChanged = true;
    }

    await seller.save();

    // A new password logs the seller out of every device
    if (passwordChanged) await revokeUserSessions(String(seller._id));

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
        `phoenix_mall/products/${id}/`,
      );
    } catch (error) {
      console.error(`Failed to delete images of seller ${id}`, error);
    }
  }
};

export const deleteSeller = async (
  req: Request,
  res: Response,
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
        409,
      );
    }

    const productIds = await Product.distinct("_id", { sellerId: id });
    await Product.deleteMany({ sellerId: id });
    await deleteReviewsOfProducts(productIds);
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
  res: Response,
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
        409,
      );
    }
    const productIds = await Product.distinct("_id", {
      sellerId: { $in: uniqueIds },
    });
    await Product.deleteMany({ sellerId: { $in: uniqueIds } });
    await deleteReviewsOfProducts(productIds);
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
  res: Response,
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
      { new: true },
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
      "name email role image emailVerified locale",
    );

    if (!user) {
      res
        .status(401)
        .json({ status: "error", message: "User no longer exists" });
      return;
    }

    await rememberLocale(req, user);

    res.status(200).json({
      status: "success",
      data: { user: publicUser(user) },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// PUT /auth/me: a customer or a seller edits HIS OWN name, logo and password
export const updateMyProfile = async (
  req: Request,
  res: Response,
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

    let passwordChanged = false;
    if (newPassword) {
      // Someone with a stolen session must not be able to guess the password
      if (await passwordChangeBlocked(userId, res)) return;

      // 400 and NOT 401 on purpose: the frontend logs the user out on any 401
      if (!(await user.comparePassword(currentPassword))) {
        await addHit("pwchange-user", userId, PASSWORD_CHANGE_WINDOW);
        res.status(400).json({
          status: "error",
          message: "Current password is incorrect",
        });
        return;
      }

      const problem = passwordProblem(newPassword, {
        email: user.email,
        name: user.name,
      });
      if (problem) {
        res.status(400).json({ status: "error", message: problem });
        return;
      }

      user.password = newPassword; // hashed by the pre("save") hook
      passwordChanged = true;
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

    if (passwordChanged) {
      await clearHits("pwchange-user", userId);
      // Every OTHER device is logged out (this one stays logged in)
      await revokeUserSessions(userId, (req as any).sessionId);

      // Told by email, in case it was not him (not sent to an unconfirmed address)
      if (user.emailVerified !== false) {
        const lang = emailLang(req, user.role);
        runSafely("password changed email", async () => {
          await sendPasswordChangedEmail(user.email, lang);
        });
      }
    }

    // Only after the save worked: remove the replaced logo from Cloudinary
    // (it is only touched if it lives in his own folder)
    if (oldImage) await deleteImagesFromCloudinary([oldImage], [userId]);

    res.status(200).json({
      status: "success",
      message: "Profile updated successfully",
      data: { user: publicUser(user) },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------- Customers (admin only): view and delete ----------
// Customers register themselves, so the admin never creates or edits them.

export const getAllCustomers = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Math.floor(Number(req.query.limit)) || 12),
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
  res: Response,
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
        409,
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
  res: Response,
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
        409,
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
        { new: true },
      ).select("-password");

      if (!user) {
        throw new AppError(
          role === "seller" ? "Seller not found" : "Customer not found",
          404,
        );
      }

      // A disabled account is logged out of every device at once
      if (!isActive) await revokeUserSessions(String(user._id));

      // The public store must hide / show his products right away
      if (role === "seller") clearDisabledSellersCache();

      // The seller is told (bell + email). Customers are not: they cannot log
      // in anyway, and we do not know their language.
      if (role === "seller") {
        runSafely("account active", () =>
          notify({
            userId: user._id,
            type: isActive ? "account_enabled" : "account_disabled",
            link: "/seller",
            // no lang: written in the seller's own language
            mail: {},
          }),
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
