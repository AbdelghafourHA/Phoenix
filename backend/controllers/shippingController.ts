import { Request, Response } from "express";
import { AuthRequest } from "../middlewares/authMiddleware";
import { AppError, sendError } from "../middlewares/errorHandler";
import { isValidObjectId } from "../middlewares/validateObjectId";
import Product from "../models/Product";
import SellerDelivery from "../models/SellerDelivery";
import ShippingZone from "../models/ShippingZone";
import User from "../models/User";
import { computeDeliveryFee, loadDeliveryQuote } from "../utils/deliveryQuote";
import { getCommune, getWilaya, getWilayas } from "../utils/wilayas";

// GET /shipping/wilayas   (public)
// What the checkout shows: ONLY the wilayas the admin switched on, with their prices.
export const getActiveWilayas = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const zones = await ShippingZone.find({ isActive: true })
      .select("wilayaCode officePrice homePrice")
      .lean();

    const wilayas = zones
      .flatMap((zone) => {
        const wilaya = getWilaya(zone.wilayaCode);
        return wilaya
          ? [
              {
                wilayaCode: wilaya.wilayaCode,
                nameFr: wilaya.nameFr,
                nameAr: wilaya.nameAr,
                officePrice: zone.officePrice,
                homePrice: zone.homePrice,
              },
            ]
          : [];
      })
      .sort((a, b) => a.wilayaCode - b.wilayaCode);

    // Prices can change at any time: never serve an old copy
    res.set("Cache-Control", "no-store");
    res.status(200).json({
      status: "success",
      results: wilayas.length,
      data: { wilayas },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// GET /shipping/wilayas/:code/communes   (public)
export const getWilayaCommunes = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const code = Number(req.params.code);
    if (!Number.isInteger(code)) {
      throw new AppError("Invalid wilaya code", 400);
    }

    const wilaya = getWilaya(code);
    const isActive = wilaya
      ? await ShippingZone.exists({ wilayaCode: code, isActive: true })
      : null;

    if (!wilaya || !isActive) {
      throw new AppError("Delivery is not available in this wilaya", 404);
    }

    res.status(200).json({
      status: "success",
      results: wilaya.communes.length,
      data: { communes: wilaya.communes },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// GET /shipping/admin/wilayas   (super admin)
// EVERY wilaya of the list, with its settings (a wilaya never saved is off, 0 / 0).
export const getAllWilayas = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const zones = await ShippingZone.find().lean();
    const zoneByCode = new Map(zones.map((zone) => [zone.wilayaCode, zone]));

    const wilayas = getWilayas().map((wilaya) => {
      const zone = zoneByCode.get(wilaya.wilayaCode);
      return {
        wilayaCode: wilaya.wilayaCode,
        nameFr: wilaya.nameFr,
        nameAr: wilaya.nameAr,
        communesCount: wilaya.communes.length,
        // How many communes have a home price of their own
        customCommunes: zone?.communePrices?.length ?? 0,
        officePrice: zone?.officePrice ?? 0,
        homePrice: zone?.homePrice ?? 0,
        isActive: zone?.isActive ?? false,
      };
    });

    res.set("Cache-Control", "no-store");
    res.status(200).json({
      status: "success",
      results: wilayas.length,
      data: { wilayas },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// PUT /shipping/admin/wilayas   body: { wilayas: [{ wilayaCode, officePrice, homePrice, isActive }] }
// Creates the setting if the wilaya has none yet, updates it otherwise.
export const updateWilayas = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const rows = req.body.wilayas as {
      wilayaCode: number;
      officePrice: number;
      homePrice: number;
      isActive: boolean;
    }[];

    const unknown = rows.find((row) => !getWilaya(row.wilayaCode));
    if (unknown) {
      throw new AppError(`Unknown wilaya code: ${unknown.wilayaCode}`, 400);
    }

    await ShippingZone.bulkWrite(
      rows.map((row) => ({
        updateOne: {
          filter: { wilayaCode: row.wilayaCode },
          update: {
            $set: {
              officePrice: row.officePrice,
              homePrice: row.homePrice,
              isActive: row.isActive,
            },
          },
          upsert: true,
        },
      }))
    );

    res.status(200).json({
      status: "success",
      message: "Delivery settings saved successfully",
      data: { updated: rows.length },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// GET /shipping/admin/wilayas/:code/communes   (super admin)
// Every commune of the wilaya with the home price the super admin gave it
// (null = the commune uses the wilaya's home price).
export const getWilayaCommunePrices = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const code = Number(req.params.code);
    const wilaya = Number.isInteger(code) ? getWilaya(code) : undefined;
    if (!wilaya) throw new AppError("Unknown wilaya code", 404);

    const zone = await ShippingZone.findOne({ wilayaCode: code })
      .select("homePrice communePrices")
      .lean();

    const priceByCommune = new Map(
      (zone?.communePrices ?? []).map((row) => [row.communeId, row.homePrice])
    );

    res.set("Cache-Control", "no-store");
    res.status(200).json({
      status: "success",
      data: {
        wilayaHomePrice: zone?.homePrice ?? 0,
        communes: wilaya.communes.map((commune) => ({
          id: commune.id,
          nameFr: commune.nameFr,
          nameAr: commune.nameAr,
          homePrice: priceByCommune.get(commune.id) ?? null,
        })),
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// PUT /shipping/admin/wilayas/:code/communes   body: { prices: [{ communeId, homePrice }] }
// Replaces the list of communes that have a price of their own. A commune that
// is not in the list goes back to the wilaya's home price.
export const updateWilayaCommunePrices = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const code = Number(req.params.code);
    const wilaya = Number.isInteger(code) ? getWilaya(code) : undefined;
    if (!wilaya) throw new AppError("Unknown wilaya code", 404);

    const prices = req.body.prices as { communeId: number; homePrice: number }[];

    const unknown = prices.find((row) => !getCommune(code, row.communeId));
    if (unknown) {
      throw new AppError(
        `Commune ${unknown.communeId} does not belong to wilaya ${code}`,
        400
      );
    }

    const sorted = [...prices].sort((a, b) => a.communeId - b.communeId);

    // Creates the wilaya's setting (still switched off, prices 0) if it has none
    await ShippingZone.updateOne(
      { wilayaCode: code },
      { $set: { communePrices: sorted } },
      { upsert: true }
    );

    res.status(200).json({
      status: "success",
      message: "Commune prices saved successfully",
      data: { updated: sorted.length },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// POST /shipping/quote   (public, read only)
// body: { items: [{ productId, sku }], wilayaCode, communeId, type }
//
// The checkout asks this when the customer picks his commune: which items can
// the sellers deliver THERE, and what does the delivery cost? The order
// creation runs the very same rules again (the server has the last word).
// ---------------------------------------------------------------------------
export const quoteDelivery = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { items, wilayaCode, communeId, type } = req.body as {
      items: { productId: string; sku: string }[];
      wilayaCode: number;
      communeId: number;
      type: "office" | "home";
    };

    if (!getWilaya(wilayaCode)) {
      throw new AppError("Delivery is not available in this wilaya", 400);
    }
    if (!getCommune(wilayaCode, communeId)) {
      throw new AppError(
        "The commune does not belong to the selected wilaya",
        400
      );
    }

    const productIds = [...new Set(items.map((item) => item.productId))];

    const products = await Product.find({
      _id: { $in: productIds },
      status: { $in: ["active", "out_of_stock"] },
    })
      .select("sellerId")
      .lean();

    const sellers = await User.find({
      _id: { $in: [...new Set(products.map((p) => String(p.sellerId)))] },
      role: "seller",
      isActive: { $ne: false },
    })
      .select("name")
      .lean();

    const sellerNameById = new Map(
      sellers.map((seller) => [String(seller._id), seller.name as string])
    );
    const sellerIdByProduct = new Map(
      products
        .filter((product) => sellerNameById.has(String(product.sellerId)))
        .map((product) => [String(product._id), String(product.sellerId)])
    );

    const quote = await loadDeliveryQuote({
      sellerIds: [...sellerNameById.keys()],
      wilayaCode,
      communeId,
      type,
    });

    // Only the sellers that really are in this cart
    const cartSellerIds = [...new Set(
      items
        .map((item) => sellerIdByProduct.get(item.productId))
        .filter((id): id is string => !!id)
    )];

    const sellerRows = cartSellerIds.map((sellerId) => {
      const resolution = quote.sellers.get(sellerId)!;
      return {
        sellerId,
        sellerName: sellerNameById.get(sellerId) ?? "",
        deliverable: resolution.ok,
        reason: resolution.ok ? null : resolution.reason,
      };
    });

    const itemRows = items.map((item) => {
      const sellerId = sellerIdByProduct.get(item.productId);
      const resolution = sellerId ? quote.sellers.get(sellerId) : undefined;
      return {
        productId: item.productId,
        sku: item.sku,
        sellerId: sellerId ?? null,
        deliverable: !!resolution?.ok,
        // "removed" = the product or its seller is gone (the cart check says it too)
        reason: !resolution
          ? ("removed" as const)
          : resolution.ok
          ? null
          : resolution.reason,
      };
    });

    // ONE fee for the whole order, set by the super admin
    const totalFee = computeDeliveryFee(
      quote,
      type,
      sellerRows.filter((row) => row.deliverable).map((row) => row.sellerId)
    );

    res.set("Cache-Control", "no-store");
    res.status(200).json({
      status: "success",
      data: {
        zoneActive: !!quote.zone,
        // The prices of THIS commune (its own home price, or the wilaya's)
        officePrice: quote.zone?.officePrice ?? 0,
        homePrice: quote.zone?.homePrice ?? 0,
        totalFee,
        sellers: sellerRows,
        items: itemRows,
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// Seller coverage: GET / PUT /shipping/seller (the seller himself)
//                  GET / PUT /shipping/admin/sellers/:sellerId (super admin)
// ---------------------------------------------------------------------------

type CoverageBody = {
  defaultEnabled: boolean;
  officeEnabled: boolean;
  coverage: {
    wilayaCode: number;
    enabled: boolean | null;
    communes: {
      communeId: number;
      enabled: boolean;
    }[];
  }[];
};

const readCoverage = async (sellerId: string) => {
  const config = await SellerDelivery.findOne({ seller: sellerId })
    .select("defaultEnabled officeEnabled coverage updatedAt")
    .lean();

  return {
    // false = never saved: the seller delivers everywhere the platform delivers
    configured: !!config,
    defaultEnabled: config?.defaultEnabled ?? true,
    officeEnabled: config?.officeEnabled ?? true,
    coverage: (config?.coverage ?? []).map((rule) => ({
      wilayaCode: rule.wilayaCode,
      enabled: rule.enabled ?? null,
      communes: (rule.communes ?? []).map((commune) => ({
        communeId: commune.communeId,
        enabled: commune.enabled,
      })),
    })),
  };
};

const saveCoverage = async (sellerId: string, body: CoverageBody) => {
  // Every wilaya and commune must exist (a commune only inside its own wilaya)
  for (const rule of body.coverage) {
    if (!getWilaya(rule.wilayaCode)) {
      throw new AppError(`Unknown wilaya code: ${rule.wilayaCode}`, 400);
    }
    for (const commune of rule.communes) {
      if (!getCommune(rule.wilayaCode, commune.communeId)) {
        throw new AppError(
          `Commune ${commune.communeId} does not belong to wilaya ${rule.wilayaCode}`,
          400
        );
      }
    }
  }

  // A wilaya row that says nothing is not stored
  const coverage = body.coverage.filter(
    (rule) => rule.enabled != null || rule.communes.length > 0
  );

  await SellerDelivery.findOneAndUpdate(
    { seller: sellerId },
    {
      $set: {
        defaultEnabled: body.defaultEnabled,
        officeEnabled: body.officeEnabled,
        coverage,
      },
    },
    { upsert: true, runValidators: true }
  );
};

// GET /shipping/seller
export const getMyDelivery = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const sellerId = (req as AuthRequest).user!.id;
    const data = await readCoverage(sellerId);
    res.set("Cache-Control", "no-store");
    res.status(200).json({ status: "success", data });
  } catch (error) {
    sendError(res, error);
  }
};

// PUT /shipping/seller
export const updateMyDelivery = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const sellerId = (req as AuthRequest).user!.id;
    await saveCoverage(sellerId, req.body);
    res.status(200).json({
      status: "success",
      message: "Delivery coverage saved successfully",
    });
  } catch (error) {
    sendError(res, error);
  }
};

const findSellerOrFail = async (sellerId: string) => {
  if (!isValidObjectId(sellerId)) throw new AppError("Invalid ID format", 400);

  const seller = await User.findOne({ _id: sellerId, role: "seller" })
    .select("name")
    .lean();
  if (!seller) throw new AppError("Seller not found", 404);
  return seller;
};

// GET /shipping/admin/sellers/:sellerId
export const getSellerDeliveryAsAdmin = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const seller = await findSellerOrFail(String(req.params.sellerId));
    const data = await readCoverage(String(seller._id));
    res.set("Cache-Control", "no-store");
    res.status(200).json({
      status: "success",
      data: { ...data, sellerName: seller.name },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// PUT /shipping/admin/sellers/:sellerId
export const updateSellerDeliveryAsAdmin = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const seller = await findSellerOrFail(String(req.params.sellerId));
    await saveCoverage(String(seller._id), req.body);
    res.status(200).json({
      status: "success",
      message: "Delivery coverage saved successfully",
    });
  } catch (error) {
    sendError(res, error);
  }
};
