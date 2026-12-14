"use client";

import { useLocale, useTranslations } from "next-intl";
import { categoryName } from "@/lib/categories";
import { useState, useEffect } from "react";
import Image from "next/image";
import {
  Search,
  Trash2,
  PackageX,
  Loader2,
  MoreHorizontal,
  Star,
  ChevronRight,
  ChevronLeft,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import AdminBulkDeleteDialog from "@/components/dashboard/AdminBulkDeleteDialog";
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
  // Computed by the backend
  discountedPrice?: number | null;
  discountStatus?: "none" | "scheduled" | "active" | "expired";
  status: string;
  images: string[];
  isFeatured: boolean;
  sellerId: {
    _id: string;
    name: string;
  };
}

// What the delete confirmation is about (null = closed)
type DeleteTarget = { kind: "one"; id: string } | { kind: "selected" };

export default function AdminProductsPage() {
  const t = useTranslations("Dashboard.adminProducts");
  const locale = useLocale();
  const tc = useTranslations("Dashboard.common");
  const queryClient = useQueryClient();
  const [currentPage, setCurrentPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filters, setFilters] = useState<ProductFilterValues>(DEFAULT_FILTERS);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  // The dangerous bulk deletes live in their own dialog (null = closed)
  const [bulkDeleteMode, setBulkDeleteMode] = useState<
    "category" | "all" | null
  >(null);

  // Debounce search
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

  // Fetch products with pagination, search and filters
  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ["admin-products", currentPage, debouncedSearch, filters],
    queryFn: () => {
      let url = `/products?${filtersToQuery(
        filters
      )}&page=${currentPage}&limit=10`;
      if (debouncedSearch)
        url += `&search=${encodeURIComponent(debouncedSearch)}`;
      return apiClient(url);
    },
    placeholderData: keepPreviousData,
  });

  const products: Product[] = data?.data?.products || [];
  const pagination = data?.pagination;

  const refreshProducts = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-products"] });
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
    onError: (error: any) => toast.error(error.message || tc("deleteError")),
  });

  // Delete the SELECTED products
  const bulkDeleteMutation = useMutation({
    mutationFn: (productIds: string[]) =>
      apiClient("/products/bulk", {
        method: "DELETE",
        body: JSON.stringify({ productIds }),
      }),
    onSuccess: (response) => {
      setSelectedIds([]);
      refreshProducts();
      toast.success(
        localizeApiMessage(response.message) || tc("productsDeleted")
      );
    },
    onError: (error: any) =>
      toast.error(error.message || tc("deleteProductsError")),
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
    onError: (error: any) => toast.error(error.message || tc("statusError")),
  });

  const toggleFeaturedMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient(`/products/${id}/featured`, { method: "PUT" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-products"] });
      queryClient.invalidateQueries({ queryKey: ["store-products"] });
    },
    onError: (error: any) => toast.error(error.message || tc("error")),
  });

  const handlePageChange = (newPage: number) => {
    setCurrentPage(newPage);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const closeDelete = () => setDeleteTarget(null);

  const confirmDelete = () => {
    if (!deleteTarget) return;

    if (deleteTarget.kind === "one") {
      deleteMutation.mutate(deleteTarget.id, { onSettled: closeDelete });
    } else {
      bulkDeleteMutation.mutate(selectedIds, { onSettled: closeDelete });
    }
  };

  const deleteDialogText = !deleteTarget
    ? { title: "", description: "" }
    : deleteTarget.kind === "one"
    ? {
        title: tc("deleteProduct"),
        description: t("deleteDescription"),
      }
    : {
        title: tc("deleteSelectedProducts"),
        description: t("deleteManyDescription", { count: selectedIds.length }),
      };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{tc("allProducts")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="h-10 text-destructive"
            onClick={() => setBulkDeleteMode("category")}
          >
            <Trash2 className="h-4 w-4 me-2" />
            {t("deleteCategoryProducts")}
          </Button>
          <Button
            variant="outline"
            className="h-10 text-destructive"
            onClick={() => setBulkDeleteMode("all")}
          >
            <Trash2 className="h-4 w-4 me-2" />
            {tc("deleteAll")}
          </Button>
        </div>
      </div>

      {/* Search and filters */}
      <div className="flex flex-col gap-3">
        <div className="relative w-full max-w-md">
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
                {tc("seller")}
              </TableHead>
              <TableHead className="text-start font-semibold">
                {tc("category")}
              </TableHead>
              <TableHead className="text-start font-semibold">
                {tc("price")}
              </TableHead>
              <TableHead className="text-start font-semibold">
                {tc("status")}
              </TableHead>
              <TableHead className="sticky end-0 z-10 border-s border-border bg-[color-mix(in_oklab,var(--secondary)_20%,white)] text-center font-semibold w-[80px]">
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
                      <div className="flex items-center gap-2">
                        <span className="line-clamp-1 max-w-[200px]">
                          {product.name}
                        </span>
                        {product.isFeatured && (
                          <Star className="h-4 w-4 fill-amber text-amber shrink-0" />
                        )}
                      </div>
                    </div>
                  </TableCell>

                  <TableCell className="align-middle text-start text-muted-foreground">
                    {product.sellerId?.name || t("unknown")}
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
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem
                          className="cursor-pointer"
                          onClick={() =>
                            toggleFeaturedMutation.mutate(product._id)
                          }
                          disabled={toggleFeaturedMutation.isPending}
                        >
                          <Star
                            className={`me-2 h-4 w-4 ${
                              product.isFeatured ? "fill-amber text-amber" : ""
                            }`}
                          />
                          {product.isFeatured ? tc("unfeature") : t("feature")}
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
                            : tc("deleteProduct")}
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

      {/* Delete confirmation (one / selected) */}
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) closeDelete();
        }}
        title={deleteDialogText.title}
        description={deleteDialogText.description}
        confirmText={tc("delete")}
        cancelText={tc("cancel")}
        loading={deleteMutation.isPending || bulkDeleteMutation.isPending}
        onConfirm={confirmDelete}
      />

      {/* Delete a whole category / everything: needs a typed confirmation */}
      {bulkDeleteMode && (
        <AdminBulkDeleteDialog
          mode={bulkDeleteMode}
          onClose={() => setBulkDeleteMode(null)}
        />
      )}
    </div>
  );
}
