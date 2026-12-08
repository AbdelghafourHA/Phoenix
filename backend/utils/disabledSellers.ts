import { Types } from "mongoose";
import User from "../models/User";

// The sellers an admin has DISABLED. Their products must not be sold, so the
// public store hides them (checkout already refuses them).
// The list is tiny (usually empty), so it is kept for 30 seconds instead of
// being read on every product list.
const CACHE_MS = 30_000;

let cache: { at: number; ids: Types.ObjectId[] } | null = null;

export const getDisabledSellerIds = async (): Promise<Types.ObjectId[]> => {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.ids;

  const ids = (await User.distinct("_id", {
    role: "seller",
    isActive: false,
  })) as Types.ObjectId[];

  cache = { at: Date.now(), ids };
  return ids;
};

// Called when an admin disables / enables a seller, so it applies at once
export const clearDisabledSellersCache = (): void => {
  cache = null;
};
