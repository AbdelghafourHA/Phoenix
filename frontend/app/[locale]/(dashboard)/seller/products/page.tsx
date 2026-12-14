"use client";

import { useLocale, useTranslations } from "next-intl";
import { categoryName } from "@/lib/categories";
import { useState, useEffect } from "react";
import Image from "next/image";
import { useRouter, Link } from "@/i18n/navigation";
import {
  FileSpreadsheet,
  Plus,
  Search,
  Edit,
  Trash2,
  PackageX,
  Loader2,
  MoreHorizontal,
  ChevronRight,
  ChevronLeft,
  Percent,
  Eye,
  EyeOff,
  Boxes,
} from "lucide-react";
import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/store/authStore";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import StockDialog from "@/components/dashboard/StockDialog";
import DiscountDialog from "@/components/dashboard/DiscountDialog";
import ProductFilters, {
  DEFAULT_FILTERS,
  filtersToQuery,
  hasActiveFilters,
  type ProductFilterValues,
} from "@/components/dashboard/ProductFilters";
import PriceTag from "@/components/shared/PriceTag";
import { localizeApiMessage } from "@/lib/api-messages";

interface Product {
  _id: string;
  name: string;
  category?: {
    name: { ar: string; fr: string; en: string };
    slug: string;
  } | null;
  subCategory?: {
    name: { ar: string; fr: string; en: string };
    slug: string;
  } | null;
  basePrice: number;
  // Total units over all variants (computed by the backend)
  totalStock?: number;
  // Computed by the backend
  discountedPrice?: number | null;
  discountStatus?: "none" | "scheduled" | "active" | "expired";
  status: string;
  images: string[];
}

// What the delete confirmation is about (null = closed)
type DeleteTarget =
  | { kind: "one"; id: string }
  | { kind: "selected" }
  | { kind: "all" };

