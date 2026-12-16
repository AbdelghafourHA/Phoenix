"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ImagePlus,
  Loader2,
  Upload,
  XCircle,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { apiClient } from "@/lib/api-client";
import { IMAGE_ACCEPT, uploadImage, validateImageFile } from "@/lib/upload";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import ConfirmDialog from "@/components/shared/ConfirmDialog";

// The columns of the file (same names as the backend: utils/productCsv.ts)
const COLUMNS = [
  "product_id",
  "product_ref",
  "name",
  "name_fr",
  "name_en",
  "description_ar",
  "description_fr",
  "description_en",
  "category",
  "subcategory",
  "audience",
  "brand",
  "base_price",
  "status",
  "images",
  "option1_name",
  "option1_value",
  "option2_name",
  "option2_value",
  "option3_name",
  "option3_value",
  "sku",
  "price",
  "stock",
  "variant_images",
];

// Problems the backend can report (each one has a translated text)
const ERROR_CODES = [
  "fileTooLarge",
  "emptyFile",
  "missingColumns",
  "badQuote",
  "tooManyRows",
  "tooManyProducts",
  "required",
  "tooShort",
  "tooLong",
  "number",
  "integer",
  "positive",
  "tooBig",
  "invalidValue",
  "categoryNotFound",
  "subCategoryNotFound",
  "subCategoryRequired",
  "tooManyImages",
  "foreignImage",
  "conflict",
  "optionNameConflict",
  "optionNameMissing",
  "optionGap",
  "optionNameRepeated",
  "optionValueMissing",
  "optionValuesLimit",
  "duplicateSku",
  "duplicateCombination",
  "gridIncomplete",
  "tooManyVariants",
  "multipleRowsNoOptions",
  "productNotFound",
  "badProductId",
  "unknownSku",
  "skuRequired",
  "fixedDiscount",
  "noImagesPublish",
  "photoMissing",
  "schema",
  "saveFailed",
  "changedMeanwhile",
];
const WARNING_CODES = ["noImages", "photoFailed", "nameExists"];

const MAX_FILE_BYTES = 1_500_000;

// Photos chosen on this page (the backend allows more: it is only a safe limit)
const MAX_PHOTOS_PER_IMPORT = 300;
const UPLOAD_PARALLEL = 3;

// "Bag-1.JPG" and "bag-1.jpg" are the same photo (same rule as the backend)
const photoKey = (name: string): string =>
  name.normalize("NFC").trim().toLowerCase();

type Params = Record<string, string | number>;

interface Issue {
  row: number;
  code: string;
  params?: Params;
}

interface PreviewProduct {
  ref: string;
  row: number;
  name: string;
  action: "create" | "update" | "unchanged" | "error";
  variants: number;
  errors: Issue[];
  warnings: Issue[];
  photos?: string[]; // the photos (file names) a new, valid product needs
  saved: boolean;
}

interface ImportData {
  dryRun: boolean;
  fatal?: { code: string; params: Params };
  summary?: {
    rows: number;
    products: number;
    create: number;
    update: number;
    unchanged: number;
    invalid: number;
    saved: number;
  };
  products?: PreviewProduct[];
}

interface PickedFile {
  name: string;
  size: number;
  text: string;
}

// Reads the file whatever Excel version saved it:
// - UTF-8 (with or without BOM): "CSV UTF-8"
// - UTF-16: "Unicode Text", the only Arabic-safe choice of old Excel versions
// - the old Windows code page: a plain "CSV (Comma delimited)" (Arabic Windows)
const readCsvText = async (file: File): Promise<string> => {
  const bytes = new Uint8Array(await file.arrayBuffer());

  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes);
  }

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Not valid UTF-8: the file uses the Windows Arabic code page
    return new TextDecoder("windows-1256").decode(bytes);
  }
};

// The photos that the NEW and VALID products of the preview need
const neededPhotos = (data: ImportData | null): string[] => {
  const names = new Set<string>();
  for (const product of data?.products ?? []) {
    if (product.action === "create" && product.errors.length === 0) {
      product.photos?.forEach((name) => names.add(name));
    }
  }
  return [...names];
};

// Uploads the photos 3 at a time, each one retried once. A photo that fails
// twice is simply left out: the server then saves its product as a draft.
async function uploadPhotos(
  files: File[],
  onProgress: (done: number) => void
): Promise<Record<string, string>> {
  const uploaded: Record<string, string> = {};
  let next = 0;
  let done = 0;

  const worker = async () => {
    while (next < files.length) {
      const file = files[next++];
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          uploaded[file.name] = await uploadImage(file);
          break;
        } catch {
          if (attempt === 0) await new Promise((r) => setTimeout(r, 800));
        }
      }
      done++;
      onProgress(done);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(UPLOAD_PARALLEL, files.length) }, worker)
  );
  return uploaded;
}

