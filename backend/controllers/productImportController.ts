import { Request, Response } from "express";
import { Types } from "mongoose";
import Product from "../models/Product";
import Category from "../models/Category";
import { sendError } from "../middlewares/errorHandler";
import {
  createProductSchema,
  MAX_OPTIONS,
  MAX_OPTION_VALUES,
  MAX_PRODUCT_IMAGES,
  MAX_VARIANT_IMAGES,
  MAX_VARIANTS,
} from "../validators/productValidator";
import { canonicalBrand, findForeignImage } from "./productController";
import { getStatusFromStock } from "../utils/stockStatus";
import { buildSearchKey, normalizeSearchText } from "../utils/searchText";
import {
  buildCsv,
  CSV_COLUMNS,
  CsvColumn,
  CsvFormatError,
  detectDelimiter,
  MAX_CSV_CHARS,
  MAX_CSV_ROWS,
  MAX_IMPORT_PRODUCTS,
  normalizeHeader,
  parseCsv,
  parseNumber,
  protectFormula,
  readSeparatorHint,
  stripBom,
  unprotectFormula,
} from "../utils/productCsv";

// ---------------------------------------------------------------------------
// Products CSV import (seller only)
//
//  1. The dashboard sends the text of the file: { csv, dryRun, photos, uploaded }.
//  2. dryRun = true  -> nothing is saved, the answer is a PREVIEW.
//     dryRun = false -> every valid product is saved, invalid ones are skipped.
//  3. Problems are sent as { row, code, params }: the dashboard translates them
//     (Arabic / French / English), the server never sends sentences.
//
// The rules are the same as the product form: same limits, same category rules,
// same image rule (only images uploaded from the seller's own dashboard).
//
// Photos: the columns "images" / "variant_images" may hold FILE NAMES
// ("bag-1.jpg | bag-2.jpg"). The seller chooses the photos on the import page:
//  - preview:  `photos` = the names of the chosen photos. Nothing is uploaded.
//  - real run: the dashboard uploads the photos the valid products need and
//    sends `uploaded` = { name: Cloudinary link }. A photo that failed to upload
//    has no link: its product is saved as a DRAFT with a warning.
// Links are still accepted, but only the seller's own uploads (same rule as before).
// ---------------------------------------------------------------------------

type Params = Record<string, string | number>;

interface Issue {
  row: number; // the row number in the spreadsheet (the header is row 1)
  code: string;
  params?: Params;
}

interface Row {
  line: number;
  cells: Record<CsvColumn, string>;
}

type Action = "create" | "update" | "unchanged" | "error";

interface Plan {
  ref: string;
  row: number;
  name: string;
  action: Action;
  variantCount: number;
  errors: Issue[];
  warnings: Issue[];
  // The photos (file names) a new, valid product needs
  photos?: string[];
  // Saves the product (only called for create / update, when the import is real)
  save?: () => Promise<string>; // returns the product id
}

interface CategoryDoc {
  _id: Types.ObjectId;
  name: { ar: string; fr: string; en: string };
  slug: string;
  parent: Types.ObjectId | null;
}

interface Context {
  sellerId: string;
  mains: CategoryDoc[];
  subsByMain: Map<string, CategoryDoc[]>;
  products: Map<string, any>; // the seller's products that the file updates
  existingNames: Set<string>;
  brands: Map<string, string>; // lower case -> the spelling to use
  photos: PhotoBook;
}

// The photos the seller chose on the import page
interface PhotoBook {
  names: Map<string, string>; // key -> the name as the seller's computer shows it
  uploaded: Map<string, string>; // key -> Cloudinary link (real import only)
  real: boolean; // false = preview: nothing is uploaded yet
}

const PLACEHOLDER_IMAGE =
  "https://res.cloudinary.com/placeholder/image/upload/placeholder.jpg";

const MAX_STOCK = 1_000_000;
const MAX_PRICE = 1_000_000_000;
const MAX_ISSUES_PER_PRODUCT = 20;

const sameText = (value: string): string => value.trim().toLowerCase();

// The keys are normalized the same way as what people type ("مسودة" -> "مسوده")
const wordKey = (text: string): string =>
  normalizeSearchText(text).replace(/ /g, "_");

const normalizeWords = <T>(words: Record<string, T>): Record<string, T> =>
  Object.fromEntries(
    Object.entries(words).map(([key, value]) => [wordKey(key), value])
  );

// Words people may type instead of the English keys
const AUDIENCE_WORDS: Record<string, string> = normalizeWords({
  men: "men",
  man: "men",
  homme: "men",
  hommes: "men",
  رجال: "men",
  women: "women",
  woman: "women",
  femme: "women",
  femmes: "women",
  نساء: "women",
  kids: "kids",
  kid: "kids",
  children: "kids",
  enfant: "kids",
  enfants: "kids",
  اطفال: "kids",
  unisex: "unisex",
  unisexe: "unisex",
  للجنسين: "unisex",
});

// "out_of_stock" is computed from the stock, so it means "published"
const STATUS_WORDS: Record<string, "active" | "draft"> = normalizeWords<
  "active" | "draft"
>({
  active: "active",
  published: "active",
  out_of_stock: "active",
  actif: "active",
  نشط: "active",
  draft: "draft",
  brouillon: "draft",
  مسودة: "draft",
});

const lookupWord = <T>(words: Record<string, T>, text: string): T | undefined =>
  words[wordKey(text)];

const cap = (value: string, max = 80): string =>
  value.length > max ? `${value.slice(0, max)}…` : value;