export default function SellerProductsPage() {
  const t = useTranslations("Dashboard.sellerProducts");
  const locale = useLocale();
  const tCsv = useTranslations("Dashboard.csvImport");
  const tc = useTranslations("Dashboard.common");
  const queryClient = useQueryClient();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);

  const [currentPage, setCurrentPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filters, setFilters] = useState<ProductFilterValues>(DEFAULT_FILTERS);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  // The discount dialog: which products are selected and whether it is locked to them
  const [discountDialog, setDiscountDialog] = useState<{
    ids: string[];
    lock: boolean;
  } | null>(null);

  // The quick stock dialog: which product it is for (null = closed)
  const [stockProduct, setStockProduct] = useState<{
    id: string;
    name: string;
  } | null>(null);

  // Debounce search (Wait 500ms before sending request)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setCurrentPage(1); // Reset to page 1 on new search
    }, 500);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setSelectedIds([]);
  }, [currentPage, debouncedSearch]);

  const handleFiltersChange = (next: ProductFilterValues) => {
    setFilters(next);
    setCurrentPage(1);
    setSelectedIds([]);
  };

  // Fetch products with Pagination, Search and Filters
  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: [
      "seller-products",
      user?.id,
      currentPage,
      debouncedSearch,
      filters,
    ],
    queryFn: () => {
      let url = `/products?${filtersToQuery(filters)}&sellerId=${
        user?.id
      }&page=${currentPage}&limit=10`;
      if (debouncedSearch)
        url += `&search=${encodeURIComponent(debouncedSearch)}`;
      return apiClient(url);
    },
    enabled: !!user?.id,
    placeholderData: keepPreviousData,
  });

  const refreshProducts = () => {
    queryClient.invalidateQueries({ queryKey: ["seller-products"] });
    queryClient.invalidateQueries({ queryKey: ["store-products"] });
  };

  // Delete ONE product
  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient(`/products/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      refreshProducts();
      toast.success(tc("productDeleted"));
    },
    onError: (error: any) => {
      toast.error(error.message || tc("deleteError"));
    },
  });

  // Delete the SELECTED products, or ALL of the seller's products
  const bulkDeleteMutation = useMutation({
    mutationFn: (body: { productIds: string[] } | { all: true }) =>
      apiClient("/products/bulk", {
        method: "DELETE",
        body: JSON.stringify(body),
      }),
    onSuccess: (response) => {
      setSelectedIds([]);
      refreshProducts();
      toast.success(
        localizeApiMessage(response.message) || tc("productsDeleted")
      );
    },
    onError: (error: any) => {
      toast.error(error.message || tc("deleteProductsError"));
    },
  });

  // Publish or move to draft
  const statusMutation = useMutation({
    mutationFn: (input: { productIds: string[]; status: "active" | "draft" }) =>
      apiClient("/products/bulk-status", {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: (_response, input) => {
      setSelectedIds([]);
      refreshProducts();
      toast.success(
        input.status === "active" ? tc("published") : tc("movedToDraft")
      );
    },
    onError: (error: any) => {
      toast.error(error.message || tc("statusError"));
    },
  });

  const products: Product[] = data?.data?.products || [];
  const pagination = data?.pagination;

  const handlePageChange = (newPage: number) => {
    setCurrentPage(newPage);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const closeDelete = () => setDeleteTarget(null);

  const confirmDelete = () => {
    if (!deleteTarget) return;

    if (deleteTarget.kind === "one") {
      deleteMutation.mutate(deleteTarget.id, { onSettled: closeDelete });
    } else if (deleteTarget.kind === "selected") {
      bulkDeleteMutation.mutate(
        { productIds: selectedIds },
        { onSettled: closeDelete }
      );
    } else {
      bulkDeleteMutation.mutate({ all: true }, { onSettled: closeDelete });
    }
  };

  const deleteDialogText = !deleteTarget
    ? { title: "", description: "" }
    : deleteTarget.kind === "one"
    ? {
        title: tc("deleteProduct"),
        description: t("deleteDescription"),
      }
    : deleteTarget.kind === "selected"
    ? {
        title: tc("deleteSelectedProducts"),
        description: t("deleteManyDescription", { count: selectedIds.length }),
      }
    : {
        title: t("deleteAllTitle"),
        description: t("deleteAllDescription"),
      };

  const deleteLoading =
    deleteMutation.isPending || bulkDeleteMutation.isPending;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{tc("products")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="h-10"
            onClick={() => setDiscountDialog({ ids: selectedIds, lock: false })}
          >
            <Percent className="h-4 w-4 me-2" />
            {tc("applyDiscount")}
          </Button>
          <Button
            variant="outline"
            className="h-10 text-destructive"
            onClick={() => setDeleteTarget({ kind: "all" })}
          >
            <Trash2 className="h-4 w-4 me-2" />
            {tc("deleteAll")}
          </Button>
          <Link
            href="/seller/products/import"
            className={buttonVariants({
              variant: "outline",
              className: "h-10",
            })}
          >
            <FileSpreadsheet className="h-4 w-4 me-2" />
            {tCsv("importCsv")}
          </Link>
          <Link
            href="/seller/products/new"
            className={buttonVariants({
              className: "bg-primary hover:bg-primary/90 text-white h-10 px-4",
            })}
          >
            <Plus className="me-2 h-4 w-4" />
            {tc("addProduct")}
          </Link>
        </div>
      </div>

      {/* Search and filters */}
      <div className="flex flex-col gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={t("searchPlaceholder")}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="ps-10 h-10 bg-white"
          />
        </div>

        <ProductFilters value={filters} onChange={handleFiltersChange} />
      </div>

      {/* Bulk actions for the selected products */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2">
          <span className="text-sm font-medium">
            {tc("selectedProducts", { count: selectedIds.length })}
          </span>

          <div className="flex flex-wrap items-center gap-2 ms-auto">
            <Button
              variant="outline"
              size="sm"
              disabled={statusMutation.isPending}
              onClick={() =>
                statusMutation.mutate({
                  productIds: selectedIds,
                  status: "active",
                })
              }
            >
              <Eye className="h-4 w-4 me-2" />
              {tc("publish")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={statusMutation.isPending}
              onClick={() =>
                statusMutation.mutate({
                  productIds: selectedIds,
                  status: "draft",
                })
              }
            >
              <EyeOff className="h-4 w-4 me-2" />
              {tc("moveToDraft")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setDiscountDialog({ ids: selectedIds, lock: true })
              }
            >
              <Percent className="h-4 w-4 me-2" />
              {t("discountSelected")}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={bulkDeleteMutation.isPending}
              onClick={() => setDeleteTarget({ kind: "selected" })}
            >
              <Trash2 className="h-4 w-4 me-2" />
              {tc("deleteSelected")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedIds([])}
            >
              {tc("clearSelection")}
            </Button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="border border-border rounded-xl bg-white shadow-sm overflow-hidden">
        <Table>
          <TableHeader className="bg-secondary/20">
            <TableRow>
              <TableHead className="w-12 text-center">
                <input
                  type="checkbox"
                  aria-label={tc("selectAllProducts")}
                  checked={
                    products.length > 0 &&
                    products.every((product) =>
                      selectedIds.includes(product._id)
                    )
                  }
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedIds((previous) => [
                        ...new Set([
                          ...previous,
                          ...products.map((product) => product._id),
                        ]),
                      ]);
                    } else {
                      const visibleIds = products.map((product) => product._id);
                      setSelectedIds((previous) =>
                        previous.filter((id) => !visibleIds.includes(id))
                      );
                    }
                  }}
                  className="h-4 w-4 cursor-pointer accent-primary"
                />
              </TableHead>

              <TableHead className="text-start font-semibold">
                {tc("product")}
              </TableHead>

              <TableHead className="text-start font-semibold">
                {tc("category")}
              </TableHead>

              <TableHead className="text-start font-semibold">
                {tc("price")}
              </TableHead>

              <TableHead className="text-start font-semibold">
                {tc("stock")}
              </TableHead>

              <TableHead className="text-start font-semibold">
                {tc("status")}
              </TableHead>

              <TableHead className="sticky end-0 z-10 border-s border-border bg-[color-mix(in_oklab,var(--secondary)_20%,white)] text-center font-semibold w-[110px]">
                {tc("actions")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody
            className={isFetching ? "opacity-60 transition-opacity" : ""}
          >
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={7} className="h-64 text-center">
                  <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
                  <p className="text-sm text-muted-foreground mt-2">
                    {tc("loadingProducts")}
                  </p>
                </TableCell>
              </TableRow>
            ) : isError ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="h-64 text-center text-destructive"
                >
                  {t("loadError")}
                </TableCell>
              </TableRow>
            ) : products.length > 0 ? (
              products.map((product) => (
                <TableRow
                  key={product._id}
                  className="hover:bg-secondary/5 transition-colors"
                >
                  <TableCell className="text-center align-middle">
                    <input
                      type="checkbox"
                      aria-label={tc("selectItem", { name: product.name })}
                      checked={selectedIds.includes(product._id)}
                      onChange={(e) => {
                        setSelectedIds((previous) =>
                          e.target.checked
                            ? [...previous, product._id]
                            : previous.filter((id) => id !== product._id)
                        );
                      }}
                      className="h-4 w-4 cursor-pointer accent-primary"
                    />
                  </TableCell>
                  <TableCell className="font-medium align-middle text-start">
                    <div className="flex items-center justify-start gap-3">
                      <div className="relative h-10 w-10 rounded-md bg-secondary flex items-center justify-center overflow-hidden border shrink-0">
                        {product.images?.[0] ? (
                          <Image
                            src={product.images[0]}
                            alt={product.name}
                            fill
                            sizes="40px"
                            className="object-cover"
                          />
                        ) : (
                          <PackageX className="h-5 w-5 text-muted-foreground" />
                        )}
                      </div>
                      <span className="line-clamp-1 max-w-[200px]">
                        {product.name}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="align-middle text-start">
                    {product.category?.name &&
                      categoryName(product.category, locale)}
                    {product.subCategory?.name && (
                      <span className="block text-xs text-muted-foreground">
                        {categoryName(product.subCategory, locale)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="align-middle text-start">
                    <PriceTag
                      price={product.basePrice}
                      salePrice={product.discountedPrice}
                      locale={locale}
                    />
                    {product.discountStatus === "scheduled" && (
                      <span className="mt-1 block text-xs text-amber">
                        {tc("discountScheduled")}
                      </span>
                    )}
                    {product.discountStatus === "expired" && (
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {tc("discountExpired")}
                      </span>
                    )}
                  </TableCell>

                  <TableCell className="align-middle text-start">
                    {/* Click the number to change the stock without opening the edit page */}
                    <button
                      type="button"
                      onClick={() =>
                        setStockProduct({
                          id: product._id,
                          name: product.name,
                        })
                      }
                      aria-label={t("editStockLabel", { name: product.name })}
                      className={`rounded-md px-2 py-1 text-sm font-semibold tabular-nums hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring ${
                        (product.totalStock ?? 0) === 0
                          ? "text-destructive"
                          : (product.totalStock ?? 0) <= 5
                          ? "text-amber"
                          : ""
                      }`}
                    >
                      {product.totalStock ?? 0}
                    </button>
                  </TableCell>

                  <TableCell className="align-middle text-start">
                    <Badge
                      variant={
                        product.status === "active"
                          ? "default"
                          : product.status === "out_of_stock"
                          ? "destructive"
                          : "secondary"
                      }
                      className={
                        product.status === "active"
                          ? "bg-green-100 text-green-800 hover:bg-green-200"
                          : product.status === "out_of_stock"
                          ? "bg-red-100 text-red-800 hover:bg-red-200"
                          : "bg-gray-100 text-gray-800 hover:bg-gray-200"
                      }
                    >
                      {product.status === "active"
                        ? tc("statusActive")
                        : product.status === "out_of_stock"
                        ? tc("statusOutOfStock")
                        : tc("statusDraft")}
                    </Badge>
                  </TableCell>
                  <TableCell className="sticky end-0 z-10 border-s border-border bg-white text-center align-middle">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        aria-label={tc("actions")}
                        className="inline-flex items-center justify-center h-8 w-8 rounded-md hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                      >
                        <MoreHorizontal className="h-5 w-5" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        <DropdownMenuItem
                          className="cursor-pointer"
                          onClick={() =>
                            router.push(`/seller/products/edit/${product._id}`)
                          }
                        >
                          <Edit className="me-2 h-4 w-4" />
                          {tc("edit")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="cursor-pointer"
                          onClick={() =>
                            setDiscountDialog({
                              ids: [product._id],
                              lock: true,
                            })
                          }
                        >
                          <Percent className="me-2 h-4 w-4" />
                          {tc("applyDiscount")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="cursor-pointer"
                          onClick={() =>
                            setStockProduct({
                              id: product._id,
                              name: product.name,
                            })
                          }
                        >
                          <Boxes className="me-2 h-4 w-4" />
                          {tc("editStock")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive"
                          onClick={() =>
                            setDeleteTarget({ kind: "one", id: product._id })
                          }
                          disabled={deleteMutation.isPending}
                        >
                          <Trash2 className="me-2 h-4 w-4" />
                          {deleteMutation.isPending
                            ? tc("deleting")
                            : tc("delete")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={7} className="h-64 text-center">
                  <div className="flex flex-col items-center justify-center text-muted-foreground">
                    <PackageX className="h-12 w-12 mb-4 text-secondary-foreground/50" />
                    <p className="text-lg font-medium text-foreground">
                      {tc("noProducts")}
                    </p>
                    <p className="text-sm mt-1">
                      {debouncedSearch || hasActiveFilters(filters)
                        ? tc("noProductsMatch")
                        : t("emptyHint")}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-4">
          <Button
            variant="outline"
            size="icon"
            onClick={() => handlePageChange(currentPage - 1)}
            disabled={!pagination.hasPrevPage}
            className="h-9 w-9 rounded-full"
          >
            <ChevronRight className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" />
          </Button>

          <span className="text-sm font-semibold px-4">
            {tc("pageOf", { page: currentPage, pages: pagination.totalPages })}
          </span>

          <Button
            variant="outline"
            size="icon"
            onClick={() => handlePageChange(currentPage + 1)}
            disabled={!pagination.hasNextPage}
            className="h-9 w-9 rounded-full"
          >
            <ChevronLeft className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" />
          </Button>
        </div>
      )}

      {/* Delete confirmation (one / selected / all) */}
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) closeDelete();
        }}
        title={deleteDialogText.title}
        description={deleteDialogText.description}
        confirmText={tc("delete")}
        cancelText={tc("cancel")}
        // "Delete all" is permanent: the seller must type the word first
        confirmWord={deleteTarget?.kind === "all" ? tc("delete") : undefined}
        loading={deleteLoading}
        onConfirm={confirmDelete}
      />

      {/* Quick stock dialog: mounted only while open, so it always loads the live stock */}
      {stockProduct && (
        <StockDialog
          productId={stockProduct.id}
          productName={stockProduct.name}
          onClose={() => setStockProduct(null)}
          onDone={refreshProducts}
        />
      )}

      {/* Discount dialog: mounted only while open, so the form is always fresh */}
      {discountDialog && (
        <DiscountDialog
          productIds={discountDialog.ids}
          lockScope={discountDialog.lock}
          onClose={() => setDiscountDialog(null)}
          onDone={() => setSelectedIds([])}
        />
      )}
    </div>
  );
}
