"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { categoryName, type CategoryNode } from "@/lib/categories";
import { localizeApiMessage } from "@/lib/api-messages";

interface AdminBulkDeleteDialogProps {
  mode: "category" | "all";
  onClose: () => void;
}

// Rendered only while it is needed, so every opening starts with a clean form
export default function AdminBulkDeleteDialog({
  mode,
  onClose,
}: AdminBulkDeleteDialogProps) {
  const t = useTranslations("Dashboard.bulkDelete");
  const tc = useTranslations("Dashboard.common");
  const locale = useLocale();
  // The admin must type this word before the delete button works
  const CONFIRM_WORD = tc("delete");
  const queryClient = useQueryClient();

  const [categoryId, setCategoryId] = useState("");
  const [typed, setTyped] = useState("");

  const { data: categoriesData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiClient("/categories"),
    staleTime: 5 * 60 * 1000,
    enabled: mode === "category",
  });
  const tree: CategoryNode[] = categoriesData?.data?.categories ?? [];

  const mutation = useMutation({
    mutationFn: () =>
      apiClient("/products/bulk", {
        method: "DELETE",
        body: JSON.stringify(mode === "all" ? { all: true } : { categoryId }),
      }),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ["admin-products"] });
      queryClient.invalidateQueries({ queryKey: ["seller-products"] });
      queryClient.invalidateQueries({ queryKey: ["store-products"] });
      toast.success(
        localizeApiMessage(response.message) || tc("productsDeleted")
      );
      onClose();
    },
    onError: (error: any) => {
      toast.error(error.message || tc("deleteProductsError"));
    },
  });

  const canDelete =
    typed.trim().toLowerCase() === CONFIRM_WORD.toLowerCase() && (mode === "all" || !!categoryId);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {mode === "all" ? t("deleteAllTitle") : t("deleteCategoryTitle")}
          </DialogTitle>
          <DialogDescription>
            {mode === "all"
              ? t("deleteAllDescription")
              : t("deleteCategoryDescription")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {mode === "category" && (
            <div className="space-y-2">
              <Label htmlFor="delete-category">{tc("category")}</Label>
              <select
                id="delete-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value="">{tc("chooseCategory")}</option>
                {tree.map((main) => (
                  <optgroup key={main._id} label={categoryName(main, locale)}>
                    <option value={main._id}>
                      {t("allWithSub", { name: categoryName(main, locale) })}
                    </option>
                    {(main.children ?? []).map((sub) => (
                      <option key={sub._id} value={sub._id}>
                        {categoryName(sub, locale)}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="delete-confirm">
              {tc("confirmWordPrompt", { word: CONFIRM_WORD })}
            </Label>
            <Input
              id="delete-confirm"
              value={typed}
              autoComplete="off"
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={mutation.isPending}
            onClick={onClose}
          >
            {tc("cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={!canDelete || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {t("deleteForever")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
