"use client";

import { useLocale, useTranslations } from "next-intl";
import { categoryName } from "@/lib/categories";
import { useEffect, useMemo, useState } from "react";
import {
  Plus,
  FolderTree,
  FolderPlus,
  Loader2,
  MoreHorizontal,
  Edit,
  Trash2,
  Eye,
  EyeOff,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import ConfirmDialog from "@/components/shared/ConfirmDialog";

interface Category {
  _id: string;
  name: { ar: string; fr: string; en: string };
  slug: string;
  parent: string | null;
  order: number;
  isActive: boolean;
  children?: Category[];
}

// The messages come from the translations, so the schema is built per language
const makeCategorySchema = (m: {
  nameAr: string;
  nameFr: string;
  nameEn: string;
  max: string;
  slug: string;
  order: string;
}) =>
  z.object({
    nameAr: z.string().trim().min(2, m.nameAr).max(60, m.max),
    nameFr: z.string().trim().min(2, m.nameFr).max(60, m.max),
    nameEn: z.string().trim().min(2, m.nameEn).max(60, m.max),
    // Optional: if empty, the server builds it from the English name
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^([a-z0-9]+(?:-[a-z0-9]+)*)?$/, m.slug),
    parent: z.string(), // "none" = main category, otherwise the parent's id
    order: z.string().regex(/^\d{0,4}$/, m.order),
    isActive: z.boolean(),
  });

type CategoryFormValues = z.infer<ReturnType<typeof makeCategorySchema>>;

