"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { useRouter, Link } from "@/i18n/navigation";
import {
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
      toast.success("تم حذف المنتج بنجاح");
    },
    onError: (error: any) => {
      toast.error(error.message || "حدث خطأ أثناء الحذف");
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
        localizeApiMessage(response.message) || "تم حذف المنتجات بنجاح"
      );
    },
    onError: (error: any) => {
      toast.error(error.message || "حدث خطأ أثناء حذف المنتجات");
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
        input.status === "active"
          ? "تم نشر المنتجات المحددة"
          : "تم نقل المنتجات المحددة إلى المسودة"
      );
    },
    onError: (error: any) => {
      toast.error(error.message || "حدث خطأ أثناء تحديث الحالة");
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
        title: "حذف المنتج",
        description:
          "هل أنت متأكد من حذف هذا المنتج؟ لا يمكن التراجع عن هذا الإجراء.",
      }
    : deleteTarget.kind === "selected"
    ? {
        title: "حذف المنتجات المحددة",
        description: `هل أنت متأكد من حذف ${selectedIds.length} منتج؟ لا يمكن التراجع عن هذا الإجراء.`,
      }
    : {
        title: "حذف جميع المنتجات",
        description:
          "سيتم حذف جميع منتجاتك نهائياً، بغض النظر عن الفلاتر المطبقة. لا يمكن التراجع عن هذا الإجراء.",
      };

  const deleteLoading =
    deleteMutation.isPending || bulkDeleteMutation.isPending;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">المنتجات</h1>
          <p className="text-sm text-muted-foreground">
            إدارة جميع منتجات متجرك هنا.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="h-10"
            onClick={() => setDiscountDialog({ ids: selectedIds, lock: false })}
          >
            <Percent className="h-4 w-4 me-2" />
            تطبيق خصم
          </Button>
          <Button
            variant="outline"
            className="h-10 text-destructive"
            onClick={() => setDeleteTarget({ kind: "all" })}
          >
            <Trash2 className="h-4 w-4 me-2" />
            حذف الكل
          </Button>
          <Link
            href="/seller/products/new"
            className={buttonVariants({
              className: "bg-primary hover:bg-primary/90 text-white h-10 px-4",
            })}
          >
            <Plus className="me-2 h-4 w-4" />
            إضافة منتج جديد
          </Link>
        </div>
      </div>

      {/* Search and filters */}
      <div className="flex flex-col gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="ابحث عن منتج..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pr-10 h-10 bg-white"
          />
        </div>

        <ProductFilters value={filters} onChange={handleFiltersChange} />
      </div>

      {/* Bulk actions for the selected products */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2">
          <span className="text-sm font-medium">
            تم تحديد {selectedIds.length} منتج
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
              نشر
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
              نقل إلى مسودة
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setDiscountDialog({ ids: selectedIds, lock: true })
              }
            >
              <Percent className="h-4 w-4 me-2" />
              خصم على المحدد
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={bulkDeleteMutation.isPending}
              onClick={() => setDeleteTarget({ kind: "selected" })}
            >
              <Trash2 className="h-4 w-4 me-2" />
              حذف المحدد
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedIds([])}
            >
              إلغاء التحديد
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
                  aria-label="تحديد جميع المنتجات في الصفحة"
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

              <TableHead className="text-right font-semibold">المنتج</TableHead>

              <TableHead className="text-right font-semibold">
                التصنيف
              </TableHead>

              <TableHead className="text-right font-semibold">السعر</TableHead>

              <TableHead className="text-right font-semibold">
                المخزون
              </TableHead>

              <TableHead className="text-right font-semibold">الحالة</TableHead>

              <TableHead className="text-center font-semibold w-[80px]">
                الإجراءات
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
                    جاري تحميل المنتجات...
                  </p>
                </TableCell>
              </TableRow>
            ) : isError ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="h-64 text-center text-destructive"
                >
                  حدث خطأ أثناء جلب المنتجات. تأكد من تشغيل الخادم (Backend).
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
                      aria-label={`تحديد ${product.name}`}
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
                  <TableCell className="font-medium align-middle text-right">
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
                  <TableCell className="align-middle text-right">
                    {product.category?.name?.ar}
                    {product.subCategory?.name?.ar && (
                      <span className="block text-xs text-muted-foreground">
                        {product.subCategory.name.ar}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="align-middle text-right">
                    <PriceTag
                      price={product.basePrice}
                      salePrice={product.discountedPrice}
                      locale="ar"
                    />
                    {product.discountStatus === "scheduled" && (
                      <span className="mt-1 block text-xs text-amber">
                        خصم مجدول
                      </span>
                    )}
                    {product.discountStatus === "expired" && (
                      <span className="mt-1 block text-xs text-muted-foreground">
                        خصم منتهي
                      </span>
                    )}
                  </TableCell>

                  <TableCell className="align-middle text-right">
                    {/* Click the number to change the stock without opening the edit page */}
                    <button
                      type="button"
                      onClick={() =>
                        setStockProduct({
                          id: product._id,
                          name: product.name,
                        })
                      }
                      aria-label={`تعديل مخزون ${product.name}`}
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

                  <TableCell className="align-middle text-right">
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
                        ? "نشط"
                        : product.status === "out_of_stock"
                        ? "نفذ المخزون"
                        : "مسودة"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center align-middle">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        aria-label="الإجراءات"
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
                          تعديل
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
                          تطبيق خصم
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
                          تعديل المخزون
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive"
                          onClick={() =>
                            setDeleteTarget({ kind: "one", id: product._id })
                          }
                          disabled={deleteMutation.isPending}
                        >
                          <Trash2 className="me-2 h-4 w-4" />
                          {deleteMutation.isPending ? "جاري الحذف..." : "حذف"}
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
                      لا توجد منتجات
                    </p>
                    <p className="text-sm mt-1">
                      {debouncedSearch || hasActiveFilters(filters)
                        ? "لم يتم العثور على منتجات تطابق بحثك."
                        : "ابدأ بإضافة أول منتج لمتجرك."}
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
            صفحة {currentPage} من {pagination.totalPages}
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
        confirmText="حذف"
        cancelText="إلغاء"
        // "Delete all" is permanent: the seller must type the word first
        confirmWord={deleteTarget?.kind === "all" ? "حذف" : undefined}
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
