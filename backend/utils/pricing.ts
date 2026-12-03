// Price rules shared by the product routes and the cart (and later the orders).
// ONE place, so the price a customer sees is always the price the server charges.

export type DiscountInfo = {
  type: "percentage" | "fixed";
  value: number;
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
};

export const getDiscountStatus = (
  discount?: DiscountInfo | null
): "none" | "scheduled" | "active" | "expired" => {
  if (!discount) return "none";

  const now = Date.now();

  const startsAt = discount.startsAt
    ? new Date(String(discount.startsAt)).getTime()
    : null;

  const endsAt = discount.endsAt
    ? new Date(String(discount.endsAt)).getTime()
    : null;

  if (startsAt !== null && now < startsAt) return "scheduled";
  if (endsAt !== null && now >= endsAt) return "expired";

  return "active";
};

// Prices are whole dinars. The result can never go below 0, even if the
// seller lowered a price after a fixed discount was applied.
export const calculateDiscountedPrice = (
  price: number,
  discount: DiscountInfo
): number => {
  const result =
    discount.type === "percentage"
      ? price * (1 - discount.value / 100)
      : price - discount.value;

  return Math.max(0, Math.round(result));
};

// What ONE unit costs right now: the sale price while the discount is
// active, otherwise the price itself.
export const getUnitPrice = (
  price: number,
  discount?: DiscountInfo | null
): number =>
  discount && getDiscountStatus(discount) === "active"
    ? calculateDiscountedPrice(price, discount)
    : price;