export default function AdminCategoriesPage() {
  const t = useTranslations("Dashboard.categories");
  const locale = useLocale();
  const tc = useTranslations("Dashboard.common");
  const queryClient = useQueryClient();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [preset, setPreset] = useState({ parent: "none", order: "0" });
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ["admin-categories"],
    queryFn: () => apiClient("/categories/manage"),
  });

  const categories: Category[] = data?.data?.categories || [];

  // One flat list for the table: each main category followed by its children
  const rows = categories.flatMap((main) => [
    { category: main, isChild: false },
    ...(main.children ?? []).map((child) => ({
      category: child,
      isChild: true,
    })),
  ]);

  const categorySchema = useMemo(
    () =>
      makeCategorySchema({
        nameAr: t("nameArRequired"),
        nameFr: t("nameFrRequired"),
        nameEn: t("nameEnRequired"),
        max: t("max60"),
        slug: t("slugFormat"),
        order: t("orderRange"),
      }),
    [t]
  );

  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: {
      nameAr: "",
      nameFr: "",
      nameEn: "",
      slug: "",
      parent: "none",
      order: "0",
      isActive: true,
    },
  });

  // Fill the form every time the dialog opens
  useEffect(() => {
    if (!isDialogOpen) return;

    if (editing) {
      form.reset({
        nameAr: editing.name.ar,
        nameFr: editing.name.fr,
        nameEn: editing.name.en,
        slug: editing.slug,
        parent: editing.parent ?? "none",
        order: String(editing.order),
        isActive: editing.isActive,
      });
    } else {
      form.reset({
        nameAr: "",
        nameFr: "",
        nameEn: "",
        slug: "",
        parent: preset.parent,
        order: preset.order,
        isActive: true,
      });
    }
  }, [isDialogOpen, editing, preset, form]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-categories"] });
    queryClient.invalidateQueries({ queryKey: ["categories"] });
  };

  const buildBody = (values: CategoryFormValues) => ({
    name: { ar: values.nameAr, fr: values.nameFr, en: values.nameEn },
    ...(values.slug ? { slug: values.slug } : {}),
    parent: values.parent === "none" ? null : values.parent,
    order: Number(values.order || 0),
    isActive: values.isActive,
  });

  const createMutation = useMutation({
    mutationFn: (body: ReturnType<typeof buildBody>) =>
      apiClient("/categories", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      refresh();
      setIsDialogOpen(false);
      toast.success(t("created"));
    },
    onError: (error: any) => toast.error(error.message || tc("error")),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      apiClient(`/categories/${id}`, {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      refresh();
      setIsDialogOpen(false);
      toast.success(t("updated"));
    },
    onError: (error: any) => toast.error(error.message || tc("error")),
  });

  const toggleMutation = useMutation({
    mutationFn: (category: Category) =>
      apiClient(`/categories/${category._id}`, {
        method: "PUT",
        body: JSON.stringify({ isActive: !category.isActive }),
      }),
    onSuccess: () => {
      refresh();
      toast.success(t("statusUpdated"));
    },
    onError: (error: any) => toast.error(error.message || tc("error")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient(`/categories/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      setDeleteTarget(null);
      toast.success(t("deleted"));
    },
    onError: (error: any) => {
      setDeleteTarget(null);
      toast.error(error.message || tc("error"));
    },
  });

  const openCreate = (parentId = "none") => {
    const siblingsCount =
      parentId === "none"
        ? categories.length
        : categories.find((c) => c._id === parentId)?.children?.length ?? 0;

    setEditing(null);
    setPreset({ parent: parentId, order: String(siblingsCount) });
    setIsDialogOpen(true);
  };

  const openEdit = (category: Category) => {
    setEditing(category);
    setIsDialogOpen(true);
  };

  const onSubmit = (values: CategoryFormValues) => {
    const body = buildBody(values);
    if (editing) {
      updateMutation.mutate({ id: editing._id, body });
    } else {
      createMutation.mutate(body);
    }
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;

  // A category that already has sub-categories cannot become a sub-category
  const editingHasChildren = !!editing && (editing.children?.length ?? 0) > 0;

  const parentItems = [
    { value: "none", label: t("noParent") },
    ...categories
      .filter((c) => c._id !== editing?._id)
      .map((c) => ({ value: c._id, label: categoryName(c, locale) })),
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{tc("categories")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>

        <Button
          onClick={() => openCreate()}
          className="bg-primary hover:bg-primary/90 text-white h-10 px-4"
        >
          <Plus className="me-2 h-4 w-4" />
          {t("addCategory")}
        </Button>
      </div>

      <div className="border border-border rounded-xl bg-white shadow-sm overflow-hidden">
        <Table>
          <TableHeader className="bg-secondary/20">
            <TableRow>
              <TableHead className="text-start font-semibold">
                {tc("name")}
              </TableHead>
              <TableHead className="text-start font-semibold">
                {t("slugHeader")}
              </TableHead>
              <TableHead className="text-start font-semibold">
                {t("orderHeader")}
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
                <TableCell colSpan={5} className="h-64 text-center">
                  <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
                  <p className="text-sm text-muted-foreground mt-2">
                    {t("loading")}
                  </p>
                </TableCell>
              </TableRow>
            ) : isError ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="h-64 text-center text-destructive"
                >
                  {tc("loadError")}
                </TableCell>
              </TableRow>
            ) : rows.length > 0 ? (
              rows.map(({ category, isChild }) => (
                <TableRow
                  key={category._id}
                  className="hover:bg-secondary/5 transition-colors"
                >
                  <TableCell className="text-start align-middle">
                    <div className={isChild ? "ps-8" : ""}>
                      <div
                        className={
                          isChild ? "font-medium" : "font-bold text-base"
                        }
                      >
                        {isChild && (
                          <span className="text-muted-foreground me-2">└</span>
                        )}
                        {category.name.ar}
                      </div>
                      <div className="text-xs text-muted-foreground" dir="ltr">
                        {category.name.fr} · {category.name.en}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell
                    className="text-start align-middle text-muted-foreground"
                    dir="ltr"
                  >
                    {category.slug}
                  </TableCell>
                  <TableCell className="text-start align-middle text-muted-foreground">
                    {category.order}
                  </TableCell>
                  <TableCell className="text-start align-middle">
                    {category.isActive ? (
                      <Badge className="bg-green-100 text-green-700 hover:bg-green-100">
                        {t("visible")}
                      </Badge>
                    ) : (
                      <Badge variant="secondary">{t("hidden")}</Badge>
                    )}
                  </TableCell>
                  <TableCell className="sticky end-0 z-10 border-s border-border bg-white text-center align-middle">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        aria-label={tc("actions")}
                        className="inline-flex items-center justify-center h-8 w-8 rounded-md hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                      >
                        <MoreHorizontal className="h-5 w-5" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52">
                        <DropdownMenuItem
                          className="cursor-pointer"
                          onClick={() => openEdit(category)}
                        >
                          <Edit className="me-2 h-4 w-4" />
                          {tc("edit")}
                        </DropdownMenuItem>
                        {!isChild && (
                          <DropdownMenuItem
                            className="cursor-pointer"
                            onClick={() => openCreate(category._id)}
                          >
                            <FolderPlus className="me-2 h-4 w-4" />
                            {t("addSub")}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          className="cursor-pointer"
                          onClick={() => toggleMutation.mutate(category)}
                          disabled={toggleMutation.isPending}
                        >
                          {category.isActive ? (
                            <EyeOff className="me-2 h-4 w-4" />
                          ) : (
                            <Eye className="me-2 h-4 w-4" />
                          )}
                          {category.isActive ? t("hide") : t("show")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive"
                          onClick={() => setDeleteTarget(category)}
                        >
                          <Trash2 className="me-2 h-4 w-4" />
                          {tc("delete")}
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
                    <FolderTree className="h-12 w-12 mb-4 text-secondary-foreground/50" />
                    <p className="text-lg font-medium text-foreground">
                      {t("empty")}
                    </p>
                    <p className="text-sm mt-1">{t("emptyHint")}</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Create / edit dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-[480px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? t("editCategory") : t("newCategory")}
            </DialogTitle>
            <DialogDescription>{t("formHint")}</DialogDescription>
          </DialogHeader>

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="nameAr"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("nameAr")}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t("nameArPlaceholder")}
                        dir="rtl"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="nameFr"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("nameFr")}</FormLabel>
                    <FormControl>
                      <Input placeholder="Ex: Mode" dir="ltr" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="nameEn"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("nameEn")}</FormLabel>
                    <FormControl>
                      <Input placeholder="Ex: Fashion" dir="ltr" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="parent"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("parent")}</FormLabel>
                    <Select
                      items={parentItems}
                      value={field.value}
                      onValueChange={field.onChange}
                      disabled={editingHasChildren}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder={t("parentPlaceholder")} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {parentItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {editingHasChildren && (
                      <p className="text-xs text-muted-foreground">
                        {t("hasChildren")}
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="slug"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("slugOptional")}</FormLabel>
                      <FormControl>
                        <Input placeholder="home-garden" dir="ltr" {...field} />
                      </FormControl>
                      <p className="text-xs text-muted-foreground">
                        {editing ? t("slugWarning") : t("slugAuto")}
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="order"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("orderHeader")}</FormLabel>
                      <FormControl>
                        <Input type="number" min={0} max={9999} {...field} />
                      </FormControl>
                      <p className="text-xs text-muted-foreground">
                        {t("orderHint")}
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="isActive"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center gap-2 space-y-0">
                    <FormControl>
                      <input
                        type="checkbox"
                        checked={field.value}
                        onChange={(e) => field.onChange(e.target.checked)}
                        className="h-4 w-4 accent-primary cursor-pointer"
                      />
                    </FormControl>
                    <FormLabel className="cursor-pointer">
                      {t("visibleToCustomers")}
                    </FormLabel>
                  </FormItem>
                )}
              />

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsDialogOpen(false)}
                  disabled={isSaving}
                >
                  {tc("cancel")}
                </Button>
                <Button
                  type="submit"
                  className="bg-primary hover:bg-primary/90 text-white"
                  disabled={isSaving}
                >
                  {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editing ? tc("saveChanges") : t("addConfirm")}
                </Button>
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("deleteTitle")}
        description={t("deleteDescription", {
          name: deleteTarget ? categoryName(deleteTarget, locale) : "",
        })}
        confirmText={tc("delete")}
        loading={deleteMutation.isPending}
        onConfirm={() =>
          deleteTarget && deleteMutation.mutate(deleteTarget._id)
        }
      />
    </div>
  );
}