const makeSku = (): string =>
  `SKU-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

// "bag-1.jpg | bag-2.jpg" or "bag-1.jpg, bag-2.jpg" or one per line
// File names may contain spaces ("my photo.jpg"), so spaces do NOT separate.
const splitImages = (text: string): string[] =>
  text
    .split(/[|,\r\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);

// ---------------------------------------------------------------------------
// Photos chosen on the import page
// ---------------------------------------------------------------------------
const MAX_PHOTOS = 600;
const MAX_PHOTO_NAME = 255;

// "Bag-1.JPG" and "bag-1.jpg" are the same photo (Windows does not care)
const photoKey = (name: string): string =>
  name.normalize("NFC").trim().toLowerCase();

// "C:\\Users\\me\\bag-1.jpg" or "photos/bag-1.jpg" -> "bag-1.jpg"
const fileNameOf = (token: string): string =>
  token.split(/[\\/]/).pop() ?? token;

const isLink = (token: string): boolean => /^https?:\/\//i.test(token);

const readPhotoBook = (
  body: any,
  sellerId: string,
  real: boolean
): PhotoBook => {
  const names = new Map<string, string>();
  if (Array.isArray(body?.photos)) {
    for (const item of body.photos.slice(0, MAX_PHOTOS)) {
      if (typeof item !== "string") continue;
      const name = item.normalize("NFC").trim();
      if (!name || name.length > MAX_PHOTO_NAME) continue;
      if (!names.has(photoKey(name))) names.set(photoKey(name), name);
    }
  }

  // Only links to the seller's OWN uploads are believed: nothing else can be saved
  const uploaded = new Map<string, string>();
  if (real && body?.uploaded && typeof body.uploaded === "object") {
    for (const [name, url] of Object.entries(body.uploaded).slice(
      0,
      MAX_PHOTOS
    )) {
      const key = photoKey(name);
      if (!names.has(key) || typeof url !== "string") continue;
      if (findForeignImage([url], [sellerId])) continue;
      uploaded.set(key, url);
    }
  }
  return { names, uploaded, real };
};

// Turns the cells of an "images" column into links.
//  - a link: must be one of the seller's own uploads
//  - a file name: must be one of the chosen photos (preview: counted as present,
//    real import: replaced by its uploaded link, or remembered as failed)
const resolveImages = (
  ctx: Context,
  tokens: string[],
  row: number,
  issues: Issue[],
  used: Set<string>,
  failed: Set<string>
): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    if (isLink(token)) {
      if (findForeignImage([token], [ctx.sellerId])) {
        issues.push({
          row,
          code: "foreignImage",
          params: { value: cap(token) },
        });
      } else if (!seen.has(token)) {
        seen.add(token);
        out.push(token);
      }
      continue;
    }

    const name = fileNameOf(token);
    const key = photoKey(name);
    const display = ctx.photos.names.get(key);
    if (!display) {
      issues.push({ row, code: "photoMissing", params: { name: cap(name) } });
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    used.add(display);

    if (!ctx.photos.real) {
      out.push(PLACEHOLDER_IMAGE); // preview: the photo will be uploaded later
      continue;
    }
    const url = ctx.photos.uploaded.get(key);
    if (url) out.push(url);
    else failed.add(display);
  }
  return out;
};

// ---------------------------------------------------------------------------
// Reading the file
// ---------------------------------------------------------------------------

const readRows = (rawCsv: string): Row[] => {
  if (rawCsv.length > MAX_CSV_CHARS) throw new CsvFormatError("fileTooLarge");

  const withoutBom = stripBom(rawCsv);
  const { text, delimiter: hinted } = readSeparatorHint(withoutBom);
  const delimiter = hinted ?? detectDelimiter(text);

  const records = parseCsv(text, delimiter);
  if (records.length < 2) throw new CsvFormatError("emptyFile");

  const headers = records[0].map(normalizeHeader);
  const index = new Map<string, number>();
  headers.forEach((header, i) => {
    if (!index.has(header)) index.set(header, i);
  });

  if (!index.has("name") && !index.has("product_id")) {
    throw new CsvFormatError("missingColumns");
  }

  const rows: Row[] = [];
  records.slice(1).forEach((record, i) => {
    const cells = {} as Record<CsvColumn, string>;
    for (const column of CSV_COLUMNS) {
      const position = index.get(column);
      cells[column] =
        position === undefined
          ? ""
          : unprotectFormula((record[position] ?? "").trim());
    }
    // A completely empty line (a spreadsheet often adds some) is skipped
    if (Object.values(cells).every((value) => value === "")) return;
    rows.push({ line: i + 2, cells });
  });

  if (rows.length === 0) throw new CsvFormatError("emptyFile");
  if (rows.length > MAX_CSV_ROWS) {
    throw new CsvFormatError("tooManyRows", { max: MAX_CSV_ROWS });
  }
  return rows;
};

// The rows of one product: same product_id, else same product_ref, else the row alone
const groupRows = (rows: Row[]): Row[][] => {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const id = sameText(row.cells.product_id);
    const ref = sameText(row.cells.product_ref);
    const key = id ? `id:${id}` : ref ? `ref:${ref}` : `row:${row.line}`;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.values()];
};

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

const matchCategory = (
  list: CategoryDoc[],
  text: string
): CategoryDoc | undefined => {
  const slug = text.trim().toLowerCase();
  const normalized = normalizeSearchText(text);
  if (!normalized && !slug) return undefined;
  return (
    list.find((c) => c.slug === slug) ??
    list.find(
      (c) =>
        normalizeSearchText(c.name.ar) === normalized ||
        normalizeSearchText(c.name.fr) === normalized ||
        normalizeSearchText(c.name.en) === normalized
    )
  );
};

const loadContext = async (
  sellerId: string,
  groups: Row[][],
  photos: PhotoBook
): Promise<Context> => {
  const categories = (await Category.find({ isActive: true })
    .select("name slug parent")
    .lean()) as unknown as CategoryDoc[];

  const mains = categories.filter((c) => !c.parent);
  const subsByMain = new Map<string, CategoryDoc[]>();
  categories
    .filter((c) => c.parent)
    .forEach((c) => {
      const key = String(c.parent);
      subsByMain.set(key, [...(subsByMain.get(key) ?? []), c]);
    });

  // The products the file wants to update (only the seller's own)
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const group of groups) {
    const id = group[0].cells.product_id.trim();
    if (id) {
      if (/^[a-f\d]{24}$/i.test(id)) ids.add(id);
    } else {
      const name = group.map((row) => row.cells.name).find(Boolean);
      if (name) names.add(name);
    }
  }

  const [owned, sameName] = await Promise.all([
    ids.size > 0
      ? Product.find({ _id: { $in: [...ids] }, sellerId }).lean()
      : Promise.resolve([]),
    names.size > 0
      ? Product.find({ sellerId, name: { $in: [...names] } })
          .select("name")
          .lean()
      : Promise.resolve([]),
  ]);

  return {
    sellerId,
    mains,
    subsByMain,
    products: new Map((owned as any[]).map((p) => [String(p._id), p])),
    existingNames: new Set((sameName as any[]).map((p) => sameText(p.name))),
    brands: new Map(),
    photos,
  };
};

// The brand spelling to use ("nike" -> "Nike" if Nike already exists)
const resolveBrand = async (
  ctx: Context,
  brand: string,
  productId?: string
): Promise<string> => {
  const key = brand.toLowerCase();
  const known = ctx.brands.get(key);
  if (known) return known;
  const canonical = await canonicalBrand(brand, productId);
  ctx.brands.set(key, canonical);
  return canonical;
};

// ---------------------------------------------------------------------------
// One product (all its rows)
// ---------------------------------------------------------------------------

// The value of a product-level column. Rows of one product may repeat it or
// leave it empty, but two different values are a mistake.
const productField = (
  rows: Row[],
  column: CsvColumn,
  issues: Issue[]
): string => {
  const values: string[] = [];
  for (const row of rows) {
    const value = row.cells[column];
    if (value && !values.some((x) => sameText(x) === sameText(value))) {
      values.push(value);
    }
  }
  if (values.length > 1) {
    const second = rows.find(
      (row) =>
        row.cells[column] && sameText(row.cells[column]) === sameText(values[1])
    );
    issues.push({
      row: second?.line ?? rows[0].line,
      code: "conflict",
      params: { field: column },
    });
  }
  return values[0] ?? "";
};

const checkText = (
  issues: Issue[],
  row: number,
  field: string,
  value: string,
  min: number,
  max: number
): boolean => {
  if (value.length < min) {
    issues.push({
      row,
      code: value ? "tooShort" : "required",
      params: { field, min },
    });
    return false;
  }
  if (value.length > max) {
    issues.push({ row, code: "tooLong", params: { field, max } });
    return false;
  }
  return true;
};

const readPrice = (
  issues: Issue[],
  row: number,
  field: string,
  text: string
): number | null => {
  const value = parseNumber(text);
  if (value === null) {
    issues.push({ row, code: "number", params: { field, value: cap(text) } });
    return null;
  }
  if (value <= 0 || value > MAX_PRICE) {
    issues.push({ row, code: "positive", params: { field } });
    return null;
  }
  return value;
};

const readStock = (
  issues: Issue[],
  row: number,
  text: string
): number | null => {
  const value = parseNumber(text);
  if (value === null || !Number.isInteger(value)) {
    issues.push({
      row,
      code: value === null ? "number" : "integer",
      params: { field: "stock", value: cap(text) },
    });
    return null;
  }
  if (value > MAX_STOCK) {
    issues.push({
      row,
      code: "tooBig",
      params: { field: "stock", max: MAX_STOCK },
    });
    return null;
  }
  return value;
};

// Finds the category (and sub-category) a text points to.
// `current` is the product's own category when the file is silent about it.
const resolveCategories = (
  ctx: Context,
  issues: Issue[],
  row: number,
  categoryText: string,
  subText: string,
  current?: { category: string; subCategory: string | null }
): { category: string; subCategory: string | null } | null => {
  let main: CategoryDoc | undefined;

  if (categoryText) {
    main = matchCategory(ctx.mains, categoryText);
    if (!main) {
      issues.push({
        row,
        code: "categoryNotFound",
        params: { value: cap(categoryText) },
      });
      return null;
    }
  } else if (current) {
    main = ctx.mains.find((c) => String(c._id) === current.category);
    if (!main) {
      issues.push({ row, code: "categoryNotFound", params: { value: "" } });
      return null;
    }
  } else {
    issues.push({ row, code: "required", params: { field: "category" } });
    return null;
  }

  const subs = ctx.subsByMain.get(String(main._id)) ?? [];

  if (subText) {
    const sub = matchCategory(subs, subText);
    if (!sub) {
      issues.push({
        row,
        code: "subCategoryNotFound",
        params: { value: cap(subText) },
      });
      return null;
    }
    return { category: String(main._id), subCategory: String(sub._id) };
  }

  // The file says nothing about the sub-category: an update keeps it when the
  // main category did not change
  if (current && String(main._id) === current.category && current.subCategory) {
    return { category: String(main._id), subCategory: current.subCategory };
  }

  if (subs.length > 0) {
    issues.push({ row, code: "subCategoryRequired" });
    return null;
  }
  return { category: String(main._id), subCategory: null };
};

const planCreate = async (
  ctx: Context,
  rows: Row[],
  issues: Issue[],
  warnings: Issue[]
): Promise<Plan> => {
  const first = rows[0].line;
  const text = (column: CsvColumn) => productField(rows, column, issues);

  const name = text("name");
  const nameFr = text("name_fr");
  const nameEn = text("name_en");
  const descriptionAr = text("description_ar");
  const descriptionFr = text("description_fr");
  const descriptionEn = text("description_en");
  const brandText = text("brand").replace(/\s+/g, " ");
  const audienceText = text("audience");
  const statusText = text("status");
  const basePriceText = text("base_price");
  const imagesText = text("images");

  checkText(issues, first, "name", name, 3, 150);
  checkText(issues, first, "name_fr", nameFr, 0, 150);
  checkText(issues, first, "name_en", nameEn, 0, 150);
  checkText(issues, first, "description_ar", descriptionAr, 10, 5000);
  checkText(issues, first, "description_fr", descriptionFr, 0, 5000);
  checkText(issues, first, "description_en", descriptionEn, 0, 5000);
  checkText(issues, first, "brand", brandText, 0, 60);

  let audience: string | null = null;
  if (audienceText) {
    audience = lookupWord(AUDIENCE_WORDS, audienceText) ?? null;
    if (!audience) {
      issues.push({
        row: first,
        code: "invalidValue",
        params: { field: "audience", value: cap(audienceText) },
      });
    }
  }

  let status: "active" | "draft" = "active";
  if (statusText) {
    const parsed = lookupWord(STATUS_WORDS, statusText);
    if (parsed) status = parsed;
    else {
      issues.push({
        row: first,
        code: "invalidValue",
        params: { field: "status", value: cap(statusText) },
      });
    }
  }

  let basePrice: number | null = null;
  if (basePriceText)
    basePrice = readPrice(issues, first, "base_price", basePriceText);

  const categories = resolveCategories(
    ctx,
    issues,
    first,
    text("category"),
    text("subcategory")
  );

  // Images of the product (links or file names of the chosen photos)
  const usedPhotos = new Set<string>();
  const failedPhotos = new Set<string>();
  const imageTokens = splitImages(imagesText);
  let images: string[] = [];
  if (imageTokens.length > MAX_PRODUCT_IMAGES) {
    issues.push({
      row: first,
      code: "tooManyImages",
      params: { max: MAX_PRODUCT_IMAGES },
    });
  } else {
    images = resolveImages(
      ctx,
      imageTokens,
      first,
      issues,
      usedPhotos,
      failedPhotos
    );
  }

  // Options: the same names on every row
  const optionNames: string[] = [];
  for (let n = 1; n <= MAX_OPTIONS; n++) {
    const nameColumn = `option${n}_name` as CsvColumn;
    const valueColumn = `option${n}_value` as CsvColumn;
    const names: string[] = [];
    rows.forEach((row) => {
      const value = row.cells[nameColumn];
      if (value && !names.some((x) => sameText(x) === sameText(value)))
        names.push(value);
    });
    if (names.length > 1) {
      issues.push({ row: first, code: "optionNameConflict", params: { n } });
    }
    const hasValue = rows.some((row) => row.cells[valueColumn]);
    if (!names[0] && hasValue) {
      issues.push({ row: first, code: "optionNameMissing", params: { n } });
    }
    optionNames.push(names[0] ?? "");
  }
  let optionCount = optionNames.filter(Boolean).length;
  const lastNamed = optionNames.reduce(
    (last, value, i) => (value ? i + 1 : last),
    0
  );
  if (lastNamed !== optionCount) {
    issues.push({ row: first, code: "optionGap" });
    optionCount = lastNamed;
  }
  const usedNames = optionNames.slice(0, optionCount);
  usedNames.forEach((optionName, i) => {
    if (optionName.length > 30) {
      issues.push({
        row: first,
        code: "tooLong",
        params: { field: `option${i + 1}_name`, max: 30 },
      });
    }
    if (
      usedNames.findIndex((x) => sameText(x) === sameText(optionName)) !== i &&
      optionName
    ) {
      issues.push({
        row: first,
        code: "optionNameRepeated",
        params: { value: cap(optionName) },
      });
    }
  });

  // Variants: one per row
  const values: string[][] = usedNames.map(() => []);
  const variants: {
    sku: string;
    attributes: Record<string, string>;
    price: number;
    stock: number;
    images: string[];
    line: number;
  }[] = [];
  const skus = new Set<string>();
  const combinations = new Set<string>();

  if (usedNames.length === 0 && rows.length > 1) {
    issues.push({ row: rows[1].line, code: "multipleRowsNoOptions" });
  }

  for (const row of rows.slice(0, MAX_VARIANTS + 1)) {
    const attributes: Record<string, string> = {};
    usedNames.forEach((optionName, i) => {
      const column = `option${i + 1}_value` as CsvColumn;
      const value = row.cells[column];
      if (!value) {
        issues.push({
          row: row.line,
          code: "optionValueMissing",
          params: { option: cap(optionName) },
        });
        return;
      }
      if (value.length > 30) {
        issues.push({
          row: row.line,
          code: "tooLong",
          params: { field: column, max: 30 },
        });
        return;
      }
      // "red" and "Red" are the same value: the first spelling wins
      const known = values[i].find((x) => sameText(x) === sameText(value));
      if (!known) values[i].push(value);
      attributes[optionName] = known ?? value;
    });

    const sku = row.cells.sku || makeSku();
    if (sku.length > 64) {
      issues.push({
        row: row.line,
        code: "tooLong",
        params: { field: "sku", max: 64 },
      });
    }
    if (skus.has(sameText(sku))) {
      issues.push({
        row: row.line,
        code: "duplicateSku",
        params: { sku: cap(sku) },
      });
    }
    skus.add(sameText(sku));

    if (
      usedNames.length > 0 &&
      Object.keys(attributes).length === usedNames.length
    ) {
      const combination = usedNames
        .map((optionName) => sameText(attributes[optionName]))
        .join("\u0000");
      if (combinations.has(combination)) {
        issues.push({ row: row.line, code: "duplicateCombination" });
      }
      combinations.add(combination);
    }

    // The price of a variant: its own, or the base price of the product
    let price: number | null = null;
    if (row.cells.price)
      price = readPrice(issues, row.line, "price", row.cells.price);
    else if (basePrice !== null) price = basePrice;
    else
      issues.push({
        row: row.line,
        code: "required",
        params: { field: "price" },
      });

    let stock = 0;
    if (row.cells.stock) {
      const parsed = readStock(issues, row.line, row.cells.stock);
      if (parsed !== null) stock = parsed;
    }

    const variantTokens = splitImages(row.cells.variant_images);
    let variantImages: string[] = [];
    if (variantTokens.length > MAX_VARIANT_IMAGES) {
      issues.push({
        row: row.line,
        code: "tooManyImages",
        params: { max: MAX_VARIANT_IMAGES },
      });
    } else {
      variantImages = resolveImages(
        ctx,
        variantTokens,
        row.line,
        issues,
        usedPhotos,
        failedPhotos
      );
    }

    variants.push({
      sku,
      attributes,
      price: price ?? 0,
      stock,
      images: variantImages,
      line: row.line,
    });
  }

  if (rows.length > MAX_VARIANTS) {
    issues.push({
      row: first,
      code: "tooManyVariants",
      params: { max: MAX_VARIANTS },
    });
  }

  // The options must describe exactly the variants (every combination, once)
  values.forEach((list, i) => {
    if (list.length > MAX_OPTION_VALUES) {
      issues.push({
        row: first,
        code: "optionValuesLimit",
        params: { option: cap(usedNames[i]), max: MAX_OPTION_VALUES },
      });
    }
  });
  if (usedNames.length > 0 && rows.length <= MAX_VARIANTS) {
    const expected = values.reduce((count, list) => count * list.length, 1);
    const hasDuplicates = combinations.size !== rows.length;
    if (
      !hasDuplicates &&
      expected !== rows.length &&
      values.every((list) => list.length > 0)
    ) {
      issues.push({
        row: first,
        code: "gridIncomplete",
        params: { expected, got: rows.length },
      });
    }
  }

  // The base price: written in the file, or the cheapest variant
  if (basePrice === null) {
    const prices = variants.map((v) => v.price).filter((p) => p > 0);
    basePrice = prices.length > 0 ? Math.min(...prices) : null;
  }

  if (failedPhotos.size > 0) {
    // A photo could not be uploaded: the product is saved, but not published
    [...failedPhotos].slice(0, 5).forEach((name) => {
      warnings.push({
        row: first,
        code: "photoFailed",
        params: { name: cap(name) },
      });
    });
    status = "draft";
  } else if (images.length === 0) {
    warnings.push({ row: first, code: "noImages" });
    status = "draft";
  }
  if (ctx.existingNames.has(sameText(name))) {
    warnings.push({ row: first, code: "nameExists" });
  }

  const optionsBody = usedNames.map((optionName, i) => ({
    name: optionName,
    values: values[i],
  }));

  let body: any = null;
  if (issues.length === 0 && categories && basePrice !== null) {
    body = {
      name,
      ...(nameFr || nameEn
        ? {
            nameTranslations: {
              ...(nameFr ? { fr: nameFr } : {}),
              ...(nameEn ? { en: nameEn } : {}),
            },
          }
        : {}),
      description: {
        ar: descriptionAr,
        ...(descriptionFr ? { fr: descriptionFr } : {}),
        ...(descriptionEn ? { en: descriptionEn } : {}),
      },
      category: categories.category,
      subCategory: categories.subCategory,
      audience,
      ...(brandText ? { brand: brandText } : {}),
      images,
      basePrice,
      status,
      options: optionsBody,
      variants: variants.map(({ line: _line, ...variant }) => variant),
    };

    // Last safety net: the same rules as the product form and the API
    const parsed = createProductSchema.shape.body.safeParse({
      ...body,
      images: images.length > 0 ? images : [PLACEHOLDER_IMAGE],
    });
    if (!parsed.success) {
      parsed.error.issues.slice(0, 5).forEach((issue) => {
        issues.push({
          row: first,
          code: "schema",
          params: {
            message: cap(issue.message, 120),
            field: issue.path.map(String).join("."),
          },
        });
      });
      body = null;
    }
  }

  const ref = rows[0].cells.product_ref || String(first);
  const plan: Plan = {
    ref,
    row: first,
    name,
    action: issues.length > 0 ? "error" : "create",
    variantCount: rows.length,
    errors: issues,
    warnings: warnings,
    photos: issues.length === 0 ? [...usedPhotos] : [],
  };

  if (plan.action === "create" && body) {
    plan.save = async () => {
      const brand = body.brand
        ? await resolveBrand(ctx, body.brand)
        : undefined;
      const product = await Product.create({
        ...body,
        ...(brand ? { brand } : {}),
        status: getStatusFromStock(body.status, body.variants),
        sellerId: ctx.sellerId,
      });
      return String(product._id);
    };
  }
  return plan;
};

const planUpdate = async (
  ctx: Context,
  rows: Row[],
  issues: Issue[],
  warnings: Issue[]
): Promise<Plan> => {
  const first = rows[0].line;
  const text = (column: CsvColumn) => productField(rows, column, issues);
  const idText = rows[0].cells.product_id.trim();
  const nameValue = text("name");

  const base: Plan = {
    ref: idText,
    row: first,
    name: nameValue,
    action: "error",
    variantCount: rows.length,
    errors: issues,
    warnings,
  };

  if (!/^[a-f\d]{24}$/i.test(idText)) {
    issues.push({
      row: first,
      code: "badProductId",
      params: { id: cap(idText) },
    });
    return base;
  }
  const product = ctx.products.get(idText.toLowerCase());
  if (!product) {
    issues.push({
      row: first,
      code: "productNotFound",
      params: { id: cap(idText) },
    });
    return base;
  }

  base.name = base.name || product.name;
  const set: Record<string, any> = {};

  // ---- product fields: an empty cell means "keep what the product has" ----
  const name = nameValue;
  if (
    name &&
    checkText(issues, first, "name", name, 3, 150) &&
    name !== product.name
  ) {
    set.name = name;
  }

  // The French / English names: an empty cell keeps what the product has
  for (const lang of ["fr", "en"] as const) {
    const column = `name_${lang}` as CsvColumn;
    const value = text(column);
    if (!value) continue;
    if (!checkText(issues, first, column, value, 0, 150)) continue;
    if (value !== (product.nameTranslations?.[lang] ?? ""))
      set[`nameTranslations.${lang}`] = value;
  }

  for (const lang of ["ar", "fr", "en"] as const) {
    const column = `description_${lang}` as CsvColumn;
    const value = text(column);
    if (!value) continue;
    if (!checkText(issues, first, column, value, lang === "ar" ? 10 : 0, 5000))
      continue;
    if (value !== (product.description?.[lang] ?? ""))
      set[`description.${lang}`] = value;
  }

  const brandText = text("brand").replace(/\s+/g, " ");
  if (brandText && checkText(issues, first, "brand", brandText, 0, 60)) {
    const brand = await resolveBrand(ctx, brandText, idText);
    if (brand !== (product.brand ?? "")) set.brand = brand;
  }

  const audienceText = text("audience");
  if (audienceText) {
    const audience = lookupWord(AUDIENCE_WORDS, audienceText);
    if (!audience) {
      issues.push({
        row: first,
        code: "invalidValue",
        params: { field: "audience", value: cap(audienceText) },
      });
    } else if (audience !== (product.audience ?? null)) {
      set.audience = audience;
    }
  }

  let wantedStatus: "active" | "draft" | undefined;
  const statusText = text("status");
  if (statusText) {
    wantedStatus = lookupWord(STATUS_WORDS, statusText);
    if (!wantedStatus) {
      issues.push({
        row: first,
        code: "invalidValue",
        params: { field: "status", value: cap(statusText) },
      });
    }
  }

  let basePrice: number = product.basePrice;
  const basePriceText = text("base_price");
  if (basePriceText) {
    const parsed = readPrice(issues, first, "base_price", basePriceText);
    if (parsed !== null && parsed !== product.basePrice) {
      basePrice = parsed;
      set.basePrice = parsed;
    }
  }

  const categoryText = text("category");
  const subText = text("subcategory");
  if (categoryText || subText) {
    const resolved = resolveCategories(
      ctx,
      issues,
      first,
      categoryText,
      subText,
      {
        category: String(product.category),
        subCategory: product.subCategory ? String(product.subCategory) : null,
      }
    );
    if (resolved) {
      if (resolved.category !== String(product.category)) {
        set.category = new Types.ObjectId(resolved.category);
      }
      if (
        resolved.subCategory !==
        (product.subCategory ? String(product.subCategory) : null)
      ) {
        set.subCategory = resolved.subCategory
          ? new Types.ObjectId(resolved.subCategory)
          : null;
      }
    }
  }

  // ---- variants: only the price and the stock, found by SKU ----
  const variants: any[] = (product.variants ?? []).map((v: any) => ({ ...v }));
  const touched = new Set<number>();
  let variantsChanged = false;

  for (const row of rows) {
    let index = -1;
    if (row.cells.sku) {
      index = variants.findIndex(
        (v) => sameText(v.sku) === sameText(row.cells.sku)
      );
      if (index === -1) {
        issues.push({
          row: row.line,
          code: "unknownSku",
          params: { sku: cap(row.cells.sku) },
        });
        continue;
      }
    } else if (variants.length === 1) {
      index = 0;
    } else if (row.cells.price || row.cells.stock) {
      issues.push({ row: row.line, code: "skuRequired" });
      continue;
    } else {
      continue;
    }

    if (touched.has(index)) {
      issues.push({
        row: row.line,
        code: "duplicateSku",
        params: { sku: cap(variants[index].sku) },
      });
      continue;
    }
    touched.add(index);

    if (row.cells.price) {
      const price = readPrice(issues, row.line, "price", row.cells.price);
      if (price !== null && price !== variants[index].price) {
        variants[index].price = price;
        variantsChanged = true;
      }
    }
    if (row.cells.stock) {
      const stock = readStock(issues, row.line, row.cells.stock);
      if (stock !== null && stock !== variants[index].stock) {
        variants[index].stock = stock;
        variantsChanged = true;
      }
    }
  }

  // A fixed discount must stay lower than every price of the product
  if (
    product.discount?.type === "fixed" &&
    (set.basePrice !== undefined || variantsChanged)
  ) {
    const fixed: number = product.discount.value;
    const prices = [basePrice, ...variants.map((v) => v.price)];
    if (prices.some((price) => fixed >= price)) {
      issues.push({ row: first, code: "fixedDiscount" });
    }
  }

  if (variantsChanged) set.variants = variants;

  // The status follows the stock (a draft stays a draft)
  const newStatus = getStatusFromStock(
    wantedStatus ?? product.status,
    variants as { stock: number }[]
  );
  if (newStatus !== product.status) set.status = newStatus;
  if (newStatus !== "draft" && (product.images ?? []).length === 0) {
    issues.push({ row: first, code: "noImagesPublish" });
  }

  // The search text follows the name, the brand and the descriptions
  if (
    set.name !== undefined ||
    set.brand !== undefined ||
    Object.keys(set).some(
      (key) =>
        key.startsWith("description.") || key.startsWith("nameTranslations.")
    )
  ) {
    set.searchKey = buildSearchKey({
      name: set.name ?? product.name,
      nameTranslations: {
        fr: set["nameTranslations.fr"] ?? product.nameTranslations?.fr,
        en: set["nameTranslations.en"] ?? product.nameTranslations?.en,
      },
      brand: set.brand ?? product.brand,
      description: {
        ar: set["description.ar"] ?? product.description?.ar,
        fr: set["description.fr"] ?? product.description?.fr,
        en: set["description.en"] ?? product.description?.en,
      },
    });
  }

  const changed = Object.keys(set).length > 0;
  base.action = issues.length > 0 ? "error" : changed ? "update" : "unchanged";
  base.name = (set.name as string | undefined) ?? product.name;

  if (base.action === "update") {
    base.save = async () => {
      // updatedAt in the filter: if an order changed the product a moment ago,
      // nothing is overwritten and the seller is told to try again
      const updated = await Product.findOneAndUpdate(
        { _id: product._id, updatedAt: product.updatedAt },
        { $set: set },
        { new: true, runValidators: true }
      ).lean();
      if (!updated) throw new CsvFormatError("changedMeanwhile");
      return String(product._id);
    };
  }
  return base;
};

const planProduct = async (ctx: Context, rows: Row[]): Promise<Plan> => {
  const issues: Issue[] = [];
  const warnings: Issue[] = [];
  const plan = rows[0].cells.product_id
    ? await planUpdate(ctx, rows, issues, warnings)
    : await planCreate(ctx, rows, issues, warnings);
  if (plan.errors.length > MAX_ISSUES_PER_PRODUCT) {
    plan.errors = plan.errors.slice(0, MAX_ISSUES_PER_PRODUCT);
  }
  return plan;
};

// ---------------------------------------------------------------------------
// POST /api/products/import   { csv, dryRun }
// ---------------------------------------------------------------------------
export const importProducts = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const sellerId = String((req as any).user.id);
    const { csv, dryRun } = req.body ?? {};

    if (typeof csv !== "string" || csv.trim() === "") {
      res.status(200).json({
        status: "success",
        data: { fatal: { code: "emptyFile", params: {} } },
      });
      return;
    }
    // Only an explicit `false` saves something
    const isDryRun = dryRun !== false;

    let rows: Row[];
    try {
      rows = readRows(csv);
    } catch (error) {
      if (error instanceof CsvFormatError) {
        res.status(200).json({
          status: "success",
          data: { fatal: { code: error.code, params: error.params } },
        });
        return;
      }
      throw error;
    }

    const groups = groupRows(rows);
    if (groups.length > MAX_IMPORT_PRODUCTS) {
      res.status(200).json({
        status: "success",
        data: {
          fatal: {
            code: "tooManyProducts",
            params: { max: MAX_IMPORT_PRODUCTS },
          },
        },
      });
      return;
    }

    const photos = readPhotoBook(req.body, sellerId, !isDryRun);
    const ctx = await loadContext(sellerId, groups, photos);

    const plans: Plan[] = [];
    for (const group of groups) plans.push(await planProduct(ctx, group));

    // Real import: save every valid product, one by one. A problem with one
    // product never stops the others.
    const saved = new Map<Plan, { id?: string; error?: Issue }>();
    if (!isDryRun) {
      for (const plan of plans) {
        if (!plan.save) continue;
        try {
          saved.set(plan, { id: await plan.save() });
        } catch (error) {
          const code =
            error instanceof CsvFormatError ? error.code : "saveFailed";
          if (code === "saveFailed")
            console.error("Import save failed:", error);
          saved.set(plan, { error: { row: plan.row, code } });
        }
      }
    }

    const products = plans.map((plan) => {
      const result = saved.get(plan);
      return {
        ref: plan.ref,
        row: plan.row,
        name: plan.name,
        action: plan.action,
        variants: plan.variantCount,
        errors: result?.error ? [...plan.errors, result.error] : plan.errors,
        warnings: plan.warnings,
        photos: plan.photos ?? [],
        saved: !!result?.id,
        id: result?.id ?? null,
      };
    });

    const count = (predicate: (p: (typeof products)[number]) => boolean) =>
      products.filter(predicate).length;

    res.status(200).json({
      status: "success",
      data: {
        dryRun: isDryRun,
        summary: {
          rows: rows.length,
          products: products.length,
          create: count((p) => p.action === "create" && p.errors.length === 0),
          update: count((p) => p.action === "update" && p.errors.length === 0),
          unchanged: count((p) => p.action === "unchanged"),
          invalid: count((p) => p.errors.length > 0),
          saved: count((p) => p.saved),
        },
        products,
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// GET /api/products/export : the seller's products, ready to edit and import back
// ---------------------------------------------------------------------------
const MAX_EXPORT_PRODUCTS = 2000;

export const exportProducts = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const sellerId = String((req as any).user.id);

    const [products, categories] = await Promise.all([
      Product.find({ sellerId })
        .sort({ createdAt: -1, _id: -1 })
        .limit(MAX_EXPORT_PRODUCTS + 1)
        .lean(),
      Category.find().select("slug").lean(),
    ]);

    const truncated = products.length > MAX_EXPORT_PRODUCTS;
    const slugById = new Map(
      (categories as any[]).map((c) => [String(c._id), c.slug as string])
    );

    const rows: (string | number)[][] = [[...CSV_COLUMNS]];
    for (const product of (products as any[]).slice(0, MAX_EXPORT_PRODUCTS)) {
      const options: { name: string }[] = product.options ?? [];
      (product.variants ?? []).forEach((variant: any, index: number) => {
        const cells: Record<CsvColumn, string | number> = {
          product_id: String(product._id),
          product_ref: "",
          name: index === 0 ? product.name : "",
          name_fr: index === 0 ? product.nameTranslations?.fr ?? "" : "",
          name_en: index === 0 ? product.nameTranslations?.en ?? "" : "",
          description_ar: index === 0 ? product.description?.ar ?? "" : "",
          description_fr: index === 0 ? product.description?.fr ?? "" : "",
          description_en: index === 0 ? product.description?.en ?? "" : "",
          category:
            index === 0 ? slugById.get(String(product.category)) ?? "" : "",
          subcategory:
            index === 0 && product.subCategory
              ? slugById.get(String(product.subCategory)) ?? ""
              : "",
          audience: index === 0 ? product.audience ?? "" : "",
          brand: index === 0 ? product.brand ?? "" : "",
          base_price: index === 0 ? product.basePrice : "",
          status: index === 0 ? product.status : "",
          images: index === 0 ? (product.images ?? []).join("|") : "",
          option1_name: options[0]?.name ?? "",
          option1_value: options[0]
            ? variant.attributes?.[options[0].name] ?? ""
            : "",
          option2_name: options[1]?.name ?? "",
          option2_value: options[1]
            ? variant.attributes?.[options[1].name] ?? ""
            : "",
          option3_name: options[2]?.name ?? "",
          option3_value: options[2]
            ? variant.attributes?.[options[2].name] ?? ""
            : "",
          sku: variant.sku,
          price: variant.price,
          stock: variant.stock,
          variant_images: (variant.images ?? []).join("|"),
        };
        rows.push(
          CSV_COLUMNS.map((column) =>
            typeof cells[column] === "string"
              ? protectFormula(cells[column] as string)
              : cells[column]
          )
        );
      });
    }

    const day = new Date().toISOString().slice(0, 10);
    res.status(200).json({
      status: "success",
      data: {
        csv: buildCsv(rows),
        filename: `products-${day}.csv`,
        count: Math.min(products.length, MAX_EXPORT_PRODUCTS),
        truncated,
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// ---------------------------------------------------------------------------
// GET /api/products/import/template?lang=ar|fr|en : a file with examples
// ---------------------------------------------------------------------------
const EXAMPLES = {
  ar: {
    fullName: "حذاء رياضي (مثال)",
    simpleName: "حقيبة جلدية (مثال)",
    brand: "علامتي",
    option1: "اللون",
    option2: "المقاس",
    red: "أحمر",
    blue: "أزرق",
  },
  fr: {
    fullName: "Chaussures de sport (exemple)",
    simpleName: "Sac en cuir (exemple)",
    brand: "Ma Marque",
    option1: "Couleur",
    option2: "Taille",
    red: "Rouge",
    blue: "Bleu",
  },
  en: {
    fullName: "Running shoes (example)",
    simpleName: "Leather bag (example)",
    brand: "My Brand",
    option1: "Color",
    option2: "Size",
    red: "Red",
    blue: "Blue",
  },
} as const;

// The full example is written in all three languages, whatever the template language
const FULL_DESCRIPTIONS = {
  ar: "حذاء رياضي مريح للمشي والجري اليومي",
  fr: "Chaussures de sport confortables pour la marche et la course",
  en: "Comfortable sports shoes for everyday walking and running",
} as const;

export const importTemplate = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const lang = ["ar", "fr", "en"].includes(String(req.query.lang))
      ? (String(req.query.lang) as "ar" | "fr" | "en")
      : "en";
    const text = EXAMPLES[lang];

    // A real category of the mall, so the example works as it is
    const main = (await Category.findOne({ isActive: true, parent: null })
      .sort({ order: 1 })
      .select("slug")
      .lean()) as { _id: Types.ObjectId; slug: string } | null;
    const sub = main
      ? ((await Category.findOne({ isActive: true, parent: main._id })
          .sort({ order: 1 })
          .select("slug")
          .lean()) as { slug: string } | null)
      : null;
    const category = main?.slug ?? "category-slug";
    const subcategory = sub?.slug ?? "";

    const row = (values: Partial<Record<CsvColumn, string | number>>) =>
      CSV_COLUMNS.map((column) => values[column] ?? "");

    // Example 1: a complete product. Every row of a product repeats its
    // information, so each row can be read on its own. Only the images are
    // left empty: they have to be uploaded to the platform first.
    const full = (
      color: string,
      size: string,
      sku: string,
      price: number,
      stock: number
    ) =>
      row({
        product_ref: "example-shoes",
        name: text.fullName,
        name_fr: EXAMPLES.fr.fullName,
        name_en: EXAMPLES.en.fullName,
        description_ar: FULL_DESCRIPTIONS.ar,
        description_fr: FULL_DESCRIPTIONS.fr,
        description_en: FULL_DESCRIPTIONS.en,
        category,
        subcategory,
        audience: "unisex",
        brand: text.brand,
        base_price: 6000,
        status: "active",
        option1_name: text.option1,
        option1_value: color,
        option2_name: text.option2,
        option2_value: size,
        sku,
        price,
        stock,
      });

    // Example 2: the shortest valid product: one row, no options, no images.
    const rows = [
      [...CSV_COLUMNS],
      full(text.red, "40", "EXAMPLE-SHOE-RED-40", 6000, 5),
      full(text.red, "41", "EXAMPLE-SHOE-RED-41", 6000, 8),
      full(text.blue, "40", "EXAMPLE-SHOE-BLUE-40", 6500, 3),
      full(text.blue, "41", "EXAMPLE-SHOE-BLUE-41", 6500, 0),
      row({
        name: text.simpleName,
        description_ar: "حقيبة يد من الجلد الطبيعي بتصميم عصري وعملي",
        category,
        subcategory,
        base_price: 4500,
        sku: "EXAMPLE-BAG-001",
        price: 4500,
        stock: 12,
      }),
    ];

    res.status(200).json({
      status: "success",
      data: { csv: buildCsv(rows), filename: "products-template.csv" },
    });
  } catch (error) {
    sendError(res, error);
  }
};