// Saves a text as a file in the user's downloads
function downloadCsv(csv: string, filename: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function ProductCsvImport() {
  const t = useTranslations("Dashboard.csvImport");
  const tc = useTranslations("Dashboard.common");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<PickedFile | null>(null);
  const [data, setData] = useState<ImportData | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [photos, setPhotos] = useState<File[]>([]);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;

  // ----- texts of the problems sent by the server -----
  const issueText = (kind: "errors" | "warnings", issue: Issue): string => {
    const known = kind === "errors" ? ERROR_CODES : WARNING_CODES;
    const code = known.includes(issue.code) ? issue.code : "unknown";
    return t(`${kind}.${code}`, { ...issue.params, code: issue.code });
  };

  const fatalText = (fatal: { code: string; params: Params }): string =>
    t(`errors.${ERROR_CODES.includes(fatal.code) ? fatal.code : "unknown"}`, {
      ...fatal.params,
      code: fatal.code,
    });

  // ----- template and export -----
  const templateMutation = useMutation({
    mutationFn: () => apiClient(`/products/import/template?lang=${locale}`),
    onSuccess: (res) => downloadCsv(res.data.csv, res.data.filename),
    onError: (error: Error) => toast.error(error.message || t("exportError")),
  });

  const exportMutation = useMutation({
    mutationFn: () => apiClient("/products/export"),
    onSuccess: (res) => {
      if (res.data.count === 0) {
        toast.info(t("exportEmpty"));
        return;
      }
      downloadCsv(res.data.csv, res.data.filename);
      if (res.data.truncated) {
        toast.warning(t("exportTruncated", { count: res.data.count }));
      }
    },
    onError: (error: Error) => toast.error(error.message || t("exportError")),
  });

  // ----- the file -----
  const handleFile = async (picked: File | undefined) => {
    if (!picked) return;
    setData(null);
    setFile(null);

    if (!/\.(csv|txt)$/i.test(picked.name) && !picked.type.includes("csv")) {
      toast.error(t("notCsv"));
      return;
    }
    if (picked.size > MAX_FILE_BYTES) {
      toast.error(t("tooBig"));
      return;
    }

    let text: string;
    try {
      text = await readCsvText(picked);
    } catch {
      toast.error(t("readError"));
      return;
    }

    // An Excel "CSV" saved with the old Windows encoding gives broken letters
    if (text.includes("�")) {
      toast.error(t("encodingError"), { duration: 10000 });
      return;
    }

    setFile({ name: picked.name, size: picked.size, text });
  };

  // ----- the photos -----
  const addPhotos = (list: FileList | null) => {
    if (!list || list.length === 0) return;

    const known = new Set(photos.map((photo) => photoKey(photo.name)));
    const added: File[] = [];
    let rejected = 0;
    let duplicates = 0;
    let overLimit = false;

    for (const photo of Array.from(list)) {
      if (validateImageFile(photo, tc)) {
        rejected++;
        continue;
      }
      const key = photoKey(photo.name);
      if (known.has(key)) {
        duplicates++;
        continue;
      }
      if (photos.length + added.length >= MAX_PHOTOS_PER_IMPORT) {
        overLimit = true;
        continue;
      }
      known.add(key);
      added.push(photo);
    }

    if (rejected > 0) toast.error(t("photosRejected", { count: rejected }));
    if (duplicates > 0)
      toast.warning(t("photosDuplicate", { count: duplicates }));
    if (overLimit)
      toast.warning(t("photosLimit", { max: MAX_PHOTOS_PER_IMPORT }));

    if (added.length > 0) {
      setPhotos([...photos, ...added]);
      setData(null); // the preview must be checked again with these photos
    }
  };

  const clearPhotos = () => {
    setPhotos([]);
    setData(null);
    if (photoInputRef.current) photoInputRef.current.value = "";
  };

  // ----- check (preview) and import -----
  const checkMutation = useMutation({
    mutationFn: (csv: string) =>
      apiClient("/products/import", {
        method: "POST",
        body: JSON.stringify({
          csv,
          dryRun: true,
          photos: photos.map((photo) => photo.name),
        }),
      }),
    onSuccess: (res) => {
      setData(res.data as ImportData);
      setOnlyProblems(false);
    },
    onError: (error: Error) => toast.error(error.message || t("checkError")),
  });

  const importMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error(t("importError"));

      // Only the photos of the products that will be created are uploaded
      const wanted = new Set(neededPhotos(data).map(photoKey));
      const toUpload = photos.filter((photo) =>
        wanted.has(photoKey(photo.name))
      );

      let uploaded: Record<string, string> = {};
      if (toUpload.length > 0) {
        setProgress({ done: 0, total: toUpload.length });
        try {
          uploaded = await uploadPhotos(toUpload, (done) =>
            setProgress({ done, total: toUpload.length })
          );
        } finally {
          setProgress(null);
        }
      }

      return apiClient("/products/import", {
        method: "POST",
        body: JSON.stringify({
          csv: file.text,
          dryRun: false,
          photos: photos.map((photo) => photo.name),
          uploaded,
        }),
      });
    },
    onSuccess: (res) => {
      setConfirmOpen(false);
      setData(res.data as ImportData);
      setOnlyProblems(false);
      setFile(null);
      setPhotos([]);
      if (inputRef.current) inputRef.current.value = "";
      if (photoInputRef.current) photoInputRef.current.value = "";
      // The products list must not keep showing its old copy
      queryClient.invalidateQueries({ queryKey: ["seller-products"] });
      queryClient.invalidateQueries({ queryKey: ["admin-products"] });
      queryClient.invalidateQueries({ queryKey: ["store-products"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
    onError: (error: Error) => {
      setConfirmOpen(false);
      setProgress(null);
      toast.error(error.message || t("importError"));
    },
  });

  const reset = () => {
    setFile(null);
    setData(null);
    setPhotos([]);
    if (inputRef.current) inputRef.current.value = "";
    if (photoInputRef.current) photoInputRef.current.value = "";
  };

  const summary = data?.summary;
  const products = data?.products ?? [];
  const isResult = data?.dryRun === false;
  const importable = (summary?.create ?? 0) + (summary?.update ?? 0);
  const hasProblems = products.some(
    (p) => p.errors.length > 0 || p.warnings.length > 0
  );
  const shown = onlyProblems
    ? products.filter((p) => p.errors.length > 0 || p.warnings.length > 0)
    : products;
  const savedDrafts = products.some(
    (p) =>
      p.saved &&
      p.warnings.some((w) => w.code === "noImages" || w.code === "photoFailed")
  );
  const photosToUpload = isResult ? 0 : neededPhotos(data).length;
  const failedAfterSave = isResult
    ? products.filter((p) => p.errors.length > 0 && p.action !== "error").length
    : 0;

  const actionBadge = (product: PreviewProduct) => {
    if (isResult && product.saved) {
      return (
        <Badge className="border-0 bg-emerald-100 text-emerald-800">
          {t("actionSaved")}
        </Badge>
      );
    }
    if (product.errors.length > 0) {
      return (
        <Badge className="border-0 bg-red-100 text-red-800">
          {t("actionError")}
        </Badge>
      );
    }
    const map = {
      create: ["bg-blue-100 text-blue-800", t("actionCreate")],
      update: ["bg-violet-100 text-violet-800", t("actionUpdate")],
      unchanged: ["bg-secondary text-muted-foreground", t("actionUnchanged")],
      error: ["bg-red-100 text-red-800", t("actionError")],
    } as const;
    const [className, label] = map[product.action];
    return <Badge className={`border-0 ${className}`}>{label}</Badge>;
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          // not while the photos are being uploaded
          if (!importMutation.isPending) setConfirmOpen(open);
        }}
        title={t("confirmTitle")}
        description={
          progress
            ? t("uploadingPhotos", {
                done: progress.done,
                total: progress.total,
              })
            : t("confirmDescription", {
                create: summary?.create ?? 0,
                update: summary?.update ?? 0,
              })
        }
        confirmText={t("importButton", { count: importable })}
        loading={importMutation.isPending}
        onConfirm={() => file && importMutation.mutate()}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <Link
          href="/seller/products"
          className={buttonVariants({ variant: "outline", className: "h-10" })}
        >
          <BackIcon className="me-2 h-4 w-4" />
          {t("back")}
        </Link>
      </div>

      {/* How it works + template / export */}
      <Card>
        <CardHeader>
          <CardTitle>{t("howTitle")}</CardTitle>
          <CardDescription>
            <ol className="mt-2 list-decimal space-y-1 ps-5">
              <li>{t("step1")}</li>
              <li>{t("step2")}</li>
              <li>{t("step3")}</li>
            </ol>
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-10"
            disabled={templateMutation.isPending}
            onClick={() => templateMutation.mutate()}
          >
            {templateMutation.isPending ? (
              <Loader2 className="me-2 h-4 w-4 animate-spin" />
            ) : (
              <Download className="me-2 h-4 w-4" />
            )}
            {t("downloadTemplate")}
          </Button>
          <Button
            variant="outline"
            className="h-10"
            disabled={exportMutation.isPending}
            onClick={() => exportMutation.mutate()}
          >
            {exportMutation.isPending ? (
              <Loader2 className="me-2 h-4 w-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="me-2 h-4 w-4" />
            )}
            {t("exportProducts")}
          </Button>
        </CardContent>
      </Card>

      {/* Rules */}
      <details className="rounded-xl border bg-card p-4 text-sm">
        <summary className="cursor-pointer font-semibold">
          {t("helpTitle")}
        </summary>
        <ul className="mt-3 list-disc space-y-2 ps-5 text-muted-foreground">
          <li>{t("rule1")}</li>
          <li>{t("rule2")}</li>
          <li>{t("rule3")}</li>
          <li>{t("rule4")}</li>
          <li>{t("rule5")}</li>
          <li>{t("rule6")}</li>
          <li>{t("rule7")}</li>
          <li>{t("rule8")}</li>
        </ul>
        <p className="mt-4 font-semibold">{t("columnsTitle")}</p>
        <div className="mt-2 flex flex-wrap gap-1.5" dir="ltr">
          {COLUMNS.map((column) => (
            <code
              key={column}
              className="rounded bg-secondary px-1.5 py-0.5 text-xs"
            >
              {column}
            </code>
          ))}
        </div>
      </details>

      {/* Choose the file */}
      {!isResult && (
        <Card>
          <CardContent className="flex flex-col gap-4 pt-6">
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.txt,text/csv"
              className="sr-only"
              id="csv-file"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant={file ? "outline" : "default"}
                className="h-10"
                disabled={importMutation.isPending}
                onClick={() => inputRef.current?.click()}
              >
                <Upload className="me-2 h-4 w-4" />
                {file ? t("changeFile") : t("chooseFile")}
              </Button>
              {file && (
                <span className="text-sm text-muted-foreground" dir="auto">
                  {t("fileInfo", {
                    name: file.name,
                    size: Math.max(1, Math.round(file.size / 1024)),
                  })}
                </span>
              )}
            </div>

            {/* Photos named in the images columns */}
            <div className="space-y-2 rounded-lg border bg-secondary/20 p-3">
              <p className="text-sm font-semibold">{t("photosTitle")}</p>
              <p className="text-xs text-muted-foreground">{t("photosHint")}</p>
              <input
                ref={photoInputRef}
                type="file"
                multiple
                accept={IMAGE_ACCEPT}
                className="sr-only"
                id="csv-photos"
                onChange={(e) => {
                  addPhotos(e.target.files);
                  e.target.value = ""; // the same photos can be chosen again
                }}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="outline"
                  className="h-9"
                  disabled={importMutation.isPending}
                  onClick={() => photoInputRef.current?.click()}
                >
                  <ImagePlus className="me-2 h-4 w-4" />
                  {photos.length > 0 ? t("addPhotos") : t("choosePhotos")}
                </Button>
                {photos.length > 0 && (
                  <>
                    <span className="text-sm text-muted-foreground">
                      {t("photosSelected", { count: photos.length })}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={importMutation.isPending}
                      onClick={clearPhotos}
                    >
                      {t("clearPhotos")}
                    </Button>
                  </>
                )}
              </div>
            </div>

            {file && (
              <div>
                <Button
                  className="h-10 bg-primary text-white hover:bg-primary/90"
                  disabled={checkMutation.isPending || importMutation.isPending}
                  onClick={() => checkMutation.mutate(file.text)}
                >
                  {checkMutation.isPending ? (
                    <>
                      <Loader2 className="me-2 h-4 w-4 animate-spin" />
                      {t("checking")}
                    </>
                  ) : (
                    t("checkFile")
                  )}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* The file cannot be read */}
      {data?.fatal && (
        <div
          role="alert"
          className="flex gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
        >
          <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">{t("fatalTitle")}</p>
            <p>{fatalText(data.fatal)}</p>
          </div>
        </div>
      )}

      {/* Preview / result */}
      {summary && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {isResult ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : null}
              {isResult ? t("resultTitle") : t("previewTitle")}
            </CardTitle>
            <CardDescription>
              {isResult ? (
                <>
                  <span className="block font-medium text-foreground">
                    {t("resultSaved", { count: summary.saved })}
                  </span>
                  {failedAfterSave > 0 && (
                    <span className="block text-destructive">
                      {t("resultFailed", { count: failedAfterSave })}
                    </span>
                  )}
                  {savedDrafts && (
                    <span className="mt-1 block">{t("resultDrafts")}</span>
                  )}
                </>
              ) : (
                t("previewNote")
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["statCreate", summary.create, "text-blue-700"],
                ["statUpdate", summary.update, "text-violet-700"],
                ["statUnchanged", summary.unchanged, "text-muted-foreground"],
                ["statInvalid", summary.invalid, "text-red-700"],
              ].map(([key, value, color]) => (
                <div
                  key={key as string}
                  className="rounded-lg border bg-secondary/30 p-3 text-center"
                >
                  <div className={`text-2xl font-bold tabular-nums ${color}`}>
                    {value as number}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {t(key as "statCreate")}
                  </div>
                </div>
              ))}
            </div>

            {hasProblems && (
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-primary"
                  checked={onlyProblems}
                  onChange={(e) => setOnlyProblems(e.target.checked)}
                />
                {t("onlyProblems")}
              </label>
            )}

            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-secondary/40">
                    <TableHead className="w-16 text-start font-semibold">
                      {t("colRow")}
                    </TableHead>
                    <TableHead className="text-start font-semibold">
                      {t("colProduct")}
                    </TableHead>
                    <TableHead className="text-start font-semibold">
                      {t("colAction")}
                    </TableHead>
                    <TableHead className="text-start font-semibold">
                      {t("colVariants")}
                    </TableHead>
                    <TableHead className="min-w-64 text-start font-semibold">
                      {t("colNotes")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="py-8 text-center text-muted-foreground"
                      >
                        {t("noProblems")}
                      </TableCell>
                    </TableRow>
                  )}
                  {shown.map((product) => (
                    <TableRow key={`${product.row}-${product.ref}`}>
                      <TableCell className="align-top tabular-nums text-muted-foreground">
                        {product.row}
                      </TableCell>
                      <TableCell className="align-top font-medium" dir="auto">
                        {product.name || (
                          <span className="text-muted-foreground">
                            {t("noName")}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="align-top">
                        {actionBadge(product)}
                      </TableCell>
                      <TableCell className="align-top tabular-nums">
                        {product.variants}
                      </TableCell>
                      <TableCell className="align-top">
                        <ul className="space-y-1 text-xs">
                          {product.errors.map((issue, i) => (
                            <li
                              key={`e${i}`}
                              className="flex gap-1.5 text-destructive"
                            >
                              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span>
                                <b>{t("rowLabel", { row: issue.row })}:</b>{" "}
                                {issueText("errors", issue)}
                              </span>
                            </li>
                          ))}
                          {/* A product with errors is skipped: its warnings would be misleading */}
                          {(product.errors.length > 0
                            ? []
                            : product.warnings
                          ).map((issue, i) => (
                            <li
                              key={`w${i}`}
                              className="flex gap-1.5 text-amber-700"
                            >
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span>{issueText("warnings", issue)}</span>
                            </li>
                          ))}
                        </ul>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {isResult ? (
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/seller/products"
                  className={buttonVariants({
                    className: "h-10 bg-primary text-white hover:bg-primary/90",
                  })}
                >
                  {t("viewProducts")}
                </Link>
                <Button variant="outline" className="h-10" onClick={reset}>
                  {t("importAnother")}
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                {photosToUpload > 0 && (
                  <p className="text-sm text-muted-foreground">
                    {t("photosToUpload", { count: photosToUpload })}
                  </p>
                )}
                {summary.invalid > 0 && (
                  <p className="text-sm text-muted-foreground">
                    {t("skippedNote", { count: summary.invalid })}
                  </p>
                )}
                {importable === 0 && (
                  <p className="text-sm text-muted-foreground">
                    {t("nothingToImport")}
                  </p>
                )}
                <Button
                  className="h-10 bg-primary text-white hover:bg-primary/90"
                  disabled={importable === 0 || importMutation.isPending}
                  onClick={() => setConfirmOpen(true)}
                >
                  {importMutation.isPending ? (
                    <>
                      <Loader2 className="me-2 h-4 w-4 animate-spin" />
                      {t("importing")}
                    </>
                  ) : (
                    t("importButton", { count: importable })
                  )}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
