"use client";

import { useState, useEffect } from "react";
import {
  Plus,
  Store,
  Loader2,
  Upload,
  X,
  MoreHorizontal,
  Edit,
  Trash2,
  Star,
  Ban,
  UserCheck,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Image from "next/image";
import { IMAGE_ACCEPT, uploadImage } from "@/lib/upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { localizeApiMessage } from "@/lib/api-messages";
import { formatDate } from "@/lib/format";

const sellerSchema = z.object({
  name: z.string().min(3, "يجب أن يتكون الاسم من 3 أحرف على الأقل"),
  email: z.string().email("صيغة البريد الإلكتروني غير صحيحة"),
  password: z.string().optional(),
});

type SellerFormValues = z.infer<typeof sellerSchema>;

interface Seller {
  _id: string;
  name: string;
  email: string;
  image?: string;
  isFeatured: boolean;
  isActive?: boolean;
  createdAt: string;
}

export default function AdminSellersPage() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState<string>("");
  const [isUploading, setIsUploading] = useState(false);
  const [editingSeller, setEditingSeller] = useState<Seller | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const queryClient = useQueryClient();

  // Fetch sellers with pagination
  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ["admin-sellers", currentPage],
    queryFn: () => apiClient(`/auth/sellers?page=${currentPage}&limit=10`),
    placeholderData: keepPreviousData,
  });

  const sellers: Seller[] = data?.data?.sellers || [];
  const pagination = data?.pagination;

  const form = useForm<SellerFormValues>({
    resolver: zodResolver(sellerSchema),
    defaultValues: { name: "", email: "", password: "" },
  });

  useEffect(() => {
    if (isDialogOpen) {
      if (editingSeller) {
        form.reset({
          name: editingSeller.name,
          email: editingSeller.email,
          password: "",
        });
        setImageUrl(editingSeller.image || "");
      } else {
        form.reset({ name: "", email: "", password: "" });
        setImageUrl("");
      }
    }
  }, [isDialogOpen, editingSeller, form]);

  // Deleting sellers also hides their products, so refresh those lists too
  const refreshAfterDelete = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-sellers"] });
    queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    queryClient.invalidateQueries({ queryKey: ["store-products"] });
  };

  const createMutation = useMutation({
    mutationFn: (values: SellerFormValues & { image?: string }) =>
      apiClient("/auth/create-seller", {
        method: "POST",
        body: JSON.stringify(values),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-sellers"] });
      setIsDialogOpen(false);
      toast.success("تم إنشاء حساب البائع بنجاح!");
    },
    onError: (error: any) => toast.error(error.message || "حدث خطأ"),
  });

  const updateMutation = useMutation({
    mutationFn: (values: SellerFormValues & { image?: string }) =>
      apiClient(`/auth/sellers/${editingSeller?._id}`, {
        method: "PUT",
        body: JSON.stringify(values),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-sellers"] });
      setIsDialogOpen(false);
      toast.success("تم تحديث بيانات البائع بنجاح!");
    },
    onError: (error: any) => toast.error(error.message || "حدث خطأ"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient(`/auth/sellers/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      refreshAfterDelete();
      toast.success("تم حذف البائع بنجاح");
    },
    onError: (error: any) => toast.error(error.message || "حدث خطأ"),
  });

  // Delete the SELECTED sellers (and their products)
  const bulkDeleteMutation = useMutation({
    mutationFn: (sellerIds: string[]) =>
      apiClient("/auth/sellers/bulk", {
        method: "DELETE",
        body: JSON.stringify({ sellerIds }),
      }),
    onSuccess: (response) => {
      setSelectedIds([]);
      refreshAfterDelete();
      toast.success(
        localizeApiMessage(response.message) || "تم حذف البائعين المحددين"
      );
    },
    onError: (error: any) =>
      toast.error(error.message || "حدث خطأ أثناء حذف البائعين"),
  });

  const toggleFeaturedMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient(`/auth/sellers/${id}/featured`, { method: "PUT" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-sellers"] });
    },
    onError: (error: any) => toast.error(error.message || "حدث خطأ"),
  });

  // Disable / enable the account (use this instead of deleting a seller who has orders)
  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiClient(`/auth/sellers/${id}/active`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: (_response, variables) => {
      queryClient.invalidateQueries({ queryKey: ["admin-sellers"] });
      toast.success(
        variables.isActive ? "تم تفعيل حساب البائع" : "تم تعطيل حساب البائع"
      );
    },
    onError: (error: any) => toast.error(error.message || "حدث خطأ"),
  });

  const handleDelete = (id: string) => setDeleteId(id);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const url = await uploadImage(file);
      setImageUrl(url);
    } catch (error: any) {
      toast.error(error.message || "فشل رفع الصورة");
    } finally {
      setIsUploading(false);
    }
  };

  const onSubmit = (values: SellerFormValues) => {
    if (editingSeller) {
      const payload = { ...values, image: imageUrl };
      if (!payload.password) delete payload.password;
      updateMutation.mutate(payload);
    } else {
      createMutation.mutate({ ...values, image: imageUrl });
    }
  };

  const handlePageChange = (newPage: number) => {
    setCurrentPage(newPage);
    setSelectedIds([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">إدارة البائعين</h1>
          <p className="text-sm text-muted-foreground">
            عرض وإدارة جميع البائعين المسجلين في المول.
          </p>
        </div>

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger
            render={
              <Button
                onClick={() => setEditingSeller(null)}
                className="bg-primary hover:bg-primary/90 text-white h-10 px-4"
              />
            }
          >
            <Plus className="me-2 h-4 w-4" />
            إضافة بائع جديد
          </DialogTrigger>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>
                {editingSeller ? "تعديل بيانات البائع" : "إضافة بائع جديد"}
              </DialogTitle>
              <DialogDescription>
                {editingSeller
                  ? "قم بتحديث بيانات البائع أدناه."
                  : "قم بإدخال بيانات البائع لإنشاء حساب له."}
              </DialogDescription>
            </DialogHeader>

            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-4"
              >
                <div className="space-y-2 mb-4">
                  <FormLabel>شعار المتجر (اختياري)</FormLabel>
                  <div className="flex items-center gap-3">
                    {imageUrl ? (
                      <div className="relative w-16 h-16 rounded-lg overflow-hidden border">
                        <Image
                          src={imageUrl}
                          alt="Logo"
                          fill
                          className="object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setImageUrl("")}
                          className="absolute top-0 right-0 bg-black/50 text-white rounded-full p-0.5"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <label className="w-16 h-16 flex flex-col items-center justify-center border-2 border-dashed rounded-lg cursor-pointer hover:bg-secondary/50">
                        {isUploading ? (
                          <Loader2 className="h-5 w-5 animate-spin text-primary" />
                        ) : (
                          <Upload className="h-5 w-5 text-muted-foreground" />
                        )}
                        <input
                          type="file"
                          accept={IMAGE_ACCEPT}
                          className="hidden"
                          onChange={handleImageUpload}
                          disabled={isUploading}
                        />
                      </label>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {imageUrl ? "تم رفع الشعار" : "اضغط لرفع صورة"}
                    </span>
                  </div>
                </div>

                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>اسم المتجر / البائع</FormLabel>
                      <FormControl>
                        <Input placeholder="مثال: متجر الأناقة" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>البريد الإلكتروني</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="seller@example.com"
                          type="email"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {!editingSeller && (
                  <FormField
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>كلمة المرور المؤقتة</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="********"
                            type="password"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <div className="flex justify-end gap-3 mt-6">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsDialogOpen(false)}
                  >
                    إلغاء
                  </Button>
                  <Button
                    type="submit"
                    className="bg-primary hover:bg-primary/90"
                    disabled={
                      createMutation.isPending ||
                      updateMutation.isPending ||
                      isUploading
                    }
                  >
                    {createMutation.isPending || updateMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : editingSeller ? (
                      "حفظ التعديلات"
                    ) : (
                      "إنشاء الحساب"
                    )}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Bulk actions for the selected sellers */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2">
          <span className="text-sm font-medium">
            تم تحديد {selectedIds.length} بائع
          </span>

          <div className="flex flex-wrap items-center gap-2 ms-auto">
            <Button
              variant="destructive"
              size="sm"
              disabled={bulkDeleteMutation.isPending}
              onClick={() => setBulkDeleteOpen(true)}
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

      <div className="border border-border rounded-xl bg-white shadow-sm overflow-hidden">
        <Table>
          <TableHeader className="bg-secondary/20">
            <TableRow>
              <TableHead className="w-12 text-center">
                <input
                  type="checkbox"
                  aria-label="تحديد جميع البائعين في الصفحة"
                  checked={
                    sellers.length > 0 &&
                    sellers.every((seller) => selectedIds.includes(seller._id))
                  }
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedIds((previous) => [
                        ...new Set([
                          ...previous,
                          ...sellers.map((seller) => seller._id),
                        ]),
                      ]);
                    } else {
                      const visibleIds = sellers.map((seller) => seller._id);
                      setSelectedIds((previous) =>
                        previous.filter((id) => !visibleIds.includes(id))
                      );
                    }
                  }}
                  className="h-4 w-4 cursor-pointer accent-primary"
                />
              </TableHead>
              <TableHead className="text-right font-semibold">
                اسم المتجر / البائع
              </TableHead>
              <TableHead className="text-right font-semibold">
                البريد الإلكتروني
              </TableHead>
              <TableHead className="text-right font-semibold">
                تاريخ الانضمام
              </TableHead>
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
                <TableCell colSpan={5} className="h-64 text-center">
                  <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
                  <p className="text-sm text-muted-foreground mt-2">
                    جاري تحميل البائعين...
                  </p>
                </TableCell>
              </TableRow>
            ) : isError ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="h-64 text-center text-destructive"
                >
                  حدث خطأ أثناء جلب البيانات.
                </TableCell>
              </TableRow>
            ) : sellers.length > 0 ? (
              sellers.map((seller) => (
                <TableRow
                  key={seller._id}
                  className="hover:bg-secondary/5 transition-colors"
                >
                  <TableCell className="text-center align-middle">
                    <input
                      type="checkbox"
                      aria-label={`تحديد ${seller.name}`}
                      checked={selectedIds.includes(seller._id)}
                      onChange={(e) => {
                        setSelectedIds((previous) =>
                          e.target.checked
                            ? [...previous, seller._id]
                            : previous.filter((id) => id !== seller._id)
                        );
                      }}
                      className="h-4 w-4 cursor-pointer accent-primary"
                    />
                  </TableCell>
                  <TableCell className="font-medium text-right align-middle">
                    <div className="flex items-center gap-3">
                      {seller.image ? (
                        <div className="relative h-10 w-10 rounded-full overflow-hidden border shrink-0">
                          <Image
                            src={seller.image}
                            alt={seller.name}
                            fill
                            className="object-cover"
                          />
                        </div>
                      ) : (
                        <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold shrink-0">
                          {seller.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        {seller.name}
                        {seller.isFeatured && (
                          <Star className="h-4 w-4 fill-amber text-amber" />
                        )}
                        {seller.isActive === false && (
                          <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
                            معطّل
                          </span>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-right align-middle text-muted-foreground">
                    {seller.email}
                  </TableCell>
                  <TableCell
                    className="text-right align-middle text-muted-foreground"
                    dir="ltr"
                  >
                    {formatDate(seller.createdAt)}
                  </TableCell>
                  <TableCell className="text-center align-middle">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        aria-label="الإجراءات"
                        className="inline-flex items-center justify-center h-8 w-8 rounded-md hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                      >
                        <MoreHorizontal className="h-5 w-5" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem
                          className="cursor-pointer"
                          onClick={() =>
                            toggleFeaturedMutation.mutate(seller._id)
                          }
                          disabled={toggleFeaturedMutation.isPending}
                        >
                          <Star
                            className={`me-2 h-4 w-4 ${
                              seller.isFeatured ? "fill-amber text-amber" : ""
                            }`}
                          />
                          {seller.isFeatured ? "إزالة التمييز" : "تمييز البائع"}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="cursor-pointer"
                          onClick={() => {
                            setEditingSeller(seller);
                            setIsDialogOpen(true);
                          }}
                        >
                          <Edit className="me-2 h-4 w-4" />
                          تعديل
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="cursor-pointer"
                          onClick={() =>
                            toggleActiveMutation.mutate({
                              id: seller._id,
                              isActive: seller.isActive === false,
                            })
                          }
                          disabled={toggleActiveMutation.isPending}
                        >
                          {seller.isActive === false ? (
                            <UserCheck className="me-2 h-4 w-4" />
                          ) : (
                            <Ban className="me-2 h-4 w-4" />
                          )}
                          {seller.isActive === false
                            ? "تفعيل الحساب"
                            : "تعطيل الحساب"}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive"
                          onClick={() => handleDelete(seller._id)}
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
                <TableCell colSpan={5} className="h-64 text-center">
                  <div className="flex flex-col items-center justify-center text-muted-foreground">
                    <Store className="h-12 w-12 mb-4 text-secondary-foreground/50" />
                    <p className="text-lg font-medium text-foreground">
                      لا يوجد بائعون حالياً
                    </p>
                    <p className="text-sm mt-1">ابدأ بإضافة أول بائع للمول.</p>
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

      {/* Delete one seller */}
      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={(open) => {
          if (!open) setDeleteId(null);
        }}
        title="حذف البائع"
        description="هل أنت متأكد من حذف هذا البائع؟ سيتم حذف جميع منتجاته أيضاً."
        confirmText="حذف"
        cancelText="إلغاء"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteId) {
            deleteMutation.mutate(deleteId, {
              onSettled: () => setDeleteId(null),
            });
          }
        }}
      />

      {/* Delete the selected sellers */}
      <ConfirmDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title="حذف البائعين المحددين"
        description={`هل أنت متأكد من حذف ${selectedIds.length} بائع؟ سيتم حذف جميع منتجاتهم أيضاً. لا يمكن التراجع عن هذا الإجراء.`}
        confirmText="حذف"
        cancelText="إلغاء"
        loading={bulkDeleteMutation.isPending}
        onConfirm={() =>
          bulkDeleteMutation.mutate(selectedIds, {
            onSettled: () => setBulkDeleteOpen(false),
          })
        }
      />
    </div>
  );
}
