type StockVariant = { stock: number };
type ProductStatus = "active" | "draft" | "out_of_stock";

// Draft always stays draft. Otherwise the status follows the stock:
// at least one variant in stock -> active, all variants at 0 -> out_of_stock.
export const getStatusFromStock = (
  currentStatus: ProductStatus,
  variants: StockVariant[]
): ProductStatus => {
  if (currentStatus === "draft") return "draft";
  return variants.some((variant) => variant.stock > 0)
    ? "active"
    : "out_of_stock";
};
