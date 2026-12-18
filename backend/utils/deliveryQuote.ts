import type { ClientSession, Types } from "mongoose";
import type { DeliveryType } from "../models/Order";
import SellerDelivery from "../models/SellerDelivery";
import ShippingZone from "../models/ShippingZone";

// ---------------------------------------------------------------------------
// ONE place decides "can this seller deliver there, and how much does it cost".
// The checkout quote (POST /shipping/quote) and the order creation both call it,
// so what the customer sees is exactly what the server enforces.
//
// Two separate questions, two separate owners:
//   - WHERE a seller delivers : the seller (his coverage)
//   - HOW MUCH delivery costs  : the super admin only (the wilaya's prices, and
//     the prices he gave to some communes). One fee per order, however many
//     sellers it has: the carrier collects everything in one shipment.
// ---------------------------------------------------------------------------

// The part of a SellerDelivery document the rules need (null = no document yet)
export type DeliveryConfig = {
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
} | null;

export type NotDeliverableReason = "not_covered" | "no_office";

export type SellerResolution =
  | { ok: true }
  | { ok: false; reason: NotDeliverableReason };

export const resolveSellerDelivery = (
  config: DeliveryConfig,
  wilayaCode: number,
  communeId: number,
  type: DeliveryType
): SellerResolution => {
  // No document: the seller delivers everywhere the platform delivers
  if (!config) return { ok: true };

  const wilayaRule = config.coverage.find(
    (rule) => rule.wilayaCode === wilayaCode
  );
  const communeRule = wilayaRule?.communes.find(
    (rule) => rule.communeId === communeId
  );

  const enabled =
    communeRule?.enabled ?? wilayaRule?.enabled ?? config.defaultEnabled;

  if (!enabled) return { ok: false, reason: "not_covered" };

  // Office delivery is the carrier's: the seller must have it switched on
  if (type === "office" && !config.officeEnabled) {
    return { ok: false, reason: "no_office" };
  }

  return { ok: true };
};

export interface DeliveryZone {
  officePrice: number;
  // The home price of THIS commune: its own price if the super admin gave it
  // one, the wilaya's home price otherwise
  homePrice: number;
}

export interface DeliveryQuote {
  // null = the super admin does not deliver to this wilaya
  zone: DeliveryZone | null;
  // sellerId -> can he deliver there
  sellers: Map<string, SellerResolution>;
}

// Loads the zone and the coverage of every seller, then resolves each seller
export const loadDeliveryQuote = async ({
  sellerIds,
  wilayaCode,
  communeId,
  type,
  session,
}: {
  sellerIds: (string | Types.ObjectId)[];
  wilayaCode: number;
  communeId: number;
  type: DeliveryType;
  session?: ClientSession;
}): Promise<DeliveryQuote> => {
  const ids = [...new Set(sellerIds.map(String))];

  const zoneQuery = ShippingZone.findOne({ wilayaCode, isActive: true })
    .select("officePrice homePrice communePrices")
    .lean();
  const configsQuery = SellerDelivery.find({ seller: { $in: ids } })
    .select("seller defaultEnabled officeEnabled coverage")
    .lean();

  if (session) {
    zoneQuery.session(session);
    configsQuery.session(session);
  }

  // One after the other: a transaction session must not run two queries at once
  const zone = await zoneQuery;
  const configs = await configsQuery;

  const configBySeller = new Map(
    configs.map((config) => [
      String(config.seller),
      config as unknown as DeliveryConfig,
    ])
  );

  const sellers = new Map<string, SellerResolution>(
    ids.map((id) => [
      id,
      resolveSellerDelivery(
        configBySeller.get(id) ?? null,
        wilayaCode,
        communeId,
        type
      ),
    ])
  );

  const communePrice = zone?.communePrices?.find(
    (row) => row.communeId === communeId
  );

  return {
    zone: zone
      ? {
          officePrice: zone.officePrice,
          homePrice: communePrice?.homePrice ?? zone.homePrice,
        }
      : null,
    sellers,
  };
};

// The ONE delivery fee of an order made of THESE sellers (all must be
// deliverable). It does not depend on how many sellers there are: 0 only when
// nobody in the order can be delivered.
export const computeDeliveryFee = (
  quote: DeliveryQuote,
  type: DeliveryType,
  sellerIds: (string | Types.ObjectId)[]
): number => {
  const anyDeliverable = [...new Set(sellerIds.map(String))].some(
    (id) => quote.sellers.get(id)?.ok
  );

  if (!anyDeliverable || !quote.zone) return 0;

  return type === "office" ? quote.zone.officePrice : quote.zone.homePrice;
};
