import type { ClientSession, Types } from "mongoose";
import type { DeliveryType } from "../models/Order";
import SellerDelivery from "../models/SellerDelivery";
import ShippingZone from "../models/ShippingZone";

// ---------------------------------------------------------------------------
// ONE place decides "can this seller deliver there, and how much does it cost".
// The checkout quote (POST /shipping/quote) and the order creation both call it,
// so what the customer sees is exactly what the server enforces.
// ---------------------------------------------------------------------------

// The part of a SellerDelivery document the rules need (null = no document yet)
export type DeliveryConfig = {
  defaultEnabled: boolean;
  officeEnabled: boolean;
  coverage: {
    wilayaCode: number;
    enabled: boolean | null;
    homePrice: number | null;
    communes: {
      communeId: number;
      enabled: boolean;
      homePrice: number | null;
    }[];
  }[];
} | null;

export type NotDeliverableReason = "not_covered" | "no_office";

// ok + ownDelivery=false : the seller uses the platform price (shared fee)
// ok + ownDelivery=true  : the seller delivers himself, `fee` is HIS price
export type SellerResolution =
  | { ok: true; ownDelivery: boolean; fee: number }
  | { ok: false; reason: NotDeliverableReason };

export const resolveSellerDelivery = (
  config: DeliveryConfig,
  wilayaCode: number,
  communeId: number,
  type: DeliveryType
): SellerResolution => {
  // No document: the seller delivers everywhere, at the platform prices
  if (!config) return { ok: true, ownDelivery: false, fee: 0 };

  const wilayaRule = config.coverage.find(
    (rule) => rule.wilayaCode === wilayaCode
  );
  const communeRule = wilayaRule?.communes.find(
    (rule) => rule.communeId === communeId
  );

  const enabled =
    communeRule?.enabled ?? wilayaRule?.enabled ?? config.defaultEnabled;

  if (!enabled) return { ok: false, reason: "not_covered" };

  // Office delivery is the carrier's: the seller must have it switched on, and
  // it always costs the platform's office price
  if (type === "office") {
    return config.officeEnabled
      ? { ok: true, ownDelivery: false, fee: 0 }
      : { ok: false, reason: "no_office" };
  }

  const ownPrice = communeRule?.homePrice ?? wilayaRule?.homePrice ?? null;

  return ownPrice === null
    ? { ok: true, ownDelivery: false, fee: 0 }
    : { ok: true, ownDelivery: true, fee: ownPrice };
};

export interface DeliveryZone {
  officePrice: number;
  homePrice: number;
}

export interface DeliveryQuote {
  // null = the super admin does not deliver to this wilaya
  zone: DeliveryZone | null;
  // sellerId -> what applies to him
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
    .select("officePrice homePrice")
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

  return {
    zone: zone ? { officePrice: zone.officePrice, homePrice: zone.homePrice } : null,
    sellers,
  };
};

export interface DeliveryFees {
  // ONE fee shared by every seller who uses the platform price
  platformFee: number;
  // The sum of what the sellers who deliver themselves ask
  ownFees: number;
  total: number;
}

// The fees of an order made of THESE sellers (all must be deliverable).
// Sellers on the platform price share one fee; own-delivery sellers add theirs.
export const computeDeliveryFees = (
  quote: DeliveryQuote,
  type: DeliveryType,
  sellerIds: (string | Types.ObjectId)[]
): DeliveryFees => {
  let usesPlatform = false;
  let ownFees = 0;

  for (const id of new Set(sellerIds.map(String))) {
    const resolution = quote.sellers.get(id);
    if (!resolution || !resolution.ok) continue;

    if (resolution.ownDelivery) ownFees += resolution.fee;
    else usesPlatform = true;
  }

  const platformFee =
    usesPlatform && quote.zone
      ? type === "office"
        ? quote.zone.officePrice
        : quote.zone.homePrice
      : 0;

  return { platformFee, ownFees, total: platformFee + ownFees };
};
