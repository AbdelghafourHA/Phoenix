import { apiClient } from "@/lib/api-client";

// ---------------------------------------------------------------------------
// POST /shipping/quote: "can the sellers of my cart deliver to this commune,
// and what does it cost?" The server runs the same rules again when the
// order is placed, so what the checkout shows is what it enforces.
// ---------------------------------------------------------------------------

export type DeliveryType = "office" | "home";

export type NotDeliverableReason =
  // the seller does not deliver to this commune
  | "not_covered"
  // the seller has no office (stop-desk) delivery
  | "no_office"
  // the product or its seller is gone (the cart check says it too)
  | "removed";

export interface DeliveryQuoteSeller {
  sellerId: string;
  sellerName: string;
  deliverable: boolean;
  // true = the seller delivers himself and asks his own price (`fee`)
  ownDelivery: boolean;
  fee: number;
  reason: Exclude<NotDeliverableReason, "removed"> | null;
}

export interface DeliveryQuoteItem {
  productId: string;
  sku: string;
  sellerId: string | null;
  deliverable: boolean;
  reason: NotDeliverableReason | null;
}

export interface DeliveryQuote {
  // false = the platform does not deliver to this wilaya (anymore)
  zoneActive: boolean;
  officePrice: number;
  homePrice: number;
  // ONE fee shared by the sellers who use the platform delivery
  platformFee: number;
  // The sum of the fees of the sellers who deliver themselves
  ownFees: number;
  totalFee: number;
  sellers: DeliveryQuoteSeller[];
  items: DeliveryQuoteItem[];
}

export const fetchDeliveryQuote = async (input: {
  items: { productId: string; sku: string }[];
  wilayaCode: number;
  communeId: number;
  type: DeliveryType;
}): Promise<DeliveryQuote> => {
  const response = await apiClient("/shipping/quote", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return response.data as DeliveryQuote;
};
