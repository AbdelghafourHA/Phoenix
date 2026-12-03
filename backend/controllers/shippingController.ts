import { Request, Response } from "express";
import { AppError, sendError } from "../middlewares/errorHandler";
import ShippingZone from "../models/ShippingZone";
import { getWilaya, getWilayas } from "../utils/wilayas";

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
