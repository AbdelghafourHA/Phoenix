"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  Users,
  Loader2,
  Search,
  Trash2,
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { localizeApiMessage } from "@/lib/api-messages";
import { formatDate } from "@/lib/format";

interface Customer {
  _id: string;
  name: string;
  email: string;
  isActive?: boolean;
  createdAt: string;
}

export default function AdminCustomersPage() {
  const t = useTranslations("Dashboard.customers");
  const tc = useTranslations("Dashboard.common");
  // For "delete all" the admin must type this word first
  const CONFIRM_WORD = tc("delete");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [typed, setTyped] = useState("");

  const queryClient = useQueryClient();

  // Wait until the admin stops typing before asking the server
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setCurrentPage(1);
      setSelectedIds([]);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [search]);

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ["admin-customers", currentPage, debouncedSearch],
    queryFn: () =>
      apiClient(
        `/auth/customers?page=${currentPage}&limit=10${
          debouncedSearch
            ? `&search=${encodeURIComponent(debouncedSearch)}`
            : ""
        }`
      ),
    placeholderData: keepPreviousData,
  });

  const customers: Customer[] = data?.data?.customers || [];
  const totalCustomers: number = data?.data?.totalCustomers ?? 0;
  const pagination = data?.pagination;

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["admin-customers"] });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient(`/auth/customers/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setSelectedIds([]);
      refresh();
      toast.success(t("deleted"));
    },
    onError: (error: any) => toast.error(error.message || tc("error")),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiClient(`/auth/customers/${id}/active`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: (_response, variables) => {
      refresh();
      toast.success(variables.isActive ? t("enabled") : t("disabled"));
    },
    onError: (error: any) => toast.error(error.message || tc("error")),
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (body: { customerIds: string[] } | { all: true }) =>
      apiClient("/auth/customers/bulk", {
        method: "DELETE",
        body: JSON.stringify(body),
      }),
    onSuccess: (response) => {
      setSelectedIds([]);
      setCurrentPage(1);
      refresh();
      toast.success(localizeApiMessage(response.message) || t("deletedMany"));
    },
    onError: (error: any) => toast.error(error.message || t("deleteManyError")),
  });

  const handlePageChange = (newPage: number) => {
    setCurrentPage(newPage);
    setSelectedIds([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const closeDeleteAll = () => {
    if (bulkDeleteMutation.isPending) return;
    setDeleteAllOpen(false);
    setTyped("");
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{tc("manageCustomers")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>

        <Button
          variant="outline"
          onClick={() => setDeleteAllOpen(true)}
          disabled={totalCustomers === 0}
          className="h-10 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="me-2 h-4 w-4" />
          {t("deleteAll")}
        </Button>
      </div>

      {/* Counter + search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3 rounded-xl border border-border bg-white px-4 py-3 shadow-sm">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("total")}</p>
            <p className="text-xl font-bold leading-none">{totalCustomers}</p>
          </div>
        </div>

        <div className="relative flex-1 sm:max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchLabel")}
            className="h-11 ps-9"
          />
        </div>
      </div>

      {/* Bulk actions for the selected customers */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2">
          <span className="text-sm font-medium">
            {t("selected", { count: selectedIds.length })}
          </span>

          <div className="flex flex-wrap items-center gap-2 ms-auto">
            <Button
              variant="destructive"
              size="sm"
              disabled={bulkDeleteMutation.isPending}
              onClick={() => setBulkDeleteOpen(true)}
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

      <div className="border border-border rounded-xl bg-white shadow-sm overflow-hidden">
        <Table>
          <TableHeader className="bg-secondary/20">
            <TableRow>
              <TableHead className="w-12 text-center">
                <input
                  type="checkbox"
                  aria-label={t("selectAll")}
                  checked={
                    customers.length > 0 &&
                    customers.every((c) => selectedIds.includes(c._id))
                  }
                  onChange={(e) => {
                    const visibleIds = customers.map((c) => c._id);
                    if (e.target.checked) {
                      setSelectedIds((previous) => [
                        ...new Set([...previous, ...visibleIds]),
                      ]);
                    } else {
                      setSelectedIds((previous) =>
                        previous.filter((id) => !visibleIds.includes(id))
                      );
                    }
                  }}
                  className="h-4 w-4 cursor-pointer accent-primary"
                />
              </TableHead>
              <TableHead className="text-start font-semibold">
                {tc("name")}
              </TableHead>
              <TableHead className="text-start font-semibold">
                {tc("email")}
              </TableHead>
              <TableHead className="text-start font-semibold">
                {t("registeredAt")}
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
            ) : customers.length > 0 ? (
              customers.map((customer) => (
                <TableRow
                  key={customer._id}
                  className="hover:bg-secondary/5 transition-colors"
                >
                  <TableCell className="text-center align-middle">
                    <input
                      type="checkbox"
                      aria-label={tc("selectItem", { name: customer.name })}
                      checked={selectedIds.includes(customer._id)}
                      onChange={(e) => {
                        setSelectedIds((previous) =>
                          e.target.checked
                            ? [...previous, customer._id]
                            : previous.filter((id) => id !== customer._id)
                        );
                      }}
                      className="h-4 w-4 cursor-pointer accent-primary"
                    />
                  </TableCell>
                  <TableCell className="font-medium text-start align-middle">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold shrink-0">
                        {customer.name.charAt(0).toUpperCase()}
                      </div>
                      {customer.name}
                      {customer.isActive === false && (
                        <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
                          {tc("disabledBadge")}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-start align-middle text-muted-foreground">
                    {customer.email}
                  </TableCell>
                  <TableCell
                    className="text-start align-middle text-muted-foreground"
                    dir="ltr"
                  >
                    {formatDate(customer.createdAt)}
                  </TableCell>
                  <TableCell className="sticky end-0 z-10 border-s border-border bg-white text-center align-middle">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={
                        customer.isActive === false
                          ? t("enableLabel", { name: customer.name })
                          : t("disableLabel", { name: customer.name })
                      }
                      onClick={() =>
                        toggleActiveMutation.mutate({
                          id: customer._id,
                          isActive: customer.isActive === false,
                        })
                      }
                      disabled={toggleActiveMutation.isPending}
                      className="h-8 w-8"
                    >
                      {customer.isActive === false ? (
                        <UserCheck className="h-4 w-4" />
                      ) : (
                        <Ban className="h-4 w-4" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={tc("deleteItem", { name: customer.name })}
                      onClick={() => setDeleteId(customer._id)}
                      disabled={deleteMutation.isPending}
                      className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={5} className="h-64 text-center">
                  <div className="flex flex-col items-center justify-center text-muted-foreground">
                    <Users className="h-12 w-12 mb-4 text-secondary-foreground/50" />
                    <p className="text-lg font-medium text-foreground">
                      {debouncedSearch ? t("noMatches") : t("empty")}
                    </p>
                    <p className="text-sm mt-1">
                      {debouncedSearch ? t("tryOther") : t("emptyHint")}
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

      {/* Delete one customer */}
      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={(open) => {
          if (!open) setDeleteId(null);
        }}
        title={t("deleteTitle")}
        description={t("deleteDescription")}
        confirmText={tc("delete")}
        cancelText={tc("cancel")}
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteId) {
            deleteMutation.mutate(deleteId, {
              onSettled: () => setDeleteId(null),
            });
          }
        }}
      />

      {/* Delete the selected customers */}
      <ConfirmDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title={t("deleteManyTitle")}
        description={t("deleteManyDescription", { count: selectedIds.length })}
        confirmText={tc("delete")}
        cancelText={tc("cancel")}
        loading={bulkDeleteMutation.isPending}
        onConfirm={() =>
          bulkDeleteMutation.mutate(
            { customerIds: selectedIds },
            { onSettled: () => setBulkDeleteOpen(false) }
          )
        }
      />

      {/* Delete ALL customers: the admin must type the word first */}
      <Dialog
        open={deleteAllOpen}
        onOpenChange={(open) => {
          if (!open) closeDeleteAll();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("deleteAll")}</DialogTitle>
            <DialogDescription>
              {t("deleteAllDescription", {
                total: totalCustomers,
                word: CONFIRM_WORD,
              })}
            </DialogDescription>
          </DialogHeader>

          <Input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={CONFIRM_WORD}
            aria-label={t("confirmWordLabel")}
            autoComplete="off"
          />

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={closeDeleteAll}
              disabled={bulkDeleteMutation.isPending}
            >
              {tc("cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={
                typed.trim().toLowerCase() !== CONFIRM_WORD.toLowerCase() ||
                bulkDeleteMutation.isPending
              }
              onClick={() =>
                bulkDeleteMutation.mutate(
                  { all: true },
                  {
                    onSettled: () => {
                      setDeleteAllOpen(false);
                      setTyped("");
                    },
                  }
                )
              }
            >
              {bulkDeleteMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {t("deleteEveryone")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
